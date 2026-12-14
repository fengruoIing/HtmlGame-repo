import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../brick-rogue/index.html', import.meta.url), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];
const lobby = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const records = runInNewContext(lobby.slice(lobby.indexOf('function createLobbyRecords('),
  lobby.indexOf('const records = createLobbyRecords(')) + 'createLobbyRecords');
const key = 'brick_rogue_save_v1';
const json = value => JSON.parse(JSON.stringify(value));

// Run the actual page logic without booting RAF, canvas or audio in Node.
function game(initial) {
  let raw = initial && JSON.stringify(initial);
  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {
      classList: { toggle() {}, contains() { return false; } }, style: {},
      addEventListener(type, fn) { this[type] = fn; },
      getContext() {}, replaceChildren() {}, prepend() {}, cloneNode() {},
      querySelector: node, querySelectorAll: () => [],
    });
    return nodes.get(id);
  }
  const localStorage = { getItem: () => raw, setItem: (_, v) => { raw = v; } };
  const document = { ...node('doc'), getElementById: node, createElement: node };
  const api = runInNewContext(script.slice(0, script.lastIndexOf('\nbuildStaticTable();')) + `
    render = () => {};
    sfx.unlock = bgm.start = bgm.setTrack = () => {};
    return { state, RELICS, SYNERGIES, saveData, startNewRun, resumeCheckpoint, previewLinks, buildWave,
      checkSynergyUnlocks, onWaveCleared, pickDraftRelic, finishDraft, saveCheckpoint, openDraft,
      launchDockedBalls, onCatch, onImpact, openEvent, resolveEvent, update, damageBoss, damageBrick,
      impactParts, makeReport, getPaddleWidth, spawnMiniBall, takeHp };
  })()`, { document, localStorage, performance, window: node('window') });
  if (initial) api.resumeCheckpoint();
  else api.startNewRun('brass');
  return { ...api, node, read: () => JSON.parse(raw) };
}

function roundTrip(value) {
  const data = new Map([[key, JSON.stringify(value)]]);
  const store = records(() => ({ getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }));
  const pack = JSON.stringify(store.backup().data);
  data.clear();
  store.prepare(pack).restore();
  const copy = JSON.parse(data.get(key));
  assert.deepEqual(copy, value);
  return copy;
}

test('all school combinations, two simultaneous links, upgrades and 16 max tiers', () => {
  const g = game(), s = g.state;
  const schools = ['pyro', 'volt', 'prism', 'kinetic'];
  for (let mask = 0; mask < 16; mask++) {
    const owned = new Set(schools.filter((_, i) => mask & (1 << i)));
    for (const school of schools) {
      const links = g.previewLinks(school, owned);
      assert.equal(links.length, 2);
      for (const link of links) {
        const active = link.req.every(k => owned.has(k));
        assert.equal(link.activates, !active && link.req.every(k => k === school || owned.has(k)));
        assert.equal(link.status === '已激活', active);
        if (!link.activates && !active) assert.match(link.status, /还差/);
      }
    }
  }
  for (const r of g.RELICS) {
    s.relics = { [r.id]: 2 };
    g.buildWave(1); assert.equal(Object.keys(s.evolved).length, 0);
    s.relics[r.id]++; g.buildWave(1); assert.deepEqual(Object.keys(s.evolved), [r.school]);
  }
});

test('evolutions only respond to direct hits, serves and catches, with cooldown and ball cap', () => {
  const g = game(), s = g.state;
  s.relics = Object.fromEntries(g.RELICS.map(r => [r.id, 3]));
  g.finishDraft();
  g.launchDockedBalls(); g.launchDockedBalls();
  assert.equal(s.balls.length, 5);
  const b = s.balls[0], target = s.bricks[0];
  b.x = target.x; b.y = target.y;
  target.hp = 1000;
  for (let n = 0; n < 4; n++) g.onImpact(b, target);
  assert.equal(target.hp, 1000);
  g.onImpact(b, target); assert(s.journal.damage.evo_pyro > 0);
  g.onCatch(b, .7); assert(!b.quake);
  const previous = s.journal.damage.evo_volt;
  g.onCatch(b, 0); assert(b.quake); assert(previous > 0);
  assert.equal(s.journal.damage.evo_volt, previous);
  g.onImpact(b, target); assert(!b.quake); assert(s.journal.damage.evo_kinetic > 0);
  for (let i = 0; i < 40; i++) g.spawnMiniBall(40, 40, 0);
  assert.equal(s.balls.length, 14);
});

