import {Engine} from './engine.js';
import {SPEC,NEUTRAL,PRESETS,clean} from './params.js';
import {ask,connect,onClaude} from './agent.js';
import {exportVideo} from './exporter.js';
import {Cursor} from './cursor.js';
import {inspect,describe,check,aipipeSignIn,openrouterSignIn,finishSignIn,MODELS,NAMES} from './auth.js';
import {IDEAS,LOOKS,ALIAS,adapt,SAMPLES,FRAME_FOR_OTHER_CLIPS} from './looks.js';
const $=id=>document.getElementById(id),v=$('v'),view=$('view');
let P={...NEUTRAL},base={...NEUTRAL},media=null,eng,exporting=false,showMask=false,dirty=false,undo=[],history=[],busy=false,kind=null,file=null,stopper=null,result=null;
let compare=false,splitAt=.5,touchedCompare=false,isLog=false,sample=null;
const store={get(k){try{return localStorage.getItem('gradelab-'+k);}catch{return null;}},set(k,v){try{v==null?localStorage.removeItem('gradelab-'+k):localStorage.setItem('gradelab-'+k,v);}catch{}}};
const toast=m=>{const t=$('toast');t.textContent=m;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>t.hidden=true,7000);};
const guard=f=>(...a)=>Promise.resolve(f(...a)).catch(e=>toast(e.message));
const el=(tag,props={},...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;};

// ---- drawing
const graded=()=>SPEC.some(s=>s.group!=='Subject'&&s.group!=='Frame'&&P[s.name]!==base[s.name]);
function draw(){if(exporting||!eng?.w)return;eng.render(P,{mask:showMask,split:compare&&!showMask?splitAt:0});
  $('badge').hidden=!media||compare;$('badge').textContent=graded()?'Graded':media?.log?'Original log':'Original';placeSplit();}
const redraw=()=>{if(!dirty){dirty=true;requestAnimationFrame(()=>{dirty=false;draw();});}};
function grab(){if(exporting)return;if(v.readyState>=2){eng.load(v);draw();}}
function loop(){grab();if('requestVideoFrameCallback'in v)v.requestVideoFrameCallback(loop);else requestAnimationFrame(loop);}
const fmt=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
v.addEventListener('timeupdate',()=>{if(!v.duration)return;$('seek').value=v.currentTime/v.duration;$('time').textContent=`${fmt(v.currentTime)} / ${fmt(v.duration)}`;});
v.addEventListener('seeked',grab);for(const e of['play','pause'])v.addEventListener(e,()=>$('play').textContent=v.paused?'Play':'Pause');

// ---- before / after: a line on the picture, original on the left
/** Where the picture sits inside the canvas box (object-fit: contain). */
function picture(){const r=$('c').getBoundingClientRect(),vr=view.getBoundingClientRect();if(!eng?.w)return null;const s=Math.min(r.width/eng.canvas.width,r.height/eng.canvas.height),w=eng.canvas.width*s,h=eng.canvas.height*s;
  return{x:r.left-vr.left+(r.width-w)/2,y:r.top-vr.top+(r.height-h)/2,w,h,left:r.left+(r.width-w)/2,top:r.top+(r.height-h)/2};}
function placeSplit(){const b=$('split');b.hidden=!compare||showMask||!media;if(b.hidden)return;const p=picture();if(!p)return;
  Object.assign(b.style,{left:p.x+'px',top:p.y+'px',width:p.w+'px',height:p.h+'px'});$('handle').style.left=splitAt*100+'%';$('handle').setAttribute('aria-valuenow',Math.round(splitAt*100));}
function setCompare(on,byUser){compare=on;if(byUser)touchedCompare=true;$('compare').setAttribute('aria-pressed',on);draw();}
const moveSplit=x=>{const p=picture();if(!p)return;splitAt=Math.min(1,Math.max(0,(x-p.left)/p.w));draw();};
$('compare').onclick=()=>setCompare(!compare,true);
let dragging=false;
$('handle').addEventListener('pointerdown',e=>{dragging=true;$('handle').setPointerCapture(e.pointerId);e.preventDefault();});
$('handle').addEventListener('pointermove',e=>{if(dragging)moveSplit(e.clientX);});
for(const t of['pointerup','pointercancel'])$('handle').addEventListener(t,()=>dragging=false);
$('handle').addEventListener('keydown',e=>{const d={ArrowLeft:-.05,ArrowRight:.05}[e.key];if(d){splitAt=Math.min(1,Math.max(0,splitAt+d));draw();e.preventDefault();}});
addEventListener('resize',placeSplit);new ResizeObserver(placeSplit).observe(view);

