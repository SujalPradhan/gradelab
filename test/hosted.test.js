import test from 'node:test';import assert from 'node:assert/strict';
import {tidy,inspect,describe} from '../auth.js';
import {LOOKS,adapt,SAMPLES} from '../looks.js';
import {clean} from '../params.js';
const jwt=exp=>'eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify({email:'a@b.c',exp})).toString('base64url')+'.sig';
test('pasted tokens are cleaned up',()=>{
  for(const raw of[`  Bearer ${jwt(2e9)}\n`,`"${jwt(2e9)}"`,`AIPIPE_TOKEN=${jwt(2e9)}`,`${jwt(2e9).slice(0,30)}\n${jwt(2e9).slice(30)}`])assert.equal(tidy(raw),jwt(2e9));});
test('key kinds and expiry are recognised',()=>{
  assert.equal(inspect(jwt(2e9)).kind,'aipipe');assert.equal(inspect(jwt(1e9)).problem,'expired');assert.match(describe(inspect(jwt(1e9))),/expired/);
  assert.equal(inspect('sk-or-v1-'+'a'.repeat(40)).kind,'openrouter');assert.equal(inspect('sk-ant-api03-'+'a'.repeat(40)).kind,'anthropic');assert.equal(inspect('sk-proj-'+'a'.repeat(40)).kind,'openai');
  assert.equal(inspect('abc').problem,'short');assert.equal(inspect('').problem,'empty');assert.match(describe(inspect(jwt(Date.now()/1000+3*864e2))),/a@b.c, good for/);});
test('one-tap looks stay inside the control ranges',()=>{for(const l of Object.values(LOOKS))for(const a of[adapt(l,false),adapt(l,true),adapt(l,false,false)])assert.deepEqual(clean(a),a);
  for(const s of SAMPLES)if(s.frame)assert.deepEqual(clean(s.frame),s.frame);});