test('after shields and overkill combined damage adds up, plasma kills exactly once', () => {
  const g = game(), s = g.state;
  s.relics = { heavy_tungsten: 1, giant_fireball: 1, chain_lightning: 1, superconductor: 1 };
  g.checkSynergyUnlocks(false); g.finishDraft();
  const b = s.bricks[0];
  s.bricks = [b]; b.shielded = true; b.hp = 2;
  const { total, parts } = g.impactParts(s.balls[0]);
  g.damageBrick(b, total, { source: parts, applyBurn: true, burnSource: 'giant_fireball' });
  const d = s.journal.damage;
  assert(Math.abs(d.ball - .45) < 1e-9);
  assert(Math.abs(d.heavy_tungsten - .225) < 1e-9);
  g.damageBrick(b, .8, { source: 'chain_lightning', isLightning: true, ignoreShield: true });
  g.damageBrick(b, 999);
  assert.equal(s.bricksBrokenTotal, 1); assert.equal(b.hp, 0);
  assert(Math.abs(d.syn_plasma - .525) < 1e-9);
  assert.equal(Object.values(d).reduce((x, y) => x + y), 2);
  assert.equal(g.makeReport(false).rows.reduce((n, r) => n + Math.round(parseFloat(r.percent) * 10), 0), 1000);
});

test('boss overkill, overload and lethal burn, no auto-clear damage or idle time', () => {
  const g = game(), s = g.state;
  g.finishDraft(); s.wave = 5; g.buildWave(5);
  g.update(.01); assert.equal(s.journal.seconds, 0);
  g.launchDockedBalls(); s.phase = 'paused'; g.update(.01);
  s.phase = 'playing'; s.hitstopTimer = .01; g.update(.01);
  assert.equal(s.journal.seconds, 0);
  s.synergies.syn_plasma = true;
  s.boss.burnTimer = 1; g.damageBoss(10, false, true, 'chain_lightning');
  assert.equal(s.journal.damage.syn_plasma, 16);
  s.boss.hp = .005; s.boss.burnTimer = .5; s.boss.burnDps = 1; s.boss.burnSource = 'giant_fireball';
  g.update(.01);
  assert.equal(s.journal.seconds, .01); assert.equal(s.journal.damage.giant_fireball, .005);
  assert.equal(s.boss, null); assert.equal(s.bossesDefeated, 1); assert.equal(s.wave, 6);
  assert.equal(s.bricksBrokenTotal, 0);
  g.buildWave(10); g.damageBoss(9000); assert.equal(s.journal.damage.ball, 420);
});

test('event and draft reload through lobby, once-only payouts and immutable battle snapshot', () => {
  const g = game(), s = g.state;
  s.relics = { twin_launch: 3 }; g.saveData.discovered.push('twin_launch');
  g.finishDraft(); g.onWaveCleared();
  assert.equal(s.phase, 'event');
  const gold = s.gold; g.onWaveCleared(); assert.equal(s.gold, gold);
  s.offer = 'wager'; g.openEvent();
  const e = game(roundTrip(g.read()));
  assert.equal(e.state.phase, 'event'); assert(e.state.evolved.prism);
  e.resolveEvent(true); e.resolveEvent(true);
  assert.equal(e.state.gold, gold + 75);
  e.node('btnReroll').click();
  const d = game(roundTrip(e.read()));
  assert.equal(d.state.phase, 'draft'); assert.equal(d.state.rerollsThisWave, 1);
  assert.deepEqual(json(d.state.draftOptions.map(r => r.id)), e.read().checkpoint.cards);
  d.pickDraftRelic(0); d.pickDraftRelic(1); d.node('btnSkipDraft').click();
  assert.equal(d.state.gold, gold + 35); assert.equal(Object.keys(d.state.relics).length, 2);
  assert(Math.abs(d.getPaddleWidth() - 116 * .78) < 1e-9);
  d.launchDockedBalls(); d.update(.02);
  assert.equal(d.saveData.checkpoint.journal.seconds, 0);
  const battle = game(roundTrip(d.read())); assert.equal(battle.state.phase, 'playing');
  assert(Math.abs(battle.getPaddleWidth() - 116 * .78) < 1e-9);
  battle.onWaveCleared(); assert.equal(battle.state.boon, null);
});

test('unaffordable deals, skip, forge and shield effects', () => {
  for (const offer of ['guard', 'twin_launch']) {
    const g = game(), s = g.state;
    s.relics = { twin_launch: 2 }; g.saveData.discovered.push('twin_launch'); g.finishDraft();
    s.wave = 2; s.offer = offer; s.hearts = 1; s.gold = 59;
    g.openEvent(); g.resolveEvent(true);
    assert.equal(s.phase, 'event'); assert.equal(s.hearts, 1); assert.equal(s.gold, 59);
    g.resolveEvent(false); assert.equal(s.phase, 'draft');
    assert.equal(s.hearts, 1); assert.equal(s.gold, 59);
    s.offer = offer; s.hearts = 2; s.gold = 60; g.openEvent(); g.resolveEvent(true); g.resolveEvent(true);
    const restored = game(roundTrip(g.read())); restored.finishDraft();
    if (offer === 'guard') { assert.equal(restored.state.gold, 0); assert.equal(restored.state.emShieldsLeft, 2); }
    else { assert.equal(restored.state.hearts, 1); assert(restored.state.evolved.prism); }
  }
});

