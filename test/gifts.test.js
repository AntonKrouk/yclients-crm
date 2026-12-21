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
});
