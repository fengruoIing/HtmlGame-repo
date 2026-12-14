import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../morning-dispatch/index.html', import.meta.url), 'utf8');
const source = html.split('<script id="engine">')[1].split('</script>')[0];
const lobby = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const api = runInNewContext(source + `
  ({ initial, startDay, frame, step, control, network, sample, body, motion, limits, release,
    warn, predict, swept, collision, arrive, incident, finishDay, purchase, projects, has,
    profile, record, validDispatch, checkpoint, restore, DAY, DT, CLEAR, vehicles, move, bogies, bezier, routePoint })`);
const { initial, startDay, step, control, sample, DT } = api;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clone = x => JSON.parse(JSON.stringify(x));
function single() {
  const s = initial(0, 0, 0);
  s.trains.length = 1;
  s.schedule = [];
  return s;
}
function advance(s, count) {
  for (let i = 0; i < count && s.stage === 'play'; i++) step(s);
}
function end(s) { advance(s, api.DAY / DT); }

test('三图站点、入口、合法端口和反向弧长采样', () => {
  for (const [m, stations, entries, switches] of [[0,5,3,6],[1,7,4,9],[2,8,5,11]]) {
    const g = api.network(m);
    assert.deepEqual([g.stations.length, g.entries.length, g.junctions.length], [stations, entries, switches]);
    for (const r of Object.values(g.rails)) {
      const a = g.arcs[r.id], b = g.arcs['~'+r.id];
      assert.equal(b.rail, r);
      assert.equal(g.nodes[r.to].routes[a.end.port].length, g.nodes[r.to].out.length);
      for (let i = 0; i <= 100; i++) {
        const d = i / 100 * r.L;
        const p = sample(a, d), q = sample(b, r.L - d);
        assert.ok(Math.hypot(p.x-q.x,p.y-q.y) < 1e-8);
        assert.ok(Math.abs(p.dx+q.dx)+Math.abs(p.dy+q.dy) < 1e-8);
        assert.ok(Math.abs(Math.hypot(p.dx,p.dy)-1) < 1e-10);
        if (d > .5) {
          const prev = sample(a, d-.5);
          assert.ok(Math.abs(Math.hypot(p.x-prev.x,p.y-prev.y)-.5) < .02);
        }
      }
    }
  }
});

test('车头锁定，预切、取消与末车出清在对应物理步生效', () => {
  const s = single(), j = s.junctions.J0, t = s.trains[0], L = s.g.rails.I0J0.L;
  while (t.s < L - api.CLEAR) step(s);
  assert.equal(j.occupants.length, 1);
  control(s, 'switch', 'J0');
  assert.equal(j.queuedBranch, 1);
  control(s, 'switch', 'J0');
  assert.equal(j.queuedBranch, null);
  control(s, 'switch', 'J0');
  while (t.s - t.len <= L + api.CLEAR) {
    assert.equal(j.activeBranch, 0);
    assert.equal(j.occupants.length, 1);
    step(s);
    assert.equal(api.body(s.g, t).length, 3);
  }
  assert.equal(t.path.at(-1).id, 'J0J1');
  assert.equal(j.activeBranch, 1);
  assert.equal(j.queuedBranch, null);
  assert.equal(j.occupants.length, 0);
});

test('60 / 120 / 240 Hz 经过相同操作到达同一物理状态，大帧夹紧', () => {
  function run(hz) {
    const s = initial(), clock = {rest:0};
    const inputs=new Map([[121,[['signal','J0']]],[359,[['switch','J5']]],
      [601,[['signal','J0']]],[791,[['switch','J4'],['switch','J4']]],[1301,[['undo']]]]);
    for (let i=0;i<hz*20;i++) api.frame(s,clock,1/hz,1,inputs);
    assert.deepEqual(clone(s.log.map(e=>e[0])),[121,359,601,791,791,1301]);
    assert.equal(s.tick,2400);
    return hash(s);
  }
  assert.equal(run(60), run(120));
  assert.equal(run(240), run(60));
  const s = single();
  api.frame(s, {rest:0}, 30);
  assert.equal(s.tick, 30);
  assert.throws(()=>step(s,[],1/60),/120/);
  const clock={rest:0};
  assert.equal(api.frame(s,clock,1/240),.5);assert.equal(s.tick,30);
  assert.equal(api.frame(s,clock,1/240),0);assert.equal(s.tick,31);
});

