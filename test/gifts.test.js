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
    ['2030-01-02',['01:00','02:00'],'Мытнинская',1],['2030-01-03',['14:00'],'Басков',2]]);
  assert.deepEqual(d.appointments[0].gifts,['Крем','Сертификат']);
  assert.deepEqual(d.waiting.map(r=>r.id),[5]);
  assert.deepEqual(d.issues.map(r=>r.reason),['Несколько клиентов с таким ФИО','Нужны телефон или полное имя','Номер не найден','Проверьте телефон']);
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
test('Предпросмотр без записи, сохранение, защита от замены и обновление после отмены и переноса',async t=>{
  const app=express(); app.use(express.json()); registerGifts(app,db);
  const srv=app.listen(0,'127.0.0.1');
  await new Promise((ok,fail)=>{srv.once('listening',ok);srv.once('error',fail);});
  t.after(()=>srv.close());
  const call=async(method='GET',suffix='',body,status=200)=>{
    const response=await fetch('http://127.0.0.1:'+srv.address().port+'/api/gifts'+suffix,
      {method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal(response.status,status);
    return response.json();
  };
  const upload={rows:[{phone:'89123456789',gift:'Крем',other:'Скрыто'}],revision:''};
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
  const preview=await call('POST','/preview',{rows:[{...ambiguous,choice}]});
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
