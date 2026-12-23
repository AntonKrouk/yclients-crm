'use strict';

const { db, MANUAL_LISTS } = require('./db');
const { histories, scheduled, mskDay, daysBetween } = require('./task-history');
const { refusalCooldown } = require('./contact-schedule');

const today = () => mskDay(Date.now());

// Настройки логики (можно вынести в env позже)
const DAILY_OPEN_TARGET = 10;     // держим не больше N открытых задач на филиал: невыполненные висят, новые догружаются до N
const FREQUENT_DAYS = 31;         // «частый» клиент = ходит не реже раза в месяц, ему приоритет в очереди
const REBOOK_GRACE_DAYS = 3;      // «пора записаться» = прошёл прогноз + N дней
const REBOOK_MAX_OVERDUE = 60;    // если просрочка больше — это уже реактивация, не рутинный дозвон
const CHURN_MULTIPLIER = 2;       // «уходящий» = не был дольше 2× средней периодичности
const NO_SHOW_RECENT_DAYS = 30;   // неявку зовём перезаписывать только если она свежая
const CHURN_MAX_DAYS = 180;       // не был дольше — считаем потерянным, задачу не создаём (не заваливаем список)
const REACTIVATION_MIN_VISITS = 2; // реактивируем только тех, кто ходил не разово

// «Пора записать» опирается на среднюю периодичность, а по двум визитам это не периодичность,
// а просто расстояние между ними. Клиент, зашедший дважды с разницей в полтора года, получал
// задачу «обычно ходит раз в ~560 дн., пора уже 15 дн. назад» — и такие карточки занимали
// больше половины дневного лимита, вытесняя тех, кто действительно ходит регулярно.
// Поэтому рутинный дозвон делаем только по клиентам с внятным ритмом.
const REBOOK_MIN_VISITS = 3;          // по двум точкам ритма не бывает
const REBOOK_MAX_INTERVAL_DAYS = 180; // ходит реже двух раз в год — это не рутина, а ручной обзвон

// --- «Глубокий сон» ------------------------------------------------------------
// Отдельная очередь для тех, кого правила выше отсекают как шум: был один-два раза, ходит
// реже двух раз в год, пропал дольше полугода. Своя дневная норма, в DAILY_OPEN_TARGET не
// входит и с обычным обзвоном за слоты не конкурирует — основной список остаётся чистым,
// а это лежит рядом как необязательная работа «когда разобрано главное».
// Зачем понадобилось: 16.09.2026 по Баскову движок не создал НИ ОДНОЙ задачи. Филиал
// обзвонен плотно, все недавние — на паузе, а ужесточение «пора записать» от 07.09
// (коммит 84eff80) срезало остаток: 10-12 задач в день до 08.09, затем 2-5, потом ноль.
// Пул спящих на порядок больше дневной нормы и не кончится.
//
// Нормы сужены 20.09.2026, через четыре дня работы раздела. Что показали цифры:
//  - «сон» съел 50 звонков из 148 (треть всего обзвона) при нуле явных записей, тогда как
//    рядом лежали 68 отложенных «перезвонить» по Мытнинской — а они дают 25% записей;
//  - в полосе 365-730 дней лежит БОЛЬШЕ ПОЛОВИНЫ пула (889 из 1626 карточек по Баскову,
//    776 из 1495 по Мытнинской) при вдвое меньшем чеке и вдвое меньшем числе визитов;
//  - очередь сортируется по ценности, поэтому широкое окно пускало в топ-10 дорогого,
//    но пропавшего два года назад — его место должен занимать такой же дорогой, но
//    пропавший полгода назад: шанс вернуть несопоставим.
// Пул от сужения не кончится: в окне 90-365 остаётся ~730 карточек на филиал, это пять
// месяцев работы при норме 5, и он пополняется теми, кто переходит границу трёх месяцев.
// Конверсию самого раздела судить пока рано — атрибуция записи идёт 21 день, а звонкам
// 17-20.09 всего несколько суток. Вернуться к цифрам в середине октября.
const DEEP_SLEEP_TARGET = 5;          // своя норма на филиал, отдельно от DAILY_OPEN_TARGET
const DEEP_SLEEP_MIN_DAYS = 90;       // раньше трёх месяцев человек ещё не «спит»
const DEEP_SLEEP_MAX_DAYS = 365;      // дальше года не будим: это уже холодный звонок по старой базе

