import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';

const { default: app } = await import('../src/app.js');
const models = await import('../src/models/index.js');
const { ratingEligibility } = await import('../src/controllers/educator.controller.js');
const { clientIp } = await import('../src/utils/clientIp.js');
const { userOrIpKey } = await import('../src/middleware/rateLimit.js');
const { env } = await import('../src/config/env.js');

let mongod;
const api = () => request(app);
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const PASSWORD = 'password123';

async function register(body) {
  const res = await api().post('/api/v1/auth/register').send({ password: PASSWORD, ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

const s = {};

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all(Object.values(models).filter((m) => m?.init).map((m) => m.init()));

  s.edu = await register({ fullName: 'Asha Rao', email: 'asha@x.com', role: 'EDUCATOR', subjects: ['physics'] });
  s.edu2 = await register({ fullName: 'Other Teacher', email: 'other@x.com', role: 'EDUCATOR', subjects: ['maths'] });
  s.stu = await register({ fullName: 'Ravi Kumar', email: 'ravi@x.com' });
  s.stu2 = await register({ fullName: 'Meena Iyer', email: 'meena@x.com' });

  const space = await api().post('/api/v1/spaces').set(bearer(s.edu.token)).send({ title: 'Physics 11', subject: 'physics' });
  s.space = space.body.space;
  for (const st of [s.stu, s.stu2]) {
    await api().post('/api/v1/spaces/join').set(bearer(st.token)).send({ joinCode: s.space.joinCode });
  }
}, 300_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('hardening', () => {
  it('oversized bodies get 413, not 500', async () => {
    const big = JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(1_200_000) });
    const res = await api().post('/api/v1/auth/login').set('content-type', 'application/json').send(big);
    expect(res.status).toBe(413);
    expect(res.body.message).toMatch(/too large/i);
  });

  it('clientIp prefers the trusted proxy header (CF-Connecting-IP) over req.ip', () => {
    expect(env.CLIENT_IP_HEADER).toBe('cf-connecting-ip');
    const req = (h) => ({ ip: '10.0.0.5', get: (name) => h[name.toLowerCase()] });
    expect(clientIp(req({ 'cf-connecting-ip': '203.0.113.9' }))).toBe('203.0.113.9');
    expect(clientIp(req({ 'cf-connecting-ip': '203.0.113.9, 10.0.0.1' }))).toBe('203.0.113.9');
    expect(clientIp(req({}))).toBe('10.0.0.5');
  });

  it('rate limits count signed-in users separately; forged tokens fall back to the IP', () => {
    const req = (auth) => ({ ip: '10.0.0.5', get: (n) => ({ authorization: auth, 'cf-connecting-ip': '203.0.113.9' })[n.toLowerCase()] });
    expect(userOrIpKey(req(`Bearer ${s.stu.token}`))).toBe(`user:${s.stu.user._id}`);
    const forged = jwt.sign({ role: 'STUDENT' }, 'not-the-real-secret-but-long-enough-32+', { subject: 'aaaaaaaaaaaaaaaaaaaaaaaa' });
    expect(userOrIpKey(req(`Bearer ${forged}`))).toBe('ip:203.0.113.9');
    expect(userOrIpKey(req(undefined))).toBe('ip:203.0.113.9');
  });

  it('tokens issued before token versions existed still work (no forced logout on deploy)', async () => {
    const legacy = jwt.sign({ role: 'STUDENT' }, env.JWT_SECRET, { subject: s.stu.user._id, expiresIn: '1h' });
    expect((await api().get('/api/v1/auth/me').set(bearer(legacy))).status).toBe(200);
  });
});

