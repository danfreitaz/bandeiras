const {randomUUID,randomBytes,randomInt,createHash}=require('crypto');
const {WORLD,BRASIL,catalogs,catalogIdOf,flagAsset}=require('./catalogs');
const POINTS=[0,50,30,20,15,10,5], LEGACY_POINTS=[0,60,30,20,15,12,10], TIMES=[5,10,15,20,30,null];
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){let j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const hash=t=>createHash('sha256').update(t).digest('hex');
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
function nameOf(raw){let n=String(raw??'').trim();if(n.length<2||n.length>24)fail('Informe um nome de 2 a 24 caracteres.');return n}
function player(name,now,history=[],catalogId=WORLD){let token=randomBytes(32).toString('hex');return {token,p:{id:randomUUID(),name:nameOf(name),hash:hash(token),seen:now,score:0,correct:0,wrong:0,missed:0,solo:0,left:false,history:normalizeHistory(history,catalogId)}}}
function create(code,name,now,history=[],catalogId=WORLD,solo=false){
  if(!Object.hasOwn(catalogs,catalogId))fail('Catálogo inválido.');
  const {p,token}=player(name,now,solo||catalogId===WORLD?history:[],catalogId);
  return {token,room:{code,catalogId,solo,host:p.id,players:[p],phase:'lobby',total:20,seconds:15,index:0,version:0,updated:now,rounds:[]}};
}
function join(r,name,now,history=[]){if(r.solo)fail('Esta partida é individual.',404);if(r.phase!=='lobby')fail('A partida já começou.',409);r.players=r.players.filter(p=>!p.left&&now-p.seen<60000);if(r.players.length>=6)fail('Sala cheia.',409);const catalogId=catalogIdOf(r);let {p,token}=player(name,now,catalogId===WORLD?history:[],catalogId);if(r.players.some(x=>x.name.toLowerCase()===p.name.toLowerCase()))fail('Esse nome já está em uso.');r.players.push(p);if(!r.players.some(x=>x.id===r.host))r.host=p.id;r.version++;return token}
function distractorsFor(code,catalogId){
  const catalog=catalogs[catalogId];
  const ranked=catalog.similarity[code];
  if(catalogId===BRASIL){
    const chosen=[];
    const pool=[...ranked.slice(0,2),...shuffle(ranked.slice(2,6)),...ranked.slice(6),...shuffle(catalog.entries.map(entry=>entry.code))];
    const excluded=new Set([code,...catalog.byCode.get(code).nearIdenticalFlags]);
    for(const id of pool){
      if(excluded.has(id))continue;
      const entry=catalog.byCode.get(id);
      chosen.push(entry);
      if(chosen.length===3)return chosen;
      excluded.add(id);
      for(const near of entry.nearIdenticalFlags)excluded.add(near);
    }
    throw Error('Alternativas insuficientes para '+code);
  }
  return [...ranked.slice(0,2),shuffle(ranked.slice(2,6))[0]].map(id=>catalog.byCode.get(id));
}
function normalizeHistory(history,catalogId){
  if(!Array.isArray(history))return [];
  const {byCode,historyLimit}=catalogs[catalogId];
  return [...new Set(history.slice(-historyLimit).reverse().filter(code=>typeof code==='string'&&byCode.has(code)))].reverse();
}
function remember(history,code,catalogId){
  return [...normalizeHistory(history,catalogId).filter(x=>x!==code),code].slice(-catalogs[catalogId].historyLimit);
}
function historyFor(r,p){
  const catalogId=catalogIdOf(r);
  if(Array.isArray(p.history))return normalizeHistory(p.history,catalogId);
  // Rooms begun before history tracking can recover flags already revealed.
  return r.rounds.filter(q=>!q.skipped&&Object.hasOwn(q.awards||{},p.id)).reduce((h,q)=>remember(h,q.code,catalogId),[]);
}
function rankedEntries(catalogId,histories){
  const recent=histories.map(h=>new Map(normalizeHistory(h,catalogId).map((c,i)=>[c,i+1])));
  const priority=code=>recent.reduce(([count,age],h)=>h.has(code)?[count+1,age+h.get(code)]:[count,age],[0,0]);
  return shuffle(catalogs[catalogId].entries).map(entry=>({entry,priority:priority(entry.code)}))
    .sort((a,b)=>a.priority[0]-b.priority[0]||a.priority[1]-b.priority[1]);
}
function chooseCities(ranked,total){
  const regions = new Map([...Map.groupBy(ranked, ({entry})=>entry.region)]
    .map(([region,candidates])=>[region,{size:candidates.length,candidates}]));
  const counts = new Map(shuffle([...regions.keys()]).map(region=>[region,0]));
  const targets = {easy:.30,medium:.50,hard:.20};
  const played = {easy:0,medium:0,hard:0};
  const deck = [];
  while(deck.length<total && counts.size){
    // Cover every region once and then allocate by its share of the catalog.
    const [region,n] = [...counts].sort(([a,na],[b,nb])=>
      Number(na>0)-Number(nb>0) || (na+.5)/regions.get(a).size-(nb+.5)/regions.get(b).size)[0];
    const group=regions.get(region);
    const next=group.candidates[0];
    const desired=Object.keys(targets).sort((a,b)=>
      targets[b]*(deck.length+1)-played[b]-(targets[a]*(deck.length+1)-played[a]));
    const candidate=desired.map(level=>group.candidates.find(c=>c.priority[0]===next.priority[0]&&c.entry.difficulty===level)).find(Boolean) || next;
    deck.push(candidate.entry);
    played[candidate.entry.difficulty]++;
    group.candidates.splice(group.candidates.indexOf(candidate),1);
    if(group.candidates.length)counts.set(region,n+1);
    else counts.delete(region);
  }
  return shuffle(deck);
}
function questions(total,histories=[],catalogId=WORLD){
  const ranked=rankedEntries(catalogId,histories);
  const deck=catalogId===BRASIL?chooseCities(ranked,total):ranked.slice(0,total).map(x=>x.entry);
  return deck.map(c=>{
    const distractors=distractorsFor(c.code,catalogId);
    const choices=shuffle([c,...distractors]).map(d=>({id:randomUUID(),label:d.label??d.name,code:d.code,catalogId}));
    return {id:randomUUID(),token:randomUUID(),catalogId,code:c.code,choices,correct:choices.find(x=>x.code===c.code).id,votes:{},awards:{}};
  });
}
function begin(r,now){r.phase='question';r.started=now;r.ends=r.seconds===null?null:now+r.seconds*1000;r.version++}
function reveal(r,now){let q=r.rounds[r.index],correct=r.players.filter(p=>q.votes[p.id]===q.correct),award=(r.scoringVersion===2?POINTS:LEGACY_POINTS)[correct.length]||0;for(let p of r.players){if(!p.left)p.history=remember(historyFor(r,p),q.code,catalogIdOf(r));let vote=q.votes[p.id];let pts=vote===q.correct?award:0;q.awards[p.id]=pts;p.score+=pts;if(pts){p.correct++;if(correct.length===1)p.solo++}else if(vote)p.wrong++;else p.missed++}r.phase='reveal';r.started=now;r.ends=now+5000;r.version++}
function next(r,now){if(r.index+1>=r.total){r.phase='finished';r.started=now;r.ends=null;r.version++}else{r.index++;begin(r,now)}}
function reconcile(r,now){let live=r.players.filter(p=>!p.left&&now-p.seen<=15000);if(!live.some(p=>p.id===r.host)&&live.length){r.host=live[0].id;r.version++}if(r.phase==='question'&&live.length){let q=r.rounds[r.index];if((r.ends!==null&&now>=r.ends)||((r.ends===null||r.players.length===1)&&live.every(p=>q.votes[p.id])))reveal(r,now)}else if(r.phase==='reveal'&&live.length&&now>=r.ends)next(r,now)}
function action(r,p,op,b,now){reconcile(r,now);const host=()=>{if(p.id!==r.host)fail('Apenas o anfitrião pode fazer isso.',403)};if(op==='state')return;
if(op==='settings'){host();if(r.phase!=='lobby')fail('Partida em andamento.');if(!Number.isInteger(b.total)||b.total<10||b.total>50||!TIMES.includes(b.seconds))fail('Configuração inválida.');r.total=b.total;r.seconds=b.seconds;r.version++}
else if(op==='start'){host();if(r.phase!=='lobby')fail('Partida já iniciada.');r.players=r.players.filter(p=>!p.left&&now-p.seen<=60000);r.players.forEach(p=>Object.assign(p,{score:0,correct:0,wrong:0,missed:0,solo:0}));r.players.forEach(p=>p.history=historyFor(r,p));r.scoringVersion=2;r.rounds=questions(r.total,r.players.map(p=>p.history),catalogIdOf(r));r.index=0;begin(r,now)}
else if(op==='vote'){let q=r.rounds[r.index];if(r.phase!=='question'||b.roundId!==q?.id)fail('Rodada encerrada.',409);if(!q.choices.some(c=>c.id===b.choiceId))fail('Alternativa inválida.');if(q.votes[p.id]!==b.choiceId){q.votes[p.id]=b.choiceId;r.version++}reconcile(r,now)}
else if(op==='skip'){if(r.phase==='reveal'&&b.roundId===r.rounds[r.index].id&&now-r.started>=2000)next(r,now)}
else if(op==='leave'){p.left=true;p.seen=0;r.version++;if(r.phase==='lobby')r.players=r.players.filter(x=>x.id!==p.id);reconcile(r,now)}
else if(op==='rematch'){host();if(r.phase!=='finished')fail('Partida ainda não terminou.');r.players=r.players.filter(x=>!x.left&&now-x.seen<=60000);r.players.forEach(x=>Object.assign(x,{score:0,correct:0,wrong:0,missed:0,solo:0}));r.players.forEach(p=>p.history=historyFor(r,p));r.phase='lobby';r.rounds=[];r.index=0;r.ends=null;r.version++}
else fail('Ação inválida.');
}
function skipMissingFlag(r,now){
  if(r.phase!=='question')return;
  const q=r.rounds[r.index];
  q.skipped=true;
  q.votes={};
  r.phase='reveal';
  r.started=now;
  r.ends=now+5000;
  r.version++;
}
function flagUrl(r,q,revealed=false){
  const url='/api/game?op=flag&code='+r.code+'&token='+q.token;
  if(!flagAsset(catalogIdOf(r),q.code)?.mask)return url;
  return url+(revealed?'&view=original':'&view=question');
}
function canShowOriginal(r,q){
  const index=r.rounds.indexOf(q);
  return index>=0&&(index<r.index||(index===r.index&&(r.phase==='reveal'||r.phase==='finished')));
}
function view(r,p,now){let q=r.rounds[r.index],catalogId=catalogIdOf(r),show=r.phase==='reveal'||r.phase==='finished';const city=show&&q&&!q.skipped&&catalogId===BRASIL?catalogs[BRASIL].byCode.get(q.code):null;return {code:r.code,catalogId,solo:!!r.solo,host:r.host,me:p.id,phase:r.phase,total:r.total,seconds:r.seconds,index:r.index,...(r.phase==='finished'?{played:r.rounds.filter(round=>!round.skipped).length}:{}),version:r.version,serverTime:now,flagHistory:historyFor(r,p),started:r.started,ends:r.ends,players:r.players.map(({id,name,score,correct,wrong,missed,solo,seen,left})=>({id,name,score,correct,wrong,missed,solo,online:!left&&now-seen<=15000})),round:q?{id:q.id,flagUrl:flagUrl(r,q,show),choices:q.choices.map(({id,label})=>({id,label})),myVote:q.votes[p.id]||null,...(r.phase==='reveal'&&r.rounds[r.index+1]?{nextFlagUrl:flagUrl(r,r.rounds[r.index+1])}:{}),voteCount:Object.keys(q.votes).length,...(show?{skipped:!!q.skipped,correct:q.skipped?null:q.correct,votes:q.votes,awards:q.awards,...(city?{city:{name:city.name,uf:city.uf,region:city.region,sourcePage:city.sourcePage,ibgeId:city.ibgeId}}:{})}:{})}:null}}
module.exports={create,join,action,view,reconcile,skipMissingFlag,canShowOriginal,hash,questions,fail,POINTS};