// Пауза после звонка. Без неё обработанный клиент возвращался в список на СЛЕДУЮЩЕМ ЖЕ
// прогоне генерации (кнопка «Обновить», крон каждые 30 мин): задача уходит в статус done,
// а причина — неявка или просрочка записи — никуда не девается, и человек снова первый
// в очереди. Админы видели, как разобранный список тут же наполняется теми же людьми.
// Теперь звонок «закрывает» клиента на срок ниже — и по ВСЕМ его карточкам (Басков +
// Мытнинская), чтобы второй филиал не звонил следом.
const CALL_COOLDOWN_DAYS = { no_show: 14, rebook: 14, reactivation: 60, deep_sleep: 180 };
const REFUSAL_COOLDOWN_DAYS = 90; // «Отказ» — разговор состоялся, повторять его скоро незачем
const NO_CALLS_COOLDOWN_DAYS = 60; // «Просил не звонить» — пауза, но не навсегда
const DEFAULT_COOLDOWN_DAYS = 14;

// Сколько дней после первого визита ещё берём человека в фоллоу-ап. Пишем на СЛЕДУЮЩИЙ
// день, но окно шире суток — чтобы не потерять тех, у кого утренний синк в свой день
// не отработал (сеть, перезапуск, выходной сервера).
const NEW_CLIENT_MAX_DAYS = 7;

// --- «Поздравить с ДР» --------------------------------------------------------
// Если у человека в карточке есть дата рождения (та же, что на вкладке «ДР»), и в течение
// 7 дней ПОСЛЕ дня рождения он записался на услугу, а в сам день ДР не был записан и не
// приходил в салон — ставим задачу «поздравить с ДР». Смысл: в день рождения уже
// поздравили бы лично; раз пришёл/записался позже — повод не упустить. Напоминания о ДР
// в журнале YClients (kind='birthday', без услуг) визитом и записью на услугу не считаем.
const BDAY_CONGRATS_WINDOW_DAYS = 7;

// Окно, в котором запись клиента засчитывается предыдущему звонку (то же число, что в
// sync.js). Константу дублируем, а не импортируем: sync.js сам требует rules.js, и ссылка
// назад замкнула бы модули в кольцо.
const BOOKING_ATTRIBUTION_DAYS = Number(process.env.CALL_ATTRIBUTION_DAYS) || 21;

const insertTask = db.prepare(`
  INSERT INTO tasks (client_id, type, due_date, priority, status, reason, created_at)
  VALUES (?,?,?,?,'open',?, ?)
`);

// Порядок обхода типов при заполнении дневных слотов. Слоты раздаются ЧЕРЕДОВАНИЕМ:
// по одному кандидату каждого типа по кругу, пока лимит не исчерпан. Иначе список админа
// забивали бы неявки (их всегда хватает), а «пора записать» и реактивация не доходили бы
// до звонка вовсе. Порядок внутри круга = приоритет: свежая неявка важнее рутинной записи.
const TYPE_ORDER = ['no_show', 'rebook', 'reactivation'];

function newClientSince() {
  const row = db.prepare("SELECT value FROM meta WHERE key = 'new_client_since'").get();
  if (row && row.value) return row.value;
  const d = today();
  db.prepare("INSERT INTO meta(key,value) VALUES('new_client_since',?)").run(d);
  console.log(`[rules] раздел New включён с ${d} — первые визиты раньше этой даты не берём`);
  return d;
}

newClientSince();

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

// Последний наступивший день рождения относительно «сегодня» (YYYY-MM-DD по МСК).
// 29 февраля в невисокосный год считаем 28-го — как на вкладке «ДР».
function lastBirthdayOnOrBefore(birthDate, todayStr) {
  const md = String(birthDate || '').slice(5, 10); // MM-DD
  if (!/^\d{2}-\d{2}$/.test(md)) return null;
  const y = Number(todayStr.slice(0, 4));
  const dayIn = (year) => {
    if (md === '02-29' && !isLeap(year)) return `${year}-02-28`;
    return `${year}-${md}`;
  };
  let d = dayIn(y);
  if (d > todayStr) d = dayIn(y - 1);
  return d;
}