describe('account', () => {
  it('students can rename themselves but cannot set educator fields', async () => {
    const ok = await api().patch('/api/v1/auth/me').set(bearer(s.stu2.token)).send({ fullName: 'Meena S Iyer' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.fullName).toBe('Meena S Iyer');
    expect(ok.body.user.passwordHash).toBeUndefined();
    expect(ok.body.user.tokenVersion).toBeUndefined();
    const bad = await api().patch('/api/v1/auth/me').set(bearer(s.stu2.token)).send({ bio: 'hi' });
    expect(bad.status).toBe(400);
    expect((await api().patch('/api/v1/auth/me').set(bearer(s.stu2.token)).send({})).status).toBe(400);
  });

  it('educators edit bio/subjects and the leaderboard name follows a rename', async () => {
    const res = await api().patch('/api/v1/auth/me').set(bearer(s.edu.token))
      .send({ fullName: 'Asha R Rao', bio: 'Mechanics nerd', subjects: ['Physics', 'Astronomy'] });
    expect(res.status).toBe(200);
    expect(res.body.educatorProfile).toMatchObject({ displayName: 'Asha R Rao', bio: 'Mechanics nerd', subjects: ['physics', 'astronomy'] });
    const board = await api().get('/api/v1/leaderboard?subject=astronomy');
    expect(board.body.educators.map((e) => e.displayName)).toEqual(['Asha R Rao']);
    // role/mass-assignment attempts are ignored by validation
    const sneaky = await api().patch('/api/v1/auth/me').set(bearer(s.edu.token)).send({ role: 'ADMIN', avgRating: 5 });
    expect(sneaky.status).toBe(400);
  });

  it('change password: checks the current one, signs out other devices, keeps this one', async () => {
    const t = await register({ fullName: 'Pass Changer', email: 'pc@x.com' });
    const otherDevice = (await api().post('/api/v1/auth/login').send({ email: 'pc@x.com', password: PASSWORD })).body.token;

    const wrong = await api().post('/api/v1/auth/change-password').set(bearer(t.token)).send({ currentPassword: 'nope', newPassword: 'brandnewpass1' });
    expect(wrong.status).toBe(400);
    const same = await api().post('/api/v1/auth/change-password').set(bearer(t.token)).send({ currentPassword: PASSWORD, newPassword: PASSWORD });
    expect(same.status).toBe(400);
    const short = await api().post('/api/v1/auth/change-password').set(bearer(t.token)).send({ currentPassword: PASSWORD, newPassword: 'short' });
    expect(short.status).toBe(400);

    const ok = await api().post('/api/v1/auth/change-password').set(bearer(t.token)).send({ currentPassword: PASSWORD, newPassword: 'brandnewpass1' });
    expect(ok.status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(ok.body.token))).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(otherDevice))).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set(bearer(t.token))).status).toBe(401);

    expect((await api().post('/api/v1/auth/login').send({ email: 'pc@x.com', password: PASSWORD })).status).toBe(401);
    expect((await api().post('/api/v1/auth/login').send({ email: 'pc@x.com', password: 'brandnewpass1' })).status).toBe(200);
  });
});

