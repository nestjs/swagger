/** The optional parameter Fastify allows at the end of a route. */
const OPTIONAL_PARAM = /(\/:[^/()]+)\?$/;

/**
 * An inline regexp without parentheses of its own, together with the name of
 * the parameter in front of it. Of a nested regexp, this is an innermost part.
 */
const INLINE_REGEXP = /(?::([^:"/(.-]+))?(?<!\\)\((?:\\.|[^\\()])*\)/g;

/**
 * Rewrites what only the router of Fastify understands to the syntax of
 * `path-to-regexp`:
 *
 * - `/users/:id?` to `/users/:id`
 * - `/users/:id(\\d+)` to `/users/:"id"`
 * - `/at/:hour(^\\d{2})h` to `/at/:"hour"h`, where the quotes keep the text
 *   behind the regexp out of the name of the parameter
 */
export function normalizeFastifyRoute(route: string): string {
  let normalized = route.replace(OPTIONAL_PARAM, '$1');
  let previous: string;
  do {
    previous = normalized;
    normalized = previous.replace(INLINE_REGEXP, (_match, name?: string) =>
      name ? `:"${name}"` : ''
    );
  } while (normalized !== previous);
  return normalized;
}