test('五种车以米制制动，停于安全线前，迟到红灯不撤销已获授权', () => {
  for (const [id,v] of Object.entries(api.vehicles)) {
    const s = single(), t = s.trains[0];
    Object.assign(t, { type:id, len:v[1]*26-4, s:130, prev:130, v:v[2] });
    control(s, 'signal', 'J0');
    const stop = s.g.rails.I0J0.L-api.CLEAR-18;
    for (let i=0;i<1300;i++) {
      step(s);
      assert.ok(t.s+t.v**2/(2*v[4])<=stop+1e-6);
    }
    assert.ok(Math.abs(t.s-stop)<1e-6);
    assert.equal(t.v, 0);
    control(s,'signal','J0');
    advance(s, 200);
    assert.ok(t.s>stop);
  }
  const s = single(), t = s.trains[0];
  while (!t.committed) step(s);
  control(s, 'signal', 'J0');
  advance(s, 230);
  assert.equal(t.path.at(-1).id, 'J0J1');
  assert.equal(s.junctions.J0.red, true);
});

test('预测不污染实车，连续两次命中或迫近亮灯，持续安全 300ms 消警', () => {
  const s=single(), t=s.trains[0], b=clone(t);
  b.v=0;b.s=b.prev=t.s+160;b.id=2;b.hold=10;s.trains.push(b);
  const before=hash(s.trains);
  api.predict(s);
  assert.equal(s.warnings['1/2'].visible,false);
  assert.ok(s.warnings['1/2'].eta<=2.5);
  api.predict(s,.1);
  assert.equal(s.warnings['1/2'].visible,true);
  assert.equal(hash(s.trains),before);
  for(let i=0;i<2;i++)api.warn(s,{},.1);
  assert.ok(s.warnings['1/2']);
  api.warn(s,{},.1);
  assert.equal(s.warnings['1/2'],undefined);
  api.warn(s,{'1/2':.85},0);
  assert.equal(s.warnings['1/2'].visible,true);
});

test('连续旋转胶囊、高速扫掠及同轨相对间距', () => {
  const car=(x,y,angle=0)=>({x,y,angle});
  assert.ok(api.swept(car(0,0),car(0,0,Math.PI),car(0,13),car(0,13)));
  assert.ok(api.swept(car(-50,0),car(50,0),car(0,0),car(0,0)));
  assert.equal(api.swept(car(0,0),car(0,0,Math.PI),car(0,16),car(0,16)),false);
  const s=single(), t=s.trains[0], b=clone(t);
  b.s=b.prev=t.s+t.len+2;
  assert.equal(api.collision(s.g,t,b),false);
  b.s-=3;
  assert.equal(api.collision(s.g,t,b),true);
});

test('六种事件覆盖客流收益、暴雨、检修、VIP、风控和延迟', () => {
  const s=single(),t=s.trains[0],r=s.g.rails.J2J3;
  const event=kind=>s.incidents=[{kind,start:0,end:20}];
  event(0);
  api.arrive(s,{...t,arrived:t.dest,due:0});
  assert.equal(s.income,90);assert.equal(s.people,108);
  event(1);
  assert.equal(api.limits(s,t,r).speed,60);
  assert.equal(api.limits(s,t,r).b,40/1.4);
  event(2);
  t.path=[{id:'J0J2',start:0}];t.prev=t.s=100;
  advance(s,800);
  assert.equal(t.v,0);
  assert.ok(api.initial(0,0,3).schedule.some(f=>f.type==='vip'));
  event(4);assert.equal(api.limits(s,t,r).speed,75*.65);
  event(5);control(s,'signal','J0');
  advance(s,119);assert.equal(s.junctions.J0.red,false);
  step(s);assert.equal(s.junctions.J0.red,true);
});

