'use strict';

require('../src/env');
const { backfillRecordSources } = require('../src/source-sync');

let individual = 0;
backfillRecordSources({ individualOnly: process.argv.includes('--individual'), onProgress: p => {
  if (p.month || ++individual % 25 === 0) console.log('[sources]', JSON.stringify(p));
} }).then(result => {
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.failed.length ? 1 : 0;
}).catch(e => { console.error(e.message); process.exitCode = 1; });
