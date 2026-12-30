const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizePrivateAddress, isTailnetOrigin } = require('../apps/chessroulette-web/modules/LocalAccess/origin.ts');
const { checkPrivateServer, reachabilityError } = require('../apps/orbitchess-frontend/privateAccess.ts');
const origin = 'https://device.example.ts.net:8443';

test('mobile paste variants normalize to the existing allowlisted private origin', () => {
  for (const value of [origin, ' '+origin+'/\n', '\u200b'+origin+'\ufeff', 'DEVICE.EXAMPLE.TS.NET:8443/', 'HTTPS://DEVICE.EXAMPLE.TS.NET:8443/']) {
    assert.equal(normalizePrivateAddress(value),origin);
    assert.equal(isTailnetOrigin(normalizePrivateAddress(value)),true);
  }
});
test('no public, insecure, credential-bearing, path or query backend is allowed', () => {
  for (const value of ['', 'https://example.com', 'http://device.example.ts.net', 'https://device.example.ts.net:1234', 'https://device.example.ts.net.evil.example', 'https://name:pw@device.example.ts.net', origin+'/room/new', origin+'?token=secret', origin+'#', origin+'\\evil', 'https://device.exa\nmple.ts.net', 'http://127.0.0.1:4280']) {
    assert.throws(()=>normalizePrivateAddress(value));
  }
  assert.equal(normalizePrivateAddress('http://127.0.0.1:4280',true),'http://127.0.0.1:4280');
});
test('reachable current backend uses exactly one credential-free, non-mutating validation request', async () => {
  let count = 0;
  await checkPrivateServer(origin, async (url, options) => {
    count++;
    assert.equal(url,origin+'/api/matchmaking');
    assert.equal(options.method,'POST');
    assert.equal(options.body,'{}');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json({error:'Invalid guest ticket'},{status:400});
  });
  assert.equal(count,1);
});
test('unexpected or disabled backend responses never unlock gameplay', async () => {
  for (const [status,body,message] of [
    [403,{error:'Private test origin required'},/refused/],
    [404,{error:'Local matchmaking unavailable'},/not enabled/],
    [200,{status:'waiting'},/expected OrbitChess/],
    [400,{error:'other'},/expected OrbitChess/],
  ]) await assert.rejects(checkPrivateServer(origin,async()=>Response.json(body,{status})),message);
});
test('network errors and invalid responses show recovery feedback', async () => {
  await assert.rejects(checkPrivateServer(origin,async()=>{throw new TypeError('Load failed');}),{message:reachabilityError});
  await assert.rejects(checkPrivateServer(origin,async()=>new Response('<html>',{status:400})),{message:reachabilityError});
});
test('unreachable server times out with the same recovery feedback', async () => {
  await assert.rejects(checkPrivateServer(origin,async (_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true})),10),{message:reachabilityError});
});

test('hosted Bot Arena deep links resolve to the SPA on direct load and refresh', () => {
  const manifest = require('../vercel.json');
  const arena = manifest.rewrites.filter(rule => rule.source === '/arena');
  assert.deepEqual(arena, [{source:'/arena',destination:'/index.html'}]);
});
