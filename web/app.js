import {Engine} from './engine.js';
import {SPEC,DEFAULTS,PRESETS} from './params.js';
const $=id=>document.getElementById(id),v=$('v'),view=$('view');
let P={...DEFAULTS},media=null,eng,exporting=false,showMask=false,orig=false,dirty=false,undo=[],stop=false,history=[],still=null,busy=false;
const HL=new URLSearchParams(location.search).has('headless');
const toast=m=>{const t=$('toast');t.textContent=m;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>t.hidden=true,7000);};
async function api(p,o={}){const r=await fetch(p,o.json?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(o.json)}:o);const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'The server returned '+r.status);return j;}
const guard=f=>(...a)=>Promise.resolve(f(...a)).catch(e=>toast(e.message));

// ---- drawing
function draw(){if(exporting||!eng?.w)return;eng.render(P,{mask:showMask,original:orig});}
const redraw=()=>{if(!dirty){dirty=true;requestAnimationFrame(()=>{dirty=false;draw();});}};
function grab(){if(exporting||HL)return;if(v.readyState>=2){eng.load(v);draw();}}
function loop(){grab();if('requestVideoFrameCallback'in v)v.requestVideoFrameCallback(loop);else requestAnimationFrame(loop);}
const fmt=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
v.addEventListener('timeupdate',()=>{if(!v.duration)return;$('seek').value=v.currentTime/v.duration;$('time').textContent=`${fmt(v.currentTime)} / ${fmt(v.duration)}`;});
v.addEventListener('seeked',grab);for(const e of['play','pause'])v.addEventListener(e,()=>$('play').textContent=v.paused?'Play':'Pause');

// ---- settings
const rows={};let group,box;
for(const s of SPEC){if(s.group!==group){group=s.group;const d=document.createElement('details');d.open=['Light','Skin','Scene'].includes(group);const h=document.createElement('summary');h.textContent=group;d.append(h);$('controls').append(d);box=d;}
  const l=document.createElement('label');l.className='ct';l.title=s.help;const n=document.createElement('span');n.textContent=s.label;const i=Object.assign(document.createElement('input'),{type:'range',min:s.min,max:s.max,step:s.step});const o=document.createElement('output');l.append(n,i,o);box.append(l);rows[s.name]={i,o,l};
  i.addEventListener('pointerdown',mark);i.addEventListener('keydown',e=>{if(e.key.startsWith('Arrow')&&!e.repeat)mark();});i.addEventListener('input',()=>{P={...P,[s.name]:+i.value};paint();push({[s.name]:+i.value});});
  l.addEventListener('dblclick',()=>set({[s.name]:s.def}));}
function mark(){undo.push({...P});if(undo.length>60)undo.shift();$('undo').disabled=false;}
function paint(){for(const s of SPEC){const r=rows[s.name];r.i.value=P[s.name];r.o.textContent=+P[s.name].toFixed(2);r.l.classList.toggle('hot',P[s.name]!==s.def);}redraw();}
const me=Math.random().toString(36).slice(2);let q={},timer;
function push(c){Object.assign(q,c);clearTimeout(timer);timer=setTimeout(guard(flush),120);}
async function flush(){clearTimeout(timer);if(!Object.keys(q).length)return;const c=q;q={};await api('/api/params',{json:{changes:c,by:me}});}
async function set(c){mark();P={...P,...c};paint();Object.assign(q,c);await flush();}

// ---- media
async function open(m,fresh){
  media=m;still=null;if(!m)return;$('name').textContent=`${m.name}  ${m.width}×${m.height}, ${+m.fps.toFixed(2)} fps`;$('empty').hidden=true;$('to').value=m.duration.toFixed(1);$('from').value=0;history=[];
  if(HL)await seek(0);
  else{$('name').textContent+=' (preparing preview)';const kind=v.canPlayType('video/mp4; codecs="avc1.640028"')?'mp4':'webm';let ok=false;
    for(const k of new Set([kind,'webm'])){v.src='/api/proxy?kind='+k+'&id='+m.id;ok=await new Promise(r=>{v.onloadeddata=()=>r(true);v.onerror=()=>r(false);});if(ok)break;}
    $('name').textContent=$('name').textContent.replace(' (preparing preview)','');if(!ok)throw Error('The preview could not be made. Check that FFmpeg is installed.');
    grab();for(const i of['play','seek','export'])$(i).disabled=false;}
  if(fresh){eng.load(await exact(m.duration/2));const l=eng.levels();if(still)eng.load(still);else grab();const flat=l.blackIn>.05||l.whiteIn<.93;await set(flat?l:{...l,saturation:1,skinSat:1.15});}
  draw();
}
// exact frame straight from the original file, for headless use
// (raw 16-bit, the same path as export; an image file would be colour-converted by the browser)
async function exact(t){const r=await fetch(`/api/frame?t=${t}`);if(!r.ok)throw Error('Could not read that frame.');const b=await r.arrayBuffer();if(b.byteLength!==media.width*media.height*8)throw Error('Could not read that frame.');return{data:new Uint16Array(b),width:media.width,height:media.height};}
async function seek(t){still=await exact(t);eng.load(still);draw();}
async function upload(f){if(!f)return;$('name').textContent='Opening '+f.name;await api('/api/upload?name='+encodeURIComponent(f.name),{method:'POST',body:f});}

