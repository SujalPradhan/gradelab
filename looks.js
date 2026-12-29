// One-tap looks and the sample gallery. Looks are written for normal (already processed) video;
// adapt() scales colour up for log footage, which starts out grey and flat.
export const IDEAS=['Make the person stand out','Warm golden hour','Teal and orange','Moody film look','Clean and bright','Black and white'];
export const LOOKS={
  'Make the person stand out':{exposure:.05,contrast:.95,shadows:-.05,highlights:-.05,saturation:.85,skinLight:1.08,definition:.9,veins:.6,skinSat:1.15,bronze:.15,evenness:.4,bgLight:.8,wallDim:.12,coolShadows:.6,vignette:.45,grain:.1},
  'Warm golden hour':{exposure:0,contrast:.7,shadows:.08,highlights:-.2,temperature:.45,tint:.06,saturation:1.15,skinLight:1.05,definition:.4,skinSat:1.2,bronze:.25,evenness:.4,bgLight:.95,vignette:.3,grain:.12},
  'Teal and orange':{exposure:.02,contrast:1.05,shadows:-.05,highlights:-.1,temperature:.12,tint:-.03,saturation:1.25,skinSat:1.15,bronze:.2,bgLight:.95,coolShadows:2.2,reds:1.2,vignette:.3,grain:.1},
  'Moody film look':{exposure:-.12,contrast:1.25,shadows:-.15,highlights:-.05,temperature:-.08,saturation:.75,skinLight:1.02,definition:.8,veins:.4,skinSat:1,bronze:.1,evenness:.5,bgLight:.7,wallDim:.15,coolShadows:1.6,vignette:.62,grain:.35},
  'Clean and bright':{exposure:.22,contrast:.6,shadows:.15,highlights:-.05,temperature:.03,saturation:1.1,skinLight:1.05,definition:.3,skinSat:1.1,evenness:.5,bgLight:1.05,vignette:.1,grain:0},
  'Black and white':{exposure:.05,contrast:1.25,shadows:-.05,highlights:.08,saturation:0,skinLight:1.08,definition:.9,veins:.6,skinSat:0,bronze:0,evenness:.8,bgLight:.75,wallDim:.1,reds:0,coolShadows:0,vignette:.45,grain:.4},
};
/** Log clips need far more colour to look natural (the assistant is told the same). */
export function adapt(look,isLog,skin=true){
  if(!isLog){const out={...look};if(!skin){out.bgLight=+(1-(1-(out.bgLight??1))*.35).toFixed(2);out.wallDim=0;}return out;}
  const out={...look};if('saturation'in out)out.saturation=+(out.saturation*1.7).toFixed(2);if('skinSat'in out)out.skinSat=+(out.skinSat*2.5).toFixed(2);
  if(!('reds'in out))out.reds=1.2;return out;
}
// Where the subject is in each sample, so the vignette (and skin, where on) follow it.
const middle={subjectX:.5,subjectY:.45,subjectSize:.45,keySens:.85,keyFloor:1};
const scenery={skinOn:0,subjectX:.5,subjectY:.5,subjectSize:.7,keyFloor:1};
export const SCENERY_IDEAS=['Warm golden hour','Teal and orange','Moody film look','Clean and bright','Black and white'];
export const SAMPLES=[
  {id:'beach-flat',name:'Beach, flat like log',src:'samples/beach-flat.mp4',poster:'samples/beach-flat.jpg',start:.4,log:true,frame:scenery,ideas:SCENERY_IDEAS},
  {id:'beach',name:'Beach',src:'samples/beach.mp4',poster:'samples/beach.jpg',start:.4,log:false,frame:scenery,ideas:SCENERY_IDEAS},
  {id:'shore',name:'Rocky shore',src:'samples/shore.mp4',poster:'samples/shore.jpg',start:.4,log:false,frame:{...scenery,subjectY:.6},ideas:SCENERY_IDEAS},
  {id:'portrait',name:'Portrait',src:'samples/portrait.mp4',poster:'samples/portrait.jpg',start:.4,log:false,frame:{skinOn:0,subjectX:.37,subjectY:.45,subjectSize:.4,keyFloor:1}},
];
export const FRAME_FOR_OTHER_CLIPS=middle;
export const ALIAS={};
