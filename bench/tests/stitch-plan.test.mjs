import test from 'node:test';import assert from 'node:assert/strict';import {stitchPlan} from '../stitch-plan.mjs';
const rows=Array.from({length:80},(_,i)=>[i+120,i*12347+17,i*777+31]);
const a={w:300,h:200,top:[],bottom:rows},b={w:300,h:200,top:rows.map(([y,x,z])=>[y-120,x,z]),bottom:[]};
test('F1 retains only unique prefix when overlap is verified',()=>{const p=stitchPlan(a,b);assert.equal(p.ok,true);assert.equal(p.shift,120);assert.equal(p.overlap,80);});
test('F1 does not discard rows without evidence',()=>{assert.equal(stitchPlan(a,{...b,top:[]}).ok,false);assert.equal(stitchPlan(a,{...b,w:301}).ok,false);});
