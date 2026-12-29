/* A loopback-only HTTP/WebSocket gateway for Tailscale Serve.
   Do NOT use Tailscale Funnel or expose the Docker port on 0.0.0.0. */
const http = require('node:http');
// Next 14's locked, bundled HTTP proxy avoids an extra install or invalidating
// the existing Docker dependency layer. Recheck this import on a Next upgrade.
const httpProxy = require('next/dist/compiled/http-proxy');
const web = process.env.ORBITCHESS_GATEWAY_WEB || 'http://127.0.0.1:4200';
const movex = process.env.ORBITCHESS_GATEWAY_MOVEX || 'http://127.0.0.1:3333';
const privateOrigin = process.env.ORBITCHESS_PHONE_ORIGIN || '';
const allowedHosts = new Set(['localhost:4280', '127.0.0.1:4280']);
if (privateOrigin) {
  const url = new URL(privateOrigin);
  if (url.protocol !== 'https:' || !/\.ts\.net$/.test(url.hostname) ||
      url.origin !== privateOrigin || !['','8443'].includes(url.port)) {
    throw Error('Invalid private phone origin');
  }
  allowedHosts.add(url.host);
}
const proxy = httpProxy.createProxyServer({ ws: true, changeOrigin: false });
proxy.on('error', (_error, _req, output) => {
  if (typeof output.writeHead === 'function') {
    if (!output.headersSent) output.writeHead(502, { 'Content-Type': 'text/plain' });
    output.end('OrbitChess service unavailable');
  } else output.destroy();
});
function allowed(req) {
  return allowedHosts.has(req.headers.host || '') ||
    allowedHosts.has(req.headers['x-forwarded-host'] || '');
}
const target = req => /^\/socket\.io\//.test(req.url || '') ? movex : web;
const server = http.createServer((req, res) => {
  if (!allowed(req)) {
    res.writeHead(403); res.end('Private device access only'); return;
  }
  proxy.web(req, res, { target: target(req) });
});
server.on('upgrade', (req, socket, head) => {
  if (!allowed(req)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return;
  }
  proxy.ws(req, socket, head, { target: target(req) });
});
server.listen(4280, '0.0.0.0', () => console.log('Private OrbitChess gateway listening (publish to host loopback only).'));
