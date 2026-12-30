'use strict';
const p=require('./platform.cjs'),db=p.open();
const [action,arg]=process.argv.slice(2);
if(action==='create')console.log(JSON.stringify(p.create(db,arg||'free')));
else if(action==='revoke'&&arg){console.log(JSON.stringify({revoked:db.prepare('UPDATE keys SET revoked=1 WHERE id=?').run(arg).changes===1}));}
else if(action==='list')console.log(JSON.stringify(db.prepare('SELECT id,plan,revoked FROM keys').all()));
else{console.error('Usage: node api/keys.cjs create free|starter|developer|scale, list, or revoke ID');process.exitCode=1;}
db.close();
