import test from 'node:test';
import assert from 'node:assert/strict';
import {viewportEvidence,findViewportOverlap,mergeQueueRecords} from '../queue-merge.mjs';
import {headerStrips,mentionChip,replyRail,refineE41Rows,missingFirstBodies} from '../e41-layout.mjs';
import {resolveTimeline,mergeObservedTimestamp} from '../e41-time.mjs';
import {assembleTextTranscript,formatTextTranscript} from '../text-transcript.mjs';
import {resolveNameEvidence} from '../name-evidence.mjs';
const W=400,H=600,C={x:65,samples:9};
const blank=()=>new Uint8ClampedArray(W*H*4).fill(26);
function rect(p,x,y,w,h,c=[240,240,240]){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)p.set(c,(j*W+i)*4);}
const box=(y,x0=65,x1=300,height=24)=>({x0,x1,y0:y,y1:y+height});
const row=(kind,text,y,extra={})=>({kind,text,bbox:box(y),...extra});
const body=(text,y,extra={})=>({text,box:box(y),...extra});
const date='November 27, 2026';
const stamp=(time='10:03 PM')=>`11/27/26, ${time}`;
const head=(name,y,time='10:03 PM',extra={})=>row('header',`${name} ${stamp(time)}`,y,extra);
const fmt=rows=>formatTextTranscript(assembleTextTranscript(rows));
const world=new Uint8ClampedArray(W*1300*4).fill(26);let seed=113;
for(let y=0;y<1300;y++){if(y%33<4)continue;for(let x=35;x<300;x++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;if(seed%17<3)world.fill(230,(y*W+x)*4,(y*W+x)*4+3);}}
const v=(start)=>world.slice(start*W*4,(start+H)*W*4),ev=(p)=>viewportEvidence(p,W,H,C);
const entry=(speaker,time,y,text,extra={})=>({speaker,time,date,body:text,lines:[body(text,y+30)],headerBox:box(y),...extra});
const done=(p,entries)=>({state:'done',records:{viewport:ev(p),entries}});
const clock=(time,source)=>({date,time,source});
test('overlap survives right-side UI occlusion; wrong page does not match',()=>{const b=v(450);for(let y=0;y<150;y++)for(let x=205;x<W;x++)b.fill(26,(y*W+x)*4,(y*W+x)*4+3);assert.equal(findViewportOverlap(ev(v(0)),ev(b))?.shift,450);assert.equal(findViewportOverlap(ev(v(0)),ev(v(650))),null);});
test('one short boundary message with conflicting OCR clock merges only with aligned header evidence',()=>{const a=entry('Alpha','10:03 AM',490,'โอเค้',{clockUncertain:true,atBottom:true}),b=entry('Alpha','10:03 PM',40,'โอเค',{atTop:true});const m=mergeQueueRecords([done(v(0),[a]),done(v(450),[b])]);assert.equal(m.overlaps,1);assert.match(m.text,/10:03 PM\nโอเค$/);assert.doesNotMatch(m.text,/10:03 AM/);});
test('same minute and body at different physical positions is not the same message',()=>{const a=entry('Alpha','10:03 PM',490,'OK'),b=entry('Alpha','10:03 PM',80,'OK');assert.equal(mergeQueueRecords([done(v(0),[a]),done(v(450),[b])]).overlaps,0);});
test('conflicting confident authors veto even visually aligned boxes',()=>{const a=entry('Alpha','10:03 PM',490,'OK'),b=entry('Beta','10:03 PM',40,'OK');assert.equal(mergeQueueRecords([done(v(0),[a]),done(v(450),[b])]).overlaps,0);});
test('clock selection uses only a complete observed date/time pair; sequence alone cannot create PM',()=>{const a=head('Aaa',40,'10:02 PM'),b=head('Bbb',100,'10:03 AM',{clockEvidence:{native:stamp(),scaled:stamp()}}),c=head('Ccc',160,'10:04 PM');const rows=resolveTimeline([a,b,c]);assert.equal(rows[1].timestampResolution.time,'10:03 PM');assert.match(fmt([...rows,row('body','observed',132)]),/\[Bbb\] - 10:03 PM/);const no=resolveTimeline([a,head('Bbb',100,'10:03 AM'),c]);assert.equal(no[1].timestampResolution.time,'10:03 AM');assert.equal(no[1].timestampResolution.uncertain,true);});
test('overlap chooses observed clock pair without combining two incomplete pairs',()=>{assert.deepEqual(mergeObservedTimestamp({date:null,time:'10:03 AM'},{date,time:'10:03 PM'}),{date,time:'10:03 PM'});assert.deepEqual(mergeObservedTimestamp({date,time:null},{date:null,time:'10:03 PM'}),{date,time:null});});
test('standalone punctuation preserved only with visible short-row evidence; long paragraph retains author',()=>{const rows=[head('Alpha',20),row('fragment','?',60,{shortVerified:true}),row('body','ย่อหน้าถัดไป',350,{bodyOwnership:true}),row('fragment','?',410)];const s=fmt(rows);assert.match(s,/\[Alpha\] - 10:03 PM\n\?\nย่อหน้าถัดไป$/);});
test('missing short body is recovered from glyph geometry without guessing text',()=>{const p=blank();rect(p,65,103,5,15);rect(p,75,103,5,15);const r=missingFirstBodies([head('Alpha',70)],p,W,H,C);assert.equal(r.length,1);assert.equal(r[0].text,'');assert.equal(r[0].shortVerified,true);assert.equal(missingFirstBodies([head('Alpha',70),row('body','ok',106)],p,W,H,C).length,0);});
test('highlighted mention is body, visible connector is reply, muted continuation stays reply',()=>{const p=blank();rect(p,65,91,95,25,[55,60,110]);for(let i=0;i<5;i++)rect(p,70+i*16,96,6,14,[170,185,250]);const mention=row('reply','@Alpha words',90,{bbox:box(90,65,310,30)});assert.equal(mentionChip(mention.bbox,p,W,H,C),true);const r=refineE41Rows([head('Alpha',40),mention,head('Beta',160)],p,W,H,C);assert.equal(r.find(x=>x.text===mention.text).kind,'body');assert.match(fmt(r),/@Alpha words/);assert.doesNotMatch(fmt(r),/ตอบกลับ/);const q=blank();rect(q,24,207,4,42,[72,72,78]);rect(q,24,207,38,4,[72,72,78]);for(let i=0;i<5;i++)rect(q,80+i*16,213,8,17,[50,190,100]);for(let i=0;i<6;i++)rect(q,66+i*12,247,5,16,[145,145,150]);const reply=row('header','@Alpha quoted',200,{bbox:box(200,65,260,35)}),cont=row('body','continued',245,{bbox:box(245,65,200,20)});assert.equal(replyRail(reply.bbox,q,W,H,C,24),true);const rr=refineE41Rows([reply,cont,head('Beta',273),row('body','answer',310)],q,W,H,C);assert.equal(rr[0].kind,'reply');assert.equal(rr[1].replyContinuation,true);assert.match(fmt(rr),/ตอบกลับ: @Alpha quoted\n> continued/);});
test('white bot header is a geometry candidate only, with separately bounded clock and badge',()=>{const p=blank();rect(p,16,102,32,40,[225,160,90]);for(let i=0;i<5;i++)rect(p,65+i*12,110,8,20);rect(p,131,108,40,24,[65,72,220]);for(let i=0;i<3;i++)rect(p,135+i*10,112,5,15);for(let i=0;i<12;i++)rect(p,183+i*9,114,5,13,[150,150,155]);const g=headerStrips([],p,W,H,C);assert.equal(g.length,1);assert.ok(g[0].nameROI.x1<180);assert.ok(g[0].clockROI.x0>175);assert.equal(g[0].nameROI.badge,true);});
test('forwarded label remains an observed body; no inferred source author',()=>{const p=blank();rect(p,66,75,4,95,[77,77,80]);const rows=refineE41Rows([head('Alpha',40),row('body','Forwarded',78,{bbox:box(78,95,220,24)}),row('body','quoted content',115,{bbox:box(115,95,290,24)})],p,W,H,C);assert.equal(rows[1].forwardedLabel,true);assert.equal(rows[2].forwarded,true);assert.match(fmt(rows),/\[Alpha\] - 10:03 PM\nForwarded\nquoted content/);});
test('isolated name reading removes a pixel-crop artifact without stripping a true numeric name',()=>{const p=blank();const a=head('garbage 02 | Sample',40,'10:03 PM',{layoutHeader:true,nameROI:box(40,65,180),nameEvidence:{isolated:true,native:'02 | Sample',scaled:'02 | Sample',full:'garbage 02 | Sample '+stamp(),nearby:'garbage 02 | Sample '+stamp()}});assert.equal(resolveNameEvidence([a],p,W,H)[0].nameResolution.speaker,'02 | Sample');});

