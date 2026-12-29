// Single source of truth: sliders, agent and CLI all use this list.
// [name, group, label, min, max, default, step, what it does (also read by the agent)]
const T = [
['blackIn','Log','Black point',0,.4,.148,.002,'Input level mapped to black. Log footage sits around 0.12-0.16, normal video near 0.'],
['whiteIn','Log','White point',.5,1,.80,.005,'Input level mapped to white. Log footage 0.75-0.9, normal video 1.'],
['exposure','Light','Exposure',-1.5,1.5,0,.02,'Overall brightness in stops.'],
['contrast','Light','Contrast',0,2,1,.02,'S-curve strength. 0 flat, 1 filmic, 2 very hard.'],
['shadows','Light','Shadows',-1,1,0,.02,'Lift (+) or crush (-) dark tones.'],
['highlights','Light','Highlights',-1,1,0,.02,'Raise (+) or recover (-) bright tones.'],
['temperature','Colour','Temperature',-1,1,0,.02,'Cool (-) to warm (+), whole frame.'],
['tint','Colour','Tint',-1,1,0,.02,'Green (-) to magenta (+), whole frame.'],
['saturation','Colour','Saturation',0,4,1.7,.05,'Colour strength away from skin. Log needs about 1.7, normal video 1.'],
['skinOn','Skin','Separate skin',0,1,1,1,'1 grades skin separately from the scene, 0 grades everything together.'],
['skinLight','Skin','Skin brightness',.6,1.6,1.07,.01,'Brightness of skin only.'],
['definition','Skin','Muscle definition',0,2,1,.02,'Broad light/shadow contrast on skin. Above 1.4 can look harsh.'],
['veins','Skin','Vein detail',0,2.5,1,.05,'Fine contrast on skin: veins, striations. High values also amplify noise.'],
['skinSat','Skin','Skin colour',0,4.5,2.85,.05,'Colour strength on skin. Log needs about 2.8, normal video about 1.1.'],
['bronze','Skin','Bronze',0,1,.35,.01,'Pulls skin hue toward an even bronze.'],
['evenness','Skin','Even colour',0,1,.6,.01,'Smooths blotchy skin colour. Does not blur detail.'],
['bgLight','Scene','Scene brightness',.2,1.4,.70,.01,'Brightness of everything except skin.'],
['wallDim','Scene','Dim grey walls',0,.5,.10,.01,'Extra darkening of bright neutral surfaces.'],
['reds','Scene','Red accents',0,3,1.9,.05,'Extra saturation for strong reds away from skin.'],
['coolShadows','Scene','Cool shadows',0,3,1,.05,'Blue tone in dark areas of the scene.'],
['vignette','Scene','Vignette',0,1,.52,.01,'Darkens edges around the subject.'],
['grain','Scene','Film grain',0,1,.2,.01,'Fine monochrome grain.'],
['subjectX','Subject','Subject X',0,1,.47,.005,'Centre of the subject, 0 left, 1 right. Aims vignette and skin selection.'],
['subjectY','Subject','Subject Y',0,1,.475,.005,'Centre of the subject, 0 top, 1 bottom.'],
['subjectSize','Subject','Subject size',.1,1.5,.5,.01,'Radius of the area searched for skin, relative to frame width.'],
['keySens','Subject','Skin sensitivity',.3,2.5,1,.02,'Raise if skin is missed, lower if warm walls or wood are picked up.'],
['keyFloor','Subject','Skin floor',0,1,.652,.002,'Ignore everything below this height when looking for skin (0 top, 1 bottom).'],
['zoom','Frame','Zoom',1,3,1,.01,'Crop in. Keeps the frame shape.'],
['cropX','Frame','Crop X',0,1,.5,.005,'Horizontal crop position.'],
['cropY','Frame','Crop Y',0,1,.5,.005,'Vertical crop position.'],
];
export const SPEC = T.map(([name,group,label,min,max,def,step,help])=>({name,group,label,min,max,def,step,help}));
const BY = Object.fromEntries(SPEC.map(s=>[s.name,s]));
export const DEFAULTS = Object.fromEntries(SPEC.map(s=>[s.name,s.def]));
/** Every control at "no change": the clip looks exactly as it was shot. */
export const NEUTRAL = {...DEFAULTS,blackIn:0,whiteIn:1,contrast:0,saturation:1,skinLight:1,definition:0,veins:0,skinSat:1,bronze:0,evenness:0,bgLight:1,wallDim:0,reds:0,coolShadows:0,vignette:0,grain:0};
/** Keep only known names with finite numbers, clamped to range. Everything untrusted goes through here. */
export function clean(changes){
  const out={};
  for(const [k,v] of Object.entries(changes||{})){
    const s=Object.hasOwn(BY,k)&&BY[k], n=typeof v==='boolean'?+v:typeof v==='string'&&v.trim()!==''?Number(v):v;
    if(!s||typeof n!=='number'||!Number.isFinite(n)) continue;
    const c=Math.min(s.max,Math.max(s.min,n)); out[k]=s.step===1?Math.round(c):+c.toFixed(4);
  }
  return out;
}
const look=o=>({...o});
export const PRESETS = {
  'Bronze gym': look({exposure:0,contrast:1,shadows:0,highlights:0,temperature:0,tint:0,saturation:1.7,skinLight:1.07,definition:1,veins:1,skinSat:2.85,bronze:.35,evenness:.6,bgLight:.7,wallDim:.1,reds:1.9,coolShadows:1,vignette:.52,grain:.2}),
  'Hard light': look({exposure:0,contrast:1.35,shadows:-.15,highlights:.1,temperature:0,tint:0,saturation:1.3,skinLight:1.05,definition:1.4,veins:1.6,skinSat:2.4,bronze:.3,evenness:.7,bgLight:.55,wallDim:.2,reds:1.2,coolShadows:1.3,vignette:.7,grain:.35}),
  'Black & white': look({exposure:.05,contrast:1.25,shadows:-.05,highlights:.1,temperature:0,tint:0,saturation:0,skinLight:1.1,definition:1.3,veins:1.5,skinSat:0,bronze:0,evenness:1,bgLight:.6,wallDim:.15,reds:0,coolShadows:0,vignette:.6,grain:.5}),
  'Clean & bright': look({exposure:.25,contrast:.8,shadows:.1,highlights:0,temperature:.05,tint:0,saturation:1.7,skinLight:1.05,definition:.7,veins:.7,skinSat:2.5,bronze:.3,evenness:.6,bgLight:.95,wallDim:0,reds:1,coolShadows:.4,vignette:.2,grain:.05}),
};
