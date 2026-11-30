import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { User, ROLES } from '../models/User.js';
import { EducatorProfile } from '../models/EducatorProfile.js';
import { ApiError } from '../utils/ApiError.js';
import { signToken } from '../utils/jwt.js';
import { uniqueEducatorSlug } from '../utils/slug.js';

// Compared against when the email doesn't exist, so a login for an unknown email takes
// as long as one with a wrong password. It must use the same cost as real hashes:
// a cheaper dummy would answer measurably faster and reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync('deskfolio-timing-equalizer', env.BCRYPT_SALT_ROUNDS);

const profileFor = (user) =>
  user.role === ROLES.EDUCATOR ? EducatorProfile.findOne({ userId: user._id }).lean() : null;

// POST /auth/register
export async function register(req, res) {
  const { fullName, email, password, role, bio, subjects } = req.valid.body;

  const passwordHash = await User.hashPassword(password, env.BCRYPT_SALT_ROUNDS);
  const user = await User.create({ fullName, email, passwordHash, role });

  let educatorProfile = null;
  if (role === ROLES.EDUCATOR) {
    try {
      educatorProfile = await EducatorProfile.create({
        userId: user._id,
        slug: await uniqueEducatorSlug(fullName, subjects?.[0]),
        displayName: fullName,
        bio: bio ?? '',
        subjects: subjects ?? [],
      });
    } catch (err) {
      await User.deleteOne({ _id: user._id }); // don't leave an educator without a profile
      throw err;
    }
  }

  res.status(201).json({
    success: true,
    token: signToken(user, 0),
    user: user.toJSON(),
    educatorProfile,
  });
}

// POST /auth/login
export async function login(req, res) {
  const { email, password } = req.valid.body;
  const user = await User.findOne({ email }).select('+passwordHash +tokenVersion');

  const ok = user ? await user.comparePassword(password) : await bcrypt.compare(password, DUMMY_HASH);
  if (!user || !ok) throw ApiError.unauthorized('Invalid email or password');

  res.json({
    success: true,
    token: signToken(user, user.tokenVersion ?? 0),
    user: user.toJSON(),
    educatorProfile: await profileFor(user),
  });
}

// GET /auth/me
export async function me(req, res) {
  res.json({ success: true, user: req.user, educatorProfile: await profileFor(req.user) });
}

// PATCH /auth/me  → name for everyone; bio and subjects for educators
export async function updateMe(req, res) {
  const { fullName, bio, subjects } = req.valid.body;
  const isEducator = req.user.role === ROLES.EDUCATOR;
  if (!isEducator && (bio !== undefined || subjects !== undefined)) {
    throw ApiError.badRequest('Only educators have a bio and subjects');
  }

  const user = await User.findById(req.user.id);
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  if (fullName !== undefined) user.fullName = fullName;
  await user.save();

  let educatorProfile = null;
  if (isEducator) {
    const set = {};
    if (fullName !== undefined) set.displayName = fullName; // keep the leaderboard name in sync
    if (bio !== undefined) set.bio = bio;
    if (subjects !== undefined) set.subjects = subjects;
    educatorProfile = await EducatorProfile.findOneAndUpdate(
      { userId: user._id },
      { $set: set },
      { returnDocument: 'after', runValidators: true },
    ).lean();
  }

  res.json({ success: true, user: user.toJSON(), educatorProfile });
}

// POST /auth/change-password  → also signs out every other device
export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.valid.body;
  const user = await User.findById(req.user.id).select('+passwordHash +tokenVersion');
  if (!user) throw ApiError.unauthorized('Account no longer exists');

  if (!(await user.comparePassword(currentPassword))) {
    throw ApiError.badRequest('Current password is incorrect');
  }
  if (await user.comparePassword(newPassword)) {
    throw ApiError.badRequest('The new password must be different from the current one');
  }

  user.passwordHash = await User.hashPassword(newPassword, env.BCRYPT_SALT_ROUNDS);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  // A fresh token keeps this device signed in; tokens on other devices are now invalid.
  res.json({ success: true, token: signToken(user, user.tokenVersion) });
}