test('E43 short sign survives a blank first pass using observed focused readings',()=>{
 const s=fmt([head('Alpha',20),row('body','',60,{shortVerified:true,recoveredBody:true,baseline:'?',candidate:''})]);assert.match(s,/\n\?$/);
 const t=fmt([head('Alpha',20),row('body','junk',60,{shortVerified:true,baseline:'?',candidate:'?'})]);assert.match(t,/\n\?$/);
});
test('E43 layout header OCR tail is not a second spoken line without body geometry',()=>{
 const s=fmt([row('header','Alpha '+stamp()+' OCRartifact',20,{layoutHeader:true,headerTailBox:box(20)}),row('body','actual words',60)]);
 assert.doesNotMatch(s,/OCRartifact/);assert.match(s,/actual words/);
});
test('E43 mention chip restores a row earlier classified graphic and remains body',()=>{
 const p=blank();rect(p,65,91,95,25,[55,60,110]);for(let i=0;i<5;i++)rect(p,70+i*16,96,6,14,[170,185,250]);
 const mention=row('graphic','@Alpha words',90,{bbox:box(90,65,310,30)}),r=refineE41Rows([head('Alpha',40),mention,head('Beta',160)],p,W,H,C);
 assert.equal(r[1].kind,'body');assert.equal(r[1].mention,true);assert.match(fmt(r),/@Alpha words/);assert.doesNotMatch(fmt(r),/ตอบกลับ/);
});
test('E43 observed clock alternate can be selected, no fabricated PM when absent',()=>{
 const a=head('Alpha',40,'10:02 PM'),b=head('Beta',100,'10:03 AM',{candidate:'Beta '+stamp('10:03 PM')}),c=head('Gamma',160,'10:04 PM');
 const r=resolveTimeline([a,b,c]);assert.equal(r[1].timestampResolution.time,'10:03 PM');
 assert.equal(resolveTimeline([a,head('Beta',100,'10:03 AM'),c])[1].timestampResolution.time,'10:03 AM');
});
test('E43 physical short-row crop ignores broad avatar-side OCR box',()=>{
 const p=blank();rect(p,15,100,22,22,[200,100,70]);rect(p,65,103,5,15);rect(p,75,103,5,15);
 const rows=refineE41Rows([head('Alpha',70),row('body','text',100,{bbox:box(100,0,300,24)})],p,W,H,C);
 assert.equal(rows[1].shortVerified,true);assert.ok(rows[1].textLeft>=60);assert.ok(rows[1].textRight<100);
});