describe('space management', () => {
  it('only the owner edits a space', async () => {
    const url = `/api/v1/spaces/${s.space._id}`;
    expect((await api().patch(url).set(bearer(s.edu2.token)).send({ title: 'Hijacked' })).status).toBe(403);
    expect((await api().patch(url).set(bearer(s.stu.token)).send({ title: 'Hijacked' })).status).toBe(403);
    const ok = await api().patch(url).set(bearer(s.edu.token)).send({ title: 'Physics 11 (2027)', isPublic: false });
    expect(ok.status).toBe(200);
    expect(ok.body.space).toMatchObject({ title: 'Physics 11 (2027)', isPublic: false });
    expect((await api().patch(url).set(bearer(s.edu.token)).send({ joinCode: 'AAAAAA' })).status).toBe(400);
    await api().patch(url).set(bearer(s.edu.token)).send({ isPublic: true });
  });

  it('a new join code replaces the old one', async () => {
    const outsider = await register({ fullName: 'Late Joiner', email: 'late@x.com' });
    expect((await api().post(`/api/v1/spaces/${s.space._id}/join-code`).set(bearer(s.edu2.token))).status).toBe(403);
    const res = await api().post(`/api/v1/spaces/${s.space._id}/join-code`).set(bearer(s.edu.token));
    expect(res.status).toBe(200);
    expect(res.body.joinCode).not.toBe(s.space.joinCode);
    expect((await api().post('/api/v1/spaces/join').set(bearer(outsider.token)).send({ joinCode: s.space.joinCode })).status).toBe(404);
    expect((await api().post('/api/v1/spaces/join').set(bearer(outsider.token)).send({ joinCode: res.body.joinCode })).status).toBe(201);
    s.lateJoiner = outsider;
    s.space.joinCode = res.body.joinCode;
  });

  it('owner sees the students (names only, no emails); nobody else can', async () => {
    const res = await api().get(`/api/v1/spaces/${s.space._id}/students`).set(bearer(s.edu.token));
    expect(res.status).toBe(200);
    expect(res.body.students.map((x) => x.fullName).sort()).toEqual(['Late Joiner', 'Meena S Iyer', 'Ravi Kumar']);
    expect(JSON.stringify(res.body)).not.toMatch(/@x\.com/);
    expect((await api().get(`/api/v1/spaces/${s.space._id}/students`).set(bearer(s.edu2.token))).status).toBe(403);
    expect((await api().get(`/api/v1/spaces/${s.space._id}/students`).set(bearer(s.stu.token))).status).toBe(403);
  });

  it('removing a student revokes access but keeps their rating', async () => {
    await api().post(`/api/v1/educators/${s.edu.user._id}/rate`).set(bearer(s.stu2.token)).send({ rating: 2, reviewText: 'Too fast' });
    const before = await models.EducatorProfile.findOne({ userId: s.edu.user._id }).lean();

    expect((await api().delete(`/api/v1/spaces/${s.space._id}/students/${s.stu2.user._id}`).set(bearer(s.edu2.token))).status).toBe(403);
    expect((await api().delete(`/api/v1/spaces/${s.space._id}/students/${s.stu2.user._id}`).set(bearer(s.edu.token))).status).toBe(200);
    expect((await api().delete(`/api/v1/spaces/${s.space._id}/students/${s.stu2.user._id}`).set(bearer(s.edu.token))).status).toBe(404);

    expect((await api().get(`/api/v1/spaces/${s.space._id}/history`).set(bearer(s.stu2.token))).status).toBe(403);
    expect(await models.EducatorRating.countDocuments({ studentId: s.stu2.user._id })).toBe(1);
    const after = await models.EducatorProfile.findOne({ userId: s.edu.user._id }).lean();
    expect(after.totalReviews).toBe(before.totalReviews);
    // and the removed student can no longer change that rating
    expect((await api().post(`/api/v1/educators/${s.edu.user._id}/rate`).set(bearer(s.stu2.token)).send({ rating: 1 })).status).toBe(403);
  });

  it('students can leave a space; only students', async () => {
    expect((await api().delete(`/api/v1/spaces/${s.space._id}/enrollment`).set(bearer(s.edu.token))).status).toBe(403);
    expect((await api().delete(`/api/v1/spaces/${s.space._id}/enrollment`).set(bearer(s.lateJoiner.token))).status).toBe(200);
    expect((await api().delete(`/api/v1/spaces/${s.space._id}/enrollment`).set(bearer(s.lateJoiner.token))).status).toBe(404);
    const mine = await api().get('/api/v1/spaces/my').set(bearer(s.lateJoiner.token));
    expect(mine.body.spaces).toHaveLength(0);
  });
});

