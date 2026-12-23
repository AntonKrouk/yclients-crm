'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { validRefusalDate, refusalCooldown } = require('../src/contact-schedule');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refusal-schedule-test-'));
process.env.DATA_DIR = dir;
process.env.TZ = 'Europe/Moscow';
const { db } = require('../src/db');
const rules = require('../src/rules');
after(() => { db.close(); fs.rmSync(dir, { recursive:true, force:true }); });
const iso = days => new Date(Date.now()+days*86400000).toISOString();
const day = days => new Date(Date.now()+days*86400000).toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'});

test('calendar checks real dates and Moscow time, and selected dates override the 90-day pause', () => {
  const now=new Date('2026-12-16T18:00:00Z');
  assert.ok(validRefusalDate('2026-12-16',now));
  assert.ok(validRefusalDate('2026-12-17 10:30',now));
  for(const s of ['2026-12-15','2027-02-30','2026-12-17 25:00','2026-12-16 20:59','',null]) {
    assert.equal(validRefusalDate(s,now),false,String(s));
  }
  assert.equal(refusalCooldown(null,now),null);
  assert.equal(refusalCooldown('2026-12-16',now),0);
  assert.equal(refusalCooldown('2026-12-17',now),1);
  assert.ok(refusalCooldown('2027-06-17',now)>90);
});

