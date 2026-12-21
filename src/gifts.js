'use strict';

const { personKey, normPhone, isRealPhone } = require('./people');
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
    return clean;
  });
}

// Сверяем ФИО без учёта порядка слов. По одному имени выбирать человека опасно.
function fullName(name) {
  const tokens = String(name || '').toLowerCase().replace(/ё/g, 'е').trim().split(/\s+/);
  return tokens.filter(t => /\p{L}{2}/u.test(t)).length >= 2 ? tokens.sort().join(' ') : '';
}

function schedule(db, rows, now = new Date()) {
  const result = { total:rows.length, duplicates:0, appointments:[], waiting:[], issues:[] };
  if (!rows.length) return result;
  const byName = new Map(), clients = new Map();
  for (const c of db.prepare('SELECT id, name, phone FROM clients ORDER BY visits_count DESC, id').iterate()) {
    const key = personKey(c);
    if (!clients.has(key)) clients.set(key, c);
    const name = fullName(c.name);
    if (!name) continue;
    if (!byName.has(name)) byName.set(name, new Map());
    byName.get(name).set(key, c);
  }
  const recipients = new Map();
  for (const row of rows) {
    const digits = normPhone(row.phone);
    let client, reason;
    if (row.phone) {
      // Не откатываемся на ФИО, если номер указан, но не найден.
      if (!/^\+?[\d\s().-]+$/.test(row.phone) || !isRealPhone(digits) || digits.length > 15) reason = 'Проверьте телефон';
      else client = clients.get(personKey(row));
    } else {
      const name = fullName(row.name);
      const candidates = byName.get(name);
      if (!name) reason = 'Нужны телефон или полное имя';
      else if (candidates?.size > 1) reason = 'Несколько клиентов с таким ФИО';
      else client = candidates?.values().next().value;
    }
    if (!client) {
      result.issues.push({...row, reason:reason || (row.phone ? 'Номер не найден' : 'ФИО не найдено')});
      continue;
    }
    const key = personKey(client);
    if (!recipients.has(key)) {
      recipients.set(key,{id:client.id, name:client.name || row.name || 'Без имени', phone:client.phone,
        gifts:[], byName:!row.phone, sourceName:row.name, visits:0});
    } else result.duplicates++;
    const person = recipients.get(key);
    if (row.gift && !person.gifts.includes(row.gift)) person.gifts.push(row.gift);
    if (row.phone) person.byName=false;
  }

  // Даты в visits хранятся в UTC. Группируем услуги по дню в Петербурге и салону визита.
  const visits = db.prepare(`SELECT c.id, c.phone, v.date, COALESCE(NULLIF(v.branch,''), c.branch, '') AS branch
    FROM visits v JOIN clients c ON c.id=v.client_id
    WHERE v.status='upcoming' AND v.date>=? AND COALESCE(v.kind,'visit')!='birthday'
    ORDER BY v.date, v.id`);
  const seen = new Map();
  for (const v of visits.iterate(now.toISOString())) {
    const key = personKey(v), recipient = recipients.get(key);
    if (!recipient) continue;
    const local = new Date(Date.parse(v.date) + 3*3600000).toISOString();
    const day = local.slice(0,10), time = local.slice(11,16);
    const slot = JSON.stringify([key,day,v.branch]);
    if (seen.has(slot)) {
      const times = seen.get(slot).times;
      if (!times.includes(time)) times.push(time);
      continue;
    }
    recipient.visits++;
    const item = {...recipient,day,times:[time],branch:v.branch};
    result.appointments.push(item);
    seen.set(slot,item);
  }
  for (const person of recipients.values()) if (!person.visits) result.waiting.push(person);
  result.booked = recipients.size - result.waiting.length;
  return result;
}

// Один общий список. В базе только выбранные колонки, исходный файл остаётся в браузере.
// Пересчёт при чтении учитывает переносы, отмены и новые карточки после синхронизации.
function registerGifts(app, db) {
  const read = db.prepare('SELECT revision, saved_at, entries FROM gift_list WHERE id=1');
  const save = db.prepare(`INSERT INTO gift_list(id,revision,saved_at,entries) VALUES(1,?,?,?)
    ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, saved_at=excluded.saved_at, entries=excluded.entries
    WHERE gift_list.revision=?`);
  function handle(fn) {
    return (req,res) => {
      res.set('Cache-Control','no-store');
      try { res.json(fn(req)); }
      catch (err) {
        if (!err.status) console.error('[gifts]',err.message);
        res.status(err.status || 500).json({error:err.status ? err.message : 'Не удалось прочитать список подарков'});
      }
    };
  }
  app.get('/api/gifts',handle(() => {
    const current = read.get();
    return {revision:current?.revision || '',savedAt:current?.saved_at,...schedule(db,current ? JSON.parse(current.entries) : [])};
  }));
  app.post('/api/gifts/preview',handle(req => schedule(db,validateRows(req.body?.rows))));
  app.put('/api/gifts',handle(req => {
    const rows = validateRows(req.body?.rows);
    if (req.body.revision !== (read.get()?.revision || '')) invalid('Список уже изменился. Откройте «Подарки» заново и проверьте список.',409);
    const result = schedule(db,rows);
    if (result.issues.length === rows.length) invalid('Ни один клиент не найден. Проверьте столбцы.');
    const revision = crypto.randomUUID(), savedAt = new Date().toISOString();
    if (!save.run(revision,savedAt,JSON.stringify(rows),req.body.revision).changes) invalid('Список уже изменился. Обновите страницу.',409);
    return {revision,savedAt,...result};
  }));
}
module.exports = { schedule, validateRows, registerGifts };
