import {Engine} from './engine.js';
import {SPEC,DEFAULTS,PRESETS,clean} from './params.js';
import {ask,connect,onClaude} from './agent.js';
import {exportVideo} from './exporter.js';
const $=id=>document.getElementById(id),v=$('v'),view=$('view');
let P={...DEFAULTS},media=null,eng,exporting=false,showMask=false,orig=false,dirty=false,undo=[],history=[],busy=false,kind=null,file=null,stopper=null,result=null;
const store={get(k){try{return localStorage.getItem('gradelab-'+k);}catch{return null;}},set(k,v){try{localStorage.setItem('gradelab-'+k,v);}catch{}}};
const toast=m=>{const t=$('toast');t.textContent=m;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>t.hidden=true,7000);};
const guard=f=>(...a)=>Promise.resolve(f(...a)).catch(e=>toast(e.message));

// ---- drawing
function draw(){if(exporting||!eng?.w)return;eng.render(P,{mask:showMask,original:orig});}
const redraw=()=>{if(!dirty){dirty=true;requestAnimationFrame(()=>{dirty=false;draw();});}};
function grab(){if(exporting)return;if(v.readyState>=2){eng.load(v);draw();}}
function loop(){grab();if('requestVideoFrameCallback'in v)v.requestVideoFrameCallback(loop);else requestAnimationFrame(loop);}
const fmt=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
v.addEventListener('timeupdate',()=>{if(!v.duration)return;$('seek').value=v.currentTime/v.duration;$('time').textContent=`${fmt(v.currentTime)} / ${fmt(v.duration)}`;});
v.addEventListener('seeked',grab);for(const e of['play','pause'])v.addEventListener(e,()=>$('play').textContent=v.paused?'Play':'Pause');

// ---- settings
const rows={};let group,box;
for(const s of SPEC){if(s.group!==group){group=s.group;const d=document.createElement('details');d.open=['Light','Skin','Scene'].includes(group);const h=document.createElement('summary');h.textContent=group;d.append(h);$('controls').append(d);box=d;}
  const l=document.createElement('label');l.className='ct';l.title=s.help;const n=document.createElement('span');n.textContent=s.label;const i=Object.assign(document.createElement('input'),{type:'range',min:s.min,max:s.max,step:s.step});const o=document.createElement('output');l.append(n,i,o);box.append(l);rows[s.name]={i,o,l};
  i.addEventListener('pointerdown',mark);i.addEventListener('keydown',e=>{if(e.key.startsWith('Arrow')&&!e.repeat)mark();});i.addEventListener('input',()=>{P={...P,[s.name]:+i.value};paint();keep();});
  l.addEventListener('dblclick',()=>set({[s.name]:s.def}));}
function mark(){undo.push({...P});if(undo.length>60)undo.shift();$('undo').disabled=false;}
function paint(){for(const s of SPEC){const r=rows[s.name];r.i.value=P[s.name];r.o.textContent=+P[s.name].toFixed(2);r.l.classList.toggle('hot',P[s.name]!==s.def);}redraw();}
let timer;const keep=()=>{clearTimeout(timer);timer=setTimeout(()=>store.set('look',JSON.stringify(P)),300);};
function set(c){mark();P={...P,...clean(c)};paint();keep();}

// ---- media
async function open(f,name,fresh=true){
  $('name').textContent='Opening '+name;const url=URL.createObjectURL(f),old=v.src;v.pause();v.src=url;
  const ok=await new Promise(r=>{v.onloadeddata=()=>r(v.videoWidth>0);v.onerror=()=>r(false);v.load();});
  if(!ok){if(old&&file){v.src=old;$('name').textContent=media.name;}else $('name').textContent='No video open';throw Error('This browser cannot play that clip. If it is HEVC, try Chrome on your phone, or save an H.264 copy.');}
  if(old)URL.revokeObjectURL(old);file=f;history=[];media={name,width:v.videoWidth,height:v.videoHeight,duration:v.duration};
  $('name').textContent=`${name}, ${media.width}×${media.height}`;$('empty').hidden=true;$('from').value=0;$('to').value=(Math.floor(v.duration*10)/10).toFixed(1);
  await go(v.duration/2);eng.load(v);
  if(fresh){const l=eng.levels(),flat=l.blackIn>.05||l.whiteIn<.93;set(flat?l:{...l,saturation:1,skinSat:1.15});}
  draw();for(const i of['play','seek','export'])$(i).disabled=false;}
