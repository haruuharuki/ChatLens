/** Only select an observed date/time pair. Sequence is a veto/selector, not
 * a generator of an AM/PM, a date, or a missing number. */
import {parseDiscordTimestamp} from './discord-timestamp.mjs?v=d1c';
const key=s=>s&&s.date&&s.time?s.date+'|'+s.time:null;
function parsed(raw,source){const s=parseDiscordTimestamp(String(raw??''),{allowBare24:true});return s?.date?{date:s.date,time:s.time,raw:s.raw,source}:null;}
function order(s){const d=Date.parse(s?.date?`${s.date} UTC`:'');const t=String(s?.time??'').match(/^(\d{1,2}):(\d{2}) ([AP]M)$/);return Number.isFinite(d)&&t?d+((+t[1]%12+(t[3]==='PM'?12:0))*60+ +t[2])*60000:null;}
export function timestampObservations(row){const e=row.nameEvidence??{},c=row.clockEvidence??{};return [[row.originalText??row.text,'initial'],[e.full,'full'],[e.nearby,'nearby'],[row.kind==='header'?row.baseline:'','baseline'],[row.kind==='header'?row.candidate:'','open-full'],[c.native,'clock-native'],[c.scaled,'clock-scaled']].map(([v,s])=>parsed(v,s)).filter(Boolean);}
function choices(obs){const m=new Map();for(const v of obs){const k=key(v);if(!k)continue;if(!m.has(k))m.set(k,{...v,sources:new Set()});m.get(k).sources.add(v.source);}return [...m.values()];}
function score(c){const s=c.sources;return (s.has('clock-native')?4:0)+(s.has('clock-scaled')?4:0)+(s.has('full')?2:0)+(s.has('nearby')?2:0)+(s.has('baseline')?1:0)+(s.has('open-full')?1:0);}
function strong(c){return c.sources.has('clock-native')&&c.sources.has('clock-scaled')||[...c.sources].some(x=>x.startsWith('clock-'))&&[...c.sources].some(x=>['full','nearby','baseline','open-full'].includes(x));}
export function resolveTimeline(rows){const out=rows.map(r=>({...r}));const heads=out.map((r,i)=>({r,i,obs:['header','mixed'].includes(r.kind)&&!r.mention?timestampObservations(r):[]})).filter(q=>q.obs.length);
 for(const q of heads){const opts=choices(q.obs).sort((a,b)=>score(b)-score(a));q.options=opts;q.initial=q.obs.find(v=>v.source==='initial')??q.obs[0];q.pick=q.initial;
  if(opts.length===1){q.pick=opts[0];q.reason='single-observed-timestamp';}
  else if(strong(opts[0])&&score(opts[0])>score(opts[1])){q.pick=opts[0];q.reason='isolated-clock-corroborated';}
 }
 // Evaluate complete observed alternatives against nearby independently
 // corroborated clocks. A bad immediate neighbor cannot poison all choices.
 function anchor(q){return q&&(q.options.length===1||q.reason==='isolated-clock-corroborated');}
 for(let i=0;i<heads.length;i++){
  const q=heads[i],a=heads[i-1],b=heads[i+1],v=order(q.pick),lo=order(a?.pick),hi=order(b?.pick);
  const bounded=lo!==null&&hi!==null&&lo<=hi,consistent=v!==null&&(lo===null||v>=lo)&&(hi===null||v<=hi);
  if(!consistent){
   const left=heads.slice(Math.max(0,i-4),i).reverse().find(anchor),right=heads.slice(i+1,i+5).find(anchor);
   const L=order(left?.pick),R=order(right?.pick);
   const min=bounded?lo:L,max=bounded?hi:R;
   if(min!==null&&max!==null&&min<=max){
    const ok=q.options.filter(c=>order(c)>=min&&order(c)<=max&&(score(c)>=2||left&&right&&left.pick.date===right.pick.date&&c.date===left.pick.date));
    if(ok.length===1){q.pick=ok[0];q.reason='observed-alternative-in-sequence';}
   }
  }
 }
 for(let i=0;i<heads.length;i++){
  const q=heads[i],lo=order(heads[i-1]?.pick),hi=order(heads[i+1]?.pick),z=order(q.pick),bad=z!==null&&(lo!==null&&z<lo||hi!==null&&z>hi);
  q.r.timestampResolution={date:q.pick.date,time:q.pick.time,reason:q.reason??'unresolved-clock-conflict',uncertain:bad||!q.reason&&q.options.length>1||q.reason==='observed-alternative-in-sequence'};q.r.timestampObservations=q.obs;
 }
 return out;
}
/** Overlapping image can contribute clock evidence only for the same proven
 * physical message. Prefer corroborated observed pair, never rewrite it. */
export function mergeObservedTimestamp(a,b){if(a.date===b.date&&a.time===b.time)return {date:a.date,time:a.time};
 if(!a.date||!a.time)return b.date&&b.time?{date:b.date,time:b.time}:{date:a.date,time:a.time};if(!b.date||!b.time)return {date:a.date,time:a.time};
 const opts=choices([...(a.timestampObservations??[]),...(b.timestampObservations??[])]).sort((x,y)=>score(y)-score(x));
 if(opts.length&&strong(opts[0])&&(!opts[1]||score(opts[0])>score(opts[1])))return {date:opts[0].date,time:opts[0].time};
 if(a.clockUncertain&&!b.clockUncertain)return {date:b.date,time:b.time};
 return {date:a.date,time:a.time,clockUncertain:true};
}

/** Reconcile the already observed full date/time pair after proven queue joins.
 * Do not infer AM/PM from neighbors, and do not bridge an unresolved seam. */
export function resolveQueueClocks(entries){
 const out=entries.map(e=>({...e}));let corrected=0,conflicts=0;
 const timed=e=>e&&!e.seamNote&&e.date&&e.time;
 const reliable=e=>timed(e)&&!e.clockUncertain;
 for(let i=0;i<out.length;i++){
  const e=out[i];if(!timed(e)||!e.clockUncertain)continue;
  let a=null,b=null;for(let j=i-1;j>=Math.max(0,i-5);j--){if(out[j].seamNote)break;if(reliable(out[j])){a=out[j];break;}}
  for(let j=i+1;j<Math.min(out.length,i+6);j++){if(out[j].seamNote)break;if(reliable(out[j])){b=out[j];break;}}
  const lo=order(a),hi=order(b),v=order(e);
  if(lo===null||hi===null||lo>hi||v===null||v>=lo&&v<=hi)continue;
  const opts=choices(e.timestampObservations??[]).filter(c=>order(c)>=lo&&order(c)<=hi&&score(c)>=1);
  if(opts.length===1){e.date=opts[0].date;e.time=opts[0].time;corrected++;}else conflicts++;
 }
 return {entries:out,corrected,conflicts};
}
