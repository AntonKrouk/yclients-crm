'use strict';

const { db, MANUAL_LISTS } = require('./db');
const people = require('./people');
const { refusalCooldown } = require('./contact-schedule');

const DAY = 86400000;
const today = () => new Date().toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY);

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

// Задачи, добавленные администратором вручную (кнопка «+ в задачи» в «Клиентах» и
// «Конструкторе»), живут по своим правилам: не занимают дневной лимит и не снимаются
// автоматической уборкой. Человека выбрали осознанно — карточка висит, пока по ней не позвонят.
const NOT_MANUAL   = "COALESCE(source,'auto') <> 'manual'";

// Ровно те же правила — у фоллоу-апа новому клиенту и у «поздравить с ДР»: они не часть
// дневной нормы звонков и не снимаются автоматикой. У новичка — «написать всё равно надо»;
// у ДР — запись ПОСЛЕ дня рождения как раз и есть повод поздравить, снимать задачу из-за
// этой записи было бы абсурдом. Карточка висит, пока админ не отметит, что поздравил.
// Всё, что НЕ подпадает под эти случаи, движок считает своим и волен убирать.
const ENGINE_OWNED   = "COALESCE(source,'auto') <> 'manual' AND type NOT IN ('new_client','bday_congrats')";
// Тот же признак с префиксом таблицы — И БЕЗ «глубокого сна». Разница намеренная: уборку
// (запись клиента, пауза после звонка) спящие проходят наравне со всеми, а вот в подсчёт
// дневного лимита обычного обзвона не попадают — у них своя норма DEEP_SLEEP_TARGET.
// Иначе десять спящих забивали бы все слоты и обычные задачи перестали бы создаваться.
const ENGINE_OWNED_T = "COALESCE(t.source,'auto') <> 'manual' AND t.type NOT IN ('new_client','deep_sleep','bday_congrats')";

// Окно, в котором запись клиента засчитывается предыдущему звонку (то же число, что в
// sync.js). Константу дублируем, а не импортируем: sync.js сам требует rules.js, и ссылка
// назад замкнула бы модули в кольцо.
const BOOKING_ATTRIBUTION_DAYS = Number(process.env.CALL_ATTRIBUTION_DAYS) || 21;

// Не создаём дубль: если по клиенту уже есть открытая/отложенная задача такого типа
const hasOpen = db.prepare(
  `SELECT 1 FROM tasks WHERE client_id = ? AND type = ? AND status IN ('open','snoozed') LIMIT 1`
);
const insertTask = db.prepare(`
  INSERT INTO tasks (client_id, type, due_date, priority, status, reason, created_at)
  VALUES (?,?,?,?,'open',?, ?)
`);

// Порядок обхода типов при заполнении дневных слотов. Слоты раздаются ЧЕРЕДОВАНИЕМ:
// по одному кандидату каждого типа по кругу, пока лимит не исчерпан. Иначе список админа
// забивали бы неявки (их всегда хватает), а «пора записать» и реактивация не доходили бы
// до звонка вовсе. Порядок внутри круга = приоритет: свежая неявка важнее рутинной записи.
const TYPE_ORDER = ['no_show', 'rebook', 'reactivation'];

