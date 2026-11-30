import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { ALLOWED_MIME_TYPES } from '../utils/fileType.js';

const isMultipart = (req) => req.is('multipart/form-data');

// Files are held in memory only long enough to stream them to Cloudinary;
// nothing binary is ever written to MongoDB or local disk.
const singleFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 20 },
  fileFilter(_req, file, cb) {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) return cb(null, true);
    cb(ApiError.badRequest('Only PDF, PPT/PPTX and PNG/JPEG/GIF/WEBP images are allowed'));
  },
}).single('file');

// Uploads sit in RAM until they reach Cloudinary, so cap how many run at once: many
// parallel large uploads could otherwise exhaust the small instance's memory.
let activeUploads = 0;

/**
 * Parses an optional `file` field (multipart); JSON bodies pass straight through.
 * Run it only after the ownership/quota checks, so nothing is buffered for requests
 * that would be refused anyway.
 */
export function uploadSingleFile(req, res, next) {
  if (!isMultipart(req)) return next();
  if (activeUploads >= env.MAX_CONCURRENT_UPLOADS) {
    return next(new ApiError(429, 'Too many uploads at once, please try again in a moment'));
  }
  activeUploads += 1;
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      activeUploads -= 1;
    }
  };
  res.on('finish', release);
  res.on('close', release);
  singleFile(req, res, next);
}

export { isMultipart };