const inBdayWindow = (bday, day) => {
  const n = daysBetween(bday, day);
  return n >= 1 && n <= BDAY_CONGRATS_WINDOW_DAYS;
};
const ruDate = date => mskDay(date).split('-').reverse().join('.');
function birthdayCandidate(p, day) {
  const bday = p.birth && lastBirthdayOnOrBefore(p.birth,day);
  if (!bday || !inBdayWindow(bday,day)) return;
  let hit;
  for (const v of p.birthdayVisits) {
    const visitDay = mskDay(v.date);
    if (visitDay === bday) return;
    if (v.status === 'no_show') continue;
    const at = v.booked_at || v.date;
    const booked = mskDay(at);
    if ((inBdayWindow(bday,booked) || (inBdayWindow(bday,visitDay) && booked >= bday))
        && (!hit || at < (hit.booked_at || hit.date))) hit = v;
  }
  if (hit) return {type:'bday_congrats',priority:1,clientId:hit.client_id,
    reason:`ДР был ${ruDate(bday)}, в тот день не был. Записался ${ruDate(hit.booked_at || hit.date)} на «${hit.service}». Поздравить с днём рождения.`};
}

function newCandidate(p, day, since) {
  if (!p.first || p.count !== 1) return;
  const first = mskDay(p.first.date);
  const age = daysBetween(first,day);
  if (first < since || age < 1 || age > NEW_CLIENT_MAX_DAYS) return;
  const staff = p.cards.find(c=>c.id === p.first.client_id)?.favorite_staff;
  return {type:'new_client',priority:1,clientId:p.first.client_id,
    reason:`Первый визит ${ruDate(first)}${staff ? ', мастер '+staff : ''}. Написать, узнать, как всё прошло.`};
}

function paused(p, type, day) {
  const call = p.call;
  if (!call) return false;
  if (call.result === 'refused' && call.snooze_until) return refusalCooldown(call.snooze_until) > 0;
  if (call.result !== 'no_calls' && p.last?.date > call.created_at) return false;
  const need = call.result === 'refused' ? REFUSAL_COOLDOWN_DAYS
    : call.result === 'no_calls' ? NO_CALLS_COOLDOWN_DAYS
    : CALL_COOLDOWN_DAYS[type] || DEFAULT_COOLDOWN_DAYS;
  return daysBetween(mskDay(call.created_at),day) < need;
}

// Решение одно и для проверки вчерашней задачи, и для выдачи новой. Филиал
// выбирает основная карточка, а давность и ритм рассчитываются по всем визитам.
function callCandidate(p, day) {
  if (p.next || p.excluded) return;
  const iv = p.interval;
  const base = {clientId:p.main.id, branch:p.main.branch || '', visits:p.count,
    frequent:iv && iv <= FREQUENT_DAYS ? 1 : 0, priority:2};
  if (p.missed && daysBetween(mskDay(p.missed),day) <= NO_SHOW_RECENT_DAYS &&
      (!p.last || p.last.date <= p.missed)) {
    if (paused(p,'no_show',day)) return;
    return {...base,type:'no_show',priority:1,reason:`Не пришёл ${ruDate(p.missed)}. Позвонить, перезаписать.`};
  }
  if (!p.last) return;
  const since = daysBetween(mskDay(p.last.date),day);
  const overdue = since - Math.round(iv);
  if (iv > 0 && since > iv * CHURN_MULTIPLIER && since <= CHURN_MAX_DAYS && p.count >= REACTIVATION_MIN_VISITS) {
    if (paused(p,'reactivation',day)) return;
    return {...base,type:'reactivation',reason:`Не был ${since} дн. при норме ~${Math.round(iv)} дн. Реактивация: узнать, всё ли ок, вернуть.`};
  }
  if (iv > 0 && iv <= REBOOK_MAX_INTERVAL_DAYS && p.count >= REBOOK_MIN_VISITS &&
      overdue >= REBOOK_GRACE_DAYS && overdue <= REBOOK_MAX_OVERDUE) {
    if (paused(p,'rebook',day)) return;
    return {...base,type:'rebook',reason:`Обычно ходит раз в ~${Math.round(iv)} дн., пора уже ${overdue} дн. назад. Позвонить, записать.`};
  }
  if (since >= DEEP_SLEEP_MIN_DAYS && since <= DEEP_SLEEP_MAX_DAYS && !paused(p,'deep_sleep',day)) {
    return {...base,type:'deep_sleep',priority:3,spent:p.spent,since,
      reason:`Не был ${since} дн., визитов ${p.count}. Глубокий сон: напомнить о себе, вернуть.`};
  }
}

