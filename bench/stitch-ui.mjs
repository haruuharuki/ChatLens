import {conversationCrop} from './d4-layout.mjs?v=e31';
import {viewportEvidence} from './queue-merge.mjs?v=e43';
import {stitchPlan} from './stitch-plan.mjs?v=f1';
const $=id=>document.getElementById(id);
let running=false;
async function decode(file){
 const url=URL.createObjectURL(file);let raw;
 try{
  const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url;});
  raw=document.createElement('canvas');const scale=Math.min(1,1500/img.naturalWidth,3600/img.naturalHeight);
  raw.width=Math.round(img.naturalWidth*scale);raw.height=Math.round(img.naturalHeight*scale);
  const ctx=raw.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,raw.width,raw.height);
  const c=conversationCrop(ctx.getImageData(0,0,raw.width,raw.height).data,raw.width,raw.height);
  const canvas=document.createElement('canvas');canvas.width=c.width;canvas.height=c.height;
  const dst=canvas.getContext('2d',{willReadFrequently:true});dst.drawImage(raw,c.x,c.y,c.width,c.height,0,0,c.width,c.height);
  return {canvas,cropped:c.cropped,evidence:viewportEvidence(dst.getImageData(0,0,c.width,c.height).data,c.width,c.height)};
 }finally{URL.revokeObjectURL(url);if(raw){raw.width=1;raw.height=1;}}
}
// Find a shared quiet band; never discard overlap when no safe cut exists.
function safeCut(a,b,shift,start){
 const w=a.width, overlap=Math.min(a.height-shift,b.height);
 if(w!==b.width||overlap<24)return null;
 const x=Math.floor(w*.12), width=Math.floor(w*.78);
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
function show(c,start,end,label){
 const height=end-start;if(height<=0)return;
 const section=document.createElement('section'),p=document.createElement('p');p.textContent=label;section.append(p);
 // Encode each retained strip independently; release the full-size canvas.
 const strip=document.createElement('canvas');strip.width=c.width;strip.height=height;strip.getContext('2d').drawImage(c,0,start,c.width,height,0,0,c.width,height);
 const img=document.createElement('img');img.style.cssText='display:block;width:100%;height:auto';img.alt=label;img.src=strip.toDataURL('image/png');section.append(img);$('preview').append(section);strip.width=1;strip.height=1;
}
$('run').onclick=async()=>{
 const files=Array.from($('files').files);if(files.length<2||files.length>20){$('status').textContent='เลือก 2–20 ภาพ';return;}
 $('run').disabled=true;$('ocr').disabled=true;$('output').value='';$('files').disabled=true;$('copy').disabled=true;$('preview').replaceChildren();let prev=null,start=0;const report=['F2 Safe Seam preview'];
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
 }catch(e){report.push('Error: '+String(e));}
 finally{if(prev){prev.canvas.width=1;prev.canvas.height=1;}$('status').textContent=report.join('\n');$('run').disabled=false;$('files').disabled=false;$('copy').disabled=false;$('ocr').disabled=!$('preview').querySelector('img');}
};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('status').textContent);}catch{const r=document.createRange();r.selectNodeContents($('status'));const s=getSelection();s.removeAllRanges();s.addRange(r);}};

$('ocr').onclick=async()=>{
 if(running)return;
 const strips=[...$('preview').querySelectorAll('section')];if(!strips.length)return;
 running=true;$('ocr').disabled=true;$('run').disabled=true;$('files').disabled=true;$('output').value='';
 let worker;const parts=[];
 try{
  $('ocr-status').textContent='กำลังโหลด OCR ภาษาไทยและอังกฤษ…';
  if(!window.Tesseract)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';script.onload=resolve;script.onerror=reject;document.head.append(script);});
  worker=await window.Tesseract.createWorker('tha+eng',1,{});
  for(let i=0;i<strips.length;i++){
   $('ocr-status').textContent='กำลังอ่าน '+(i+1)+'/'+strips.length;
   const img=strips[i].querySelector('img');await img.decode();
   const result=await worker.recognize(img);
   const raw=String(result.data.text||'').trim();
   if(i&&strips[i-1].textContent.includes('รอยต่อไม่ปลอดภัย'))parts.push('[รอยต่อไม่ยืนยัน — อาจมีข้อความซ้ำ]');
   parts.push(raw||'[อ่านข้อความในส่วนนี้ไม่ได้]');
   $('output').value=parts.join('\n');
  }
  $('ocr-status').textContent='อ่านครบ '+strips.length+' ส่วน · ผล OCR ดิบ ยังไม่ได้จัดชื่อผู้พูด';
 }catch(e){$('ocr-status').textContent='OCR ไม่สำเร็จ: '+String(e)+' · เก็บผลที่อ่านได้แล้ว';}
 finally{try{if(worker)await worker.terminate();}finally{running=false;$('ocr').disabled=false;$('run').disabled=false;$('files').disabled=false;}}
};
$('copy-output').onclick=async()=>{try{await navigator.clipboard.writeText($('output').value);}catch{$('output').focus();$('output').select();}};
