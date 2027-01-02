import test from 'node:test';
import assert from 'node:assert/strict';
import { checkUpdate } from '../js/update.js';

const setup = (saved, version, { ok = true, busy = false } = {}) => {
  const box = new Map(saved ? [['ai-office.version', saved]] : []), log = [];
  const get = async (url, o) => { log.push(url); return { ok: o.method === 'HEAD' || ok, headers: new Headers(version ? { 'last-modified': version } : {}) }; };
  const run = () => checkUpdate({ get, store: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }, files: () => ['a.js'], busy: () => busy, reload: () => log.push('reload') });
  return { run, log, box };
};

test('有新版：先抓新檔案再重新載入，而且只載入一次', async () => {
  const s = setup('old', 'new');
  assert.equal(await s.run(), true);
  assert.deepEqual(s.log, ['./', 'a.js', 'reload']);
  assert.equal(await s.run(), false);
});

test('第一次開、版本相同、沒有版本資訊、正在使用視窗、檔案抓不到：都不重新載入', async () => {
  for (const s of [setup(null, 'new'), setup('new', 'new'), setup('old', null), setup('old', 'new', { busy: true }), setup('old', 'new', { ok: false })]) {
    assert.equal(await s.run(), false);
    assert.ok(!s.log.includes('reload'));
  }
});
