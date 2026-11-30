import { Router } from 'express';
import { verifyJWT, optionalAuth, requireRole } from '../middleware/auth.js';
import { loginLimiter, registerLimiter, sensitiveLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { uploadSingleFile } from '../middleware/upload.js';
import * as v from '../validators/schemas.js';
import * as auth from '../controllers/auth.controller.js';
import * as spaces from '../controllers/space.controller.js';
import * as locker from '../controllers/locker.controller.js';
import * as sessions from '../controllers/session.controller.js';
import * as educators from '../controllers/educator.controller.js';

const EDUCATOR = 'EDUCATOR';
const STUDENT = 'STUDENT';
const router = Router();

// ---- Auth ----
router.post('/auth/register', registerLimiter, validate({ body: v.registerBody }), auth.register);
router.post('/auth/login', loginLimiter, validate({ body: v.loginBody }), auth.login);
router.get('/auth/me', verifyJWT, auth.me);
router.patch('/auth/me', verifyJWT, validate({ body: v.updateMeBody }), auth.updateMe);
router.post(
  '/auth/change-password',
  sensitiveLimiter,
  verifyJWT,
  validate({ body: v.changePasswordBody }),
  auth.changePassword,
);

// ---- Spaces ----
router.post('/spaces', verifyJWT, requireRole(EDUCATOR), validate({ body: v.createSpaceBody }), spaces.createSpace);
router.get('/spaces/my', verifyJWT, spaces.mySpaces);
router.post('/spaces/join', verifyJWT, requireRole(STUDENT), validate({ body: v.joinSpaceBody }), spaces.joinSpace);
router.get('/spaces/:spaceId', optionalAuth, validate({ params: v.spaceParams }), spaces.getSpace);
router.patch(
  '/spaces/:spaceId',
  verifyJWT,
  requireRole(EDUCATOR),
  validate({ params: v.spaceParams, body: v.updateSpaceBody }),
  spaces.updateSpace,
);
router.post(
  '/spaces/:spaceId/join-code',
  verifyJWT,
  requireRole(EDUCATOR),
  validate({ params: v.spaceParams }),
  spaces.regenerateJoinCode,
);
router.get('/spaces/:spaceId/students', verifyJWT, requireRole(EDUCATOR), validate({ params: v.spaceParams }), spaces.listStudents);
router.delete(
  '/spaces/:spaceId/students/:studentId',
  verifyJWT,
  requireRole(EDUCATOR),
  validate({ params: v.studentParams }),
  spaces.removeStudent,
);
router.delete('/spaces/:spaceId/enrollment', verifyJWT, requireRole(STUDENT), validate({ params: v.spaceParams }), spaces.leaveSpace);

// ---- Notes Locker ----
router.post(
  '/spaces/:spaceId/locker',
  verifyJWT,
  requireRole(EDUCATOR),
  validate({ params: v.spaceParams }),
  locker.checkCanAddItem, // owner, item cap and upload quota BEFORE any file is buffered
  uploadSingleFile, // parses multipart; JSON bodies pass straight through
  validate({ body: v.createLockerBody }),
  locker.createItem,
);
router.get('/spaces/:spaceId/locker', optionalAuth, validate({ params: v.spaceParams }), locker.listItems);
router.get('/locker/:id', optionalAuth, validate({ params: v.idParams }), locker.getItem);
router.patch('/locker/:id/download', optionalAuth, validate({ params: v.idParams }), locker.registerDownload);
router.patch(
  '/locker/:id',
  verifyJWT,
  requireRole(EDUCATOR),
  validate({ params: v.idParams, body: v.updateLockerBody }),
  locker.updateItem,
);
router.delete('/locker/:id', verifyJWT, requireRole(EDUCATOR), validate({ params: v.idParams }), locker.deleteItem);

// ---- Class links & history ----
router.post(
  '/spaces/:spaceId/sessions',
  verifyJWT,
  requireRole(EDUCATOR),
  validate({ params: v.spaceParams, body: v.createSessionBody }),
  sessions.createSession,
);
router.patch(
  '/sessions/:id',
  verifyJWT,
  requireRole(EDUCATOR),
  validate({ params: v.idParams, body: v.updateSessionBody }),
  sessions.updateSession,
);
router.delete('/sessions/:id', verifyJWT, requireRole(EDUCATOR), validate({ params: v.idParams }), sessions.deleteSession);
router.get('/spaces/:spaceId/history', verifyJWT, validate({ params: v.spaceParams }), sessions.getHistory);

// ---- Ratings, profiles & leaderboard ----
router.post(
  '/educators/:educatorId/rate',
  verifyJWT,
  requireRole(STUDENT),
  validate({ params: v.educatorParams, body: v.rateBody }),
  educators.rateEducator,
);
router.get('/educators/:slug', optionalAuth, validate({ params: v.slugParams }), educators.getEducatorProfile);
router.get('/leaderboard/subjects', educators.getSubjects);
router.get('/leaderboard', validate({ query: v.leaderboardQuery }), educators.getLeaderboard);

export default router;