test('三图本地工程、通用升级、跨日保留与 85% 坡道限速', () => {
  for(let m=0;m<3;m++){
    const s=initial(m), oldCount=Object.keys(s.g.rails).length;
    assert.equal(api.purchase(s,0),false);
    s.stage='shop';s.cash=30000;
    for(const [i,[,cost]] of api.projects(m).entries()){
      const balance=s.cash;
      assert.ok(api.purchase(s,i));assert.equal(s.cash,balance-cost);
      assert.equal(api.purchase(s,i),false);
    }
    // 山区的后两项为驼峰快切和区段保护，其余三项各增加一条轨道。
    assert.equal(Object.keys(s.g.rails).length,oldCount+(m===2?3:4));
    assert.ok(s.g.rails.J2J3b);
    s.day++;startDay(s);
    assert.equal(s.shields,2);
    assert.equal(s.built.length,m?10:9);
    assert.ok(s.g.rails.J2J3b);
    assert.ok(api.has(s,1)&&api.has(s,3));
    const t=s.trains[0];
    assert.equal(api.limits(s,t,s.g.rails.I0J0).speed,75*1.1);
    if(m===2)assert.equal(api.limits(s,t,s.g.rails.I4J9).speed,75*1.1*.85);
    control(s,'signal','J0');control(s,'wave');
    assert.equal(s.junctions.J0.red,false);
  }
});

test('5 秒内回撤、三灯熄灭、代管、禅意与完美日', () => {
  const s=single();
  step(s,[['signal','J0']],0);assert.equal(s.tick,0);
  advance(s,600);assert.ok(control(s,'undo'));assert.equal(s.junctions.J0.red,false);
  control(s,'switch','J0');advance(s,601);assert.equal(control(s,'undo'),false);
  for(let i=0;i<3;i++)api.incident(s,{},{});
  assert.equal(s.stage,'failure');
  s.cash=600;s.income=100;api.finishDay(s,true);
  assert.ok(s.income>100);
  assert.equal(s.cash,500+s.income-Math.round(s.income*.4));assert.equal(s.lamps,1);
  const zen=initial(2,3);
  api.incident(zen,...zen.trains);
  assert.equal(zen.lamps,3);
  const good=single();good.dailyGood=good.dailyTotal=5;good.lamps=2;
  api.finishDay(good);assert.equal(good.lamps,3);assert.equal(good.bonus,120);
});

test('七日通关、无尽模式延续到 D8、每日同图只计首次', () => {
  for(const mode of [0,1]){
    const s=initial(0,mode);s.day=7;startDay(s);api.finishDay(s);
    assert.equal(s.stage,mode?'shop':'report');
    if(mode){s.day++;startDay(s);assert.equal(s.day,8);assert.equal(s.stage,'play')}
  }
  const p=api.profile(),a=initial(1,2,20261214,'2026-12-14');
  assert.equal(hash(a),hash(initial(1,2,20261214,'2026-12-14')));
  a.good=2;a.total=4;api.finishDay(a);api.record(p,a);
  a.good=3;api.record(p,a);assert.equal(p.daily[a.date],50);
});

test('日内指令与日终扩建存档可重演，拒绝损坏的断点', () => {
  const s=initial(0,0,0),p=api.profile();
  control(s,'switch','J0');control(s,'signal','J0');advance(s,530);
  control(s,'signal','J0');advance(s,180);s.notes=[];
  api.record(p,s);assert.ok(api.validDispatch(p));
  assert.equal(hash(api.restore(clone(p.checkpoint))),hash(s));
  end(s);assert.equal(s.stage,'shop');assert.ok(api.purchase(s,1));
  api.record(p,s);s.notes=[];
  assert.equal(hash(api.restore(clone(p.checkpoint))),hash(s));
  for(const mutate of [x=>x.checkpoint.tick=-2,x=>x.checkpoint.base.map=3,x=>x.checkpoint.log[0][2]='J10',
    x=>x.checkpoint.bought.push(1),x=>x.records[0].rate=101,x=>x.settings.music=4]){
    const bad=clone(p);mutate(bad);assert.equal(api.validDispatch(bad),false);
  }
});

test('客厅六键白名单，旧 4 / 5 键导入保留调度断点', () => {
  const create=runInNewContext(lobby.slice(lobby.indexOf('function createLobbyRecords('),lobby.indexOf('const records = createLobbyRecords('))+'\ncreateLobbyRecords');
  const fixture=readFileSync(new URL('lobby-records.test.mjs',import.meta.url),'utf8');
  const four=runInNewContext(fixture.slice(fixture.indexOf('const theme ='),fixture.indexOf('const pack ='))+'\nsaves');
  const jade=readFileSync(new URL('../jade-dice/index.html',import.meta.url),'utf8').split('<script id="engine">')[1].split('</script>')[0];
  const five={...four,jade_dice_rogue_save_v1:runInNewContext(jade+'\nprofile()')};
  const key='morning_dispatch_save_v1',p=api.profile();api.record(p,single());
  const six={...five,[key]:p};
  const storage={getItem(k){return this[k]??null},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}};
  const records=create(()=>storage);
  const pack=saves=>JSON.stringify({version:1,exportedAt:new Date().toISOString(),saves});
  records.prepare(pack(six)).restore();
  for(const saves of [four,five]){
    records.prepare(pack(saves)).restore();
    assert.deepEqual(clone(create(()=>storage).backup().data.saves),clone(six));
  }
  p.checkpoint.base.lamps=-1;
  assert.throws(()=>records.prepare(pack(six)));
});