// ---- settings, at three depths: suggestions, looks, then fine-tune groups (most closed)
const GROUPS={Log:'Log levels',Light:'Light',Colour:'Colour',Skin:'Skin',Scene:'Background',Subject:'Person in frame',Frame:'Crop'},OPEN=['Light'];
const rows={},boxes={};
for(const s of SPEC){let box=boxes[s.group];if(!box){const d=el('details',{open:OPEN.includes(s.group)});d.dataset.group=s.group;d.append(el('summary',{textContent:GROUPS[s.group]||s.group}));
    if(s.group==='Subject')d.append(el('p',{className:'hint',textContent:'Skin and the vignette follow the person. If the wrong parts change, tap "Point at the person", then tap them in the picture. "Show skin" paints what counts as skin.'}),
      el('div',{className:'row'},el('button',{id:'aim',type:'button',textContent:'Point at the person'}),el('button',{id:'mask',type:'button',textContent:'Show skin'})));
    if(s.group==='Log')d.append(el('p',{className:'hint',textContent:'Which input levels become black and white. Auto levels sets these from the frame.'}));
    $('controls').append(d);box=boxes[s.group]=d;}
  const i=Object.assign(document.createElement('input'),{type:'range',min:s.min,max:s.max,step:s.step}),o=el('output'),n=el('span',{textContent:s.label}),l=el('label',{className:'ct',title:s.help+' Double-click to reset.'},n,i,o);
  box.append(l);rows[s.name]={i,o,l};
  i.addEventListener('pointerdown',mark);i.addEventListener('keydown',e=>{if(e.key.startsWith('Arrow')&&!e.repeat)mark();});i.addEventListener('input',()=>{P={...P,[s.name]:+i.value};paint();keep();});
  l.addEventListener('dblclick',()=>set({[s.name]:base[s.name]}));}
$('mask').setAttribute('aria-pressed','false');$('aim').setAttribute('aria-pressed','false');
function mark(){undo.push({...P});if(undo.length>60)undo.shift();$('undo').disabled=false;}
function paint(){for(const s of SPEC){const r=rows[s.name];r.i.value=P[s.name];r.o.textContent=+P[s.name].toFixed(2);r.l.classList.toggle('hot',P[s.name]!==base[s.name]);}redraw();}
let timer;const keep=()=>{clearTimeout(timer);timer=setTimeout(()=>store.set('look2',JSON.stringify(P)),300);};
function set(c){mark();P={...P,...clean(c)};paint();keep();autoCompare();}
/** Once there is a grade, show the line so the change is obvious, unless the person chose otherwise. */
function autoCompare(){if(!touchedCompare&&!compare&&graded())setCompare(true);}

// ---- media
const ready=()=>new Promise(r=>{v.onloadeddata=()=>r(v.videoWidth>0);v.onerror=()=>r(false);v.load();});
// f is a File, or the address of a sample clip, which plays while it downloads
async function open(f,name,s=null){
  const url=typeof f==='string';$('name').textContent='Opening '+name;const old=v.src;v.pause();v.src=url?f:URL.createObjectURL(f);
  if(!await ready()){if(media){v.src=old;$('name').textContent=media.name;}else $('name').textContent='No video open';throw Error(url?'The sample clip did not load. Check your connection, or open your own video.':'This browser cannot play that clip. If it is HEVC, try Chrome on your phone, or save an H.264 copy.');}
  if(old.startsWith('blob:'))URL.revokeObjectURL(old);file=f;history=[];sample=s;
  $('name').textContent=`${name}, ${v.videoWidth}×${v.videoHeight}`;$('empty').hidden=true;$('from').value=0;$('to').value=(Math.floor(v.duration*10)/10).toFixed(1);
  const at=s?.start??0;if(at){v.currentTime=v.duration*at;await Promise.race([new Promise(r=>v.addEventListener('seeked',r,{once:true})),new Promise(r=>setTimeout(r,2500))]);}
  eng.load(v);const l=eng.levels();eng.span=l.whiteIn-l.blackIn;isLog=s?.log??(l.blackIn>.05||l.whiteIn<.93);
  media={name,url,log:isLog,width:v.videoWidth,height:v.videoHeight,duration:v.duration};
  // your own normal clips start with skin grading off: warm walls can pass for skin, and the AI or "Separate skin" can turn it on
  base={...NEUTRAL,...(s?.id==='gym'?{}:s?.frame||{...FRAME_FOR_OTHER_CLIPS,...(isLog?{}:{skinOn:0})})};P={...base};undo=[];$('undo').disabled=true;touchedCompare=false;setCompare(false);
  paint();draw();for(const i of['play','seek','export'])$(i).disabled=false;fillIdeas();fillLooks();
  for(const b of document.querySelectorAll('#clips button'))b.setAttribute('aria-pressed',b.dataset.id===s?.id);
  if(url)await whole();}