// wait until the frame at this time has really been drawn
const go=t=>new Promise(r=>{let d=false;const f=()=>{if(!d){d=true;r();}};v.addEventListener('seeked',()=>setTimeout(f,60),{once:true});setTimeout(f,4000);v.currentTime=t;});
async function download(url,on,signal){const r=await fetch(url,{signal});if(!r.ok)throw Error('The demo clip did not load. Check your connection and try again.');const n=+r.headers.get('content-length')||0,rd=r.body.getReader(),parts=[];let got=0;
  for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;on(`${(got/1e6).toFixed(1)}${n?' of '+(n/1e6).toFixed(1):''} MB`);}
  return new Blob(parts,{type:'video/mp4'});}
// The demo is edited on a light copy. The full-quality clip is fetched once, at the first export.
let light=null;
async function demo(){const f=await download('demo-light.mp4',t=>$('empty').textContent='Loading the demo clip, '+t);if(!file){await open(f,'Demo clip',!store.get('look'));light=f;}}
async function source(on,signal){if(file===light){const f=await download('demo.mp4',on,signal);file=f;light=null;}return file;}

// ---- agent
function shot(){const H=900,W=Math.round(H*eng.w/eng.h),c=document.createElement('canvas');const w=Math.min(W,1100),h=Math.round(w*eng.h/eng.w);c.width=w*2+8;c.height=h;const x=c.getContext('2d');
  eng.render(P,{original:true});x.drawImage(eng.canvas,0,0,w,h);eng.render(P);x.drawImage(eng.canvas,w+8,0,w,h);draw();return new Promise(r=>c.toBlob(r,'image/jpeg',.88));}
async function agent(prompt,onReply,passes=2){
  if(!media)throw Error('Open a video first.');v.pause();mark();
  for(let pass=1;pass<=passes;pass++){
    const r=await ask({kind,prompt,params:P,pass,passes,history,blob:$('share').checked?await shot():null,pipe:{token:$('token').value.trim(),model:$('model').value.trim()}});r.before=Object.fromEntries(Object.keys(r.changes).map(k=>[k,P[k]]));P={...P,...r.changes};paint();draw();keep();onReply(r);
    history.push({role:'user',text:pass>1?'(second look)':prompt},{role:'agent',text:r.message+' '+JSON.stringify(r.changes)});if(r.done||!Object.keys(r.changes).length)break;}}
function say(t,cls){const p=document.createElement('p');p.textContent=t;if(cls)p.className=cls;$('log').append(p);$('log').scrollTop=1e6;return p;}
$('ask').addEventListener('submit',async e=>{e.preventDefault();const t=$('prompt').value.trim();if(!t||busy)return;if(!media)return toast('Open a video first.');busy=true;$('send').disabled=true;$('prompt').value='';say(t,'you');const w=say('Looking at the frame…','hint');
  try{await agent(t,r=>{w.remove();say(r.message);const u=document.createElement('ul');for(const[k,x]of Object.entries(r.changes)){const li=document.createElement('li');li.textContent=`${SPEC.find(s=>s.name===k).label}: ${+r.before[k].toFixed(2)} → ${+x.toFixed(2)}`;u.append(li);}$('log').append(u);$('log').append(w);if(r.done)w.remove();$('log').scrollTop=1e6;});}
  catch(err){say(err.message,'err');}finally{w.remove();busy=false;$('send').disabled=false;}});
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('ask').requestSubmit();}});
for(const k of['token','model']){$(k).value=store.get(k)||'';$(k).addEventListener('change',()=>store.set(k,$(k).value.trim()));}
connect().then(k=>{kind=k;$('pipe').hidden=k!=='aipipe';$('pipe').open=k==='aipipe'&&!$('token').value;$('send').disabled=!k;if(!k){$('setup').hidden=false;$('setup').textContent='The assistant is not available in this view. The sliders and export still work.';}});

