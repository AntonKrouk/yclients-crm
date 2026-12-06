'use strict';

const people = require('./people');

// null — API не передал источник; '' — передал пустой (обычно запись администратора).
const recordSource = r => typeof r.record_from === 'string' ? r.record_from.trim() : null;
const isYandexMaps = source => /(?:^|[^a-zа-яё])(?:яндекс[\s.·_-]*карт(?:ы|ах)?(?![а-яё])|yandex[\s.·_-]*maps(?![a-z]))/iu.test(String(source || ''));

// Источник относится к записи, признак «хотя бы раз» — ко всему человеку.
// Филиал и остальные фильтры сужают клиентов, но не ограничивают поиск источника во времени.
function yandexClientIds(db) {
  const keys = new Set(db.prepare(`SELECT DISTINCT c.id, c.phone
    FROM visits v JOIN clients c ON c.id=v.client_id
    WHERE is_yandex_maps(v.record_from)=1`).all().map(people.personKey));
  return new Set(db.prepare('SELECT id, phone FROM clients').all()
    .filter(c => keys.has(people.personKey(c))).map(c => c.id));
}

module.exports = { recordSource, isYandexMaps, yandexClientIds };