// opts.fill = false — режим обслуживания: снять отработанное и неактуальное, но НЕ добирать
// новых кандидатов. Набор задач формируется РАЗ В ДЕНЬ утренним синком: иначе список весь
// день держался бы ровно на десяти, и админ, разобрав его, тут же получал бы новую партию.
function generate(opts = {}) {
  const fill = opts.fill !== false;
  const nowIso = new Date().toISOString();

  // «Подтвердить визит» больше не создаём (админы подтверждают записи сами) — снимаем висящие
  db.prepare(`UPDATE tasks SET status='dismissed', closed_at=? WHERE type='confirm_visit' AND status IN ('open','snoozed')`)
    .run(nowIso);

  // Клиенты с пометкой «не беспокоить» в комментарии YClients — снимаем их открытые задачи
  db.prepare(`UPDATE tasks SET status='dismissed', closed_at=?
              WHERE status IN ('open','snoozed') AND ${NOT_MANUAL}
                AND client_id IN (SELECT id FROM clients WHERE COALESCE(do_not_call,0)=1)`)
    .run(nowIso);

  // Отложенные «перезвонить», чей срок ПРОШЁЛ, возвращаем в открытые ДО подсчёта слотов.
  // Отложенные на сегодня не трогаем: дашборд и так показывает их в списке задач
  // отдельной красной карточкой («перезвонить в 18:00»).
  db.prepare(`UPDATE tasks SET status='open'
              WHERE status='snoozed' AND date(due_date) < date('now','localtime')`).run();

  // Клиентов из ручных списков (VIP, «Депозит») ведут персонально — в автоматический
  // обзвон они не попадают. Исключаем и вторую карточку того же человека (в соседнем филиале),
  // иначе он вернулся бы оттуда. В выборках конструктора такие клиенты, наоборот, видны:
  // ручной обзвон по ним админ решает сам, а вот задачу движок ставить не должен.
  const manualIds = new Set();
  for (const table of Object.values(MANUAL_LISTS)) {
    for (const r of db.prepare(`SELECT client_id FROM ${table}`).all()) manualIds.add(r.client_id);
  }

  // Клиенты, стоящие в очереди списка-кампании обзвона. Звонок по ним уже спланирован и
  // лежит во вкладке «Обзвон»: автоматическая задача на того же человека — это второй
  // звонок по тому же поводу, один админ звонил бы по списку, другой по задачам.
  // В отличие от VIP это НЕ навсегда: считаем только активные списки и строки, по которым
  // ещё не отзвонились. Отработали строку или список ушёл в архив — человек возвращается
  // в обычный оборот, уже под обычной паузой после звонка (cooldownLeft ниже).
  const queuedIds = new Set(db.prepare(`
    SELECT m.client_id FROM list_members m JOIN lists l ON l.id = m.list_id
    WHERE l.status = 'active' AND m.status IN ('pending','snoozed')
  `).all().map(r => r.client_id));

  const clients = db.prepare(`
    SELECT id, name, phone, branch, first_visit, last_visit, avg_interval_days, predicted_next,
           visits_count, spent, favorite_staff, birth_date,
           COALESCE(free_client,0) AS free_client
    FROM clients WHERE COALESCE(do_not_call,0) = 0
  `).all();

  // «Не беспокоить» — свойство ЧЕЛОВЕКА, а флаг лежит в карточке, и карточку с флагом
  // выборка выше уже отсекла. Пока карточки не разровняли (это делает синк,
  // sync.spreadDncByPerson), вторая карточка человека выглядит здесь самостоятельным
  // клиентом: дублем её никто не считает, и она получает слот в обзвоне. Так Юлия Панова
  // вернулась в задачи «глубоким сном» с Мытнинской, когда запрет стоял на Баскове.
  // Ключи, а не id: карточка с флагом в выборку не попала, сверяем человека по телефону.
  const dncKeys = new Set(db.prepare(`SELECT id, phone FROM clients WHERE COALESCE(do_not_call,0) = 1`)
    .all().map(people.personKey));

  const upcomingByClient = db.prepare(`
    SELECT client_id, MIN(date) AS next_date
    FROM visits WHERE status = 'upcoming' AND date >= datetime('now')
    GROUP BY client_id
  `).all();
  const upMap = new Map(upcomingByClient.map(r => [r.client_id, r.next_date]));

  // --- Дедуп по филиалам: один человек ходит в оба филиала как ДВЕ карточки (разный
  // yclients_id, один телефон). Приоритетный филиал = где больше визитов; задачу ставим
  // только там, дубль в другом филиале подавляем. «Записан» считаем по ЛЮБОМУ филиалу.
  // Группировка общая с конструктором и карточкой клиента — см. src/people.js.
  // Последний звонок по каждой карточке. Сюда пишутся и задачи, и списки обзвона
  // (у списков task_id = NULL) — для паузы это одинаково «мы уже говорили с человеком».
  const lastCall = new Map();
  for (const r of db.prepare(`
    SELECT a.client_id, a.created_at, a.result, a.snooze_until FROM task_actions a
    WHERE a.created_at = (SELECT MAX(b.created_at) FROM task_actions b WHERE b.client_id = a.client_id)
  `).all()) {
    const prev = lastCall.get(r.client_id);
    if (!prev || r.created_at > prev.at) lastCall.set(r.client_id, { at: r.created_at, result: r.result, until: r.snooze_until });
  }

  const suppressed = new Set();      // id неприоритетных дублей — задачи не ставим
  const personBooked = new Set();    // id приоритетного, если человек записан в каком-то филиале
  const personCall = new Map();      // id карточки → последний звонок ЧЕЛОВЕКУ (по всем филиалам)
  const personNext = new Map();      // id карточки → ближайшая запись ЧЕЛОВЕКА (в любом филиале)
  const personLast = new Map();      // id карточки → последний визит ЧЕЛОВЕКА (в любом филиале)
  const manualPerson = new Set();    // все карточки человека, попавшего хотя бы в один ручной список
  const queuedPerson = new Set();    // все карточки человека, ждущего звонка в активном списке обзвона
  const groups = people.groupByPerson(clients);
  for (const arr of groups) {
    let call = null, next = null, last = null;
    for (const c of arr) {
      const own = lastCall.get(c.id);
      if (own && (!call || own.at > call.at)) call = own;
      const up = upMap.get(c.id);
      if (up && (!next || up < next)) next = up;
      // last_visit лежит в КАРТОЧКЕ, а человек ходит в оба филиала: у постоянного клиента
      // Мытнинской визит на Баскове иначе остаётся невидимым, и движок считает, что человек
      // пропал. Даты — ISO-строки в UTC, они сравнимы лексикографически.
      if (c.last_visit && (!last || c.last_visit > last)) last = c.last_visit;
    }
    if (call) for (const c of arr) personCall.set(c.id, call);
    if (next) for (const c of arr) personNext.set(c.id, next);
    if (last) for (const c of arr) personLast.set(c.id, last);
    // «Ходит без оплаты» (семья, портфолио) ведём так же, как ручные списки: не обзваниваем.
    // Сюда же — человек, у которого «не беспокоить» стоит в соседней карточке.
    if (arr.some(c => manualIds.has(c.id) || c.free_client || dncKeys.has(people.personKey(c))))
      for (const c of arr) manualPerson.add(c.id);
    if (arr.some(c => queuedIds.has(c.id))) for (const c of arr) queuedPerson.add(c.id);

    if (arr.length < 2) continue;
    for (let i = 1; i < arr.length; i++) suppressed.add(arr[i].id);
    if (arr.some(c => upMap.has(c.id))) personBooked.add(arr[0].id);
  }

  // Сколько дней паузы после звонка ещё не вышло (0 = можно звать снова).
  // Визит после звонка обнуляет паузу: человек в салоне побывал, дальше работаем как обычно.
  const cooldownLeft = (client, type) => {
    const call = personCall.get(client.id);
    if (!call) return 0;
    if (client.last_visit && new Date(client.last_visit) > new Date(call.at)) return 0;
    // У отказа с выбранной датой паузу задаёт админ, а не стандартные 90 дней.
    if (call.result === 'refused' && call.until) return refusalCooldown(call.until);
    const need = call.result === 'refused' ? REFUSAL_COOLDOWN_DAYS
      : call.result === 'no_calls' ? NO_CALLS_COOLDOWN_DAYS   // «просил не звонить» — пауза
      : (CALL_COOLDOWN_DAYS[type] || DEFAULT_COOLDOWN_DAYS);
    return Math.max(0, need - daysBetween(call.at.slice(0, 10), today()));
  };

  const dismissFor = (ids) => {
    const CH = 400;
    let n = 0;
    for (let i = 0; i < ids.length; i += CH) {
      const part = ids.slice(i, i + CH);
      n += db.prepare(`UPDATE tasks SET status='dismissed', closed_at=?
                       WHERE status IN ('open','snoozed') AND ${ENGINE_OWNED}
                         AND client_id IN (${part.map(() => '?').join(',')})`)
        .run(nowIso, ...part).changes;
    }
    return n;
  };

  // Снимаем ранее созданные задачи по неприоритетным дублям (чтобы не висели после включения дедупа)
  if (suppressed.size) dismissFor([...suppressed]);

  // Клиента добавили в ручной список или он ходит без оплаты — его задачи снимаем сразу
  if (manualPerson.size) {
    const n = dismissFor([...manualPerson]);
    if (n) console.log(`[rules] снято задач по клиентам из ручных списков: ${n}`);
  }

  // Клиента поставили в очередь обзвона — задачи по нему снимаем: звонок теперь ведётся
  // по списку. Маршруты создания списка делают то же самое сразу, здесь подстраховка на
  // случай, когда строка появилась мимо них (перенос базы, ручная правка, старые списки).
  if (queuedPerson.size) {
    const n = dismissFor([...queuedPerson]);
    if (n) console.log(`[rules] снято задач по клиентам из списков обзвона: ${n}`);
  }

  // Клиент записался (сам, через админа или из дашборда) — снимаем висящие задачи «позвонить
  // и записать». Создание новых мы и так пропускаем ниже, но уже открытые надо закрыть, иначе
  // админ звонит человеку, который сидит в журнале на следующей неделе.
  const booked = [...new Set([...upMap.keys(), ...personBooked])];
  if (booked.length) {
    logSelfBookings(booked, personNext, personCall, nowIso);
    const n = dismissFor(booked);
    if (n) console.log(`[rules] снято задач по уже записавшимся клиентам: ${n}`);
  }

  const lastNoShow = db.prepare(`
    SELECT client_id, MAX(date) AS d FROM visits WHERE status = 'no_show' GROUP BY client_id
  `).all();
  const noShowMap = new Map(lastNoShow.map(r => [r.client_id, r.d]));

  // Неявка «рассасывается» сама, когда человек приходит снова: звать его перезаписываться
  // после того, как он побывал в салоне, — прямая ошибка. Такие задачи могли и висеть с
  // прошлых прогонов (создали до визита), поэтому снимаем их наравне с проверкой ниже.
  // Отложенные не трогаем: там администратор договорился о времени звонка.
  const settledNoShow = db.prepare(`SELECT id, client_id FROM tasks
    WHERE status = 'open' AND type = 'no_show' AND ${NOT_MANUAL}`).all()
    .filter(t => {
      const ns = noShowMap.get(t.client_id);
      const last = personLast.get(t.client_id);
      return ns && last && last > ns;
    });
  if (settledNoShow.length) {
    const upd = db.prepare(`UPDATE tasks SET status='dismissed', closed_at=? WHERE id=?`);
    for (const t of settledNoShow) upd.run(nowIso, t.id);
    console.log(`[rules] снято неявок, после которых клиент уже приходил: ${settledNoShow.length}`);
  }

  // Клиенты, которых админ уже добавил в задачи вручную: движок их не дублирует —
  // иначе на одного человека висели бы две карточки, ручная и автоматическая.
  const manualOpen = new Set(db.prepare(
    `SELECT client_id FROM tasks WHERE status IN ('open','snoozed') AND COALESCE(source,'auto') = 'manual'`
  ).all().map(r => r.client_id));

  const now = today();
  const candidates = [];

  for (const c of clients) {
    if (suppressed.has(c.id)) continue;                 // дубль в неприоритетном филиале
    if (manualOpen.has(c.id)) continue;                 // админ уже добавил его в задачи руками
    if (manualPerson.has(c.id)) continue;               // VIP / «Депозит» ведут вручную
    if (queuedPerson.has(c.id)) continue;               // уже ждёт звонка в списке обзвона
    if (upMap.get(c.id) || personBooked.has(c.id)) continue; // записан в этом или другом филиале

    const frequent = c.avg_interval_days != null && c.avg_interval_days <= FREQUENT_DAYS ? 1 : 0;
    const base = { clientId: c.id, branch: c.branch || '', frequent, visits: c.visits_count || 0 };

    // 1) Свежая неявка, ПОСЛЕ КОТОРОЙ человек так и не появился → перезаписать
    // (старые неявки не трогаем — это шум).
    // Проверка «был ли визит после неявки» обязательна: без неё одна неявка порождала задачу
    // снова и снова, пока не истекут 30 дней. Живой случай — Алина Теплицкая: неявка 11.08,
    // визиты 30.08 и 06.09, и всё равно задача «не пришёл 11.08» создавалась 11.08, 26.08 и
    // 07.09, то есть администратор звал перезаписаться человека, который был в салоне вчера.
    // Визит считаем по ЧЕЛОВЕКУ: он мог прийти в соседний филиал, где у него своя карточка.
    const ns = noShowMap.get(c.id);
    const lastAnywhere = personLast.get(c.id) || c.last_visit;
    if (ns && daysBetween(ns, now) <= NO_SHOW_RECENT_DAYS && !(lastAnywhere && lastAnywhere > ns)) {
      // continue в любом случае: если по неявке пауза — не подсовываем этого же человека
      // под другим предлогом (реактивация/пора записать), это тот же звонок.
      if (!cooldownLeft(c, 'no_show')) {
        candidates.push({ ...base, type: 'no_show', priority: 1,
          reason: `Не пришёл ${new Date(ns).toLocaleDateString('ru-RU')}. Позвонить, перезаписать.` });
      }
      continue;
    }

    if (!c.last_visit || !c.avg_interval_days) continue;

    const sinceLast = daysBetween(c.last_visit, now);
    const overdue = c.predicted_next ? daysBetween(c.predicted_next, now) : null;

    // 2) Уходящий клиент (пропал недавно, но не совсем потерян) → реактивация
    if (sinceLast > c.avg_interval_days * CHURN_MULTIPLIER
        && sinceLast <= CHURN_MAX_DAYS
        && c.visits_count >= REACTIVATION_MIN_VISITS) {
      if (!cooldownLeft(c, 'reactivation')) {
        candidates.push({ ...base, type: 'reactivation', priority: 2,
          reason: `Не был ${sinceLast} дн. при норме ~${Math.round(c.avg_interval_days)} дн. Реактивация: узнать, всё ли ок, вернуть.` });
      }
      continue;
    }

    // 3) Пора записаться (прошёл прогноз next + grace, но ещё не «ушёл»).
    // Только по клиентам, у которых есть что называть периодичностью: три визита и больше,
    // и ритм не реже двух раз в год. Остальных — «был дважды за полтора года» — рутинным
    // обзвоном не берём, их место в конструкторе выборок, где список собирают руками.
    if (overdue !== null && overdue >= REBOOK_GRACE_DAYS && overdue <= REBOOK_MAX_OVERDUE
        && c.visits_count >= REBOOK_MIN_VISITS
        && c.avg_interval_days <= REBOOK_MAX_INTERVAL_DAYS
        && !cooldownLeft(c, 'rebook')) {
      candidates.push({ ...base, type: 'rebook', priority: 2,
        reason: `Обычно ходит раз в ~${Math.round(c.avg_interval_days)} дн., пора уже ${overdue} дн. назад. Позвонить, записать.` });
    }
  }

  // Очереди кандидатов: филиал → тип. Внутри типа порядок прежний — сперва «частые»
  // (ходят раз в месяц и чаще), затем по числу визитов.
  const byBranch = new Map();
  for (const cand of candidates) {
    if (!byBranch.has(cand.branch)) byBranch.set(cand.branch, new Map(TYPE_ORDER.map(t => [t, []])));
    byBranch.get(cand.branch).get(cand.type).push(cand);
  }

  // Уборка последствий: задачи, СОЗДАННЫЕ ПОСЛЕ звонка, — это и есть вернувшиеся клиенты.
  // Снимаем их, пока пауза не вышла. Задачу, по которой звонок и был сделан (создана раньше
  // звонка), не трогаем, отложенные (snoozed) — тоже: там пауза задана админом.
  // При отказе с явной датой снимаем и старые параллельные автозадачи по тому же человеку.
  const clientById = new Map(clients.map(c => [c.id, c]));
  const stale = db.prepare(`SELECT id, client_id, type, created_at FROM tasks WHERE status='open' AND ${ENGINE_OWNED}`)
    .all()
    .filter(t => {
      const call = personCall.get(t.client_id);
      const c = clientById.get(t.client_id);
      return call && c && cooldownLeft(c, t.type) > 0
        && (t.created_at > call.at || (call.result === 'refused' && call.until));
    });
  if (stale.length) {
    const upd = db.prepare(`UPDATE tasks SET status='dismissed', closed_at=? WHERE id=?`);
    for (const t of stale) upd.run(nowIso, t.id);
    console.log(`[rules] снято вернувшихся задач по недавно обзвоненным: ${stale.length}`);
  }

  // Фоллоу-апы новым клиентам и «поздравить с ДР» ставим ВСЕГДА, даже в промежуточных
  // прогонах: они не занимают дневной лимит. Новичку надо написать по свежим впечатлениям;
  // имениннику — поймать момент, пока он только что записался после своего ДР.
  const newbies = createNewClientTasks(groups, nowIso);
  const bdays = createBdayCongratsTasks(groups, nowIso);

  // Промежуточные прогоны (синк будущего каждые 30 мин, кнопка «Обновить») на этом
  // заканчиваются: они убирают отработанное, но новых людей в обзвон не добавляют. Дневной
  // набор задач формирует утренний полный синк — он и вызывает generate() без опций.
  if (!fill) return newbies + bdays;

  // Свободные слоты по филиалам: цель — DAILY_OPEN_TARGET открытых задач на филиал
  const openBy = new Map(db.prepare(`
    SELECT COALESCE(c.branch,'') AS b, COUNT(*) AS n
    FROM tasks t JOIN clients c ON c.id = t.client_id
    WHERE t.status = 'open' AND ${ENGINE_OWNED_T} GROUP BY COALESCE(c.branch,'')
  `).all().map(r => [r.b, r.n]));

  let created = 0;
  for (const [branch, queues] of byBranch) {
    for (const q of queues.values()) {
      q.sort((a, b) => (b.frequent - a.frequent) || (b.visits - a.visits));
    }
    let open = openBy.get(branch) || 0;
    // Круг за кругом берём по одному кандидату каждого типа. Пустой тип пропускаем —
    // его слоты достаются остальным, так что лимит заполняется всегда, если есть кого звать.
    while (open < DAILY_OPEN_TARGET) {
      let tookAny = false;
      for (const type of TYPE_ORDER) {
        if (open >= DAILY_OPEN_TARGET) break;
        const q = queues.get(type);
        while (q.length) {
          const cand = q.shift();
          if (hasOpen.get(cand.clientId, cand.type)) continue; // задача такого типа уже висит
          insertTask.run(cand.clientId, cand.type, today(), cand.priority, cand.reason, nowIso);
          open++; created++; tookAny = true;
          break;
        }
      }
      if (!tookAny) break; // кандидаты кончились раньше, чем слоты
    }
    openBy.set(branch, open);
  }

  return created + newbies + bdays + fillDeepSleep(clients, {
    now, nowIso, suppressed, manualOpen, manualPerson, queuedPerson, upMap,
    personBooked, personLast, cooldownLeft,
    taken: new Set(candidates.map(c => c.clientId)),
  });
}

