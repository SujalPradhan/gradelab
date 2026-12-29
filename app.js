import {Engine} from './engine.js';
import {SPEC,NEUTRAL,PRESETS,clean} from './params.js';
import {ask,connect,onClaude} from './agent.js';
import {exportVideo} from './exporter.js';
import {Cursor} from './cursor.js';
const $=id=>document.getElementById(id),v=$('v'),view=$('view');
let P={...NEUTRAL},media=null,eng,exporting=false,showMask=false,orig=false,dirty=false,undo=[],history=[],busy=false,kind=null,file=null,stopper=null,result=null;
const store={get(k){try{return localStorage.getItem('gradelab-'+k);}catch{return null;}},set(k,v){try{localStorage.setItem('gradelab-'+k,v);}catch{}}};
const toast=m=>{const t=$('toast');t.textContent=m;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>t.hidden=true,7000);};
const guard=f=>(...a)=>Promise.resolve(f(...a)).catch(e=>toast(e.message));

// ---- drawing
function draw(){if(exporting||!eng?.w)return;eng.render(P,{mask:showMask,original:orig});const same=orig||SPEC.every(s=>s.group==='Subject'||s.group==='Frame'||P[s.name]===NEUTRAL[s.name]);$('badge').hidden=!media;$('badge').textContent=!same?'Graded':media?.demo?'Original log':'Original';}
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
  l.addEventListener('dblclick',()=>set({[s.name]:NEUTRAL[s.name]}));}
function mark(){undo.push({...P});if(undo.length>60)undo.shift();$('undo').disabled=false;}
function paint(){for(const s of SPEC){const r=rows[s.name];r.i.value=P[s.name];r.o.textContent=+P[s.name].toFixed(2);r.l.classList.toggle('hot',P[s.name]!==NEUTRAL[s.name]);}redraw();}
let timer;const keep=()=>{clearTimeout(timer);timer=setTimeout(()=>store.set('look2',JSON.stringify(P)),300);};
function set(c){mark();P={...P,...clean(c)};paint();keep();}

// ---- media
const ready=()=>new Promise(r=>{v.onloadeddata=()=>r(v.videoWidth>0);v.onerror=()=>r(false);v.load();});
// f is a File, or the address of the demo clip, which plays while it downloads
async function open(f,name){
  const demo=typeof f==='string';$('name').textContent='Opening '+name;const old=v.src;v.pause();v.src=demo?f:URL.createObjectURL(f);
  if(!await ready()){if(media){v.src=old;$('name').textContent=media.name;}else $('name').textContent='No video open';throw Error(demo?'The demo clip did not load. Check your connection, or open your own video.':'This browser cannot play that clip. If it is HEVC, try Chrome on your phone, or save an H.264 copy.');}
  if(old.startsWith('blob:'))URL.revokeObjectURL(old);file=f;history=[];media={name,demo,width:v.videoWidth,height:v.videoHeight,duration:v.duration};
  $('name').textContent=`${name}, ${media.width}×${media.height}`;$('empty').hidden=true;$('from').value=0;$('to').value=(Math.floor(v.duration*10)/10).toFixed(1);
  eng.load(v);const l=eng.levels();eng.span=l.whiteIn-l.blackIn;P={...NEUTRAL};undo=[];$('undo').disabled=true;paint();draw();for(const i of['play','seek','export'])$(i).disabled=false;}
async function download(url,on,signal){const r=await fetch(url,{signal});if(!r.ok)throw Error('The clip did not load. Check your connection and try again.');const n=+r.headers.get('content-length')||0,rd=r.body.getReader(),parts=[];let got=0;
  for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;on(`${(got/1e6).toFixed(1)}${n?' of '+(n/1e6).toFixed(1):''} MB`);}
  return new Blob(parts,{type:'video/mp4'});}
let getting=null;const source=(on,signal)=>typeof file==='string'?getting??=download(file,on,signal).then(b=>file=b).finally(()=>getting=null):file;
async function demo(){await open('demo.mp4','Original log clip');const middle=v.duration/2; // the first seconds are an empty room
  // Some hosts cannot jump around in a file that is still arriving. Then get all of it and swap it in.
  if(!v.seekable.length||v.seekable.end(v.seekable.length-1)<v.duration-1){const label=$('name').textContent,b=await source(t=>{if(media.demo)$('name').textContent='Original log clip, loading '+t;});
    if(media.demo){const t=v.currentTime||middle,on=!v.paused;v.src=URL.createObjectURL(b);await ready();v.currentTime=t;if(on)v.play();$('name').textContent=label;}}
  else if(v.paused&&v.currentTime===0)v.currentTime=middle;}
// levels read from the frame on screen
const measured=()=>{eng.load(v);const l=eng.levels();eng.span=l.whiteIn-l.blackIn;draw();return l;};

// ---- agent
function shot(){const H=900,W=Math.round(H*eng.w/eng.h),c=document.createElement('canvas');const w=Math.min(W,1100),h=Math.round(w*eng.h/eng.w);c.width=w*2+8;c.height=h;const x=c.getContext('2d');
  eng.render(P,{original:true});x.drawImage(eng.canvas,0,0,w,h);eng.render(P);x.drawImage(eng.canvas,w+8,0,w,h);draw();return new Promise(r=>c.toBlob(r,'image/jpeg',.88));}