// ---- agent
function shot(){const H=900,W=Math.round(H*eng.w/eng.h),c=document.createElement('canvas');const w=Math.min(W,1100),h=Math.round(w*eng.h/eng.w);c.width=w*2+8;c.height=h;const x=c.getContext('2d');
  eng.render(P,{original:true});x.drawImage(eng.canvas,0,0,w,h);eng.render(P);x.drawImage(eng.canvas,w+8,0,w,h);draw();return c.toDataURL('image/jpeg',.88).split(',')[1];}
async function agent(prompt,provider,passes=2,onReply){
  if(!media)throw Error('Open a video first.');await flush();v.pause();const out=[];mark();
  for(let pass=1;pass<=passes;pass++){
    const r=await api('/api/agent',{json:{prompt,provider,pass,passes,history,image:$('share').checked?shot():null}});P={...P,...r.changes};paint();draw();out.push(r);onReply?.(r);
    history.push({role:'user',text:pass>1?'(second look)':prompt},{role:'agent',text:r.message+' '+JSON.stringify(r.changes)});if(r.done||!Object.keys(r.changes).length)break;}
  return out;}
function say(t,cls){const p=document.createElement('p');p.textContent=t;if(cls)p.className=cls;$('log').append(p);$('log').scrollTop=1e6;return p;}
$('ask').addEventListener('submit',async e=>{e.preventDefault();const t=$('prompt').value.trim();if(!t||busy)return;if(!media)return toast('Open a video first.');busy=true;$('send').disabled=true;$('prompt').value='';say(t,'you');const w=say('Looking at the frame…','hint');
  try{await agent(t,$('provider').value,2,r=>{w.remove();say(r.message);const u=document.createElement('ul');for(const[k,x]of Object.entries(r.changes)){const li=document.createElement('li');li.textContent=`${SPEC.find(s=>s.name===k).label}: ${+r.before[k].toFixed(2)} → ${+x.toFixed(2)}`;u.append(li);}$('log').append(u);$('log').append(w);if(r.done)w.remove();$('log').scrollTop=1e6;});}
  catch(err){say(err.message,'err');}finally{w.remove();busy=false;$('send').disabled=false;}});
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('ask').requestSubmit();}});
let provs=[];const pickP=()=>{const p=provs.find(p=>p.id===$('provider').value);$('setup').hidden=!p||p.ready;$('setup').textContent=p?.setup||'';try{localStorage.provider=p.id;}catch{}};
async function loadProviders(){provs=await api('/api/providers');$('provider').replaceChildren(...provs.map(p=>new Option(p.label+(p.ready?'':' (not set up)'),p.id)));let s;try{s=localStorage.provider;}catch{}$('provider').value=(provs.find(p=>p.id===s&&p.ready)||provs.find(p=>p.ready)||provs[0]).id;pickP();}
$('provider').addEventListener('change',pickP);

// ---- export: same engine, original file, 16-bit input
async function exportVideo(opt,progress){
  await flush();v.pause();stop=false;const j=await api('/api/export',{json:opt});exporting=true;const url='/api/export/frame?id='+j.id;
  const get=async()=>{const r=await fetch(url);if(r.status===204)return null;if(!r.ok)throw Error((await r.json()).error);return new Uint16Array(await r.arrayBuffer());};
  try{let next=get(),sent=Promise.resolve(),n=0;
    for(;;){const data=await next;if(!data)break;if(stop)throw Error('Export stopped.');next=get();next.catch(()=>{});
      eng.load({data,width:j.inW,height:j.inH});eng.render(j.params,{width:j.width,height:j.height,flip:false});const px=eng.read();await sent;
      sent=api(url,{method:'POST',body:px});sent.catch(()=>{});n++;await progress?.(n,j.total);}
    await sent;return await api('/api/export/finish',{method:'POST'});
  }catch(e){await fetch('/api/export',{method:'DELETE'});throw e;}finally{exporting=false;if(still)eng.load(still);else grab();draw();}}
