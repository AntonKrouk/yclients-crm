'use strict';

const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'crm-task-review-'));
process.env.DATA_DIR = dir;
const {db} = require('../src/db');
const rules = require('../src/rules');
const {taskDetails,mskDay,unscheduledSQL} = require('../src/task-history');
const {recomputeAutoBooked} = require('../src/sync');
const day = n => mskDay(Date.now()+n*86400000);
const at = n => day(n)+'T09:00:00.000Z';
const task = id => db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
const active = () => db.prepare("SELECT * FROM tasks WHERE status IN ('snoozed','open') ORDER BY id").all();
function card(id, phone=id, branch='Басков', count=1) {
  db.prepare('INSERT INTO clients(id,yclients_id,name,phone,branch,visits_count,company_id) VALUES (?,?,?,?,?,?,?)')
    .run(id,id,'Тест '+id,'79000001'+String(phone).padStart(3,'0'),branch,count,branch==='Басков'?1:2);
}
function visit(id,n,status='completed',service='Маникюр',kind='visit',date=at(n)) {
  return db.prepare(`INSERT INTO visits(client_id,date,status,service,kind,branch,company_id)
    SELECT id,?,?,?,?,branch,company_id FROM clients WHERE id=?`).run(date,status,service,kind,id).lastInsertRowid;
}
function addTask(id,type,status='open',due=day(0),created=at(-3)) {
  return db.prepare(`INSERT INTO tasks(client_id,type,status,due_date,created_at,source,reason,draft_note)
    VALUES(?,?,?,?,?,?,'Старая причина','Черновик')`).run(id,type,status,due,created,type==='manual'?'manual':'auto').lastInsertRowid;
}
function log(taskId,result,until) {
  db.prepare(`INSERT INTO task_actions(task_id,client_id,created_at,result,snooze_until)
    SELECT id,client_id,?,?,? FROM tasks WHERE id=?`).run(at(-2),result,until,taskId);
}
function normal(id) {
  card(id);
  for (const n of [-95,-65,-35]) visit(id,n);
}
beforeEach(()=>{
  db.exec('DELETE FROM task_closures; DELETE FROM task_actions; DELETE FROM tasks; DELETE FROM visits; DELETE FROM clients;');
  db.prepare("UPDATE meta SET value=? WHERE key='new_client_since'").run(day(-90));
});
after(()=>{db.close(); fs.rmSync(dir,{recursive:true,force:true});});

test('Реактивация №2918: 160 дней в основной карточке, но 9 дней по двум салонам',()=>{
  card(1,1,'Басков',31); card(2,1,'Мытнинская');
  for (const n of [-294,-227,-160]) visit(1,n);
  visit(2,-9); visit(2,-9);
  const old=addTask(1,'reactivation');
  rules.reviewTasks();
  assert.equal(task(old).status,'dismissed');
  rules.generate();
  assert.equal(active().length,0);
  const [detail]=taskDetails(db,[{...task(old),phone:'79000001001'}]);
  assert.equal(detail.visits_count,4);
  assert.equal(detail.avg_interval_days,95);
  assert.equal(detail.last_visit,at(-9));
});

test('Дни объединяются по Москве. Ритм пересчитывается по двум филиалам',()=>{
  card(1,1,'Басков',2);card(2,1,'Мытнинская');
  visit(1,-95); visit(1,-35); visit(2,-65);
  visit(1,-66,'completed','Стрижка','visit',day(-66)+'T22:30:00.000Z');
  rules.generate();
  assert.deepEqual(active().map(t=>[t.client_id,t.type]),[[1,'rebook']]);
  assert.match(active()[0].reason,/30 дн.*5 дн/);
  const id=active()[0].id;
  visit(2,-1);
  rules.generate({fill:false});
  assert.equal(task(id).status,'dismissed');
  assert.equal(active().length,0);
});

