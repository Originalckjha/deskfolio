import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env.js';
import { clientIp } from '../utils/clientIp.js';

const common = {
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  // Key on the real visitor, not the hosting proxy (see utils/clientIp.js).
  // ipKeyGenerator groups IPv6 addresses by /56 so one host can't rotate addresses.
  keyGenerator: (req) => ipKeyGenerator(clientIp(req) || 'unknown'),
  handler: (_req, res, _next, options) =>
    res.status(options.statusCode).json({
      success: false,
      message: 'Too many requests, please try again later',
    }),
};

/** All /api/v1 traffic. */
export const apiLimiter = rateLimit({ ...common, limit: env.RATE_LIMIT_MAX });

/** Login and register: slows down password guessing and signup spam. */
export const authLimiter = rateLimit({ ...common, limit: env.AUTH_RATE_LIMIT_MAX });

/** Password changes: few legitimate tries are ever needed. */
export const sensitiveLimiter = rateLimit({ ...common, limit: 10 });
