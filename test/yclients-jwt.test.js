'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const yc = require('../src/yclients');

test('JWT приложения используется для всех методов, без User и повторного входа', async t => {
  Object.assign(process.env, {YCLIENTS_APP_JWT:'test.jwt.only', YCLIENTS_COMPANY_ID:'1,2',
    YCLIENTS_PARTNER_TOKEN:'', YCLIENTS_USER_TOKEN:'', YCLIENTS_LOGIN:'', YCLIENTS_PASSWORD:''});
  const requests = [];
  t.mock.method(global, 'fetch', async (url, opts) => {
    requests.push([url, opts.headers.Authorization]);
    return Response.json({success:true, data:[]});
  });
  assert.equal(yc.isDemo(),false);
  assert.equal((await yc.ensureAuth()).source,'app_jwt');
  await assert.rejects(yc.authenticate('test','test'), /JWT/);
  process.env.YCLIENTS_PARTNER_TOKEN='legacy';
  process.env.YCLIENTS_USER_TOKEN='admin';
  await yc.fetchStaff(1);
  await yc.fetchRecords(2,'2026-12-21','2026-12-21');
  await yc.fetchTransactions(1,'2026-12-21','2026-12-21');
  assert.equal(requests.length,3);
  for(const [url,auth] of requests){
    assert.ok(url.startsWith('https://partner-api.yclients.ru/api/v1/'));
    assert.equal(auth,'Bearer test.jwt.only');
  }
  process.env.YCLIENTS_APP_JWT='';
  await yc.fetchStaff(1);
  assert.deepEqual(requests.at(-1),['https://api.yclients.com/api/v1/company/1/staff/','Bearer legacy, User admin']);
  process.env.YCLIENTS_USER_TOKEN='';
  assert.equal(yc.isDemo(), true);
});