// ---- export
$('export').onclick=()=>{$('save').hidden=true;$('go').hidden=false;$('prog').hidden=true;$('exmsg').textContent='Made on this device from the full clip. Keep this page open and in front.';$('dlg').showModal();};
$('go').onclick=async()=>{const start=Math.max(0,+$('from').value||0),to=Math.min(media.duration,+$('to').value||media.duration),end=media.duration-to<.11?media.duration:to;if(end-start<.1)return void($('exmsg').textContent='The end must be after the start.');
  v.pause();$('go').disabled=true;$('prog').hidden=false;$('prog').value=0;$('cancel').textContent='Stop';exporting=true;stopper=new AbortController();let t0=0;
  try{const src=await source(t=>$('exmsg').textContent='Getting the full-quality clip, '+t,stopper.signal);result=await exportVideo({file:src,params:{...P},start,end,quality:$('quality').value,width:media.width,height:media.height,signal:stopper.signal,onProgress:p=>{t0||=performance.now();$('prog').value=p;const s=(performance.now()-t0)/1000*(1-p)/Math.max(p,.001);$('exmsg').textContent=`${Math.round(p*100)}%`+(p>.03?`, about ${s>90?Math.round(s/60)+' min':Math.ceil(s)+' s'} left`:'');}});
    $('exmsg').textContent=`Ready, ${(result.blob.size/1e6).toFixed(1)} MB.`+(result.silent?' This browser could not include the sound.':'');$('save').hidden=false;$('go').hidden=true;}
  catch(e){$('exmsg').textContent=e.name==='AbortError'?'Export stopped.':e.message;}finally{exporting=false;stopper=null;$('go').disabled=false;$('cancel').textContent='Close';grab();}};
$('save').onclick=async()=>{const filename='graded.mp4';
  if(!onClaude){const a=document.createElement('a');a.href=URL.createObjectURL(result.blob);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);return;}
  try{const d=await window.claude.use('downloads');if(!d)throw{code:'unavailable'};await d.save({filename,data:result.blob});$('exmsg').textContent='Saved.';}
  catch(e){$('exmsg').textContent=e.code==='declined'?'Not saved. Tap Save video to try again.':['host_unavailable','unavailable'].includes(e.code)?'This app cannot save files. Open this page in your phone browser at claude.ai and export there.':'Could not save: '+(e.message||e.code);}};
$('cancel').onclick=()=>{if(stopper)stopper.abort();else $('dlg').close();};$('dlg').addEventListener('cancel',e=>{if(exporting)e.preventDefault();});

// ---- buttons
$('file').onchange=guard(async e=>{const f=e.target.files[0];e.target.value='';if(f)await open(f,f.name);});
for(const t of['dragover','dragleave','drop'])addEventListener(t,e=>{e.preventDefault();view.classList.toggle('drop',t==='dragover');if(t==='drop'&&e.dataTransfer.files[0])guard(open)(e.dataTransfer.files[0],e.dataTransfer.files[0].name);});
$('play').onclick=guard(()=>v.paused?v.play():v.pause());$('seek').oninput=e=>{v.currentTime=e.target.value*v.duration;};
const hold=x=>()=>{orig=x;draw();};$('orig').onpointerdown=hold(true);for(const t of['pointerup','pointerleave','pointercancel','blur','keyup'])$('orig').addEventListener(t,hold(false));$('orig').onkeydown=e=>{if(e.key===' '||e.key==='Enter')hold(true)();};
$('mask').onclick=()=>{showMask=!showMask;$('mask').setAttribute('aria-pressed',showMask);draw();};
let aiming=false;const aim=x=>{aiming=x;$('aim').setAttribute('aria-pressed',x);$('c').style.cursor=x?'crosshair':'';};$('aim').onclick=()=>aim(!aiming);
$('c').onclick=guard(async e=>{if(!aiming||!eng.w)return;aim(false);const r=$('c').getBoundingClientRect(),s=Math.min(r.width/eng.w,r.height/eng.h),w=eng.w*s,h=eng.h*s,x=(e.clientX-r.left-(r.width-w)/2)/w,y=(e.clientY-r.top-(r.height-h)/2)/h;if(x<0||y<0||x>1||y>1)return;const z=1/P.zoom;await set({subjectX:+((1-z)*P.cropX+x*z).toFixed(3),subjectY:+((1-z)*P.cropY+y*z).toFixed(3)});});
for(const n in PRESETS)$('preset').add(new Option(n,n));$('preset').onchange=guard(async e=>{const n=e.target.value;e.target.value='';if(n)await set(PRESETS[n]);});
$('levels').onclick=guard(async()=>{if(media)await set(eng.levels());});$('reset').onclick=guard(()=>set({...DEFAULTS}));
$('undo').onclick=guard(async()=>{const u=undo.pop();$('undo').disabled=!undo.length;if(!u)return;P=u;paint();keep();});

// ---- start
try{eng=new Engine($('c'));try{P={...DEFAULTS,...clean(JSON.parse(store.get('look')))};}catch{}paint();
  window.claude?.hot?.snapshot?.(()=>({look:P}));await demo();loop();}
catch(e){toast(e.message);$('empty').textContent=e.message;if(eng)loop();}