const closeTask = db.prepare("UPDATE tasks SET status='dismissed', closed_at=? WHERE id=?");
const setReason = db.prepare('UPDATE tasks SET reason=? WHERE id=?');
const insertClosure = db.prepare(`INSERT OR IGNORE INTO task_closures
  (task_id,client_id,visit_date,created_at) VALUES (?,?,?,?)`);
const special = type => type === 'new_client' || type === 'bday_congrats';
const manual = t => t.source === 'manual' || t.type === 'manual';
const insert = (c,day,now) => insertTask.run(c.clientId,c.type,day,c.priority,c.reason,now);

// Обновление экрана проверяет только людей с активными задачами. Синхронизация
// дополнительно ищет новичков и именинников, утренний запуск заполняет очереди.
function reconcile({fill=true,reviewOnly=false,birthdaysOnly=false,focus,now=new Date().toISOString()}={}) {
  const day = mskDay(now);
  const active = db.prepare(`SELECT t.id,t.client_id,t.type,t.source,t.status,t.was_snoozed,t.created_at,t.due_date,
    t.reason,c.phone,a.result AS last_result,a.snooze_until
    FROM tasks t JOIN clients c ON c.id=t.client_id
    LEFT JOIN task_actions a ON a.id=(SELECT id FROM task_actions WHERE task_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1)
    WHERE t.status IN ('open','snoozed') ORDER BY t.id`).all();
  const byId = histories(db,now,focus || (reviewOnly ? active : null));
  if (!byId.size) return {created:0,reopened:0};
  const persons = new Set(byId.values());
  for (const p of persons) p.tasks = [];
  for (const t of active) byId.get(t.client_id)?.tasks.push(t);
  const exclude = id => {const p = byId.get(id); if (p) p.excluded = true;};
  for (const table of Object.values(MANUAL_LISTS)) {
    for (const r of db.prepare('SELECT client_id FROM '+table).iterate()) exclude(r.client_id);
  }
  for (const r of db.prepare(`SELECT m.client_id FROM list_members m JOIN lists l ON l.id=m.list_id
      WHERE l.status='active' AND m.status IN ('pending','snoozed')`).iterate()) exclude(r.client_id);
  for (const r of db.prepare(`SELECT id,client_id,created_at,result,snooze_until FROM task_actions
      WHERE created_at IS NOT NULL ORDER BY id`).iterate()) {
    const p = byId.get(r.client_id);
    if (p && (!p.call || r.created_at >= p.call.created_at)) p.call = r;
  }
  const since = newClientSince();
  for (const r of db.prepare(`SELECT client_id,type,created_at FROM tasks WHERE type IN ('new_client','bday_congrats')`).iterate()) {
    const p = byId.get(r.client_id);
    if (!p) continue;
    if (r.type === 'new_client') p.hadNew = true;
    else if (p.birth && r.created_at && mskDay(r.created_at) >= lastBirthdayOnOrBefore(p.birth,day)) p.hadBirthday = true;
  }
  const queues = new Map();
  let created = 0, reopened = 0;
  const reopen = db.prepare("UPDATE tasks SET status='open', was_snoozed=1 WHERE id=?");
  for (const p of persons) {
    const blocked = p.cards.some(c => c.do_not_call);
    if (p.cards.some(c => c.free_client)) p.excluded = true;
    // Дату, выбранную администратором, сохраняем и после перехода snoozed → open.
    // Явный запрет контакта имеет приоритет. Ручные задачи не меняем.
    const reserved = p.tasks.some(t => manual(t) || scheduled(t));
    const auto = p.tasks.filter(t => !manual(t) && !scheduled(t));
    if (!birthdaysOnly) for (const t of p.tasks) {
      if (blocked && !manual(t)) { closeTask.run(now,t.id); continue; }
      if (t.status === 'snoozed' && t.due_date && t.due_date.slice(0,10) < day) {
        reopen.run(t.id);
        reopened++;
      }
    }
    if (blocked) continue;
    if (birthdaysOnly && p.tasks.length) continue;
    let candidate;
    if (!reserved) {
      const current = type => auto.some(t=>t.type===type);
      if (!p.hadBirthday || current('bday_congrats')) candidate = birthdayCandidate(p,day);
      if (!candidate && !birthdaysOnly && (!p.hadNew || current('new_client'))) candidate = newCandidate(p,day,since);
      if (!candidate && !birthdaysOnly) candidate = callCandidate(p,day);
    }
    // Оставляем одну подходящую задачу вместе с её черновиком и историей.
    // Не выдаём заново старый повод после следующего посещения.
    let kept = false;
    for (const t of auto) {
      const visited = p.last && t.created_at && p.last.date > t.created_at;
      if (!kept && candidate?.type === t.type && candidate.clientId === t.client_id &&
          (special(t.type) || !visited)) {
        if (t.reason !== candidate.reason) setReason.run(candidate.reason,t.id);
        kept = true;
      } else {
        if (!special(t.type) && !reserved && !p.excluded && p.next &&
            (!p.call || daysBetween(mskDay(p.call.created_at),day) > BOOKING_ATTRIBUTION_DAYS)) {
          insertClosure.run(t.id,t.client_id,p.next.date,now);
        }
        closeTask.run(now,t.id);
      }
    }
    if (!candidate || kept || reviewOnly) continue;
    if (special(candidate.type)) {
      if (!(candidate.type === 'new_client' ? p.hadNew : p.hadBirthday)) {
        insert(candidate,day,now);
        created++;
      }
    } else if (fill) {
      const b = candidate.branch;
      if (!queues.has(b)) queues.set(b,new Map([...TYPE_ORDER,'deep_sleep'].map(k=>[k,[]])));
      queues.get(b).get(candidate.type).push(candidate);
    }
  }
  if (fill && !reviewOnly && !birthdaysOnly) created += fillQueues(queues,day,now);
  return {created,reopened};
}

