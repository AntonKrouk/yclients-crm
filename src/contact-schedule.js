'use strict';

const SNOOZE_RESULTS = new Set(['callback', 'no_answer', 'no_calls']);
const isSnoozedResult = (result, until) => SNOOZE_RESULTS.has(result) || (result === 'refused' && !!until);

function validRefusalDate(value, now = new Date()) {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(v)) return false;
  const day = v.slice(0, 10);
  const d = new Date(day + 'T12:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10) !== day) return false;
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Moscow' });
  if (day < today) return false;
  if (v.length > 10) {
    const time = v.slice(11);
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return false;
    if (new Date(day + 'T' + time + ':00+03:00') <= now) return false;
  }
  return true;
}

// null — у старого отказа нет выбранной даты, применяется прежняя пауза 90 дней.
function refusalCooldown(until, now = new Date()) {
  if (!until) return null;
  const end = new Date(until.length === 10 ? until + 'T00:00:00+03:00'
    : until.replace(' ', 'T') + ':00+03:00');
  return Math.max(0, Math.ceil((end - now) / 86400000));
}

module.exports = { isSnoozedResult, validRefusalDate, refusalCooldown };