async function download(url,on,signal){const r=await fetch(url,{signal});if(!r.ok)throw Error('The clip did not load. Check your connection and try again.');const n=+r.headers.get('content-length')||0,rd=r.body.getReader(),parts=[];let got=0;
  for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;on(`${(got/1e6).toFixed(1)}${n?' of '+(n/1e6).toFixed(1):''} MB`);}
  return new Blob(parts,{type:'video/mp4'});}
let getting=null;const source=(on,signal)=>typeof file==='string'?getting??=download(file,on,signal).then(b=>file=b).finally(()=>getting=null):file;
// Some hosts cannot jump around in a file that is still arriving. Then get all of it and swap it in.
async function whole(){if(v.seekable.length&&v.seekable.end(v.seekable.length-1)>=v.duration-1)return;const mine=media,label=$('name').textContent,b=await source(t=>{if(media===mine)$('name').textContent=mine.name+', loading '+t;});
  if(media===mine){const t=v.currentTime,on=!v.paused;v.src=URL.createObjectURL(b);await ready();v.currentTime=t;if(on)v.play();$('name').textContent=label;}}
// levels read from the frame on screen
const measured=()=>{eng.load(v);const l=eng.levels();eng.span=l.whiteIn-l.blackIn;draw();return l;};

// ---- gallery
for(const s of SAMPLES){const b=el('button',{type:'button',className:'clip',title:s.name},el('img',{src:s.poster,alt:'',loading:'lazy'}),el('span',{textContent:s.name}));b.dataset.id=s.id;
  b.onclick=guard(async()=>{if(busy)return;await open(s.src,s.name,s);say(`Opened "${s.name}". Tap a suggestion to see what the assistant does with it.`,'hint');});$('clips').append(b);}

// ---- suggestions and looks
const ideas=()=>sample?.ideas||(media?.url===false?['Make the person stand out',...IDEAS.slice(1)]:IDEAS);
function fillIdeas(){for(const b of[...$('ideas').querySelectorAll('.idea')])b.remove();for(const t of ideas().slice(0,4)){const b=el('button',{type:'button',className:'idea',textContent:t});b.onclick=()=>run(t);$('ideas').append(b);}}
function fillLooks(){const box=$('looks');box.replaceChildren();const add=(n,f)=>{const b=el('button',{type:'button',textContent:n});b.onclick=f;box.append(b);};
  for(const n of IDEAS)add(n.replace('Make the person stand out','Person pops'),()=>media&&apply(n));
  if(isLog)for(const n of['Bronze gym','Hard light'])add(n,()=>media&&set({...(untouchedLevels()?measured():{}),...PRESETS[n]}));
  if(last&&Object.keys(last).length)add('My last look',()=>set(last));}
const untouchedLevels=()=>P.blackIn===NEUTRAL.blackIn&&P.whiteIn===NEUTRAL.whiteIn;
// a look on an untouched clip also sets the black and white points
const lookFor=t=>{const n=LOOKS[t]?t:ALIAS[t];return n&&{...(untouchedLevels()?measured():{}),...adapt(LOOKS[n],isLog,P.skinOn===1)};};
function apply(t){set(lookFor(t));}
let lastLucky=null;$('lucky').onclick=()=>{const all=ideas().filter(t=>t!==lastLucky);lastLucky=all[Math.floor(Math.random()*all.length)];run(lastLucky);};

// ---- agent
function shot(){const H=900,W=Math.round(H*eng.w/eng.h),c=document.createElement('canvas');const w=Math.min(W,1100),h=Math.round(w*eng.h/eng.w);c.width=w*2+8;c.height=h;const x=c.getContext('2d');
  eng.render(P,{original:true});x.drawImage(eng.canvas,0,0,w,h);eng.render(P);x.drawImage(eng.canvas,w+8,0,w,h);draw();return new Promise(r=>c.toBlob(r,'image/jpeg',.88));}
