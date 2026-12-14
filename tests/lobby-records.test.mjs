import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

// 客厅保持单文件离线可用，直接测试页面中的存档模块。
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = html.slice(html.indexOf('function createLobbyRecords('), html.indexOf('const records = createLobbyRecords('));
const createRecords = runInNewContext(source + '\ncreateLobbyRecords');
const theme = 'wingel_game_lobby_theme';
const tetris = 'tetris_modern_save_v1';
const mine = 'minesweeper_deluxe_save_v1';
const brick = 'brick_rogue_save_v1';
const saves = {
  [theme]: 'mist',
  [tetris]: {
    highScore: 40, maxLines: 0, maxCombo: 0, digBestMs: 0, overdriveHigh: 0, zenLines: 0,
    mode: 'marathon', das: 150, arr: 30, softDropFactor: 8, showGhost: true, muted: true, volume: 70,
    bgmEnabled: true, bgmTrack: 'korobeiniki', bgmVolume: 45, highRefreshMode: false, performanceMode: false,
    keybinds: {
      left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], soft: ['ArrowDown', 'KeyS'],
      hard: ['Space'], cw: ['ArrowUp', 'KeyW'], ccw: ['KeyZ', 'ControlLeft', 'ControlRight'],
      hold: ['KeyC', 'ShiftLeft', 'ShiftRight'], pause: ['KeyP', 'Escape'], restart: ['KeyR'],
    },
  },
  [mine]: {
    prefs: {
      skin: 'morandi', palette: 'sage', vfx: 'luxury', fpsMode: 'native', showFps: true, muted: false,
      volume: 65, clickChord: true, questionMark: false, noGuess: true, zoomDelta: 0,
    },
    customSquare: { cols: 20, rows: 14, mines: 52 }, customHex: { cols: 16, rows: 12, mines: 42 },
    stats: {
      totalWins: 1, totalGames: 1, currentStreak: 1, bestStreak: 1, gauntletBestFloor: 0, gauntletBestMines: 0,
      records: { classic_easy: { bestTime: 30, best3bvs: 0.57, pureWins: 1 } },
    },
    resume: {
      mode: 'classic', diff: 'easy', zenShape: 'square', shape: 'square', cols: 9, rows: 9, totalMines: 10,
      mines: Array.from({ length: 81 }, (_, i) => Number([3, 9, 19, 22, 24, 27, 35, 51, 63, 79].includes(i))),
      cellState: Array.from({ length: 81 }, (_, i) => Number(i === 0)),
      verifiedNoGuess: true, elapsedSec: 5, clicks: 1, bv3: 17, usedHint: false, gauntletFloor: 1,
      gauntletShields: 2, gauntletFlawless: 0, gauntletTotalMinesCleared: 0, gauntletFloorTookHit: false,
    },
  },
  [brick]: {
    settings: { quality: 'high', shake: true, sound: true, bgm: 'parlor', showFps: true },
    records: { highScore: 0, bestWave: 0, totalRuns: 1, victories: 0 }, discovered: ['gold_magnet'],
    checkpoint: {
      cabinetId: 'brass', difficulty: 'normal', wave: 1, endless: false, score: 0, gold: 30,
      hearts: 3, maxHearts: 4, maxCombo: 0, bricksBrokenTotal: 0, bossesDefeated: 0,
      widthUpgrades: 0, relics: { gold_magnet: 1 }, synergies: {},
    },
  },
};
const pack = values => JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), saves: values });
function fixture(initial = {}) {
  const local = new Map(Object.entries(initial));
  const touched = [];
  const storage = {
    getItem(k) { touched.push(k); return local.get(k) ?? null; },
    setItem(k, v) { touched.push(k); local.set(k, v); },
    removeItem(k) { touched.push(k); local.delete(k); },
  };
  return { local, storage, touched, records: createRecords(() => storage) };
}

test('full saves round-trip without accessing unrelated keys', () => {
  const { records, local, touched } = fixture({ unrelated: 'private' });
  records.prepare(pack(saves)).restore();
  const { data } = records.backup();
  assert.equal(data.version, 1);
  assert.equal(new Date(data.exportedAt).toISOString(), data.exportedAt);
  assert.deepEqual(JSON.parse(JSON.stringify(data.saves)), saves);
  const target = fixture();
  target.records.prepare(JSON.stringify(data)).restore();
  for (const k of Object.keys(saves)) assert.equal(target.local.get(k), local.get(k));
  assert.deepEqual(new Set(touched), new Set([...Object.keys(saves), 'jade_dice_rogue_save_v1', 'morning_dispatch_save_v1']));
});

