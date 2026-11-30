import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env.js';
import { clientIp } from '../utils/clientIp.js';
import { verifyToken } from '../utils/jwt.js';

/** The real visitor IP (see utils/clientIp.js); IPv6 grouped by /56 so one host can't rotate addresses. */
export const ipKey = (req) => `ip:${ipKeyGenerator(clientIp(req) || 'unknown')}`;

/**
 * Signed-in requests are counted per user, anonymous ones per IP. A whole classroom behind
 * one school IP then doesn't share a single budget, and a forged or expired token just falls
 * back to the IP bucket (the signature is checked, so nobody can mint extra buckets).
 */
export function userOrIpKey(req) {
  const [scheme, token] = (req.get('authorization') || '').split(' ');
  if (scheme?.toLowerCase() === 'bearer' && token) {
    try {
      return `user:${verifyToken(token).sub}`;
    } catch {
      /* fall back to the IP */
    }
  }
  return ipKey(req);
}

const common = {
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, res, _next, options) =>
    res.status(options.statusCode).json({
      success: false,
      message: 'Too many requests, please try again later',
    }),
};

/** All /api/v1 traffic. */
export const apiLimiter = rateLimit({ ...common, keyGenerator: userOrIpKey, limit: env.RATE_LIMIT_MAX });

/** Failed logins per IP: slows password guessing without locking out a class signing in together. */
export const loginLimiter = rateLimit({
  ...common,
  keyGenerator: ipKey,
  limit: env.AUTH_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
});

/** Sign-ups per IP per hour: slows mass creation of fake accounts. */
export const registerLimiter = rateLimit({
  ...common,
  windowMs: 60 * 60 * 1000,
  keyGenerator: ipKey,
  limit: env.REGISTER_RATE_LIMIT_MAX,
});

/** Password changes: few legitimate tries are ever needed. */
export const sensitiveLimiter = rateLimit({ ...common, keyGenerator: userOrIpKey, limit: 10 });