// --- «Глубокий сон» ------------------------------------------------------------
// Добираем отдельную десятку на филиал из тех, кого обычные правила не берут. Очередь своя,
// слоты свои, на обычный обзвон не влияет. Вызывается только из полного утреннего прогона.
//
// Порядок внутри очереди — по ценности клиента: сперва сколько человек у нас оставил, затем
// сколько раз приходил, и лишь потом свежесть. Без ранжирования первыми в обзвон попадали бы
// случайные люди из хвоста базы, админ бы решил, что раздел бесполезен, и перестал в него
// заглядывать. `taken` — те, кого уже зовём по обычному поводу: двух задач на человека не ставим.
function fillDeepSleep(clients, ctx) {
  const { now, nowIso, suppressed, manualOpen, manualPerson, queuedPerson,
          upMap, personBooked, personLast, cooldownLeft, taken } = ctx;

  const byBranch = new Map();
  for (const c of clients) {
    if (suppressed.has(c.id) || taken.has(c.id)) continue;
    if (manualOpen.has(c.id) || manualPerson.has(c.id) || queuedPerson.has(c.id)) continue;
    if (upMap.get(c.id) || personBooked.has(c.id)) continue;   // уже записан — будить незачем

    // Визит считаем по ЧЕЛОВЕКУ: у клиента может быть карточка во втором филиале, и там он
    // был месяц назад. Ни одного визита вообще — звонить не о чем, повода нет.
    const last = personLast.get(c.id) || c.last_visit;
    if (!last) continue;
    const sinceLast = daysBetween(last, now);
    if (sinceLast < DEEP_SLEEP_MIN_DAYS || sinceLast > DEEP_SLEEP_MAX_DAYS) continue;
    if (cooldownLeft(c, 'deep_sleep')) continue;

    const visits = c.visits_count || 0;
    const branch = c.branch || '';
    if (!byBranch.has(branch)) byBranch.set(branch, []);
    byBranch.get(branch).push({
      clientId: c.id, spent: c.spent || 0, visits, sinceLast,
      reason: `Не был ${sinceLast} дн., визитов ${visits}. Глубокий сон: напомнить о себе, вернуть.`,
    });
  }

  const openBy = new Map(db.prepare(`
    SELECT COALESCE(c.branch,'') AS b, COUNT(*) AS n
    FROM tasks t JOIN clients c ON c.id = t.client_id
    WHERE t.status = 'open' AND t.type = 'deep_sleep' GROUP BY COALESCE(c.branch,'')
  `).all().map(r => [r.b, r.n]));

  let created = 0;
  for (const [branch, queue] of byBranch) {
    queue.sort((a, b) => (b.spent - a.spent) || (b.visits - a.visits) || (a.sinceLast - b.sinceLast));
    let open = openBy.get(branch) || 0;
    for (const cand of queue) {
      if (open >= DEEP_SLEEP_TARGET) break;
      if (hasOpen.get(cand.clientId, 'deep_sleep')) continue;
      // priority 3 — низкий: в общей сортировке списка спящие идут после обычных задач
      insertTask.run(cand.clientId, 'deep_sleep', today(), 3, cand.reason, nowIso);
      open++; created++;
    }
  }
  if (created) console.log(`[rules] «глубокий сон»: создано задач ${created}`);
  return created;
}

