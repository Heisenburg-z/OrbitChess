const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const create = () => new Promise(resolve => {
  const server = http.createServer((req,res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.end('fixture');
  }).listen(0,'127.0.0.1',()=>resolve(server));
});
const request = (p,method,origin) => fetch('http://127.0.0.1:4280'+p,{method,headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
test('gateway hosted opt-in is limited to game routes and exact origin, never wildcard or credentials', async () => {
  const upstream = await create();
  const frontend='https://chess.devorbit.co.za';
  const url='http://127.0.0.1:'+upstream.address().port;
  const gateway=spawn(process.execPath,[path.join(__dirname,'private-gateway.cjs')],{env:{...process.env,ORBITCHESS_GATEWAY_WEB:url,ORBITCHESS_GATEWAY_MOVEX:url,ORBITCHESS_PHONE_ORIGIN:'https://test.example.ts.net:8443',ORBITCHESS_HOSTED_FRONTEND_ORIGIN:frontend},stdio:['ignore','pipe','pipe']});
  try {
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('gateway startup timeout')),5000);
      gateway.stdout.on('data',chunk=>{if(chunk.toString().includes('listening')){clearTimeout(timeout);resolve();}});
      gateway.on('error',err=>{clearTimeout(timeout);reject(err);});
      gateway.on('exit',code=>{clearTimeout(timeout);reject(Error('gateway exited '+code));});
    });
    let res=await request('/api/matchmaking','OPTIONS',frontend);
    assert.equal(res.status,204);
    assert.equal(res.headers.get('access-control-allow-origin'),frontend);
    assert.equal(res.headers.get('access-control-allow-private-network'),'true');
    res=await request('/api/local-video','POST',frontend);
    assert.equal(res.status,200);
    assert.equal(res.headers.get('access-control-allow-origin'),frontend);
    assert.equal(res.headers.get('access-control-allow-credentials'),null);
    res=await request('/socket.io/?EIO=4&transport=polling','GET',frontend);
    assert.equal(res.status,200);
    assert.equal(res.headers.get('access-control-allow-origin'),frontend);
    assert.equal((await request('/api/auth/session','GET',frontend)).status,403);
    assert.equal((await request('/api/local-video','OPTIONS','https://chess.devorbit.co.za.evil.example')).status,403);
    assert.equal((await request('/api/matchmaking','POST','https://evil.example')).status,403);
    assert.equal((await request('/','GET','https://test.example.ts.net:8443')).status,200);
  } finally { gateway.kill(); await new Promise(resolve=>upstream.close(resolve)); }
});
