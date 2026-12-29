#!/usr/bin/env node
// Headless and scripting front end. It drives the same page, so results match the browser.
import path from 'node:path';
import {existsSync} from 'node:fs';
import {copyFile,writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {SPEC,PRESETS,clean} from './web/params.js';
const HELP=`gradelab <command>
  open  <video>                         start the app with a video
  params                                list every control
  get                                   print current values from the running app
  set   name=value ...                  change values live in the running app
  agent "<request>" [-a provider]       ask the agent, using the running app's video
  still <video> <out.jpg> [options]     render one frame       (--at seconds)
  render <video> <out.mp4> [options]    render the whole video (--from s --to s --quality share|max)
options for still/render: --preset "Bronze gym"  --set name=value (repeatable)  --ask "<request>"  -a provider  --passes 2
providers: claude-cli codex-cli foundry-claude foundry-openai anthropic`;
const {values:o,positionals:[cmd,...a]}=parseArgs({allowPositionals:true,options:{preset:{type:'string'},set:{type:'string',multiple:true,default:[]},ask:{type:'string'},agent:{type:'string',short:'a',default:'claude-cli'},passes:{type:'string',default:'2'},at:{type:'string',default:'0'},from:{type:'string'},to:{type:'string'},quality:{type:'string',default:'share'},help:{type:'boolean',short:'h'}}});
const die=m=>{console.error(m);process.exit(1);};
const pairs=l=>{const raw=Object.fromEntries(l.map(x=>{const i=x.indexOf('=');return[x.slice(0,i),x.slice(i+1)];})),c=clean(raw);for(const k in raw)if(!(k in c))die(`Unknown control or bad number: ${k}. Run "gradelab params".`);return c;};
const live=`http://localhost:${process.env.PORT||4600}`;
const api=async(p,b,base=live)=>{let r;try{r=await fetch(base+p,b?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)}:{});}catch{die('GradeLab is not running. Start it with "npm start".');}const j=await r.json();if(!r.ok)throw Error(j.error);return j;};
async function page(base,fn){
  const {chromium}=await import('playwright-core');const x=process.env.CHROME_PATH;let b;
  for(const opt of x?[{executablePath:x}]:[{channel:'chrome'},{channel:'msedge'},{}])try{b=await chromium.launch({...opt,args:['--enable-gpu','--ignore-gpu-blocklist']});break;}catch(e){var err=e;}
  if(!b)throw Error('No Chrome or Edge found. Install Chrome or set CHROME_PATH.\n'+err.message.split('\n')[0]);
  try{const p=await b.newPage({viewport:{width:900,height:700}});p.on('pageerror',e=>console.error('page:',e.message));await p.exposeFunction('cliProgress',(d,t)=>process.stderr.write(`\r${d}/${t} frames`));
    await p.goto(base+'/?headless=1');await p.waitForFunction(()=>window.gradelab?.ready,null,{timeout:120000});return await fn(p);}finally{await b.close();}}
const report=r=>{console.log(r.message);for(const[k,v]of Object.entries(r.changes))console.log(`  ${k}: ${r.before[k]} -> ${v}`);};
try{
  if(o.help||!cmd)console.log(HELP);
  else if(cmd==='params')for(const s of SPEC)console.log(`${s.name.padEnd(13)} ${String(s.min).padStart(5)} .. ${String(s.max).padEnd(4)} (${s.def})  ${s.help}`);
  else if(cmd==='get')console.log(JSON.stringify((await api('/api/state')).params,null,1));
  else if(cmd==='set'){if(!a.length)die('Example: gradelab set veins=1.4 bgLight=0.6');console.log(JSON.stringify((await api('/api/params',{changes:pairs(a),by:'cli'})).applied));}
  else if(cmd==='agent'){if(!a[0])die('Example: gradelab agent "make it moodier"');await api('/api/state');await page(live,async p=>{for(const r of await p.evaluate(([q,g,n])=>gradelab.agent(q,g,n),[a[0],o.agent,+o.passes]))report(r);});}
  else if(cmd==='open'){const {serve,openMedia}=await import('./server.mjs');const s=await serve();if(a[0])await openMedia(path.resolve(a[0]));console.log('GradeLab is running at '+s.url);}
  else if(cmd==='render'||cmd==='still'){
    if(a.length<2||!existsSync(a[0]))die(`Usage: gradelab ${cmd} <video> <out>`);if(o.preset&&!PRESETS[o.preset])die('Presets: '+Object.keys(PRESETS).join(', '));
    const sets=pairs(o.set);const {serve,openMedia,ephemeral}=await import('./server.mjs');ephemeral();const s=await serve(0);await openMedia(path.resolve(a[0]));
    await page(s.url,async p=>{
      await p.evaluate(t=>gradelab.seek(t),+o.at);
      const c={...(o.preset?PRESETS[o.preset]:{}),...sets};if(Object.keys(c).length)await p.evaluate(c=>gradelab.set(c),c);
      if(o.ask)for(const r of await p.evaluate(([q,g,n])=>gradelab.agent(q,g,n),[o.ask,o.agent,+o.passes]))report(r);
      if(cmd==='still')await writeFile(a[1],Buffer.from(await p.evaluate(()=>gradelab.still()),'base64'));
      else{const r=await p.evaluate(q=>gradelab.export(q,(d,t)=>d%15===0&&cliProgress(d,t)),{start:o.from,end:o.to,quality:o.quality});await copyFile(r.file,a[1]);process.stderr.write('\n');}
      console.log('Saved '+a[1]);});
    process.exit(0);}
  else die(HELP);
}catch(e){die(e.message.replace(/^page\.evaluate: (Error: )?/,'').split('\n    at')[0]);}
