import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const ALGORITHM = 'HS256';

/** `tv` is the user's tokenVersion; a password change bumps it and invalidates older tokens. */
export function signToken(user, tokenVersion = user.tokenVersion ?? 0) {
  return jwt.sign({ role: user.role, tv: tokenVersion }, env.JWT_SECRET, {
    subject: String(user._id),
    expiresIn: env.JWT_EXPIRES_IN,
    algorithm: ALGORITHM,
  });
}

/** Throws jsonwebtoken errors (TokenExpiredError, JsonWebTokenError) on failure. */
export function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET, { algorithms: [ALGORITHM] });
}
