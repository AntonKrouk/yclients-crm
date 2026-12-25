'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const express=require('express');
const {default:readExcel}=require('read-excel-file/node');
const {detect,extract}=require('../public/gift-columns');
const {schedule,validateRows,registerGifts}=require('../src/gifts');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'crm-gift-test-'));
process.env.DATA_DIR=dir;
const {db}=require('../src/db');
test.after(()=>{db.close(); fs.rmSync(dir,{recursive:true,force:true});});

test('Шаблон Excel и выбор колонок, числовой номер и раздельное ФИО',async()=>{
  const [{data}]=await readExcel(path.join(__dirname,'../public/gifts-template.xlsx'));
  assert.deepEqual(data,[['Телефон','ФИО','Подарок']]);
  assert.deepEqual(detect(data),{start:1,fields:{phone:0,name:1,surname:-1,gift:2}});
  const sheet=[['Список для праздника'],['Имя','Фамилия','Мобильный телефон','Комментарий','Лишнее'],[],
    ['Анна','Фёдорова',89123456789,'Крем','Лишнее']];
  const {start,fields}=detect(sheet);
  assert.deepEqual(extract(sheet,start,fields),[{name:'Фёдорова Анна',phone:'89123456789',gift:'Крем'}]);
  assert.throws(()=>extract(sheet,start,{...fields,phone:0}));
  assert.throws(()=>validateRows([]));
  assert.throws(()=>validateRows([{name:'',phone:{}}]));
  assert.throws(()=>validateRows(Array(3001).fill({phone:'123'})));
});

db.exec(`INSERT INTO clients(id,name,phone,branch) VALUES
  (1,'Анна Фёдорова','79123456789','Басков'),(2,'Федорова Анна','89123456789','Мытнинская'),
  (3,'Вера Иванова','79123456780','Басков'),(4,'Вера Иванова','79123456781','Басков'),
  (5,'Ольга Морозова',NULL,'Басков');
  INSERT INTO visits(client_id,date,branch,status,kind) VALUES
  (1,'2030-01-03T11:00:00.000Z','Басков','upcoming','visit'),
  (2,'2030-01-01T22:00:00.000Z','Мытнинская','upcoming','visit'),
  (2,'2030-01-01T23:00:00.000Z','Мытнинская','upcoming','visit'),
  (2,'2030-01-01T23:00:00.000Z','Мытнинская','upcoming','visit'),
  (2,'2030-01-01T14:00:00.000Z','Мытнинская','upcoming','visit'),
  (5,'2030-01-02T10:00:00.000Z','Басков','cancelled','visit'),
  (5,'2030-01-02T11:00:00.000Z','Басков','upcoming','birthday'),
  (5,'2030-01-02T12:00:00.000Z','Басков','no_show','visit')`);
