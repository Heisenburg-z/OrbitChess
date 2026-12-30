// Operator-only CLI. No public moderation endpoints or shared web admin secret.
'use strict';
const {DatabaseSync}=require('node:sqlite');
const {moderation}=require('./moderation.cjs');
const filename=process.env.ORBIT_ACCOUNTS_DB;
if(!filename)throw new Error('ORBIT_ACCOUNTS_DB must point at the account database.');
const db=new DatabaseSync(filename);
try{
 db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
 moderation(db).cleanup(true);
 const [command,value,hours]=process.argv.slice(2);
 const query=`SELECT r.id,r.game_id,a.handle AS reporter,b.handle AS accused,r.reason,r.created,r.resolved FROM chat_reports r JOIN accounts a ON a.id=r.reporter JOIN accounts b ON b.id=r.accused`;
 if(command==='list')console.log(JSON.stringify(db.prepare(query+' WHERE r.resolved IS NULL ORDER BY r.created LIMIT 100').all(),null,2));
 else if(command==='show'){
   const row=db.prepare(query+' WHERE r.id=?').get(value);
   if(!row)throw Error('Report not found.');
   const evidence=JSON.parse(db.prepare('SELECT evidence FROM chat_reports WHERE id=?').get(value).evidence);
   console.log(JSON.stringify({...row,evidence},null,2));
 }else if(command==='resolve'){
   if(db.prepare('UPDATE chat_reports SET resolved=? WHERE id=? AND resolved IS NULL').run(Date.now(),value).changes!==1)throw Error('Open report not found.');
   console.log('Report resolved.');
 }else if(command==='suspend'||command==='restore'){
   const account=db.prepare('SELECT id FROM accounts WHERE handle=?').get(value);
   if(!account)throw Error('Player not found.');
   if(command==='suspend'){
     const duration=Number(hours);if(!Number.isInteger(duration)||duration<1||duration>720)throw Error('Choose 1–720 hours.');
     db.prepare('INSERT INTO chat_suspensions VALUES(?,?) ON CONFLICT(account_id) DO UPDATE SET until=excluded.until').run(account.id,Date.now()+duration*3600000);
     console.log('Chat suspended. Chess access remains available.');
   }else{db.prepare('DELETE FROM chat_suspensions WHERE account_id=?').run(account.id);console.log('Chat restored.');}
 }else throw Error('Usage: moderate.cjs list | show REPORT_ID | resolve REPORT_ID | suspend HANDLE HOURS | restore HANDLE');
}catch(e){console.error(e.message);process.exitCode=1;}finally{db.close();}
