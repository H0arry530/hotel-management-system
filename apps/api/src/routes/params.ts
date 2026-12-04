import { AppError } from '../errors.js';

/** A positive integer id from the URL, or 404. */
export function idParam(raw: unknown): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('Not found.', 404);
  return id;
}
