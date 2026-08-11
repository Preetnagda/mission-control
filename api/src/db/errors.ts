/** Postgres `unique_violation`. */
const UNIQUE_VIOLATION = '23505';

/** Guards against a self-referential `cause` chain. */
const MAX_CAUSE_DEPTH = 8;

/**
 * Whether an error is a unique violation on a specific index.
 *
 * Walks the `cause` chain: drizzle wraps driver errors in `DrizzleQueryError`,
 * so `code` and `constraint` are not on the error that surfaces to the caller.
 *
 * Constraint names come from the schema, so a rename there must be mirrored at
 * the call site — the alternative, pattern-matching the message text, is worse.
 */
export const isUniqueViolation = (
  error: unknown,
  constraint: string,
): boolean => {
  let current: unknown = error;

  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth += 1) {
    if (typeof current !== 'object' || current === null) return false;

    const { code, constraint: violated } = current as {
      code?: string;
      constraint?: string;
    };
    if (code === UNIQUE_VIOLATION && violated === constraint) return true;

    current = (current as { cause?: unknown }).cause;
  }

  return false;
};
