import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanRecords,deltaFor,csvFor,validateEntry} from '../dist/core.mjs';
test('hundredths survive storage, comparison and export',()=>{const r={'2026-10-13':{weight:51.95,memo:'',reasons:[]},'2026-10-14':{weight:52,memo:'',reasons:['理由はまだ不明']}};assert.equal(cleanRecords(r)['2026-10-13'].weight,51.95);assert.equal(deltaFor(r,'2026-10-14'),.05);assert.match(csvFor(r),/51.95/);assert.equal(validateEntry(r,{date:'2026-10-15',weight:51.95,memo:'',reasons:[]},'2026-12-05'),'');});