test('legacy checkpoint is partial, victory reload cannot pay twice, endless and failure', () => {
  const g = game(); g.finishDraft();
  const old = g.read();
  for (const k of ['stage', 'combo', 'cards', 'boon', 'rolls', 'journal', 'offer']) delete old.checkpoint[k];
  old.checkpoint.wave = 10;
  const r = game(roundTrip(old));
  assert(r.state.journal.partial); assert.match(r.makeReport(false).notes[0], /旧档/);
  r.onWaveCleared(); r.onWaveCleared();
  const win = game(roundTrip(r.read()));
  assert.equal(win.state.phase, 'summary'); assert.equal(win.saveData.records.victories, 1);
  win.node('btnGoEndless').click(); win.node('btnGoEndless').click();
  assert.equal(win.state.wave, 11); assert(win.state.endless); assert.equal(win.state.phase, 'event');
  win.resolveEvent(false); win.finishDraft();
  const endless = game(roundTrip(win.read()));
  endless.state.hearts = 1; endless.state.balls = []; endless.update(.01);
  assert.equal(endless.state.phase, 'summary'); assert.equal(endless.read().checkpoint, null);
});


test('lobby rejects partial P2 schema, mismatched stages and impossible damage sources', () => {
  const g = game(); g.finishDraft();
  const storage = records(() => ({ getItem() { return null; } }));
  for (const mutate of [
    c => delete c.journal, c => c.stage = 'summary', c => c.offer = 'wager',
    c => c.boon = 'guard', c => c.journal.seconds = -1, c => c.journal.partial = 'yes',
    c => c.journal.damage.ball = -1, c => c.journal.damage.evo_volt = 1,
    c => c.journal.damage.syn_meteor = 4, c => c.journal.damage.giant_fireball = 3,
    c => c.journal.uses.em_shield = 2, c => c.journal.uses.unknown = 1,
    c => c.cards = ['chain_lightning'], c => c.combo = 1, c => c.rolls = 1,
    c => { c.wave = 3; c.stage = 'draft'; c.cards = ['twin_launch', 'twin_launch', 'split_core']; },
    c => { c.wave = 3; c.stage = 'event'; c.offer = 'giant_fireball'; },
  ]) {
    const save = g.read();
    mutate(save.checkpoint);
    const pack = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), saves: { [key]: save } });
    assert.throws(() => storage.prepare(pack), String(mutate));
  }
});

test('240 Hz and 60 Hz burn totals agree, chained bombs cannot reward twice', () => {
  for (const rate of [60, 240]) {
    const g = game(), s = g.state;
    g.finishDraft(); g.launchDockedBalls();
    const b = s.bricks[0]; s.bricks = [b];
    b.hp = 9; b.burnDps = 2; b.burnTimer = .103; b.burnSource = 'bomb';
    for (let i = 0; i < rate / 4; i++) g.update(1 / rate);
    assert(Math.abs(s.journal.seconds - .25) < 1e-9);
    assert(Math.abs(s.journal.damage.bomb - .206) < 1e-9);
    const count = 100;
    s.bricks = Array.from({ length: count }, (_, i) => ({ ...b, hp: 1, col: i, type: 'bomb' }));
    s.journal.damage = {};
    g.damageBrick(s.bricks[0], 100);
    assert.equal(s.bricksBrokenTotal, count); assert.equal(s.chainDepth, 0);
    assert.equal(s.journal.damage.ball, 1); assert.equal(s.journal.damage.bomb, count - 1);
    assert(s.particles.length <= 210);
  }
});

test('full rack, legal empty draft and nested stat snapshots retain the actual sources', () => {
  const g = game(), s = g.state;
  for (const r of g.RELICS) { s.relics[r.id] = 3; g.saveData.discovered.push(r.id); }
  g.checkSynergyUnlocks(false); g.finishDraft(); g.launchDockedBalls();
  for (let i = 0; i < 200 && s.phase === 'playing'; i++) g.update(1 / 120);
  if (s.phase === 'playing') g.onWaveCleared();
  if (s.phase === 'event') g.resolveEvent(false);
  assert.equal(s.draftOptions.length, 0);
  const saved = roundTrip(g.read()), restored = game(saved);
  assert.deepEqual(json(restored.state.journal), saved.checkpoint.journal);
  assert.equal(restored.state.combo, saved.checkpoint.combo);
  assert.equal(restored.state.phase, 'draft');
  restored.node('btnSkipDraft').click();
  assert.equal(restored.state.phase, 'playing');
});
