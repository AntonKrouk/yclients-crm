'use strict';

const { personKey, normPhone, isRealPhone } = require('./people');
const { nameIndex } = require('./gift-names');
const crypto = require('node:crypto');

function invalid(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function validateRows(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 3000) invalid('Выберите от 1 до 3 000 строк.');
  return rows.map(row => {
    const clean = {};
    for (const [field, max] of Object.entries({name:180,phone:60,gift:300})) {
      const value = row?.[field] ?? '';
      if (typeof value !== 'string' || value.length > max) invalid('Проверьте выбранные столбцы и длину значений.');
      clean[field] = value.trim();
    }
    if (!clean.name && !clean.phone && !clean.gift) invalid('В списке есть пустые строки.');
    if (row.choice != null) {
      const {id,phone} = row.choice;
      if (clean.phone || !clean.name || !Number.isSafeInteger(id) || id<1 ||
          typeof phone!=='string' || phone.length>60) invalid('Проверьте выбранную карточку клиента.');
      clean.choice={id,phone};
    }
    return clean;
  });
}

function uniqueNames(rows) {
  const names=new Map();
  for (const row of rows) {
    if (!row.name || row.phone) continue;
    names.set(row.name,names.has(row.name) ? null : row);
  }
  return names;
}

function directory(db) {
  const cards = new Map(), clients = new Map();
  for (const c of db.prepare('SELECT id, name, phone, branch FROM clients ORDER BY visits_count DESC, id').iterate()) {
    c.key = personKey(c);
    cards.set(c.id,c);
    if (!clients.has(c.key)) clients.set(c.key,c);
  }
  return {cards,clients,matchName:nameIndex(cards.values())};
}

function matchRecipients(db, rows, {previous=[],input=[],lookup}={}) {
  const result = { total:rows.length, booked:0, duplicates:0, appointments:[], waiting:[], issues:[], given:[],
    stats:{phone:0,exact:0,cleaned:0,manual:0} };
  const recipients = new Map();
  if (!rows.length) return {result,recipients};
  const {cards,clients,matchName}=lookup || directory(db);
  // При замене файла переносим выдачу по человеку, независимо от порядка строк и салона.
  const issued = new Map(previous.filter(r=>r.givenAt && r.givenKey).map(r=>[r.givenKey,r.givenAt]));
  const oldNames=uniqueNames(previous), newNames=uniqueNames(rows);
  for (const [index,row] of rows.entries()) {
    const old = newNames.get(row.name)===row && oldNames.get(row.name);
    if (old?.choice && !Object.hasOwn(input[index] || {}, 'choice')) {
      const card=cards.get(old.choice.id);
      if (card && normPhone(card.phone)===normPhone(old.choice.phone)) row.choice=old.choice;
    }
    const digits = normPhone(row.phone);
    let client, reason, candidates, method='phone';
    if (row.phone) {
      // Не откатываемся на ФИО, если номер указан, но не найден.
      if (!/^\+?[\d\s().-]+$/.test(row.phone) || !isRealPhone(digits) || digits.length > 15) reason = 'Проверьте телефон';
      else client = clients.get(personKey(row));
    } else if (row.choice) {
      const selected=cards.get(row.choice.id);
      if (selected && normPhone(selected.phone)===normPhone(row.choice.phone)) client=selected;
      else reason='Карточка изменилась. Выберите клиента заново';
      method='manual';
    } else {
      ({client,reason,candidates,method}=matchName(row.name));
    }
    if (client && row.givenKey && row.givenKey!==client.key) {
      client=null;
      reason='Получатель изменился. Проверьте выдачу подарка';
    }
    if (!client) {
      const issue={...row,index,candidates,reason:reason || 'Номер не найден'};
      result.issues.push(issue);
      if (row.givenAt) result.given.push(issue);
      continue;
    }
    result.stats[method]++;
    const key = client.key;
    if (!recipients.has(key)) {
      recipients.set(key,{index,key,id:client.id, name:client.name || row.name || 'Без имени', phone:client.phone,
        gifts:[], byName:!row.phone, sourceName:row.name, sourceNames:[], indices:[], visits:0,method,manual:[]});
      if (issued.has(key)) {
        row.givenAt=issued.get(key);
        row.givenKey=key;
      }
    } else result.duplicates++;
    const person = recipients.get(key);
    person.indices.push(index);
    if (row.name && !person.sourceNames.includes(row.name)) person.sourceNames.push(row.name);
    if (row.givenAt) {
      row.givenKey=key;
      person.givenAt=row.givenAt;
    }
    if (method==='manual') person.manual.push({index,name:row.name});
    if (row.gift && !person.gifts.includes(row.gift)) person.gifts.push(row.gift);
    if (row.phone) { person.byName=false; person.method='phone'; }
  }

  for (const person of recipients.values()) if (person.givenAt) result.given.push(person);
  result.given.sort((a,b)=>b.givenAt.localeCompare(a.givenAt));
  return {result,recipients};
}

