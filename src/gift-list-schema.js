'use strict';

// Старая таблица допускала только id=1. Переносим JSON целиком, не пересчитывая выдачи и выбор карточек.
module.exports = function migrateGiftLists(db) {
  const columns=()=>db.prepare('PRAGMA table_info(gift_list)').all().map(c=>c.name);
  if (columns().includes('archived_at')) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    const old=columns();
    if (!old.includes('archived_at')) {
      if (old.length) db.exec('ALTER TABLE gift_list RENAME TO gift_list_legacy');
      db.exec(`CREATE TABLE gift_list (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        name_key TEXT NOT NULL UNIQUE,
        revision TEXT NOT NULL,
        saved_at TEXT,
        entries TEXT NOT NULL DEFAULT '[]',
        archived_at TEXT,
        snapshot TEXT,
        CHECK ((archived_at IS NULL) = (snapshot IS NULL))
      )`);
      if (old.length) db.exec(`
        INSERT INTO gift_list(id,name,name_key,revision,saved_at,entries)
        SELECT id,'Новый год 2027','новый год 2027',revision,saved_at,entries FROM gift_list_legacy;
        DROP TABLE gift_list_legacy;
      `);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
};