const pointer=new Cursor($('side'),$('stage'));
/** Drag each changed slider, then report the line. */
async function moves(changes,line){const todo=SPEC.filter(s=>s.name in changes&&changes[s.name]!==P[s.name]),ms=Math.min(1300,Math.max(350,7000/Math.max(1,todo.length)));
  for(const s of todo){const from=P[s.name],to=changes[s.name],f=x=>+x.toFixed(2),{i,l}=rows[s.name];
    await pointer.drag({row:l,input:i,label:`${s.label} ${f(from)} → ${f(to)}`,from,to,ms,set:x=>{P={...P,[s.name]:x};paint();}});line(`${s.label}: ${f(from)} → ${f(to)}`);}
  draw();keep();autoCompare();return todo.length;}
async function agent(prompt,onReply,passes=2){
  if(!media)throw Error('Open a video first.');v.pause();mark();const levels=measured();pointer.show(kind==='claude'?'Claude':'Assistant','looking at the frame');
  try{for(let pass=1;pass<=passes;pass++){
    pointer.label(pass>1?'checking the result':'looking at the frame');pointer.watch($('view'));
    const r=await ask({kind,prompt,params:P,levels,pass,passes,history,blob:$('share').checked?await shot():null,ai:key()});
    const n=await moves(r.changes,onReply(r));
    history.push({role:'user',text:pass>1?'(second look)':prompt},{role:'agent',text:r.message+' '+JSON.stringify(r.changes)});if(r.done||!n)break;}}
  finally{pointer.hide();}}
/** Without an AI: replay a saved look the same way, so the idea still comes across. */
async function replay(t){const c=lookFor(t)||lookFor(IDEAS[Math.floor(Math.random()*IDEAS.length)]);if(!media)throw Error('Open a video first.');v.pause();mark();pointer.show('Assistant','replaying a saved look');
  try{await new Promise(r=>setTimeout(r,500));await moves(clean(c),movesList());}finally{pointer.hide();}}
const nearBottom=()=>{const l=$('log');return l.scrollHeight-l.scrollTop-l.clientHeight<40;};
const scrollLog=()=>{if(nearBottom.was!==false)$('log').scrollTop=1e6;};
$('log').addEventListener('scroll',()=>nearBottom.was=nearBottom(),{passive:true});
/** A folded list of slider moves, so the conversation stays short. */
function movesList(){const u=el('ul'),s=el('summary',{textContent:'Moving sliders…'}),d=el('details',{className:'moves'},s,u);$('log').append(d);let n=0;return x=>{n++;s.textContent=`${n} slider${n>1?'s':''} moved`;u.append(el('li',{textContent:x}));scrollLog();};}
function say(t,cls){const p=el('p',{textContent:t});if(cls)p.className=cls;$('log').append(p);scrollLog();return p;}
async function run(t){if(busy)return;if(!media)return toast('Open a video first.');busy=true;for(const b of document.querySelectorAll('#agent button'))b.disabled=true;$('intro')?.remove();say(t,'you');
  try{if(kind==='claude'||(kind==='key'&&key().key)){const w=say('Looking at the frame…','hint');
      try{await agent(t,r=>{say(r.message);const line=movesList();if(r.done)w.remove();else $('log').append(w);return line;});}finally{w.remove();}}
    else{say('This is a saved look, replayed. Connect an AI and it will look at your own frame and grade it for you.','hint');await replay(t);}}
  catch(err){say(err.message,'err');if(/Connect AI|did not accept|expired/.test(err.message)&&kind==='key')$('aidlg').showModal();}
  finally{busy=false;for(const b of document.querySelectorAll('#agent button'))b.disabled=false;$('agent').scrollIntoView({block:'nearest',behavior:'smooth'});}}
$('ask').addEventListener('submit',e=>{e.preventDefault();const t=$('prompt').value.trim();if(!t)return;if(kind==='key'&&!key().key){store.set('pending',t);return void openAI('Connect an AI first, then tap Ask again. Your request is kept.');}$('prompt').value='';run(t);});
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('ask').requestSubmit();}});

// ---- connecting an AI
const key=()=>{const i=inspect(store.get('key')||store.get('token')||'');return{kind:i.kind,key:i.problem?'':i.key,model:store.get('model')||''};};
function pill(){const k=key();$('ai').textContent=kind==='claude'?'AI: your Claude plan':k.key?'AI: '+NAMES[k.kind]:'Connect AI';$('ai').classList.toggle('on',kind==='claude'||!!k.key);
  $('model').placeholder=MODELS[k.kind]||MODELS.aipipe;$('forget').hidden=!k.key;}
