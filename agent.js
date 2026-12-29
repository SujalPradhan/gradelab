// Turns a plain request into control values. The model can only return names and numbers from the list.
import {SPEC,clean} from './params.js';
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
/** 'claude' on a Claude page, 'aipipe' elsewhere, null if Claude is unavailable here. */
export async function connect(){if(!onClaude)return'aipipe';sample=await window.claude.use('sample').catch(()=>null);return sample?'claude':null;}
async function viaClaude(text,blob){const o={cache:false,modelTier:'default'};let seen=false;if(blob&&(await sample.limits()).images){o.images=[blob];seen=true;}
  try{return(await sample(SYSTEM+'\n\n'+text+(seen?'':'\nNo picture is available, so rely on the values alone.'),o)).text;}
  catch(e){throw Error({not_granted:'Claude was not allowed to answer. Ask again and accept the prompt.',rate_limited:'Claude is busy or your limit is reached. Try again in a little while.'}[e.code]||e.message||'Claude could not answer.');}}
async function viaPipe(text,blob,{token,model}){
  if(!token)throw Error('Add your AI Pipe token first, under AI Pipe settings.');
  const url=blob&&await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(blob);});
  const m=model||'gpt-5.4-mini',base=m.includes('/')?'openrouter':'openai'; // provider/model names go through OpenRouter
  let r;try{r=await fetch(`https://aipipe.org/${base}/v1/chat/completions`,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({model:m,response_format:{type:'json_object'},messages:[{role:'system',content:SYSTEM},{role:'user',content:[{type:'text',text},...(url?[{type:'image_url',image_url:{url}}]:[])]}]})});}
  catch{throw Error('AI Pipe could not be reached.');}
  const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(`AI Pipe: ${j.error?.message||j.message||r.status}`);
  const c=j.choices?.[0]?.message?.content;if(!c)throw Error('AI Pipe returned an empty answer.');return c;}
export function parse(raw){let j;try{j=JSON.parse(raw);}catch{try{j=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));}catch{throw Error('The answer was not in the expected format. Try again.');}}
  return{message:String(j?.message||'').slice(0,1500),changes:clean(Object.fromEntries((Array.isArray(j?.changes)?j.changes:[]).map(c=>[c?.name,c?.value]))),done:j?.done!==false};}
export async function ask({kind,prompt,params,blob,levels,history,pass,passes,pipe}){
  const past=history.slice(-8).map(h=>`${h.role}: ${h.text}`).join('\n');
  const text=`${past?`Conversation so far:\n${past}\n\n`:''}Measured levels of this clip: ${JSON.stringify(levels)}. ${levels.blackIn>.05||levels.whiteIn<.93?'It is log footage: natural colour needs skinSat about 2.6-3 and saturation about 1.6. A skinSat near 1 leaves the skin grey.':'It is normal video: natural colour is skinSat about 1.1 and saturation 1.'}
Current values: ${JSON.stringify(params)}\n\nRequest: ${prompt}\n\n${pass>1?`This is look ${pass} of ${passes}, after your previous changes. If it already fits the request, return no changes and done=true. Otherwise fix only what is clearly wrong, in at most 5 changes.`:`You get up to ${passes} looks.`}`+(blob?'':'\nNo picture was shared, so rely on the values alone.');
  return parse(await(kind==='claude'?viaClaude(text,blob):viaPipe(text,blob,pipe)));}
