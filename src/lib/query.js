/**
 * A server function's query string as { name: value }, read from req.url.
 * Used instead of Vercel's req.query, which goes through Node's outdated
 * url.parse() and logs a warning. If a name repeats, the last one wins.
 */
export function queryOf(req) {
  return Object.fromEntries(new URLSearchParams(String(req.url || '').split('?')[1] || ''));
}
