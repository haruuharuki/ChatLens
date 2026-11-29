/** E.4.1: independent local geometry, never supplies invented text. */
import {parseDiscordTimestamp} from './discord-timestamp.mjs?v=d1c';
import {hasMentionBackground} from './d4-layout.mjs?v=e41';
const valid=b=>b&&['x0','x1','y0','y1'].every(k=>Number.isFinite(b[k]))&&b.x1>b.x0&&b.y1>b.y0;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const ov=(a,b)=>Math.max(0,Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0));
const median=a=>a.length?a.sort((a,b)=>a-b)[Math.floor(a.length/2)]:0;
const rgb=(p,w,x,y)=>{const i=(y*w+x)*4;return [p[i],p[i+1],p[i+2]];};
const hi=c=>Math.max(...c),lo=c=>Math.min(...c);
const vivid=c=>hi(c)>=115&&hi(c)-lo(c)>=45;
const white=c=>lo(c)>=185&&hi(c)-lo(c)<=30;
const gray=c=>lo(c)>=105&&hi(c)<=175&&hi(c)-lo(c)<=22;
const ink=c=>hi(c)>=105;
const nameInk=c=>vivid(c)||white(c);
function visit(p,w,h,b,f){for(let y=clamp(Math.floor(b.y0),0,h);y<clamp(Math.ceil(b.y1),0,h);y++)for(let x=clamp(Math.floor(b.x0),0,w);x<clamp(Math.ceil(b.x1),0,w);x++)f(rgb(p,w,x,y),x,y);}
function count(p,w,h,b,f){let n=0;visit(p,w,h,b,c=>{if(f(c))n++;});return n;}
function bands(counts,min,gap){const out=[];let start=-1,last=-1;for(let i=0;i<counts.length;i++){if(counts[i]>=min){if(start<0)start=i;last=i;}else if(start>=0&&i-last>gap){out.push([start,last+1]);start=-1;}}if(start>=0)out.push([start,last+1]);return out;}
function heightEstimate(rows,w,h){return median(rows.filter(r=>['body','fragment'].includes(r.kind)&&valid(r.bbox)&&!r.splitBody&&r.bbox.x1-r.bbox.x0>r.bbox.y1-r.bbox.y0&&r.bbox.y1-r.bbox.y0>=12&&r.bbox.y1-r.bbox.y0<=w*.085).map(r=>r.bbox.y1-r.bbox.y0))||Math.round(w*.04);}
/** A header must have a real name at the text column, separate muted clock
 * and a normal-size avatar. White APP names qualify only with the same geometry. */
export function headerStrips(rows,p,w,h,column){
 if(!column||!p||p.length!==w*h*4)return [];
 const X=clamp(Math.round(column.x),0,w-1),T=heightEstimate(rows,w,h),left=Math.max(0,X-Math.round(T*.14)),right=Math.min(w,X+Math.round(T*1.8));
 const counts=new Uint16Array(h);for(let y=0;y<h;y++)for(let x=left;x<right;x++)if(nameInk(rgb(p,w,x,y)))counts[y]++;
 const out=[];
 for(const [a,z] of bands(counts,Math.max(2,Math.round(T*.08)),Math.max(3,Math.round(T*.20)))){
  const H=z-a;if(H<T*.42||H>T*1.65)continue;
  const y0=Math.max(0,a-Math.ceil(T*.20)),y1=Math.min(h,z+Math.ceil(T*.20));
  if(y0<=2||y1>=h-2)continue;
  const box={x0:left,x1:Math.min(w,Math.round(w*.98)),y0,y1};
  // Avatar is to the left of the ordinary author column, never a mini-avatar
  // sitting inside the reply text column. Require dense visible artwork.
  const avatar={x0:Math.max(0,X-T*2.4),x1:Math.max(0,X-T*.35),y0:a-T*.20,y1:z+T*.55};
  if(avatar.x1-avatar.x0<T*.45||count(p,w,h,avatar,ink)<T*T*.11)continue;
  if(hasMentionBackground(box,p,w,h,column))continue;
  const strong=new Uint16Array(w),muted=new Uint16Array(w),solid=new Uint16Array(w);
  visit(p,w,h,box,(c,x)=>{if(nameInk(c))strong[x]++;if(gray(c))muted[x]++;if(vivid(c))solid[x]++;});
  // Find the first distinct long gray glyph run that follows the name/role badge.
  const clocks=bands(muted,Math.max(2,Math.round(T*.055)),Math.max(5,Math.round(T*.32))).filter(([l,r])=>l>=X+T*1.4&&r-l>=T*2.0);
  for(const [l,r] of clocks){
   let grayInk=0,strongInk=0;for(let x=l;x<r;x++){grayInk+=muted[x];strongInk+=strong[x];}
   if(grayInk<T*T*.22||strongInk>grayInk*.18)continue;
   let last=-1,first=-1;for(let x=left;x<l;x++)if(strong[x]>=2){if(first<0)first=x;last=x;}
   if(first<0||first>X+T*.35||last-first<T*.45||l-last>T*2.2||l-last<T*.05)continue;
   // The APP chip or other role pill must be a raised filled surface,
   // separated from the name by a gap. Do not strip arbitrary trailing words.
   let badge=-1,run=-1;for(let x=first+Math.round(T*.5);x<l;x++){
    let filled=0;for(let y=a;y<z;y++){const c=rgb(p,w,x,y);if((lo(c)>=32&&hi(c)<=100&&hi(c)-lo(c)<18)||vivid(c))filled++;}
    if(filled>=H*.78){if(run<0)run=x;if(x-run>=T*.20){badge=run;break;}}else run=-1;
   }
   let end=last+4;
   if(badge>=0){let before=-1;for(let x=first;x<badge;x++)if(strong[x]>=2)before=x;if(before>=first+T*.35)end=Math.min(badge,before+4);else badge=-1;}
   const nameROI={x0:Math.max(0,Math.min(left,first-4)),x1:Math.min(l-2,end),y0,y1,badge:badge>=0};
   if(!valid(nameROI))continue;
   // A gray timestamp may have a word-sized gap between date and clock.
   let clockEnd=r;for(const [u,v] of clocks)if(u>=clockEnd&&u-clockEnd<T*.8)clockEnd=v;
   const clockROI={x0:Math.max(nameROI.x1,l-3),x1:Math.min(w,clockEnd+5),y0,y1};
   out.push({...box,nameStart:first,nameEnd:nameROI.x1-4,nameROI,clockROI,verifiedGeometry:true});break;
  }
 }
 return out;
}
/** Detect a visible tinted mention chip even if the full OCR line extends
 * far beyond it. A quote's indented avatar and connector are not a chip. */
