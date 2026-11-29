import test from 'node:test';
import assert from 'node:assert/strict';
import {viewportEvidence,findViewportOverlap,captureQueueEvidence,mergeQueueRecords} from '../queue-merge.mjs';
import {assembleTextTranscript} from '../text-transcript.mjs';
import {runImageQueue,formatQueueTranscript} from '../image-queue.mjs';
const w=300,h=400,shift=280,col={x:45};
function world(){const p=new Uint8Array(w*1000*4);p.fill(26);let seed=12345;for(let y=0;y<1000;y++){if(y%33<8)continue;for(let x=50;x<220;x++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;if(seed%11<3)p.fill(230,(y*w+x)*4,(y*w+x)*4+3);}}return p;}
const pixels=world();const view=(start)=>pixels.slice(start*w*4,(start+h)*w*4);
const evidence=start=>viewportEvidence(view(start),w,h,col);
const box=(y,x=45,x1=220)=>({x0:x,y0:y,x1,y1:y+22});
const line=(text,y,extra={})=>({text,box:box(y),paragraph:false,edge:false,side:false,...extra});
const entry=(speaker,time,lines,extra={})=>({speaker,time,date:'November 26, 2026',reply:null,body:lines.map(l=>l.text).join('\n'),lines,uncertain:false,...extra});
const done=(start,entries)=>({state:'done',text:'raw',records:{viewport:evidence(start),entries}});
const mark={dateMarker:'November 26, 2026'};
test('shift is supported by informative image rows, not OCR text',()=>{const a=findViewportOverlap(evidence(0),evidence(shift));assert.equal(a.shift,shift);assert.ok(a.support>=14);assert.equal(findViewportOverlap(evidence(0),evidence(550)),null);});
test('structured records contain source geometry and no raw image or canvas',()=>{
 const r=assembleTextTranscript([{kind:'header',bbox:box(20),text:'Alpha 11/26/26, 1:49 PM'},{kind:'body',bbox:box(55),text:'hello world'},{kind:'body',bbox:box(90),text:'next line',paragraphBefore:true}]);
 const e=captureQueueEvidence(r,[],view(0),w,h,col);assert.equal(e.entries[1].lines.length,2);assert.deepEqual(e.entries[1].headerBox,box(20));assert.equal(e.entries[1].lines[1].paragraph,true);assert.doesNotMatch(JSON.stringify(e),/canvas|pixels|filename/i);
});
test('clipped speaker and spurious isolated right edge: one message, observed name recovered',()=>{
 const a=entry('Alpha','1:49 PM',[line('cursedมาก',310),line('ง',340,{box:box(340,270,282),side:true})],{atBottom:true});
 const b=entry(null,'1:49 PM',[line('cursed มาก',30)],{atTop:true,uncertain:true});
 const c=entry('Beta','1:49 PM',[line('different',100)]);
 const r=mergeQueueRecords([done(0,[mark,a]),done(shift,[mark,b,c])]);assert.equal(r.overlaps,1);assert.equal(r.mergedMessages,1);assert.equal(r.text.match(/cursed มาก/g).length,1);assert.doesNotMatch(r.text,/\nง\n/);assert.match(r.text,/\[Alpha\] - 1:49 PM\ncursed มาก/);assert.match(r.text,/\[Beta\]/);
});
test('same visual overlap restores truncated line and following lines; no invented text',()=>{
 const a=entry('Alpha','1:53 PM',[line('ข้อความตัวอย่างยาวมากกว่าปกติเมื่:',320)],{atBottom:true,uncertain:true});
 const b=entry('Alpha','1:53 PM',[line('ข้อความตัวอย่างยาวมากกว่าปกติเมื่อ',40),line('หลายวันก่อน',75),line('จบแล้ว',110)],{atTop:true});
 const r=mergeQueueRecords([done(0,[mark,a]),done(shift,[mark,b])]);assert.equal(r.mergedMessages,1);assert.match(r.text,/เมื่อ\nหลายวันก่อน\nจบแล้ว/);assert.doesNotMatch(r.text,/เมื่:/);
});
test('same time or same text without visual overlap is never deduplicated',()=>{const a=entry('A','1:49 PM',[line('same words',310)]);const b=entry('A','1:49 PM',[line('same words',30)]);const r=mergeQueueRecords([done(0,[a]),done(550,[b])]);assert.equal(r.mergedMessages,0);assert.equal(r.text.match(/same words/g).length,2);assert.equal(r.unresolved,1);});
test('different confident authors or time veto visual merge',()=>{const a=entry('A','1:49 PM',[line('same words',310)]);for(const b of [entry('B','1:49 PM',[line('same words',30)]),entry('A','1:50 PM',[line('same words',30)])])assert.equal(mergeQueueRecords([done(0,[a]),done(shift,[b])]).mergedMessages,0);});
test('same minute but different body stays separate even when viewport matches',()=>{const a=entry('A','1:49 PM',[line('completely different words',310)]);const b=entry('A','1:49 PM',[line('another unrelated statement',30)]);assert.equal(mergeQueueRecords([done(0,[a]),done(shift,[b])]).mergedMessages,0);});
test('failed/partial images are explicit boundaries and never bridged',()=>{const a=entry('A','1:49 PM',[line('same words',310)]),b=entry('A','1:49 PM',[line('same words',30)]);const r=mergeQueueRecords([done(0,[a]),{state:'partial',text:'partial only'},done(shift,[b])]);assert.equal(r.mergedMessages,0);assert.match(r.text,/ผลบางส่วน/);assert.equal(r.text.match(/same words/g).length,2);});
test('exact name evidence can reuse a uniquely reliable observed spelling; conflicting names stay unchanged',()=>{const a=entry('Alpha','1:49 PM',[line('one',310)],{nameKey:'exact'});const b=entry('Alpba','1:50 PM',[line('two',30)],{nameKey:'exact',uncertain:true});const r=mergeQueueRecords([done(0,[a]),done(550,[b])]);assert.equal(r.nameLinks,1);assert.match(r.text,/\[Alpha\] - 1:50 PM/);assert.equal(b.speaker,'Alpba');const c=entry('Other','1:51 PM',[line('three',50)],{nameKey:'exact'});assert.equal(mergeQueueRecords([done(0,[a]),done(550,[b,c])]).nameLinks,0);});
test('queue passes structured results through before releasing image-local state',async()=>{const a=done(0,[entry('A','1:49 PM',[line('same words',310)])]),b=done(shift,[entry('A','1:49 PM',[line('same words',30)])]);const r=await runImageQueue([a,b],{read:async x=>x});assert.equal(formatQueueTranscript(r).match(/same words/g).length,1);});
test('E42 pixel overlap does not depend on an inferred text column',()=>{
 const a=viewportEvidence(view(0),w,h),b=viewportEvidence(view(shift),w,h,null);
 assert.equal(findViewportOverlap(a,b)?.shift,shift);
});
test('E42 short corrupted text with an aligned header uses the clean observation',()=>{
 const a=entry('Alpha','10:03 AM',[line('นั้นง่',335)],{headerBox:box(305),atBottom:true,clockUncertain:true});
 const b=entry('Alpha','10:03 PM',[line('นั่น',55)],{headerBox:box(25),atTop:true});
 const r=mergeQueueRecords([done(0,[a]),done(shift,[b])]);
 assert.equal(r.overlaps,1);assert.match(r.text,/10:03 PM\nนั่น$/);assert.equal(r.seams[0].reason,'aligned-physical-messages');
});
test('E42 separate edge-only orphan before the shared header cannot block an anchored seam',()=>{
 const a=entry('Alpha','1:49 PM',[line('previous complete',282),line('short continuation',306)],{headerBox:box(240),atBottom:true});
 const b=entry('Beta','1:50 PM',[line('shared short',365)],{headerBox:box(337),atBottom:true});
 const orphan=entry(null,null,[line('bad clip',0,{omitEdge:true,edge:true}),line('short continuation',26)],{atTop:true,uncertain:true,date:null});
 const next=entry('Beta','1:50 PM',[line('shared short',85)],{headerBox:box(57),atTop:true});
 const r=mergeQueueRecords([done(0,[a,b]),done(shift,[orphan,next])]);
 assert.equal(r.overlaps,1);assert.equal(r.mergedMessages,2);assert.equal(r.text.match(/short continuation/g).length,1);assert.doesNotMatch(r.text,/bad clip/);
});
test('E42 unmatched complete text before an anchor is retained with explicit unresolved seam',()=>{
 const a=entry('Alpha','1:49 PM',[line('shared',355)],{headerBox:box(325),atBottom:true});
 const unknown=entry(null,null,[line('unique readable',12)],{uncertain:true,date:null});
 const b=entry('Alpha','1:49 PM',[line('shared',75)],{headerBox:box(45),atTop:true});
 const r=mergeQueueRecords([done(0,[a]),done(shift,[unknown,b])]);
 assert.equal(r.overlaps,0);assert.equal(r.seams[0].reason,'unmatched-new-entry');assert.match(r.text,/unique readable/);
});
test('E42 separate explicitly occluded orphan in the overlap does not block a physical header',()=>{
 const a=entry('Alpha','1:49 PM',[line('shared',340)],{headerBox:box(310),atBottom:true});
 const junk=entry(null,null,[line('bad edge',370,{omitEdge:true,edge:true})],{uncertain:true,date:null});
 const b=entry('Alpha','1:49 PM',[line('shared',60),line('complete next',90)],{headerBox:box(30),atTop:true});
 const r=mergeQueueRecords([done(0,[a,junk]),done(shift,[b])]);assert.equal(r.overlaps,1);assert.equal(r.seams[0].omittedFragments,1);assert.match(r.text,/shared\ncomplete next/);assert.doesNotMatch(r.text,/bad edge/);
});
test('E42 diagnostic excludes text, name, raw hashes and image pixels',()=>{
 const a=entry('PrivateAlias','1:49 PM',[line('private words',355)],{headerBox:box(325),atBottom:true});
 const b=entry('DifferentAlias','1:49 PM',[line('private words',75)],{headerBox:box(45),atTop:true});
 const r=mergeQueueRecords([done(0,[a]),done(shift,[b])]);assert.equal(r.seams[0].reason,'conflicting-observed-names');
 assert.doesNotMatch(JSON.stringify(r.seams),/PrivateAlias|DifferentAlias|private words|"rows"|"strips"|hash|"pixels"/i);
});
test('E42 chain retains rebased earlier lines when shared message crosses two seams',()=>{
 const a=entry('Alpha','1:49 PM',[line('first',285),line('middle',320)],{headerBox:box(255),atBottom:true});
 const b=entry('Alpha','1:49 PM',[line('first',5),line('middle',40),line('later',325)],{atTop:true,atBottom:true});
 const c=entry(null,null,[line('later',45),line('last',88)],{atTop:true,uncertain:true,date:null});
 const r=mergeQueueRecords([done(0,[a]),done(shift,[b]),done(shift*2,[c])]);assert.equal(r.overlaps,2);assert.match(r.text,/first\nmiddle\nlater\nlast/);assert.equal(r.text.match(/later/g).length,1);
});
test('E42 contrast signatures corroborate a known offset, never create an offset alone',()=>{
 const a=view(0),b=view(shift); // fade only the overlapping top rows
 for(let y=0;y<75;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;for(let c=0;c<3;c++)b[i+c]=Math.round(b[i+c]*.38);}
 const o=findViewportOverlap(viewportEvidence(a,w,h),viewportEvidence(b,w,h));
 assert.equal(o?.shift,shift);assert.ok(o.relativeSupport>0);
 const bad=view(550);assert.equal(findViewportOverlap(viewportEvidence(a,w,h),viewportEvidence(bad,w,h)),null);
});
test('E42 no name resolution is uncertain rather than an implicitly trusted raw OCR name',()=>{
 const r=assembleTextTranscript([{kind:'header',bbox:box(20),text:'Alpha 11/26/26, 1:49 PM'},{kind:'body',bbox:box(55),text:'test body'}]);
 const c=captureQueueEvidence(r,[],view(0),w,h,col);assert.equal(c.entries[1].uncertain,true);assert.equal(c.entries[1].clockUncertain,true);
});
test('E42 distinct confident named messages in an overlap are not silently discarded',()=>{
 const a=entry('Alpha','1:49 PM',[line('shared',340)],{headerBox:box(310),atBottom:true});
 const missing=entry('Unique','1:50 PM',[line('keep me',370)],{headerBox:box(350)});
 const b=entry('Alpha','1:49 PM',[line('shared',60)],{headerBox:box(30),atTop:true});
 const r=mergeQueueRecords([done(0,[a,missing]),done(shift,[b])]);assert.equal(r.unresolved,1);assert.match(r.text,/keep me/);
});

