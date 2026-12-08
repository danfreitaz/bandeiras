const {Pool}=require('pg');
const fs=require('fs');const path=require('path');const {randomInt,createHash}=require('crypto');
const engine=require('../lib/engine');
const {BRASIL,catalogIdOf,flagAsset,catalogs}=require('../lib/catalogs');
const inspected=new Map();
function inspectFlag(catalogId,code,includeData=false){
  const asset=flagAsset(catalogId,code);
  if(!asset)return null;
  try{
    const filename=path.join(process.cwd(),'public',asset.path);
    const stat=fs.statSync(filename);
    const revision=stat.mtimeMs+':'+stat.size;
    if(!stat.isFile())throw Error('Arquivo inválido');
    const shouldVerify=catalogId===BRASIL&&inspected.get(code)!==revision;
    const data=includeData||shouldVerify?fs.readFileSync(filename):null;
    if(shouldVerify){
      const expected=catalogs[BRASIL].byCode.get(code).sha256;
      if(createHash('sha256').update(data).digest('hex')!==expected)throw Error('Checksum incorreto');
      inspected.set(code,revision);
    }
    return {data,...asset};
  }catch(err){
    console.error('Bandeiras: falha ao carregar ativo',catalogId,code,err.code||err.message);
    return null;
  }
}
function drawQuestionFlag({data,type,width,height,mask}){
  const scaledHeight=height*1000/width;
  const paths=mask.map(({d,fill='none',stroke,width=0})=>(
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`
  )).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${scaledHeight}"><image width="1000" height="${scaledHeight}" href="data:${type};base64,${data.toString('base64')}"/>${paths}</svg>`;
}
function checkActiveFlag(r,now){
  const q=r.phase==='question'?r.rounds[r.index]:null;
  if(q&&catalogIdOf(r)===BRASIL&&!inspectFlag(BRASIL,q.code))engine.skipMissingFlag(r,now);
}
let pool;
function db(){return pool ||= new Pool({connectionString:process.env.DATABASE_URL,max:4,idleTimeoutMillis:10000})}
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
let c;try{
const op=req.query.op||'list',code=String(req.query.code||'').toUpperCase(),b=req.body||{};let now=Date.now();
if(op==='list'){let {rows}=await db().query("SELECT state FROM bandeiras_rooms WHERE updated_at>now()-interval '24 hours' AND state->>'solo' IS DISTINCT FROM 'true' ORDER BY updated_at DESC LIMIT 100");return res.json(rows.map(({state:r})=>({code:r.code,catalogId:catalogIdOf(r),phase:r.phase,total:r.total,seconds:r.seconds,host:r.players.find(p=>p.id===r.host)?.name||'Operador',count:r.players.filter(p=>!p.left&&(r.phase!=='lobby'||now-p.seen<60000)).length})).filter(r=>r.count>0))}
if(op==='create'){
if(req.method!=='POST')engine.fail('Método inválido.',405);
for(let i=0;i<10;i++){let id=Array.from({length:4},()=>String.fromCharCode(65+randomInt(26))).join('');let {room,token}=engine.create(id,b.name,now,b.flagHistory,b.catalogId,b.solo===true);let result=await db().query('INSERT INTO bandeiras_rooms(code,state) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,room]);if(result.rowCount)return res.json({token,state:engine.view(room,room.players[0],now)})}engine.fail('Não foi possível criar sala.',503)}
if(!/^[A-Z]{4}$/.test(code))engine.fail('Código inválido.');
if(op==='flag'){
  const {rows}=await db().query("SELECT state FROM bandeiras_rooms WHERE code=$1 AND updated_at>now()-interval '24 hours'",[code]);
  const room=rows[0]?.state;
  const q=room?.rounds.find(q=>q.token===req.query.token);
  if(!q)engine.fail('Imagem não encontrada.',404);
  const flag=inspectFlag(q.catalogId??catalogIdOf(room),q.code,true);
  if(!flag)engine.fail('Imagem não encontrada.',404);
  if(flag.mask&&req.query.view!=='original'){
    res.setHeader('Content-Type','image/svg+xml');
    res.setHeader('Cache-Control','public, max-age=86400, immutable');
    return res.send(drawQuestionFlag(flag));
  }
  if(flag.mask&&!engine.canShowOriginal(room,q))engine.fail('Imagem não encontrada.',404);
  res.setHeader('Content-Type',flag.type);
  res.setHeader('Cache-Control','public, max-age=86400, immutable');
  return res.send(flag.data);
}
if(req.method!=='POST')engine.fail('Método inválido.',405);
c=await db().connect();await c.query('BEGIN');let {rows}=await c.query("SELECT state FROM bandeiras_rooms WHERE code=$1 AND updated_at>now()-interval '24 hours' FOR UPDATE",[code]);if(!rows.length)engine.fail('Sala não encontrada ou expirada.',404);let r=rows[0].state,p,token;const before=JSON.stringify(r);now=Date.now();
if(op==='join'){token=engine.join(r,b.name,now,b.flagHistory);p=r.players.at(-1)}else{let t=String(req.headers.authorization||'').replace(/^Bearer /,'');p=r.players.find(x=>!x.left&&x.hash===engine.hash(t));if(!p)engine.fail('Sessão inválida. Entre novamente.',401);if(now-p.seen>=4000)p.seen=now;checkActiveFlag(r,now);engine.action(r,p,op,b,now);checkActiveFlag(r,now)}
if(JSON.stringify(r)!==before){await c.query('UPDATE bandeiras_rooms SET state=$2,updated_at=now() WHERE code=$1',[code,r])}
await c.query('COMMIT');return res.json({...(token?{token}:{}),state:engine.view(r,p,now)})
}catch(e){if(c)await c.query('ROLLBACK').catch(()=>{});if(!e.status)console.error('Bandeiras API:',e.message);res.status(e.status||500).json({error:e.status?e.message:'Falha temporária. Tente novamente.'})}finally{if(c)c.release()}
};