test('five-key backup and pre-Jade four-key restore preserve the active expedition', () => {
  const game = readFileSync(new URL('../jade-dice/index.html', import.meta.url), 'utf8');
  const engine = game.split('<script id="engine">')[1].split('</script>')[0];
  const jade = runInNewContext(engine + '\n({...profile(), checkpoint:begin("2026-10-01")})');
  const key = 'jade_dice_rogue_save_v1';
  const { records, local } = fixture();
  const all = { ...saves, [key]: jade };
  records.prepare(pack(all)).restore();
  assert.equal(JSON.stringify(records.backup().data.saves), JSON.stringify(all));
  const before = local.get(key);
  records.prepare(pack({ ...saves, [theme]: 'dusk' })).restore();
  assert.equal(local.get(theme), 'dusk');
  assert.equal(local.get(key), before);
  for (const mutate of [
    j => j.checkpoint.faces[3][2].v = 7, j => j.checkpoint.dice.pop(),
    j => j.checkpoint.boss = [1, 2], j => j.checkpoint.seed = -1,
    j => j.checkpoint.items = [{ id: 3, tier: 1 }], j => j.daily.invalid = 100,
    j => j.checkpoint.levels[0] = 5, j => j.settings.speed = 3,
  ]) {
    const invalid = structuredClone(jade);
    mutate(invalid);
    assert.throws(() => records.prepare(pack({ ...saves, [key]: invalid })));
    assert.equal(local.get(theme), 'dusk');
    assert.equal(local.get(key), before);
  }
});

test('empty, partially corrupt and denied storage', () => {
  const { records, local } = fixture();
  assert.equal(Object.keys(records.read().saves).length, 0);
  assert.equal(local.size, 0);
  local.set(tetris, '{');
  local.set(mine, 'null');
  local.set(brick, JSON.stringify(saves[brick]));
  const result = records.backup();
  assert.equal(result.invalid.length, 2);
  assert.deepEqual(Object.keys(result.data.saves).sort(), [brick, theme]);
  assert.equal(local.get(tetris), '{');
  const denied = createRecords(() => { throw new Error('denied'); });
  assert.equal(denied.read().denied, true);
  assert.throws(() => denied.backup());
  assert.throws(() => denied.prepare(pack(saves)));
});

test('preview is read-only, missing keys are untouched, changes invalidate the plan', () => {
  const { records, local } = fixture({ [theme]: 'dusk', [mine]: 'original' });
  const plan = records.prepare(pack(saves));
  assert.deepEqual(Object.fromEntries(local), { [theme]: 'dusk', [mine]: 'original' });
  records.prepare(pack({ [theme]: 'sage' })).restore();
  assert.throws(plan.restore, /已变化/);
  assert.deepEqual(Object.fromEntries(local), { [theme]: 'sage', [mine]: 'original' });
});

test('unknown keys, bad metadata and invalid nested values reject the entire import', () => {
  const { records, touched } = fixture();
  for (const text of ['{', 'null', pack({}), pack({ ...saves, other: 1 }), pack({ [theme]: 'constructor' }),
    pack(saves).replace('"version":1', '"version":2'), pack(saves).replace(/"exportedAt":"[^"]*"/, '"exportedAt":"?"'),
    pack(saves).replace('"relics":{', '"relics":{"__proto__":{},')]) {
    assert.throws(() => records.prepare(text));
  }
  for (const mutate of [
    s => delete s[tetris].keybinds, s => s[tetris].arr = 61, s => s[tetris].highScore = '42',
    s => s[tetris].keybinds.cw = ['KeyA'], s => s[tetris].volume = -1,
    s => s[mine].prefs.noGuess = 1, s => s[mine].stats.records.classic_easy.bestTime = -1,
    s => s[mine].resume.cellState.pop(), s => s[mine].resume.mines[0] = 1,
    s => s[mine].resume.cellState[3] = 1, s => s[mine].resume.cols = 900,
    s => s[brick].discovered.push('gold_magnet'), s => s[brick].checkpoint.relics.gold_magnet = 4,
    s => s[brick].checkpoint.wave = 0, s => s[brick].checkpoint.hearts = 5,
    s => s[brick].checkpoint.synergies.unknown = true, s => s[brick].settings.bgm = 'invalid',
  ]) {
    const copy = structuredClone(saves);
    mutate(copy);
    assert.throws(() => records.prepare(pack(copy)), String(mutate));
  }
  assert.deepEqual(touched, []);
});

test('quota errors restore replaced keys and remove newly created keys', () => {
  const initial = { [theme]: 'dusk', [mine]: '{', unrelated: 'private' };
  const { records, storage, local } = fixture(initial);
  const set = storage.setItem;
  storage.setItem = (k, v) => {
    if (k === brick) throw new Error('quota');
    set(k, v);
  };
  assert.throws(records.prepare(pack(saves)).restore, /已保留/);
  assert.deepEqual(Object.fromEntries(local), initial);
  storage.removeItem = () => { throw new Error('denied'); };
  assert.throws(records.prepare(pack(saves)).restore, /未能回滚/);
  assert.equal(local.get(theme), 'dusk');
});
