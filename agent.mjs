import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {SPEC,clean} from './web/params.js';

// CLIs get the environment as it was before .env, so a key meant for the API options never changes how they sign in or bill.
const CLI_ENV={...process.env};
try{process.loadEnvFile(new URL('.env',import.meta.url));}catch{}
for(const k of Object.keys(process.env))if(process.env[k]===''&&!(k in CLI_ENV))delete process.env[k];

const SCHEMA={type:'object',additionalProperties:false,required:['message','changes','done'],properties:{
  message:{type:'string',description:'One or two plain sentences to the user: what you changed and why.'},
  changes:{type:'array',items:{type:'object',additionalProperties:false,required:['name','value'],properties:{name:{type:'string',enum:SPEC.map(s=>s.name)},value:{type:'number'}}}},
  done:{type:'boolean',description:'true when the picture matches the request; false to see the result and adjust again.'}}};
const SYSTEM=`You are the colourist inside GradeLab, a video colour grading app. You change the look only by setting the controls below.
The picture has the ungraded frame on the left and the current grade on the right. Judge the right side against the request, then set only the controls that need to change, as absolute values.
Never claim to reshape a body, retouch or add anything: these controls only affect light, colour, contrast and framing. If a request needs something else, say so and make no changes.
Prefer natural results: no clipped skin, halos or blotches.
Controls (name: range, default - effect):
${SPEC.map(s=>`${s.name}: ${s.min}..${s.max}, ${s.def} - ${s.help}`).join('\n')}
Answer with one JSON object only: {"message": string, "changes": [{"name": string, "value": number}], "done": boolean}`;

const env=k=>process.env[k]?.trim()||'';
function run(cmd,args,input,ms=180000){return new Promise((ok,no)=>{
  const c=spawn(cmd,args,{cwd:tmpdir(),env:CLI_ENV,stdio:['pipe','pipe','pipe']});let out='',err='';
  const t=setTimeout(()=>{c.kill();no(Error(`${cmd} took too long and was stopped.`));},ms);
  c.stdout.on('data',d=>out+=d);c.stderr.on('data',d=>err+=d);c.stdin.on('error',()=>{});
  c.on('error',e=>{clearTimeout(t);no(e.code==='ENOENT'?Error(`${cmd} is not installed or not on PATH.`):e);});
  c.on('close',code=>{clearTimeout(t);code?no(Error(`${cmd} failed: ${(err||out).trim().slice(-400)}`)):ok(out);});
  c.stdin.end(input??'');});}
const has=c=>run(c,['--version'],'',15000).then(()=>true,()=>false);
const claudeText=r=>{if(r.stop_reason==='refusal')throw Error('The model declined this request.');if(!['end_turn','stop_sequence'].includes(r.stop_reason))throw Error('The model stopped early ('+r.stop_reason+'). Try again.');return r.content.filter(b=>b.type==='text').map(b=>b.text).join('');};
async function viaSdk(client,model,text,img){return claudeText(await client.messages.create({model,max_tokens:16000,system:SYSTEM,
  output_config:{effort:'medium',format:{type:'json_schema',schema:SCHEMA}},
  messages:[{role:'user',content:[...(img?[{type:'image',source:{type:'base64',media_type:'image/jpeg',data:img}}]:[]),{type:'text',text}]}]}));}