test('短站距信号从上一段开始制动，保持最大制动约束', () => {
  const s=initial(0,0,0),t=s.trains[1];
  s.trains=[t];s.schedule=[];
  control(s,'signal','J2');
  for(let i=0;i<1200;i++){
    const before=t.v;
    step(s);
    assert.ok(before-t.v<=34*DT+1e-5);
  }
  assert.equal(t.v,0);
  assert.ok(Math.abs(t.s-s.g.rails.I1J1.L-s.g.rails.J1J2.L+36)<1e-5);
});

test('完整可达路线覆盖所有站点，扩建后新增目标可以排班', () => {
  for(let m=0;m<3;m++){
    for(const list of [[],[0,1,2,3,4]]){
      const g=api.network(m,list);
      const reachable=new Set(g.services.flat().map(r=>r.dest));
      assert.deepEqual([...reachable].sort(),[...g.stations].sort());
    }
  }
});

test('失灯接管会跑完剩余班次，存档恢复不重复扣款', () => {
  const s=initial(0,0,0);
  s.lamps=1;startDay(s);end(s);
  assert.equal(s.stage,'failure');
  const before=s.income;
  api.finishDay(s,true);
  assert.ok(s.income>before);
  assert.equal(s.tick,8640);
  assert.equal(s.cash,460+s.income-Math.round(s.income*.4));
  const copy=api.restore(clone(api.checkpoint(s)));
  assert.equal(copy.stage,'shop');assert.equal(copy.cash,s.cash);
  assert.equal(copy.lamps,1);
  s.day++;startDay(s);
  assert.equal(api.checkpoint(s).tick,0);
});

test('扩建后三图全弧独立折线积分、反查精度与双向端口共切',()=>{
  for(let map=0;map<3;map++){
    const g=api.network(map,[0,1,2,3,4]);
    for(const r of Object.values(g.rails)){
      const a=g.arcs[r.id];
      let length=0,prev=api.bezier(r.p,0);
      for(let i=1;i<=4096;i++){
        const p=api.bezier(r.p,i/4096);
        length+=Math.hypot(p.x-prev.x,p.y-prev.y);
        if(i%32===0){
          const q=sample(a,length);
          assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<.007,r.id);
        }
        prev=p;
      }
      assert.ok(Math.abs(length-r.L)<.0001,r.id);
    }
    for(const a of Object.values(g.arcs)){
      const n=g.nodes[a.end.node],p=sample(a,a.L);
      for(const id of a.dir===1?n.out:n.back){
        const next=g.arcs[id],q=sample(next,0);
        assert.ok(n.routes[a.end.port].includes(next.start.port));
        assert.ok(Math.hypot(p.x-q.x,p.y-q.y,p.dx-q.dx,p.dy-q.dy)<1e-9,id);
      }
    }
  }
});

function place(s,id,pos,type='commuter',number=1){
  const v=api.vehicles[type];
  return {...s.trains[0],id:number,type,len:v[1]*26-4,v:v[2],s:pos,prev:pos,path:[{id,start:0}]};
}
test('3、4、5 节车跨岔插值按已行路线分别取两转向架，尾部出清才换向',()=>{
  for(const type of ['commuter','express','freight']){
    const s=single(),L=s.g.arcs.I0J0.L,t=place(s,'I0J0',L-19,type);
    s.trains=[t];control(s,'switch','J0');advance(s,4);
    control(s,'switch','J0');
    assert.equal(s.junctions.J0.queuedBranch,0);
    while(t.s<L+t.len+api.CLEAR){
      step(s);
      const d=(t.s+t.prev)/2,cars=api.body(s.g,t,d);
      assert.equal(cars.length,api.vehicles[type][1]);
      const at=x=>x<L?sample(s.g.arcs.I0J0,x):sample(s.g.arcs.J0J2,x-L);
      cars.forEach((c,i)=>{
        const a=at(d-i*26-4),b=at(d-i*26-18);
        assert.ok(Math.hypot(c.x-(a.x+b.x)/2,c.y-(a.y+b.y)/2)<1e-7);
        assert.ok(Math.abs(c.angle-Math.atan2(a.y-b.y,a.x-b.x))<1e-7);
      });
    }
    assert.equal(t.path.at(-1).id,'J0J2');
    assert.equal(s.junctions.J0.activeBranch,0);
  }
});

