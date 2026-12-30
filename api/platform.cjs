'use strict';
const {DatabaseSync}=require('node:sqlite'), {createHash,randomBytes}=require('node:crypto'), fs=require('node:fs'), path=require('node:path');
const dir=path.resolve(process.env.BOLTZ_API_DATA||'api-data');
const plans=Object.freeze({free:{sttSeconds:900,ttsChars:5000,rpm:10},starter:{sttSeconds:9000,ttsChars:20000,rpm:20},developer:{sttSeconds:30000,ttsChars:60000,rpm:40},scale:{sttSeconds:90000,ttsChars:150000,rpm:60}});
const hash=k=>createHash('sha256').update(k).digest('hex');
function open(){
 process.umask(0o077);
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const db=new DatabaseSync(path.join(dir,'usage.sqlite'),{timeout:5000});
 db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS keys(id TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, plan TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS usage(id TEXT, month TEXT, stt INTEGER NOT NULL DEFAULT 0, tts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(id,month)); CREATE TABLE IF NOT EXISTS rates(id TEXT PRIMARY KEY, minute INTEGER, count INTEGER);');
 return db;
}
const month=()=>new Date().toISOString().slice(0,7);
function create(db,plan){if(!Object.hasOwn(plans,plan))throw Error('Unknown plan');const id=randomBytes(8).toString('hex'),key='bz_'+randomBytes(32).toString('hex');db.prepare('INSERT INTO keys(id,digest,plan) VALUES(?,?,?)').run(id,hash(key),plan);return{id,key,plan};}
function lookup(db,k){return /^bz_[0-9a-f]{64}$/.test(k||'')&&db.prepare('SELECT id,plan FROM keys WHERE digest=? AND revoked=0').get(hash(k));}
function usage(db,k,m=month()){const u=db.prepare('SELECT stt,tts FROM usage WHERE id=? AND month=?').get(k.id,m)||{stt:0,tts:0};return {month:m,plan:k.plan,used:{sttSeconds:u.stt,ttsChars:u.tts},limits:plans[k.plan]};}
function atomic(db,fn){db.exec('BEGIN IMMEDIATE');try{const t=fn();db.exec('COMMIT');return t;}catch(e){db.exec('ROLLBACK');throw e;}}
function rate(db,k){return atomic(db,()=>{const now=Math.floor(Date.now()/60000),r=db.prepare('SELECT minute,count FROM rates WHERE id=?').get(k.id);let n=r?.minute===now?r.count:0;if(n>=plans[k.plan].rpm)return false;db.prepare('INSERT INTO rates VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET minute=excluded.minute,count=excluded.count').run(k.id,now,n+1);return true;});}
function reserve(db,k,type,amount){const m=month();return atomic(db,()=>{if(!db.prepare('SELECT 1 FROM keys WHERE id=? AND revoked=0').get(k.id))return null;const u=usage(db,k,m),field=type==='stt'?'sttSeconds':'ttsChars';if(u.used[field]+amount>u.limits[field])return null;db.prepare('INSERT INTO usage(id,month,stt,tts) VALUES(?,?,?,?) ON CONFLICT(id,month) DO UPDATE SET stt=stt+excluded.stt,tts=tts+excluded.tts').run(k.id,m,type==='stt'?amount:0,type==='tts'?amount:0);return m;});}
function refund(db,k,type,amount,m){db.prepare('UPDATE usage SET stt=MAX(0,stt-?),tts=MAX(0,tts-?) WHERE id=? AND month=?').run(type==='stt'?amount:0,type==='tts'?amount:0,k.id,m);}
module.exports={open,plans,create,lookup,usage,rate,reserve,refund};
