import type { Request, RequestHandler } from 'express';
import { z, type ZodType } from 'zod';

export type ValidationSource = 'body' | 'query' | 'params';

declare global {
  namespace Express {
    interface Request {
      /** Set by `validate`, keyed by source. Read it back with `validated`. */
      valid?: Partial<Record<ValidationSource, unknown>>;
    }
  }
}

/**
 * Parses one part of the request against a schema before the handler runs, so
 * controllers only ever see input that has already been checked and coerced.
 *
 * Results are stored per source, so a route can validate params and body
 * independently without one overwriting the other.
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

    req.valid = { ...req.valid, [source]: result.data };
    next();
  };

/**
 * Reads what `validate` stored, typed by the schema it was validated against.
 *
 * The schema argument carries the inference only — it is not re-parsed. This is
 * the single place the parsed value is cast, and it holds as long as the route
 * validated the same schema against the same source.
 */
export const validated = <T>(
  _schema: ZodType<T>,
  req: Request,
  source: ValidationSource = 'body',
): T => req.valid?.[source] as T;
