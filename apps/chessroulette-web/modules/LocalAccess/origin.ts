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

const addressError = 'Enter your private HTTPS Tailscale address (for example https://device.tailnet.ts.net:8443).';

/** Accept a normal mobile paste, but never broaden the allowed backend origins. */
export function normalizePrivateAddress(input: string, allowLoopback = false): string {
  let value = input.trim().replace(/^[\u200b\u200c\u200d\ufeff]+|[\u200b\u200c\u200d\ufeff]+$/g, '').trim();
  if (!value) throw new Error('Enter your private server address first.');
  if (/^[a-z0-9][a-z0-9.-]*\.ts\.net(?::8443)?\/?$/i.test(value)) value = 'https://' + value;
  if (/[\s\u200b\u200c\u200d\ufeff]/.test(value) || !/^https?:\/\//i.test(value)) throw new Error(addressError);
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(addressError); }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || /[?#\\]/.test(value)) {
    throw new Error(addressError);
  }
  if (!isTailnetOrigin(url.origin) && !(allowLoopback && url.origin === 'http://127.0.0.1:4280')) {
    throw new Error(addressError);
  }
  return url.origin;
}