export const PROVIDERS={
  'claude-cli':{label:'Claude Code CLI',setup:'Install Claude Code, then run "claude" once to sign in.',ready:()=>has('claude'),
    async ask(text,img){
      const msg={type:'user',message:{role:'user',content:[...(img?[{type:'image',source:{type:'base64',media_type:'image/jpeg',data:img}}]:[]),{type:'text',text}]}};
      // no tools, no project settings, no MCP: it can only answer
      const args=['-p','--tools','','--setting-sources','','--strict-mcp-config','--no-session-persistence','--system-prompt',SYSTEM,'--input-format','stream-json','--output-format','stream-json','--verbose'];
      if(env('CLAUDE_MODEL'))args.push('--model',env('CLAUDE_MODEL'));
      const out=await run('claude',args,JSON.stringify(msg)+'\n');
      const res=out.trim().split('\n').map(l=>{try{return JSON.parse(l)}catch{}}).find(l=>l?.type==='result');
      if(!res||res.is_error)throw Error('Claude CLI: '+(res?.result||'no answer'));return res.result;}},
  'codex-cli':{label:'Codex CLI',setup:'Install Codex (npm i -g @openai/codex), then run "codex login".',ready:()=>has('codex'),
    async ask(text,img){const d=await mkdtemp(path.join(tmpdir(),'gradelab-'));try{
      const out=path.join(d,'out.txt'),sch=path.join(d,'schema.json');await writeFile(sch,JSON.stringify(SCHEMA));
      const args=['exec','--skip-git-repo-check','--ephemeral','--sandbox','read-only','--output-schema',sch,'--output-last-message',out];
      if(env('CODEX_MODEL'))args.push('--model',env('CODEX_MODEL'));
      if(img){const f=path.join(d,'frame.jpg');await writeFile(f,Buffer.from(img,'base64'));args.push('--image',f);}
      args.push('-');await run('codex',args,SYSTEM+'\n\nDo not run commands or read files.\n\n'+text);return await readFile(out,'utf8');
    }finally{await rm(d,{recursive:true,force:true});}}},
  'foundry-claude':{label:'Microsoft Foundry: Claude',setup:'Set ANTHROPIC_FOUNDRY_API_KEY and ANTHROPIC_FOUNDRY_RESOURCE in .env.',ready:async()=>!!(env('ANTHROPIC_FOUNDRY_API_KEY')&&(env('ANTHROPIC_FOUNDRY_RESOURCE')||env('ANTHROPIC_FOUNDRY_BASE_URL'))),
    async ask(text,img){const {default:AnthropicFoundry}=await import('@anthropic-ai/foundry-sdk');return viaSdk(new AnthropicFoundry(),env('FOUNDRY_CLAUDE_DEPLOYMENT')||'claude-opus-5-5',text,img);}},
  'foundry-openai':{label:'Microsoft Foundry: OpenAI model',setup:'Set FOUNDRY_OPENAI_ENDPOINT, FOUNDRY_OPENAI_API_KEY and FOUNDRY_OPENAI_DEPLOYMENT in .env.',ready:async()=>!!(env('FOUNDRY_OPENAI_ENDPOINT')&&env('FOUNDRY_OPENAI_API_KEY')&&env('FOUNDRY_OPENAI_DEPLOYMENT')),
    async ask(text,img){const r=await fetch(env('FOUNDRY_OPENAI_ENDPOINT').replace(/\/+$/,'').replace(/\/openai(\/v1)?$/,'')+'/openai/v1/chat/completions',{method:'POST',signal:AbortSignal.timeout(180000),headers:{'content-type':'application/json','api-key':env('FOUNDRY_OPENAI_API_KEY')},body:JSON.stringify({model:env('FOUNDRY_OPENAI_DEPLOYMENT'),
        response_format:{type:'json_schema',json_schema:{name:'grade',strict:true,schema:SCHEMA}},
        messages:[{role:'system',content:SYSTEM},{role:'user',content:[{type:'text',text},...(img?[{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+img}}]:[])]}]})});
      const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(`Foundry returned ${r.status}: ${j.error?.message||r.statusText}`);
      const m=j.choices?.[0]?.message;if(!m?.content)throw Error(m?.refusal||'Foundry returned an empty answer.');return m.content;}},
  'anthropic':{label:'Anthropic API key',setup:'Set ANTHROPIC_API_KEY in .env.',ready:async()=>!!env('ANTHROPIC_API_KEY'),
    async ask(text,img){const {default:Anthropic}=await import('@anthropic-ai/sdk');return viaSdk(new Anthropic(),env('ANTHROPIC_MODEL')||'claude-opus-5-6',text,img);}},
};
export async function listProviders(){return Promise.all(Object.entries(PROVIDERS).map(async([id,p])=>({id,label:p.label,setup:p.setup,ready:await p.ready()})));}
export function parseReply(raw){
  let j;try{j=JSON.parse(raw);}catch{const a=raw.indexOf('{'),b=raw.lastIndexOf('}');try{j=JSON.parse(raw.slice(a,b+1));}catch{throw Error('The agent did not answer in the expected format. Try again.');}}
  const list=Array.isArray(j.changes)?j.changes:[];
  return{message:String(j.message||'').slice(0,1500),changes:clean(Object.fromEntries(list.map(c=>[c?.name,c?.value]))),done:j.done!==false};}
export async function askAgent({provider,prompt,params,image,history=[],pass=1,passes=1}){
  const p=Object.hasOwn(PROVIDERS,provider)&&PROVIDERS[provider];if(!p)throw Error('Unknown agent: '+provider);
  const past=history.slice(-8).map(h=>`${h.role}: ${h.text}`).join('\n');
  const text=`${past?`Conversation so far:\n${past}\n\n`:''}Current values: ${JSON.stringify(params)}\n\nRequest: ${prompt}\n\n${pass>1?`This is look ${pass} of ${passes}, after your previous changes. Fix what is still off, or return no changes and done=true.`:`You get up to ${passes} look(s).`}${image?'':'\nNo picture was shared, so rely on the values alone.'}`;
  return parseReply(await p.ask(text,image));}
