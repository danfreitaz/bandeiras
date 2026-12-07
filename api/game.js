const {Pool}=require('pg');
const fs=require('fs');const path=require('path');const {randomInt}=require('crypto');
const engine=require('../lib/engine');
let pool;
function db(){return pool ||= new Pool({connectionString:process.env.DATABASE_URL,max:4,idleTimeoutMillis:10000})}
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
let c;try{
const op=req.query.op||'list',code=String(req.query.code||'').toUpperCase(),b=req.body||{};let now=Date.now();
if(op==='list'){let {rows}=await db().query("SELECT state FROM bandeiras_rooms WHERE updated_at>now()-interval '24 hours' ORDER BY updated_at DESC LIMIT 100");return res.json(rows.map(({state:r})=>({code:r.code,phase:r.phase,total:r.total,seconds:r.seconds,host:r.players.find(p=>p.id===r.host)?.name||'Operador',count:r.players.filter(p=>!p.left&&(r.phase!=='lobby'||now-p.seen<60000)).length})).filter(r=>r.count>0))}
if(op==='create'){
if(req.method!=='POST')engine.fail('Método inválido.',405);
for(let i=0;i<10;i++){let id=Array.from({length:4},()=>String.fromCharCode(65+randomInt(26))).join('');let {room,token}=engine.create(id,b.name,now,b.flagHistory);let result=await db().query('INSERT INTO bandeiras_rooms(code,state) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,room]);if(result.rowCount)return res.json({token,state:engine.view(room,room.players[0],now)})}engine.fail('Não foi possível criar sala.',503)}
if(!/^[A-Z]{4}$/.test(code))engine.fail('Código inválido.');
if(op==='flag'){let {rows}=await db().query('SELECT state FROM bandeiras_rooms WHERE code=$1',[code]);let q=rows[0]?.state?.rounds.find(q=>q.token===req.query.token);if(!q)engine.fail('Imagem não encontrada.',404);let filename=path.join(process.cwd(),'public','flags',q.code.toLowerCase()+'.svg');res.setHeader('Content-Type','image/svg+xml');res.setHeader('Cache-Control','public, max-age=86400, immutable');return res.send(fs.readFileSync(filename))}
if(req.method!=='POST')engine.fail('Método inválido.',405);
c=await db().connect();await c.query('BEGIN');let {rows}=await c.query("SELECT state FROM bandeiras_rooms WHERE code=$1 AND updated_at>now()-interval '24 hours' FOR UPDATE",[code]);if(!rows.length)engine.fail('Sala não encontrada ou expirada.',404);let r=rows[0].state,p,token;const before=JSON.stringify(r);now=Date.now();
if(op==='join'){token=engine.join(r,b.name,now,b.flagHistory);p=r.players.at(-1)}else{let t=String(req.headers.authorization||'').replace(/^Bearer /,'');p=r.players.find(x=>!x.left&&x.hash===engine.hash(t));if(!p)engine.fail('Sessão inválida. Entre novamente.',401);if(now-p.seen>=4000)p.seen=now;engine.action(r,p,op,b,now)}
if(JSON.stringify(r)!==before){await c.query('UPDATE bandeiras_rooms SET state=$2,updated_at=now() WHERE code=$1',[code,r])}
await c.query('COMMIT');return res.json({...(token?{token}:{}),state:engine.view(r,p,now)})
}catch(e){if(c)await c.query('ROLLBACK').catch(()=>{});if(!e.status)console.error('Bandeiras API:',e.message);res.status(e.status||500).json({error:e.status?e.message:'Falha temporária. Tente novamente.'})}finally{if(c)c.release()}
};
