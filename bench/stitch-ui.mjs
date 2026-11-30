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
    }rows.push({y:start,end:last,key});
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
  if(g.merged||!g.votes.size)continue;
  const name=[...g.votes.keys()][0];if(!name)continue;
  const ranked=registry.filter(q=>q!==g&&!q.merged&&q.id<g.id&&q.votes.size>0).map(q=>({q,d:Math.min(...q.samples.flatMap(k=>g.samples.map(j=>distance(k,j))))})).sort((a,b)=>a.d-b.d);
  const best=ranked[0],second=ranked[1];if(!best||best.d>.09)continue;
  const votes=[...best.q.votes].sort((a,b)=>b[1].count-a[1].count||b[1].sum-a[1].sum);
  const same=votes[0]&&[...g.votes.keys()].every(n=>nearName(votes[0][0],n));
  const margin=!second||second.d-best.d>=.035;
  audit.push({from:g.id,to:best.q.id,d:best.d,margin:second?second.d-best.d:null,nameMatch:!!same,accepted:!!(same&&margin)});
  if(!same||!margin)continue;
  for(const b of batches)for(const r of b.rows)if(r.group===g)r.group=best.q;
  for(const [n,v] of g.votes){const old=best.q.votes.get(n)||{count:0,sum:0};best.q.votes.set(n,{count:old.count+v.count,sum:old.sum+v.sum});}best.q.samples.push(...g.samples);g.merged=true;
 }
 return audit;
}
function registerVisual(avatars,registry){
 for(const a of avatars){
  const ranked=registry.map(g=>({g,d:Math.max(...g.samples.map(k=>distance(k,a.key)))})).sort((a,b)=>a.d-b.d);
  const best=ranked[0],second=ranked[1];
  const group=best&&best.d<=.025&&(!second||second.d-best.d>=.015)?best.g:{samples:[],votes:new Map(),id:registry.length+1};
  if(!registry.includes(group))registry.push(group);
  group.samples.push(a.key);a.group=group;a.distance=best?.d??null;
 }
}
function structuredLines(data,avatars,registry,x,replies=[]){
 const lines=(data.blocks||[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>p.lines||[])).sort((a,b)=>a.bbox.y0-b.bbox.y0);
 const rows=[];let headers=0;const used=new Set();
 if(!lines.length)return {rows:[{text:String(data.text||'').trim()}],headers};
 for(const l of lines){
  const t=String(l.text||'').trim(),row={text:t,kind:'body',y:l.bbox.y0,x:l.bbox.x0,end:l.bbox.y1};rows.push(row);
  const candidates=avatars.filter(a=>!used.has(a)&&Math.abs(a.y-row.y)<x*.30);
  const m=t.match(/^(.*?)\s+(\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s*BE)?[,]?\s*\d{1,2}:\d{2}.*)$/);
  const rough=t.match(/^(.*?)\s+(\d[\d/]{5,}.*?\d{1,2}:\d{2}.*)$/);
  if(candidates.length!==1){if(m)row.kind='header-candidate';continue;}
  const a=candidates[0],match=m||rough;
  if(!match)continue;
  used.add(a);headers++;
  const rawName=match[1].trim(),name=rawName.replace(/\s+(?:APP|BOT|MEOW|DAV)$/i,'').trim(),group=a.group,confidence=Number(l.confidence)||0;
  if(name){const vote=group.votes.get(name)||{count:0,sum:0};vote.count++;vote.sum+=confidence;group.votes.set(name,vote);}
  Object.assign(row,{kind:'header',username:name,rawName,badge:rawName===name?null:rawName.slice(name.length).trim(),timestamp:match[2],group,key:a.key,name,suffix:match[2],distance:a.distance,confidence,anchor:{avatarY:a.y,headerY:row.y,avatarEnd:a.end}});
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
async function retryHeaders(worker,canvas,structured,x,u){
 const audit=[];
 for(const row of structured.rows){
  if(row.kind!=='header'||normalizeTimestamp(row.suffix)!==row.suffix)continue;
  const top=Math.max(0,Math.floor(row.y-u*.035)),bottom=Math.min(canvas.height,Math.ceil(row.end+u*.035));
  if(bottom<=top||bottom-top>u*.65)continue;
  const result=await worker.recognize(canvas,{rectangle:{left:0,top,width:canvas.width,height:bottom-top}},{text:true});
  const t=String(result.data.text||'').trim().replace(/\s+/g,' ');
  const m=t.match(/^(.*?)\s+(\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s*BE)?[,]?\s*\d{1,2}:\d{2}\s*(?:AM|PM)?)$/i);
  const accepted=!!(m&&normalizeTimestamp(m[2])!==m[2]&&nearName(m[1],row.name));
  audit.push({y:row.y,accepted,original:row.suffix,retry:m?.[2]??null});
  if(accepted){row.suffix=m[2];row.timestamp=m[2];}
 }
 return audit;
}
function normalizeTimestamp(s){
 const m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(\s*BE)?[,]?\s*(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
 if(!m)return s;
 let a=+m[1],b=+m[2],year=+m[3],hour=+m[5],minute=+m[6];
 if(m[4])year-=543;else if(year<100)year+=2000;
 const month=m[4]?b:a,day=m[4]?a:b;
 if(month<1||month>12||day<1||day>31||minute>59||hour>23)return s;
 if(m[7]){if(hour<1||hour>12)return s;hour=hour%12+(m[7].toUpperCase()==='PM'?12:0);}
 else if(!m[4])return s;
 const pad=n=>String(n).padStart(2,'0');
 return year+'-'+pad(month)+'-'+pad(day)+' '+pad(hour)+':'+pad(minute);
}
function resolveRows(rows){
 let reused=0;
 const text=rows.map(row=>{
  if(!row.group){if(row.kind==='header-unverified'||row.kind==='header-candidate'){const m=row.text.match(/^(.*?)\s+(\d[\d/]{5,}(?:\s*BE)?[,]?\s*\d{1,2}:\d{2}.*)$/);if(m)return '[เวลาไม่ยืนยัน: '+m[2]+'] '+m[1];}return row.text;}
  const votes=[...row.group.votes.entries()].sort((a,b)=>b[1].count-a[1].count||b[1].sum-a[1].sum);
  const top=votes[0],next=votes[1];
  if(!top||top[1].count<2||top[1].sum/top[1].count<65||(next&&next[1].count>=2&&(!nearName(top[0],next[0])||top[1].count<=next[1].count))||top[0]===row.name||(!nearName(top[0],row.name)&&row.group.samples.some(k=>distance(k,row.key)>.025)))return '['+(row.dateUncertain?'เวลาไม่ยืนยัน: '+row.suffix:normalizeTimestamp(row.suffix))+'] [S'+row.group.id+'] '+row.name;
  reused++;return '['+(row.dateUncertain?'เวลาไม่ยืนยัน: '+row.suffix:normalizeTimestamp(row.suffix))+'] [S'+row.group.id+'] '+top[0];
 }).join('\n');
 return {text,reused};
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
function visualBlockPreview(section,strip,geometry,avatars,replies){
 const {textX:x,unit:u}=geometry,h=strip.height,w=strip.width;if(!x||!u)return [];
 const ctx=strip.getContext('2d'),d=ctx.getImageData(x,0,w-x,h).data,bands=[],ink=new Uint32Array(h);let start=-1,last=-1;
 for(let y=0;y<=h;y++){let n=0;if(y<h)for(let j=0;j<w-x;j++){const k=(y*(w-x)+j)*4;if(Math.max(d[k],d[k+1],d[k+2])>105)n++;}
 if(y<h)ink[y]=n;if(n>=3){if(start<0)start=y;last=y;}if(start>=0&&(y-last>Math.max(2,u*.06)||y===h)){bands.push([start,last+1]);start=-1;}}
 const blocks=buildVisualBlocks(h,u,avatars,replies,bands,ink);
 const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Visual blocks before OCR · '+blocks.length+' · OCR calls 0';details.append(summary);
 const wrap=document.createElement('div');wrap.style.position='relative';const img=document.createElement('img');img.src=section.querySelector('img').src;img.style.cssText='display:block;width:100%;height:auto';wrap.append(img);
 const rect=(y,end,left,width,color,label)=>{if(end<=y)return;const e=document.createElement('div');e.style.cssText='position:absolute;box-sizing:border-box;pointer-events:none;border:1px solid '+color+';top:'+100*y/h+'%;height:'+100*(end-y)/h+'%;left:'+100*left/w+'%;width:'+100*width/w+'%;color:'+color+';font:10px system-ui';e.textContent=label;wrap.append(e);};
 blocks.forEach((b,i)=>{rect(b.start,b.end,0,w,'#55aaff','B'+(i+1)+' '+b.kind);if(b.header)rect(...b.header,x,w-x,'#ffb020','Header candidate');if(b.reply)rect(...b.reply,x,w-x,'#c084fc','Reply');rect(...b.body,x,w-x,'#55aaff','Body');});
 for(const a of avatars)rect(a.y,Math.min(h,a.end),0,x,'#22ff88','Avatar');for(const z of [...reactionBoxes(ctx,x,h,w,u),...miniAvatarBoxes(ctx,x,h,replies)])rect(z.y,z.end,x+z.x,z.width,'#ff5577','Ignore');
 details.append(wrap);section.append(details);return blocks;
}
function show(c,start,end,label){
 const height=end-start;if(height<=0)return;
 const section=document.createElement('section'),p=document.createElement('p');
 const ctx=c.getContext('2d'),geometry=layoutGeometry(ctx,c.width,c.height),x=geometry.textX,u=geometry.unit;
 const avatars=(x?avatarRows(ctx,c.width,c.height,x,u):[]).filter(a=>a.end>start&&a.y<end&&Math.min(a.end,end)-Math.max(a.y,start)>=u*.55).map(a=>({...a,y:Math.max(0,a.y-start),end:Math.min(end,a.end)-start,partial:a.y<start||a.end>=end}));
 const replies=(x?replyAnchors(ctx,x,c.height,u):[]).filter(a=>a.y>=start&&a.y<end).map(a=>({y:a.y-start,end:a.end-start}));
 stripEvidence.set(section,{avatars,replies,geometry});p.textContent=label;section.append(p);
 // Encode each retained strip independently; release the full-size canvas.
 const strip=document.createElement('canvas');strip.width=c.width;strip.height=height;strip.getContext('2d').drawImage(c,0,start,c.width,height,0,0,c.width,height);
 const img=document.createElement('img');img.style.cssText='display:block;width:100%;height:auto';img.alt=label;img.src=strip.toDataURL('image/png');section.append(img); const blocks=visualBlockPreview(section,strip,geometry,avatars,replies); stripEvidence.get(section).visualBlocks=blocks; const debug=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Geometry before OCR · '+JSON.stringify(geometry);debug.append(summary);const overlay=document.createElement('canvas');overlay.width=c.width;overlay.height=height;const dc=overlay.getContext('2d');dc.drawImage(strip,0,0);if(x){dc.fillStyle='rgba(255,70,70,.16)';dc.fillRect(0,0,x,height);dc.strokeStyle='#22ff88';dc.lineWidth=3;dc.beginPath();dc.moveTo(x,0);dc.lineTo(x,height);dc.stroke();dc.strokeStyle='#ffb020';for(const a of avatars)dc.strokeRect(1,a.y,x-2,Math.min(height,a.end)-a.y);dc.strokeStyle='#55aaff';for(const a of replies)dc.strokeRect(1,a.y,x-2,Math.min(height,a.end)-a.y);for(const b of [...reactionBoxes(strip.getContext('2d'),x,height,c.width,u),...miniAvatarBoxes(strip.getContext('2d'),x,height,replies)]){dc.strokeStyle='#ff5577';dc.strokeRect(x+b.x,b.y,b.width,b.end-b.y);}}const di=document.createElement('img');di.alt='Geometry overlay';di.style.cssText='display:block;width:100%;height:auto';di.src=overlay.toDataURL('image/png');debug.append(di);section.append(debug);overlay.width=overlay.height=1;$('preview').append(section);strip.width=1;strip.height=1;
}
$('run').onclick=async()=>{
 const files=Array.from($('files').files);if(files.length<1||files.length>20){$('status').textContent='เลือก 1–20 ภาพ';return;}
 $('run').disabled=true;$('ocr').disabled=true;$('output').value='';$('raw-output').value='';$('files').disabled=true;$('copy').disabled=true;$('preview').replaceChildren();let prev=null,start=0;const report=['F3.3 experimental contrast + seam + identity + header'];
 try{
  for(let i=0;i<files.length;i++){
   const next=await decode(files[i]);report.push('ภาพ '+(i+1)+': '+next.canvas.width+'×'+next.canvas.height+' crop='+next.cropped);
   if(prev){const p=prev.cropped&&next.cropped?stitchPlan(prev.evidence,next.evidence):{ok:false,reason:'crop-unconfirmed'};
    const cut=p.ok?safeCut(prev.canvas,next.canvas,p.shift,start):null;
    const safe=cut!==null;
    report.push(i+'→'+(i+1)+' '+JSON.stringify({...p,safe,cutOld:safe?p.shift+cut:null,cutNew:cut}));
    show(prev.canvas,start,safe?p.shift+cut:prev.canvas.height,safe?'ภาพ '+i+' · Safe Seam':'ภาพ '+i+' · เก็บพื้นที่ซ้อน (รอยต่อไม่ปลอดภัย)');
    start=safe?cut:0;
    prev.canvas.width=1;prev.canvas.height=1;
   }prev=next;$('status').textContent=report.join('\n');await new Promise(r=>setTimeout(r,0));
  }
  if(prev)show(prev.canvas,start,prev.canvas.height,'ภาพสุดท้าย');
  report.push('Visual blocks (OCR calls 0): '+JSON.stringify([...$('preview').querySelectorAll('section')].map(s=>stripEvidence.get(s)?.visualBlocks??[])));
 }catch(e){report.push('Error: '+String(e));}
 finally{if(prev){prev.canvas.width=1;prev.canvas.height=1;}$('status').textContent=report.join('\n');$('run').disabled=false;$('files').disabled=false;$('copy').disabled=false;$('ocr').disabled=!$('preview').querySelector('img');}
};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('status').textContent);}catch{const r=document.createRange();r.selectNodeContents($('status'));const s=getSelection();s.removeAllRanges();s.addRange(r);}};

