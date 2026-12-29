// Turns a plain request into control values. The model can only return names and numbers from the list.
import {SPEC,clean} from './params.js';
import {MODELS,NAMES} from './auth.js';
const SYSTEM=`You are the colourist inside GradeLab, a video colour grading app. You change the look only by setting the controls below.
The picture has the ungraded frame on the left and the current grade on the right. Judge the right side against the request, then set only the controls that need to change, as absolute values.
Never claim to reshape a body, retouch or add anything: these controls only affect light, colour, contrast and framing. If a request needs something else, say so and make no changes.
If the clip is still untouched log (contrast 0, saturation 1), build the whole look: set blackIn and whiteIn to the measured levels you are given, then contrast, colour, skin and scene. The defaults listed are a finished gym look for log footage and a good guide. If it is already graded, change only what the request needs.
Prefer natural results: no clipped skin, halos or blotches.
Controls (name: range, default - effect):
${SPEC.map(s=>`${s.name}: ${s.min}..${s.max}, ${s.def} - ${s.help}`).join('\n')}
Answer with one JSON object only: {"message": one or two plain sentences on what you changed and why, "changes": [{"name": string, "value": number}], "done": true when the picture matches the request, false to see the result and adjust again}`;
let sample=null;
export const onClaude=!!window.claude?.use;
/** 'claude' on a Claude page, 'key' elsewhere, null if Claude is unavailable here. */
export async function connect(){if(!onClaude)return'key';sample=await window.claude.use('sample').catch(()=>null);return sample?'claude':null;}
async function viaClaude(text,blob){const o={cache:false,modelTier:'default'};let seen=false;if(blob&&(await sample.limits()).images){o.images=[blob];seen=true;}
  try{return(await sample(SYSTEM+'\n\n'+text+(seen?'':'\nNo picture is available, so rely on the values alone.'),o)).text;}
  catch(e){throw Error({not_granted:'Claude was not allowed to answer. Ask again and accept the prompt.',rate_limited:'Claude is busy or your limit is reached. Try again in a little while.'}[e.code]||e.message||'Claude could not answer.');}}
const reasons=(name,status,msg)=>status===401||status===403?`${name} did not accept the key.${name==='AI Pipe'?' AI Pipe tokens last 7 days, so it may have expired. Sign in again under Connect AI.':' Check it under Connect AI.'}`
  :status===402||status===429?`${name}: your limit is used up or the service is busy. Try later, or connect another way.`:`${name}: ${msg||status}`;
/** One request to whichever provider the key belongs to. ai = {kind, key, model}. */
async function viaKey(text,blob,{kind,key,model}){
  if(!key)throw Error('Connect an AI first: tap Connect AI at the top.');
  const url=blob&&await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(blob);});
  const m=model||MODELS[kind],name=NAMES[kind];let req;
  if(kind==='anthropic')req=['https://api.anthropic.com/v1/messages',{'x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
    {model:m,max_tokens:1500,system:SYSTEM,messages:[{role:'user',content:[...(url?[{type:'image',source:{type:'base64',media_type:'image/jpeg',data:url.split(',')[1]}}]:[]),{type:'text',text}]}]}];
  else{const base=kind==='openai'?'https://api.openai.com/v1':kind==='openrouter'?'https://openrouter.ai/api/v1':`https://aipipe.org/${m.includes('/')?'openrouter':'openai'}/v1`; // provider/model names go through OpenRouter
    req=[base+'/chat/completions',{authorization:'Bearer '+key},{model:m,response_format:{type:'json_object'},messages:[{role:'system',content:SYSTEM},{role:'user',content:[{type:'text',text},...(url?[{type:'image_url',image_url:{url}}]:[])]}]}];}
  let r;try{r=await fetch(req[0],{method:'POST',headers:{'content-type':'application/json',...req[1]},body:JSON.stringify(req[2])});}
  catch{throw Error(`${name} could not be reached. Check your connection.`);}
  const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(reasons(name,r.status,j.error?.message||j.message));
  const c=kind==='anthropic'?j.content?.find?.(b=>b.type==='text')?.text:j.choices?.[0]?.message?.content;if(!c)throw Error(`${name} returned an empty answer.`);return c;}
export function parse(raw){let j;try{j=JSON.parse(raw);}catch{try{j=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));}catch{throw Error('The answer was not in the expected format. Try again.');}}
  return{message:String(j?.message||'').slice(0,1500),changes:clean(Object.fromEntries((Array.isArray(j?.changes)?j.changes:[]).map(c=>[c?.name,c?.value]))),done:j?.done!==false};}
export async function ask({kind,prompt,params,blob,levels,history,pass,passes,ai}){
  const past=history.slice(-8).map(h=>`${h.role}: ${h.text}`).join('\n');
  const text=`${past?`Conversation so far:\n${past}\n\n`:''}Measured levels of this clip: ${JSON.stringify(levels)}. ${levels.blackIn>.05||levels.whiteIn<.93?'It is log footage: natural colour needs skinSat about 2.6-3 and saturation about 1.6. A skinSat near 1 leaves the skin grey.':'It is normal video: natural colour is skinSat about 1.1 and saturation 1.'}
Current values: ${JSON.stringify(params)}\n\nRequest: ${prompt}\n\n${pass>1?`This is look ${pass} of ${passes}, after your previous changes. If it already fits the request, return no changes and done=true. Otherwise fix only what is clearly wrong, in at most 5 changes.`:`You get up to ${passes} looks.`}`+(blob?'':'\nNo picture was shared, so rely on the values alone.');
  return parse(await(kind==='claude'?viaClaude(text,blob):viaKey(text,blob,ai)));}
