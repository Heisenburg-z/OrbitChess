import { createHash, createHmac } from 'node:crypto';

/** Tailscale's IPv4 CGNAT address range: 100.64.0.0/10. */
export function isTailnetIPv4(value: string | undefined): value is string {
  if (!value || !/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return false;
  const parts = value.split('.');
  const octets = parts.map(Number);
  return octets.every((n, i) => n >= 0 && n <= 255 && String(n) === parts[i]) &&
    octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127;
}

/** Server-only short-lived coturn REST credentials, bound to a consent ticket.
 * The shared secret is never returned or placed in a NEXT_PUBLIC variable.
 */
export function privateTurnConfiguration(ip: string | undefined, secret: string | undefined, ticket: string, now = Date.now()): RTCConfiguration | null {
  if (!isTailnetIPv4(ip) || !secret || !/^[0-9a-f]{64}$/i.test(secret)) return null;
  // Round to the next minute before adding an hour; repeated polls in a minute
  // produce identical credentials. A WebRTC call uses the first configuration.
  const expires = Math.ceil(now / 60_000) * 60 + 3600;
  const label = createHash('sha256').update(ticket).digest('hex').slice(0, 24);
  const username = `${expires}:orbit-${label}`;
  const credential = createHmac('sha1', secret).update(username).digest('base64');
  return {
    iceServers: [{ urls: `turn:${ip}:3478?transport=tcp`, username, credential }],
    iceTransportPolicy: 'relay',
    bundlePolicy: 'max-bundle',
  };
}