// --- «Записался без звонка» ----------------------------------------------------
// Задача снимается, когда человек оказывается записан: звонить тому, кто уже в журнале,
// незачем. Но снятие было молчаливым, и работа пропадала из виду — самый наглядный случай:
// Павел Паскарь, задача создана утром 07.09, к обеду запись на 08.09 появилась в YClients,
// задача ушла в dismissed, и в «Обзоре» о нём не осталось ни строки.
// Теперь каждое такое снятие остаётся строкой в task_closures: её считает сводка и
// показывает журнал «Обзора».
// Звонки, после которых человек записался в окно атрибуции, сюда НЕ пишем — они уже видны
// в журнале как «Записан», и вторая строка была бы двойным счётом одной и той же записи.
const insertClosure = db.prepare(`
  INSERT OR IGNORE INTO task_closures (task_id, client_id, visit_date, created_at) VALUES (?,?,?,?)
`);

function logSelfBookings(ids, personNext, personCall, nowIso) {
  const nowDay = today();
  const CH = 400;
  let n = 0;
  for (let i = 0; i < ids.length; i += CH) {
    const part = ids.slice(i, i + CH);
    const rows = db.prepare(`SELECT id, client_id FROM tasks
      WHERE status IN ('open','snoozed') AND ${ENGINE_OWNED}
        AND client_id IN (${part.map(() => '?').join(',')})`).all(...part);
    for (const t of rows) {
      const call = personCall.get(t.client_id);
      if (call && daysBetween(call.at.slice(0, 10), nowDay) <= BOOKING_ATTRIBUTION_DAYS) continue;
      n += insertClosure.run(t.id, t.client_id, personNext.get(t.client_id) || null, nowIso).changes;
    }
  }
  if (n) console.log(`[rules] записались без звонка (задача снята): ${n}`);
  return n;
}

