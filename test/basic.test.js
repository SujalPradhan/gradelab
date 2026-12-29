import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';
import {clean,DEFAULTS,PRESETS,SPEC} from '../web/params.js';
// stand-in for Microsoft Foundry: records requests, returns fixed replies in each API's shape
const seen=[];const reply=JSON.stringify({message:'Darker.',changes:[{name:'bgLight',value:.4},{name:'veins',value:99}],done:true});
const fake=http.createServer(async(q,r)=>{let b='';for await(const d of q)b+=d;seen.push({url:q.url,headers:q.headers,body:JSON.parse(b)});r.setHeader('content-type','application/json');
  r.end(JSON.stringify(q.url.includes('/openai/')?{choices:[{message:{content:reply}}]}:{id:'m',type:'message',role:'assistant',model:'x',stop_reason:'end_turn',content:[{type:'text',text:reply}],usage:{input_tokens:1,output_tokens:1}}));});
await new Promise(r=>fake.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+fake.address().port;
Object.assign(process.env,{ANTHROPIC_FOUNDRY_API_KEY:'k1',ANTHROPIC_FOUNDRY_BASE_URL:base+'/anthropic/',FOUNDRY_CLAUDE_DEPLOYMENT:'my-claude',FOUNDRY_OPENAI_ENDPOINT:base+'/',FOUNDRY_OPENAI_API_KEY:'k2',FOUNDRY_OPENAI_DEPLOYMENT:'my-gpt'});delete process.env.ANTHROPIC_FOUNDRY_RESOURCE;
const {askAgent,parseReply}=await import('../agent.mjs');const {serve,ephemeral}=await import('../server.mjs');ephemeral();const s=await serve(0);
test.after(()=>{fake.close();fake.closeAllConnections();s.server.close();s.server.closeAllConnections();});
test('values are whitelisted and clamped',()=>{assert.deepEqual(clean({veins:99,nope:1,__proto__:{a:1},contrast:'x',exposure:NaN,skinOn:true,bgLight:'0.5'}),{veins:2.5,skinOn:1,bgLight:.5});for(const p of Object.values(PRESETS))assert.deepEqual(clean(p),p);assert.equal(SPEC.length,Object.keys(DEFAULTS).length);});
test('replies wrapped in prose still parse, junk does not',()=>{assert.equal(parseReply('Sure:\n```json\n'+reply+'\n```').changes.veins,2.5);assert.throws(()=>parseReply('no'));});
for(const[id,url,h,k,m]of[['foundry-claude','/anthropic/v1/messages',null,'k1','my-claude'],['foundry-openai','/openai/v1/chat/completions','api-key','k2','my-gpt']])test(id+' request shape',async()=>{
  const r=await askAgent({provider:id,prompt:'darker',params:DEFAULTS,image:'AAAA'});assert.deepEqual(r.changes,{bgLight:.4,veins:2.5});const q=seen.at(-1);assert.equal(q.url,url);assert.equal(q.body.model,m);assert.ok(JSON.stringify(q.body).includes('AAAA'));assert.ok(h?q.headers[h]===k:Object.values(q.headers).includes(k));});
const call=(opt,b)=>new Promise(r=>{const q=http.request({port:s.port,host:'127.0.0.1',...opt},x=>{x.resume();r(x.statusCode);});q.end(b);});
test('other sites and hostnames are refused',async()=>{const host='localhost:'+s.port;assert.equal(await call({path:'/api/state',headers:{host}}),200);assert.equal(await call({path:'/api/state',headers:{host:'evil.com'}}),403);
  assert.equal(await call({path:'/api/params',method:'POST',headers:{host,origin:'http://evil.com'}},'{}'),403);assert.equal(await call({path:'/..%2f.env.example',headers:{host}}),404);assert.equal(await call({path:'/%2e%2e/server.mjs',headers:{host}}),404);});
