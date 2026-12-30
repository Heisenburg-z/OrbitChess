/** Only the local loopback origin or the explicitly configured private tailnet
 * HTTPS origin may submit local guest requests. This is not public auth.
 */
export function isTailnetOrigin(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      /^[a-z0-9][a-z0-9.-]*\.ts\.net$/i.test(url.hostname) &&
      (url.port === '' || url.port === '8443') && url.origin === value;
  } catch {
    return false;
  }
}

// Explicit opt-in for browser-only hosted frontend. Network access must still
// be restricted to the tailnet; an Origin header alone is not authentication.
export function isHostedFrontendOrigin(value?: string | null): boolean {
  return value === 'https://chess.devorbit.co.za' || value === 'http://127.0.0.1:4300';
}

export function isPrivateTestOrigin(origin: string | null, privateOrigin?: string, hostedOrigin?: string): boolean {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    if (url.origin !== origin) return false;
    if (['http:', 'https:'].includes(url.protocol) &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return true;
    return (isTailnetOrigin(privateOrigin) && origin === privateOrigin) ||
      (isHostedFrontendOrigin(hostedOrigin) && origin === hostedOrigin);
  } catch {
    return false;
  }
}