// --- Новые клиенты: фоллоу-ап на следующий день после первого визита ----------
// Человек впервые побывал в салоне — назавтра администратор пишет ему сообщение:
// как всё прошло, всё ли понравилось, приглашение прийти снова. Это не звонок и не
// часть дневной нормы обзвона, поэтому задача создаётся вне слотов и вне пауз после
// звонков, а снять её может только сам админ, отметив «Написал».
//
// «Впервые» считаем по ПЕРВОМУ ЗАВЕРШЁННОМУ визиту человека, а не карточки: в YClients
// один человек заведён отдельной карточкой в каждом филиале, и визит на Мытнинской после
// давнего визита на Баскове — не первый. Поэтому берём группу карточек (см. people.js)
// и самую раннюю дату по ней.
//
// Оговорка: если ВСЯ история клиента старше загруженного окна визитов, он выглядит новым.
// База держит несколько лет, так что случай редкий, а цена ошибки — лишнее дружелюбное
// сообщение постоянному клиенту.
// Точка отсчёта раздела: день, когда он впервые отработал на сервере. Всем, кто побывал
// в салоне впервые ДО этой даты, админы фоллоу-ап уже написали руками — задним числом
// поднимать их не надо, иначе на выкате в списке разом окажется недельная пачка людей.
// Дата фиксируется в meta один раз и дальше не меняется (при необходимости её можно
// поправить руками: UPDATE meta SET value='YYYY-MM-DD' WHERE key='new_client_since').
function newClientSince() {
  const row = db.prepare("SELECT value FROM meta WHERE key = 'new_client_since'").get();
  if (row && row.value) return row.value;
  const d = today();
  db.prepare("INSERT INTO meta(key,value) VALUES('new_client_since',?)").run(d);
  console.log(`[rules] раздел New включён с ${d} — первые визиты раньше этой даты не берём`);
  return d;
}

