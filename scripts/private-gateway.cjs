/* A loopback-only HTTP/WebSocket gateway for Tailscale Serve.
   Do NOT use Tailscale Funnel or expose the Docker port on 0.0.0.0. */
const http = require('node:http');
// Next 14's locked, bundled HTTP proxy avoids an extra install or invalidating
// the existing Docker dependency layer. Recheck this import on a Next upgrade.
const httpProxy = require('next/dist/compiled/http-proxy');
const web = process.env.ORBITCHESS_GATEWAY_WEB || 'http://127.0.0.1:4200';
const movex = process.env.ORBITCHESS_GATEWAY_MOVEX || 'http://127.0.0.1:3333';
const privateOrigin = process.env.ORBITCHESS_PHONE_ORIGIN || '';
const hostedOrigin = process.env.ORBITCHESS_HOSTED_FRONTEND_ORIGIN || '';
if (hostedOrigin && !['https://chess.devorbit.co.za','http://127.0.0.1:4300'].includes(hostedOrigin)) throw Error('Invalid hosted frontend origin');
function isHosted(req) { return !!hostedOrigin && req.headers.origin === hostedOrigin; }
function hostedRoute(req) {
  const pathname = (req.url || '').split('?')[0];
  return pathname.startsWith('/socket.io/') ||
    pathname === '/api/matchmaking' || pathname === '/api/local-video';
}
function corsHeaders() {
  return { 'Access-Control-Allow-Origin':hostedOrigin, 'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':'Content-Type', 'Access-Control-Allow-Private-Network':'true',
    'Vary':'Origin' };
}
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
proxy.on('proxyRes', (response, req) => {
  if (isHosted(req)) {
    // Socket.IO and Next each have their own CORS defaults; expose only this
    // exact origin. Never allow credentials or wildcard origins.
    delete response.headers['access-control-allow-credentials'];
    for (const [key,value] of Object.entries(corsHeaders())) response.headers[key.toLowerCase()] = value;
  }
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
  const origin = req.headers.origin;
  const sameOrigin = origin === privateOrigin || /^https?:\/\/(localhost|127\.0\.0\.1)(:[0-9]+)?$/.test(origin || '');
  if (isHosted(req)) {
    if (!hostedRoute(req) || !['GET','POST','OPTIONS'].includes(req.method || '')) { res.writeHead(403); res.end('Hosted frontend route not allowed'); return; }
    if (req.method === 'OPTIONS') { res.writeHead(204, corsHeaders()); res.end(); return; }
  } else if (origin && !sameOrigin) { res.writeHead(403); res.end('Origin not allowed'); return; }
  proxy.web(req, res, { target: target(req) });
});
server.on('upgrade', (req, socket, head) => {
  if (!allowed(req)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return;
  }
  const origin = req.headers.origin;
  const sameOrigin = origin === privateOrigin || /^https?:\/\/(localhost|127\.0\.0\.1)(:[0-9]+)?$/.test(origin || '');
  if (!/^\/socket\.io\//.test(req.url || '') || (origin && !sameOrigin && !isHosted(req))) {
    // Retain same-origin Next development HMR; never proxy a cross-origin
    // upgrade except for the explicitly allowed Socket.IO game transport.
    if (!(sameOrigin && !isHosted(req))) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
  }
  proxy.ws(req, socket, head, { target: target(req) });
});
server.listen(4280, '0.0.0.0', () => console.log('Private OrbitChess gateway listening (publish to host loopback only).'));
