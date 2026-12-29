// Ways to connect an AI on the hosted page: sign in with AI Pipe or OpenRouter (no copy and paste), or paste a key.
// Nothing here is sent anywhere except to the provider the key belongs to.

/** Clean up whatever was pasted: spaces, line breaks, quotes, a leading "Bearer", a whole "KEY=value" line. */
export function tidy(raw){
  let t=String(raw??'').trim().replace(/^[A-Z_]*(KEY|TOKEN)\s*[=:]\s*/i,'').replace(/^["'`]+|["'`,;]+$/g,'').replace(/^bearer\s+/i,'');
  return t.replace(/\s+/g,'');
}
function b64json(s){try{const p=s.replace(/-/g,'+').replace(/_/g,'/');return JSON.parse(atob(p+'='.repeat((4-p.length%4)%4)));}catch{return null;}}
/** What kind of key this is, and when it runs out if it says so. */
export function inspect(raw,now=Date.now()){
  const key=tidy(raw);
  if(!key)return{key,kind:null,problem:'empty'};
  if(/^sk-or-/.test(key))return{key,kind:'openrouter'};
  if(/^sk-ant-/.test(key))return{key,kind:'anthropic'};
  if(/^sk-/.test(key))return{key,kind:'openai'};
  const parts=key.split('.');
  if(parts.length===3){const body=b64json(parts[1]);if(body){const exp=typeof body.exp==='number'?body.exp*1000:null;
    return{key,kind:'aipipe',email:typeof body.email==='string'?body.email:null,expires:exp,problem:exp&&exp<now?'expired':null};}}
  if(key.length<20)return{key,kind:null,problem:'short'};
  return{key,kind:null,problem:'unknown'};
}
export const MODELS={aipipe:'gpt-5.4-mini',openai:'gpt-5.4-mini',openrouter:'openai/gpt-5.4-mini',anthropic:'claude-haiku-5-5'};
export const NAMES={aipipe:'AI Pipe',openai:'OpenAI',openrouter:'OpenRouter',anthropic:'Anthropic',claude:'your Claude plan'};
export function describe(info,now=Date.now()){
  if(info.problem==='empty')return'';
  if(info.problem==='expired')return'This AI Pipe token has expired. Sign in again to get a fresh one.';
  if(info.problem==='short')return'That looks cut off. Copy the whole token and paste it again.';
  if(info.problem==='unknown')return'This does not look like an AI Pipe token or an OpenAI, OpenRouter or Anthropic key.';
  if(info.kind==='aipipe'&&info.expires){const d=Math.round((info.expires-now)/864e5);return`AI Pipe token${info.email?' for '+info.email:''}, good for ${d<1?'less than a day':d===1?'1 more day':d+' more days'}.`;}
  return`${NAMES[info.kind]} key.`;
}

// ---- sign in and come back
const here=()=>location.origin+location.pathname;
export function aipipeSignIn(){location.href='https://aipipe.org/login?redirect='+encodeURIComponent(here());}
const rand=n=>{const a=new Uint8Array(n);crypto.getRandomValues(a);return btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
export async function openrouterSignIn(){
  const verifier=rand(48),state=rand(16),hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
  const challenge=btoa(String.fromCharCode(...hash)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  sessionStorage.setItem('gradelab-or',JSON.stringify({verifier,state}));
  location.href=`https://openrouter.ai/auth?callback_url=${encodeURIComponent(here())}&code_challenge=${challenge}&code_challenge_method=S256&state=${state}&key_label=GradeLab`;
}
/** After a sign-in redirect: returns {key} or {error}, or null if this page load is not a return from a sign-in. Clears the address bar either way. */
export async function finishSignIn(){
  const q=new URLSearchParams(location.search),clear=()=>history.replaceState(null,'',here()+location.hash);
  if(q.has('aipipe_token')){const key=tidy(q.get('aipipe_token'));clear();return key?{key,via:'AI Pipe'}:{error:'AI Pipe did not send a token back. Try signing in again.'};}
  if(q.has('code')){const saved=JSON.parse(sessionStorage.getItem('gradelab-or')||'null');sessionStorage.removeItem('gradelab-or');const code=q.get('code'),state=q.get('state');clear();
    if(!saved)return null;if(state&&state!==saved.state)return{error:'That sign-in did not start here. Try again.'};
    try{const r=await fetch('https://openrouter.ai/api/v1/auth/keys',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code,code_verifier:saved.verifier,code_challenge_method:'S256'})});
      const j=await r.json().catch(()=>({}));if(!r.ok||!j.key)throw Error(j.error?.message||r.status);return{key:j.key,via:'OpenRouter'};}
    catch(e){return{error:'OpenRouter sign-in did not finish ('+e.message+'). Try again.'};}}
  return null;
}
/** Ask the provider whether a key works, without spending anything. Resolves to a sentence, or throws one. */
export async function check(info){
  const go=async(url,headers)=>{let r;try{r=await fetch(url,{headers});}catch{throw Error(`${NAMES[info.kind]} could not be reached. Check your connection.`);}return r;};
  if(info.kind==='aipipe'){const r=await go('https://aipipe.org/usage',{authorization:'Bearer '+info.key});const j=await r.json().catch(()=>({}));
    if(r.status===401||r.status===403)throw Error('AI Pipe did not accept this token. It may have expired (they last 7 days). Sign in again.');
    if(!r.ok)throw Error('AI Pipe answered '+r.status+'. Try again in a moment.');
    const left=typeof j.limit==='number'&&typeof j.cost==='number'?` $${Math.max(0,j.limit-j.cost).toFixed(2)} of $${j.limit} left this week.`:'';return`Connected${j.email?' as '+j.email:''}.${left}`;}
  if(info.kind==='openrouter'){const r=await go('https://openrouter.ai/api/v1/key',{authorization:'Bearer '+info.key});if(r.status===401)throw Error('OpenRouter did not accept this key.');return r.ok?'Connected to OpenRouter.':'Saved. OpenRouter will be checked on your first request.';}
  return`Saved. ${NAMES[info.kind]} will be checked on your first request.`;
}
