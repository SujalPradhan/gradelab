// The assistant's own pointer: shows what it is looking at and drags each slider it changes.
const wait=ms=>new Promise(r=>setTimeout(r,ms)),frame=()=>new Promise(r=>{requestAnimationFrame(r);setTimeout(r,80);});
const ease=t=>t<.5?4*t*t*t:1-(-2*t+2)**3/2;
export class Cursor{
  constructor(scroller,stage){this.scroller=scroller;this.stage=stage;this.x=innerWidth/2;this.y=innerHeight/2;this.skip=false;
    const e=this.el=document.createElement('div');e.id='cursor';e.hidden=true;e.setAttribute('aria-hidden','true');
    e.innerHTML='<svg width="26" height="28" viewBox="0 0 26 28"><path d="M3 2l19 10.5-8.6 2.2L9 23z" fill="#e2a566" stroke="#1c130a" stroke-width="1.6" stroke-linejoin="round"/></svg><span></span>';
    this.tag=e.lastElementChild;document.body.append(e);
    addEventListener('keydown',k=>{if(k.key==='Escape')this.skip=true;});
    for(const t of['pointerdown','wheel'])scroller.addEventListener(t,()=>this.skip=true,{passive:true});}
  get instant(){return this.skip||document.hidden||matchMedia('(prefers-reduced-motion:reduce)').matches;}
  show(name,text){this.name=name;this.skip=false;this.el.hidden=false;this.label(text);this.put(this.x,this.y);}
  hide(){this.el.hidden=true;this.el.classList.remove('down');this.watching=0;}
  label(t){this.tag.textContent=t?`${this.name}: ${t}`:this.name;}
  put(x,y){this.x=x;this.y=y;this.el.style.transform=`translate(${x}px,${y}px)`;this.tag.classList.toggle('left',x>innerWidth-this.tag.offsetWidth-34);}
  async tween(ms,f){const t0=performance.now();for(;;){const t=this.instant?1:Math.min(1,(performance.now()-t0)/ms);f(ease(t));if(t>=1)return;await frame();}}
  async to(at,ms=420){const x=this.x,y=this.y;await this.tween(ms,t=>{const[a,b]=at();this.put(x+(a-x)*t,y+(b-y)*t);});}
  /** Drift over the picture until something else takes the pointer. */
  async watch(box){const id=this.watching=Math.random(),spots=[[.5,.4],[.38,.5],[.62,.46],[.5,.62],[.3,.3],[.7,.7]];
    for(let i=0;this.watching===id;i++){const[a,b]=spots[i%spots.length],r=box.getBoundingClientRect(),x=this.x,y=this.y,t0=performance.now();
      while(this.watching===id){const t=this.instant?1:Math.min(1,(performance.now()-t0)/900);this.put(x+(r.left+r.width*a-x)*ease(t),y+(r.top+r.height*b-y)*ease(t));if(t>=1)break;await frame();}
      await wait(450);}}
  reveal(row){row.closest('details').open=true;const own=this.scroller.scrollHeight>this.scroller.clientHeight+2,s=own?this.scroller:document.scrollingElement,r=row.getBoundingClientRect();
    const top=own?s.getBoundingClientRect().top:this.stage.getBoundingClientRect().bottom,h=own?s.clientHeight:innerHeight-top;
    if(r.top<top+20||r.bottom>top+h-20)s.scrollTo({top:s.scrollTop+r.top-top-h/2,behavior:'instant'});}
  /** Drag one slider from its value to the new one. set(value) is called all the way along. */
  async drag({row,input,label,from,to,set,ms}){this.watching=0;if(this.instant)return set(to);
    this.reveal(row);row.classList.add('live');const at=v=>()=>{const r=input.getBoundingClientRect(),k=(v-input.min)/(input.max-input.min);return[r.left+8+(r.width-16)*k,r.top+r.height/2];};
    this.label(label);await this.to(at(from),ms*.45);this.el.classList.add('down');
    await this.tween(ms*.55,t=>{const v=from+(to-from)*t;set(t>=1?to:v);const[x,y]=at(v)();this.put(x,y);});
    this.el.classList.remove('down');row.classList.remove('live');}
}
