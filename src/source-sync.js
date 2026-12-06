'use strict';

const { db } = require('./db');
const yc = require('./yclients');
const { recordSource, yandexClientIds } = require('./booking-source');

// Получаем только источник для УЖЕ имеющихся записей, за всю глубину локальной истории.
// Не запускаем полный синк: не меняем клиентов, оплаты, посещаемость, задачи и звонки.
// Результат пишется после каждого месяца, повторный запуск берёт только NULL.
let running = false;
async function backfillRecordSources({ onProgress = () => {}, fallback = true, individualOnly = false } = {}) {
  if (running) throw new Error('Дозагрузка источников уже идёт');
  if (yc.isDemo()) throw new Error('Для дозагрузки нужны ключи YClients');
  running = true;
  const result = { updated: 0, unavailable: 0, failed: [] };
  const update = db.prepare(`UPDATE visits SET record_from=?
    WHERE company_id=? AND yclients_record_id=? AND record_from IS NULL`);
  const save = (cid, r) => {
    const source = recordSource(r);
    if (source !== null) result.updated += update.run(source, cid, r.id).changes;
  };
  try {
    await yc.ensureAuth();
    const allowed = new Set(yc.companies().map(c => Number(c.id)));
    const months = individualOnly ? [] : db.prepare(`SELECT company_id, substr(date,1,7) month, COUNT(*) pending
      FROM visits WHERE record_from IS NULL AND company_id IS NOT NULL
      GROUP BY company_id, substr(date,1,7) ORDER BY company_id, month`).all();
    for (const { company_id: cid, month, pending } of months) {
      if (!allowed.has(cid)) continue;
      try {
        // Запас в сутки: локальные даты API могут отличаться от сохранённой UTC-даты.
        const [year, m] = month.split('-').map(Number);
        const from = new Date(Date.UTC(year, m-1, 0)).toISOString().slice(0,10);
        const to = new Date(Date.UTC(year, m, 1)).toISOString().slice(0,10);
        const records = await yc.fetchRecords(cid, from, to);
        db.exec('BEGIN');
        try {
          for (const r of records) save(cid, r);
          db.exec('COMMIT');
        } catch (e) { db.exec('ROLLBACK'); throw e; }
        onProgress({ company_id: cid, month, pending, updated: result.updated });
      } catch (e) {
        result.failed.push({ company_id: cid, month, error: e.message });
        onProgress({ company_id: cid, month, error: e.message });
      }
    }
    // Удалённые/перенесённые записи могут отсутствовать в месячной выдаче.
    // Перечитываем их по id; 403/404 остаётся «источник неизвестен», а не «не Яндекс».
    if (fallback) {
      const failedCompanies = new Set(result.failed.map(f => f.company_id));
      const missing = db.prepare(`SELECT company_id, yclients_record_id FROM visits
        WHERE record_from IS NULL AND company_id IS NOT NULL`).all();
      for (const r of missing) {
        if (!allowed.has(r.company_id) || failedCompanies.has(r.company_id)) continue;
        try { save(r.company_id, await yc.fetchRecord(r.company_id, r.yclients_record_id)); }
        catch (e) {
          if (/→ (403|404)\b/.test(e.message)) result.unavailable++;
          else {
            result.failed.push({ company_id: r.company_id, record_id: r.yclients_record_id, error: e.message });
            failedCompanies.add(r.company_id); // не повторяем сотни запросов при сбое доступа
          }
        }
        onProgress({ record_id: r.yclients_record_id, updated: result.updated, unavailable: result.unavailable });
        await new Promise(resolve => setTimeout(resolve, 350));
      }
    }
    return { ...result, ...coverage() };
  } finally { running = false; }
}

function coverage() {
  const totals = db.prepare(`SELECT COUNT(*) total, COUNT(record_from) known,
    COUNT(*)-COUNT(record_from) unknown,
    COALESCE(SUM(is_yandex_maps(record_from)),0) yandex_records FROM visits`).get();
  const ids = yandexClientIds(db);
  const { personKey } = require('./people');
  const n = new Set(db.prepare('SELECT id, phone FROM clients').all()
    .filter(c => ids.has(c.id)).map(personKey)).size;
  return { ...totals, yandex_clients: n };
}

module.exports = { backfillRecordSources, sourceCoverage: coverage };
