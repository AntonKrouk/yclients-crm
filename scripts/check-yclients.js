'use strict';
// Только чтение. Не вызываем ensureAuth: нельзя менять .env или входить по паролю.
require('../src/env');
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const yc = require('../src/yclients');
const day = new Date().toLocaleDateString('sv-SE', {timeZone:'Europe/Moscow'});
async function main() {
  const jwt = !!process.env.YCLIENTS_APP_JWT?.trim();
  if (yc.isDemo() || (!jwt && !process.env.YCLIENTS_USER_TOKEN)) throw Error('Нет готового токена или филиала');
  const db = new DatabaseSync(path.resolve(process.env.DATA_DIR || 'data','crm.db'), {readOnly:true});
  try {
    console.log({day,auth:jwt?'app_jwt':'legacy',lastFullSync:db.prepare("SELECT value FROM meta WHERE key='last_sync_at'").get()?.value});
    const find = db.prepare('SELECT date,status,booked_at FROM visits WHERE company_id=? AND yclients_record_id=?');
    for (const {id,name} of yc.companies()) {
      try {
        const records = await yc.fetchRecords(id,day,day);
        const active = records.filter(r=>r.client?.id && !r.deleted && r.attendance!==-1 &&
          new Date(r.datetime || r.date).toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'})===day);
        const matched = active.filter(r=>{
          const v = find.get(id,r.id);
          return v && ['completed','upcoming'].includes(v.status) && Date.parse(v.date)===Date.parse(r.datetime || r.date);
        });
        console.log({id,name,active:active.length,matched:matched.length,missingOrChanged:active.length-matched.length,
          newestMatchedCreated:matched.map(r=>r.create_date).filter(Boolean).sort().at(-1)});
        if (!active.length || matched.length < active.length) process.exitCode=1;
      } catch(e) {
        console.error(id,name,e.message.match(/→ \d+/)?.[0] || 'Ошибка чтения');
        process.exitCode=1;
      }
    }
  } finally { db.close(); }
}
main().catch(e=>{ console.error(e.message); process.exitCode=1; });
