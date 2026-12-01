import {conversationCrop} from './d4-layout.mjs?v=e31';
import {viewportEvidence} from './queue-merge.mjs?v=e43';
import {stitchPlan} from './stitch-plan.mjs?v=f1';
const $=id=>document.getElementById(id);
let running=false;
const stripEvidence=new WeakMap();
// Estimate the text edge from repeated bright avatar bands and aligned text ink.
function layoutGeometry(ctx,w,h){
 const limit=Math.round(w*.24),d=ctx.getImageData(0,0,limit,h).data;
 const ink=(x,y)=>Math.max(d[(y*limit+x)*4],d[(y*limit+x)*4+1],d[(y*limit+x)*4+2])>105;
 const starts=new Uint32Array(limit),occupancy=new Uint32Array(limit);
 for(let y=0;y<h;y++){
  let run=0;
  for(let x=0;x<limit;x++){
   if(ink(x,y)){occupancy[x]++;if(run>=Math.max(4,w*.004))starts[x]++;run=0;}else run++;
  }
 }
 // Locate the gutter between the avatar column and the repeated text edge.
 let best=null;
 for(let x=Math.round(w*.065);x<Math.round(w*.20);x++){
  let score=0;for(let k=0;k<5;k++)score+=starts[x+k];
  let gutter=0;const g=Math.max(5,Math.round(w*.009));
  for(let k=1;k<=g;k++)gutter+=occupancy[x-k];
  if(gutter/g>h*.035||score<Math.max(8,h*.012))continue;
  if(!best||score>best.score)best={x,score};
 }
 const textX=best?Math.max(1,best.x-Math.max(5,Math.round(w*.006))):0;
 if(!textX)return {textX:0,avatarSize:0,unit:0,score:0,fallback:true};
 const bands=[];let start=-1,last=-1;
 for(let y=0;y<h;y++){
  let n=0;for(let x=0;x<textX;x++)if(ink(x,y))n++;
  if(n>=textX*.12){if(start<0)start=y;last=y;}
  if(start>=0&&(y-last>5||y===h-1)){const z=last-start+1;if(z>=textX*.30&&z<=textX*.95)bands.push(z);start=-1;}
 }
 bands.sort((a,b)=>a-b);const avatarSize=bands.length?bands[Math.floor(bands.length/2)]:Math.round(textX*.65);
 return {textX,avatarSize,unit:Math.max(1,Math.round(avatarSize/.94)),score:best.score,fallback:false};
}
function miniAvatarBoxes(ctx,x,h,replies){
 const w=Math.round(x*.55),out=[];
 for(const a of replies){
  const top=Math.max(0,Math.round(a.y-x*.23)),bottom=Math.min(h,Math.round(a.y+x*.23));
  const d=ctx.getImageData(x,top,w,bottom-top).data,cols=[];
  for(let j=0;j<w;j++){let n=0;for(let y=0;y<bottom-top;y++){const k=(y*w+j)*4;if(Math.max(d[k],d[k+1],d[k+2])>90)n++;}cols.push(n);}
  let first=cols.findIndex(n=>n>=3);if(first<0||first>x*.09)continue;
  let end=first;while(end<w&&cols[end]>=2)end++;
  if(end-first<x*.18||end-first>x*.40||end+3>=w||cols.slice(end,end+3).some(n=>n>=2))continue;
  out.push({x:0,y:top,end:bottom,width:end});
 }return out;
}