function fillQueues(queues,day,now) {
  const counts = db.prepare(`SELECT COALESCE(c.branch,'') AS branch, t.type='deep_sleep' AS deep, COUNT(*) AS n
    FROM tasks t JOIN clients c ON c.id=t.client_id WHERE t.status='open'
    AND COALESCE(t.source,'auto') <> 'manual' AND t.type NOT IN ('manual','new_client','bday_congrats')
    GROUP BY 1,2`).all();
  let created = 0;
  for (const [branch,q] of queues) {
    const existing = deep => counts.find(r=>r.branch===branch && r.deep===deep)?.n || 0;
    for (const type of TYPE_ORDER) q.get(type).sort((a,b)=>b.frequent-a.frequent || b.visits-a.visits);
    let remaining = DAILY_OPEN_TARGET - existing(0);
    while (remaining > 0 && TYPE_ORDER.some(t=>q.get(t).length)) {
      for (const type of TYPE_ORDER) {
        if (remaining <= 0) break;
        const c = q.get(type).shift();
        if (c) {insert(c,day,now); remaining--; created++;}
      }
    }
    const deep = q.get('deep_sleep').sort((a,b)=>b.spent-a.spent || b.visits-a.visits || a.since-b.since);
    for (const c of deep.slice(0,Math.max(0,DEEP_SLEEP_TARGET-existing(1)))) {
      insert(c,day,now);
      created++;
    }
  }
  return created;
}

function runRules(options) {
  db.exec('SAVEPOINT task_rules');
  try {
    const result = reconcile(options);
    db.exec('RELEASE task_rules');
    return result;
  } catch (e) {
    db.exec('ROLLBACK TO task_rules; RELEASE task_rules');
    throw e;
  }
}
function generate({fill=true}={}) { return runRules({fill}).created; }
function reviewTasks() { return runRules({reviewOnly:true,fill:false}).reopened; }
function createBdayCongratsTasks(groups,now) {
  const focus = groups.flat().map(c=>({client_id:c.id,phone:c.phone}));
  return runRules({birthdaysOnly:true,fill:false,focus,now}).created;
}
module.exports = {generate,reviewTasks,createBdayCongratsTasks,lastBirthdayOnOrBefore};
