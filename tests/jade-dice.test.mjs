import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const html = read('jade-dice/index.html');
const lobby = read('index.html');
const createRecords = runInNewContext(lobby.slice(lobby.indexOf('function createLobbyRecords('),
  lobby.indexOf('const records = createLobbyRecords(')) + 'createLobbyRecords');
const schema = html.slice(html.indexOf('function validJade('), html.indexOf('const dialog='));
const engine = html.split('<script id="engine">')[1].split('</script>')[0];
const { KEY, begin, profile, openRound, preview, roll, edit, settle, interest, price, shop, trade,
  revenue, target, lock, assist, deal, validJade, charms } = runInNewContext(engine + schema +
  '({KEY,begin,profile,openRound,preview,roll,edit,settle,interest,price,shop,trade,revenue,target,lock,assist,deal,validJade,charms})');
const json = x => JSON.parse(JSON.stringify(x));

function hand(r, str) {
  r.dice = [...str].map(v => ({ v: +v, face: v - 1, lock: false }));
  return preview(r);
}
function fixture(str = '12345', ids = [], tier = 1) {
  const p = profile(), r = p.checkpoint = begin('2026-04-20');
  r.items = ids.map(id => ({ id, tier }));
  p.discovered = [...ids];
  hand(r, str);
  return { p, r };
}
function records() {
  const map = new Map();
  const rec = createRecords(() => ({ getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) }));
  return { map, rec };
}
const cases = [
  ['12456', 36, 1, 1], ['22561', 42, 3, 1], ['22556', 114, 4, 1], ['22256', 78, 5, 1],
  ['12346', 109, 5, 1.5], ['33322', 145, 7, 1], ['12345', 165, 9, 1.5],
  ['33331', 154, 9, 1], ['66666', 330, 15, 1]
];
for (const [rank, [str, chips, mult, factor]] of cases.entries()) {
  test('番型 ' + rank + ' · ' + str, () => {
    const { r } = fixture(str);
    const before = json(r);
    const s = preview(r);
    assert.deepEqual([s.rank,s.chips,s.mult,s.factor,s.score], [rank,chips,mult,factor,Math.round(chips*mult*factor)]);
    assert.deepEqual(json(r), before);
    r.levels[rank] = 4;
    assert.equal(preview(r).mult, mult + 3);
    assert.equal(preview(r).chips, chips + 60);
  });
}
test('同牌共振、镀金、三色同辉和玉脉清一色', () => {
  const { r } = fixture('11444');
  assert.equal(preview(r).pure, true);
  assert.deepEqual(json(preview(r).lit), [5,0,0]);
  const four = hand(r,'11114');
  assert.equal(four.pure,true);
  assert.deepEqual(json(four.lit),[4,0,0]);
  assert.equal(four.chips,144);
  assert.equal(four.mult,11);
  hand(r,'11444');
  r.tiles[0] = true;
  assert.equal(preview(r).chips, 195);
  assert.equal(preview(r).mult, 9);
  const s = hand(r, '23456');
  assert.deepEqual(json(s.lit), [1,2,2]);
  assert.equal(s.factor, 1.5);
  assert.equal(hand(r, '22465').lit[2], 0);
});
for (const t of [1,2]) {
  const g = t === 2;
  for (const [id,str,dc,dm] of [
    [0,'23456',g?60:40,g?3:2], [1,'12346',g?60:40,0], [2,'12345',0,t],
    [3,'12345',0,g?5:3], [4,'33336',g?90:60,g?6:4], [5,'11223',g?60:40,t],
    [6,'22234',0,g?1.5:1], [12,'12456',g?96:60,0], [14,'12456',0,g?12:8]
  ]) {
    test(charms[id][1]+' Lv.'+t, () => {
      const {p,r} = fixture(str,[id],t);
      r.gold=48;
      const s=preview(r), base=preview(fixture(str).r);
      assert.equal(s.chips-base.chips,dc);
      assert.equal(s.mult-base.mult,dm);
      assert.ok(s.active.includes(id));
      const old = r.rerolls;
      settle(p);
      assert.equal(r.total,s.score);
      assert.equal(r.rerolls-old,Number(id===2));
      if (id===3 || id===6) assert.equal(r.permanent,dm);
      if (id===2) { r.rain=t; assert.equal(hand(r,str).refund,0); }
      if (id===6) { r.lotus=g?15:10; assert.equal(preview(r).lotus,0); }
    });
  }
  test('赤金印 Lv.'+t, () => {
    const {p,r}=fixture('66666',[7],t);
    r.round=20;
    const s=preview(r),k=g?2.5:2;
    assert.equal(s.chips,330*k);
    assert.equal(s.mult,15*k);
    settle(p);
    assert.equal(r.gold,g?8:5);
  });
  test('青瓷盏、冰裂纹、窑变釉 Lv.'+t, () => {
    const {r}=fixture('22233',[8,9,10],t);
    assert.equal(edit(r,0,3),true);
    assert.equal(r.dice.filter(d=>d.v===3).length,g?5:4);
    assert.equal(r.boost,g?5:3);
    assert.ok(r.echo);
    assert.equal(edit(r,0,2),g);
    assert.equal(edit(r,1,2),false);
    assert.equal(r.cups,t);
    deal(r);
    assert.equal(r.boost,0);
    assert.equal(r.echo,false);
    assert.equal(edit(r,0,0),false);
  });
  test('描金笔 Lv.'+t, () => {
    const {r}=fixture('11234',[11],t);
    assert.equal(edit(r,0,5,true),g);
    r.gold=3;
    if(!g) assert.equal(edit(r,0,5,true),true);
    assert.equal(r.gold,g?3:2);
    assert.equal(preview(r).rank,6);
    assert.equal(edit(r,1,6,true),false);
    deal(r);
    assert.equal(r.brush,false);
  });
  test('茶盏、铜钱串利息替换 Lv.'+t, () => {
    const {r}=fixture('22255',[13,15],t);
    assert.equal(price(r,'buy',3),9-t);
    assert.equal(price(r,0),3-t);
    assert.equal(price(r,'refresh'),1);
    r.gold=15;
    assert.equal(interest(r),g?5:3);
    r.gold=80;
    assert.equal(revenue(r)[3],g?10:8);
    r.items=[];
    assert.equal(interest(r),4);
  });
}
test('八局目标、双首领抽取和无尽增长', () => {
  const {r}=fixture();
  for (const [i,n] of [600,1100,1900,3200,5000,7500,11000,16000,24800].entries()){
    r.round=i+1;openRound(r);
    assert.equal(new Set(r.boss).size,i===3?1:i===7?2:0);
    r.boss=[];assert.equal(target(r),n);
  }
});
test('锁灵与薄霜', () => {
  const {r}=fixture();
  r.round=4;
  for(let i=0;i<100&&!r.boss.includes(1);i++)openRound(r);
  assert.equal(r.rerolls,2);
  assert.equal(revenue(r)[5],4);
  r.boss=[0];
  assert.ok(lock(r,0)&&lock(r,1));
  assert.equal(lock(r,2),false);
  assist(r,true);
  assert.ok(r.dice.filter(d=>d.lock).length<=2);
  assert.deepEqual(json(revenue(r)),[14,4,2,0,0,0,8]);
});
test('朱批只奖励新掷出的 6，藏锋限制重掷', () => {
  const {r}=fixture('61234');
  r.faces.forEach(a=>a.forEach(f=>f.v=6));r.boss=[2,3];lock(r,0);
  assert.equal(target(r),528);
  assert.equal(preview(r).chips,129);
  assert.equal(roll(r),true);
  assert.equal(r.gold,8);
  assert.equal(roll(r),false);
  assert.equal(preview(r).score,0);
  assert.equal(hand(r,'66655').rank,1);
});
test('和局永久倍率与点卯四手，赏金去重', () => {
  const {p,r}=fixture();
  r.boss=[4,5];
  assert.equal(target(r),750);
  assert.equal(preview(r).chips,205);
  for (let i=0;i<4;i++){
    assert.equal(r.phase,'play');
    hand(r,'12345');settle(p);
    assert.equal(r.permanent,i+1);
  }
  assert.equal(r.phase,'shop');assert.equal(r.income[4],2);
});
test('刻玉指定面、双倍金、全套永久强化和出售', () => {
  const {p,r}=fixture();
  shop(r);r.stock=[3,4,5];r.gold=200;
  const buy=(...a)=>trade(p,...a);
  assert.ok(buy('buy',3));assert.equal(r.gold,191);
  assert.ok(buy(3,3));assert.equal(buy(3,3),false);
  assert.ok(buy('sell',3));assert.equal(r.gold,189);
  assert.ok(buy(0,0,0,6)&&buy(0,0,0,0));
  assert.equal(buy(0,0,0,0),false);
  assert.ok(buy(1,0));assert.equal(buy(1,0),false);
  const rank=r.offers[0];assert.ok(buy(2,rank));assert.equal(r.levels[rank],2);
  assert.ok(buy(4));assert.equal(buy(4),false);
  assert.ok(buy(5)&&buy(5)&&buy(5));assert.equal(buy(5),false);
  for(const x of [2,3,4,5,5]){assert.equal(price(r,'refresh'),x);buy('refresh')}
  r.gold=0;assert.equal(buy('refresh'),false);
  openRound(r);assert.equal(r.refresh,2);assert.equal(r.rerolls,6);
  assert.deepEqual(json(r.faces[0][0]),{v:6,g:true});
  hand(r,'66234');r.dice[0].face=0;
  assert.equal(preview(r).points[0],60);
});
test('每日确定性、茶坊和改面后断点往返、五键白名单拒绝坏数据', () => {
  const {p,r}=fixture('22233',[8,9,10],2);
  assert.deepEqual(json(begin(r.date)),json(begin(r.date)));
  assert.notEqual(begin('2026-04-21').seed,begin(r.date).seed);
  const {map,rec}=records();
  function roundTrip(){
    assert.ok(validJade(p));
    map.set(KEY,JSON.stringify(p));
    const data=rec.backup().data;
    assert.deepEqual(json(data.saves[KEY]),json(p));
    map.clear();rec.prepare(JSON.stringify(data)).restore();
    assert.deepEqual(JSON.parse(map.get(KEY)),json(p));
    data.saves[KEY].checkpoint.faces[3][0].v=7;
    assert.throws(()=>rec.prepare(JSON.stringify(data)));
  }
  assert.ok(edit(r,0,3));lock(r,4);roundTrip();
  const copy=json(r);roll(r);roll(copy);assert.deepEqual(json(r),json(copy));
  hand(r,'12345');settle(p);
  assert.equal(p.daily[r.date],r.total);
  assert.equal(r.phase,'shop');roundTrip();
});
test('八局收官、继续无尽与失败终局', () => {
  const {p,r}=fixture();
  r.round=8;openRound(r);r.boss=[1,3];r.score=14000;r.total=14000;hand(r,'66666');
  settle(p);settle(p);assert.equal(p.wins,1);assert.equal(r.phase,'win');
  assert.ok(validJade(p));
  shop(r);r.round++;openRound(r);
  r.left=1;hand(r,'11234');settle(p);assert.equal(r.phase,'end');
});