test('多车共同压岔、三出口连点取消、后车停车，最后占用者撤离才执行',()=>{
  const s=single();s.g=api.network(0,[1]);
  const j=s.junctions.J2,L=s.g.arcs.J1J2.L;
  const a=place(s,'J1J2',L-18),b=place(s,'J5J2',s.g.arcs.J5J2.L-18,'freight',2);
  api.move(s,a,DT);api.move(s,b,DT);
  assert.equal(j.occupants.length,2);
  for(const expected of [1,2,null,1,2]){
    control(s,'switch','J2');assert.equal(j.activeBranch,0);assert.equal(j.queuedBranch,expected);
  }
  const c=place(s,'J1J2',78,'commuter',3);
  for(let i=0;i<400;i++)api.move(s,c,DT);
  assert.ok(Math.abs(c.s-(L-36))<1e-6);assert.equal(c.v,0);
  a.s=L+a.len+api.CLEAR;api.release(s,a);assert.equal(j.occupants.length,2);
  a.s+=.001;api.release(s,a);assert.equal(j.activeBranch,0);
  api.release(s,b,true);assert.equal(j.activeBranch,2);assert.equal(j.queuedBranch,null);
  api.move(s,c,DT);assert.ok(c.v>0);
});

test('干轨和暴雨桥五种车在临界制动点停车，刚进入不可停车区保留通行权',()=>{
  for(const [type,v] of Object.entries(api.vehicles))for(const wet of [false,true]){
    const s=single(),stop=s.g.arcs.J2J3.L-36,b=v[4]/(wet?1.4:1);
    s.incidents=wet?[{kind:1,start:0,end:20}]:[];
    const t=place(s,'J2J3',stop-v[2]**2/(2*b),type);
    s.trains=[t];control(s,'signal','J3');
    for(let k=0;k<850;k++){
      const prev=t.v;step(s);
      assert.ok(prev-t.v<=b*DT+1e-6);
      assert.ok(t.s+t.v**2/(2*b)<=stop+1e-6);
      assert.equal(t.committed,false);
    }
    assert.ok(Math.abs(t.s-stop)<1e-6);assert.equal(t.v,0);
    const late=place(s,'J2J3',stop-v[2]**2/(2*b)+.01,type);
    api.move(s,late,DT);
    assert.ok(late.committed);assert.ok(v[2]-late.v<=b*DT+1e-6);
  }
});

test('暴雨预告不能解除正在制动的红灯，雨中停车只增加剩余动能的制动距离',()=>{
  for(const start of [5.5,1,.25]){
    const s=single(),stop=s.g.arcs.J2J3.L-36;
    s.incidents=[{kind:1,start,end:20}];
    const t=place(s,'J2J3',stop-(start>5?80:105));
    s.trains=[t];control(s,'signal','J3');
    for(let k=0;k<800;k++){
      const prev=t.v;step(s);
      assert.ok(prev-t.v<=40*DT/(s.time>=start?1.4:1)+1e-6);
      assert.ok(!t.committed&&t.s<=stop+1e-6);
    }
    assert.ok(Math.abs(t.s-stop)<1e-6);
  }
});

test('对向车按物理轨坐标相遇、背离不误报，反向车可经岔口继续行驶',()=>{
  const s=single(),L=s.g.arcs.I0J0.L;
  const a=place(s,'I0J0',120),b=place(s,'~I0J0',L-420,'commuter',2);
  s.trains=[a,b];api.predict(s);
  assert.ok(Math.abs(s.warnings['1/2'].eta-2)<=.05);
  advance(s,241);assert.equal(s.loss,1);
  const c=place(single(),'~I0J0',L-120);
  a.prev=330;a.s=460;c.prev=L-120;c.s=L-5;
  assert.equal(api.collision(s.g,a,c),false);
  const r=single(),t=place(r,'~J0J1',r.g.arcs.J0J1.L-1);
  r.trains=[t];advance(r,4);assert.equal(t.path.at(-1).id,'~I0J0');
});