test('E43 confirmed anchor is merged even when an unsupported orphan remains; no duplicate shared text',()=>{
 const a=entry('Alpha','1:49 PM',[line('earlier statement',287),line('retained ending',315)],{headerBox:box(250),atBottom:true});
 const b=entry('Beta','1:50 PM',[line('shared message',372)],{headerBox:box(343),atBottom:true});
 const orphan=entry(null,null,[line('different visible text',1),line('retained ending',35)],{date:null,uncertain:true,atTop:true});
 const c=entry('Beta','1:50 PM',[line('shared message',92)],{headerBox:box(63),atTop:true});
 const m=mergeQueueRecords([done(0,[a,b]),done(shift,[orphan,c])]);
 assert.equal(m.pixelOverlaps,1);assert.ok(m.mergedMessages>=1);assert.equal(m.text.match(/shared message/g).length,1);
 assert.equal(m.text.match(/retained ending/g).length,1);assert.match(m.text,/different visible text/);
});
test('E43 partial seam still merges a good anchor while preserving unmatched timed entry',()=>{
 const a=entry('Alpha','1:49 PM',[line('shared',340)],{headerBox:box(310),atBottom:true});
 const b=entry('Unique','1:50 PM',[line('keep me',370)],{headerBox:box(350)});
 const c=entry('Alpha','1:49 PM',[line('shared',60)],{headerBox:box(30),atTop:true});
 const m=mergeQueueRecords([done(0,[a,b]),done(shift,[c])]);
 assert.equal(m.pixelOverlaps,1);assert.equal(m.partialSeams,1);assert.equal(m.mergedMessages,1);assert.equal(m.text.match(/\nshared\b/g).length,1);assert.match(m.text,/keep me/);assert.match(m.text,/รวมเฉพาะส่วนที่ยืนยันได้/);
});
test('E43 raw observed alternate body corroborates a same-position OCR mismatch',()=>{
 const a=entry('Alpha','1:49 PM',[line('bad recognition',310,{observations:['intact text']})],{atBottom:true});
 const b=entry('Alpha','1:49 PM',[line('intact text',30)],{atTop:true});
 const m=mergeQueueRecords([done(0,[a]),done(shift,[b])]);assert.equal(m.overlaps,1);assert.match(m.text,/intact text$/);assert.doesNotMatch(m.text,/bad recognition/);
 const n=mergeQueueRecords([done(0,[a]),done(550,[b])]);assert.equal(n.overlaps,0);
});
test('E43 physical header plus same observed clock and independent name reading anchors missing body',()=>{
 const a=entry('junk Alpha','1:49 PM',[],{headerBox:box(310),uncertain:true,atBottom:true,nameObservations:[{name:'Alpha',source:'native'}]});
 const b=entry('Alpha','1:49 PM',[line('complete body',60)],{headerBox:box(30),atTop:true});
 const m=mergeQueueRecords([done(0,[a]),done(shift,[b])]);assert.equal(m.overlaps,1);assert.match(m.text,/\[Alpha\] - 1:49 PM\ncomplete body/);
});
test('E43 matching short text without physical overlap does not merge',()=>{
 const a=entry('Alpha','1:49 PM',[line('OK',310)]),b=entry('Alpha','1:49 PM',[line('OK',30)]);
 const m=mergeQueueRecords([done(0,[a]),done(550,[b])]);assert.equal(m.pixelOverlaps,0);assert.equal(m.text.match(/\nOK/g).length,2);
});