describe('editing notes and classes', () => {
  it('owner edits a note; others cannot; type rules still apply', async () => {
    const note = (await api().post(`/api/v1/spaces/${s.space._id}/locker`).set(bearer(s.edu.token))
      .send({ title: 'Vectors', contentMarkdown: 'v1', visibility: 'ENROLLED_ONLY' })).body.item;
    const link = (await api().post(`/api/v1/spaces/${s.space._id}/locker`).set(bearer(s.edu.token))
      .send({ title: 'Sim', fileUrl: 'https://phet.colorado.edu' })).body.item;

    const url = `/api/v1/locker/${note._id}`;
    expect((await api().patch(url).set(bearer(s.edu2.token)).send({ title: 'x' })).status).toBe(403);
    expect((await api().patch(url).set(bearer(s.stu.token)).send({ title: 'x' })).status).toBe(403);

    const ok = await api().patch(url).set(bearer(s.edu.token))
      .send({ title: 'Vectors (revised)', folderName: 'Mechanics', contentMarkdown: '## v2', visibility: 'PUBLIC' });
    expect(ok.status).toBe(200);
    expect(ok.body.item).toMatchObject({ title: 'Vectors (revised)', folderName: 'Mechanics', visibility: 'PUBLIC' });
    expect((await api().get(url)).body.item.contentMarkdown).toBe('## v2');

    expect((await api().patch(url).set(bearer(s.edu.token)).send({ contentMarkdown: '   ' })).status).toBe(400);
    expect((await api().patch(url).set(bearer(s.edu.token)).send({ fileUrl: 'https://x.org' })).status).toBe(400);
    expect((await api().patch(`/api/v1/locker/${link._id}`).set(bearer(s.edu.token)).send({ fileUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await api().patch(`/api/v1/locker/${link._id}`).set(bearer(s.edu.token)).send({ contentMarkdown: 'x' })).status).toBe(400);
    expect((await api().patch(`/api/v1/locker/${link._id}`).set(bearer(s.edu.token)).send({ fileUrl: 'https://example.org/sim' })).status).toBe(200);
    // mass assignment: owner/space fields cannot be moved
    expect((await api().patch(url).set(bearer(s.edu.token)).send({ educatorId: s.edu2.user._id })).status).toBe(400);
  });

  it('owner deletes a class; students and other educators cannot', async () => {
    const cls = (await api().post(`/api/v1/spaces/${s.space._id}/sessions`).set(bearer(s.edu.token))
      .send({ title: 'Lecture 9', scheduledAt: new Date(Date.now() + 3600e3).toISOString() })).body.session;
    expect((await api().delete(`/api/v1/sessions/${cls._id}`).set(bearer(s.stu.token))).status).toBe(403);
    expect((await api().delete(`/api/v1/sessions/${cls._id}`).set(bearer(s.edu2.token))).status).toBe(403);
    expect((await api().delete(`/api/v1/sessions/${cls._id}`).set(bearer(s.edu.token))).status).toBe(200);
    expect((await api().delete(`/api/v1/sessions/${cls._id}`).set(bearer(s.edu.token))).status).toBe(404);
  });
});

describe('abuse limits', () => {
  it('caps items per space before any upload happens', async () => {
    const space = (await api().post('/api/v1/spaces').set(bearer(s.edu2.token)).send({ title: 'Full', subject: 'maths' })).body.space;
    await models.LockerItem.insertMany(
      Array.from({ length: env.MAX_ITEMS_PER_SPACE }, (_, i) => ({
        spaceId: space._id, educatorId: s.edu2.user._id, title: `n${i}`, itemType: 'RICH_NOTE', contentMarkdown: 'x',
      })),
    );
    const res = await api().post(`/api/v1/spaces/${space._id}/locker`).set(bearer(s.edu2.token)).send({ title: 'one more', contentMarkdown: 'x' });
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/limit/);
    s.fullSpace = space;
  });

  it('caps classes per space and spaces per educator', async () => {
    await models.ClassSession.insertMany(
      Array.from({ length: env.MAX_SESSIONS_PER_SPACE }, (_, i) => ({ spaceId: s.fullSpace._id, title: `c${i}`, scheduledAt: new Date() })),
    );
    expect((await api().post(`/api/v1/spaces/${s.fullSpace._id}/sessions`).set(bearer(s.edu2.token))
      .send({ title: 'one more', scheduledAt: new Date().toISOString() })).status).toBe(403);

    const owned = await models.Space.countDocuments({ educatorId: s.edu2.user._id });
    await models.Space.insertMany(
      Array.from({ length: env.MAX_SPACES_PER_EDUCATOR - owned }, (_, i) => ({
        educatorId: s.edu2.user._id, title: `Space ${i}`, subject: 'maths', joinCode: `ZQ${String(i).padStart(4, '0')}`,
      })),
    );
    expect((await api().post('/api/v1/spaces').set(bearer(s.edu2.token)).send({ title: 'too many', subject: 'maths' })).status).toBe(403);
  });

  it('caps one note by bytes, not characters', async () => {
    const add = (contentMarkdown) =>
      api().post(`/api/v1/spaces/${s.space._id}/locker`).set(bearer(s.edu.token)).send({ title: 'big', contentMarkdown });
    expect((await add('a'.repeat(env.MAX_NOTE_BYTES))).status).toBe(201);
    expect((await add('a'.repeat(env.MAX_NOTE_BYTES + 1))).status).toBe(400);
    // 40k euro signs are only 40k characters but 120 KB of UTF-8
    const euros = await add('€'.repeat(40_000));
    expect(euros.status).toBe(400);
    expect(euros.body.details[0].message).toMatch(/at most 100 KB/);
  });

  it("caps an educator's total note storage, while shrinking a note still works", async () => {
    const big = await register({ fullName: 'Storage Filler', email: 'filler@x.com', role: 'EDUCATOR', subjects: ['history'] });
    const space = (await api().post('/api/v1/spaces').set(bearer(big.token)).send({ title: 'Big', subject: 'history' })).body.space;
    const chunk = 'x'.repeat(95_000);
    const count = Math.ceil((env.MAX_NOTES_MB_PER_EDUCATOR * 1024 * 1024) / chunk.length);
    await models.LockerItem.insertMany(
      Array.from({ length: count }, (_, i) => ({
        spaceId: space._id, educatorId: big.user._id, title: `n${i}`, itemType: 'RICH_NOTE', contentMarkdown: chunk,
      })),
    );
    const full = await api().post(`/api/v1/spaces/${space._id}/locker`).set(bearer(big.token)).send({ title: 'more', contentMarkdown: 'hi' });
    expect(full.status).toBe(403);
    expect(full.body.message).toMatch(/Notes storage is full/);

    const one = await models.LockerItem.findOne({ educatorId: big.user._id }).lean();
    expect((await api().patch(`/api/v1/locker/${one._id}`).set(bearer(big.token)).send({ contentMarkdown: 'short now' })).status).toBe(200);
  });

  it('refuses an upload before reading the file when uploads are not configured', async () => {
    const res = await api().post(`/api/v1/spaces/${s.space._id}/locker`).set(bearer(s.edu.token))
      .field('title', 'Slides')
      .attach('file', Buffer.from('%PDF-1.7 tiny'), { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(503);
    expect(res.body.message).toMatch(/not configured/);
  });

  it('new members must wait before rating (sock-puppet brake)', async () => {
    const fresh = await ratingEligibility(s.stu.user._id, s.edu.user._id, 24);
    expect(fresh).toMatchObject({ enrolled: true, canRate: false });
    expect(fresh.ratableAt.getTime()).toBeGreaterThan(Date.now() + 23 * 3600e3);

    await models.Enrollment.updateOne({ studentId: s.stu.user._id, spaceId: s.space._id }, { $set: { joinedAt: new Date(Date.now() - 48 * 3600e3) } });
    expect(await ratingEligibility(s.stu.user._id, s.edu.user._id, 24)).toMatchObject({ enrolled: true, canRate: true });
    expect(await ratingEligibility(s.stu.user._id, s.edu2.user._id, 24)).toMatchObject({ enrolled: false, canRate: false });
  });

  it('the profile tells an enrolled student when they may rate', async () => {
    const res = await api().get(`/api/v1/educators/${s.edu.educatorProfile.slug}`).set(bearer(s.stu.token));
    expect(res.body.viewer).toMatchObject({ enrolled: true, canRate: true });
    expect(res.body.viewer.ratableAt).toBeTruthy();
  });
});