const pointer=new Cursor($('controls'),$('stage'));
async function agent(prompt,onReply,passes=2){
  if(!media)throw Error('Open a video first.');v.pause();mark();const levels=measured();pointer.show(kind==='claude'?'Claude':'Assistant','looking at the frame');
  try{for(let pass=1;pass<=passes;pass++){
    pointer.label(pass>1?'checking the result':'looking at the frame');pointer.watch($('view'));
    const r=await ask({kind,prompt,params:P,levels,pass,passes,history,blob:$('share').checked?await shot():null,pipe:{token:$('token').value.trim(),model:$('model').value.trim()}});
    const line=onReply(r),todo=SPEC.filter(s=>s.name in r.changes&&r.changes[s.name]!==P[s.name]),ms=Math.min(1300,Math.max(400,8000/Math.max(1,todo.length)));
    for(const s of todo){const from=P[s.name],to=r.changes[s.name],f=x=>+x.toFixed(2),{i,l}=rows[s.name];
      await pointer.drag({row:l,input:i,label:`${s.label} ${f(from)} → ${f(to)}`,from,to,ms,set:x=>{P={...P,[s.name]:x};paint();}});line(`${s.label}: ${f(from)} → ${f(to)}`);}
    draw();keep();
    history.push({role:'user',text:pass>1?'(second look)':prompt},{role:'agent',text:r.message+' '+JSON.stringify(r.changes)});if(r.done||!todo.length)break;}}
  finally{pointer.hide();}}
function say(t,cls){const p=document.createElement('p');p.textContent=t;if(cls)p.className=cls;$('log').append(p);$('log').scrollTop=1e6;return p;}
$('ask').addEventListener('submit',async e=>{e.preventDefault();const t=$('prompt').value.trim();if(!t||busy)return;if(!media)return toast('Open a video first.');busy=true;$('send').disabled=true;$('prompt').value='';say(t,'you');const w=say('Looking at the frame…','hint');
  try{await agent(t,r=>{say(r.message);const u=document.createElement('ul');$('log').append(u);if(r.done)w.remove();else $('log').append(w);
    return x=>{const li=document.createElement('li');li.textContent=x;u.append(li);$('log').scrollTop=1e6;};});}
  catch(err){say(err.message,'err');}finally{w.remove();busy=false;$('send').disabled=false;}});
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('ask').requestSubmit();}});
for(const k of['token','model']){$(k).value=store.get(k)||'';$(k).addEventListener('change',()=>store.set(k,$(k).value.trim()));}
connect().then(k=>{kind=k;$('pipe').hidden=k!=='aipipe';$('pipe').open=k==='aipipe'&&!$('token').value;$('send').disabled=!k;if(!k){$('setup').hidden=false;$('setup').textContent='The assistant is not available in this view. The sliders and export still work.';}});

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
$('file').onchange=guard(async e=>{const f=e.target.files[0];e.target.value='';if(f)await open(f,f.name);});
for(const t of['dragover','dragleave','drop'])addEventListener(t,e=>{e.preventDefault();view.classList.toggle('drop',t==='dragover');if(t==='drop'&&e.dataTransfer.files[0])guard(open)(e.dataTransfer.files[0],e.dataTransfer.files[0].name);});
$('play').onclick=guard(()=>v.paused?v.play():v.pause());$('seek').oninput=e=>{v.currentTime=e.target.value*v.duration;};
const hold=x=>()=>{orig=x;draw();};$('orig').onpointerdown=hold(true);for(const t of['pointerup','pointerleave','pointercancel','blur','keyup'])$('orig').addEventListener(t,hold(false));$('orig').onkeydown=e=>{if(e.key===' '||e.key==='Enter')hold(true)();};
$('mask').onclick=()=>{showMask=!showMask;$('mask').setAttribute('aria-pressed',showMask);draw();};
let aiming=false;const aim=x=>{aiming=x;$('aim').setAttribute('aria-pressed',x);$('c').style.cursor=x?'crosshair':'';};$('aim').onclick=()=>aim(!aiming);
$('c').onclick=guard(async e=>{if(!aiming||!eng.w)return;aim(false);const r=$('c').getBoundingClientRect(),s=Math.min(r.width/eng.w,r.height/eng.h),w=eng.w*s,h=eng.h*s,x=(e.clientX-r.left-(r.width-w)/2)/w,y=(e.clientY-r.top-(r.height-h)/2)/h;if(x<0||y<0||x>1||y>1)return;const z=1/P.zoom;await set({subjectX:+((1-z)*P.cropX+x*z).toFixed(3),subjectY:+((1-z)*P.cropY+y*z).toFixed(3)});});
for(const n in PRESETS)$('preset').add(new Option(n,n));
const last=(()=>{try{return clean(JSON.parse(store.get('look2')));}catch{return{};}})();if(Object.keys(last).length)$('preset').add(new Option('My last look','last'));
// a preset on an untouched clip also sets the black and white points
$('preset').onchange=e=>{const n=e.target.value;e.target.value='';if(!n||!media)return;if(n==='last')return set(last);set({...(P.blackIn===NEUTRAL.blackIn&&P.whiteIn===NEUTRAL.whiteIn?measured():{}),...PRESETS[n]});};
$('levels').onclick=()=>{if(media)set(measured());};$('reset').onclick=()=>set({...NEUTRAL});
$('undo').onclick=guard(async()=>{const u=undo.pop();$('undo').disabled=!undo.length;if(!u)return;P=u;paint();keep();});

// ---- start
try{eng=new Engine($('c'));paint();const d=demo();loop();await d;}
catch(e){toast(e.message);if(!media)$('empty').textContent=e.message;}
