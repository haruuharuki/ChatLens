import {findViewportOverlap} from './queue-merge.mjs?v=e43';
// F1: preview only. Prefer the newer viewport in the entire overlap.
// No OCR text, hashes or source pixels are exported.
export function stitchPlan(a,b){
 const o=findViewportOverlap(a,b);
 if(!o)return {ok:false,reason:'unconfirmed-overlap'};
 if(o.shift<1||o.shift>=a.h||o.shift+b.h<a.h)return {ok:false,reason:'invalid-extent'};
 return {ok:true,shift:o.shift,overlap:a.h-o.shift,support:o.support,relativeSupport:o.relativeSupport};
}
