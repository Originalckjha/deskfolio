import { env } from '../config/env.js';

/**
 * The visitor's real IP address.
 *
 * On Render, `req.ip` is an internal proxy address (e.g. 10.x.x.x) shared by every
 * visitor, so rate limits keyed on it would lump everyone together. Render is fronted
 * by Cloudflare, which puts the true client IP in `CF-Connecting-IP` and overwrites any
 * value a client sends, so CLIENT_IP_HEADER=cf-connecting-ip is safe there.
 * Without CLIENT_IP_HEADER (local dev, tests) this falls back to `req.ip`.
 */
export function clientIp(req) {
  if (env.CLIENT_IP_HEADER) {
    const value = req.get(env.CLIENT_IP_HEADER);
    if (value) return value.split(',')[0].trim();
  }
  return req.ip;
}