test('Запись должна быть будущей и с услугой. Заглушка ДР не засчитывается звонку',()=>{
  for(let i=1;i<=5;i++)normal(i);
  visit(1,3,'upcoming','ДР','birthday');
  visit(2,1,'upcoming','  ',null);
  visit(3,3,'cancelled');
  visit(4,4,'upcoming');
  visit(5,-1,'upcoming');
  const id=addTask(1,'rebook','done');
  log(id,'done',null);
  assert.equal(recomputeAutoBooked(),0);
  db.exec('DELETE FROM task_actions');
  rules.generate();
  assert.deepEqual(active().map(t=>t.client_id).sort(),[1,2,3]);
  const [d]=taskDetails(db,[{client_id:5,phone:'79000001005'}]);
  assert.equal(d.next_visit,null);
  assert.equal(d.last_visit,at(-1));
});

test('Одна актуальная задача на человека, сохраняются черновик, срок и история',()=>{
  normal(1);card(2,1,'Мытнинская',0);
  const id=addTask(1,'rebook');
  addTask(2,'reactivation');addTask(1,'deep_sleep');addTask(1,'rebook');
  rules.generate();rules.generate();rules.reviewTasks();
  assert.deepEqual(active().map(t=>t.id),[id]);
  assert.equal(task(id).draft_note,'Черновик');
  assert.match(task(id).reason,/30 дн/);
  const manual=addTask(2,'manual');
  rules.generate();
  assert.deepEqual(active().map(t=>t.id),[manual]);
});

test('Перенос переживает визит, запись, истечение срока и смену основного филиала',()=>{
  normal(1);card(2,1,'Мытнинская',10);
  const id=addTask(1,'new_client','snoozed',day(0)+' 19:00');
  log(id,'callback',day(0)+' 19:00');
  visit(2,-1); visit(2,3,'upcoming'); visit(1,1,'upcoming','ДР','birthday');
  addTask(2,'rebook');
  rules.generate();rules.reviewTasks();
  assert.deepEqual(active().map(t=>t.id),[id]);
  assert.equal(task(id).status,'snoozed');
  const [row]=taskDetails(db,[{...task(id),phone:'79000001001'}]);
  assert.equal(row.callback_at,day(0)+' 19:00');
  assert.deepEqual(row.visited_since,{date:at(-1),branch:'Мытнинская'});
  assert.deepEqual(row.next_visit,{date:at(3),branch:'Мытнинская'});
  db.prepare('UPDATE tasks SET due_date=? WHERE id=?').run(day(-1),id);
  assert.equal(rules.reviewTasks(),1);
  rules.generate();
  assert.equal(task(id).status,'open');
  assert.equal(db.prepare(`SELECT count(*) n FROM tasks WHERE ${unscheduledSQL}`).get().n,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM task_closures').get().n,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM task_actions').get().n,1);
});

test('Без старого журнала перенос остаётся после срока, запрет контакта важнее',()=>{
  normal(1);card(2,1,'Мытнинская',0);
  const id=addTask(2,'deep_sleep','snoozed',day(-1));
  rules.generate();rules.reviewTasks();
  assert.deepEqual(active().map(t=>t.id),[id]);
  db.exec('UPDATE clients SET do_not_call=1 WHERE id=1');
  rules.reviewTasks();assert.equal(active().length,0);
});

