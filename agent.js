// Turns a plain request into control values. The model can only return names and numbers from the list.
import {clean} from './params.js';
import {SYSTEM} from './prompt.js';
import {PROXY} from './config.js';
let sample=null;
export const onClaude=!!window.claude?.use;
/** 'claude' on a Claude page, 'proxy' where GradeLab's own server is set up, null otherwise (suggestions then replay saved looks). */
export async function connect(){if(!onClaude)return PROXY?'proxy':null;sample=await window.claude.use('sample').catch(()=>null);return sample?'claude':null;}
async function viaClaude(text,blob){const o={cache:false,modelTier:'default'};let seen=false;if(blob&&(await sample.limits()).images){o.images=[blob];seen=true;}
  try{return(await sample(SYSTEM+'\n\n'+text+(seen?'':'\nNo picture is available, so rely on the values alone.'),o)).text;}
  catch(e){throw Error({not_granted:'Claude was not allowed to answer. Ask again and accept the prompt.',rate_limited:'Claude is busy or your limit is reached. Try again in a little while.'}[e.code]||e.message||'Claude could not answer.');}}
const SAY={busy:'Lots of people are trying GradeLab right now. Try again in a few minutes. The suggestions still replay saved looks.',
  limit:'You have used the free tries for now. Try again later. The suggestions still replay saved looks.',
  resting:'The assistant is resting right now, so the suggestions replay saved looks instead.'};
/** One request to GradeLab's own server, which holds the key and keeps the limits. */
async function viaProxy(text,blob){
  const image=blob&&await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(blob);});
  let r;try{r=await fetch(PROXY,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text,image})});}
  catch{throw Error('The assistant could not be reached. Check your connection and try again.');}
  const j=await r.json().catch(()=>({}));
  if(!r.ok){const e=Error(SAY[j.say]||SAY.resting);e.replay=true;e.reason=j.error;throw e;}
  if(!j.content)throw Error('The assistant returned an empty answer. Try again.');return j.content;}
export function parse(raw){let j;try{j=JSON.parse(raw);}catch{try{j=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));}catch{throw Error('The answer was not in the expected format. Try again.');}}
  return{message:String(j?.message||'').slice(0,1500),changes:clean(Object.fromEntries((Array.isArray(j?.changes)?j.changes:[]).map(c=>[c?.name,c?.value]))),done:j?.done!==false};}
export async function ask({kind,prompt,params,blob,levels,history,pass,passes}){
  const past=history.slice(-8).map(h=>`${h.role}: ${h.text}`).join('\n');
  const text=`${past?`Conversation so far:\n${past}\n\n`:''}Measured levels of this clip: ${JSON.stringify(levels)}. ${levels.blackIn>.05||levels.whiteIn<.93?'It is log footage: natural colour needs skinSat about 2.6-3 and saturation about 1.6. A skinSat near 1 leaves the skin grey.':'It is normal video: natural colour is skinSat about 1.1 and saturation 1.'}
Current values: ${JSON.stringify(params)}\n\nRequest: ${prompt}\n\n${pass>1?`This is look ${pass} of ${passes}, after your previous changes. If it already fits the request, return no changes and done=true. Otherwise fix only what is clearly wrong, in at most 5 changes.`:`You get up to ${passes} looks.`}`+(blob?'':'\nNo picture was shared, so rely on the values alone.');
  return parse(await(kind==='claude'?viaClaude(text,blob):viaProxy(text,blob)));}