function openAI(msg){$('aimsg').textContent=msg||'';$('aimsg').classList.remove('err');const t=store.get('key')||store.get('token')||'';$('token').value=t;if(t)showKey(t);$('aidlg').showModal();}
function showKey(raw,save){const i=inspect(raw),m=$('aimsg');m.textContent=describe(i);m.classList.toggle('err',!!i.problem&&i.problem!=='empty');
  if(save&&i.kind&&!i.problem){store.set('key',i.key);store.set('token',null);pill();}if(save&&i.problem==='empty'){store.set('key',null);store.set('token',null);pill();}return i;}
async function verify(raw){const i=showKey(raw,true);if(!i.kind||i.problem)return;const m=$('aimsg');m.textContent='Checking with '+NAMES[i.kind]+'…';
  try{m.textContent=await check(i);m.classList.remove('err');}catch(e){m.textContent=e.message;m.classList.add('err');}}
$('ai').onclick=()=>kind==='claude'?toast('This page uses your own Claude plan. Nothing to set up.'):openAI();
$('token').addEventListener('input',()=>showKey($('token').value,true));$('token').addEventListener('change',()=>verify($('token').value));
$('token').addEventListener('paste',()=>setTimeout(()=>verify($('token').value)));
$('pasteBtn').onclick=async()=>{try{const t=await navigator.clipboard.readText();$('token').value=t;await verify(t);}catch{$('aimsg').textContent='This browser did not let the page read the clipboard. Tap the box and paste there instead.';}};
$('model').value=store.get('model')||'';$('model').addEventListener('input',()=>store.set('model',$('model').value.trim()||null));
$('share').checked=store.get('share')!=='0';$('share').onchange=()=>store.set('share',$('share').checked?'1':'0');
$('signPipe').onclick=()=>{if($('prompt').value.trim())store.set('pending',$('prompt').value.trim());aipipeSignIn();};
$('signOR').onclick=guard(()=>{if($('prompt').value.trim())store.set('pending',$('prompt').value.trim());return openrouterSignIn();});
$('forget').onclick=()=>{store.set('key',null);store.set('token',null);$('token').value='';$('aimsg').textContent='Disconnected. Your key is removed from this browser.';pill();};
$('aiclose').onclick=()=>$('aidlg').close();$('aidlg').addEventListener('close',()=>{pill();const t=store.get('pending');if(t&&key().key){store.set('pending',null);if(!$('prompt').value)$('prompt').value=t;}});
async function connectAI(){kind=await connect();
  if(kind==='claude'){$('setup').hidden=true;}
  else if(!kind){$('setup').hidden=false;$('setup').textContent='The assistant is not available in this view, so suggestions replay saved looks. The sliders and export still work.';$('ai').hidden=true;$('send').disabled=true;$('prompt').disabled=true;}
  else{if(onClaude)$('useClaude').hidden=true;const back=await finishSignIn();
    if(back?.key){store.set('key',back.key);store.set('token',null);pill();say(`Signed in with ${back.via}. Tap a suggestion and the AI will grade this frame.`,'hint');const t=store.get('pending');if(t){store.set('pending',null);$('prompt').value=t;}}
    else if(back?.error)openAI(back.error);
    else{const i=inspect(store.get('key')||store.get('token')||'');if(i.problem==='expired')say('Your AI Pipe token has expired. Tap Connect AI to sign in again. Until then, suggestions replay saved looks.','err');}}
  pill();}

// ---- export
$('export').onclick=()=>{$('save').hidden=true;$('go').hidden=false;$('prog').hidden=true;$('exmsg').textContent='Made on this device from the full clip. Keep this page open and in front.';$('dlg').showModal();};
$('go').onclick=async()=>{const start=Math.max(0,+$('from').value||0),to=Math.min(media.duration,+$('to').value||media.duration),end=media.duration-to<.11?media.duration:to;if(end-start<.1)return void($('exmsg').textContent='The end must be after the start.');
  v.pause();$('go').disabled=true;$('prog').hidden=false;$('prog').value=0;$('cancel').textContent='Stop';exporting=true;stopper=new AbortController();let t0=0;
  try{const src=await source(t=>$('exmsg').textContent='Getting the whole clip, '+t,stopper.signal);result=await exportVideo({file:src,params:{...P},span:eng.span,start,end,quality:$('quality').value,width:media.width,height:media.height,signal:stopper.signal,onProgress:p=>{t0||=performance.now();$('prog').value=p;const s=(performance.now()-t0)/1000*(1-p)/Math.max(p,.001);$('exmsg').textContent=`${Math.round(p*100)}%`+(p>.03?`, about ${s>90?Math.round(s/60)+' min':Math.ceil(s)+' s'} left`:'');}});
    $('exmsg').textContent=`Ready, ${(result.blob.size/1e6).toFixed(1)} MB.`+(result.silent?' This browser could not include the sound.':'');$('save').hidden=false;$('go').hidden=true;}
  catch(e){$('exmsg').textContent=e.name==='AbortError'?'Export stopped.':e.message;}finally{exporting=false;stopper=null;$('go').disabled=false;$('cancel').textContent='Close';grab();}};
