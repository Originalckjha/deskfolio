import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { LockerItem } from '../models/LockerItem.js';
import { ApiError } from '../utils/ApiError.js';

const MB = 1024 * 1024;

/** Bytes an educator currently stores: note Markdown (in MongoDB) and uploaded files (on Cloudinary). */
export async function storageUsage(educatorId) {
  const [agg] = await LockerItem.aggregate([
    { $match: { educatorId: new mongoose.Types.ObjectId(String(educatorId)) } },
    {
      $group: {
        _id: null,
        noteBytes: { $sum: { $strLenBytes: { $ifNull: ['$contentMarkdown', ''] } } },
        fileKb: { $sum: { $ifNull: ['$fileSizeKb', 0] } },
      },
    },
  ]);
  return { noteBytes: agg?.noteBytes ?? 0, fileBytes: (agg?.fileKb ?? 0) * 1024 };
}

/** Throws unless adding `extraBytes` of note text keeps the educator under their note quota. */
export async function assertNotesFit(educatorId, extraBytes) {
  if (extraBytes <= 0) return;
  const { noteBytes } = await storageUsage(educatorId);
  if (noteBytes + extraBytes > env.MAX_NOTES_MB_PER_EDUCATOR * MB) {
    throw ApiError.forbidden(
      `Notes storage is full (${env.MAX_NOTES_MB_PER_EDUCATOR} MB per educator). Delete or shorten some notes first.`,
    );
  }
}

/** Throws unless a file of `incomingBytes` fits in the educator's upload quota. */
export async function assertFilesFit(educatorId, incomingBytes) {
  const { fileBytes } = await storageUsage(educatorId);
  if (fileBytes + incomingBytes > env.MAX_FILES_MB_PER_EDUCATOR * MB) {
    throw ApiError.forbidden(
      `File storage is full (${env.MAX_FILES_MB_PER_EDUCATOR} MB per educator). Delete some files first.`,
    );
  }
}