function createNewClientTasks(groups, nowIso) {
  // Один фоллоу-ап на человека за всю жизнь — проверяем задачи ЛЮБОГО статуса, иначе
  // отработанная (done) карточка вернулась бы следующим же прогоном.
  const everHad = new Set(
    db.prepare(`SELECT DISTINCT client_id FROM tasks WHERE type = 'new_client'`).all().map(r => r.client_id)
  );
  const now = today();
  const since = newClientSince();
  let created = 0;

  for (const arr of groups) {
    if (arr.some(c => everHad.has(c.id))) continue;

    // карточка того филиала, где человек побывал в первый раз — туда и ставим задачу
    const visited = arr.filter(c => c.first_visit);
    if (!visited.length) continue;
    const card = visited.reduce((a, b) => (a.first_visit <= b.first_visit ? a : b));

    const day = card.first_visit.slice(0, 10);
    if (day < since) continue;                            // был у нас до запуска раздела — ему уже написали
    const age = daysBetween(day, now);
    if (age < 1 || age > NEW_CLIENT_MAX_DAYS) continue;   // сегодняшних ещё рано, старых уже поздно

    const when = new Date(card.first_visit).toLocaleDateString('ru-RU');
    const staff = card.favorite_staff ? `, мастер ${card.favorite_staff}` : '';
    insertTask.run(card.id, 'new_client', now, 1,
      `Первый визит ${when}${staff}. Написать фоллоу-ап: как всё прошло, пригласить снова.`, nowIso);
    created++;
  }
  if (created) console.log(`[rules] фоллоу-апов новым клиентам создано: ${created}`);
  return created;
}

