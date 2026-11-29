// E.2: local-only, bounded evidence. No canvas, screenshot, filename or raw pixels
// survive the per-image read. Hashes are ephemeral and never enter safe reports.
import {formatTextTranscript} from './text-transcript.mjs?v=e43';
import {thaiMarkDominates} from './region-output.mjs?v=e31';
import {corroboratedName} from './name-evidence.mjs?v=e43';
import {mergeObservedTimestamp,resolveQueueClocks} from './e41-time.mjs?v=e43';
const compact=s=>String(s??'').normalize('NFC').replace(/\u0e4d\u0e32/g,'\u0e33').replace(/\s+/gu,'');
const plain=s=>compact(s).replace(/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/gu,'');
const valid=b=>b&&[b.x0,b.x1,b.y0,b.y1].every(Number.isFinite)&&b.x1>b.x0&&b.y1>b.y0;
const box=b=>valid(b)?{x0:b.x0,y0:b.y0,x1:b.x1,y1:b.y1}:null;
const hash=(h,v)=>Math.imul(h^v,16777619)>>>0;
// Two independent accumulators; ignore empty scanlines and right-side floating UI.
export function viewportEvidence(p,w,h){
 if(!p||p.length!==w*h*4||w<100||h<100||h>4000)return null;
 // Fixed x windows: adjacent images may infer slightly different columns.
 // Multiple windows rescue an overlap when floating UI obscures the right.
 const edge=Math.ceil(h*.66),windows=[[.10,.75],[.10,.40],[.20,.55],[.025,.33]];
 const strips=windows.map(([l,r])=>{const x0=Math.floor(w*l),x1=Math.floor(w*r),top=[],bottom=[];
  for(let y=0;y<h;y++){if(y>=edge&&y<h-edge)continue;let a=2166136261,b=0x9e3779b9,n=0;
   for(let x=x0;x<x1;x++){const i=(y*w+x)*4;if(Math.max(p[i],p[i+1],p[i+2])>=120){n++;a=hash(a,x-x0+1);b=(Math.imul(b,31)+(x-x0+1))>>>0;}}
   if(n<6)continue;const row=[y,a,b];if(y<edge)top.push(row);if(y>=h-edge)bottom.push(row);
  }return {top,bottom};});
 // Relative contrast signatures are secondary evidence only: fading near
 // the composer changes absolute brightness, not the shape of glyphs.
 const relative=[[.10,.40],[.10,.75]].map(([l,r])=>{const x0=Math.floor(w*l),x1=Math.floor(w*r),top=[],bottom=[];
  for(let y=0;y<h;y++){if(y>=edge&&y<h-edge)continue;let lo=255,hi=0;
   for(let x=x0;x<x1;x++){const i=(y*w+x)*4,v=Math.max(p[i],p[i+1],p[i+2]);lo=Math.min(lo,v);hi=Math.max(hi,v);}
   if(hi-lo<35)continue;const cut=lo+(hi-lo)*.45;let a=2166136261,b=0x9e3779b9,n=0;
   for(let x=x0;x<x1;x++){const i=(y*w+x)*4;if(Math.max(p[i],p[i+1],p[i+2])>=cut){n++;a=hash(a,x-x0+1);b=(Math.imul(b,31)+(x-x0+1))>>>0;}}
   if(n<6||n>(x1-x0)*.7)continue;const row=[y,a,b];if(y<edge)top.push(row);if(y>=h-edge)bottom.push(row);
  }return {top,bottom};});
 return {w,h,...strips[0],strips,relative};
}
function uniqueRows(rows){const m=new Map();for(const [y,a,b] of rows){const k=a+':'+b;m.set(k,m.has(k)?null:y);}return m;}
export function findViewportOverlap(a,b){
 if(!a||!b||a.w!==b.w)return null;
 const votes=new Map(),A=a.strips??[a],B=b.strips??[b];
 for(let k=0;k<Math.min(A.length,B.length);k++){const x=uniqueRows(A[k].bottom),y=uniqueRows(B[k].top);
  for(const [key,i] of x){const j=y.get(key);if(i==null||j==null)continue;const shift=i-j;if(shift<=0||shift>=a.h-15)continue;
   if(!votes.has(shift))votes.set(shift,{rows:new Set(),windows:new Map()});const v=votes.get(shift);v.rows.add(i);v.windows.set(k,(v.windows.get(k)||0)+1);
  }
 }
 const ranked=[...votes].map(([shift,v])=>{const rows=[...v.rows].sort((a,b)=>a-b),span=rows.at(-1)-rows[0]+1,windows=[...v.windows.values()].filter(n=>n>=16).length;const end=Math.min(a.h,shift+b.h),eligible=Math.max(1,...A.map((r,k)=>Math.max(r.bottom.filter(q=>q[0]>=shift&&q[0]<end).length,B[k].top.filter(q=>q[0]+shift>=shift&&q[0]+shift<end).length)));const quality=rows.length/eligible;return {shift,rows,span,windows,support:rows.length,quality,score:(rows.length+windows*20)*Math.min(1,quality/.35)};}).filter(v=>v.support>=24&&v.span>=20&&v.support/v.span>=.10).sort((x,y)=>y.score-x.score);
 const best=ranked[0];if(!best||best.quality<.18)return null;
 // An isolated narrow-window hit cannot beat a competing shift. Require
 // multiple independent x windows or a decisive legacy/full-window match.
 if(best.score<(ranked[1]?.score??0)*1.35||best.windows<2&&best.support<(ranked[1]?.support??0)*1.65)return null;
 const end=Math.min(a.h,best.shift+b.h),extra=new Map();
 for(let k=0;k<Math.min(a.relative?.length??0,b.relative?.length??0);k++){
  const right=new Map(b.relative[k].top.map(([y,x,z])=>[y,x+':'+z]));
  for(const [y,x,z] of a.relative[k].bottom)if(y>=best.shift&&y<end&&right.get(y-best.shift)===x+':'+z)extra.set(y,(extra.get(y)??0)+1);
 }
 const rows=[...new Set([...best.rows,...[...extra].filter(([,n])=>n>=2).map(([y])=>y)])].sort((a,b)=>a-b);
 return {...best,rows,relativeSupport:rows.length-best.rows.length,from:rows[0],to:rows.at(-1),end};
}
// Exact same-size name glyph evidence, never fuzzy-match two similar names.
export function nameKey(p,w,h,b){
 if(!p||!valid(b)||b.x0<0||b.y0<=2||b.x1>w||b.y1>=h-2||b.y1-b.y0>100)return null;
 let l=w,r=0,t=h,d=0,n=0;
 const on=(x,y)=>{const i=(y*w+x)*4;return Math.max(p[i],p[i+1],p[i+2])>=105&&Math.max(p[i],p[i+1],p[i+2])-Math.min(p[i],p[i+1],p[i+2])>35;};
 for(let y=b.y0;y<b.y1;y++)for(let x=b.x0;x<b.x1;x++)if(on(x,y)){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);d=Math.max(d,y);n++;}
 if(n<40||r-l<12||d-t<8||r-l>w*.65)return null;
 // An oversized OCR ROI may include a neutral timestamp. Only the colored
 // glyph extent is fingerprinted; reject separated colored objects.
 let gap=0;for(let x=l;x<=r;x++){let hit=false;for(let y=t;y<=d&&!hit;y++)hit=on(x,y);gap=hit?0:gap+1;if(gap>Math.max(12,(d-t+1)*1.2))return null;}
 let a=2166136261,c=0x9e3779b9;for(let y=t;y<=d;y++)for(let x=l;x<=r;x++){const i=(y*w+x)*4,hi=Math.max(p[i],p[i+1],p[i+2]),lo=Math.min(p[i],p[i+1],p[i+2]),v=on(x,y)?(hi>=145&&hi-lo>=55?2:1):0;a=hash(a,v);c=(Math.imul(c,31)+v)>>>0;}
 return [r-l+1,d-t+1,n,a,c].join(':');
}
export function captureQueueEvidence(result,rows,p,w,h,column){
 const viewport=viewportEvidence(p,w,h);
 // Ignore avatar-side pixels in OCR boxes that span the text column.
 const textBox=b=>{const q=box(b);if(q&&Number.isFinite(column?.x)&&q.x0<column.x&&q.x1>column.x+4)q.x0=column.x;return q;};
 const entries=result.entries.map(e=>{
  if(e.dateMarker)return {dateMarker:e.dateMarker};
  const head=e.headerBox&&rows.find(r=>r.bbox?.y0===e.headerBox.y0&&r.bbox?.x0===e.headerBox.x0&&['header','mixed'].includes(r.kind));
  const lines=(e.sourceLines??[]).map(l=>({text:l.text,box:textBox(l.box),paragraph:!!l.paragraph,forwarded:!!l.forwarded,
   observations:l.observations??[],omitEdge:!!l.omitEdge,edge:!!l.edge||!!l.box&&(l.box.y0<=2||l.box.y1>=h-4),
   side:!!l.box&&l.box.x0>w*.82&&l.box.y0>h*.7&&l.box.x1-l.box.x0<w*.12}));
  return {speaker:e.speaker,time:e.time,date:e.date,reply:e.reply,body:e.body,uncertain:!!e.uncertain||!!head?.nameResolution?.uncertain||!!e.headerBox&&!head?.nameResolution,clockUncertain:!!head?.timestampResolution?.uncertain||!!e.headerBox&&!head?.timestampResolution,timestampObservations:head?.timestampObservations??[],
   headerBox:textBox(e.headerBox),clippedName:!!head?.clippedName,nameObservations:head&&!head.clippedName?(head.nameObservations??[]):[],nameKey:head&&!head.clippedName?nameKey(p,w,h,head.nameROI):null,lines,
   atTop:!!lines[0]?.box&&lines[0].box.y0<h*.22,atBottom:!!lines.at(-1)?.box&&lines.at(-1).box.y1>h*.82};
 });
 return {viewport,entries};
}
function similarity(a,b){const x=Array.from(plain(a)),y=Array.from(plain(b));if(!x.length||!y.length||x.length>1200||y.length>1200)return 0;if(x.join('')===y.join(''))return 1;
 if(Math.min(x.length,y.length)<8)return 0;
 const dp=Array.from({length:y.length+1},(_,i)=>i);for(let i=1;i<=x.length;i++){let prev=dp[0];dp[0]=i;for(let j=1;j<=y.length;j++){const old=dp[j];dp[j]=Math.min(dp[j]+1,dp[j-1]+1,prev+(x[i-1]!==y[j-1]));prev=old;}}
 return 1-dp[y.length]/Math.max(x.length,y.length);
}
function aligned(a,b,shift){if(!a||!b)return false;const h=Math.min(a.y1-a.y0,b.y1-b.y0),dy=Math.min(a.y1,b.y1+shift)-Math.max(a.y0,b.y0+shift);return dy>=h*.60&&Math.abs(a.y0-b.y0-shift)<=Math.max(8,h*.65);}
// A cropped ROI can include much less of the same row. Require substantial
// local overlap, not just equal text or a common minute.
const edgeAligned=(a,b,shift)=>{if(!a||!b)return false;const h=Math.min(a.y1-a.y0,b.y1-b.y0),dy=Math.min(a.y1,b.y1+shift)-Math.max(a.y0,b.y0+shift);return dy>=h*.55;};
const commonSupport=(a,b,o)=>a&&b?o.rows.filter(y=>y>=Math.max(a.y0,b.y0+o.shift)&&y<Math.min(a.y1,b.y1+o.shift)).length:0;
const xAligned=(a,b)=>a&&b&&Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>=.55*Math.min(a.x1-a.x0,b.x1-b.x0)&&Math.abs(a.x0-b.x0)<=Math.max(30,Math.min(a.y1-a.y0,b.y1-b.y0)*1.2);
const shifted=(b,dy)=>b?{...b,y0:b.y0+dy,y1:b.y1+dy}:null;
const orphan=e=>!e.headerBox&&!e.speaker&&!e.time&&!e.reply;
const bounds=e=>{const b=[e.headerBox,...(e.lines??[]).map(l=>l.box)].filter(Boolean);return b.length?{y0:Math.min(...b.map(q=>q.y0)),y1:Math.max(...b.map(q=>q.y1))}:null;};
function lineGeometry(x,y,o){return !x.side&&!y.side&&(aligned(x.box,y.box,o.shift)||((x.edge||x.omitEdge||y.edge||y.omitEdge)&&edgeAligned(x.box,y.box,o.shift)))&&xAligned(x.box,y.box);}
function observedSimilarity(x,y){return Math.max(0,...[x.text,...(x.observations??[])].filter(Boolean).flatMap(a=>[y.text,...(y.observations??[])].filter(Boolean).map(b=>similarity(a,b))));}
function lineAligned(x,y,o){return lineGeometry(x,y,o)&&commonSupport(x.box,y.box,o)>=4;}
function lineMatch(x,y,o,physicalHeader=false){
 if(!lineGeometry(x,y,o))return false;
 const n=commonSupport(x.box,y.box,o),h=Math.min(x.box.y1-x.box.y0,y.box.y1-y.box.y0);
 // A clipped line can have different characters; require stronger shared
 // scanline evidence and an unobscured counterpart, not spelling similarity.
 const clipped=Boolean(x.edge||x.omitEdge)!==Boolean(y.edge||y.omitEdge);
 return n>=4&&observedSimilarity(x,y)>=.76||physicalHeader&&(n>=8||clipped&&n>=4||n>=2&&observedSimilarity(x,y)===1)||clipped&&n>=Math.max(8,h*.30);
}
function nameConflict(a,b){return !!(a.speaker&&b.speaker&&a.speaker!==b.speaker&&!a.uncertain&&!b.uncertain&&!(a.nameKey&&a.nameKey===b.nameKey));}
function pairEvidence(a,b,o){
 const headerGeometry=(aligned(a.headerBox,b.headerBox,o.shift)||((a.atBottom||b.atTop)&&edgeAligned(a.headerBox,b.headerBox,o.shift)))&&xAligned(a.headerBox,b.headerBox);
 const headerSupport=headerGeometry?commonSupport(a.headerBox,b.headerBox,o):0;
 const header=headerSupport>=10;
 const exactName=!!a.nameKey&&a.nameKey===b.nameKey;
 if(nameConflict(a,b))return null;
 const pairs=a.lines.flatMap(x=>b.lines.filter(y=>lineMatch(x,y,o,header)).map(y=>[x,y]));
 // A physical header is the primary anchor. Conflicting OCR clocks can be
 // resolved only after this anchor; distinct headers never join by text alone.
 // The same physically supported header is itself useful even when the
 // body was not recognized in the faded view. Require corroborating identity
 // and clock for header-only matching; never join distinct confident names.
 const observedNames=e=>[e.speaker,...(e.nameObservations??[]).map(o=>o.name)].filter(Boolean);
 const sameObservedName=exactName||!!a.speaker&&a.speaker===b.speaker||((a.uncertain||b.uncertain)&&observedNames(a).some(n=>observedNames(b).includes(n)));
 const sameObservedClock=!!a.date&&a.date===b.date&&!!a.time&&a.time===b.time;
 if(header&&(pairs.length||sameObservedName&&sameObservedClock&&headerSupport>=18))return {strength:100+pairs.length,header:true};
 // A faded header can contribute no exact scanline matches while its body
 // still does. Require aligned header geometry plus independently observed
 // matching identity/clock and supported body pixels; no text-only bridge.
 const sameIdentity=sameObservedName;
 const sameClock=!!a.time&&a.time===b.time&&!!a.date&&a.date===b.date;
 const weakPairs=headerGeometry&&sameIdentity&&sameClock?a.lines.filter(x=>b.lines.some(y=>lineGeometry(x,y,o)&&commonSupport(x.box,y.box,o)>=2&&observedSimilarity(x,y)===1)):[];
 if(weakPairs.length)return {strength:80+weakPairs.length,header:true};
 if(a.headerBox&&b.headerBox)return null;
 if(a.time&&b.time&&a.time!==b.time||a.date&&b.date&&a.date!==b.date)return null;
 if(pairs.length)return {strength:20+pairs.length,header:false};
 return null;
}
function joinMessage(a,b,o,physicalHeader=false){
 const used=new Set(),out=[];let recovered=0;
 for(const x of a.lines){
  const candidates=b.lines.map((y,i)=>({y,i})).filter(({y,i})=>!used.has(i)&&lineMatch(x,y,o,physicalHeader));
  const i=candidates.length===1?candidates[0].i:-1;
  if(i>=0){used.add(i);const y=b.lines[i];
   // Prefer actual unobscured pixels; the next viewport usually exposes the
   // previous bottom. Never prefer a clipped top over a complete prior line.
   const preferB=!y.omitEdge&&!y.edge&&((x.omitEdge||x.edge)||(a.atBottom&&b.atTop));
   if(preferB&&x.text!==y.text)recovered++;
   out.push({... (preferB?y:x),box:preferB?shifted(y.box,o.shift):x.box,paragraph:x.paragraph||y.paragraph});
  }else if(!((x.side||x.omitEdge)&&a.atBottom&&b.atTop&&x.box&&x.box.y0>=o.shift&&x.box.y1<=o.end)){out.push(x);}
 }
 for(let i=0;i<b.lines.length;i++)if(!used.has(i)){const y=b.lines[i];if(y.omitEdge&&y.box&&y.box.y1+o.shift<=o.end)continue;out.push({...y,box:shifted(y.box,o.shift)});recovered++;}
 out.sort((x,y)=>(x.box?.y0??0)-(y.box?.y0??0));
 const body=out.map((l,i)=>(i&&l.paragraph?'\n':'')+l.text).join('\n');
 const author=(!a.speaker||a.clippedName)&&b.speaker||a.uncertain&&b.speaker&&!b.uncertain||a.atBottom&&b.atTop&&b.speaker&&!b.clippedName&&b.headerBox&&a.uncertain?b:a;
 const clock=mergeObservedTimestamp(a,b);
 return {entry:{...a,speaker:author.speaker,...clock,timestampObservations:[...(a.timestampObservations??[]),...(b.timestampObservations??[])],reply:a.reply??b.reply,body,sourceLines:out,uncertain:author.uncertain,nameKey:author.nameKey,nameObservations:author.nameObservations,clippedName:author.clippedName,headerBox:author===b&&b.headerBox?shifted(b.headerBox,o.shift):a.headerBox??shifted(b.headerBox,o.shift),lines:out},recovered};
}
// Match physical messages in order, independent of OCR entry counts. Only
// unique mutually compatible anchors are accepted; unmatched timed messages
// inside the seam are not silently deleted or relabelled.
function planSeam(old,next,o){
 const candidates=[];let headerAligned=0,conflictingNames=0,bodyAligned=0;
 for(let i=0;i<old.length;i++)for(let j=0;j<next.length;j++){
  const a=old[i],b=next[j],ab=bounds(a),bb=bounds(b);
  if(!ab||!bb||ab.y1<=o.shift||bb.y0+o.shift>=o.end)continue;
  const h=aligned(a.headerBox,b.headerBox,o.shift)&&xAligned(a.headerBox,b.headerBox)&&commonSupport(a.headerBox,b.headerBox,o)>=10;
  if(h){headerAligned++;if(nameConflict(a,b))conflictingNames++;}
  if(a.lines.some(x=>b.lines.some(y=>lineAligned(x,y,o))))bodyAligned++;
  const p=pairEvidence(a,b,o);if(p)candidates.push({i,j,...p});
 }
 const unique=(c,key)=>!candidates.some(q=>q!==c&&q[key]===c[key]&&q.strength>=c.strength);
 const anchors=candidates.filter(c=>unique(c,'i')&&unique(c,'j')).sort((a,b)=>a.i-b.i);
 const counts={headerAligned,conflictingNames,bodyAligned,candidates:candidates.length};
 if(!anchors.length)return {reason:candidates.length?'ambiguous-message-anchors':conflictingNames?'conflicting-observed-names':headerAligned||bodyAligned?'insufficient-local-message-evidence':'no-aligned-message-anchor',anchors:[],counts};
 if(anchors.some((a,i)=>i&&a.j<=anchors[i-1].j))return {reason:'crossed-message-anchors',anchors:[],counts};
 // Reconcile orphan lines against the whole proven overlap, not only the
 // anchor messages. A complete line in the previous message can precede
 // the shared timed anchor. A partial match must not veto good anchors.
 const first=anchors[0],last=anchors.at(-1),oldMatched=new Set(anchors.map(x=>x.i)),newMatched=new Set(anchors.map(x=>x.j));
 const dropOld=[],dropNew=[],trimOld=new Map(),trimNew=new Map();let unresolvedOld=0,unresolvedNew=0,matchedOrphanLines=0;
 function reconcile(e,targets,side){
  if(!orphan(e)||!e.lines.length)return null;
  const remaining=[];let matched=0;
  for(const l of e.lines){
   const inside=l.box&&(side==='old'?l.box.y0>=o.shift&&l.box.y1<=o.end:l.box.y0+o.shift>=o.shift&&l.box.y1+o.shift<=o.end);
   const hits=targets.filter(t=>!orphan(t)).flatMap(t=>t.lines).filter(q=>!q.omitEdge&&!q.edge&&(side==='old'?lineMatch(l,q,o):lineMatch(q,l,o)));
   if(hits.length===1){matched++;continue;}
   if(inside&&(l.omitEdge||l.side)){matched++;continue;}
   remaining.push(l);
  }
  return {remaining,matched};
 }
 for(let i=first.i;i<old.length;i++)if(!oldMatched.has(i)){
  const e=old[i],r=!e.output&&reconcile(e,next,'old');
  if(r?.matched){matchedOrphanLines+=r.matched;if(!r.remaining.length){dropOld.push(i);continue;}trimOld.set(i,r.remaining);}
  unresolvedOld++;
 }
 for(let j=0;j<=last.j;j++)if(!newMatched.has(j)){
  const r=reconcile(next[j],old,'new');
  if(r?.matched){matchedOrphanLines+=r.matched;if(!r.remaining.length){dropNew.push(j);continue;}trimNew.set(j,r.remaining);}
  unresolvedNew++;
 }
 const partial=unresolvedOld+unresolvedNew>0;
 return {reason:partial?(unresolvedOld?'unmatched-old-entry':'unmatched-new-entry'):'aligned-physical-messages',anchors,dropOld,dropNew,trimOld,trimNew,partial,unresolvedOld,unresolvedNew,matchedOrphanLines,counts};
}
function unifyNames(results){
 const groups=new Map();for(const r of results)if(r.state==='done'&&r.records)for(const e of r.records.entries){if(!e.nameKey||!e.speaker)continue;if(!groups.has(e.nameKey))groups.set(e.nameKey,[]);groups.get(e.nameKey).push(e);}
 let count=0;for(const g of groups.values()){
  const reliable=[...new Set(g.filter(e=>!e.uncertain).map(e=>e.speaker))];if(reliable.length>1)continue;
  const spellings=[...new Set(g.map(e=>e.speaker))];
  let chosen=reliable[0];
  // All-uncertain groups may improve marks only with an actual independent
  // name observation and compatible base glyphs. Conflicting marks stay put.
  if(!chosen){const obs=g.flatMap(e=>e.nameObservations??[]);const candidates=[...new Set(spellings.map(n=>corroboratedName(n,obs)).filter(Boolean))];
   if(candidates.length===1&&spellings.every(n=>n===candidates[0]||thaiMarkDominates(candidates[0],n)))chosen=candidates[0];}
  if(!chosen){
   const all=g.flatMap(e=>e.nameObservations??[]),options=[...new Set(all.map(o=>o.name))];
   const compatible=options.filter(n=>spellings.every(s=>s===n||thaiMarkDominates(n,s))&&g.filter(e=>(e.nameObservations??[]).some(o=>o.name===n&&['native','full','baseline','open-name','variant-name'].includes(o.source))).length>=2);
   // Exact visible glyphs and independent per-image evidence; conflicting marks veto.
   if(compatible.length===1&&!all.some(o=>spellings.some(s=>thaiMarkDominates(o.name,s))&&o.name!==compatible[0]&&!thaiMarkDominates(compatible[0],o.name)))chosen=compatible[0];
  }
  if(!chosen)continue;
  for(const e of g)if(e.uncertain&&e.speaker!==chosen){e.speaker=chosen;count++;}
 }return count;
}
function formatEntries(entries){const out=[];let date=null;for(const e of entries){if(e.seamNote){out.push(e);continue;}if(e.dateMarker){if(date!==e.dateMarker){out.push(e);date=e.dateMarker;}continue;}if(e.date&&e.date!==date){date=e.date;out.push({dateMarker:date});}out.push({...e,sourceLines:e.lines});}return formatTextTranscript({entries:out});}
/** Never bridge a failed/partial image. Unproven boundaries remain explicit. */
export function mergeQueueRecords(results){
 const local=results.map(r=>({...r,records:r.records?{...r.records,entries:r.records.entries.map(e=>({...e}))}:null}));
 const stats={overlaps:0,pixelOverlaps:0,partialSeams:0,clockCorrections:0,clockConflicts:0,mergedMessages:0,recoveredLines:0,nameLinks:unifyNames(local),unresolved:0,seams:[]};
 const sections=[];let active=[],previous=null;
 const flush=()=>{if(active.length){const resolved=resolveQueueClocks(active);stats.clockCorrections+=resolved.corrected;stats.clockConflicts+=resolved.conflicts;sections.push(formatEntries(resolved.entries));}active=[];previous=null;};
 for(let i=0;i<local.length;i++){
  const r=local[i],records=r.records;
  if(r.state!=='done'||!records){if(i)stats.seams.push({from:i,to:i+1,reason:'image-not-complete'});flush();const labels={partial:'[ผลบางส่วน โปรดตรวจภาพ]',failed:'[อ่านภาพไม่สำเร็จ]',cancelled:'[หยุดก่อนอ่านครบ]',pending:'[ยังไม่ได้อ่าน]',reading:'[กำลังอ่าน]'};sections.push(`--- ภาพ ${i+1} ---\n`+(labels[r.state]??'')+(['done','partial'].includes(r.state)?'\n'+r.text:''));continue;}
  const next=records.entries.filter(e=>!e.dateMarker);
  if(!previous){if(i&&local[i-1].state!=='done')stats.seams.push({from:i,to:i+1,reason:'previous-image-not-complete'});active.push(...records.entries);previous={viewport:records.viewport,entries:next};continue;}
  const o=findViewportOverlap(previous.viewport,records.viewport);
  const plan=o?planSeam(previous.entries,next,o):{reason:!previous.viewport||!records.viewport?'missing-viewport-evidence':previous.viewport.w!==records.viewport.w?'viewport-width-mismatch':'no-decisive-pixel-offset',anchors:[]};
  const k=plan.anchors.length;if(o)stats.pixelOverlaps++;
  stats.seams.push({from:i,to:i+1,reason:plan.reason,pixelOffset:o?.shift??null,pixelSupport:o?.support??0,relativeSupport:o?.relativeSupport??0,anchors:k,...plan.counts,matchedOrphanLines:plan.matchedOrphanLines??0,unresolvedOld:plan.unresolvedOld??0,unresolvedNew:plan.unresolvedNew??0,omittedFragments:(plan.dropOld?.length??0)+(plan.dropNew?.length??0)});
  if(!k){stats.unresolved++;flush();sections.push(`[รอยต่อภาพ ${i} → ${i+1}: ยังยืนยันข้อความซ้อนไม่ได้]`);active.push(...records.entries);previous={viewport:records.viewport,entries:next};continue;}
  if(plan.partial){stats.partialSeams++;stats.unresolved++;}else stats.overlaps++;stats.mergedMessages+=k;
  const linked=new Map();
  for(const {i:ai,j:bi,header} of plan.anchors){
   const a=previous.entries[ai],b=next[bi],idx=active.lastIndexOf(a.output??a),m=joinMessage(a.output??a,b,o,header);stats.recoveredLines+=m.recovered;
   m.entry.lines=m.entry.lines.map(l=>({...l,box:shifted(l.box,-o.shift)}));
   m.entry.sourceLines=m.entry.lines;
   m.entry.headerBox=shifted(m.entry.headerBox,-o.shift);
   m.entry.atTop=b.atTop;m.entry.atBottom=b.atBottom;
   if(idx>=0)active[idx]=m.entry;
   linked.set(bi,{...b,output:m.entry});
  }
  for(const ai of plan.dropOld){const a=previous.entries[ai],idx=active.lastIndexOf(a.output??a);if(idx>=0)active.splice(idx,1);}
  const withLines=(e,lines)=>({...e,lines,sourceLines:lines,body:lines.map(l=>l.text).join('\n')});
  for(const [ai,lines] of plan.trimOld){const a=previous.entries[ai],idx=active.lastIndexOf(a.output??a);if(idx>=0)active[idx]=withLines(a,lines);}
  const mapped=next.map((b,j)=>linked.get(j)??(plan.trimNew.has(j)?withLines(b,plan.trimNew.get(j)):b));
  const kept=mapped.filter((b,j)=>!plan.dropNew.includes(j));
  // Insert residual new entries in order before the next matched anchor.
  // Never silently discard a timed or unsupported row; mark partial seams.
  for(let j=0;j<next.length;j++)if(!linked.has(j)&&!plan.dropNew.includes(j)){
   const e=mapped[j];
   const after=plan.anchors.find(a=>a.j>j),idx=after?active.lastIndexOf(linked.get(after.j)?.output):-1;
   if(idx>=0)active.splice(idx,0,e);else active.push(e);
  }
  if(plan.partial){const first=linked.get(plan.anchors[0].j)?.output,idx=active.lastIndexOf(first);active.splice(Math.max(0,idx),0,{seamNote:`[รอยต่อภาพ ${i} → ${i+1}: รวมเฉพาะส่วนที่ยืนยันได้ — โปรดตรวจข้อความที่เหลือ]`});}
  previous={viewport:records.viewport,entries:kept};
 }
 flush();return {text:sections.join('\n\n').trim(),...stats};
}