$('export').onclick=()=>{$('dl').hidden=true;$('go').hidden=false;$('prog').hidden=true;$('exmsg').textContent='Exports at full depth from the original file. Keep this tab open.';$('dlg').showModal();};
$('go').onclick=async()=>{$('go').disabled=true;$('dl').hidden=true;$('prog').hidden=false;$('prog').value=0;$('cancel').textContent='Stop';const t0=performance.now();
  try{const r=await exportVideo({start:$('from').value,end:$('to').value,quality:$('quality').value},(d,t)=>{$('prog').value=d/t;const s=(performance.now()-t0)/1000/d*(t-d);$('exmsg').textContent=`Frame ${d} of ${t}`+(d>20?`, about ${s>90?Math.round(s/60)+' min':Math.ceil(s)+' s'} left`:'');});
    $('exmsg').textContent='Done.';$('dl').href=r.url;$('dl').hidden=false;$('go').hidden=true;}
  catch(e){$('exmsg').textContent=e.message;}finally{$('go').disabled=false;$('cancel').textContent='Close';}};
$('cancel').onclick=()=>{if(exporting)stop=true;else $('dlg').close();};$('dlg').addEventListener('cancel',e=>{if(exporting)e.preventDefault();});

// ---- buttons
$('file').onchange=guard(async e=>{const f=e.target.files[0];e.target.value='';await upload(f);});
for(const t of['dragover','dragleave','drop'])addEventListener(t,e=>{e.preventDefault();view.classList.toggle('drop',t==='dragover');if(t==='drop')guard(upload)(e.dataTransfer.files[0]);});
$('play').onclick=guard(()=>v.paused?v.play():v.pause());$('seek').oninput=e=>{v.currentTime=e.target.value*v.duration;};
const hold=x=>()=>{orig=x;draw();};$('orig').onpointerdown=hold(true);for(const t of['pointerup','pointerleave','pointercancel','blur','keyup'])$('orig').addEventListener(t,hold(false));$('orig').onkeydown=e=>{if(e.key===' '||e.key==='Enter')hold(true)();};
$('mask').onclick=()=>{showMask=!showMask;$('mask').setAttribute('aria-pressed',showMask);draw();};
let aiming=false;const aim=x=>{aiming=x;$('aim').setAttribute('aria-pressed',x);$('c').style.cursor=x?'crosshair':'';};$('aim').onclick=()=>aim(!aiming);
$('c').onclick=guard(async e=>{if(!aiming||!eng.w)return;aim(false);const r=$('c').getBoundingClientRect(),s=Math.min(r.width/eng.w,r.height/eng.h),w=eng.w*s,h=eng.h*s,x=(e.clientX-r.left-(r.width-w)/2)/w,y=(e.clientY-r.top-(r.height-h)/2)/h;if(x<0||y<0||x>1||y>1)return;const z=1/P.zoom;await set({subjectX:+((1-z)*P.cropX+x*z).toFixed(3),subjectY:+((1-z)*P.cropY+y*z).toFixed(3)});});
for(const n in PRESETS)$('preset').add(new Option(n,n));$('preset').onchange=guard(async e=>{const n=e.target.value;e.target.value='';if(n)await set(PRESETS[n]);});
$('levels').onclick=guard(async()=>{if(media)await set(eng.levels());});$('reset').onclick=guard(()=>set({...DEFAULTS}));
$('undo').onclick=guard(async()=>{const u=undo.pop();$('undo').disabled=!undo.length;if(!u)return;P=u;paint();q={...P};await flush();});

// ---- start
try{
  eng=new Engine($('c'));const s=await api('/api/state');P=s.params;paint();await open(s.media,s.fresh);if(!HL)loop();
  window.gradelab={ready:true,set,agent,seek,export:exportVideo,still:()=>{draw();return $('c').toDataURL('image/jpeg',.95).split(',')[1];}};
  const es=new EventSource('/api/events');
  es.addEventListener('params',e=>{const d=JSON.parse(e.data);if(d.by===me||busy)return;P=d.params;paint();});
  es.addEventListener('state',guard(async e=>{const d=JSON.parse(e.data);if(d.media?.id===media?.id)return;P=d.params;paint();await open(d.media,d.fresh);}));
  if(!HL)await loadProviders();
}catch(e){toast(e.message);console.error(e);}
