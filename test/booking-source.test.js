'use strict';

const { test, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-source-test-'));
process.env.DATA_DIR = dir;
const { db } = require('../src/db');
const yc = require('../src/yclients');
const sync = require('../src/sync');
const { isYandexMaps } = require('../src/booking-source');
const { backfillRecordSources, sourceCoverage } = require('../src/source-sync');

after(() => { mock.restoreAll(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
function reset() {
  mock.restoreAll();
  db.exec('DELETE FROM task_actions; DELETE FROM tasks; DELETE FROM visits; DELETE FROM clients;');
}
function client(id, phone = '79123456789', branch = 'A') {
  db.prepare('INSERT INTO clients(id,yclients_id,company_id,name,phone,branch,spent,yc_spent) VALUES(?,?,1,?,?,?,?,?)')
    .run(id, id, 'Клиент '+id, phone, branch, 1000, 1000);
}
function visit(id, clientId, source, status = 'completed', date = '2020-01-15T12:00:00.000Z', cid = 1) {
  db.prepare(`INSERT INTO visits(id,yclients_record_id,client_id,company_id,record_from,status,date,cost,service,kind)
    VALUES(?,?,?,?,?,?,?,500,'Стрижка','visit')`).run(id,id,clientId,cid,source,status,date);
}

test('recognizes Maps specifically, not all Yandex traffic or other partners', () => {
  for (const s of ['Партнёры: Яндекс.Карты', 'ЯНДЕКС КАРТЫ', 'Yandex.Maps']) assert.ok(isYandexMaps(s));
  for (const s of [null, '', 'Яндекс.Директ', 'Яндекс.Картинки', 'Яндекс поиск', 'Приложение YPLACES', 'Mobile app new widget']) {
    assert.equal(isYandexMaps(s), false);
  }
});

test('single-record import preserves source when the next API response omits it', async () => {
  reset(); client(1);
  const record = { id: 1, client: { id: 1 }, datetime: '2020-01-15T12:00:00Z', attendance: 1,
    record_from: 'Партнёры: Яндекс.Карты', services: [{ title: 'Стрижка', cost: 500 }] };
  mock.method(yc, 'fetchRecord', async () => record);
  await sync.importRecord(1, 'A', 1);
  delete record.record_from;
  await sync.importRecord(1, 'A', 1);
  assert.equal(db.prepare('SELECT record_from FROM visits').get().record_from, 'Партнёры: Яндекс.Карты');
});

test('history backfill covers old months, changes only sources and is safe to repeat', async () => {
  reset(); client(1);
  visit(1,1,null); visit(2,1,null,'no_show','2025-12-31T23:30:00Z'); visit(3,1,'');
  const before = db.prepare('SELECT id,date,status,cost,service FROM visits ORDER BY id').all();
  mock.method(yc,'isDemo',()=>false);
  mock.method(yc,'companies',()=>[{id:'1'}]);
  const fetch = mock.method(yc,'fetchRecords', async (cid,from) => from.startsWith('2019')
    ? [{id:1,record_from:'Партнёры: Яндекс.Карты'}, {id:3,record_from:'Другой источник'}]
    : [{id:2,record_from:''}]);
  const result = await backfillRecordSources({fallback:false});
  assert.equal(result.updated,2); assert.equal(result.unknown,0);
  assert.deepEqual(db.prepare('SELECT id,date,status,cost,service FROM visits ORDER BY id').all(),before);
  assert.equal(db.prepare('SELECT record_from FROM visits WHERE id=3').get().record_from,'');
  const again = await backfillRecordSources({fallback:false});
  assert.equal(again.updated,0); assert.equal(fetch.mock.callCount(),2);
});

test('failed months remain unknown and resume, while deleted records use individual lookup', async () => {
  reset(); client(1); visit(1,1,null,'cancelled');
  mock.method(yc,'isDemo',()=>false); mock.method(yc,'companies',()=>[{id:'1'}]);
  const fetch = mock.method(yc,'fetchRecords',async()=>{throw new Error('network');});
  const first = await backfillRecordSources({fallback:false});
  assert.equal(first.failed.length,1); assert.equal(first.unknown,1);
  fetch.mock.restore(); mock.method(yc,'fetchRecords',async()=>[]);
  mock.method(yc,'fetchRecord',async()=>({id:1,record_from:'Партнёры: Яндекс.Карты'}));
  const next = await backfillRecordSources();
  assert.equal(next.unknown,0); assert.equal(next.yandex_clients,1);
});

test('unavailable records stay unknown without blocking accessible records in the same branch', async () => {
  reset(); client(1); visit(1,1,null); visit(2,1,null); visit(3,1,null); visit(4,1,null);
  mock.method(yc,'isDemo',()=>false); mock.method(yc,'companies',()=>[{id:'1'}]);
  mock.method(yc,'fetchRecords',async()=>[{id:2}]);
  mock.method(yc,'fetchRecord',async(cid,id)=>{
    if(id===1)throw new Error('YClients GET /record/1/1 → 404');
    if(id===2)throw new Error('YClients GET /record/1/2 → 403');
    if(id===3)return {id:3,record_from:'Яндекс.Карты'};
    return {id:4};
  });
  const result=await backfillRecordSources({individualOnly:true});
  assert.equal(result.unavailable,2); assert.equal(result.unknown,3);
  assert.equal(result.known,1); assert.equal(result.yandex_clients,1);
});

test('API filters include booking-only clients and all cards of a person without losing totals', async () => {
  reset();
  client(1); client(2,'+7 (912) 345-67-89','B'); client(3,'79321234567'); client(4,'79421234567');
  client(5,'79521234567'); client(6,'79621234567'); client(7,'79721234567');
  visit(1,1,null); visit(2,2,'Партнёры: Яндекс.Карты','cancelled');
  visit(3,3,'Партнёры: Яндекс.Карты','upcoming','2027-01-01T10:00:00Z');
  visit(4,4,'Яндекс.Карты','no_show'); visit(5,5,'Яндекс.Директ');
  visit(6,6,null); visit(7,7,'Яндекс.Карты','completed');
  db.prepare('UPDATE clients SET do_not_call=1,dnc_manual=1 WHERE id=7').run();
  db.exec("INSERT OR REPLACE INTO meta(key,value) VALUES('mode','demo'),('aggregates_rebuilt_v2','yes')");
  const net = require('node:net');
  const probe = net.createServer();
  await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port = probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const env = {...process.env,PORT:String(port),HOST:'127.0.0.1',DATA_DIR:dir,
    YCLIENTS_APP_JWT:'',YCLIENTS_PARTNER_TOKEN:'',YCLIENTS_USER_TOKEN:'',YCLIENTS_LOGIN:'',YCLIENTS_PASSWORD:'',
    TELEGRAM_BOT_TOKEN:'',TELEGRAM_ADMIN_CHATS:'',DASHBOARD_PASSWORD:'',OWNER_PASSWORD:''};
  const child = spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env,stdio:'ignore'});
  const base='http://127.0.0.1:'+port;
  const get=async url=>{const r=await fetch(base+url);assert.equal(r.status,200);return r.json();};
  try {
    let ready=false;
    for(let i=0;i<60;i++){
      try {await get('/api/health');ready=true;break;}catch{}
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.ok(ready,'local test server started');
    const r=await get('/api/segments?source=yandex_maps');
    assert.deepEqual(r.clients.map(c=>c.id).sort(),[1,3,4]);
    assert.equal(r.clients.find(c=>c.id===1).real_spent,2000,'includes spending of both cards');
    assert.equal(r.clients.find(c=>c.id===3).match_visits,0,'a booking does not require attendance');
    const service=await get('/api/segments?source=yandex_maps&min_visits=0&service='+encodeURIComponent('Стрижка'));
    assert.deepEqual(service.clients.map(c=>c.id),[1],'service filter still requires a matching visit');
    const clients=await get('/api/clients?source=yandex_maps');
    assert.deepEqual(clients.map(c=>c.id).sort(),[1,2,3,4,7]);
    const branch=await get('/api/clients?source=yandex_maps&branch=A');
    assert.ok(branch.some(c=>c.id===1),'source on another card still counts');
    const attended=await get('/api/segments?source=yandex_maps&min_visits=1');
    assert.deepEqual(attended.clients.map(c=>c.id),[1]);
    const dnc=await get('/api/segments?source=yandex_maps&dnc=all');
    assert.equal(dnc.count,4);
    const saved=await fetch(base+'/api/lists',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:'яндекс.карты',filter:{source:'yandex_maps'}})});
    assert.equal(saved.status,200);
    assert.equal(JSON.parse(db.prepare('SELECT filter_json FROM lists ORDER BY id DESC LIMIT 1').get().filter_json).source,'yandex_maps');
    assert.equal(sourceCoverage().unknown,2);
    const status=await get('/api/record-sources/status');
    assert.equal(status.yandex_clients,4);
  } finally { child.kill(); await new Promise(resolve=>child.once('exit',resolve)); }
});