// Avatar evidence is session-local. Similarity clusters are session-local; conflicting repeated names never override.
function avatarRows(ctx,w,h,x,u=x){
 const d=ctx.getImageData(0,0,x,h).data, rows=[];
 let start=-1,last=-1;
 const bg=[0,1,2].map(c=>{const hist=new Uint32Array(256);for(let y=0;y<h;y+=3)for(let j=0;j<x;j+=3)hist[d[(y*x+j)*4+c]]++;return hist.indexOf(Math.max(...hist));});
 for(let y=0;y<h;y++){
  let n=0;for(let j=0;j<Math.floor(x*.82);j++){const k=(y*x+j)*4;const delta=Math.max(...bg.map((v,c)=>Math.abs(d[k+c]-v)));const connector=Math.abs(d[k]-71)<=5&&Math.abs(d[k+1]-72)<=5&&Math.abs(d[k+2]-81)<=5;if(delta>18&&!connector)n++;}
  if(n>=x*.12){if(start<0)start=y;last=y;}
  if(start>=0&&(y-last>5||y===h-1)){
   const height=last-start+1;
   if(height>=u*.55&&height<=u*1.35&&(last<h-4||height>=u*.85)){
    let key=[];for(let a=0;a<12;a++)for(let b=0;b<12;b++){
     const yy=Math.min(last,Math.round(start+(a+.5)*height/12)),xx=Math.floor((b+.5)*x*.82/12);let rgb=[0,0,0],n=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const k=(Math.max(start,Math.min(last,yy+dy))*x+Math.max(0,Math.min(x-1,xx+dx)))*4;for(let c=0;c<3;c++)rgb[c]+=d[k+c];n++;}key.push(...rgb.map(v=>v/(255*n)));
    }rows.push({y:start,end:last,key,clippedTop:start<=3&&height<u*.88,clipFraction:Math.min(1,height/u)});
   }start=-1;
  }
 }return rows;
}
// Detect the horizontal arm and vertical stem of a Discord dark-mode reply connector.
function replyAnchors(ctx,x,h,u=x){
 const d=ctx.getImageData(0,0,x,h).data,out=[];
 const match=(j,y)=>{if(j<0||j>=x||y<0||y>=h)return false;const k=(y*x+j)*4;return Math.abs(d[k]-71)<=5&&Math.abs(d[k+1]-72)<=5&&Math.abs(d[k+2]-81)<=5;};
 for(let y=0;y<h;y++){
  let start=-1;
  for(let j=Math.floor(x*.25);j<=x;j++){
   if(match(j,y)){if(start<0)start=j;continue;}
   if(start>=0&&j-start>=u*.32&&j-start<=u*.85){
    let best=0;
    for(let k=Math.max(0,start-Math.round(u*.18));k<=start+2;k++){
     let n=0;for(let yy=y+Math.round(u*.12);yy<Math.min(h,y+Math.round(u*1.1));yy++){if(match(k,yy))n++;else if(n>0)break;}
     best=Math.max(best,n);
    }
    if(best>=u*.08&&(!out.length||y-out.at(-1).y>u*.18))out.push({y,end:y+Math.round(u*.12)+best});
   }start=-1;
  }
 }return out;
}
function distance(a,b){
 return a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
}
function nearName(a,b){
 const norm=s=>s.normalize('NFC').toLowerCase().replace(/\s+/g,'');
 a=norm(a);b=norm(b);
 if(a===b)return a.length>=5;
 if(Math.min(a.length,b.length)<8)return false;
 const aa=a.split('|'),bb=b.split('|');
 if(aa.length>1&&bb.length>1&&aa.at(-1)!==bb.at(-1))return false;
 let prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const cur=[i];for(let j=1;j<=b.length;j++)cur[j]=Math.min(cur[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=cur;}
 return prev[b.length]<=2&&prev[b.length]/Math.max(a.length,b.length)<=.18;
}

// Find paired reaction pills using their dark fill and adjacent add-reaction button.
// Require two wide filled horizontal runs across several rows; never mask isolated digits.
function reactionBoxes(ctx,x,h,w,u=x){
 const width=Math.min(w-x,Math.round(x*4)),d=ctx.getImageData(x,0,width,h).data,out=[];
 const neutral=i=>d[i*4]===41&&d[i*4+1]===41&&d[i*4+2]===46;
 const selected=i=>d[i*4]===41&&d[i*4+1]===44&&d[i*4+2]===80;
 const seen=new Uint8Array(width*h);
 for(let i=0;i<seen.length;i++){
  if(seen[i]||!neutral(i))continue;
  const stack=[i];seen[i]=1;let l=width,r=0,t=h,b=0,n=0;
  while(stack.length){const p=stack.pop(),j=p%width,y=Math.floor(p/width);l=Math.min(l,j);r=Math.max(r,j);t=Math.min(t,y);b=Math.max(b,y);n++;
   for(const q of [j?p-1:-1,j+1<width?p+1:-1,p-width,p+width])if(q>=0&&q<seen.length&&!seen[q]&&neutral(q)){seen[q]=1;stack.push(q);}
  }
  const W=r-l+1,H=b-t+1;
  if(W<u*.55||W>u*1.05||H<u*.48||H>u*.95||l<u*.55||n<W*H*.55)continue;
  let ink=0;for(let y=t+Math.round(x*.06);y<Math.min(h,t+Math.round(x*.14));y++)for(let j=0;j<l-5;j++){const p=y*width+j;if(neutral(p)||selected(p))ink++;}
  if(ink<u*u*.045)continue;
  out.push({x:0,y:Math.max(0,t-3),end:Math.min(h,b+4),width:Math.min(width,r+4)});
 }
 return out;
}
function mergeFinal(registry,batches){
 const audit=[];
 for(const g of registry){
  if(g.merged||g.partial||!g.votes.size)continue;
  const name=[...g.votes.keys()][0];if(!name)continue;
  const ranked=registry.filter(q=>q!==g&&!q.merged&&!q.partial&&q.id<g.id&&q.votes.size>0).map(q=>({q,d:Math.min(...q.samples.flatMap(k=>g.samples.map(j=>distance(k,j))))})).sort((a,b)=>a.d-b.d);
  const best=ranked[0],second=ranked[1];if(!best||best.d>.09)continue;
  const votes=[...best.q.votes].sort((a,b)=>b[1].count-a[1].count||b[1].sum-a[1].sum);
  const same=votes[0]&&[...g.votes.keys()].every(n=>nearName(votes[0][0],n));
  const margin=!second||second.d-best.d>=.035;
  audit.push({from:g.id,to:best.q.id,d:best.d,margin:second?second.d-best.d:null,nameMatch:!!same,accepted:!!(same&&margin)});
  if(!same||!margin)continue;
  for(const b of batches)for(const r of b.rows)if(r.group===g)r.group=best.q;
  for(const [n,v] of g.votes){const old=best.q.votes.get(n)||{count:0,sum:0};best.q.votes.set(n,{count:old.count+v.count,sum:old.sum+v.sum});}best.q.samples.push(...g.samples);if(g.retryCrops?.length){keepNameCrops(best.q,[...(best.q.retryCrops||[]),...g.retryCrops]);delete g.retryCrops;}g.merged=true;
 }
 return audit;
}
function registerVisual(avatars,registry){
 for(const a of avatars){
  const ranked=a.clippedTop?[]:registry.filter(g=>!g.partial).map(g=>({g,d:Math.max(...g.samples.map(k=>distance(k,a.key)))})).sort((a,b)=>a.d-b.d);
  const best=ranked[0],second=ranked[1];
  const group=best&&best.d<=.025&&(!second||second.d-best.d>=.015)?best.g:{samples:[],votes:new Map(),id:registry.length+1,partial:!!a.clippedTop};
  if(!registry.includes(group))registry.push(group);
  group.samples.push(a.key);a.group=group;a.distance=best?.d??null;
 }
}
// F3.4: header components use only pixels inside the existing visual header band.
function headerComponents(ctx,x,w,u,band){
 const [top,bottom]=band,H=bottom-top,W=w-x;
 if(H<4||H>u*.8||W<1)return null;
 const d=ctx.getImageData(x,top,W,H).data;
 const hist=new Map(),pix=i=>[d[i*4],d[i*4+1],d[i*4+2]];
 const code=(r,g,b)=>(r>>3)*1024+(g>>3)*32+(b>>3);
 for(let i=0;i<W*H;i++){const k=code(d[i*4],d[i*4+1],d[i*4+2]);hist.set(k,(hist.get(k)||0)+1);}
 const colors=[...hist].sort((a,b)=>b[1]-a[1]),bg=colors[0]?.[0];
 const rgb=k=>[(k>>10)*8+4,((k>>5)&31)*8+4,(k&31)*8+4];
 const base=rgb(bg??0),delta=(p,q)=>Math.max(...p.map((v,i)=>Math.abs(v-q[i])));
 const ink=new Uint32Array(W),muted=new Uint32Array(W);
 for(let j=0;j<W;j++)for(let y=0;y<H;y++){
  const p=pix(y*W+j);if(delta(p,base)<24)continue;
  if(Math.max(...p)<75)continue;
  ink[j]++;if(Math.max(...p)<=205&&Math.min(...p)>=65&&Math.max(...p)-Math.min(...p)<=36)muted[j]++;
 }
 const runs=(cols,min,gap)=>{const out=[];let a=-1,b=-1;for(let j=0;j<=cols.length;j++){
  if(j<cols.length&&cols[j]>=min){if(a<0)a=j;b=j;}
  if(a>=0&&(j-b>gap||j===cols.length)){out.push([a,b+1]);a=-1;}
 }return out;};
 const spans=runs(ink,1,Math.max(2,Math.round(u*.055)));
 if(!spans.length)return null;
 const left=spans[0][0],right=spans.at(-1)[1],badges=[];
 for(const [k,count] of colors.slice(1,13)){
  const target=rgb(k);
  if(count<H*u*.10||delta(target,base)<12||Math.min(...target)>175)continue;
  const cols=new Uint32Array(W);
  for(let j=left;j<right;j++)for(let y=0;y<H;y++)if(delta(pix(y*W+j),target)<=9)cols[j]++;
  for(const [a,b] of runs(cols,Math.max(2,Math.round(H*.25)),Math.max(2,Math.round(u*.04)))){
   const width=b-a;if(width<u*.34||width>u*1.85||a-left<u*.35||right-b<u*.45)continue;
   let n=0;for(let j=a;j<b;j++)n+=cols[j];
   if(n/(width*H)<.46)continue;
   badges.push({left:a,right:b,score:n/(width*H)});
  }
 }
 badges.sort((a,b)=>b.score-a.score);
 const badge=badges[0]||null;
 let time=null;
 if(badge){
  const next=spans.find(r=>r[0]>=badge.right-Math.round(u*.025));
  if(next&&right-next[0]>=u*.60)time={left:next[0],right,source:'after-badge'};
 }else{
  let first=spans.length;
  for(let i=spans.length-1;i>=0;i--){
   const [a,b]=spans[i];let n=0,m=0;for(let j=a;j<b;j++){n+=ink[j];m+=muted[j];}
   if(!n||m/n<.72||(i+1<spans.length&&spans[i+1][0]-b>u*.24))break;
   first=i;
  }
  if(first>0&&first<spans.length&&right-spans[first][0]>=u*.65&&spans[first][0]-spans[first-1][1]>=u*.065)
   time={left:spans[first][0],right,source:'muted-tail'};
 }
 const nameRight=badge?.left??time?.left??right;
 return {top,bottom,username:{left,right:nameRight},badge,timestamp:time};
}
// F3.5: preserve original OCR spacing when its prefix agrees with visual components.
function joinComponentWords(words,height){
 const sorted=[...words].sort((a,b)=>a.bbox.x0-b.bbox.x0);
 let out='',prev=null;
 for(const w of sorted){
  const t=String(w.text||'').trim();if(!t)continue;
  const gap=prev?w.bbox.x0-prev.bbox.x1:0;
  const thaiJoin=prev&&/[\u0E00-\u0E7F]$/u.test(out)&&/^[\u0E00-\u0E7F]/u.test(t)&&gap<=Math.max(2,height*.14);
  out+=(out&&!thaiJoin?' ':'')+t;prev=w;
 }return out;
}
function prefixSpacing(original,component){
 const target=component.replace(/\s/g,'');
 if(!target||!String(original||'').replace(/\s/g,'').startsWith(target))return component;
 let n=0,out='';
 for(const c of String(original)){out+=c;if(!/\s/u.test(c))n+=c.length;if(n>=target.length)return out.trim();}
 return component;
}
function componentText(line,box){
 if(!box)return {text:'',crossing:false};
 const words=(line.words||[]).filter(w=>w.bbox&&String(w.text||'').trim());
 const inside=words.filter(w=>w.bbox.x0>=box.left-2&&w.bbox.x1<=box.right+2);
 const crossing=words.some(w=>w.bbox.x1>box.left+2&&w.bbox.x0<box.right-2&&!inside.includes(w));
 return {text:joinComponentWords(inside,Math.max(1,line.bbox.y1-line.bbox.y0)),crossing};
}
function castVote(row){
 if(!row.group||!row.name||row.nameUncertain||row.group.partial)return;
 const v=row.group.votes.get(row.name)||{count:0,sum:0};v.count++;v.sum+=row.confidence;row.group.votes.set(row.name,v);
}
// F3.8: preserve relative dates without inventing a capture date.
function relativeTimestamp(s){
 const m=String(s||'').trim().match(/^(Today|Yesterday)(?:\s+at)?\s+(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
 if(!m)return null;
 let h=+m[2],n=+m[3];if(n>59||h>23)return null;
 if(m[4]){if(h<1||h>12)return null;h=h%12+(m[4].toUpperCase()==='PM'?12:0);}
 return {day:m[1].toLowerCase()==='today'?'Today':'Yesterday',time:String(h).padStart(2,'0')+':'+String(n).padStart(2,'0')};
}
function validTimestamp(s){return !!s&&(!!relativeTimestamp(s)||normalizeTimestamp(s)!==s);}
function partialDistance(part,full,fraction){
 let sum=0,n=0;
 for(let y=1;y<11;y++){
  const yy=(1-fraction+(y+.5)*fraction/12)*12-.5;
  const lo=Math.max(0,Math.min(11,Math.floor(yy))),hi=Math.min(11,lo+1),t=Math.max(0,Math.min(1,yy-lo));
  for(let x=0;x<36;x++){sum+=Math.abs(part[y*36+x]-(full[lo*36+x]*(1-t)+full[hi*36+x]*t));n++;}
 }return sum/n;
}
function recoverClipped(registry,batches){
 const audit=[];
 for(const b of batches)for(const r of b.rows){
  if(!r.group?.partial||!r.clipFraction||r.clipFraction<.55||!r.key)continue;
  const ranked=registry.filter(g=>!g.partial&&!g.merged&&g.votes.size).map(g=>({g,d:Math.min(...g.samples.map(k=>partialDistance(r.key,k,r.clipFraction)))})).sort((a,b)=>a.d-b.d);
  const best=ranked[0],next=ranked[1],margin=next&&best?next.d-best.d:null;
  // Borderline partial matches need layout evidence from the next message.
  const index=b.rows.indexOf(r),adjacent=b.rows.slice(index+1).find(q=>q.kind==='header');
  const a=r.components,c=adjacent?.components;
  const width=p=>p?p.right-p.left:0;
  const similar=(p,q)=>width(p)>0&&width(q)>0&&Math.abs(width(p)-width(q))/Math.max(width(p),width(q))<=.12;
  const layoutSupport=!!(best&&adjacent?.group===best.g&&a?.badge&&c?.badge&&similar(a.badge,c.badge)&&similar(a.username,c.username));
  const strict=!!(best&&best.d<=.045&&(!next||margin>=.025));
  const corroborated=!!(best&&best.d<=.060&&margin!==null&&margin>=.070&&layoutSupport);
  const ok=strict||corroborated;
  audit.push({from:r.group.id,to:best?.g.id??null,d:best?.d??null,margin:next&&best?next.d-best.d:null,accepted:ok,fraction:r.clipFraction,layoutSupport,rule:strict?'strict':corroborated?'corroborated':'reject'});
  if(ok){r.group=best.g;r.recoveredIdentity=true;r.nameUncertain=true;}
 }return audit;
}
function structuredLines(data,avatars,registry,x,replies=[],visualBlocks=[],u=x){
 const lines=(data.blocks||[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>p.lines||[])).sort((a,b)=>a.bbox.y0-b.bbox.y0);
 const rows=[];let headers=0;const used=new Set();
 if(!lines.length)return {rows:[{text:String(data.text||'').trim()}],headers};
 for(const l of lines){
  const t=String(l.text||'').trim(),row={text:t,kind:'body',y:l.bbox.y0,x:l.bbox.x0,right:l.bbox.x1,end:l.bbox.y1,ocrConfidence:Number(l.confidence)||0};row.words=(l.words||[]).filter(w=>w.bbox&&String(w.text||'').trim()).map(w=>({text:String(w.text).trim(),x:w.bbox.x0,right:w.bbox.x1,y:w.bbox.y0,end:w.bbox.y1}));
  rows.push(row);
  const candidates=avatars.filter(a=>!used.has(a)&&Math.abs(a.y-row.y)<x*.30);
  const m=t.match(/^(.*?)\s+(\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s*BE)?[,]?\s*\d{1,2}:\d{2}.*)$/);
  const rough=t.match(/^(.*?)\s+(\d[\d/]{5,}.*?\d{1,2}:\d{2}.*)$/);
  if(candidates.length!==1){if(m)row.kind='header-candidate';continue;}
  const a=candidates[0],match=m||rough||t.match(/^(.*?)\s+((?:Today|Yesterday)(?:\s+at)?\s+\d{1,2}:\d{2}\s*(?:AM|PM)?)$/i);
  const block=visualBlocks.find(b=>b.kind==='message'&&Math.abs(b.avatarY-a.y)<u*.25);
  const band=block?.header;
  const overlap=band?Math.max(0,Math.min(row.end,band[1])-Math.max(row.y,band[0])):0;
  const visualMatch=!!(band&&overlap>=Math.max(2,(row.end-row.y)*.45)&&row.y<band[1]);
  const components=visualMatch?block.components:null;
  if(!match&&!(visualMatch&&(components?.timestamp||a.clippedTop)))continue;
  if(band&&!visualMatch&&!match)continue;
  used.add(a);headers++;
  const rawName=match?.[1]?.trim()||'',group=a.group,confidence=Number(l.confidence)||0;
  let name=rawName.replace(/\s+(?:APP|BOT|MEOW|DAV)$/i,'').trim(),badge=rawName===name?null:rawName.slice(name.length).trim();
  let timestamp=match?.[2]||'',nameUncertain=!name||!!a.clippedTop,nameNeedsRetry=false;
  if(components?.badge){
   const n=componentText(l,components.username),b=componentText(l,components.badge);
   badge=b.text||badge||'visual-badge';
   if(n.text&&!n.crossing){name=prefixSpacing(rawName||t,n.text);nameUncertain=!!a.clippedTop;}
   else {nameUncertain=true;nameNeedsRetry=!a.clippedTop;}
  }else if(!match&&components?.timestamp){
   const n=componentText(l,components.username);
   if(n.text&&!n.crossing){name=prefixSpacing(rawName||t,n.text);nameUncertain=!!a.clippedTop;}
  }
  if(components?.timestamp){
   const v=componentText(l,components.timestamp);
   if(validTimestamp(v.text)||(!timestamp&&v.text))timestamp=v.text;
  }
  Object.assign(row,{kind:'header',username:name,rawName,badge,timestamp,group,key:a.key,name,suffix:timestamp,distance:a.distance,confidence,components,nameUncertain,nameNeedsRetry,clipFraction:a.clippedTop?a.clipFraction:null,anchor:{avatarY:a.y,headerY:row.y,avatarEnd:a.end}});
 }
 // Visual reply evidence takes precedence over text heuristics.
 for(const a of replies){const head=rows.find(r=>r.kind==='header'&&r.y>=a.end-x*.15&&r.y<=a.end+x*.65);if(!head)continue;for(const r of rows){if(r.kind==='body'&&r.y>=a.y-x*.22&&r.y<head.y)r.kind='reply-visual';}}
 // Conservative structural candidates: keep all original text.
 for(let i=0;i<rows.length;i++){
  const r=rows[i];if(r.kind!=='body')continue;
  const next=rows[i+1];
  if(next?.kind==='header'&&next.y-r.end>=0&&next.y-r.end<x*.65&&r.x>x*.18&&/^(?:[^\p{L}\p{N}]{0,4})@/u.test(r.text))r.kind='reply-candidate';
  else if(r.x>x*.12&&/^[\s\d@๑๐=+\-]{1,8}$/.test(r.text))r.kind='reaction-candidate';
 }
 return {rows,headers};
}
// F3.1: partition recognized rows by visual/header boundaries without dropping text.
function messageBlocks(rows,avatars){
 const blocks=[];let block={speaker:null,header:null,rows:[]};let pending=[];
 const flush=()=>{if(block.rows.length)blocks.push(block);};
 for(const row of rows){
  if(row.kind==='reply-visual'){pending.push(row);continue;}
  if(row.kind==='header'||row.kind==='header-candidate'){
   flush();block={speaker:row.group?.id??null,header:row.y,rows:[...pending,row]};pending=[];
  }else{block.rows.push(...pending,row);pending=[];}
 }
 block.rows.push(...pending);flush();
 return {blocks:blocks.map(b=>({speaker:b.speaker,header:b.header,start:b.rows[0]?.y??null,end:b.rows.at(-1)?.end??null,lines:b.rows.length,replyLines:b.rows.filter(r=>r.kind==='reply-visual').length})),unmatchedAvatars:avatars.filter(a=>!rows.some(r=>r.anchor?.avatarY===a.y)).map(a=>({id:a.group.id,y:a.y,end:a.end}))};
}
// Retry only a visually anchored, already recognized header with malformed time.
// A retry never replaces body text or changes identity.
function dominantDate(rows){
 const dates=rows.filter(r=>r.kind==='header'&&validTimestamp(r.suffix)&&!relativeTimestamp(r.suffix)).map(r=>normalizeTimestamp(r.suffix).slice(0,10));
 const counts=new Map();for(const d of dates)counts.set(d,(counts.get(d)||0)+1);
 const top=[...counts].sort((a,b)=>b[1]-a[1])[0];
 return top&&top[1]>=4&&top[1]/dates.length>=.8?top[0]:null;
}
function dateOutlier(s,expected){
 if(!expected||!validTimestamp(s)||relativeTimestamp(s))return false;
 return Math.abs(Date.parse(normalizeTimestamp(s).slice(0,10))-Date.parse(expected))>86400000;
}
// F3.11: date and clock are independent evidence; never invent missing AM/PM.
function clockEvidence(s){
 const t=String(s||'').trim(),rel=relativeTimestamp(t);
 if(rel)return rel.time;
 const m=t.match(/(?:^|[\s,])(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
 if(!m)return null;
 let h=+m[1],n=+m[2];if(n>59||h>23)return null;
 if(m[3]){if(h<1||h>12)return null;h=h%12+(m[3].toUpperCase()==='PM'?12:0);}
 else if(!/\bBE\b/i.test(t))return null;
 return String(h).padStart(2,'0')+':'+String(n).padStart(2,'0');
}
function timestampEvidence(r){
 const raw=r.suffix||'',rel=relativeTimestamp(raw);
 // Date-only parsing is independent of the clock, but a dominant-date
 // disagreement remains uncertain even if the date itself is syntactically valid.
 const m=String(raw).trim().match(/^(\d{1,2}\/\d{1,2}\/\d{2,4})(\s*BE)?(?=\s|,|$)/i);
 const probe=m?m[1]+(m[2]||'')+', 12:00 PM':'',date=probe&&validTimestamp(probe)?normalizeTimestamp(probe).slice(0,10):null;
 return {date:!r.dateUncertain?(rel?rel.day:date):null,clock:r.clockUncertain?null:clockEvidence(raw),relative:!!rel};
}
function markClockOutliers(batches){
 const audit=[];
 for(const batch of batches){
  const h=batch.rows.filter(r=>r.kind==='header'&&r.group);
  for(let i=1;i<h.length-1;i++){
   const a=timestampEvidence(h[i-1]),b=timestampEvidence(h[i]),c=timestampEvidence(h[i+1]);
   if(!a.date||a.date!==b.date||b.date!==c.date||!a.clock||!b.clock||!c.clock)continue;
   const minute=t=>+t.slice(0,2)*60+ +t.slice(3),x=minute(a.clock),y=minute(b.clock),z=minute(c.clock);
   if(z>=x&&z-x<=30&&(y<x-5||y>z+5)){
    h[i].clockUncertain=true;audit.push({y:h[i].y,original:h[i].suffix,previous:a.clock,next:c.clock,rule:'isolated-clock-outlier'});
   }
  }
 }return audit;
}
function cleanTimestamp(s){return String(s||'').trim().replace(/\s*([/:,])\s*/g,'$1').replace(/\s+/g,' ');}
function timestampCandidate(s,expected){
 const t=cleanTimestamp(s);
 return validTimestamp(t)&&!dateOutlier(t,expected)?t:null;
}
// Single-line retry: a padded, enlarged crop; restore default full-strip PSM.
async function retryLine(worker,canvas,box,contrast=false){
 const left=Math.max(0,Math.floor(box.left)),top=Math.max(0,Math.floor(box.top));
 const right=Math.min(canvas.width,Math.ceil(box.right)),bottom=Math.min(canvas.height,Math.ceil(box.bottom));
 if(right<=left||bottom<=top)return {text:'',confidence:0};
 const c=document.createElement('canvas'),pad=12;
 c.width=(right-left)*2+pad*2;c.height=(bottom-top)*2+pad*2;
 const ctx=c.getContext('2d');ctx.fillStyle='rgb(26,26,30)';ctx.fillRect(0,0,c.width,c.height);
 ctx.drawImage(canvas,left,top,right-left,bottom-top,pad,pad,(right-left)*2,(bottom-top)*2);
 if(contrast){const im=ctx.getImageData(0,0,c.width,c.height),d=im.data;for(let i=0;i<d.length;i+=4){const v=Math.max(d[i],d[i+1],d[i+2]);const q=Math.round(26+229*Math.max(0,Math.min(1,(v-52)/100)));d[i]=d[i+1]=d[i+2]=q;}ctx.putImageData(im,0,0);}
 try{
  await worker.setParameters({tessedit_pageseg_mode:'7'});
  const r=await worker.recognize(c,{}, {text:true});
  return {text:String(r.data.text||'').trim().replace(/\s+/g,' '),confidence:Number(r.data.confidence)||0};
 }finally{
  c.width=c.height=1;
  await worker.setParameters({tessedit_pageseg_mode:'6'});
 }
}
async function retryHeaders(worker,canvas,structured,x,u){
 const audit=[],expected=dominantDate(structured.rows);
 for(const row of structured.rows){
  if(row.kind!=='header')continue;
  const band=row.components,top=Math.max(0,Math.floor((band?.top??row.y)-u*.035)),bottom=Math.min(canvas.height,Math.ceil((band?.bottom??row.end)+u*.035));
  if(bottom<=top||bottom-top>u*.65)continue;
  const read=box=>retryLine(worker,canvas,{left:(box?.left??0)-u*.02,top,right:(box?.right??canvas.width)+u*.02,bottom});
  if(row.nameNeedsRetry&&band?.username){
   const v=await read(band.username),accepted=!!(v.text&&v.confidence>=55);
   audit.push({y:row.y,component:'username',accepted,retry:v.text,confidence:v.confidence});
   if(accepted){row.name=row.username=v.text;row.nameUncertain=false;row.confidence=v.confidence;}
  }
  const outlier=dateOutlier(row.suffix,expected);
  if(validTimestamp(row.suffix)&&!outlier)continue;
  const v=await read(band?.timestamp||null);
  const m=v.text.match(/^(.*?)\s+(\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{2,4}(?:\s*BE)?\s*[,]?\s*\d{1,2}\s*:\s*\d{2}\s*(?:AM|PM)?)$/i);
  const candidate=band?.timestamp?v.text:m?.[2]||'';
  const valid=timestampCandidate(candidate,expected);
  const accepted=!!(valid&&v.confidence>=55&&(band?.timestamp||(m&&row.name&&nearName(m[1],row.name))));
  audit.push({y:row.y,component:'timestamp',reason:outlier?'date-outlier':'invalid-format',expected,accepted,original:row.suffix,retry:candidate,confidence:v.confidence});
  if(accepted)row.suffix=row.timestamp=valid;
 }
 return audit;
}
// P1: use the muted visual tail even when OCR glued it to the preceding word.
function editedCandidate(row,canvas,u){
 if(row.kind!=='body'||!u||![row.x,row.right,row.y,row.end].every(Number.isFinite))return null;
 const m=String(row.text||'').match(/^(.*?)(\s*\([^()]{2,16}\))$/u);
 if(!m||!m[1].trim()||/\(edited\)$/i.test(row.text))return null;
 const left=Math.max(0,Math.floor(row.x)),right=Math.min(canvas.width,Math.ceil(row.right+u*.10));
 const top=Math.max(0,Math.floor(row.y-2)),bottom=Math.min(canvas.height,Math.ceil(row.end+2));
 if(right<=left||bottom<=top||bottom-top>u*.85)return null;
 const w=right-left,h=bottom-top,d=canvas.getContext('2d').getImageData(left,top,w,h).data;
 const bright=new Uint16Array(w),muted=new Uint16Array(w);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const k=(y*w+x)*4,hi=Math.max(d[k],d[k+1],d[k+2]),lo=Math.min(d[k],d[k+1],d[k+2]);
  if(hi-lo>35)continue;if(hi>=190)bright[x]++;else if(hi>=82)muted[x]++;
 }
 let last=-1;for(let x=0;x<w;x++)if(bright[x]>=2)last=x;
 if(last<0||last>w-8)return null;
 let a=last+1,b=w-1;while(a<w&&muted[a]<2)a++;while(b>a&&muted[b]<2)b--;
 if(a>=b||b-a+1<u*.12||b-a+1>u*1.8||a-last>u*.40)return null;
 let n=0,high=0,ymin=h,ymax=-1;
 for(let x=a;x<=b;x++){n+=muted[x];high+=bright[x];}
 for(let y=0;y<h;y++)for(let x=a;x<=b;x++){
  const k=(y*w+x)*4,hi=Math.max(d[k],d[k+1],d[k+2]),lo=Math.min(d[k],d[k+1],d[k+2]);
  if(hi>=82&&hi<190&&hi-lo<=35){ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);}
 }
 if(n<12||n<high*3||ymax<ymin||ymax-ymin+1>h*.87)return null;
 return {body:m[1].trim(),box:{left:Math.max(left,left+a-2),right:Math.min(right,left+b+3),top:Math.max(top,top+ymin-2),bottom:Math.min(bottom,top+ymax+3)},evidence:{muted:n,bright:high,height:ymax-ymin+1,rowHeight:h}};
}
async function retryEdited(worker,canvas,structured,u){
 const audit=[];
 for(const row of structured.rows){
  if(audit.length>=2)break;
  const candidate=editedCandidate(row,canvas,u);if(!candidate)continue;
  const v=await retryLine(worker,canvas,candidate.box,true);
  const accepted=/^\(?edited\)?$/i.test(v.text.trim())&&v.confidence>=65;
  if(accepted)row.resolvedText=candidate.body+' (edited)';
  else row.editedUncertain=true;
  audit.push({y:row.y,original:row.text,retry:v.text,confidence:v.confidence,accepted,evidence:candidate.evidence,box:candidate.box});
 }return audit;
}
function suspiciousBody(row,neighbors){
 if(row.kind!=='body'||!Number.isFinite(row.right)||row.end<=row.y)return false;
 return /^[A-Z]{2,5}\s+[A-Z]{3,12}$/.test(row.text.trim())&&row.ocrConfidence<90&&neighbors.some(r=>r?.kind==='body'&&/[\u0E01-\u0E5B]{2}/u.test(r.text));
}
function acceptBodyRetry(row,v){
 const thai=(v.text.match(/[\u0E01-\u0E5B]/gu)||[]).length,letters=(v.text.match(/\p{L}/gu)||[]).length;
 return thai>=4&&thai/Math.max(1,letters)>=.7&&v.confidence>=65&&v.confidence>=row.ocrConfidence+5;
}
async function retryBodies(worker,canvas,structured,u){
 const audit=[],rows=structured.rows;
 for(let i=0;i<rows.length&&audit.length<2;i++){
  const row=rows[i],neighbors=rows.slice(Math.max(0,i-4),i+5).filter(q=>q!==row);
  if(!suspiciousBody(row,neighbors))continue;
  const top=Math.max(0,row.y-u*.045,rows[i-1]?.end??0),bottom=Math.min(canvas.height,row.end+u*.045,rows[i+1]?.y??canvas.height);
  if(top>row.y||bottom<row.end||bottom-top>u*.8)continue;
  const v=await retryLine(worker,canvas,{left:row.x-u*.05,right:row.right+u*.12,top,bottom});
  const accepted=acceptBodyRetry(row,v);
  audit.push({y:row.y,original:row.text,originalConfidence:row.ocrConfidence,retry:v.text,confidence:v.confidence,accepted});
  if(accepted)row.resolvedText=v.text;
 }return audit;
}
function normalizeTimestamp(s){
 s=String(s||'');const rel=relativeTimestamp(s);if(rel)return rel.day+' '+rel.time;
 const m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(\s*BE)?[,]?\s*(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
 if(!m)return s;
 let a=+m[1],b=+m[2],year=+m[3],hour=+m[5],minute=+m[6];
 if(m[4])year-=543;else if(year<100)year+=2000;
 const month=m[4]?b:a,day=m[4]?a:b;
 if(month<1||month>12||day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate()||minute>59||hour>23)return s;
 if(m[7]){if(hour<1||hour>12)return s;hour=hour%12+(m[7].toUpperCase()==='PM'?12:0);}
 else if(!m[4])return s;
 const pad=n=>String(n).padStart(2,'0');
 return year+'-'+pad(month)+'-'+pad(day)+' '+pad(hour)+':'+pad(minute);
}
// F3.6: rendering is independent of OCR, visual segmentation and speaker matching.
// F3.8: retain independently corroborated fragments instead of guessing a decorative name.
function sharedName(votes){
 const names=votes.map(([n])=>n.trim());if(names.length<2)return null;
 const parts=names.map(n=>n.split('|').map(v=>v.trim()));
 if(parts.every(p=>p.length===parts[0].length&&p.length>=2)){
  const common=parts[0].map((p,i)=>parts.every(q=>q[i]===p)?p:'…');
  if(common.some(p=>p!=='…'&&/\p{L}/u.test(p)))return common.join(' | ');
 }
 const role=names.map(n=>n.match(/^(\[[^\]]+\]|\(\d+\))\s*(.*?)\s*\|\s*([^|]+)$/u));
 if(role.every(p=>p&&p[1]===role[0][1]&&p[3].trim()===role[0][3].trim()))return role[0][1]+' … | '+role[0][3].trim();
 return null;
}
function markEquivalent(a,b){
 const key=t=>t.normalize('NFC').replace(/[\u0E48-\u0E4C]/gu,'').replace(/\s+/gu,'');
 return a!==b&&key(a)===key(b)&&/[\u0E01-\u0E5B]/u.test(a);
}
// P3: retain at most two distinct message crops per identity.
function releaseNameCrop(c){if(c?.canvas)c.canvas.width=c.canvas.height=1;}
function keepNameCrops(g,crops){
 const ranked=crops.sort((a,b)=>b.confidence-a.confidence),best=ranked[0],second=ranked.find(c=>c!==best&&c.name!==best?.name)||ranked[1];
 const keep=[best,second].filter(Boolean);
 for(const c of ranked)if(!keep.includes(c))releaseNameCrop(c);
 g.retryCrops=keep;
}
// F3.11.2: exact OCR word prefix fallback, excluding timestamps and badges.
function nameCropBounds(r){
 const c=r.components,b=c?.username;
 if(b)return {left:b.left,right:b.right,top:c.top,bottom:c.bottom,source:'visual'};
 if(r.components||r.badge||!r.rawName||r.rawName!==r.name)return null;
 const key=t=>String(t||'').normalize('NFC').replace(/\s+/gu,'');
 const target=key(r.name),words=[...(r.words||[])].sort((a,b)=>a.x-b.x);
 if(!target||!words.length)return null;
 let prefix='';const chosen=[];
 for(const w of words){
  if(![w.x,w.right,w.y,w.end].every(Number.isFinite))return null;
  prefix=key(prefix+w.text);if(!target.startsWith(prefix))return null;
  chosen.push(w);
  if(prefix===target){
   const next=words[chosen.length];
   if(!next||next.x<w.right||!key(next.text).match(/^(?:\d|Today|Yesterday)/i))return null;
   return {left:Math.min(...chosen.map(q=>q.x)),right:Math.max(...chosen.map(q=>q.right)),top:Math.min(...chosen.map(q=>q.y)),bottom:Math.max(...chosen.map(q=>q.end)),source:'ocr-prefix',limit:next.x};
  }
 }
 return null;
}
function captureNameCandidates(rows,canvas,u){
 for(const r of rows){
  if(r.kind!=='header'||!r.group||r.group.partial||r.nameUncertain||!r.name)continue;
  const b=nameCropBounds(r);if(!b)continue;
  const left=Math.max(0,Math.floor(b.left-u*.02)),right=Math.min(canvas.width,Math.floor(Math.min(b.limit??canvas.width,b.right+u*.02)));
  const top=Math.max(0,Math.floor(b.top-u*.03)),bottom=Math.min(canvas.height,Math.ceil(b.bottom+u*.03));
  if(right<=left||bottom<=top||bottom-top>u*.65)continue;
  const existing=r.group.retryCrops||[];
  if(existing.length>=2&&existing.some(q=>q.name===r.name&&q.confidence>=r.confidence))continue;
  const crop=document.createElement('canvas');crop.width=right-left;crop.height=bottom-top;
  crop.getContext('2d').drawImage(canvas,left,top,crop.width,crop.height,0,0,crop.width,crop.height);
  keepNameCrops(r.group,[...existing,{canvas:crop,confidence:r.confidence,name:r.name,source:b.source}]);
 }
}
// A conflicting tone mark needs a distinct source, not repeated OCR votes.
function crossNameEvidence(names,reads){
 const norm=t=>String(t||'').normalize('NFC').trim().replace(/\s+/gu,' ');
 const observed=new Set(names.map(norm)),supported=new Set();
 for(const r of reads){
  const original=norm(r.sourceName),raw=norm(r.text);
  // A separated colon at the end of a visual username crop may be timestamp bleed.
  const n=r.source==='visual'&&!observed.has(raw)?raw.replace(/\s+:\s*$/u,''):raw;
  if(r.confidence<75||!observed.has(n)||!markEquivalent(original,n))continue;
  if(reads.some(q=>q!==r&&norm(q.sourceName)===n&&q.sourceConfidence>=80))supported.add(n);
 }
 // If a retry independently supports another observed spelling, do not resolve.
 if(supported.size!==1)return null;
 const n=[...supported][0];
 if(reads.some(r=>r.confidence>=75&&observed.has(norm(r.text))&&norm(r.text)!==n))return null;
 return n;
}
function acceptNameEvidence(names,reads,markConflict){
 if(reads.length<2)return null;
 const [a,b]=reads;
 const norm=t=>String(t||'').normalize('NFC').trim().replace(/\s+/gu,' ');
 const n=norm(a.text);
 if(!n||n!==norm(b.text)||Math.min(a.confidence,b.confidence)<70||Math.max(a.confidence,b.confidence)<80)return markConflict?crossNameEvidence(names,reads):null;
 const exact=names.some(x=>norm(x)===n);
 if(markConflict)return exact&&a.sourceName!==b.sourceName?n:null;
 return exact||names.filter(x=>nearName(x,n)).length>=2?n:null;
}
async function retryClusters(worker,registry){
 const audit=[];
 try{
  for(const g of registry){
   const names=[...g.votes.keys()],markConflict=names.length>1&&names.every(n=>n===names[0]||markEquivalent(n,names[0]));
   if(g.merged||g.partial||!g.retryCrops?.length||(!markConflict&&canonicalName({group:g}).stable)||audit.length>=3)continue;
   const reads=[];
   for(const sample of g.retryCrops.slice(0,2)){
    const c=sample.canvas,v=await retryLine(worker,c,{left:0,right:c.width,top:0,bottom:c.height},false);
    reads.push({...v,sourceName:sample.name,sourceConfidence:sample.confidence,source:sample.source,preprocess:'native'});
   }
   const name=acceptNameEvidence(names,reads,markConflict),accepted=!!name;
   if(accepted)g.retryCanonical=name;
    else if(markConflict)g.nameMarkUnresolved=true;
   audit.push({id:g.id,retry:name||reads[0]?.text||'',confidence:Math.min(...reads.map(v=>v.confidence)),reads,markConflict,accepted});
  }
 }finally{for(const g of registry){for(const c of g.retryCrops||[])releaseNameCrop(c);delete g.retryCrops;}}
 return audit;
}
function recoverLeadingOrphans(registry,batches){
 const audit=[];
 for(const b of batches){
  const a=b.context?.avatars?.find(a=>a.clippedTop&&a.y<=3&&a.clipFraction>=.55);
  if(!a||b.rows[0]?.group||b.rows[0]?.kind!=='body')continue;
  const first=b.rows[0],next=b.rows.find(r=>r.kind==='header');
  if(!Number.isFinite(first.y)||first.y>a.end||!next)continue;
  const ranked=registry.filter(g=>!g.partial&&!g.merged&&g.votes.size).map(g=>({g,d:Math.min(...g.samples.map(k=>partialDistance(a.key,k,a.clipFraction)))})).sort((a,b)=>a.d-b.d);
  const best=ranked[0],second=ranked[1],margin=second&&best?second.d-best.d:null;
  const accepted=!!(best&&second&&best.d<=.035&&margin>=.055&&best.g.samples.length>=2);
  audit.push({from:a.group?.id,to:best?.g.id,d:best?.d,margin,fraction:a.clipFraction,accepted});
  if(accepted)b.rows.unshift({kind:'header',group:best.g,name:'',username:'',suffix:'',dateUncertain:true,nameUncertain:true,recoveredIdentity:true,synthetic:true,text:'[Header ถูกตัด]',y:0});
 }
 return audit;
}
function canonicalReply(text,groups){
 const t=String(text||'');const at=t.indexOf('@');if(at<0||at>4)return t;
 const tail=t.slice(at+1),matches=[];
 for(const g of groups){
  const c=canonicalName({group:g});if(!c.stable)continue;
  for(const alias of new Set([c.name,...g.votes.keys()])){
   if(alias.length<5)continue;
   if(tail.startsWith(alias+' '))matches.push({g,name:c.name,len:alias.length});
   // Fuzzy prefix match must include the full alias and a word boundary.
   else for(let len=Math.max(5,alias.length-2);len<=Math.min(tail.length,alias.length+2);len++){
    if(tail[len]===' '&&nearName(alias,tail.slice(0,len)))matches.push({g,name:c.name,len});
   }
  }
 }
 const ids=new Set(matches.map(m=>m.g.id));if(ids.size!==1)return t;
 const best=matches.sort((a,b)=>b.len-a.len)[0];return t.slice(0,at)+'@'+best.name+tail.slice(best.len);
}
function canonicalName(row){
 if(row.group.retryCanonical)return {name:row.group.retryCanonical,stable:true};
 const votes=[...row.group.votes.entries()].sort((a,b)=>b[1].count-a[1].count||b[1].sum-a[1].sum);
 const top=votes[0],next=votes[1];
 const stable=!!(top&&(!next||(top[1].count>=2&&top[1].sum/top[1].count>=65&&top[1].count>next[1].count&&!(next[1].count>=2&&!nearName(top[0],next[0])))));
 return {name:stable?top[0]:'ชื่อไม่ยืนยัน',stable,partial:stable?null:sharedName(votes)};
}
function resolveRows(rows){
 let reused=0;
 const text=rows.map(row=>{
  if(!row.group){if(row.kind==='header-unverified'||row.kind==='header-candidate'){const m=row.text.match(/^(.*?)\s+(\d[\d/]{5,}(?:\s*BE)?[,]?\s*\d{1,2}:\d{2}.*)$/);if(m)return '[เวลาไม่ยืนยัน: '+m[2]+'] '+m[1];}return row.resolvedText??row.text;}
  const {name,stable}=canonicalName(row);
  if(stable&&name!==row.name)reused++;
  const ev=timestampEvidence(row);
  const time=ev.date&&ev.clock?ev.date+' '+ev.clock:ev.clock?'วันที่ไม่ยืนยัน · '+ev.clock:'เวลาไม่ยืนยัน'+(row.suffix?': '+row.suffix:'');
  return '['+time+'] [S'+row.group.id+'] '+name;
 }).join('\n');
 return {text,reused};
}
const cleanHeader=r=>r.kind==='header'||r.kind==='header-candidate'||r.kind==='header-unverified';
function displayDate(iso){
 const d=new Date(iso+'T00:00:00Z');
 return d.toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'});
}
function displayTime(normalized){
 const [h,m]=normalized.slice(-5).split(':').map(Number);
 return (h%12||12)+':'+String(m).padStart(2,'0')+' '+(h>=12?'PM':'AM');
}
function displayName(name){
 const t=String(name||'').trim();
 // Keep role/character brackets as part of the display name; add one outer wrapper only.
 return /^\[[^\]]+\]/.test(t)?t:'['+t+']';
}
function rowOverlap(r,z){
 if(!Number.isFinite(r.y)||!Number.isFinite(r.end)||!Number.isFinite(r.x)||!Number.isFinite(r.right))return 0;
 const area=Math.max(1,(r.right-r.x)*(r.end-r.y));
 const w=Math.max(0,Math.min(r.right,z.x+z.width)-Math.max(r.x,z.x));
 const h=Math.max(0,Math.min(r.end,z.end)-Math.max(r.y,z.y));
 return w*h/area;
}
// P2: confirm blank original pixels before deleting suspicious OCR in clean view.
function noiseCandidate(r,text=String(r.resolvedText??r.text??'').trim()){
 return (r.kind==='body'||r.kind==='reaction-candidate')&&r.ocrConfidence<70&&/^[\d๐-๙\s=+@.,'"\-]+$/u.test(text)&&/[=+@]/u.test(text);
}
// Forwarded rail: muted, narrow, continuous above and below suspect OCR box.
function forwardedRailColumns(canvas,textX,u,y,bottom){
 const ctx=canvas.getContext('2d'),h=bottom-y;
 const left=Math.max(0,Math.floor(textX-u*.02)),right=Math.min(canvas.width,Math.ceil(textX+u*.18));
 const top=y-Math.max(8,h),end=bottom+Math.max(8,h);
 if(top<0||end>canvas.height||right<=left)return [];
 const w=right-left,hh=end-top,d=ctx.getImageData(left,top,w,hh).data,cols=[];
 for(let i=0;i<w;i++){
  let muted=0,lo=255,hi=0;
  for(let j=0;j<hh;j++){
   const k=(j*w+i)*4,a=d[k],b=d[k+1],c=d[k+2],v=Math.max(a,b,c);
   if(v>=55&&v<=145&&v-Math.min(a,b,c)<=18){muted++;lo=Math.min(lo,v);hi=Math.max(hi,v);}
  }
  if(muted/hh>=.96&&hi-lo<=22)cols.push(left+i);
 }
 if(cols.length<2||cols.length>Math.max(3,Math.round(u*.12))||cols.at(-1)-cols[0]+1!==cols.length)return [];
 return cols;
}
function blankNoiseEvidence(r,canvas,textX,u,forwarded=false){
 if(!noiseCandidate(r)||![r.x,r.right,r.y,r.end].every(Number.isFinite))return null;
 const x=Math.floor(r.x+textX),y=Math.floor(r.y),right=Math.ceil(r.right+textX),bottom=Math.ceil(r.end);
 if(x<0||y<0||right>canvas.width||bottom>canvas.height||right<=x||bottom<=y)return null;
 const w=right-x,h=bottom-y,d=canvas.getContext('2d').getImageData(x,y,w,h).data;
 const rail=new Set(forwarded?forwardedRailColumns(canvas,textX,u,y,bottom):[]);
 let ink=0,peak=0,railInk=0;
 for(let j=0;j<h;j++){let n=0;for(let i=0;i<w;i++){const k=(j*w+i)*4,v=Math.max(d[k],d[k+1],d[k+2]);if(v>=70){if(rail.has(x+i)&&v<=145&&v-Math.min(d[k],d[k+1],d[k+2])<=18)railInk++;else n++;}}ink+=n;peak=Math.max(peak,n);}
 return {ink,peak,area:w*h,railInk,railColumns:[...rail],blank:ink<=Math.max(2,w*h*.001)&&peak<=2};
}
// Raw and structured OCR remain intact.
// An OCR line can consist of the upper marks of the next Thai line.
 // Require compact geometry, horizontal containment, and a fresh union read.
function splitMarkBox(r,q,u,w,h){
 if(!noiseCandidate(r)||q?.kind!=='body'||!u||!(/[\u0E01-\u0E5B]{3}/u.test(q.text)))return null;
 if(![r.x,r.right,r.y,r.end,q.x,q.right,q.y,q.end].every(Number.isFinite))return null;
 const rh=r.end-r.y,qh=q.end-q.y,gap=q.y-r.end;
 if(rh<3||qh<u*.18||rh>qh*.55||gap< -2||gap>u*.075||q.end-r.y>u*.72)return null;
 if(r.x<q.x-u*.035||r.right>q.right+u*.035)return null;
 if(/(?:edited|Forwarded)/i.test(q.text)||q.resolvedText)return null;
 return {left:Math.max(0,Math.floor(Math.min(r.x,q.x)-u*.025)),right:Math.min(w,Math.ceil(Math.max(r.right,q.right)+u*.025)),top:Math.max(0,Math.floor(r.y-u*.025)),bottom:Math.min(h,Math.ceil(q.end+u*.025))};
}
function acceptSplitMark(q,v){
 const key=t=>String(t||'').normalize('NFC').replace(/\s+/gu,'');
 const old=key(q.text),n=key(v.text);
 return !!n&&v.confidence>=70&&(n===old||(markEquivalent(old,n)&&v.confidence>=q.ocrConfidence+5));
}
async function retrySplitMarks(worker,canvas,structured,u){
 const rows=structured.rows,audit=[];
 for(let i=0;i+1<rows.length&&audit.length<2;i++){
  const r=rows[i],q=rows[i+1],box=splitMarkBox(r,q,u,canvas.width,canvas.height);
  if(!box||rows[i-1]?.end>box.top||rows[i+2]?.y<box.bottom)continue;
  const v=await retryLine(worker,canvas,box,false),accepted=acceptSplitMark(q,v);
  if(accepted){r.splitMarkAbsorbed=true;q.resolvedText=v.text;}
  audit.push({y:r.y,nextY:q.y,original:r.text,next:q.text,box,retry:v.text,confidence:v.confidence,accepted});
 }
 return audit;
}
function cleanLine(r,context,stats){
 const text=String(r.resolvedText??r.text??'').trim();
 if(r.kind==='media'){stats.media++;return {text,row:r,kind:'media'};}
 if(!text)return null;
 if(r.splitMarkAbsorbed){stats.splitMarkResidue++;return null;}
 const isBody=r.kind==='body'||r.kind==='reaction-candidate';
 if(isBody&&context.reactions.some(z=>rowOverlap(r,z)>=.85)){
  stats.maskedResidue++;return null;
 }
 const edit=text.match(/^(.*?)(?:\s*)\((?:edited)\)$/i);
 if(isBody&&edit){stats.edited++;return {text:edit[1].trim(),edited:true,row:r,kind:'body'};}
 if(isBody&&/^(?:[↪↳→>]\s*)?Forwarded$/i.test(text)){
  stats.forwarded++;return {text:'Forwarded',row:r,kind:'forward-start'};
 }
 if(isBody&&/^#[\p{L}\p{N}_-]+\s*[·•*]\s*(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s*[>›])?$/iu.test(text))
  return {text,row:r,kind:'forward-source'};
 // Standalone emoji remains content; an unrecognized glyph or numeric line remains visible.
 const noise=noiseCandidate(r,text);
 if(noise&&r.noiseEvidence?.blank){stats.blankResidue++;return null;}
 if(noise)stats.noiseWarnings++;
 if(r.editedUncertain){stats.editedUncertain++;return {text:text+' [edited ไม่ยืนยัน]',row:r,kind:'uncertain'};}
 const uncertain=isBody&&(r.kind==='reaction-candidate'||noise);
 if(uncertain)stats.uncertainResidue++;
 return {text:uncertain?'[OCR ไม่ยืนยัน: '+text+']':text.replace(/[ \t]{3,}/g,' '),row:r,kind:uncertain?'uncertain':r.kind==='reply-visual'?'reply':'body'};
}
function safeWrap(a,b,context){
 if(!a||!b||a.kind!=='body'||b.kind!=='body'||a.edited||b.edited||a.strip!==b.strip)return false;
 const p=a.row,q=b.row,u=context.unit,w=context.width;
 if(!u||!w||!Number.isFinite(p.right)||!Number.isFinite(q.x)||!Number.isFinite(p.x)||!Number.isFinite(p.end)||!Number.isFinite(q.y))return false;
 const gap=q.y-p.end;
 // A previous line must approach the actual right edge and the next line
 // must share its left alignment. Never join short messages or quote/list boundaries.
 return p.right>=w*.88&&Math.abs(p.x-q.x)<=u*.08&&gap>=0&&gap<=u*.24&&
   !/^[\s"'“‘]/u.test(a.text)&&!/^["'“‘]/u.test(b.text)&&
   !/[.!?…:;。！？]$/u.test(a.text)&&!/^(?:[-*•>|@/#]|\d+[.)]\s)/u.test(b.text)&&
   /[\u0E01-\u0E5B]$/u.test(a.text)&&/^[\u0E01-\u0E5B]/u.test(b.text);
}
// Clean-view-only overlap recovery; the raw and structured rows remain intact.
// Only remove a duplicate suffix when geometry, speaker, clock and complete body agree.
function boundaryDedup(batches){
 const view=batches.map(b=>({...b,rows:[...b.rows]})),audit=[];
 const norm=t=>String(t||'').normalize('NFC').replace(/\s+/gu,'');
 const body=r=>r.kind==='body';
 const informative=t=>t.length>=8&&new Set(t).size>=4&&/\p{L}/u.test(t);
 const clock=r=>{
  const raw=String(r.suffix||'').trim();
  const full=validTimestamp(raw)?normalizeTimestamp(raw):null;
  const m=raw.match(/^(\d{1,2}\/\d{1,2}\/\d{2,4})(?:\s*BE)?[,]?\s*(\d{1,2}:\d{2})/i);
  return {full,core:m?m[1]+' '+m[2]:null};
 };
 for(let i=1;i<view.length;i++){
  const a=view[i-1],b=view[i],p=b.context?.incoming;
  if(b.safeFromPrevious||!p?.ok||p.relativeSupport<8||!Number.isFinite(p.shift))continue;
  if(!p.pixel||p.pixel.samples<80||p.pixel.bands<2||Math.max(p.pixel.agreement||0,p.pixel.edges?.agreement||0)<.50)continue;
  const u=Math.min(a.context.unit,b.context.unit),delta=p.shift+(b.context.originStart||0)-(a.context.originStart||0);
  const heads=rows=>rows.map((r,j)=>({r,j})).filter(q=>q.r.group&&q.r.kind==='header');
  const ah=heads(a.rows),bh=heads(b.rows);
  const span=(rows,j)=>{let end=j+1;while(end<rows.length&&!cleanHeader(rows[end])&&rows[end].kind!=='reply-visual')end++;return rows.slice(j,end);};
  const removeA=new Set(),removeB=new Set();
  const q=ah.at(-1),v=bh[0];
  if(q&&v&&q.r.group.id===v.r.group.id&&q.r.y>=delta-u*.15&&Math.abs(q.r.y-delta-v.r.y)<=u*.16){
   const old=span(a.rows,q.j),fresh=span(b.rows,v.j),ca=clock(q.r),cb=clock(v.r);
   const sameClock=ca.full&&cb.full?ca.full===cb.full:!!(ca.core&&ca.core===cb.core);
   const x=norm(old.slice(1).map(r=>r.text).join('')),y=norm(fresh.slice(1).map(r=>r.text).join(''));
   if(old.length>=2&&fresh.length>=2&&q.j+old.length===a.rows.length&&old.slice(1).every(body)&&fresh.slice(1).every(body)&&
      !old.some(r=>/Forwarded|\(edited\)/i.test(r.text))&&a.rows[q.j-1]?.kind!=='reply-visual'&&b.rows[v.j-1]?.kind!=='reply-visual'&&
      sameClock&&informative(x)&&y===x&&!(v.r.dateUncertain&&!q.r.dateUncertain)){
    old.forEach(r=>removeA.add(r));
    audit.push({from:i,to:i+1,speaker:q.r.group.id,y:q.r.y,matchedY:v.r.y,rule:'same-position-speaker-clock-body'});
   }
  }
  // An unmatched or garbled fragment is not safe to erase. Require every
  // leading line to match at its physical position, within a single preceding block.
  const lead=b.rows.slice(0,bh[0]?.j??0);
  if(lead.length&&lead.every(body)){
   const matches=lead.map(r=>a.rows.filter(t=>body(t)&&!removeA.has(t)&&Math.abs(t.y-delta-r.y)<=u*.12&&norm(t.text)===norm(r.text)&&informative(norm(r.text))));
   const owners=matches.map(m=>{const k=a.rows.indexOf(m[0]);return ah.filter(q=>q.j<k).at(-1)?.r;});
   if(matches.every(m=>m.length===1)&&owners[0]?.group&&owners.every(o=>o===owners[0])&&new Set(matches.map(m=>m[0])).size===lead.length){
    lead.forEach(r=>removeB.add(r));audit.push({from:i,to:i+1,rows:lead.length,rule:'same-position-leading-lines'});
   }
  }
  a.rows=a.rows.filter(r=>!removeA.has(r));b.rows=b.rows.filter(r=>!removeB.has(r));
 }
 return {batches:view,audit};
}
function cleanTranscript(batches,groups=[]){
 const stats={messages:0,unverifiedHeaders:0,continuations:0,unowned:0,replies:0,forwarded:0,edited:0,maskedResidue:0,uncertainResidue:0,wraps:0,unsafeSeams:0,uncertainTimes:0,uncertainDates:0,media:0,occlusionWarnings:0,noiseWarnings:0,blankResidue:0,splitMarkResidue:0,editedUncertain:0};
 const blocks=[];let current=null,pending=[];
 const flush=()=>{if(current){if(current.occlusionPending){current.body.push({kind:'uncertain',text:'[ข้อความอาจถูก UI บัง — ตรวจภาพต้นฉบับ]',strip:current.warningStrip,row:{},context:current.warningContext});stats.occlusionWarnings++;}blocks.push(current);current=null;}};
 const orphan=(items,reason)=>{if(items.length){blocks.push({header:null,reply:[],body:items,reason});stats.unowned++;}};
 const create=(r,reply=[])=>({header:r,reply,body:[]});
 for(let i=0;i<batches.length;i++){
  const batch=batches[i],ctx=batch.context||{},context={reactions:ctx.reactions||[],unit:ctx.unit||0,width:ctx.width||0};
  const safe=i>0&&batch.safeFromPrevious===true;
  if(i>0&&!safe){
   flush();orphan(pending,'Reply ไม่ยืนยันเจ้าของ');pending=[];
   blocks.push({seam:true});stats.unsafeSeams++;
  }
  let atStart=true,attached=false;
  for(const r of batch.rows){
   if(cleanHeader(r)){
    flush();current=create(r,pending);if(occlusionTouches(r,ctx.occlusion,context.unit)||pending.some(v=>occlusionTouches(v.row,ctx.occlusion,context.unit))){current.occlusionPending=true;current.warningStrip=i;current.warningContext=context;}pending=[];atStart=false;
    stats.messages++;if(!r.group)stats.unverifiedHeaders++;
    continue;
   }
   const item=cleanLine(r,context,stats);if(!item)continue;
   item.strip=i;item.context=context;
   if(item.kind==='reply'){pending.push(item);continue;}
   // Only a proven leading continuation may inherit a preceding message across a safe seam.
   if(atStart&&i>0&&current){
    const lead=ctx.leadingContinuation;
    const proven=safe&&lead&&Number.isFinite(r.y)&&Number.isFinite(r.end)&&r.y>=lead[0]&&r.end<=lead[1]&&current.header?.group&&!pending.length;
    if(proven){if(!attached){stats.continuations++;attached=true;}}
    else {flush();atStart=false;}
   }
   if(pending.length){
    flush();orphan(pending,'Reply ไม่ยืนยันเจ้าของ');pending=[];
   }
   if(!current){current=create(null);current.reason='ไม่ยืนยันผู้พูด (ข้อความต่อเนื่อง)';stats.unowned++;}
   current.body.push(item);
    if(occlusionTouches(r,ctx.occlusion,context.unit)){current.occlusionPending=true;current.warningStrip=i;current.warningContext=context;}
   if(!attached)atStart=false;
  }
  
 }
 flush();orphan(pending,'Reply ไม่ยืนยันเจ้าของ');
 let day=null,lastTime=null;const out=[];stats.sequenceWarnings=0;
 for(const block of blocks){
  if(block.seam){out.push('[รอยต่อไม่ยืนยัน — อาจมีข้อความซ้ำหรือขาดช่วง]');continue;}
  const r=block.header,lines=[];
  if(r?.group){
   const {name,stable,partial}=canonicalName(r);
   const ev=timestampEvidence(r),date=ev.date,clock=ev.clock;
   if(date&&clock){
    const comparable=ev.relative?(date==='Yesterday'?'0':'1')+' '+clock:date+' '+clock;
    const type=ev.relative?'relative':'absolute';
    if(lastTime&&lastTime.type===type&&comparable<lastTime.value){out.push('[เตือน: เวลาในภาพย้อนกลับ — ตรวจลำดับภาพหรือ OCR]');stats.sequenceWarnings++;}
    lastTime={type,value:comparable};
   }
   if(date&&date!==day){out.push('['+(ev.relative?date:displayDate(date))+']');day=date;}
   if(!date)stats.uncertainDates++;
   if(!clock)stats.uncertainTimes++;
   if(r.clockUncertain){stats.sequenceWarnings++;out.push('[เตือน: เวลา OCR ขัดกับข้อความข้างเคียง]');}
   const label=stable?displayName(name)+(r.group.nameMarkUnresolved?' [สะกดชื่อไม่ยืนยัน]':''):partial?partial+' [ชื่อบางส่วน · S'+r.group.id+']':'[S'+r.group.id+' | ชื่อไม่ยืนยัน]';
   lines.push(label+' - '+(clock?displayTime(clock)+(date?'':' [วันที่ไม่ยืนยัน]'):'[เวลาไม่ยืนยัน'+(r.suffix?': '+r.suffix:'')+']'));
  }else if(r){lines.push('[Header ไม่ยืนยัน: '+r.text+']');day=null;}
  else {lines.push('['+(block.reason||'ไม่ยืนยันผู้พูด')+']');}
  if(block.reply.length){
   stats.replies++;
   lines.push('> Reply: '+canonicalReply(block.reply[0].text,groups));
   for(const item of block.reply.slice(1))lines.push('> '+item.text);
  }
  let forwarded=false,previous=null;
  for(const item of block.body){
   if(item.kind==='forward-start'){
    forwarded=true;previous=null;lines.push('> Forwarded');continue;
   }
   if(item.kind==='forward-source'&&forwarded){
    lines.push('> Source: '+item.text);forwarded=false;previous=null;continue;
   }
   const value=(forwarded?'> ':'')+item.text+(item.edited?(item.text?' ':'')+'(edited)':'');
   // Never join across strips or across forwarded/reply boundaries.
   if(!forwarded&&safeWrap(previous,item,item.context)){
    lines[lines.length-1]+=item.text+(item.edited?' (edited)':'');stats.wraps++;
   }else if(value.trim())lines.push(value);
   previous=forwarded?null:item;
  }
  out.push(lines.join('\n'));
 }
 return {text:out.join('\n\n'),stats};
}

async function decode(file){
 const url=URL.createObjectURL(file);let raw;
 try{
  const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url;});
  raw=document.createElement('canvas');const scale=Math.min(1,1500/img.naturalWidth,3600/img.naturalHeight);
  raw.width=Math.round(img.naturalWidth*scale);raw.height=Math.round(img.naturalHeight*scale);
  const ctx=raw.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,raw.width,raw.height);
  const detected=conversationCrop(ctx.getImageData(0,0,raw.width,raw.height).data,raw.width,raw.height); const c={...detected,x:0,width:raw.width};
  const canvas=document.createElement('canvas');canvas.width=c.width;canvas.height=c.height;
  const dst=canvas.getContext('2d',{willReadFrequently:true});dst.drawImage(raw,c.x,c.y,c.width,c.height,0,0,c.width,c.height);
  return {canvas,cropped:c.cropped,evidence:viewportEvidence(dst.getImageData(0,0,c.width,c.height).data,c.width,c.height)};
 }finally{URL.revokeObjectURL(url);if(raw){raw.width=1;raw.height=1;}}
}
// Find a shared quiet band; never discard overlap when no safe cut exists.
// F3.7: destructive cuts require independent pixel corroboration.
function seamDecision(p,pixel){
 if(!p.ok)return {safe:false,reason:p.reason};
 if(!Number.isFinite(p.relativeSupport)||p.relativeSupport<8)return {safe:false,reason:'ambiguous-support'};
 if(!pixel||pixel.samples<80||pixel.bands<2)return {safe:false,reason:'insufficient-pixels'};
 if(pixel.agreement>=.78)return {safe:true,reason:'corroborated'};
 const e=pixel.edges;
 if(e&&e.samples>=120&&e.bands>=2&&e.lanes>=2&&e.agreement>=.86&&e.minDirection>=.80)
  return {safe:true,reason:'corroborated-structure'};
 return {safe:false,reason:'pixel-mismatch'};
}
// Content core excludes floating right-edge controls. Independent bilateral
// glyph-edge evidence tolerates brightness changes without relaxing the raw threshold.
function overlapPixels(a,b,shift){
 if(a.width!==b.width)return null;
 const w=a.width,h=Math.min(a.height-shift,b.height);if(h<24)return null;
 const aa=a.getContext('2d').getImageData(0,shift,w,h).data,bb=b.getContext('2d').getImageData(0,0,w,h).data;
 const step=Math.max(2,Math.round(w/500)),lo=Math.round(w*.17),hi=Math.floor(w*.84);
 let samples=0,matched=0,ea=0,eb=0,ma=0,mb=0;
 const bands=new Set(),edgeBands=new Set(),lanes=new Set();
 const lum=(d,k)=>Math.max(d[k],d[k+1],d[k+2]);
 const agrees=(a,b)=>Math.abs(a)>=18&&Math.abs(b)>=9&&Math.sign(a)===Math.sign(b);
 for(let y=2;y<h-2;y+=step)for(let x=lo;x<hi;x+=step){
  const k=(y*w+x)*4,band=Math.min(3,Math.floor(y/Math.max(1,h/4)));
  if(Math.max(lum(aa,k),lum(bb,k))>95){
   samples++;bands.add(band);
   if(Math.max(Math.abs(aa[k]-bb[k]),Math.abs(aa[k+1]-bb[k+1]),Math.abs(aa[k+2]-bb[k+2]))<=38)matched++;
  }
  const ax=lum(aa,k+4)-lum(aa,k-4),ay=lum(aa,k+w*4)-lum(aa,k-w*4);
  const bx=lum(bb,k+4)-lum(bb,k-4),by=lum(bb,k+w*4)-lum(bb,k-w*4);
  if(Math.max(Math.abs(ax),Math.abs(ay))>=18){ea++;if(agrees(ax,bx)||agrees(ay,by)){ma++;edgeBands.add(band);lanes.add(Math.min(2,Math.floor((x-lo)/Math.max(1,(hi-lo)/3))));}}
  if(Math.max(Math.abs(bx),Math.abs(by))>=18){eb++;if(agrees(bx,ax)||agrees(by,ay))mb++;}
 }
 const edges={samples:Math.min(ea,eb),bands:edgeBands.size,lanes:lanes.size,agreement:(ma+mb)/Math.max(1,ea+eb),minDirection:Math.min(ma/Math.max(1,ea),mb/Math.max(1,eb))};
 return {samples,bands:bands.size,agreement:samples?matched/samples:0,edges,region:[lo,hi]};
}
function safeCut(a,b,shift,start){
 const w=a.width, overlap=Math.min(a.height-shift,b.height);
 if(w!==b.width||overlap<24)return null;
 const x=Math.max(layoutGeometry(a.getContext('2d'),w,a.height).textX,layoutGeometry(b.getContext('2d'),w,b.height).textX), width=Math.max(1,Math.floor(w*.90)-x);
 const read=(c,y)=>c.getContext('2d').getImageData(x,y,width,overlap).data;
 const aa=read(a,shift),bb=read(b,0);
 const quiet=(d,y)=>{let n=0;for(let i=y*width*4;i<(y+1)*width*4;i+=4){if(Math.max(d[i],d[i+1],d[i+2])>75)n++;}return n<=1;};
 let best=null,score=Infinity;
 for(let y=12;y<overlap-12;y++){
  if(shift+y<=start)continue;
  let ok=true;for(let k=-8;k<=8;k++)if(!quiet(aa,y+k)||!quiet(bb,y+k)){ok=false;break;}
  if(ok&&Math.abs(y-overlap/2)<score){best=y;score=Math.abs(y-overlap/2);}
 }
 return best;
}
// F3.2: independent visual candidate segmentation, no OCR dependency.
function buildVisualBlocks(height,u,avatars,replies,bands,ink=[]){
 const anchors=avatars.filter(a=>a.y>=0&&a.y<height&&Math.min(height,a.end)-a.y>=u*.55).sort((a,b)=>a.y-b.y);
 const candidates=anchors.map(a=>bands.find(b=>b[0]>=a.y-u*.35&&b[0]<=a.y+u*.35));
 const sizes=candidates.filter(Boolean).map(b=>b[1]-b[0]).filter(n=>n>=u*.15&&n<=u*.60).sort((a,b)=>a-b);
 const typical=sizes.length>=3?sizes[Math.floor(sizes.length/2)]:u*.43;
 const blocks=[];let prevEnd=0;
 for(let i=0;i<anchors.length;i++){
  const a=anchors[i],raw=candidates[i];let header=raw??null,headerUncertain=false;
  if(raw&&raw[1]-raw[0]>typical*1.5){
   const lo=Math.ceil(raw[0]+typical*.75),hi=Math.min(raw[1]-1,Math.floor(raw[0]+typical*1.25));
   let cut=-1,best=Infinity;
   for(let y=lo;y<=hi;y++){
    if(ink[y]===undefined)continue;
    const score=ink[y]+Math.abs(y-(raw[0]+typical))*.1;
    if(score<best){best=score;cut=y;}
   }
   const peak=Math.max(1,...ink.slice(raw[0],raw[1]));
   if(cut>=0&&ink[cut]<=peak*.12)header=[raw[0],cut];
   else {header=null;headerUncertain=true;}
  }
  const headY=raw?.[0]??a.y;
  const reply=replies.filter(r=>r.y>=prevEnd&&r.y<headY&&a.y-r.end<=u*.65&&r.end<=a.y+u*.15).at(-1);
  const replyStart=reply?Math.min(reply.y,...bands.filter(b=>b[0]>=Math.max(prevEnd,reply.y-u*.35)&&b[0]<headY&&b[1]<=headY).map(b=>b[0])):null;
  const start=Math.max(0,replyStart??Math.min(a.y,headY));
  if(!blocks.length&&start>0)blocks.push({start:0,end:start,kind:'continuation',header:null,reply:null});
  if(blocks.length)blocks.at(-1).end=start;
  blocks.push({start,end:height,kind:'message',avatarY:a.y,header,headerUncertain,reply:reply?[start,headY]:null});prevEnd=a.end;
 }
 if(!blocks.length)blocks.push({start:0,end:height,kind:'continuation',header:null,reply:null});
 return blocks.map(b=>({...b,body:[Math.min(b.end,b.header?.[1]??b.reply?.[1]??b.start),b.end]}));
}
// F3.9: conservative left-aligned dense-media candidates inside Body only.
function mediaZones(ctx,x,w,h,u,blocks,excluded=[]){
 if(!u||w<=x)return [];
 const width=w-x,d=ctx.getImageData(x,0,width,h).data,step=2,zones=[];
 const bg=[0,1,2].map(c=>{const hist=new Uint32Array(256);for(let y=0;y<h;y+=7)for(let j=0;j<width;j+=7)hist[d[(y*width+j)*4+c]]++;return hist.indexOf(Math.max(...hist));});
 const foreground=(j,y)=>{const k=(y*width+j)*4;return Math.max(Math.abs(d[k]-bg[0]),Math.abs(d[k+1]-bg[1]),Math.abs(d[k+2]-bg[2]))>32;};
 for(const b of blocks){
  if(!b.body)continue;
  let run=null;
  const flush=()=>{
   if(!run)return;const z=run;run=null;
   const height=z.last-z.y+step,ww=z.right-z.x;
   if(height<u*.52||ww<u*.40||z.x>u*.24||z.n*step*step/Math.max(1,ww*height)<.43)return;
   const candidate={x:Math.max(0,z.x-step),y:Math.max(b.body[0],z.y-step),width:Math.min(width,z.right+step)-Math.max(0,z.x-step),end:Math.min(b.body[1],z.last+step*2),kind:ww>u*1.65||height>u*1.4?'attachment':'graphic'};
   if(excluded.some(q=>candidate.y<q.end&&candidate.end>q.y&&candidate.x<q.x+q.width&&candidate.x+candidate.width>q.x))return;
   zones.push(candidate);
  };
  for(let y=Math.max(0,Math.ceil(b.body[0]));y<Math.min(h,b.body[1]);y+=step){
   let left=width,right=0,n=0,st=-1,best=0;
   for(let j=0;j<width;j+=step){
    if(foreground(j,y)){left=Math.min(left,j);right=j+step;n++;if(st<0)st=j;best=Math.max(best,j+step-st);}
    else st=-1;
   }
   // A wide continuous filled run distinguishes graphics from ordinary glyphs.
   if(best>=u*.34&&left<=u*.24){
    if(!run||y-run.last>u*.10){flush();run={x:left,right,y,last:y,n:0};}
    run.x=Math.min(run.x,left);run.right=Math.max(run.right,right);run.last=y;run.n+=n;
   }else if(run&&y-run.last>u*.10)flush();
  }
  flush();
 }
 return zones;
}
async function readMedia(worker,original,zones){
 const rows=[],audit=[];let calls=0;
 for(const z of zones){
  let text='',confidence=0,attempted=false;
  if(z.kind==='attachment'&&calls<2){
   attempted=true;
   calls++;const c=document.createElement('canvas');c.width=Math.ceil(z.width);c.height=Math.ceil(z.end-z.y);
   c.getContext('2d').drawImage(original,z.x,z.y,c.width,c.height,0,0,c.width,c.height);
   try{
    const r=await worker.recognize(c,{}, {text:true});text=String(r.data.text||'').trim();confidence=Number(r.data.confidence)||0;
   }catch(e){audit.push({y:z.y,error:String(e)});}finally{c.width=c.height=1;}
  }
  const accepted=text.length>=8&&confidence>=65;
  rows.push({kind:'media',text:accepted?'[ภาพแนบ — OCR ภายในภาพ]\n'+text:z.kind==='attachment'?'[แนบรูปภาพ — ข้อความในภาพไม่ยืนยัน]':'[ภาพ/Emoji]',y:z.y,end:z.end,x:z.x,right:z.x+z.width});
  audit.push({...z,ocrAttempted:attempted,confidence,accepted,text:accepted?text:undefined});
 }
 return {rows,audit};
}
// Down-arrow or other overlay may cover the right edge. Warn, never reconstruct hidden content.
// P0: use the connected panel core, not outlying matching pixels.
function panelCore(z,d,ww,u,panel){
 const h=z.end-z.y,cols=new Uint16Array(ww);
 for(let y=z.y;y<z.end;y++)for(let x=z.x;x<z.right;x++)if(panel((y*ww+x)*4))cols[x]++;
 const spans=[];let start=-1;
 for(let x=z.x;x<=z.right;x++){
  const on=x<z.right&&cols[x]>=h*.60;
  if(on&&start<0)start=x;
  if(!on&&start>=0){spans.push({left:start,right:x});start=-1;}
 }
 const joined=[];
 for(const p of spans){const prev=joined.at(-1);if(prev&&p.left-prev.right<=u*.23)prev.right=p.right;else joined.push({...p});}
 const core=joined.filter(p=>p.right-p.left>=u*.42&&p.right-p.left<=u*1.35&&p.right>=z.right-u*.15).at(-1);
 if(!core||core.right-core.left<h*.60||core.right-core.left>h*1.65)return null;
 return core;
}
function edgeOcclusion(ctx,w,h,u){
 if(!u||h<u*2)return null;
 const x0=Math.max(0,Math.floor(w-u*1.55)),y0=Math.max(0,Math.floor(h-u*2.1)),ww=w-x0,hh=h-y0;
 const d=ctx.getImageData(x0,y0,ww,hh).data;
 const panel=k=>d[k]>=33&&d[k]<=55&&Math.abs(d[k]-d[k+1])<=6&&d[k+2]>=d[k+1]&&d[k+2]-d[k+1]<=12;
 const runs=[];let run=null;
 const flush=()=>{if(run)runs.push(run);run=null;};
 for(let y=0;y<hh;y++){
  let a=ww,b=0,n=0;
  for(let x=0;x<ww;x++)if(panel((y*ww+x)*4)){a=Math.min(a,x);b=x+1;n++;}
  if(n>=u*.38&&b-a<=u*1.4){if(!run)run={x:a,right:b,y,end:y+1};else{run.x=Math.min(run.x,a);run.right=Math.max(run.right,b);run.end=y+1;}}
  else flush();
 }
 flush();
 for(const z of runs.sort((a,b)=>(b.end-b.y)-(a.end-a.y))){
  const width=z.right-z.x,height=z.end-z.y,area=width*height;
  if(width<u*.42||width>u*1.35||height<u*.30||height>u*1.4||width/height<.65||width/height>1.9||x0+z.right<w*.91)continue;
  let fill=0,arrow=0,color=0;
  for(let y=z.y;y<z.end;y++)for(let x=z.x;x<z.right;x++){
   const k=(y*ww+x)*4,r=d[k],g=d[k+1],b=d[k+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b);
   if(panel(k))fill++;if(r>=115&&r<=220&&hi-lo<24)arrow++;if(hi>95&&hi-lo>40)color++;
  }
  if(fill/area<.55||arrow/area<.005||color/area>.03)continue;
  const core=panelCore(z,d,ww,u,panel);if(!core)continue;
   return {x:x0+core.left,y:y0+z.y,end:y0+z.end,width:core.right-core.left};
 }
 return null;
}
function occlusionTouches(r,z,u){
 if(!z||!Number.isFinite(r.y)||!Number.isFinite(r.end)||!Number.isFinite(r.right)||!Number.isFinite(r.x))return false;
 const overlap=Math.min(r.end,z.end)-Math.max(r.y,z.y);
 return overlap>=Math.max(2,(r.end-r.y)*.25)&&r.right>=z.x-Math.max(3,u*.10)&&r.x<z.x+z.width;
}
function visualBlockPreview(section,strip,geometry,avatars,replies){
 const {textX:x,unit:u}=geometry,h=strip.height,w=strip.width;if(!x||!u)return [];
 const ctx=strip.getContext('2d'),d=ctx.getImageData(x,0,w-x,h).data,bands=[],ink=new Uint32Array(h);let start=-1,last=-1;
 for(let y=0;y<=h;y++){let n=0;if(y<h)for(let j=0;j<w-x;j++){const k=(y*(w-x)+j)*4;if(Math.max(d[k],d[k+1],d[k+2])>105)n++;}
 if(y<h)ink[y]=n;if(n>=3){if(start<0)start=y;last=y;}if(start>=0&&(y-last>Math.max(2,u*.06)||y===h)){bands.push([start,last+1]);start=-1;}}
 const blocks=buildVisualBlocks(h,u,avatars,replies,bands,ink);
 for(const b of blocks)if(b.header)b.components=headerComponents(ctx,x,w,u,b.header);
 const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Visual blocks before OCR · '+blocks.length+' · OCR calls 0';details.append(summary);
 const wrap=document.createElement('div');wrap.style.position='relative';const img=document.createElement('img');img.src=section.querySelector('img').src;img.style.cssText='display:block;width:100%;height:auto';wrap.append(img);
 const rect=(y,end,left,width,color,label)=>{if(end<=y)return;const e=document.createElement('div');e.style.cssText='position:absolute;box-sizing:border-box;pointer-events:none;border:1px solid '+color+';top:'+100*y/h+'%;height:'+100*(end-y)/h+'%;left:'+100*left/w+'%;width:'+100*width/w+'%;color:'+color+';font:10px system-ui';e.textContent=label;wrap.append(e);};
 blocks.forEach((b,i)=>{rect(b.start,b.end,0,w,'#55aaff','B'+(i+1)+' '+b.kind);if(b.header){rect(...b.header,x,w-x,'#ffb020','Header candidate');const q=b.components;if(q)for(const [k,color] of [['username','#22ff88'],['badge','#ffb020'],['timestamp','#75b7ff']]){const p=q[k];if(p&&p.right>p.left)rect(q.top,q.bottom,x+p.left,p.right-p.left,color,k);}}if(b.reply)rect(...b.reply,x,w-x,'#c084fc','Reply');rect(...b.body,x,w-x,'#55aaff','Body');});
 for(const z of mediaZones(ctx,x,w,h,u,blocks,[...reactionBoxes(ctx,x,h,w,u),...miniAvatarBoxes(ctx,x,h,replies)]))rect(z.y,z.end,x+z.x,z.width,'#e879f9','Media');
 for(const a of avatars)rect(a.y,Math.min(h,a.end),0,x,'#22ff88','Avatar');for(const z of [...reactionBoxes(ctx,x,h,w,u),...miniAvatarBoxes(ctx,x,h,replies)])rect(z.y,z.end,x+z.x,z.width,'#ff5577','Ignore');
 const occlusion=stripEvidence.get(section)?.occlusion;if(occlusion)rect(occlusion.y,occlusion.end,occlusion.x,occlusion.width,'#ff5577','UI mask');
 details.append(wrap);section.append(details);return blocks;
}
function show(c,start,end,label,incoming=null){
 const height=end-start;if(height<=0)return;
 const section=document.createElement('section'),p=document.createElement('p');
 const ctx=c.getContext('2d'),geometry=layoutGeometry(ctx,c.width,c.height),x=geometry.textX,u=geometry.unit;
 const avatars=(x?avatarRows(ctx,c.width,c.height,x,u):[]).filter(a=>a.end>start&&a.y<end&&Math.min(a.end,end)-Math.max(a.y,start)>=u*.55).map(a=>({...a,y:Math.max(0,a.y-start),end:Math.min(end,a.end)-start,partial:a.y<start||a.end>=end}));
 const replies=(x?replyAnchors(ctx,x,c.height,u):[]).filter(a=>a.y>=start&&a.y<end).map(a=>({y:a.y-start,end:a.end-start}));
 const fullOcclusion=edgeOcclusion(ctx,c.width,c.height,u);const occlusion=fullOcclusion&&fullOcclusion.end>start&&fullOcclusion.y<end?{...fullOcclusion,y:Math.max(0,fullOcclusion.y-start),end:Math.min(height,fullOcclusion.end-start)}:null;
 stripEvidence.set(section,{avatars,replies,geometry,occlusion,originStart:start,incoming});p.textContent=label;section.append(p);
 // Encode each retained strip independently; release the full-size canvas.
 const strip=document.createElement('canvas');strip.width=c.width;strip.height=height;strip.getContext('2d').drawImage(c,0,start,c.width,height,0,0,c.width,height);
 const img=document.createElement('img');img.style.cssText='display:block;width:100%;height:auto';img.alt=label;img.src=strip.toDataURL('image/png');section.append(img); if(occlusion){const sc=strip.getContext('2d');sc.fillStyle='rgb(26,26,30)';sc.fillRect(occlusion.x,occlusion.y,occlusion.width,occlusion.end-occlusion.y);} const blocks=visualBlockPreview(section,strip,geometry,avatars,replies); stripEvidence.get(section).visualBlocks=blocks; const debug=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Geometry before OCR · '+JSON.stringify(geometry);debug.append(summary);const overlay=document.createElement('canvas');overlay.width=c.width;overlay.height=height;const dc=overlay.getContext('2d');dc.drawImage(strip,0,0);if(x){dc.fillStyle='rgba(255,70,70,.16)';dc.fillRect(0,0,x,height);dc.strokeStyle='#22ff88';dc.lineWidth=3;dc.beginPath();dc.moveTo(x,0);dc.lineTo(x,height);dc.stroke();dc.strokeStyle='#ffb020';for(const a of avatars)dc.strokeRect(1,a.y,x-2,Math.min(height,a.end)-a.y);dc.strokeStyle='#55aaff';for(const a of replies)dc.strokeRect(1,a.y,x-2,Math.min(height,a.end)-a.y);for(const b of [...reactionBoxes(strip.getContext('2d'),x,height,c.width,u),...miniAvatarBoxes(strip.getContext('2d'),x,height,replies)]){dc.strokeStyle='#ff5577';dc.strokeRect(x+b.x,b.y,b.width,b.end-b.y);}}const di=document.createElement('img');di.alt='Geometry overlay';di.style.cssText='display:block;width:100%;height:auto';di.src=overlay.toDataURL('image/png');debug.append(di);section.append(debug);overlay.width=overlay.height=1;$('preview').append(section);strip.width=1;strip.height=1;
}
$('run').onclick=async()=>{
 const files=Array.from($('files').files);if(files.length<1||files.length>20){$('status').textContent='เลือก 1–20 ภาพ';return;}
 $('run').disabled=true;$('ocr').disabled=true;$('output').value='';$('raw-output').value='';$('structured-output').value='';$('files').disabled=true;$('copy').disabled=true;$('preview').replaceChildren();let prev=null,start=0,incoming=null;const report=['F3.11.3 independent mark evidence + split Thai line recovery'];
 try{
  for(let i=0;i<files.length;i++){
   const next=await decode(files[i]);report.push('ภาพ '+(i+1)+': '+next.canvas.width+'×'+next.canvas.height+' crop='+next.cropped);
   if(prev){const p=prev.cropped&&next.cropped?stitchPlan(prev.evidence,next.evidence):{ok:false,reason:'crop-unconfirmed'};
    const pixel=p.ok?overlapPixels(prev.canvas,next.canvas,p.shift):null;
    const guard=seamDecision(p,pixel);
    const cut=guard.safe?safeCut(prev.canvas,next.canvas,p.shift,start):null;
    const safe=cut!==null;
    report.push(i+'→'+(i+1)+' '+JSON.stringify({...p,pixel,guard:guard.reason,safe,cutOld:safe?p.shift+cut:null,cutNew:cut}));
    show(prev.canvas,start,safe?p.shift+cut:prev.canvas.height,safe?'ภาพ '+i+' · Safe Seam':'ภาพ '+i+' · เก็บพื้นที่ซ้อน (รอยต่อไม่ปลอดภัย)',incoming);
    incoming={...p,safe,guard:guard.reason,pixel};start=safe?cut:0;
    prev.canvas.width=1;prev.canvas.height=1;
   }prev=next;$('status').textContent=report.join('\n');await new Promise(r=>setTimeout(r,0));
  }
  if(prev)show(prev.canvas,start,prev.canvas.height,'ภาพสุดท้าย',incoming);
  report.push('Visual blocks (OCR calls 0): '+JSON.stringify([...$('preview').querySelectorAll('section')].map(s=>stripEvidence.get(s)?.visualBlocks??[])));
 }catch(e){report.push('Error: '+String(e));}
 finally{if(prev){prev.canvas.width=1;prev.canvas.height=1;}$('status').textContent=report.join('\n');$('run').disabled=false;$('files').disabled=false;$('copy').disabled=false;$('ocr').disabled=!$('preview').querySelector('img');}
};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('status').textContent);}catch{const r=document.createRange();r.selectNodeContents($('status'));const s=getSelection();s.removeAllRanges();s.addRange(r);}};

