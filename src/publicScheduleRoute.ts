/** The public schedule lives at `#/schedule/<token>`; this module owns that address and the token format. */

const PUBLIC_NAMESPACE = '#/schedule';
const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PublicScheduleRoute =
  | { mode: 'authenticated' }
  /** The token is `null` when the link is damaged; the visitor still must not land on the login screen. */
  | { mode: 'public'; token: string | null };

export function isPublicScheduleToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

export function getPublicScheduleHash(token: string) {
  return `${PUBLIC_NAMESPACE}/${token}`;
}

export function parsePublicScheduleRoute(hash: string): PublicScheduleRoute {
  if (hash !== PUBLIC_NAMESPACE && !hash.startsWith(`${PUBLIC_NAMESPACE}/`)) {
    return { mode: 'authenticated' };
  }

  const token = hash.slice(PUBLIC_NAMESPACE.length + 1);
  return { mode: 'public', token: isPublicScheduleToken(token) ? token.toLowerCase() : null };
}
