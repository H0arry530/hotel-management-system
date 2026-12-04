import type { ZodType } from 'zod';
import { firstIssue } from '@grandhaven/shared';
import type { ApiErrorBody } from '@grandhaven/shared';

/** An error whose message is safe to show to the person using the site. */
export class AppError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly extra: Omit<ApiErrorBody, 'error'> = {},
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/** Parses input with a schema, turning validation failures into a 400 with a readable message. */
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError(firstIssue(result.error), 400);
  return result.data;
}