export function mentionChip(b,p,w,h,column){
 if(!valid(b)||!column)return false;if(hasMentionBackground(b,p,w,h,column))return true;
 const H=b.y1-b.y0,X=Math.round(column.x);if(H<12||b.x0>X+H*.35||b.x1<X+H*.8)return false;
 const y0=Math.max(0,Math.floor(b.y0)),y1=Math.min(h,Math.ceil(b.y1)),end=Math.min(w,Math.ceil(b.x1),X+Math.ceil(H*3));
 const colors=new Map();for(let y=y0;y<y1;y+=2)for(let x=Math.max(0,X);x<end;x+=2){const c=rgb(p,w,x,y);if(hi(c)<35||hi(c)>145||hi(c)-lo(c)<12)continue;const k=c.join(',');let v=colors.get(k);if(!v)colors.set(k,v={n:0,x0:x,x1:x,y0:y,y1:y});v.n++;v.x0=Math.min(v.x0,x);v.x1=Math.max(v.x1,x);v.y0=Math.min(v.y0,y);v.y1=Math.max(v.y1,y);}
 return [...colors.values()].some(v=>v.x0-X<=H*.35&&v.x1-v.x0>=H*.8&&v.y1-v.y0>=H*.45&&v.n>=(v.x1-v.x0)*(v.y1-v.y0)*.085);
}
/** A reply elbow is a thin long gray rail on the left of a mini-avatar. */
export function replyRail(b,p,w,h,column,T){
 if(!valid(b)||!column||T<12)return false;const X=column.x,H=b.y1-b.y0;
 if(b.x0>X+T*1.3||b.x1<X+T*2||H>T*1.65)return false;
 const from=Math.max(0,Math.floor(X-T*2.15)),to=Math.max(0,Math.floor(X-T*.45));
 const y0=clamp(Math.round(b.y0-T*.2),0,h),y1=clamp(Math.round(b.y1+T*.9),0,h);
 const rail=c=>lo(c)>=48&&hi(c)<=105&&hi(c)-lo(c)<=20;
 for(let x=from;x<to;x++){
  let run=0,max=0,begin=0;for(let y=y0;y<y1;y++){if(rail(rgb(p,w,x,y))){if(!run)begin=y;run++;max=Math.max(max,run);}else run=0;}
  if(max<T*.65)continue;
  // Horizontal arm connects to text column near the top of the quote.
  for(let y=y0;y<Math.min(y1,b.y0+H*.7);y++){let n=0;for(let j=x;j<Math.min(w,X-2);j++)if(rail(rgb(p,w,j,y)))n++;if(n>=Math.max(T*.5,(X-x)*.55))return true;}
 }
 return false;
}
function mutedRow(b,p,w,h,column,T){const q={...b,x0:Math.max(0,Math.floor(column.x)),x1:Math.min(b.x1,Math.ceil(column.x+T*3))};const g=count(p,w,h,q,gray),v=count(p,w,h,q,white),c=count(p,w,h,q,vivid);return g>=T*.45&&v<g*.15&&c<g*.20;}
function graphicBox(b,p,w,h,column,T){
 if(!valid(b)||b.x1-b.x0<T*.65)return false;
 const left=Math.max(0,Math.floor(column.x-T*.10)),q={...b,x0:Math.max(left,b.x0)};if(!valid(q))return false;
 const W=q.x1-q.x0,H=q.y1-q.y0;if(W>3.3*T||H>3.3*T||H<T*.60||W/H<.50||W/H>1.7)return false;
 const n=count(p,w,h,q,ink),c=count(p,w,h,q,vivid),v=count(p,w,h,q,white);
 return n>W*H*.64&&(c>W*H*.22||H>T*1.25&&v>W*H*.32);
}
/** Preserve geometry-derived structure before any text selection. */
export function refineE41Rows(rows,p,w,h,column){
 if(!column||!p||p.length!==w*h*4)return rows;
 const T=heightEstimate(rows,w,h),out=rows.map(r=>({...r})).sort((a,b)=>a.bbox.y0-b.bbox.y0||a.bbox.x0-b.bbox.x0);
 let previousReply=null,owner=null,forward=null,lastForward=null;
 for(let i=0;i<out.length;i++){
  const r=out[i],b=r.bbox;if(!valid(b)||['covered','date'].includes(r.kind))continue;
  const stamp=parseDiscordTimestamp(r.text??'',{allowBare24:true});
  const nextHead=out.slice(i+1).find(q=>['header','mixed'].includes(q.kind)&&parseDiscordTimestamp(q.text??'',{allowBare24:true}));
  const chip=!r.layoutHeader&&!stamp&&mentionChip(b,p,w,h,column);
  if(r.kind==='graphic'&&!chip)continue;
  const quote=replyRail(b,p,w,h,column,T)&&!stamp;
  if(chip){Object.assign(r,{kind:'body',mention:true,replyContinuation:false,replyIdentity:null,textLeft:Math.max(0,Math.floor(column.x-4)),reason:'E41: visible mention chip'});}
  else if(!r.layoutHeader&&quote){Object.assign(r,{kind:'reply',replyContinuation:false,reason:'E41: visible reply connector'});}
  else if(!r.layoutHeader&&!stamp&&!r.mention&&previousReply&&b.y0-previousReply.bbox.y1<=T*.65&&b.y0>=previousReply.bbox.y0&&nextHead&&nextHead.bbox.y0-b.y1<=T*1.25&&mutedRow(b,p,w,h,column,T)){
   Object.assign(r,{kind:'reply',replyContinuation:true,reason:'E41: muted continuation of visible reply'});
  }
  if(r.kind==='reply'){previousReply=r;continue;}previousReply=null;
  if(['header','mixed'].includes(r.kind)&&stamp&&!r.mention){owner=r;forward=null;lastForward=null;continue;}
  if(['header','mixed'].includes(r.kind)&&!stamp&&owner&&b.y0>=owner.bbox.y1-4&&b.y0-owner.bbox.y1<=T*3&&b.x0<=column.x+T*.5&&b.x1>column.x&&mutedRow(b,p,w,h,column,T)===false){
   const region={...b,x0:column.x,x1:Math.min(b.x1,column.x+T*3)},avatar={...b,x0:Math.max(0,column.x-T*2),x1:Math.max(0,column.x-T*.4)};
   if(count(p,w,h,region,white)>T&&count(p,w,h,region,vivid)<T*.2&&count(p,w,h,avatar,ink)<T*T*.08){r.kind='body';r.nameEvidence=null;r.layoutHeader=false;r.bodyOwnership=true;}
  }
  if(!['body','fragment'].includes(r.kind))continue;
  if(!r.mention&&!r.bullet&&graphicBox(b,p,w,h,column,T)){r.kind='graphic';r.alternateBody=false;r.reason='E41: dense image-like pixels';continue;}
  const X=column.x,atColumn=b.x1>X&&b.x0<=X+T*.45;
  // A body ROI that extends into an avatar gutter is not evidence of letters
  // there. Use the independently inferred column only when visible text starts
  // at that column; leave indented bullets and quote regions untouched.
  const textStart={...b,x0:Math.max(0,Math.floor(X-T*.12)),x1:Math.min(b.x1,Math.ceil(X+T*1.1))};
  if(column.samples>=4&&atColumn&&!r.bullet&&!r.mention&&b.x0<X-T*.5&&count(p,w,h,textStart,white)>=Math.max(4,T*.3)){r.textLeft=Math.max(r.textLeft??0,textStart.x0);}
  // Retain complete, ordinary orphan body lines; drop only top ink visibly
  // sliced in the text column (not a neighboring clipped name/avatar).
  if(b.y0<=2&&b.y1<T*.85&&!r.mention){const q={x0:Math.max(0,Math.floor(X)),x1:Math.min(w,b.x1),y0:0,y1:2};if(count(p,w,h,q,white)>=T*.4){r.kind='covered';r.edgeClipped=true;continue;}}
  if(owner&&atColumn&&b.y0>=owner.bbox.y1-4)r.bodyOwnership=true;
  // A short standalone row of text-side ink is not an emoji or a control.
  const shortBox={...b,x0:Math.max(0,Math.floor(X-4)),x1:Math.min(w,b.x1)};
  if(owner&&atColumn&&valid(shortBox)&&!r.mention&&!r.bullet){
   let l=w,z=-1,n=0;visit(p,w,h,shortBox,(c,x)=>{if(white(c)){l=Math.min(l,x);z=Math.max(z,x);n++;}});
   if(n>=4&&l<=X+T*.45&&z-l<=T*2.5&&z>=l){r.shortVerified=true;r.textLeft=Math.max(r.textLeft??0,shortBox.x0);r.textRight=Math.min(r.textRight??w,z+5);}
  }
  // Forwarded source card: observed label plus a vertical neutral bar left of
  // indented text. Keep the literal label and source channel, no attribution guess.
  const railX=Math.round(X+T*.1),q={x0:Math.max(0,railX-Math.round(T*.16)),x1:Math.min(w,railX+Math.round(T*.16)),y0:b.y0,y1:b.y1};
  const rail=count(p,w,h,q,c=>lo(c)>=50&&hi(c)<=110&&hi(c)-lo(c)<20);
  if(/\bForwarded\b/i.test(r.text??'')&&b.x0>X+T*.35&&rail>T*T*.04){forward=owner;r.forwardedLabel=true;lastForward=null;}
  if(forward&&rail>T*T*.035&&b.x0>=X+T*.35){r.forwarded=true;r.bodyOwnership=true;if(lastForward&&b.y0-lastForward.bbox.y1>T*.9)r.paragraphBefore=true;lastForward=r;}
 }
 return out;
}
/** Recover an omitted first body row only below a verified timed header.
 * Bounded scan; crop the observed white glyph band, never fabricate OCR. */