test('实际平交弯道同刻冲突、错峰安全、预警去重且不依赖预警触发碰撞',()=>{
  for(const gap of [0,1.5]){
    const s=single(),L=s.g.arcs.J4J5.L;
    const a=place(s,'J1T3',137-75*1.4),b=place(s,'J5J2',L+167-75*(1.4+gap),'commuter',2);
    b.path=[{id:'J4J5',start:0},{id:'J5J2',start:L}];
    if(b.s<L)b.path.pop();
    s.junctions.J5.activeBranch=1;s.trains=[a,b];
    api.predict(s);api.predict(s);
    const w=s.warnings['1/2'];
    if(gap)assert.equal(w,undefined);
    else{assert.equal(w.visible,false);assert.ok(Math.abs(w.eta-1.4)<=.05)}
    advance(s,12);if(!gap)assert.equal(s.warnings['1/2'].visible,true);
    while(s.time<3&&!s.loss){s.warnings={};step(s)}
    assert.equal(s.loss,gap?0:1);
    if(!gap)assert.ok(Math.abs(s.time-w.eta)<=.05);
  }
});

test('跨段高速扫掠覆盖弯道中部和同轨整车穿越，同速保持净距无碰撞',()=>{
  const s=single(),L=s.g.arcs.J4J5.L,a=place(s,'J1T3',148),b=place(s,'J4J5',L-80);
  b.path.push({id:'J5J2',start:L});b.s=L+260;
  assert.ok(api.collision(s.g,a,b));
  const c=place(s,'I0J0',80),d=place(s,'I0J0',200);
  c.s=550;assert.ok(api.collision(s.g,c,d));
  c.s=400;d.s=520;assert.equal(api.collision(s.g,c,d),false);
});

test('同轨追尾计入实际红灯制动，两个独立冲突对不会互相遮蔽',()=>{
  const s=single();
  const pair=(id,n)=>[place(s,id,150,'commuter',n),
    {...place(s,id,385,'commuter',n+1),v:0,hold:5}];
  s.trains=[...pair('I0J0',1),...pair('I1J1',3)];
  api.predict(s);assert.deepEqual(Object.keys(s.warnings).sort(),['1/2','3/4']);
  assert.ok(s.warnings['1/2'].eta>2&&s.warnings['1/2'].eta<=2.5);
  const red=single(),L=red.g.arcs.I0J0.L;
  const a=place(red,'I0J0',L-160),b=place(red,'J0J1',86,'commuter',2);
  b.hold=5;b.v=0;red.trains=[a,b];api.predict(red);assert.ok(red.warnings['1/2']);
  control(red,'signal','J0');assert.equal(red.warnings['1/2'],undefined);
  advance(red,340);assert.equal(red.loss,0);
});

test('客厅与游戏同步拒绝非法开局工程、虚假操作和日期，无法重演的购买不静默丢失',()=>{
  const create=runInNewContext(lobby.slice(lobby.indexOf('function createLobbyRecords('),lobby.indexOf('const records = createLobbyRecords('))+'\ncreateLobbyRecords');
  const key='morning_dispatch_save_v1',p=api.profile(),s=single();
  api.record(p,s);
  const local=new Map([[key,JSON.stringify(p)]]);
  const records=create(()=>({getItem:k=>local.get(k)??null}));
  assert.deepEqual(clone(records.backup().data.saves[key]),clone(p));
  for(const mutate of [c=>c.bought.push(1),c=>c.base.built.push(1),c=>c.auto=true,
    c=>c.log.push([0,'undo','']),c=>c.log.push([0,'wave','']),c=>c.base.day=8,
    c=>{c.base.mode=2;c.base.date='2026-02-30'},c=>{c.tick=8640;c.base.day=7;c.bought=[1]}]){
    const bad=clone(p);mutate(bad.checkpoint);
    assert.equal(api.validDispatch(bad),false);
    assert.throws(()=>records.prepare(JSON.stringify({version:1,exportedAt:new Date().toISOString(),saves:{[key]:bad}})));
  }
  const impossible=clone(p.checkpoint);impossible.auto=true;impossible.tick=1;
  assert.equal(api.restore(impossible),null);
  assert.equal(api.restore({...p.checkpoint,bought:[1]}),null);
});