test('Сверка по человеку, время Петербурга, несколько услуг, повторы и исключения',()=>{
  const rows=validateRows([{phone:'+7 (912) 345-67-89',gift:'Крем'},{name:'ФЕДОРОВА Анна',gift:'Крем'},
    {phone:'9123456789',gift:'Сертификат'},{name:'Ольга Морозова'},{name:'Иванова Вера'},
    {name:'Анна'},{name:'Анна Фёдорова',phone:'79123456555'},{phone:'70000000000'}]);
  const d=schedule(db,rows,new Date('2030-01-01T15:00:00Z'));
  assert.equal(d.booked,1);
  assert.equal(d.duplicates,2);
  assert.deepEqual(d.appointments.map(r=>[r.day,r.times,r.branch,r.visits]),[
    ['2030-01-01',['17:00'],'Мытнинская',1],['2030-01-02',['01:00','02:00'],'Мытнинская',2],
    ['2030-01-03',['14:00'],'Басков',3]]);
  assert.deepEqual(d.appointments[0].gifts,['Крем','Сертификат']);
  assert.deepEqual(d.waiting.map(r=>r.id),[5]);
  assert.deepEqual(d.issues.map(r=>r.reason),['Несколько клиентов с таким ФИО','Нужны телефон или полное имя','Номер не найден','Проверьте телефон']);
});
test('После начала и завершения визита получатель остаётся до конца дня, затем виден без записи',()=>{
  const rows=validateRows([{name:'Анна',choice:{id:1,phone:'79123456789'},gift:'Крем'}]);
  const before=JSON.stringify(rows);
  const at=time=>{
    const d=schedule(db,rows,new Date(time));
    assert.equal(d.total,1);
    assert.equal(d.booked+d.waiting.length,1);
    assert.equal(d.given.length,0);
    assert.deepEqual((d.appointments[0] || d.waiting[0]).manual,[{index:0,name:'Анна'}]);
    assert.equal(JSON.stringify(rows),before);
    return d;
  };
  db.exec('SAVEPOINT gift_day');
  try {
    const started=at('2030-01-01T15:00:00Z');
    assert.equal(started.appointments[0].attended,false);
    db.exec("UPDATE visits SET status='completed' WHERE client_id=2 AND date<'2030-01-01T21:00:00Z'");
    const evening=at('2030-01-01T20:59:59Z');
    assert.equal(evening.appointments[0].attended,true);
    assert.equal(evening.appointments.length,3);
    assert.equal(at('2030-01-01T21:00:00Z').appointments.length,2);
    db.exec("UPDATE visits SET status='completed' WHERE client_id=1");
    const last=at('2030-01-03T20:59:59Z');
    assert.equal(last.appointments.length,1);
    assert.equal(last.appointments[0].attended,true);
    assert.equal(at('2030-01-03T21:00:00Z').waiting[0].id,1);
    db.exec("INSERT INTO visits(client_id,date,branch,status,kind) VALUES(2,'2030-01-06T09:00:00Z','Мытнинская','upcoming','visit')");
    assert.equal(at('2030-01-04T10:00:00Z').appointments[0].day,'2030-01-06');
  } finally { db.exec('ROLLBACK TO gift_day; RELEASE gift_day'); }
});
test('Два визита: без выдачи остаётся следующий, затем «Без записи», с выдачей только «Подарили»',()=>{
  const rows=validateRows([{name:'Анна',choice:{id:1,phone:'79123456789'}}]);
  const at=time=>schedule(db,rows,new Date(time+'+03:00'));
  db.exec('SAVEPOINT gift_pair');
  try {
    db.exec(`INSERT INTO visits(client_id,date,branch,status,kind) VALUES
      (1,'2030-12-24T11:00:00.000Z','Басков','completed','visit'),
      (2,'2030-12-26T08:00:00.000Z','Мытнинская','upcoming','visit')`);
    assert.deepEqual(at('2030-12-24T15:00').appointments.map(a=>a.day),['2030-12-24','2030-12-26']);
    assert.deepEqual(at('2030-12-25T00:00').appointments.map(a=>a.day),['2030-12-26']);
    db.exec("UPDATE visits SET status='completed' WHERE client_id=2 AND date='2030-12-26T08:00:00.000Z'");
    assert.equal(at('2030-12-26T23:59').appointments[0].attended,true);
    assert.deepEqual(at('2030-12-27T00:00').waiting.map(r=>r.id),[1]);
    rows[0].givenAt='2030-12-24T12:00:00.000Z';
    rows[0].givenKey='p:9123456789';
    db.exec("INSERT INTO visits(client_id,date,branch,status,kind) VALUES(2,'2030-12-29T08:00:00.000Z','Мытнинская','upcoming','visit')");
    for (const day of [24,25,26,27,30]) {
      const d=at('2030-12-'+day+'T15:00');
      assert.equal(d.total,1);
      assert.equal(d.booked,0);
      assert.deepEqual(d.appointments,[]);
      assert.deepEqual(d.waiting,[]);
      assert.deepEqual(d.given.map(r=>r.id),[1]);
      assert.deepEqual(d.given[0].manual,[{index:0,name:'Анна'}]);
    }
  } finally { db.exec('ROLLBACK TO gift_pair; RELEASE gift_pair'); }
});
test('Пометки и неоднозначные ФИО в двух салонах',()=>{
  db.exec(`INSERT INTO clients(id,name,phone,branch) VALUES
    (6,'Елена Шмелёва (Телеграм) -10%','79123456111','Мытнинская'),
    (7,'Шмелева Елена 15% писать смс','89123456111','Басков'),
    (8,'Майя Семёнова','79123456112','Басков'),
    (9,'Семенова Майя (депозит)','79123456113','Мытнинская'),
    (10,'Анна (помощница Ирина Ветрова)','79123456114','Басков'),
    (11,'Лена и Андрей Соколовы','79123456115','Басков'),
    (12,'Екатерина Ветрова Ивановна','79123456116','Басков'),
    (13,'-10% на все Мария Ли напоминать за день','79123456117','Басков'),
    (14,'Ася Иванова-Петрова 1,5ч на маникюр','79123456118','Басков');
    INSERT INTO visits(client_id,date,branch,status,kind) VALUES
    (7,'2032-01-03T11:00:00.000Z','Басков','upcoming','visit')`);
  const rows=validateRows(['Шмелёва Елена $','Майя Семёнова','Ирина Ветрова','Лена и Андрей Соколовы',
    'Екатерина Ветрова','Ли Мария','Ася Иванова-Петрова','Ася Иванова','Майя'].map(name=>({name})));
  const d=schedule(db,rows,new Date('2032-01-01'));
  assert.deepEqual(d.stats,{phone:0,exact:0,cleaned:3,manual:0});
  assert.equal(d.booked,1);
  assert.equal(d.appointments[0].branch,'Басков');
  assert.deepEqual(d.waiting.map(c=>c.id),[13,14]);
  assert.deepEqual(d.issues.map(r=>r.index),[1,2,3,4,7,8]);
  assert.deepEqual(d.issues[0].candidates.map(c=>c.id),[8,9]);
  assert.equal(d.issues[3].candidates[0].id,12);
  assert.equal(schedule(db,validateRows([{name:'Майя Семёнова',phone:'79123456113'}])).waiting[0].id,9);
  assert.throws(()=>validateRows([{phone:'79123456113',choice:{id:8,phone:'79123456112'}}]));
  assert.throws(()=>validateRows([{name:'Елена',choice:{id:'1',phone:''}}]));
});
async function giftsApi(t,create=true) {
  const app=express(); app.use(express.json()); registerGifts(app,db);
  const srv=app.listen(0,'127.0.0.1');
  await new Promise((ok,fail)=>{srv.once('listening',ok);srv.once('error',fail);});
  t.after(()=>srv.close());
  const request=async(method='GET',suffix='',body,status=200)=>{
    const response=await fetch('http://127.0.0.1:'+srv.address().port+'/api/gifts'+suffix,
      {method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal(response.status,status,method+' /api/gifts'+suffix);
    return response.json();
  };
  if (!create) return request;
  const list=await request('POST','/lists',{name:t.name.slice(0,95)});
  return (method='GET',suffix='',body,status)=>method==='GET'
    ? request('GET','?listId='+list.listId)
    : request(method,suffix,{listId:list.listId,...body},status);
}
test('Предпросмотр без записи, сохранение, защита от замены и обновление после отмены и переноса',async t=>{
  const call=await giftsApi(t);
  const upload={rows:[{phone:'89123456789',gift:'Крем',other:'Скрыто'}],revision:(await call()).revision};
  assert.equal((await call('POST','/preview',upload)).booked,1);
  assert.equal((await call()).total,0);
  const saved=await call('PUT','',upload);
  assert.equal(saved.booked,1);
  assert.ok(!db.prepare('SELECT entries FROM gift_list').get().entries.includes('Скрыто'));
  await call('PUT','',upload,409);
  await call('PUT','',{...upload,revision:saved.revision,rows:[{name:'Никто'}]},400);
  db.exec("UPDATE visits SET status='cancelled' WHERE client_id=2; UPDATE visits SET date='2030-01-04T15:00:00.000Z' WHERE client_id=1");
  const refreshed=await call();
  assert.equal(refreshed.appointments.length,1);
  assert.equal(refreshed.appointments[0].day,'2030-01-04');
  db.exec("UPDATE visits SET status='cancelled' WHERE client_id=1");
  assert.equal((await call()).waiting.length,1);
  assert.equal((await call('PUT','',{revision:saved.revision,rows:[{name:'Морозова Ольга'}]})).waiting[0].id,5);

  const ambiguous={name:'Вера Иванова',gift:'Сертификат'};
  const choice={id:4,phone:'79123456781'};
  const before=await call();
  const preview=await call('POST','/preview',{revision:before.revision,rows:[{...ambiguous,choice}]});
  assert.equal(preview.waiting[0].id,4);
  assert.equal((await call()).revision,before.revision);
  const picked=await call('PUT','',{revision:before.revision,rows:[{...ambiguous,choice}]});
  assert.equal((await call()).stats.manual,1);
  const undo={revision:picked.revision,index:0,choice:null};
  const cleared=await call('PUT','/choice',undo);
  assert.equal(cleared.issues[0].candidates.length,2);
  await call('PUT','/choice',undo,409);
  const edit={revision:cleared.revision,index:0,choice};
  await call('PUT','/choice',{...edit,index:1},400);
  await call('PUT','/choice',{...edit,choice:{...choice,id:3}},409);
  const actual=await call('PUT','/choice',edit);
  assert.deepEqual(actual.waiting[0].gifts,['Сертификат']);
  assert.equal((await call()).waiting[0].manual[0].index,0);
  db.exec("UPDATE clients SET phone='79123456999' WHERE id=4");
  assert.equal((await call()).issues.length,1);
});

test('Одна выдача на все визиты и филиалы, отмена, проверка версии и удаление из списка',async t=>{
  const call=await giftsApi(t);
  db.exec("UPDATE visits SET status='upcoming' WHERE client_id IN (1,2)");
  const rows=[{phone:'89123456789',givenAt:'fake'},{name:'Анна Фёдорова'},{name:'Вера Иванова'}];
  const list=await call('PUT','',{revision:(await call()).revision,rows});
  assert.equal(list.given.length,0);
  assert.equal(list.appointments.length,3);
  const give={revision:list.revision,index:0,id:1,given:true};
  await call('PUT','/given',{...give,given:1},400);
  await call('PUT','/given',{...give,id:2},409);
  const marked=await call('PUT','/given',give);
  assert.equal(marked.given.length,1);
  assert.ok(marked.given[0].givenAt);
  assert.equal(marked.booked,0);
  assert.deepEqual(marked.appointments,[]);
  assert.deepEqual(marked.waiting,[]);
  const refreshed=await call();
  assert.deepEqual(refreshed.given,marked.given);
  assert.deepEqual(refreshed.appointments,[]);
  await call('DELETE','/recipient',give,409);
  await call('PUT','/given',give,409);
  const undo=await call('PUT','/given',{...give,revision:marked.revision,given:false});
  assert.equal(undo.given.length,0);
  assert.deepEqual(undo.appointments,list.appointments);
  assert.equal(undo.booked,1);
  const review=await call('PUT','/given',{revision:undo.revision,index:2,id:null,given:true});
  assert.equal(review.given[0].name,'Вера Иванова');
  const remaining=await call('DELETE','/recipient',{revision:review.revision,index:0,id:1});
  assert.equal(remaining.total,1);
  assert.equal(remaining.issues[0].index,0);
  assert.equal(remaining.given.length,1);
  const empty=await call('DELETE','/recipient',{revision:remaining.revision,index:0,id:null});
  assert.equal(empty.total,0);
  assert.equal((await call()).given.length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM visits WHERE client_id IN (1,2)').get().n,5);
  assert.equal(db.prepare('SELECT count(*) n FROM clients WHERE id IN (1,2)').get().n,2);
});

test('Новый файл переносит отметки по клиенту, сохраняет ручной выбор и не переносит на тёзку',async t=>{
  const call=await giftsApi(t);
  const choice={id:3,phone:'79123456780'};
  const rows=[{name:'Вера Иванова',choice},{name:'Анна Фёдорова'},{name:'Ольга Морозова'}];
  let list=await call('PUT','',{revision:(await call()).revision,rows});
  for(const [index,id] of [[0,3],[1,1],[2,5]]) {
    list=await call('PUT','/given',{revision:list.revision,index,id,given:true});
  }
  const next={revision:list.revision,rows:[{phone:'+7 (912) 345-67-89',gift:'Крем'},{name:'Вера Иванова'}]};
  const preview=await call('POST','/preview',next);
  assert.equal(preview.given.length,2);
  await call('PUT','',{...next,expectedGiven:3},409);
  assert.equal(preview.stats.manual,1);
  assert.equal((await call()).given.length,3);
  const cleared=await call('POST','/preview',{...next,rows:[{name:'Вера Иванова',choice:null}]});
  assert.equal(cleared.issues.length,1);
  assert.equal(cleared.given.length,0);
  const other=await call('POST','/preview',{...next,rows:[{name:'Вера Иванова',choice:{id:4,phone:db.prepare('SELECT phone FROM clients WHERE id=4').get().phone}}]});
  assert.equal(other.given.length,0);
  const saved=await call('PUT','',{...next,expectedGiven:preview.given.length});
  assert.deepEqual(saved.given,preview.given);
  assert.deepEqual((await call()).given,saved.given);
  assert.deepEqual(saved.appointments,[]);
  assert.deepEqual(saved.waiting,[]);
  assert.deepEqual(saved.given.find(p=>p.id===1).gifts,['Крем']);
  const undo=await call('PUT','/choice',{revision:saved.revision,index:1,choice:null});
  assert.equal(undo.given.length,2);
  assert.ok(undo.issues[0].givenAt);
  assert.equal((await call('PUT','/choice',{revision:undo.revision,index:1,choice})).given.length,2);
});

test('Добавление из CRM сохраняет выдачи и выбор карточек, проверяет дубли и версию списка',async t=>{
  const call=await giftsApi(t);
  const add=(list,client,status=200)=>call('POST','/recipient',{revision:list.revision,...client},status);
  const first={id:1,phone:'79123456789'};
  const empty=await call();
  const booked=await add(empty,first);
  assert.equal(booked.booked,1);
  assert.equal(booked.appointments[0].id,1);
  const given=await call('PUT','/given',{revision:booked.revision,index:0,id:1,given:true});
  await add(given,{id:2,phone:'89123456789'},409);
  await add(given,{id:5,phone:'79123456789'},409);
  await add(given,{id:5},400);
  await add(empty,{id:5,phone:''},409);
  const added=await add(given,{id:5,phone:''});
  assert.equal(added.total,2);
  assert.deepEqual(added.given,given.given);
  assert.equal(added.waiting[0].id,5);
  assert.equal((await call()).waiting[0].id,5);
  await add(added,{id:5,phone:''},409);
  const next=await add(added,{id:3,phone:'79123456780'});
  assert.deepEqual(next.waiting.map(r=>r.id),[5,3]);
  assert.deepEqual(next.given,given.given);
  assert.deepEqual(next.waiting[0].manual,added.waiting[0].manual);
  const archived=await call('PUT','/lists',{revision:next.revision,archived:true});
  await add(archived,{id:6,phone:'79123456111'},409);
});

test('Перенос прежнего списка сохраняет исходные строки и не повторяется после удаления',()=>{
  const migrate=require('../src/gift-list-schema');
  const legacy=new (require('node:sqlite').DatabaseSync)(':memory:');
  try {
    legacy.exec('CREATE TABLE gift_list(id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT, saved_at TEXT, entries TEXT)');
    const entries=JSON.stringify([{name:'Вера',choice:{id:3,phone:'79123456780'},givenKey:'p:9123456780',givenAt:'2026-12-11'}]);
    legacy.prepare('INSERT INTO gift_list VALUES(1,?,?,?)').run('v1','2026-12-01',entries);
    migrate(legacy);
    migrate(legacy);
    const row=legacy.prepare('SELECT * FROM gift_list').get();
    assert.equal(row.name,'Новый год 2027');
    assert.equal(row.entries,entries);
    assert.equal(row.saved_at,'2026-12-01');
    assert.equal(row.revision,'v1');
    assert.equal(row.archived_at,null);
    legacy.exec('DELETE FROM gift_list');
    migrate(legacy);
    assert.equal(legacy.prepare('SELECT count(*) n FROM gift_list').get().n,0);
  } finally {legacy.close();}
});

test('Списки независимы, архив хранит снимок, восстановление возвращает актуальные визиты',async t=>{
  const call=await giftsApi(t,false);
  const ref=({listId,revision})=>({listId,revision});
  const read=list=>call('GET','?listId='+list.listId);
  const create=name=>call('POST','/lists',{name});
  const rows=[{phone:'89123456789',gift:'Сертификат'},{name:'Ольга Морозова'}];
  const fill=list=>call('PUT','',{...ref(list),rows});
  let a=await fill(await create('Новый год 2027'));
  let b=await create('  8   Марта  ');
  assert.equal(b.lists.find(l=>l.id===b.listId).name,'8 Марта');
  await call('POST','/lists',{name:'8 марта'},400);
  await call('POST','/lists',{name:'   '},400);
  await call('PUT','/lists',{...ref(b),name:'Новый год 2027'},400);
  await call('PUT','',{...ref(b),revision:a.revision,rows},409);
  await call('PUT','',{revision:a.revision,rows},400);
  const give={index:1,id:5,given:true};
  a=await call('PUT','/given',{...ref(a),...give});
  assert.equal(a.given.length,1);
  assert.deepEqual(a.waiting,[]);
  assert.equal((await call('POST','/preview',{...ref(b),rows})).given.length,0);
  b=await fill(b);
  assert.equal(b.given.length,0);
  assert.deepEqual(b.waiting.map(r=>r.id),[5]);
  const renamed=await call('PUT','/lists',{...ref(b),name:'VIP-клиенты'});
  assert.equal(renamed.lists.find(l=>l.id===b.listId).name,'VIP-клиенты');
  await call('DELETE','/lists',ref(b),409);
  const archived=await call('PUT','/lists',{...ref(a),archived:true});
  assert.ok(archived.lists.find(l=>l.id===a.listId).archivedAt);
  assert.ok(archived.appointments.length);
  db.exec("UPDATE visits SET status='cancelled' WHERE client_id IN (1,2)");
  assert.deepEqual((await read(a)).appointments,archived.appointments);
  assert.equal((await read(b)).appointments.length,0);
  for(const [method,path] of [['PUT',''],['POST','/preview'],['PUT','/choice'],['PUT','/given'],['DELETE','/recipient']]) {
    await call(method,path,{...ref(archived),...give,rows,choice:null},409);
  }
  const restored=await call('PUT','/lists',{...ref(archived),archived:false});
  assert.equal(restored.appointments.length,0);
  assert.equal(restored.given.length,1);
  await call('DELETE','/lists',ref(renamed));
  assert.equal((await read(a)).given.length,1);
  await call('GET','?listId='+b.listId,undefined,404);
  await call('DELETE','/lists',ref(restored));
  await call('PUT','',{...ref(restored),rows},404);
});
