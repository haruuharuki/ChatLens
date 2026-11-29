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
 for(let i=0;i<heads.length;i++){const q=heads[i],a=heads[i-1],b=heads[i+1],v=order(q.pick),lo=order(a?.pick),hi=order(b?.pick);
  const bounded=lo!==null&&hi!==null&&lo<=hi,consistent=v!==null&&(lo===null||v>=lo)&&(hi===null||v<=hi);
  if(!consistent&&bounded){const ok=q.options.filter(c=>order(c)>=lo&&order(c)<=hi&&score(c)>=2);if(ok.length===1){q.pick=ok[0];q.reason='observed-alternative-in-sequence';}}
  const z=order(q.pick),bad=z!==null&&(lo!==null&&z<lo||hi!==null&&z>hi);
  q.r.timestampResolution={date:q.pick.date,time:q.pick.time,reason:q.reason??'unresolved-clock-conflict',uncertain:bad||!q.reason&&q.options.length>1};q.r.timestampObservations=q.obs;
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
