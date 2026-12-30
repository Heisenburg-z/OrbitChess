export const reachabilityError = 'Unable to reach your private server. Check that Tailscale is connected, the Ubuntu server is running, and allow local network access if your browser asks.';

/**
 * The existing private matchmaking route rejects an empty ticket before touching
 * the queue. A readable 400 with the exact validation response proves the route
 * and hosted-origin CORS are reachable without joining matchmaking or requiring
 * a second Ubuntu rebuild. Never follow redirects or transmit credentials.
 */
export async function checkPrivateServer(origin: string, fetcher: typeof fetch = fetch, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(origin + '/api/matchmaking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.status === 400) {
      const body = await response.json();
      if (body?.error === 'Invalid guest ticket') return;
    }
    if (response.status === 403) throw new Error('The private server refused this website. Check the hosted frontend configuration on Ubuntu.');
    if (response.status === 404) throw new Error('OrbitChess matchmaking is not enabled on that server.');
    throw new Error('That address did not return the expected OrbitChess response. Check the address and that the game server is running.');
  } catch (err) {
    if (controller.signal.aborted || err instanceof TypeError || err instanceof SyntaxError) throw new Error(reachabilityError);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