test('refusal is scheduled in tasks, lists and edits; engine respects the date and legacy refusals remain closed', async () => {
  const addClient=db.prepare(`INSERT INTO clients(id,yclients_id,name,phone,branch,last_visit,
    avg_interval_days,predicted_next,visits_count,spent) VALUES(?,?,?,?,?,?,?,?,?,2000)`);
  for(let id=1;id<=10;id++) {
    addClient.run(id,id,'Тест '+id,(id===9?'79123456788':'791234567'+String(id).padStart(2,'0')),
      'Тест',iso(id===8||id===9?-140:-20),7,day(-13),id===9?10:5);
  }
  db.prepare('UPDATE clients SET phone=? WHERE id=8').run('79123456788');
  const addTask=db.prepare(`INSERT INTO tasks(id,client_id,type,status,due_date,created_at)
    VALUES(?,?,'rebook','open',?,?)`);
  for(const id of [1,4,5,6,7])addTask.run(id,id,day(0),iso(-2));
  db.prepare(`INSERT INTO tasks(id,client_id,type,status,due_date,created_at)
    VALUES(11,1,'no_show','open',?,?)`).run(day(0),iso(-3));
  db.exec(`INSERT INTO lists(id,name,status) VALUES(1,'Тест A','active'),(2,'Тест B','active');
    INSERT INTO list_members(id,list_id,client_id,status) VALUES(1,1,2,'pending'),(2,2,2,'pending')`);
  const action=db.prepare(`INSERT INTO task_actions(client_id,result,created_at,snooze_until)
    VALUES(?,'refused',?,?)`);
  action.run(8,iso(-100),day(180));
  action.run(10,iso(-1),day(0));
  db.exec("INSERT OR REPLACE INTO meta(key,value) VALUES('mode','demo'),('aggregates_rebuilt_v2','yes')");
  const probe=net.createServer();
  await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const child=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),stdio:'ignore',env:{
    ...process.env,PORT:String(port),HOST:'127.0.0.1',DATA_DIR:dir,TZ:'Europe/Moscow',
    YCLIENTS_APP_JWT:'',YCLIENTS_PARTNER_TOKEN:'',YCLIENTS_USER_TOKEN:'',YCLIENTS_LOGIN:'',YCLIENTS_PASSWORD:'',
    TELEGRAM_BOT_TOKEN:'',TELEGRAM_ADMIN_CHATS:'',DASHBOARD_PASSWORD:'',OWNER_PASSWORD:''}});
  const base='http://127.0.0.1:'+port;
  async function send(url,body,method='POST',status=200) {
    const response=await fetch(base+url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal(response.status,status,await response.clone().text());return response.json();
  }
  const task=id=>db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
  try {
    let ready=false;
    for(let i=0;i<60;i++){
      try {const response=await fetch(base+'/api/health');if(response.ok){ready=true;break;}}catch{}
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.ok(ready,'test server is ready');
    const until=day(7)+' 15:30';
    const scheduled=await send('/api/tasks/1/action',{result:'refused',snooze_until:until,note:'Написать позже',admin:'Тест'});
    assert.equal(scheduled.status,'snoozed');assert.equal(task(1).due_date,until);
    const saved=db.prepare('SELECT * FROM task_actions WHERE task_id=1').get();
    assert.equal(saved.result,'refused');assert.equal(saved.snooze_until,until);
    assert.equal(saved.note,'Написать позже');assert.equal(task(1).closed_at,null);
    const visible=await (await fetch(base+'/api/tasks?status=open')).json();
    assert.ok(!visible.some(t=>t.id===1),'future refusal is hidden from the daily list');
    await send('/api/tasks/6/action',{result:'refused',snooze_until:day(-1)},'POST',400);
    await send('/api/tasks/6/action',{result:'refused',snooze_until:'2030-02-30'},'POST',400);
    assert.equal(task(6).status,'open');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM task_actions WHERE task_id=6').get().n,0);
    await send('/api/tasks/4/action',{result:'refused'});
    assert.equal(task(4).status,'done','requests without a chosen date keep the legacy behavior');
    await send('/api/tasks/5/action',{result:'callback',snooze_until:day(3)});
    assert.equal(task(5).status,'snoozed');
    await send('/api/tasks/7/action',{result:'refused',snooze_until:day(0)});
    const todayRows=await (await fetch(base+'/api/tasks?status=open')).json();
    assert.ok(todayRows.some(t=>t.id===7&&t.last_result==='refused'&&t.callback_at===day(0)));
    await send('/api/lists/1/members/1/action',{result:'refused',snooze_until:until,admin:'Тест'});
    const member=db.prepare('SELECT * FROM list_members WHERE id=1').get();
    assert.equal(member.status,'snoozed');assert.equal(member.result,'refused');assert.equal(member.callback_at,until);
    assert.equal(db.prepare('SELECT status FROM list_members WHERE id=2').get().status,'done','duplicates do not request another call');
    const memberAction=db.prepare('SELECT * FROM task_actions WHERE member_id=1').get();
    await send('/api/actions/'+memberAction.id,{result:'refused',snooze_until:day(30)},'PATCH');
    assert.equal(db.prepare('SELECT callback_at FROM list_members WHERE id=1').get().callback_at,day(30));
    await send('/api/actions/'+saved.id,{result:'refused',snooze_until:day(10)},'PATCH');
    assert.equal(task(1).due_date,day(10));
    assert.equal(db.prepare('SELECT snooze_until FROM task_actions WHERE id=?').get(saved.id).snooze_until,day(10));
    rules.generate();
    assert.equal(task(1).status,'snoozed','sync preserves the chosen date');
    assert.equal(task(11).status,'dismissed','another existing automatic task cannot bypass the chosen pause');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM tasks WHERE client_id IN (8,9)').get().n,0,'a long pause applies across both cards');
    assert.ok(db.prepare("SELECT id FROM tasks WHERE client_id=10 AND status='open'").get(),'elapsed custom date overrides the legacy 90 days');
    // Имитируем наступление даты: та же задача возвращается, без нового отказа и дубля.
    db.prepare('UPDATE tasks SET due_date=? WHERE id=1').run(day(-1));
    db.prepare('UPDATE task_actions SET snooze_until=? WHERE task_id=1').run(day(-1));
    rules.generate({fill:false});
    assert.equal(task(1).status,'open');
    assert.equal(db.prepare('SELECT result FROM task_actions WHERE task_id=1').get().result,'refused');
  } finally {child.kill();await new Promise(resolve=>child.once('exit',resolve));}
});