function schedule(db, rows, now = new Date(), options) {
  const {result,recipients}=matchRecipients(db,rows,options);
  // Выдача закрывает все визиты человека в этом списке, в том числе в другом салоне.
  // В исходных строках и в result.given получатель остаётся.
  for (const [key,person] of recipients) if (person.givenAt) recipients.delete(key);
  if (!recipients.size) return result;
  // Расписание определяет только раздел показа. Оставляем весь текущий день
  // по Москве, даже если время начала прошло или визит уже закрыли в YCLIENTS.
  const nowIso=now.toISOString();
  const today=new Date(now.getTime()+3*3600000).toISOString().slice(0,10);
  const from=new Date(today+'T00:00:00+03:00').toISOString();
  const visits = db.prepare(`SELECT c.id, c.phone, v.date, v.status, COALESCE(NULLIF(v.branch,''), c.branch, '') AS branch
    FROM visits v JOIN clients c ON c.id=v.client_id
    WHERE v.date>=? AND (v.status='upcoming' OR (v.status='completed' AND v.date<=?))
      AND COALESCE(v.kind,'visit')!='birthday'
    ORDER BY v.date, v.id`);
  const seen = new Map();
  for (const v of visits.iterate(from,nowIso)) {
    const key = personKey(v), recipient = recipients.get(key);
    if (!recipient) continue;
    const local = new Date(Date.parse(v.date) + 3*3600000).toISOString();
    const day = local.slice(0,10), time = local.slice(11,16);
    const slot = JSON.stringify([key,day,v.branch]);
    let item=seen.get(slot);
    if (!item) {
      recipient.visits++;
      item={...recipient,day,times:[],branch:v.branch,attended:false};
      result.appointments.push(item);
      seen.set(slot,item);
    }
    if (!item.times.includes(time)) item.times.push(time);
    if (v.status==='completed') item.attended=true;
  }
  for (const person of recipients.values()) if (!person.visits) result.waiting.push(person);
  result.booked = recipients.size - result.waiting.length;
  return result;
}

