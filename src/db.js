'use strict';

const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

// На Timeweb/локально путь к данным через DATA_DIR (persistent volume), иначе рядом с проектом.
// Относительный DATA_DIR раскрываем от КОРНЯ ПРОЕКТА, а не от cwd процесса —
// иначе при запуске из другой папки база уедет не туда и данные «потеряются».
const rawDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DATA_DIR = path.isAbsolute(rawDir) ? rawDir : path.resolve(__dirname, '..', rawDir);
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'crm.db'));

// Базу открывают два процесса: CRM и витрина для клиентов (portal/). Без ожидания второй
// получает «database is locked» мгновенно — например, отзыв клиента во время утреннего
// синка падал бы с ошибкой. 5 секунд с запасом перекрывают любую запись синка.
db.exec('PRAGMA busy_timeout = 5000');

// Юникод-aware нижний регистр: встроенные SQLite lower()/LIKE приводят к строчным
// ТОЛЬКО латиницу, кириллица остаётся как есть → поиск по «Алексей» не находил «Смирнов Алексей».
// JS toLowerCase() корректно фолдит кириллицу. Используем lower_u() во всех поисковых LIKE.
db.function('lower_u', (s) => (s == null ? null : String(s).toLowerCase()));
db.function('is_yandex_maps', s => require('./booking-source').isYandexMaps(s) ? 1 : 0);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS clients (
    id                  INTEGER PRIMARY KEY,
    yclients_id         INTEGER UNIQUE,
    name                TEXT,
    phone               TEXT,
    first_visit         TEXT,
    last_visit          TEXT,
    visits_count        INTEGER DEFAULT 0,
    spent               REAL DEFAULT 0,
    avg_interval_days   REAL,
    predicted_next      TEXT,
    favorite_staff      TEXT,
    favorite_service    TEXT,
    updated_at          TEXT
  );

  CREATE TABLE IF NOT EXISTS visits (
    id                  INTEGER PRIMARY KEY,
    yclients_record_id  INTEGER UNIQUE,
    client_id           INTEGER REFERENCES clients(id),
    date                TEXT,           -- ISO
    service             TEXT,
    staff               TEXT,
    cost                REAL DEFAULT 0,
    status              TEXT            -- completed | upcoming | no_show | cancelled
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id                  INTEGER PRIMARY KEY,
    client_id           INTEGER REFERENCES clients(id),
    type                TEXT,           -- confirm_visit | rebook | reactivation | no_show
    due_date            TEXT,
    priority            INTEGER DEFAULT 2,  -- 1 высокий .. 3 низкий
    status              TEXT DEFAULT 'open', -- open | done | snoozed
    reason              TEXT,
    assigned_to         TEXT,
    created_at          TEXT,
    closed_at           TEXT
  );

  CREATE TABLE IF NOT EXISTS task_actions (
    id                  INTEGER PRIMARY KEY,
    task_id             INTEGER REFERENCES tasks(id),
    client_id           INTEGER REFERENCES clients(id),
    admin               TEXT,
    result              TEXT,           -- booked | callback | refused | no_answer | wrong_number | done
    note                TEXT,
    created_at          TEXT
  );

  -- Задача, снятая потому, что человек записался ПОМИМО CRM: сам через онлайн-запись или
  -- администратор завёл запись прямо в YClients. Раньше это происходило молча — карточка
  -- просто исчезала из списка задач, и в «Обзоре» от неё не оставалось следа: список за день
  -- таял, а по журналу выходило, что по этим людям никто не работал. Одна строка на снятую
  -- задачу. Звонки, после которых человек записался в окно атрибуции, сюда НЕ попадают —
  -- они и так живут в журнале как «Записан» (task_actions.auto_booked).
  CREATE TABLE IF NOT EXISTS task_closures (
    id          INTEGER PRIMARY KEY,
    task_id     INTEGER UNIQUE REFERENCES tasks(id),
    client_id   INTEGER REFERENCES clients(id),
    visit_date  TEXT,           -- запись, из-за которой задача снята (ISO)
    created_at  TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_closures_created ON task_closures(created_at);

  CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT
  );

  -- Списки-кампании обзвона, собранные через конструктор выборок
  CREATE TABLE IF NOT EXISTS lists (
    id          INTEGER PRIMARY KEY,
    name        TEXT,
    filter_json TEXT,
    assignee    TEXT,                   -- ответственный админ за проработку списка
    status      TEXT DEFAULT 'active',  -- active | archived
    created_at  TEXT
  );

  CREATE TABLE IF NOT EXISTS list_members (
    id            INTEGER PRIMARY KEY,
    list_id       INTEGER REFERENCES lists(id),
    client_id     INTEGER REFERENCES clients(id),
    status        TEXT DEFAULT 'pending',  -- pending | done | snoozed
    result        TEXT,
    note          TEXT,
    admin         TEXT,
    match_visits  INTEGER,
    match_spent   REAL,
    updated_at    TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_lm_list ON list_members(list_id);

  -- Прайс-лист услуг из YClients (для подсказок в конструкторе, включая услуги без визитов)
  CREATE TABLE IF NOT EXISTS services (
    id          INTEGER PRIMARY KEY,
    yc_id       INTEGER,
    company_id  INTEGER,
    branch      TEXT,
    title       TEXT,
    category    TEXT,
    price_min   REAL,
    price_max   REAL,
    active      INTEGER DEFAULT 1,
    updated_at  TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_services_uniq ON services(company_id, yc_id);

  -- Покупки товаров. Приходят двумя путями: внутри записи (goods_transactions в /records —
  -- клиент купил шампунь на визите) и отдельной продажей на кассе без записи (/transactions
  -- + состав документа из /company/{id}/sale/{doc}). Сертификаты YClients продаёт как товар,
  -- поэтому они тоже здесь.
  CREATE TABLE IF NOT EXISTS purchases (
    id          INTEGER PRIMARY KEY,
    yc_id       INTEGER UNIQUE,         -- id товарной строки в YClients
    client_id   INTEGER REFERENCES clients(id),
    company_id  INTEGER,
    branch      TEXT,
    record_id   INTEGER,                -- запись-визит; NULL = покупка без визита
    date        TEXT,
    title       TEXT,
    good_id     INTEGER,
    qty         REAL DEFAULT 1,
    cost        REAL,                   -- сумма к оплате за строку
    discount    REAL DEFAULT 0,
    staff       TEXT,
    source      TEXT,                   -- record | sale
    updated_at  TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_purchases_client ON purchases(client_id);
  CREATE INDEX IF NOT EXISTS idx_purchases_date ON purchases(date);

  -- VIP-клиенты: постоянный ручной список. Живёт, пока админ сам не удалит запись.
  -- Таких клиентов ведут персонально, поэтому автоматические задачи по ним не ставятся
  -- (см. rules.js). В выборках конструктора они видны и помечены бейджем списка.
  CREATE TABLE IF NOT EXISTS vip_clients (
    id         INTEGER PRIMARY KEY,
    client_id  INTEGER UNIQUE REFERENCES clients(id),
    note       TEXT,
    added_by   TEXT,
    added_at   TEXT
  );

  -- Депозитные клиенты: устроены ровно так же, как vip_clients — ручной постоянный список,
  -- который ведут персонально. Отдельная таблица, а не флаг в vip_clients: один и тот же
  -- человек может быть и в VIP, и в «Депозите», и удаление из одного списка не должно
  -- выкидывать его из второго.
  CREATE TABLE IF NOT EXISTS deposit_clients (
    id         INTEGER PRIMARY KEY,
    client_id  INTEGER UNIQUE REFERENCES clients(id),
    note       TEXT,
    added_by   TEXT,
    added_at   TEXT
  );

  -- Заметка ко дню рождения клиента. Пишется заранее («дарим сертификат на укладку»)
  -- и всплывает в списке именинников в сам день рождения. Одна на карточку, живёт вечно.
  CREATE TABLE IF NOT EXISTS birthday_notes (
    id         INTEGER PRIMARY KEY,
    client_id  INTEGER UNIQUE REFERENCES clients(id),
    note       TEXT,
    updated_by TEXT,
    updated_at TEXT
  );

  -- Скрипты (шаблоны сообщений клиентам). Категории НЕ заданы заранее: это обычная
  -- текстовая колонка, список категорий собирается из того, что админы уже написали.
  -- В теле встречаются подстановки вида {имя}, {мастер} — раскрываются при вставке
  -- из карточки клиента, в самом шаблоне лежат как есть.
  CREATE TABLE IF NOT EXISTS scripts (
    id         INTEGER PRIMARY KEY,
    title      TEXT,
    category   TEXT,
    body       TEXT,
    author     TEXT,
    used_count INTEGER DEFAULT 0,
    created_at TEXT,
    updated_at TEXT
  );

  -- Администраторы (редактируемый список) — для выбора «кто звонил» при фиксации звонка
  CREATE TABLE IF NOT EXISTS admins (
    id     INTEGER PRIMARY KEY,
    name   TEXT UNIQUE,
    active INTEGER DEFAULT 1,
    sort   INTEGER DEFAULT 0
  );

  -- Мастера филиалов из YClients (раздел «Салон»): имя нужно, чтобы связать старые визиты
  -- без staff_id с мастером по имени, а признак bookable отсекает служебного «АДМИНИСТРАТОРА».
  CREATE TABLE IF NOT EXISTS staff (
    company_id     INTEGER,
    staff_id       INTEGER,
    name           TEXT,
    specialization TEXT,
    bookable       INTEGER DEFAULT 0,
    fired          INTEGER DEFAULT 0,
    hidden         INTEGER DEFAULT 0,
    updated_at     TEXT,
    PRIMARY KEY (company_id, staff_id)
  );

  -- Смены мастеров по дням (раздел «Салон»): знаменатель «загрузки». День, в который мастер
  -- не работал, хранится строкой с work_min = 0 — иначе прошлые дни перезапрашивались бы вечно.
  -- slots — JSON [{from:"10:00",to:"22:00"}] (бывает два слота с перерывом).
  CREATE TABLE IF NOT EXISTS staff_days (
    company_id  INTEGER,
    staff_id    INTEGER,
    date        TEXT,           -- московский день YYYY-MM-DD
    work_min    INTEGER DEFAULT 0,
    slots       TEXT,
    updated_at  TEXT,
    PRIMARY KEY (company_id, staff_id, date)
  );

  CREATE INDEX IF NOT EXISTS idx_visits_client ON visits(client_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
  CREATE INDEX IF NOT EXISTS idx_actions_client ON task_actions(client_id);
  CREATE INDEX IF NOT EXISTS idx_actions_task_latest ON task_actions(task_id, created_at DESC, id DESC);
`);

require('./gift-list-schema')(db);

// --- Миграция: мультифилиальность (company_id + branch у clients и visits) ---
function ensureColumn(table, col, type) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
}
ensureColumn('clients', 'company_id', 'INTEGER');
ensureColumn('clients', 'branch', 'TEXT');
ensureColumn('visits', 'company_id', 'INTEGER');
ensureColumn('visits', 'branch', 'TEXT');
ensureColumn('lists', 'assignee', 'TEXT');

// Комментарий из карточки клиента YClients + флаг «не беспокоить» (вычисляется по тексту)
ensureColumn('clients', 'comment', 'TEXT');
ensureColumn('clients', 'do_not_call', 'INTEGER DEFAULT 0');
ensureColumn('clients', 'comment_checked_at', 'TEXT');
// Ручное переопределение «не беспокоить» из дашборда: NULL = авто по комменту, 1 = принудительно да, 0 = принудительно нет
ensureColumn('clients', 'dnc_manual', 'INTEGER');
// Настоящие деньги из карточки YClients (с учётом депозитов) + остаток депозита
ensureColumn('clients', 'yc_spent', 'REAL');
ensureColumn('clients', 'yc_balance', 'REAL');
// Сколько строк-услуг стоит за визитами: visits_count теперь = походы в салон (календарные дни),
// а за один поход клиент берёт несколько услуг у разных мастеров — держим оба числа.
ensureColumn('clients', 'services_count', 'INTEGER');
// Персональная скидка клиента из карточки YClients (поле discount, в процентах).
// Заполняется проходом по карточкам вместе с комментарием и суммами.
ensureColumn('clients', 'yc_discount', 'REAL');
// Эффективная скидка: max(поле YClients, процент из имени). Комментарий НЕ источник —
// там пишут про разовые скидки на продажах. Пересчитывается каждым синком.
ensureColumn('clients', 'discount_pct', 'REAL');
// Дата рождения клиента (нормализованная, 'YYYY-MM-DD'). YClients отдаёт её ТОЛЬКО в полной
// карточке /client/{cid}/{id}, поэтому заполняется тем же фоновым проходом, что комментарии.
// Различаем три состояния: NULL — карточку ещё не смотрели, '' — смотрели, в YClients пусто,
// дата — есть. Без пустой строки клиенты без ДР перезапрашивались бы каждым проходом вечно.
ensureColumn('clients', 'birth_date', 'TEXT');
// Категории оказанных услуг визита (через ', '), денормализация прайс-листа.
// Нужна для группировки конструктора: без неё фильтр по группе перебирал бы
// каждую строку визита против 750 названий услуг.
ensureColumn('visits', 'service_category', 'TEXT');
// Черновик заметки о звонке: админ печатает, отвлекается, уходит на другую вкладку —
// текст должен пережить это и дождаться нажатия кнопки результата. Сохраняется на сервере,
// поэтому виден и после перезагрузки страницы, и второму администратору.
ensureColumn('tasks', 'draft_note', 'TEXT');
ensureColumn('list_members', 'draft_note', 'TEXT');
// Кто поставил задачу: пусто/auto — движок правил, manual — администратор добавил клиента
// руками из «Клиентов» или «Конструктора». Ручные задачи не занимают дневной лимит и не
// снимаются автоматической уборкой: админ добавил человека осознанно, задача висит до звонка.
ensureColumn('tasks', 'source', 'TEXT');
ensureColumn('tasks', 'added_by', 'TEXT');
// При возврате старых переносов в open сохраняем факт переноса даже без строки в журнале.
ensureColumn('tasks', 'was_snoozed', 'INTEGER DEFAULT 0');
// Срок перезвона по участнику списка — то же, что due_date у задачи:
// «YYYY-MM-DD» или «YYYY-MM-DD HH:MM», если админ договорился на время.
ensureColumn('list_members', 'callback_at', 'TEXT');
// Из какой строки списка сделан звонок. Нужно, чтобы результат можно было ИСПРАВИТЬ
// («отказался» → «передумал и записался») и статус участника поменялся вместе с записью
// в ленте. У звонков по задачам эту роль играет task_id.
ensureColumn('task_actions', 'member_id', 'INTEGER');
// Комментарий записи YClients и её род: 'visit' — визит, 'birthday' — запись-напоминание о ДР
// (без услуг, фиолетовая, «др» в комментарии). Нужны, чтобы прошедшие записи без отметки
// посещаемости отличать: визит бесплатного клиента считаем посещением, напоминание — нет.
ensureColumn('visits', 'comment', 'TEXT');
ensureColumn('visits', 'kind', 'TEXT');
// Мастер (staff_id из YClients) и длительность записи в минутах (seance_length / 60) — для раздела
// «Салон»: загрузка мастера = минуты записей / минуты смены. Имя мастера (visits.staff) для этого
// не годится — его пишут по-разному, а длительности не было вовсе. У строк, приехавших до
// появления колонок, поля пустые, пока их не перечитает ночной синк (он берёт 12 месяцев).
ensureColumn('visits', 'staff_id', 'INTEGER');
ensureColumn('visits', 'duration_min', 'INTEGER');
// Источник записи из YClients. NULL означает, что старую запись ещё не перечитали.
ensureColumn('visits', 'record_from', 'TEXT');
// «Ходит, но не платит» — вычисляется каждым синком (sync.recomputeFreeClients), такие люди
// в автоматический обзвон не попадают.
ensureColumn('clients', 'free_client', 'INTEGER DEFAULT 0');

// Момент СОЗДАНИЯ записи в YClients (create_date) — не путать с датой самого визита.
// Нужен, чтобы понять, записался ли человек ПОСЛЕ звонка: по дате визита это не видно.
// У записей, приехавших до появления колонки, поле пустое — там ориентируемся на дату визита.
ensureColumn('visits', 'booked_at', 'TEXT');
// Звонок, после которого человек записался в оговорённое окно (21 день). Считается
// пересчётом после каждого синка, а не в момент отметки: запись появляется позже разговора.
ensureColumn('task_actions', 'auto_booked', 'INTEGER DEFAULT 0');
// Выбранный администратором срок контакта. Храним в истории независимо от статуса задачи.
ensureColumn('task_actions', 'snooze_until', 'TEXT');

// Разовая уборка журнала: до появления склейки каждое нажатие кнопки заводило новую
// запись, и один звонок распадался на два-три (админ уточнял результат или жал дважды).
// Схлопываем такие пачки — оставляем последнюю запись, в ней итоговый результат.
// Перед удалением кладём рядом копию базы: откатиться проще, чем восстанавливать.
if (!db.prepare("SELECT value FROM meta WHERE key='dedupe_actions_v1'").get()) {
  const dup = db.prepare(`SELECT COUNT(*) n FROM task_actions a
    JOIN task_actions b ON b.client_id = a.client_id AND b.id > a.id
      AND abs(julianday(a.created_at) - julianday(b.created_at)) * 1440 < 10`).get().n;
  if (dup) {
    try {
      fs.copyFileSync(path.join(DATA_DIR, 'crm.db'), path.join(DATA_DIR, 'crm-before-dedup.db'));
    } catch (e) { console.error('[migrate] копию базы сделать не удалось:', e.message); }
    const n = db.prepare(`DELETE FROM task_actions WHERE id IN (
      SELECT a.id FROM task_actions a
      JOIN task_actions b ON b.client_id = a.client_id AND b.id > a.id
        AND abs(julianday(a.created_at) - julianday(b.created_at)) * 1440 < 10)`).run().changes;
    console.log(`[migrate] схлопнуто дублей в журнале звонков: ${n}`);
  }
  db.prepare("INSERT INTO meta(key,value) VALUES('dedupe_actions_v1','1')").run();
}

// Разовая уборка: клиент уже дал окончательный ответ (записался, придёт, отказался,
// просил не звонить), а строки списков висели «в работе» — раньше звонок не всегда был
// привязан к строке, да и один человек попадает сразу в несколько списков.
if (!db.prepare("SELECT value FROM meta WHERE key='lists_close_answered_v1'").get()) {
  const n = db.prepare(`
    UPDATE list_members SET
      status = 'done',
      result = COALESCE(result, (SELECT a.result FROM task_actions a
        WHERE a.client_id = list_members.client_id
          AND a.result IN ('booked','coming','refused','no_calls')
        ORDER BY a.created_at DESC LIMIT 1)),
      note = COALESCE(NULLIF(note,''), 'ответил ранее'),
      callback_at = NULL
    WHERE status IN ('pending','snoozed')
      AND EXISTS (SELECT 1 FROM task_actions a
        WHERE a.client_id = list_members.client_id
          AND a.result IN ('booked','coming','refused','no_calls')
          AND a.created_at > list_members.updated_at)`).run().changes;
  if (n) console.log(`[migrate] закрыто строк списков по уже ответившим клиентам: ${n}`);
  db.prepare("INSERT INTO meta(key,value) VALUES('lists_close_answered_v1','1')").run();
}

// Одноразовый сброс под режим «не больше 10 открытых задач на филиал»:
// старый движок навалил сотни открытых задач — снимаем их, дальше держим по лимиту
if (!db.prepare("SELECT value FROM meta WHERE key='daily_cap_reset'").get()) {
  db.exec("UPDATE tasks SET status='dismissed', closed_at=datetime('now') WHERE status IN ('open','snoozed')");
  db.prepare("INSERT INTO meta(key,value) VALUES('daily_cap_reset','1')").run();
}
// Разовая переборка дат рождения. До 20.08.2026 нормализация считала мусором всё, что
// раньше 1901 года, — а YClients ставит 1900-й как заглушку, когда в карточке указаны
// только день и месяц («13 октября»). На боевой базе так заполнено больше половины дат,
// и все они молча превращались в пустую строку. Пустая строка означает «карточку
// смотрели, даты нет», поэтому фоновый проход такие карточки больше не перечитывал бы.
// Сбрасываем отметку в NULL — проход заберёт их заново и запишет как 0000-MM-DD.
if (!db.prepare("SELECT value FROM meta WHERE key='birthday_no_year_v1'").get()) {
  const n = db.prepare("UPDATE clients SET birth_date = NULL WHERE birth_date = ''").run().changes;
  if (n) console.log(`[migrate] дат рождения помечено к перечитыванию: ${n}`);
  db.prepare("INSERT INTO meta(key,value) VALUES('birthday_no_year_v1','1')").run();
}

db.exec('CREATE INDEX IF NOT EXISTS idx_clients_branch ON clients(branch)');
db.exec('CREATE INDEX IF NOT EXISTS idx_visits_branch ON visits(branch)');

// Бэкфилл прежних строк (одиночный филиал) первым филиалом из конфига
(() => {
  const first = require('./yclients').companies()[0];
  if (!first || !first.id) return;
  const fid = Number(first.id);
  const fname = first.name || String(fid);
  if (!fid) return;
  db.prepare('UPDATE clients SET company_id=?, branch=? WHERE company_id IS NULL').run(fid, fname);
  db.prepare('UPDATE visits SET company_id=?, branch=? WHERE company_id IS NULL').run(fid, fname);
})();

// Ручные постоянные списки: ключ попадает в URL (/api/vip), значение — имя таблицы.
// Список объявлен здесь, рядом с самими таблицами, потому что нужен в двух местах:
// server.js собирает по нему маршруты и вкладки, rules.js — исключает этих клиентов
// из автоматических задач. Новый список = одна строка тут + CREATE TABLE выше.
const MANUAL_LISTS = { vip: 'vip_clients', deposit: 'deposit_clients' };

module.exports = { db, DATA_DIR, MANUAL_LISTS };