$('ocr').onclick=async()=>{
 if(running)return;
 const strips=[...$('preview').querySelectorAll('section')];if(!strips.length)return;
 running=true;$('ocr').disabled=true;$('run').disabled=true;$('files').disabled=true;$('output').value='';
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
   for(const b of [...reactions,...miniAvatars])maskCtx.fillRect(b.x,b.y,b.width,b.end-b.y);
   const preview=document.createElement('details'),label=document.createElement('summary'),masked=document.createElement('img');label.textContent='Mask preview · textX '+x+' · avatar '+geometry.avatarSize+' · '+(reactions.length+miniAvatars.length)+' ignore zones';masked.style.cssText='display:block;width:100%;height:auto';masked.src=textCanvas.toDataURL('image/png');preview.append(label,masked);strips[i].querySelector('details.mask-preview')?.remove();preview.className='mask-preview';strips[i].append(preview);
   registerVisual(avatars,registry);
   let result,structured,headerRetries=[];
   try{
    result=await worker.recognize(textCanvas,{}, {blocks:true,text:true});
    structured=structuredLines(result.data,avatars,registry,x,replies);
    try{headerRetries=await retryHeaders(worker,textCanvas,structured,x,u);}catch(e){headerRetries.push({error:String(e)});}
   }finally{c.width=c.height=textCanvas.width=textCanvas.height=1;}
   // Reaction pixels are excluded before OCR; do not discard any recognized text by pattern.
   audit.push({strip:i+1,textX:x,geometry,height:h,visualBands:bands,replyAnchors:replies,reactionBoxes:reactions,miniAvatarBoxes:miniAvatars,visualSpeakers:avatars.map(a=>({id:a.group.id,y:a.y,end:a.end,distance:a.distance,source:retained.includes(a)?'retained':'local'})),visualBlocks:evidence?.visualBlocks||[],messageBlocks:messageBlocks(structured.rows,avatars),headerRetries,avatarCandidates:avatars.length,headers:structured.headers,reused:0,registrySize:registry.length,chars:structured.rows.map(r=>r.text).join('\n').length});
   $('status').textContent=$('status').textContent.split('\nOCR audit:')[0]+'\nOCR audit: '+JSON.stringify(audit);
   const raw=structured.rows.map(r=>r.text).join('\n');
   if(i&&strips[i-1].textContent.includes('รอยต่อไม่ปลอดภัย'))parts.push('[รอยต่อไม่ยืนยัน — อาจมีข้อความซ้ำ]');
   batches.push({rows:structured.rows,index:parts.length});parts.push(raw||'[อ่านข้อความในส่วนนี้ไม่ได้]');
   $('output').value=parts.join('\n');
  }
  $('raw-output').value=parts.join('\n');
  const merges=mergeFinal(registry,batches);
  const dates=batches.flatMap(b=>b.rows).filter(r=>r.group).map(r=>normalizeTimestamp(r.suffix)).filter(t=>/^\d{4}-\d{2}-\d{2} /.test(t));
  const counts=new Map();for(const t of dates){const d=t.slice(0,10);counts.set(d,(counts.get(d)||0)+1);}const dominant=[...counts].sort((a,b)=>b[1]-a[1])[0];
  if(dominant&&dominant[1]>=4&&dominant[1]/dates.length>=.8)for(const b of batches)for(const r of b.rows){if(!r.group)continue;const t=normalizeTimestamp(r.suffix);if(/^\d{4}-\d{2}-\d{2} /.test(t)&&t.slice(0,10)!==dominant[0])r.dateUncertain=true;}
  for(let i=0;i<batches.length;i++){
   const b=batches[i],resolved=resolveRows(b.rows.map((r,j,arr)=>r.kind==='reply-visual'?{...r,text:(arr[j-1]?.kind==='reply-visual'?'  ':'> Reply: ')+r.text}:r));
   parts[b.index]=resolved.text||parts[b.index];audit[i].reused=resolved.reused;
   audit[i].structure=b.rows.map((r,index)=>({index,kind:r.kind||'unknown',y:r.y,x:r.x,username:r.username,rawName:r.rawName,badge:r.badge,dateUncertain:r.dateUncertain,timestamp:r.timestamp})).filter(r=>r.kind!=='body');
   audit[i].groups=b.rows.filter(r=>r.group).map(r=>({id:r.group.id,distance:r.distance,confidence:r.confidence,anchor:r.anchor,near:r.near}));
  }
  $('output').value=parts.join('\n');
  $('status').textContent=$('status').textContent.split('\nOCR audit:')[0]+'\nOCR audit: '+JSON.stringify(audit)+'\nCluster sizes: '+JSON.stringify(registry.filter(g=>!g.merged).map(g=>({id:g.id,samples:g.samples.length,votes:[...g.votes.values()].map(v=>v.count)})))+'\nFinal merges: '+JSON.stringify(merges);
  $('ocr-status').textContent='อ่านครบ '+strips.length+' ส่วน · Visual-guided OCR · ตรวจชื่อซ้ำแบบระมัดระวัง';
 }catch(e){$('ocr-status').textContent='OCR ไม่สำเร็จ: '+String(e)+' · เก็บผลที่อ่านได้แล้ว';}
 finally{try{if(worker)await worker.terminate();}finally{running=false;$('copy-output').disabled=false;$('ocr').disabled=false;$('run').disabled=false;$('files').disabled=false;}}
};
$('copy-output').onclick=async()=>{try{await navigator.clipboard.writeText($('output').value);}catch{$('output').focus();$('output').select();}};