// У каждого списка своя версия. В архиве выдачи и визиты зафиксированы на дату завершения.
function registerGifts(app, db) {
  const catalog=db.prepare(`SELECT id,name,archived_at AS archivedAt FROM gift_list
    ORDER BY archived_at IS NOT NULL, archived_at DESC, id`);
  const read=db.prepare('SELECT * FROM gift_list WHERE id=?');
  const save=db.prepare(`UPDATE gift_list SET revision=?,saved_at=?,entries=?
    WHERE id=? AND revision=? AND archived_at IS NULL`);
  function conflict() {
    invalid('Список изменился. Обновите данные и повторите действие.',409);
  }
  function getList(id) {
    if (!Number.isSafeInteger(id) || id<1) invalid('Выберите список подарков.');
    const list=read.get(id);
    if (!list) invalid('Этот список уже удалён.',404);
    return list;
  }
  function checkedList(req) {
    const list=getList(req.body?.listId);
    if (req.body.revision!==list.revision) conflict();
    return list;
  }
  function view(id, result) {
    const lists=catalog.all();
    const listId=id ?? lists[0]?.id ?? null;
    if (!listId) return {lists,listId,...schedule(db,[])};
    const list=getList(listId);
    const data=result || (list.archived_at ? JSON.parse(list.snapshot) : schedule(db,JSON.parse(list.entries)));
    return {lists,listId,revision:list.revision,savedAt:list.saved_at,...data};
  }
  function listName(value) {
    const name=typeof value==='string' ? value.trim().replace(/\s+/g,' ').normalize('NFC') : '';
    if (!name || name.length>100) invalid('Введите название от 1 до 100 символов.');
    return [name,name.toLowerCase()];
  }
  function handle(fn) {
    return (req,res) => {
      res.set('Cache-Control','no-store');
      try { res.json(fn(req)); }
      catch (err) {
        if (err.errcode===2067) return res.status(400).json({error:'Такой список уже есть. Проверьте также архив.'});
        if (!err.status) console.error('[gifts]',err.message);
        res.status(err.status || 500).json({error:err.status ? err.message : 'Не удалось прочитать список подарков'});
      }
    };
  }
  app.get('/api/gifts',handle(req => view(req.query.listId===undefined ? null : Number(req.query.listId))));
  app.post('/api/gifts/lists',handle(req=>{
    const name=listName(req.body?.name);
    const created=db.prepare('INSERT INTO gift_list(name,name_key,revision) VALUES(?,?,?)').run(...name,crypto.randomUUID());
    return view(created.lastInsertRowid);
  }));
  app.put('/api/gifts/lists',handle(req=>{
    const list=checkedList(req);
    const {name,archived}=req.body;
    const version=crypto.randomUUID();
    let updated;
    if (name!==undefined && archived===undefined) {
      updated=db.prepare('UPDATE gift_list SET name=?,name_key=?,revision=? WHERE id=? AND revision=?')
        .run(...listName(name),version,list.id,list.revision);
    } else if (typeof archived==='boolean' && name===undefined) {
      if (archived===Boolean(list.archived_at)) conflict();
      const now=new Date();
      const snapshot=archived ? JSON.stringify(schedule(db,JSON.parse(list.entries),now)) : null;
      updated=db.prepare('UPDATE gift_list SET archived_at=?,snapshot=?,revision=? WHERE id=? AND revision=?')
        .run(archived ? now.toISOString() : null,snapshot,version,list.id,list.revision);
    } else invalid('Выберите действие со списком.');
    if (!updated.changes) conflict();
    return view(list.id);
  }));
  app.delete('/api/gifts/lists',handle(req=>{
    const list=checkedList(req);
    if (!db.prepare('DELETE FROM gift_list WHERE id=? AND revision=?').run(list.id,list.revision).changes) conflict();
    return view();
  }));
  function store(req, action) {
    const current=checkedList(req);
    if (current.archived_at) invalid('Список в архиве. Сначала восстановите его.',409);
    const {index,choice,rows:input,given,id,phone}=req.body;
    const previous=JSON.parse(current.entries);
    const importing=action==='preview' || action==='replace';
    const rows=importing ? validateRows(input) : previous;
    const options=importing ? {previous,input} : {};
    if (action==='add') {
      if (!Number.isSafeInteger(id) || id<1 || typeof phone!=='string') invalid('Выберите клиента из результатов поиска.');
      if (rows.length>=3000) invalid('В списке уже 3 000 строк. Выберите другой список.');
      options.lookup=directory(db);
      const card=options.lookup.cards.get(id);
      const digits=normPhone(card?.phone);
      if (!card || digits!==normPhone(phone)) invalid('Карточка изменилась. Найдите клиента заново.',409);
      const {recipients}=matchRecipients(db,rows,options);
      if (recipients.has(card.key) || rows.some(r=>r.givenKey===card.key)) invalid('Клиент уже есть в этом списке.',409);
      // Для карточки без номера сохраняем явный выбор, чтобы не привязать подарок к тёзке.
      const row=isRealPhone(digits) ? {phone:digits.slice(-10)} :
        {name:card.name?.trim().slice(0,180) || 'Без имени',choice:{id,phone:card.phone || ''}};
      rows.push(validateRows([row])[0]);
    } else if (!importing) {
      if (!Number.isInteger(index) || !rows[index]) invalid('Проверьте строку списка.');
      if (action==='choice') {
        if (choice===undefined) invalid('Выберите карточку клиента.');
        rows[index].choice=validateRows([{...rows[index],choice}])[0].choice;
      } else {
        options.lookup=directory(db);
        const {result,recipients}=matchRecipients(db,rows,options);
        const person=Array.from(recipients.values()).find(p=>p.index===index) ||
          result.issues.find(p=>p.index===index);
        if (!person || (person.id ?? null)!==id) invalid('Клиент изменился. Проверьте список.',409);
        const indices=person.indices || [index];
        if (action==='remove') {
          for (const i of indices.reverse()) rows.splice(i,1);
        } else {
          if (typeof given!=='boolean') invalid('Укажите статус подарка.');
          for (const i of indices) {
            delete rows[i].givenAt;
            delete rows[i].givenKey;
          }
          if (given) {
            rows[index].givenAt=new Date().toISOString();
            if (person.id) rows[index].givenKey=personKey(person);
          }
        }
      }
    }
    const result = schedule(db,rows,new Date(),options);
    if (action==='preview') return result;
    if (importing && req.body.expectedGiven!==undefined && req.body.expectedGiven!==result.given.length) {
      invalid('Количество выдач изменилось. Проверьте файл заново.',409);
    }
    if (result.issues.some(r=>r.choice && (importing || (action==='choice' && r.index===index)))) invalid('Карточка изменилась. Выберите клиента заново.',409);
    if (importing && result.issues.length === rows.length) invalid('Ни один клиент не найден. Проверьте столбцы.');
    const revision = crypto.randomUUID(), savedAt = importing || action==='add' ? new Date().toISOString() : current.saved_at;
    if (!save.run(revision,savedAt,JSON.stringify(rows),current.id,current.revision).changes) conflict();
    return view(current.id,result);
  }
  app.post('/api/gifts/preview',handle(req=>store(req,'preview')));
  app.put('/api/gifts',handle(req=>store(req,'replace')));
  app.put('/api/gifts/choice',handle(req=>store(req,'choice')));
  app.put('/api/gifts/given',handle(req=>store(req,'given')));
  app.post('/api/gifts/recipient',handle(req=>store(req,'add')));
  app.delete('/api/gifts/recipient',handle(req=>store(req,'remove')));
}
module.exports = { schedule, validateRows, registerGifts };