$('ocr').onclick=async()=>{
 if(running)return;
 const strips=[...$('preview').querySelectorAll('section')];if(!strips.length)return;
 running=true;$('ocr').disabled=true;$('run').disabled=true;$('files').disabled=true;$('output').value='';$('structured-output').value='';$('raw-output').value='';
 let worker;const parts=[];const audit=[];const registry=[];const batches=[];$('copy-output').disabled=true;
 try{
  $('ocr-status').textContent='กำลังโหลด OCR ภาษาไทยและอังกฤษ…';
  if(!window.Tesseract)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';script.onload=resolve;script.onerror=reject;document.head.append(script);});
  worker=await window.Tesseract.createWorker('tha+eng',1,{});
  for(let i=0;i<strips.length;i++){
   $('ocr-status').textContent='กำลังอ่าน '+(i+1)+'/'+strips.length;
   const img=strips[i].querySelector('img');await img.decode();
   const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
   const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
   const evidence=stripEvidence.get(strips[i]),geometry=evidence?.geometry||layoutGeometry(ctx,c.width,c.height),x=geometry.textX,u=geometry.unit,h=c.height;
   const local=x?avatarRows(ctx,c.width,h,x,u):[];
   const retained=(evidence?.avatars||[]).filter(a=>a.y>=0&&a.end<=h&&a.end-a.y>=u*.55);
   const avatars=[...retained,...local.filter(a=>!retained.some(b=>Math.abs(a.y-b.y)<u*.25))].sort((a,b)=>a.y-b.y);
   const replies=evidence?.replies||(x?replyAnchors(ctx,x,h,u):[]);
   const reactions=x?reactionBoxes(ctx,x,h,c.width,u):[],miniAvatars=x?miniAvatarBoxes(ctx,x,h,replies):[];
   const visual=x?ctx.getImageData(0,0,x,h).data:[];
   const bands=[];let start=-1;
   for(let y=0;y<=h;y++){let count=0;if(y<h)for(let j=0;j<x;j++){const k=(y*x+j)*4;if(Math.max(visual[k],visual[k+1],visual[k+2])>85)count++;}
    if(count>=3&&start<0)start=y;
    if(count<3&&start>=0){if(y-start>=4)bands.push([start,y]);start=-1;}}
   // Keep original preview and visual evidence; OCR only the text column.
   const textCanvas=document.createElement('canvas');textCanvas.width=c.width-x;textCanvas.height=h;
   textCanvas.getContext('2d').drawImage(c,x,0,c.width-x,h,0,0,c.width-x,h);
   const maskCtx=textCanvas.getContext('2d');maskCtx.fillStyle='rgb(26,26,30)';
   const media=mediaZones(ctx,x,c.width,h,u,evidence?.visualBlocks||[],[...reactions,...miniAvatars]);
   const mediaOriginal=media.length?document.createElement('canvas'):null;
   if(mediaOriginal){mediaOriginal.width=textCanvas.width;mediaOriginal.height=h;mediaOriginal.getContext('2d').drawImage(textCanvas,0,0);}
   const absoluteOcclusion=evidence?.occlusion||null;
    const occlusion=absoluteOcclusion?{...absoluteOcclusion,x:absoluteOcclusion.x-x}:null;
    if(occlusion)maskCtx.fillRect(occlusion.x,occlusion.y,occlusion.width,occlusion.end-occlusion.y);
   for(const z of media)maskCtx.fillRect(z.x,z.y,z.width,z.end-z.y);
   for(const b of [...reactions,...miniAvatars])maskCtx.fillRect(b.x,b.y,b.width,b.end-b.y);
   const preview=document.createElement('details'),label=document.createElement('summary'),masked=document.createElement('img');label.textContent='Mask preview · textX '+x+' · avatar '+geometry.avatarSize+' · '+(reactions.length+miniAvatars.length+(occlusion?1:0))+' ignore zones';masked.style.cssText='display:block;width:100%;height:auto';masked.src=textCanvas.toDataURL('image/png');preview.append(label,masked);strips[i].querySelector('details.mask-preview')?.remove();preview.className='mask-preview';strips[i].append(preview);
   registerVisual(avatars,registry);
   let result,structured,headerRetries=[],bodyRetries=[],editedRetries=[],splitMarkRetries=[],mediaAudit=[],noiseAudit=[];
   try{
    result=await worker.recognize(textCanvas,{}, {blocks:true,text:true});
    structured=structuredLines(result.data,avatars,registry,x,replies,evidence?.visualBlocks||[],u);
    try{headerRetries=await retryHeaders(worker,textCanvas,structured,x,u);}catch(e){headerRetries.push({error:String(e)});}
    for(const row of structured.rows)if(row.kind==='header')castVote(row);
    captureNameCandidates(structured.rows,textCanvas,u);
    try{bodyRetries=await retryBodies(worker,textCanvas,structured,u);}catch(e){bodyRetries.push({error:String(e)});}
    try{editedRetries=await retryEdited(worker,textCanvas,structured,u);}catch(e){editedRetries.push({error:String(e)});}
    try{splitMarkRetries=await retrySplitMarks(worker,textCanvas,structured,u);}catch(e){splitMarkRetries.push({error:String(e)});}
    let forwarded=false;
    for(const row of structured.rows){
     const t=String(row.text||'').trim();
     if(row.kind==='header'||row.kind==='header-candidate'||row.kind==='header-unverified')forwarded=false;
     if(row.kind==='body'&&/^(?:[↪↳→>]\s*)?Forwarded$/i.test(t))forwarded=true;
     if(/^#[\p{L}\p{N}_-]+\s*[·•*]\s*(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s*[>›])?$/iu.test(t))forwarded=false;
     const ev=blankNoiseEvidence(row,c,x,u,forwarded);
     if(ev){row.noiseEvidence=ev;noiseAudit.push({y:row.y,text:row.text,forwarded,...ev});}
    }
    if(mediaOriginal){const m=await readMedia(worker,mediaOriginal,media);mediaAudit=m.audit;structured.rows.push(...m.rows);structured.rows.sort((a,b)=>(a.y??0)-(b.y??0));}
   }finally{c.width=c.height=textCanvas.width=textCanvas.height=1;if(mediaOriginal)mediaOriginal.width=mediaOriginal.height=1;}
   // Reaction pixels are excluded before OCR; do not discard any recognized text by pattern.
   audit.push({strip:i+1,textX:x,geometry,height:h,visualBands:bands,replyAnchors:replies,reactionBoxes:reactions,miniAvatarBoxes:miniAvatars,visualSpeakers:avatars.map(a=>({id:a.group.id,y:a.y,end:a.end,distance:a.distance,source:retained.includes(a)?'retained':'local'})),visualBlocks:evidence?.visualBlocks||[],messageBlocks:messageBlocks(structured.rows,avatars),headerRetries,bodyRetries,editedRetries,splitMarkRetries,noiseAudit,mediaAudit,edgeOcclusion:occlusion,avatarCandidates:avatars.length,headers:structured.headers,reused:0,registrySize:registry.length,chars:structured.rows.map(r=>r.text).join('\n').length});
   $('status').textContent=$('status').textContent.split('\nOCR audit:')[0]+'\nOCR audit: '+JSON.stringify(audit);
   const raw=String(result?.data?.text||'').trim()||structured.rows.filter(r=>r.kind!=='media').map(r=>r.text).join('\n');
   if(i&&strips[i-1].textContent.includes('รอยต่อไม่ปลอดภัย'))parts.push('[รอยต่อไม่ยืนยัน — อาจมีข้อความซ้ำ]');
   const leading=(evidence?.visualBlocks||[]).find(b=>b.kind==='continuation'&&b.start===0);
   batches.push({rows:structured.rows,index:parts.length,safeFromPrevious:i>0&&strips[i-1].querySelector('p')?.textContent.includes('Safe Seam'),context:{reactions,avatars,occlusion,unit:u,width:img.naturalWidth-x,height:h,originStart:evidence?.originStart??0,incoming:evidence?.incoming,leadingContinuation:leading?[leading.start,leading.end]:null}});parts.push(raw||'[อ่านข้อความในส่วนนี้ไม่ได้]');
   $('output').value=parts.join('\n');
  }
  $('raw-output').value=parts.join('\n');
  const merges=mergeFinal(registry,batches);
  const clippedRecovery=recoverClipped(registry,batches);
  const leadingRecovery=recoverLeadingOrphans(registry,batches);
  let clusterRetries=[];try{clusterRetries=await retryClusters(worker,registry);}catch(e){clusterRetries.push({error:String(e)});}
  for(const b of batches)for(const r of b.rows)if(r.group){
   if(!validTimestamp(r.suffix)&&!timestampEvidence({...r,dateUncertain:false}).date)r.dateUncertain=true;
   else if(!validTimestamp(r.suffix))r.dateUncertain=false;
  }
  const dates=batches.flatMap(b=>b.rows).filter(r=>r.group).map(r=>normalizeTimestamp(r.suffix)).filter(t=>/^\d{4}-\d{2}-\d{2} /.test(t));
  const counts=new Map();for(const t of dates){const d=t.slice(0,10);counts.set(d,(counts.get(d)||0)+1);}const dominant=[...counts].sort((a,b)=>b[1]-a[1])[0];
  if(dominant&&dominant[1]>=4&&dominant[1]/dates.length>=.8)for(const b of batches)for(const r of b.rows){if(!r.group)continue;const d=timestampEvidence({...r,dateUncertain:false}).date;if(d&&/^\d{4}-/.test(d)&&Math.abs(Date.parse(d)-Date.parse(dominant[0]))>86400000)r.dateUncertain=true;}
  const clockOutliers=markClockOutliers(batches);
  for(let i=0;i<batches.length;i++){
   const b=batches[i],resolved=resolveRows(b.rows.map((r,j,arr)=>r.kind==='reply-visual'?{...r,text:(arr[j-1]?.kind==='reply-visual'?'  ':'> Reply: ')+r.text}:r));
   parts[b.index]=resolved.text||parts[b.index];audit[i].reused=resolved.reused;
   audit[i].structure=b.rows.map((r,index)=>({index,kind:r.kind||'unknown',y:r.y,x:r.x,username:r.username,rawName:r.rawName,badge:r.badge,components:r.components,nameUncertain:r.nameUncertain,recoveredIdentity:r.recoveredIdentity,dateUncertain:r.dateUncertain,clockUncertain:r.clockUncertain,clockEvidence:r.group?clockEvidence(r.suffix):undefined,timestamp:r.timestamp})).filter(r=>r.kind!=='body');
   audit[i].groups=b.rows.filter(r=>r.group).map(r=>({id:r.group.id,distance:r.distance,confidence:r.confidence,anchor:r.anchor,near:r.near}));
  }
  $('structured-output').value=parts.join('\n');
  const dedup=boundaryDedup(batches);
   const clean=cleanTranscript(dedup.batches,registry.filter(g=>!g.merged&&!g.partial&&g.votes.size));clean.stats.boundaryDedup=dedup.audit.length;
  $('output').value=clean.text||$('structured-output').value;
  $('status').textContent=$('status').textContent.split('\nOCR audit:')[0]+'\nOCR audit: '+JSON.stringify(audit)+'\nCluster sizes: '+JSON.stringify(registry.filter(g=>!g.merged).map(g=>({id:g.id,samples:g.samples.length,votes:[...g.votes.values()].map(v=>v.count)})))+'\nFinal merges: '+JSON.stringify(merges)+'\nClipped recovery: '+JSON.stringify(clippedRecovery)+'\nLeading recovery: '+JSON.stringify(leadingRecovery)+'\nCluster retries: '+JSON.stringify(clusterRetries)+'\nClock outliers: '+JSON.stringify(clockOutliers)+'\nBoundary dedup: '+JSON.stringify(dedup.audit)+'\nClean output audit: '+JSON.stringify(clean.stats);
  $('ocr-status').textContent='อ่านครบ '+strips.length+' ส่วน · Visual-guided OCR · ตรวจชื่อซ้ำแบบระมัดระวัง';
 }catch(e){$('ocr-status').textContent='OCR ไม่สำเร็จ: '+String(e)+' · เก็บผลที่อ่านได้แล้ว';}
 finally{try{if(worker)await worker.terminate();}finally{running=false;$('copy-output').disabled=false;$('ocr').disabled=false;$('run').disabled=false;$('files').disabled=false;}}
};
$('copy-output').onclick=async()=>{try{await navigator.clipboard.writeText($('output').value);}catch{$('output').focus();$('output').select();}};
