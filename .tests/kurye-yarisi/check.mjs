// Node 22+ • node .tests/kurye-yarisi/check.mjs [son doğrulanmış main SHA]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gameRenderers } from '../../oyun/js/games/index.js';

const base = process.argv[2] || 'origin/main';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const file = 'oyun/js/games/kuryeYarisi.js';
const changed = git('diff', '--name-only', '--no-renames', base, '--').trim().split('\n').filter(Boolean);
for (const path of changed) {
  assert.ok(path === file || path.startsWith('oyun/js/games/kuryeYarisi/') ||
    path.startsWith('.tests/kurye-yarisi/'), 'Kurye kapsamı dışında değişiklik: ' + path);
}

// Diğer oyunlar bu dosyanın motorunu, seslerini, modellerini ve #ky stillerini kullanıyor.
// Kurye'nin Game sınıfını değiştirirken ortak bölgelere yanlışlıkla yazmayı önle.
function shared(source) {
  const start = source.indexOf('\nclass Game {');
  const end = source.lastIndexOf('\nlet G = null;');
  assert.ok(start > 0 && end > start);
  return source.slice(0, start) + source.slice(end);
}
assert.ok(shared(git('show', base + ':' + file)) === shared(readFileSync(file, 'utf8')),
  'Ortak motor veya modül arayüzü değişti. Yayımlamadan önce farkı incele.');

for (const [id, game] of Object.entries(gameRenderers)) {
  assert.equal(typeof game.render, 'function', id);
  assert.equal(typeof game.destroy, 'function', id);
}
const courier = gameRenderers['kurye-yarisi'];
const engine = courier._eng();
assert.equal(engine.clamp(5, 0, 2), 2);
assert.equal(engine.esc('<&>'), '&lt;&amp;&gt;');
assert.equal(engine.M.make().length, 16);
const { KY } = courier._dbg();
for (const seed of [1, 123, 45271]) {
  const track = KY.track(seed);
  assert.deepEqual(KY.track(seed), track);
  const r = KY.runner(1, 0);
  KY.step(r, track, 1 / 120, { l: 1, j: 1 });
  assert.equal(r.lane, 0);
  assert.ok(r.air && r.y > 0);
  const random = KY.rng(seed), memory = { blind: {} };
  for (let i = 0; i < 120 * 100 && !r.done; i++) {
    KY.step(r, track, 1 / 120, KY.bot(r, track, memory, 0.9, random));
  }
  assert.ok(r.done && r.ft >= KY.MIN_TIME && r.d === KY.LEN && r.items > 0);
}
console.log(Object.keys(gameRenderers).length, 'oyun kaydı, ortak kod ve 3 yarış doğrulandı.');
