import http from 'node:http';
import {createReadStream,createWriteStream,existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {stat,readFile,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {DEFAULTS,clean} from './web/params.js';
import {askAgent,listProviders} from './agent.mjs';

const ROOT=path.dirname(fileURLToPath(import.meta.url)),WEB=path.join(ROOT,'web'),WORK=path.join(ROOT,'work');
mkdirSync(WORK,{recursive:true});
const STATE=path.join(WORK,'state.json');
let state={params:{...DEFAULTS},media:null,fresh:false};
try{const s=JSON.parse(readFileSync(STATE,'utf8'));state={params:{...DEFAULTS,...clean(s.params)},media:s.media&&existsSync(s.media.path)?s.media:null,fresh:false};}catch{}
let persist=true;
/** Headless renders start from the saved look but never overwrite it. */
export const ephemeral=()=>{persist=false;};
const save=()=>persist&&writeFileSync(STATE,JSON.stringify(state,null,1));
const clients=new Set(),pub=()=>({params:state.params,media:state.media&&{...state.media,path:undefined},fresh:state.fresh});
const cast=(type,data)=>{for(const r of clients)r.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);};
const fail=(code,msg)=>Object.assign(Error(msg),{code});
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.mp4':'video/mp4','.webm':'video/webm'};

function ff(cmd,args){return new Promise((ok,no)=>{const c=spawn(cmd,args,{stdio:['ignore','pipe','pipe']});let o='',e='';c.stdout.on('data',d=>o+=d);c.stderr.on('data',d=>e+=d);
  c.on('error',()=>no(fail(500,`${cmd} is missing. Install FFmpeg and make sure it is on PATH.`)));c.on('close',x=>x?no(fail(422,'FFmpeg could not read this video: '+e.trim().slice(-300))):ok(o));});}
export async function openMedia(file,name=path.basename(file)){
  const j=JSON.parse(await ff('ffprobe',['-v','error','-show_streams','-show_format','-of','json','file:'+file]));
  const v=j.streams.find(s=>s.codec_type==='video');if(!v)throw fail(422,'That file has no video in it.');
  const rot=Math.abs(v.side_data_list?.find(s=>s.rotation!=null)?.rotation||0)%180===90;
  const [a,b]=v.avg_frame_rate.split('/').map(Number);let fps=a/b||30;const nice=[23.976,24,25,29.97,30,48,50,59.94,60,120].find(f=>Math.abs(f-fps)<.06);fps=nice||fps;
  const duration=+(v.duration||j.format.duration);
  state.media={id:randomUUID().slice(0,8),name,path:file,width:rot?v.height:v.width,height:rot?v.width:v.height,fps,duration,frames:Math.max(1,Math.round(duration*fps)),audio:j.streams.some(s=>s.codec_type==='audio'),pix:v.pix_fmt};
  state.fresh=true;save();cast('state',pub());return pub();
}
const proxies=new Map();
function proxy(kind){const m=state.media;if(!m)throw fail(404,'Open a video first.');const k=m.id+kind,f=path.join(WORK,`proxy-${m.id}.${kind}`);
  if(!proxies.has(k)){const p=ff('ffmpeg',['-v','error','-y','-i','file:'+m.path,'-vf',"scale='if(gt(iw,ih),min(iw,1280),-2)':'if(gt(iw,ih),-2,min(ih,1280))',format=yuv420p",...(kind==='webm'?['-c:v','libvpx','-deadline','realtime','-cpu-used','8','-b:v','6M','-c:a','libopus']:['-c:v','libx264','-preset','veryfast','-crf','16','-g','15','-c:a','aac','-movflags','+faststart']),f]).then(()=>f);
    p.catch(()=>proxies.delete(k));proxies.set(k,p);}
  return proxies.get(k);}

// ---- export: ffmpeg decodes at 16 bit, the browser grades each frame, ffmpeg encodes
let job=null;
const deep=m=>`scale=${m.width}:${m.height},format=yuv420p16le,hqdn3d=1:1:2:1.2,format=rgba64le`;
const drainer=(stream,size)=>{let chunks=[],have=0,ended=false,wake=()=>{};stream.on('data',d=>{chunks.push(d);have+=d.length;if(have>size*3)stream.pause();wake();});const end=()=>{ended=true;wake();};stream.on('end',end);stream.on('close',end);
  return async()=>{while(have<size&&!ended){stream.resume();await new Promise(r=>wake=r);}if(have<size)return null;const all=Buffer.concat(chunks,have),f=all.subarray(0,size),rest=all.subarray(size);chunks=rest.length?[rest]:[];have=rest.length;if(have<size*2)stream.resume();return f;};};
function stopJob(){if(!job)return;job.dec.kill();job.enc.kill();job=null;}
function startExport({start=0,end,quality='share'}={}){
  const m=state.media;if(!m)throw fail(404,'Open a video first.');if(job)throw fail(409,'An export is already running.');
  start=Math.max(0,+start||0);end=Math.min(m.duration,+end||m.duration);if(end-start<.03)throw fail(400,'The end must be after the start.');
  const s=Math.max(1,1080/Math.min(m.width,m.height)),even=x=>Math.round(x/2)*2,width=even(m.width*s),height=even(m.height*s);
  const id=randomUUID().slice(0,8),out=path.join(WORK,`gradelab-${id}.mp4`),size=m.width*m.height*8;
  // input-side trim after decode start keeps frames exact; light denoise with little temporal lag
  const vf=`fps=${m.fps},${deep(m)}`;
  const dec=spawn('ffmpeg',['-v','error','-ss',String(start),'-t',String(end-start),'-i','file:'+m.path,'-an','-vf',vf,'-frames:v',String(Math.round((end-start)*m.fps)),'-f','rawvideo','-'],{stdio:['ignore','pipe','pipe']});
  const rate=width*height*m.fps/62208000;
  const q=quality==='max'?['-crf','15','-preset','medium']:['-crf','20','-preset','fast','-maxrate',Math.round(2800*Math.max(1,rate))+'k','-bufsize',Math.round(5600*Math.max(1,rate))+'k'];
  const enc=spawn('ffmpeg',['-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',`${width}x${height}`,'-r',String(m.fps),'-i','-','-ss',String(start),'-t',String(end-start),'-i','file:'+m.path,'-map','0:v','-map','1:a?','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-c:v','libx264',...q,'-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','160k','-movflags','+faststart',out],{stdio:['pipe','ignore','pipe']});
  const J=job={id,out,dec,enc,width,height,inW:m.width,inH:m.height,total:Math.round((end-start)*m.fps),done:0,params:{...state.params},err:'',next:drainer(dec.stdout,size),touched:Date.now()};
  for(const p of[dec,enc]){p.stderr.on('data',d=>J.err=(J.err+d).slice(-500));p.on('error',e=>J.err+=e.message);}enc.stdin.on('error',()=>{});
  J.finished=new Promise(r=>enc.on('close',r));
  return{id,width,height,inW:m.width,inH:m.height,total:J.total,params:J.params};
}
setInterval(()=>{if(job&&Date.now()-job.touched>120000)stopJob();},15000).unref();

async function body(req,max=32e6){const c=[];let n=0;for await(const d of req){n+=d.length;if(n>max)throw fail(413,'Too large.');c.push(d);}return Buffer.concat(c);}
const json=async req=>{const b=await body(req);try{return b.length?JSON.parse(b):{};}catch{throw fail(400,'Bad JSON.');}};
async function sendFile(req,res,f,type,download){const s=await stat(f).catch(()=>{throw fail(404,'Not found');});const h={'content-type':type,'accept-ranges':'bytes','cache-control':'no-cache'};if(download)h['content-disposition']=`attachment; filename="${download}"`;
  const r=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');let a=0,b=s.size-1;if(r&&(r[1]||r[2])){if(r[1]){a=+r[1];if(r[2])b=Math.min(b,+r[2]);}else a=Math.max(0,s.size-+r[2]);if(a>b){res.writeHead(416,{'content-range':`bytes */${s.size}`});return res.end();}h['content-range']=`bytes ${a}-${b}/${s.size}`;}
  h['content-length']=b-a+1;res.writeHead(h['content-range']?206:200,h);if(req.method==='HEAD'||!s.size)return res.end();await pipeline(createReadStream(f,{start:a,end:b}),res).catch(()=>{});}

async function route(req,res,port){
  const u=new URL(req.url,'http://x'),p=u.pathname,M=req.method,ok=(o,c=200)=>{res.writeHead(c,{'content-type':'application/json'});res.end(JSON.stringify(o));};
  // Local only: refuse other hostnames (DNS rebinding) and requests made by other websites
  const hosts=[`localhost:${port}`,`127.0.0.1:${port}`];
  if(!hosts.includes(req.headers.host))throw fail(403,'Open this app at http://localhost:'+port);
  if(req.headers.origin&&!hosts.some(h=>req.headers.origin==='http://'+h))throw fail(403,'Cross-site request refused.');
  if(p==='/api/state')return ok(pub());
  if(p==='/api/events'){res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'});res.write(`event: state\ndata: ${JSON.stringify(pub())}\n\n`);clients.add(res);req.on('close',()=>clients.delete(res));return;}
  if(p==='/api/params'&&M==='POST'){const b=await json(req),c=clean(b.changes);state.params={...state.params,...c};state.fresh=false;save();cast('params',{params:state.params,by:b.by||'cli'});return ok({params:state.params,applied:c});}
  if(p==='/api/open'&&M==='POST'){const f=path.resolve(String((await json(req)).path||''));if(!existsSync(f))throw fail(404,'No file at '+f);return ok(await openMedia(f));}
  if(p==='/api/upload'&&M==='POST'){const name=path.basename(u.searchParams.get('name')||'video.mp4').slice(-120),ext=(path.extname(name).match(/^\.[a-z0-9]{1,5}$/i)||['.mp4'])[0],f=path.join(WORK,`src-${randomUUID().slice(0,8)}${ext}`);
    try{await pipeline(req,createWriteStream(f));return ok(await openMedia(f,name));}catch(e){await rm(f,{force:true});throw e;}}
  if(p==='/api/proxy')return sendFile(req,res,await proxy(u.searchParams.get('kind')==='webm'?'webm':'mp4'),TYPES['.'+(u.searchParams.get('kind')==='webm'?'webm':'mp4')]);
  if(p==='/api/frame'){const m=state.media;if(!m)throw fail(404,'Open a video first.');const t=Math.min(Math.max(0,+u.searchParams.get('t')||0),Math.max(0,m.duration-.05));
    const c=spawn('ffmpeg',['-v','error','-ss',String(t),'-i','file:'+m.path,'-frames:v','1','-vf',deep(m),'-f','rawvideo','-']);c.on('error',()=>{});res.writeHead(200,{'content-type':'application/octet-stream'});return pipeline(c.stdout,res).catch(()=>{});}
  if(p==='/api/providers')return ok(await listProviders());
  if(p==='/api/agent'&&M==='POST'){const b=await json(req);if(!String(b.prompt||'').trim())throw fail(400,'Type a request first.');
    const r=await askAgent({...b,params:state.params,image:typeof b.image==='string'?b.image:null,history:Array.isArray(b.history)?b.history:[]}).catch(e=>{throw fail(502,e.message);});
    const before=Object.fromEntries(Object.keys(r.changes).map(k=>[k,state.params[k]]));state.params={...state.params,...r.changes};state.fresh=false;save();cast('params',{params:state.params,by:'agent'});return ok({...r,before});}
  if(p==='/api/export'&&M==='POST')return ok(startExport(await json(req)));
  if(p==='/api/export'&&M==='DELETE'){const f=job?.out;stopJob();if(f)setTimeout(()=>rm(f,{force:true}),500);return ok({});}
  if(p==='/api/export/frame'){const J=job;if(!J||J.id!==u.searchParams.get('id'))throw fail(410,'This export was stopped.');J.touched=Date.now();
    if(M==='GET'){const f=await J.next();if(!f){if(!J.done){const e=J.err;stopJob();throw fail(500,'FFmpeg could not decode: '+e);}res.writeHead(204);return res.end();}res.writeHead(200,{'content-type':'application/octet-stream','content-length':f.length});return res.end(f);}
    const b=await body(req,J.width*J.height*4);if(b.length!==J.width*J.height*4)throw fail(400,'Wrong frame size.');if(J.enc.exitCode!==null)throw fail(500,'FFmpeg could not encode: '+J.err);
    if(!J.enc.stdin.write(b))await Promise.race([new Promise(r=>J.enc.stdin.once('drain',r)),J.finished]);J.done++;return ok({done:J.done});}
  if(p==='/api/export/finish'&&M==='POST'){const J=job;if(!J)throw fail(410,'This export was stopped.');J.enc.stdin.end();const code=await J.finished;job=null;if(code)throw fail(500,'FFmpeg could not encode: '+J.err);return ok({url:'/exports/'+path.basename(J.out),file:J.out,frames:J.done});}
  const ex=/^\/exports\/(gradelab-[0-9a-f]{8}\.mp4)$/.exec(p);if(ex)return sendFile(req,res,path.join(WORK,ex[1]),'video/mp4',(state.media?.name||'video').replace(/\.[^.]*$/,'').replace(/[^\w.-]+/g,'_')+'_graded.mp4');
  if(p.startsWith('/api/'))throw fail(404,'Not found');
  const f=path.join(WEB,p==='/'?'index.html':path.normalize(decodeURIComponent(p)));if(!f.startsWith(WEB+path.sep))throw fail(404,'Not found');return sendFile(req,res,f,TYPES[path.extname(f)]||'application/octet-stream');
}
export function serve(port=+process.env.PORT||4600){return new Promise((ok,no)=>{const s=http.createServer((q,r)=>route(q,r,s.address().port).catch(e=>{if(r.headersSent)return r.destroy();r.writeHead(Number.isInteger(e.code)?e.code:500,{'content-type':'application/json'});r.end(JSON.stringify({error:e.message}));}));
  s.requestTimeout=0;s.on('error',no);s.listen(port,'127.0.0.1',()=>ok({server:s,port:s.address().port,url:`http://localhost:${s.address().port}`}));});}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const s=await serve().catch(e=>{console.error(e.code==='EADDRINUSE'?'That port is taken. GradeLab may already be running; otherwise set PORT to another number.':e.message);process.exit(1);});console.log('GradeLab is running at '+s.url);if(process.argv[2])await openMedia(path.resolve(process.argv[2])).then(()=>console.log('Opened '+process.argv[2]),e=>console.error(e.message));}
