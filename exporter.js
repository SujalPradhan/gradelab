// Decodes the original, grades every frame with the same engine as the preview, writes an MP4. All in this browser.
import {Engine} from './engine.js';
export async function exportVideo({file,params,span,start,end,quality,width,height,onProgress,signal}){
  if(!('VideoEncoder'in window))throw Error('This browser cannot export video. Use a current Chrome, Edge or Safari.');
  const M=await import('./mediabunny.js'),input=new M.Input({source:new M.BlobSource(file),formats:M.ALL_FORMATS});
  try{
    const s=Math.max(1,1080/Math.min(width,height)),even=x=>Math.round(x/2)*2,w=even(width*s),h=even(height*s);
    const eng=new Engine(document.createElement('canvas')),pad=document.createElement('canvas');eng.span=span;const x=pad.getContext('2d');pad.width=width;pad.height=height;
    const output=new M.Output({format:new M.Mp4OutputFormat({fastStart:'in-memory'}),target:new M.BufferTarget()});
    const rate=(quality==='max'?12e6:3.2e6)*Math.max(1,w*h/2073600);
    const codec=await M.canEncodeVideo('avc',{width:w,height:h,bitrate:rate})?'avc':'vp9';
    const conv=await M.Conversion.init({input,output,tracks:'primary',trim:{start,end},video:{codec,bitrate:rate,forceTranscode:true,allowTransformationMetadata:false,processedWidth:w,processedHeight:h,
      process(f){x.drawImage(f.toCanvasImageSource(),0,0,width,height);eng.load(pad);eng.render(params,{width:w,height:h});return eng.canvas;}}});
    const lost=conv.discardedTracks.map(d=>d.track.type);
    if(!conv.isValid||lost.includes('video'))throw Error('This browser cannot decode this clip. Export it from your gallery as H.264 and open that copy.');
    conv.onProgress=onProgress;const stop=()=>conv.cancel();signal.addEventListener('abort',stop,{once:true});
    await conv.execute().catch(e=>{throw signal.aborted?Error('Export stopped.'):e;});if(signal.aborted)throw Error('Export stopped.');
    eng.g.getExtension('WEBGL_lose_context')?.loseContext();
    return{blob:new Blob([output.target.buffer],{type:'video/mp4'}),silent:lost.includes('audio')};
  }finally{input.dispose?.();}
}
