/**
 * This app shares one Supabase database with the old app, in its own schema. It adds missing tables by
 * itself, so before it does anything it must be sure which set of tables it is on. DB_SCHEMA names the expected one
 * ("mkr_pilot" for this app, "public" for the old app at mkriflescc-old.vercel.app). On Vercel it is required: a deployment with a missing
 * or wrong setting stops with an error instead of changing the old app's tables.
 * Returns what is wrong, or null when it is safe to go on.
 */
export function schemaProblem(expected: string | undefined, actual: string | null | undefined, onVercel: boolean): string | null {
  const want = expected?.trim();
  if (!want) return onVercel ? "DB_SCHEMA is not set, so the app won't touch the database" : null;
  if (actual !== want) return `Wrong tables: DB_SCHEMA is "${want}" but this login uses "${actual ?? "none"}"`;
  return null;
}