test('Неявка в другом филиале, фактический визит, снятие после самостоятельной записи',()=>{
  normal(1);card(2,1,'Мытнинская',0);
  visit(2,-5,'no_show');rules.generate();
  assert.equal(active()[0].type,'no_show');
  visit(1,-1);rules.reviewTasks();assert.equal(active().length,0);
  normal(3);rules.generate();
  visit(3,1,'upcoming');rules.reviewTasks();rules.reviewTasks();
  assert.equal(active().length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM task_closures').get().n,1);
});

test('Новички и поздравления перепроверяются. Повторный визит и отмена убирают старые поводы',()=>{
  card(1);card(2,1,'Мытнинская');
  visit(1,-3);rules.generate({fill:false});
  assert.equal(active()[0].type,'new_client');
  visit(2,-1);rules.reviewTasks();assert.equal(active().length,0);
  card(3);visit(3,-1);
  db.prepare('UPDATE clients SET birth_date=? WHERE id=3').run('1990'+day(-4).slice(4));
  const b=visit(3,2,'upcoming');
  db.prepare('UPDATE visits SET booked_at=? WHERE id=?').run(at(-2),b);
  rules.generate();rules.generate();
  assert.deepEqual(active().map(t=>t.type),['bday_congrats']);
  db.exec("UPDATE visits SET status='cancelled' WHERE client_id=3");
  rules.reviewTasks();assert.equal(active().length,0);
});

test('Дневные лимиты остаются раздельными, обновление экрана не добирает новых людей',()=>{
  for(let id=1;id<=16;id++)normal(id);
  for(let id=21;id<=28;id++){card(id);visit(id,-140);}
  rules.generate();
  assert.equal(active().filter(t=>t.type==='rebook').length,10);
  assert.equal(active().filter(t=>t.type==='deep_sleep').length,5);
  db.exec("UPDATE tasks SET status='done' WHERE id IN (SELECT id FROM tasks LIMIT 3)");
  rules.reviewTasks();rules.generate({fill:false});
  assert.equal(active().length,12);
});

test('API показывает перенос в обоих филиалах и закрывает без звонка только актуальную карточку',async t=>{
  const {spawn}=require('node:child_process');
  const net=require('node:net');
  normal(1);card(2,1,'Мытнинская',0);
  const due=day(0)+' 21:00', id=addTask(1,'rebook','snoozed',due);
  log(id,'callback',due);
  const booking=visit(2,1,'upcoming');
  const stale=addTask(2,'reactivation');
  db.exec("INSERT OR REPLACE INTO meta(key,value) VALUES('mode','demo'),('aggregates_rebuilt_v2','yes')");
  const probe=net.createServer();
  await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const child=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),stdio:'ignore',env:{
    ...process.env,PORT:String(port),HOST:'127.0.0.1',DATA_DIR:dir,TZ:'UTC',
    YCLIENTS_COMPANY_ID:'1:Басков,2:Мытнинская',YCLIENTS_APP_JWT:'',YCLIENTS_PARTNER_TOKEN:'',YCLIENTS_USER_TOKEN:'',YCLIENTS_LOGIN:'',YCLIENTS_PASSWORD:'',
    TELEGRAM_BOT_TOKEN:'',TELEGRAM_ADMIN_CHATS:'',DASHBOARD_PASSWORD:'',OWNER_PASSWORD:''}});
  t.after(()=>{if(child.exitCode===null){child.kill();return new Promise(resolve=>child.once('exit',resolve));}});
  const base='http://127.0.0.1:'+port;
  for(let n=0;n<60;n++){
    try {if((await fetch(base+'/api/health')).ok)break;}catch{}
    await new Promise(resolve=>setTimeout(resolve,80));
  }
  const post=(path,data={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await post('/api/tasks/reopen-due')).status,200);
  assert.equal(task(stale).status,'dismissed');
  const rows=await (await fetch(base+'/api/tasks?status=open&branch='+encodeURIComponent('Басков'))).json();
  assert.equal(rows.length,1);
  assert.equal(rows[0].callback_at,due);
  assert.equal(rows[0].next_visit.branch,'Мытнинская');
  const url='/api/tasks/'+id+'/skip-contact';
  assert.equal((await post(url,{due_date:day(1)})).status,409);
  db.prepare("UPDATE visits SET status='cancelled' WHERE id=?").run(booking);
  assert.equal((await post(url,{due_date:due})).status,409);
  visit(2,-1);
  assert.equal((await post(url,{due_date:due})).status,200);
  assert.equal(task(id).status,'dismissed');
  assert.equal((await post(url,{due_date:due})).status,409);
  assert.equal(db.prepare('SELECT count(*) n FROM task_actions').get().n,1);
  assert.equal(db.prepare('SELECT result FROM task_actions').get().result,'callback');
});
