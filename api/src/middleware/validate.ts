import type { Request, RequestHandler } from 'express';
import { z, type ZodType } from 'zod';

export type ValidationSource = 'body' | 'query' | 'params';

declare global {
  namespace Express {
    interface Request {
      /** Set by `validate`. Read it back with `validated`. */
      valid?: unknown;
    }
  }
}

/**
 * Parses one part of the request against a schema before the handler runs, so
 * controllers only ever see input that has already been checked and coerced.
 */
export const validate =
  <T>(schema: ZodType<T>, source: ValidationSource = 'body'): RequestHandler =>
  (req, res, next) => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      res.status(400).json({
        error: 'validation_error',
        issues: z.flattenError(result.error).fieldErrors,
      });
      return;
    }

    req.valid = result.data;
    next();
  };

/**
 * Reads what `validate` stored, typed by the schema it was validated against.
 *
 * The schema argument carries the inference only — it is not re-parsed. This is
 * the single place the parsed value is cast, and it holds as long as the route
 * pairs the same schema with the handler.
 */
export const validated = <T>(_schema: ZodType<T>, req: Request): T =>
  req.valid as T;
