const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac, createHash } = require('node:crypto');
const { isTailnetIPv4, privateTurnConfiguration } = require('../apps/chessroulette-web/modules/LocalVideo/turn.ts');
const secret = 'ab'.repeat(32);

test('accept only a canonical Tailscale 100.64.0.0/10 IPv4 address', () => {
  for (const ip of ['100.64.0.1','100.127.255.254','100.80.1.2']) assert.equal(isTailnetIPv4(ip),true);
  for (const ip of [undefined,'127.0.0.1','0.0.0.0','100.63.0.1','100.128.0.1','100.64.256.0','100.064.0.1','https://100.64.1.2','192.168.1.1']) assert.equal(isTailnetIPv4(ip),false);
});

test('server generates coturn REST HMAC credential for one consent ticket', () => {
  const ticket='synthetic-ticket';
  const now=1_800_000_000_001;
  const config=privateTurnConfiguration('100.80.1.2',secret,ticket,now);
  assert.equal(config.iceTransportPolicy,'relay');
  assert.equal(config.bundlePolicy,'max-bundle');
  const server=config.iceServers[0];
  assert.equal(server.urls,'turn:100.80.1.2:3478?transport=tcp');
  const label=createHash('sha256').update(ticket).digest('hex').slice(0,24);
  assert.equal(server.username,Math.ceil(now/60000)*60+3600+':orbit-'+label);
  assert.equal(server.credential,createHmac('sha1',secret).update(server.username).digest('base64'));
  assert.ok(!JSON.stringify(config).includes(secret));
  assert.notEqual(privateTurnConfiguration('100.80.1.2',secret,'different',now).iceServers[0].credential,server.credential);
});

test('bad or incomplete relay configuration refuses to generate credentials', () => {
  for (const [ip,key] of [[undefined,secret],['127.0.0.1',secret],['100.80.1.2',undefined],['100.80.1.2','short']]) {
    assert.equal(privateTurnConfiguration(ip,key,'ticket'),null);
  }
});