export function missingFirstBodies(rows,p,w,h,column,limit=8){
 if(!column||!p||p.length!==w*h*4)return [];
 const T=heightEstimate(rows,w,h),X=Math.max(0,Math.floor(column.x-4)),out=[];
 const heads=rows.filter(r=>['header','mixed'].includes(r.kind)&&valid(r.bbox)&&parseDiscordTimestamp(r.text??'',{allowBare24:true}));
 for(const head of heads){if(out.length>=limit)break;if(head.omitEdge||head.kind==='mixed')continue;const start=Math.max(0,Math.floor(head.bbox.y1)),end=Math.min(h,Math.ceil(start+T*1.6),...heads.filter(r=>r.bbox.y0>start).map(r=>r.bbox.y0));if(end-start<T*.3)continue;
  const n=new Uint16Array(end-start);for(let y=start;y<end;y++)for(let x=X;x<Math.min(w,X+Math.ceil(T*4));x++)if(white(rgb(p,w,x,y)))n[y-start]++;
  const rs=bands(n,1,Math.max(2,Math.round(T*.26)));for(const [a,z] of rs){const y0=start+a,y1=start+z;if(y1-y0<T*.14||y1-y0>T*1.3||y0-start>T*.7)continue;
   if(rows.some(r=>r!==head&&!['covered','graphic'].includes(r.kind)&&valid(r.bbox)&&r.bbox.x1>X+2&&ov({y0,y1},r.bbox)>=(y1-y0)*.50))continue;
   let x1=X,inkN=0;visit(p,w,h,{x0:X,x1:w,y0,y1},(c,x)=>{if(white(c)){x1=Math.max(x1,x+1);inkN++;}});
   if(inkN<4||x1-X<3||x1-X>T*8)continue;const b={x0:X,x1:Math.min(w,x1+Math.max(4,Math.ceil(T*.12))),y0:Math.max(start,y0-Math.ceil(T*.10)),y1:Math.min(end,y1+Math.ceil(T*.10))};
   if(graphicBox(b,p,w,h,column,T))continue;
   out.push({kind:'body',bbox:b,text:'',shortVerified:true,bodyOwnership:true,recoveredBody:true,textLeft:X,reason:'E41: visible first body missing from OCR'});break;
  }
 }
 return out;
}
