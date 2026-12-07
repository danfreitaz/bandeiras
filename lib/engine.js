const {randomUUID,randomBytes,randomInt,createHash}=require('crypto');
const countries=require('./countries.json');
const POINTS=[0,50,30,20,15,10,5], LEGACY_POINTS=[0,60,30,20,15,12,10], TIMES=[5,10,15,20,30,null];
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){let j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const hash=t=>createHash('sha256').update(t).digest('hex');
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
function nameOf(raw){let n=String(raw??'').trim();if(n.length<2||n.length>24)fail('Informe um nome de 2 a 24 caracteres.');return n}
function player(name,now,history=[]){let token=randomBytes(32).toString('hex');return {token,p:{id:randomUUID(),name:nameOf(name),hash:hash(token),seen:now,score:0,correct:0,wrong:0,missed:0,solo:0,left:false,history:normalizeHistory(history)}}}
function create(code,name,now,history=[]){let {p,token}=player(name,now,history);return {token,room:{code,host:p.id,players:[p],phase:'lobby',total:20,seconds:15,index:0,version:0,updated:now,rounds:[]}}}
function join(r,name,now,history=[]){if(r.phase!=='lobby')fail('A partida já começou.',409);r.players=r.players.filter(p=>!p.left&&now-p.seen<60000);if(r.players.length>=6)fail('Sala cheia.',409);let {p,token}=player(name,now,history);if(r.players.some(x=>x.name.toLowerCase()===p.name.toLowerCase()))fail('Esse nome já está em uso.');r.players.push(p);if(!r.players.some(x=>x.id===r.host))r.host=p.id;r.version++;return token}
const similarity=require('./flag-similarity.json');
const byCode=new Map(countries.map(c=>[c.code,c]));
function distractorsFor(code){
  const ranked=similarity[code];
  // Two strongest visual lookalikes, plus a varying alternative from the next four.
  return [...ranked.slice(0,2),shuffle(ranked.slice(2,6))[0]].map(id=>byCode.get(id));
}
function normalizeHistory(history){
  if(!Array.isArray(history))return [];
  return [...new Set(history.slice(-195).reverse().filter(code=>typeof code==='string'&&byCode.has(code)))].reverse();
}
function remember(history,code){return [...normalizeHistory(history).filter(x=>x!==code),code].slice(-195)}
function historyFor(r,p){
  if(Array.isArray(p.history))return normalizeHistory(p.history);
  // Rooms begun before the update can recover flags already revealed.
  return r.rounds.filter(q=>Object.hasOwn(q.awards||{},p.id)).reduce((h,q)=>remember(h,q.code),[]);
}
function chooseCountries(total,histories=[]){
  const recent=histories.map(h=>new Map(normalizeHistory(h).map((c,i)=>[c,i+1])));
  const priority=code=>recent.reduce(([count,age],h)=>h.has(code)?[count+1,age+h.get(code)]:[count,age],[0,0]);
  return shuffle(countries).map(c=>({c,priority:priority(c.code)}))
    .sort((a,b)=>a.priority[0]-b.priority[0]||a.priority[1]-b.priority[1])
    .slice(0,total).map(x=>x.c);
}
function questions(total,histories=[]){return chooseCountries(total,histories).map(c=>{let distractors=distractorsFor(c.code);let choices=shuffle([c,...distractors]).map(d=>({id:randomUUID(),label:d.name,code:d.code}));return {id:randomUUID(),token:randomUUID(),code:c.code,choices,correct:choices.find(x=>x.code===c.code).id,votes:{},awards:{}}})}
function begin(r,now){r.phase='question';r.started=now;r.ends=r.seconds===null?null:now+r.seconds*1000;r.version++}
function reveal(r,now){let q=r.rounds[r.index],correct=r.players.filter(p=>q.votes[p.id]===q.correct),award=(r.scoringVersion===2?POINTS:LEGACY_POINTS)[correct.length]||0;for(let p of r.players){if(!p.left)p.history=remember(historyFor(r,p),q.code);let vote=q.votes[p.id];let pts=vote===q.correct?award:0;q.awards[p.id]=pts;p.score+=pts;if(pts){p.correct++;if(correct.length===1)p.solo++}else if(vote)p.wrong++;else p.missed++}r.phase='reveal';r.started=now;r.ends=now+5000;r.version++}
function next(r,now){if(r.index+1>=r.total){r.phase='finished';r.started=now;r.ends=null;r.version++}else{r.index++;begin(r,now)}}
function reconcile(r,now){let live=r.players.filter(p=>!p.left&&now-p.seen<=15000);if(!live.some(p=>p.id===r.host)&&live.length){r.host=live[0].id;r.version++}if(r.phase==='question'&&live.length){let q=r.rounds[r.index];if((r.ends!==null&&now>=r.ends)||((r.ends===null||r.players.length===1)&&live.every(p=>q.votes[p.id])))reveal(r,now)}else if(r.phase==='reveal'&&live.length&&now>=r.ends)next(r,now)}
function action(r,p,op,b,now){reconcile(r,now);const host=()=>{if(p.id!==r.host)fail('Apenas o anfitrião pode fazer isso.',403)};if(op==='state')return;
if(op==='settings'){host();if(r.phase!=='lobby')fail('Partida em andamento.');if(!Number.isInteger(b.total)||b.total<10||b.total>50||!TIMES.includes(b.seconds))fail('Configuração inválida.');r.total=b.total;r.seconds=b.seconds;r.version++}
else if(op==='start'){host();if(r.phase!=='lobby')fail('Partida já iniciada.');r.players=r.players.filter(p=>!p.left&&now-p.seen<=60000);r.players.forEach(p=>Object.assign(p,{score:0,correct:0,wrong:0,missed:0,solo:0}));r.players.forEach(p=>p.history=historyFor(r,p));r.scoringVersion=2;r.rounds=questions(r.total,r.players.map(p=>p.history));r.index=0;begin(r,now)}
else if(op==='vote'){let q=r.rounds[r.index];if(r.phase!=='question'||b.roundId!==q?.id)fail('Rodada encerrada.',409);if(!q.choices.some(c=>c.id===b.choiceId))fail('Alternativa inválida.');if(q.votes[p.id]!==b.choiceId){q.votes[p.id]=b.choiceId;r.version++}reconcile(r,now)}
else if(op==='skip'){if(r.phase==='reveal'&&b.roundId===r.rounds[r.index].id&&now-r.started>=2000)next(r,now)}
else if(op==='leave'){p.left=true;p.seen=0;r.version++;if(r.phase==='lobby')r.players=r.players.filter(x=>x.id!==p.id);reconcile(r,now)}
else if(op==='rematch'){host();if(r.phase!=='finished')fail('Partida ainda não terminou.');r.players=r.players.filter(x=>!x.left&&now-x.seen<=60000);r.players.forEach(x=>Object.assign(x,{score:0,correct:0,wrong:0,missed:0,solo:0}));r.players.forEach(p=>p.history=historyFor(r,p));r.phase='lobby';r.rounds=[];r.index=0;r.ends=null;r.version++}
else fail('Ação inválida.');
}
function view(r,p,now){let q=r.rounds[r.index],show=r.phase==='reveal'||r.phase==='finished';return {code:r.code,host:r.host,me:p.id,phase:r.phase,total:r.total,seconds:r.seconds,index:r.index,version:r.version,serverTime:now,flagHistory:historyFor(r,p),started:r.started,ends:r.ends,players:r.players.map(({id,name,score,correct,wrong,missed,solo,seen,left})=>({id,name,score,correct,wrong,missed,solo,online:!left&&now-seen<=15000})),round:q?{id:q.id,flagUrl:'/api/game?op=flag&code='+r.code+'&token='+q.token,choices:q.choices.map(({id,label})=>({id,label})),myVote:q.votes[p.id]||null,voteCount:Object.keys(q.votes).length,...(show?{correct:q.correct,votes:q.votes,awards:q.awards}:{})}:null}}
module.exports={create,join,action,view,reconcile,hash,questions,fail,POINTS};

