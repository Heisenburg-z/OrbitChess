import { isTailnetOrigin } from './origin';

// Only the separate static build sets this in memory from a user-entered private
// endpoint. The local Next.js app keeps every request same-origin.
let backendOrigin: string | undefined;
export function configureHostedBackend(origin?: string) {
  if (origin && !isTailnetOrigin(origin) &&
      !(process.env.NEXT_PUBLIC_ORBITCHESS_TEST_HOSTED === 'true' && origin === 'http://127.0.0.1:4280')) {
    throw new Error('Enter your private HTTPS Tailscale server address.');
  }
  backendOrigin = origin;
}
export function hostedBackendOrigin() { return backendOrigin; }
export function orbitApiUrl(path: '/api/matchmaking' | '/api/local-video') {
  return backendOrigin ? backendOrigin + path : path;
}
