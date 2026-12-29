// One-tap looks and the sample gallery. Looks are written for normal (already processed) video;
// adapt() scales colour up for log footage, which starts out grey and flat.
export const IDEAS=['Make the person stand out','Warm golden hour','Moody film look','Clean and bright','Black and white'];
export const LOOKS={
  'Make the person stand out':{exposure:.05,contrast:.95,shadows:-.05,highlights:-.05,saturation:.85,skinLight:1.08,definition:.9,veins:.6,skinSat:1.15,bronze:.15,evenness:.4,bgLight:.8,wallDim:.12,coolShadows:.6,vignette:.45,grain:.1},
  'Warm golden hour':{exposure:0,contrast:.7,shadows:.08,highlights:-.2,temperature:.45,tint:.06,saturation:1.15,skinLight:1.05,definition:.4,skinSat:1.2,bronze:.25,evenness:.4,bgLight:.95,vignette:.3,grain:.12},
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
// Where the person is in each sample, so skin and vignette follow them.
const middle={subjectX:.5,subjectY:.45,subjectSize:.45,keySens:.85,keyFloor:1};
export const SAMPLES=[
  {id:'gym',name:'Gym, shot in log',src:'demo.mp4',poster:'samples/gym.jpg',start:.5,log:true,frame:null,ideas:['Make me the hero of the shot',...IDEAS.slice(1)]},
  {id:'office',name:'Walking in',src:'samples/office.mp4',poster:'samples/office.jpg',start:.55,log:false,frame:{skinOn:0,subjectX:.47,subjectY:.4,subjectSize:.35,keyFloor:1}},
  {id:'portrait',name:'Portrait',src:'samples/portrait.mp4',poster:'samples/portrait.jpg',start:.4,log:false,frame:{skinOn:0,subjectX:.37,subjectY:.45,subjectSize:.4,keyFloor:1}},
  {id:'meeting',name:'Team meeting',src:'samples/meeting.mp4',poster:'samples/meeting.jpg',start:.4,log:false,frame:{...middle,subjectX:.55,subjectSize:.8,keySens:1}},
];
export const FRAME_FOR_OTHER_CLIPS=middle;
export const ALIAS={'Make me the hero of the shot':'Make the person stand out'};