$('save').onclick=async()=>{const filename='graded.mp4';
  if(!onClaude){const a=document.createElement('a');a.href=URL.createObjectURL(result.blob);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);return;}
  try{const d=await window.claude.use('downloads');if(!d)throw{code:'unavailable'};await d.save({filename,data:result.blob});$('exmsg').textContent='Saved.';}
  catch(e){$('exmsg').textContent=e.code==='declined'?'Not saved. Tap Save video to try again.':['host_unavailable','unavailable'].includes(e.code)?'This app cannot save files. Open this page in your phone browser at claude.ai and export there.':'Could not save: '+(e.message||e.code);}};
$('cancel').onclick=()=>{if(stopper)stopper.abort();else $('dlg').close();};$('dlg').addEventListener('cancel',e=>{if(exporting)e.preventDefault();});

// ---- buttons
$('file').onchange=guard(async e=>{const f=e.target.files[0];e.target.value='';if(f){await open(f,f.name);say(`Opened "${f.name}". Tap a suggestion, or describe the look you want.`,'hint');}});
for(const t of['dragover','dragleave','drop'])addEventListener(t,e=>{e.preventDefault();view.classList.toggle('drop',t==='dragover');if(t==='drop'&&e.dataTransfer.files[0])guard(open)(e.dataTransfer.files[0],e.dataTransfer.files[0].name);});
$('play').onclick=guard(()=>v.paused?v.play():v.pause());$('seek').oninput=e=>{v.currentTime=e.target.value*v.duration;};
$('mask').onclick=()=>{showMask=!showMask;$('mask').setAttribute('aria-pressed',showMask);draw();};
let aiming=false;const aim=x=>{aiming=x;$('aim').setAttribute('aria-pressed',x);$('aimhint').hidden=!x;$('c').style.cursor=x?'crosshair':'';if(x)view.scrollIntoView({block:'nearest'});};$('aim').onclick=()=>aim(!aiming);
function ring(){const p=picture();if(!p)return;const z=1/P.zoom,x=(P.subjectX-(1-z)*P.cropX)/z,y=(P.subjectY-(1-z)*P.cropY)/z,r=$('ring'),d=P.subjectSize/z*p.w*2;
  Object.assign(r.style,{left:p.x+x*p.w-d/2+'px',top:p.y+y*p.h-d/2+'px',width:d+'px',height:d+'px'});r.hidden=false;r.classList.remove('fade');void r.offsetWidth;r.classList.add('fade');clearTimeout(ring.t);ring.t=setTimeout(()=>r.hidden=true,1800);}
$('c').onclick=e=>{if(!eng.w)return;if(!aiming){if(compare)moveSplit(e.clientX);return;}aim(false);const p=picture(),x=(e.clientX-p.left)/p.w,y=(e.clientY-p.top)/p.h;if(x<0||y<0||x>1||y>1)return;const z=1/P.zoom;
  set({subjectX:+((1-z)*P.cropX+x*z).toFixed(3),subjectY:+((1-z)*P.cropY+y*z).toFixed(3)});ring();};
for(const n of['subjectX','subjectY','subjectSize'])rows[n].i.addEventListener('input',ring);
const last=(()=>{try{return clean(JSON.parse(store.get('look2')));}catch{return{};}})();
$('levels').onclick=()=>{if(media)set(measured());};$('reset').onclick=()=>{set({...base});};
$('undo').onclick=guard(async()=>{const u=undo.pop();$('undo').disabled=!undo.length;if(!u)return;P=u;paint();keep();});

// ---- start
try{eng=new Engine($('c'));paint();connectAI();const d=open(SAMPLES[0].src,'Original log clip',SAMPLES[0]);loop();await d;}
catch(e){toast(e.message);if(!media)$('empty').textContent=e.message;}
