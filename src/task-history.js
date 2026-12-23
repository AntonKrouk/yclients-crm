'use strict';

const { groupByPerson, personKey } = require('./people');
const { isSnoozedResult } = require('./contact-schedule');
const DAY = 86400000;
const mskDay = value => new Date(new Date(value).getTime() + 3 * 3600000).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// Один и тот же критерий для отбора задач, предупреждений и учёта записи после звонка.
// В старых строках kind может отсутствовать, а у заглушек нет названия услуги.
const serviceSQL = "COALESCE(v.kind,'') <> 'birthday' AND length(trim(COALESCE(v.service,''), char(9,10,13,32,160))) > 0";
const scheduled = t => t.status === 'snoozed' || (t.status === 'open' &&
  (t.was_snoozed === 1 || isSnoozedResult(t.last_result, t.snooze_until)));

// Для мгновенной уборки при добавлении в списки. Переносы из старых версий
// уже могут иметь статус open, проверяем и последний результат по этой задаче.
const unscheduledSQL = `status='open' AND COALESCE(was_snoozed,0)=0 AND NOT EXISTS (
  SELECT 1 FROM task_actions a WHERE a.id=(SELECT id FROM task_actions WHERE task_id=tasks.id
    ORDER BY created_at DESC,id DESC LIMIT 1)
    AND (a.result IN ('callback','no_answer','no_calls') OR (a.result='refused' AND a.snooze_until IS NOT NULL))
)`;

// На экране читаем только историю нужных людей, при полном расчёте — одним проходом.
// Телефоны нормализуются ровно так же, как при объединении карточек в CRM.
function histories(db, now, focus) {
  const selected = focus && new Set(focus.map(t => personKey({id:t.client_id,phone:t.phone})));
  const byId = new Map();
  if (selected && !selected.size) return byId;
  const fields = `SELECT id, phone, branch, visits_count, first_visit, last_visit,
    avg_interval_days, spent, favorite_staff, birth_date, free_client, do_not_call FROM clients`;
  const cards = [];
  if (selected) {
    const card = db.prepare(fields+' WHERE id=?');
    for (const c of db.prepare('SELECT id,phone FROM clients').iterate()) {
      if (selected.has(personKey(c))) cards.push(card.get(c.id));
    }
  } else cards.push(...db.prepare(fields).all());
  for (const group of groupByPerson(cards)) {
    const p = { cards:group, main:group[0], days:new Set(), first:null, last:null,
      next:null, missed:null, birthdayVisits:[], hasPast:false };
    for (const c of group) byId.set(c.id,p);
  }
  const ids = [...byId.keys()];
  const query = `SELECT v.client_id, v.date, v.status, v.kind, v.branch, v.service, v.booked_at,
    (${serviceSQL}) AS real FROM visits v WHERE v.date IS NOT NULL`;
  function collect(v) {
    const p = byId.get(v.client_id);
    if (!p || !Number.isFinite(Date.parse(v.date))) return;
    if (v.date <= now) p.hasPast = true;
    if (!v.real || v.status === 'cancelled') return;
    if (p.birth && v.date >= birthdayStart) p.birthdayVisits.push(v);
    if (v.status === 'no_show') {
      if (v.date <= now && (!p.missed || v.date > p.missed)) p.missed = v.date;
    } else if (v.status === 'upcoming' && v.date >= now) {
      if (!p.next || v.date < p.next.date) p.next = v;
    } else if (v.date <= now && (v.status === 'completed' || (v.status === 'upcoming' && v.kind === 'visit'))) {
      p.days.add(mskDay(v.date));
      if (!p.first || v.date < p.first.date) p.first = v;
      if (!p.last || v.date > p.last.date) p.last = v;
    }
  }
  const birthdayStart = new Date(Date.parse(now) - 9*DAY).toISOString();
  const persons = new Set(byId.values());
  for (const p of persons) p.birth = p.cards.find(c=>c.birth_date)?.birth_date;
  if (selected) {
    for (let i=0; i<ids.length; i+=400) {
      const part = ids.slice(i,i+400);
      for (const v of db.prepare(query+' AND v.client_id IN ('+part.map(()=>'?').join(',')+')').iterate(...part)) collect(v);
    }
  } else {
    for (const v of db.prepare(query).iterate()) collect(v);
  }
  for (const p of persons) {
    // Старые импортированные карточки иногда содержат только сводку без строк визитов.
    // Если журнал есть, он важнее сохранённых агрегатов, в том числе после отмены.
    if (!p.hasPast) {
      for (const c of p.cards) {
        if (c.first_visit && (!p.first || c.first_visit < p.first.date)) p.first = {date:c.first_visit,client_id:c.id,branch:c.branch};
        if (c.last_visit && (!p.last || c.last_visit > p.last.date)) p.last = {date:c.last_visit,client_id:c.id,branch:c.branch};
      }
    }
    p.count = p.hasPast ? p.days.size : p.cards.reduce((n,c)=>n+(c.visits_count||0),0);
    p.interval = p.count > 1 && p.first && p.last
      ? daysBetween(mskDay(p.first.date),mskDay(p.last.date))/(p.count-1)
      : !p.hasPast ? p.main.avg_interval_days : null;
    p.spent = p.cards.reduce((n,c)=>n+(c.spent||0),0);
    for (const v of [p.last,p.next]) {
      if (v && !v.branch) v.branch = p.cards.find(c=>c.id === v.client_id)?.branch;
    }
  }
  return byId;
}

function taskDetails(db, rows, now = new Date().toISOString()) {
  const byId = histories(db,now,rows);
  const event = v => v ? {date:v.date,branch:v.branch} : null;
  return rows.map(t => {
    const p = byId.get(t.client_id);
    const followup = scheduled(t);
    const since = t.created_at || t.contact_at;
    return {...t, visits_count:p.count, last_visit:p.last?.date || null, avg_interval_days:p.interval,
      callback_at:followup ? t.due_date : null,
      visited_since:since && p.last?.date > since ? event(p.last) : null,
      unmarked_visit:p.last?.status === 'upcoming',
      next_visit:event(p.next)};
  });
}
module.exports = { histories, scheduled, serviceSQL, unscheduledSQL, taskDetails, mskDay, daysBetween };
