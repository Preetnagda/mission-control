/** Postgres SQLSTATE codes we act on. */
const UNIQUE_VIOLATION = '23505';

/**
 * Postgres distinguishes the two: `ON DELETE RESTRICT` raises `restrict_violation`,
 * while `NO ACTION` (the default) and insert-side breaches raise
 * `foreign_key_violation`. A caller asking "is this row still referenced?" means
 * both.
 */
const RESTRICT_VIOLATION = '23001';
const FOREIGN_KEY_VIOLATION = '23503';

/** Guards against a self-referential `cause` chain. */
const MAX_CAUSE_DEPTH = 8;

interface PgErrorFields {
  code?: string;
  constraint?: string;
}

/**
 * Pulls the driver's SQLSTATE fields out of an error.
 *
 * Walks the `cause` chain: drizzle wraps driver errors in `DrizzleQueryError`,
 * so `code` and `constraint` are not on the error that surfaces to the caller.
 */
const pgFields = (error: unknown): PgErrorFields | null => {
  let current: unknown = error;

  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth += 1) {
    if (typeof current !== 'object' || current === null) return null;

    const fields = current as PgErrorFields;
    if (typeof fields.code === 'string') return fields;

    current = (current as { cause?: unknown }).cause;
  }

  return null;
};

/**
 * Whether an error is a unique violation on a specific index.
 *
 * Constraint names come from the schema, so a rename there must be mirrored at
 * the call site — the alternative, pattern-matching the message text, is worse.
 */
export const isUniqueViolation = (
  error: unknown,
  constraint: string,
): boolean => {
  const fields = pgFields(error);
  return fields?.code === UNIQUE_VIOLATION && fields.constraint === constraint;
};

/**
 * Whether an error means a row could not be removed because another table still
 * references it.
 *
 * Not narrowed to a named constraint: a caller deleting one row generally wants
 * to report "still in use" regardless of which table holds the reference.
 */
export const isForeignKeyViolation = (error: unknown): boolean => {
  const code = pgFields(error)?.code;
  return code === RESTRICT_VIOLATION || code === FOREIGN_KEY_VIOLATION;
};