// Фиксируем точку отсчёта сразу при старте сервера, а не при первом прогоне генерации:
// иначе выкат вечером, а первый синк утром — и те, кто пришёл в день выката, пропали бы.
newClientSince();

// --- «Поздравить с ДР» --------------------------------------------------------
// Календарный день по Москве: салон живёт по МСК, а toISOString() даёт UTC — после 21:00
// МСК «сегодня» уехало бы на вчера, и окно 7 дней после ДР съезжало бы на сутки.
const mskDay = (raw) => new Date(raw).toLocaleDateString('sv-SE', { timeZone: 'Europe/Moscow' });
const mskToday = () => mskDay(Date.now());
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

// Настоящая запись на услугу: не отмена, не заглушка «др», и в строке есть услуга.
// Пустой service + kind≠birthday бывает у старых заглушек до колонки kind — их нельзя
// принимать ни за «был в салоне», ни за «записался на услугу» (иначе именинник с фиолетовой
// «др» в журнале навсегда лишался бы задачи «поздравить»).
const isServiceVisit = (v) => v && v.status !== 'cancelled'
  && v.kind !== 'birthday' && String(v.service || '').trim() !== '';

const inBdayWindow = (bday, day) => {
  const n = daysBetween(bday, day);
  return n >= 1 && n <= BDAY_CONGRATS_WINDOW_DAYS;
};

