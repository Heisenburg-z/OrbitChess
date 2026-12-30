const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {makeServer,limiter}=require('./server.cjs');
const origin='http://127.0.0.1:4300';
test('exact-origin HTTP API: auth boundaries, legal sync, no roots/legacy routes, request guard',async()=>{
 const server=makeServer({origin});await new Promise(resolve=>server.listen(4290,'127.0.0.1',resolve));
 const req=(path,{method='POST',token,body={},headers={}}={})=>fetch('http://127.0.0.1:4290'+path,{method,headers:{Connection:'close',Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},...(['POST'].includes(method)?{body:JSON.stringify(body)}:{})});
 try{
   let r=await req('/v1/health',{method:'GET'});assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);assert.equal(r.headers.get('Access-Control-Allow-Credentials'),null);
   r=await req('/v1/session',{method:'OPTIONS'});assert.equal(r.status,204);
   assert.equal((await req('/v1/session',{headers:{Origin:'https://evil.example'}})).status,403);
   assert.equal((await req('/api/local-video')).status,404);assert.equal((await req('/socket.io/')).status,404);
   assert.equal((await req('/v1/status')).status,401);
   assert.equal((await req('/v1/status',{token:'A'.repeat(43)})).status,401);
   assert.equal((await req('/v1/session',{body:{x:'a'.repeat(1500)}})).status,413);
   const a=(await(await req('/v1/session')).json()).token;
   const b=(await(await req('/v1/session')).json()).token;
   assert.equal((await(await req('/v1/join',{token:a})).json()).state,'waiting');
   const gb=(await(await req('/v1/join',{token:b})).json()).game;
   const ga=(await(await req('/v1/status',{token:a})).json()).game;
   assert.equal(ga.id,gb.id);assert.notEqual(ga.color,gb.color);
   const white=ga.color==='w'?a:b,black=white===a?b:a;
   assert.equal((await req('/v1/move',{token:black,body:{gameId:ga.id,from:'e7',to:'e5',revision:0}})).status,409);
   const move=(await(await req('/v1/move',{token:white,body:{gameId:ga.id,from:'e2',to:'e4',revision:0}})).json()).game;
   assert.equal((await(await req('/v1/status',{token:black})).json()).game.fen,move.fen);
   assert.equal((await req('/v1/move',{token:black,body:{gameId:ga.id,from:'e7',to:'e5',revision:0}})).status,409);
   assert.equal((await req('/v1/resign',{token:black,body:{gameId:ga.id}})).status,200);
   for(let i=0;i<5;i++)assert.equal((await req('/v1/session')).status,200);
   assert.equal((await req('/v1/session')).status,429);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test('bounded rate map resets; no arbitrary bearer allocations',()=>{let n=0;const allow=limiter(10,2,2,()=>n);assert.ok(allow('a'));assert.ok(allow('a'));assert.equal(allow('a'),false);assert.ok(allow('b'));assert.equal(allow('c'),false);n=11;assert.ok(allow('c'));});
test('Cloudflare mode requires exact public host and trusted edge IP; loopback health remains available',async()=>{
 const server=makeServer({origin:'https://chess.devorbit.co.za',edge:'cloudflare'});
 await new Promise(resolve=>server.listen(4290,'127.0.0.1',resolve));
 const header={Host:'chess-api.devorbit.co.za',Origin:'https://chess.devorbit.co.za'};
 const raw=(headers={})=>new Promise((resolve,reject)=>{
   const request=http.request({hostname:'127.0.0.1',port:4290,path:'/v1/health',headers:{Connection:'close',...headers}},res=>{res.resume();res.on('end',()=>resolve(res));});
   request.on('error',reject);request.end();
 });
 try{
  assert.equal((await raw()).statusCode,200);
  assert.equal((await raw(header)).statusCode,403);
  const allowed=await raw({...header,'CF-Connecting-IP':'203.0.113.42'});
  assert.equal(allowed.statusCode,200);assert.equal(allowed.headers['access-control-allow-origin'],header.Origin);
  assert.equal((await raw({...header,'CF-Connecting-IP':'invalid'})).statusCode,403);
  assert.equal((await raw({...header,Host:'api.devorbit.co.za','CF-Connecting-IP':'203.0.113.42'})).statusCode,403);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
