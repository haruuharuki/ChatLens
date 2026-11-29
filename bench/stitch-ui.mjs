import {conversationCrop} from './d4-layout.mjs?v=e31';
import {viewportEvidence} from './queue-merge.mjs?v=e43';
import {stitchPlan} from './stitch-plan.mjs?v=f1';
const $=id=>document.getElementById(id);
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
function show(c,height,label){
 const section=document.createElement('section'),p=document.createElement('p');p.textContent=label;section.append(p);
 // Encode each retained strip independently; release the full-size canvas.
 const strip=document.createElement('canvas');strip.width=c.width;strip.height=height;strip.getContext('2d').drawImage(c,0,0,c.width,height,0,0,c.width,height);
 const img=document.createElement('img');img.style.cssText='display:block;width:100%;height:auto';img.alt=label;img.src=strip.toDataURL('image/png');section.append(img);$('preview').append(section);strip.width=1;strip.height=1;
}
$('run').onclick=async()=>{
 const files=Array.from($('files').files);if(files.length<2||files.length>20){$('status').textContent='เลือก 2–20 ภาพ';return;}
 $('run').disabled=true;$('files').disabled=true;$('copy').disabled=true;$('preview').replaceChildren();let prev=null;const report=['F1 preview'];
 try{
  for(let i=0;i<files.length;i++){
   const next=await decode(files[i]);report.push('ภาพ '+(i+1)+': '+next.canvas.width+'×'+next.canvas.height+' crop='+next.cropped);
   if(prev){const p=prev.cropped&&next.cropped?stitchPlan(prev.evidence,next.evidence):{ok:false,reason:'crop-unconfirmed'};
    report.push((i)+'→'+(i+1)+' '+JSON.stringify(p));
    show(prev.canvas,p.ok?p.shift:prev.canvas.height,p.ok?'ภาพ '+i+' · ต่อกับภาพถัดไป':'ภาพ '+i+' · รอยต่อไม่ยืนยัน');
    prev.canvas.width=1;prev.canvas.height=1;
   }prev=next;$('status').textContent=report.join('\n');await new Promise(r=>setTimeout(r,0));
  }
  if(prev)show(prev.canvas,prev.canvas.height,'ภาพสุดท้าย');
 }catch(e){report.push('Error: '+String(e));}
 finally{if(prev){prev.canvas.width=1;prev.canvas.height=1;}$('status').textContent=report.join('\n');$('run').disabled=false;$('files').disabled=false;$('copy').disabled=false;}
};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('status').textContent);}catch{const r=document.createRange();r.selectNodeContents($('status'));const s=getSelection();s.removeAllRanges();s.addRange(r);}};