// Задача «поздравить с ДР»: вне дневного лимита, как фоллоу-ап новичку. Создаём всегда
// (и в промежуточных прогонах) — повод появляется в момент записи после ДР.
function createBdayCongratsTasks(groups, nowIso) {
  const now = mskToday();
  const yearStart = `${now.slice(0, 4)}-01-01`;
  // Один раз за год на человека: иначе после «Поздравил» задача вернулась бы следующим прогоном.
  const everHad = new Set(
    db.prepare(`SELECT DISTINCT client_id FROM tasks
                WHERE type = 'bday_congrats' AND substr(created_at,1,10) >= ?`)
      .all(yearStart).map(r => r.client_id)
  );

  // Все визиты по карточкам с датой рождения — одним запросом, дальше режем по человеку.
  const withBirth = groups.filter(arr => arr.some(c => c.birth_date) && !arr.some(c => everHad.has(c.id)));
  if (!withBirth.length) return 0;

  const allIds = withBirth.flatMap(arr => arr.map(c => c.id));
  const visitsByClient = new Map();
  const CH = 400;
  for (let i = 0; i < allIds.length; i += CH) {
    const part = allIds.slice(i, i + CH);
    const rows = db.prepare(`
      SELECT client_id, date, booked_at, status, COALESCE(kind,'') AS kind, service
      FROM visits
      WHERE client_id IN (${part.map(() => '?').join(',')})
        AND status <> 'cancelled'
    `).all(...part);
    for (const v of rows) {
      if (!visitsByClient.has(v.client_id)) visitsByClient.set(v.client_id, []);
      visitsByClient.get(v.client_id).push(v);
    }
  }

  let created = 0;
  for (const arr of withBirth) {
    const birth = arr.map(c => c.birth_date).filter(Boolean)[0];
    const bday = lastBirthdayOnOrBefore(birth, now);
    if (!bday) continue;

    const age = daysBetween(bday, now);
    // В сам день ДР ещё рано (могли прийти сегодня). После 7 дней окно закрыто.
    if (age < 1 || age > BDAY_CONGRATS_WINDOW_DAYS) continue;

    const visits = arr.flatMap(c => visitsByClient.get(c.id) || []);
    const serviceVisits = visits.filter(isServiceVisit);

    // В сам день ДР уже записан на услугу или был в салоне — поздравлять «опосля» незачем.
    const onBday = serviceVisits.some(v => mskDay(v.date) === bday);
    if (onBday) continue;

    // Повод — запись на услугу в окне 1..7 дней после ДР:
    //  • создали запись в эти дни (booked_at), ИЛИ
    //  • визит стоит на день в этом окне, а создали запись не раньше самого ДР
    //    (заранее за месяц — не повод; «записали на сегодня» после ДР — повод).
    // Кейс 10.11.2026: ДР 7.11, записали на 10.11 — задача должна появиться сразу.
    const bookedAfter = serviceVisits.filter(v => {
      const visitDay = mskDay(v.date);
      const bookDay = v.booked_at ? mskDay(v.booked_at) : visitDay;
      if (inBdayWindow(bday, bookDay)) return true;
      return inBdayWindow(bday, visitDay) && daysBetween(bday, bookDay) >= 0;
    });
    if (!bookedAfter.length) continue;

    // Карточка того филиала, куда записался после ДР (приоритет — самая ранняя такая запись).
    bookedAfter.sort((a, b) => String(a.booked_at || a.date).localeCompare(String(b.booked_at || b.date)));
    const hit = bookedAfter[0];
    const card = arr.find(c => c.id === hit.client_id) || arr[0];
    const bdayLabel = new Date(bday + 'T12:00:00').toLocaleDateString('ru-RU');
    const bookLabel = new Date((hit.booked_at || hit.date)).toLocaleDateString('ru-RU');
    const svc = (hit.service || '').trim();
    insertTask.run(card.id, 'bday_congrats', now, 1,
      `ДР был ${bdayLabel}, в тот день не был. Записался ${bookLabel}` +
      (svc ? ` на «${svc}»` : '') +
      `. Поздравить с днём рождения.`, nowIso);
    created++;
  }
  if (created) console.log(`[rules] «поздравить с ДР»: создано задач ${created}`);
  return created;
}

module.exports = { generate, createBdayCongratsTasks, lastBirthdayOnOrBefore };
