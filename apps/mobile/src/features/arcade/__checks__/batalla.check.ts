import { carve, COLS, LINES, WEAPONS, cpuMove, floorAt, game, groundAt, MAP_IDS, MAPS, OBJ_DEF, predictImpact, RETREAT_STAMINA, simulate, teamsAlive, W, type BatallaAction, type BatallaState, type Obj } from '../games/batalla/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const ok = (v: unknown, m: string) => {
  if (!v) fail(m);
};

const P = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `T${i}`, emoji: '🐼', color: '#000', cpu: true }));

// terrain + carve
for (const map of MAP_IDS) {
  const s = game.initialState(P(2), 42, { difficulty: 'normal', variant: map });
  ok(s.map === map, `map ${map}`);
  ok(s.top.length === COLS, 'cols');
  ok(s.bichos.length === 6, '3 per team with 2 teams');
  ok(s.bichos.every((b) => b.y < s.water && Math.abs(groundAt(s.top, b.x) - b.y) < 0.5), `${map}: critters stand on dry ground`);
  ok(MAPS[map].name.length > 0, 'name');
  ok(s.objs.length >= 5, `${map}: has buildings and obstacles (${s.objs.length})`);
  ok(s.objs.some((o) => o.k === 'tambor'), `${map}: has barrels`);
  ok(s.bichos.every((b) => !s.objs.some((o) => !OBJ_DEF[o.k].floats && Math.abs(b.x - o.x) < o.w / 2)), `${map}: nobody spawns inside a building`);
}
const four = game.initialState(P(4), 7, { difficulty: 'normal' });
ok(four.bichos.length === 8 && four.teams === 4, '2 per team with 4 teams');
const t0 = [400, 400, 400];
const top = Array(COLS).fill(400);
carve(top, 500, 400, 30);
ok(top[100] > 400 && top[0] === 400, 'carve digs only around the blast');
void t0;

// determinism + turn rules
const a = game.initialState(P(2), 99, { difficulty: 'normal', variant: 'isla' });
const b = game.initialState(P(2), 99, { difficulty: 'normal', variant: 'isla' });
ok(JSON.stringify(a) === JSON.stringify(b), 'same seed → same game');
const cur = game.currentPlayer(a);
ok(cur === a.turnTeam, 'current player is the team in turn');
ok(game.reduce(a, { t: 'walk', dir: 1 }, (cur + 1) % 2) === a, 'other team cannot act');
ok(game.reduce(a, { t: 'next' }, cur) === a, 'players cannot dispatch next');
ok(game.reduce(a, { t: 'fire', w: 'sandia', a: 45, p: 50 }, cur).phase === 'show', 'fire starts the show');
const noAmmo: BatallaState = { ...a, ammo: a.ammo.map((x) => ({ ...x, sandia: 0 })) };
ok(game.reduce(noAmmo, { t: 'fire', w: 'sandia', a: 45, p: 50 }, cur) === noAmmo, 'no ammo → illegal');
const walked = game.reduce(a, { t: 'walk', dir: 1, n: 3 }, cur);
ok(walked.stamina <= a.stamina, 'walking costs stamina');
const fired = game.reduce(a, { t: 'fire', w: 'globo', a: 60, p: 70 }, cur);
ok(fired.ammo[cur].globo === -1, 'balloons are unlimited');
ok(game.currentPlayer(fired) === -1, 'nobody acts during the show');
const auto = game.autoStep!(fired);
ok(auto && auto.action.t === 'next' && auto.delayMs > 300, 'show ends with an auto step');
const afterShot = game.reduce(fired, { t: 'next' }, -1);
ok(afterShot.phase === 'retreat' || afterShot.phase === 'over' || afterShot.phase === 'aim', 'after the show: retreat time');
if (afterShot.phase === 'retreat') {
  ok(afterShot.stamina === RETREAT_STAMINA && game.currentPlayer(afterShot) === cur, 'the same team runs away');
  ok(game.reduce(afterShot, { t: 'fire', w: 'globo', a: 60, p: 70 }, cur) === afterShot, 'no second shot while retreating');
  ok(game.autoStep!(afterShot)?.action.t === 'next', 'retreat ends by itself');
}
const nextTurn = afterShot.phase === 'retreat' ? game.reduce(afterShot, { t: 'pass' }, cur) : afterShot;
ok(nextTurn.phase === 'aim' || nextTurn.phase === 'over', 'next turn');
if (nextTurn.phase === 'aim') ok(nextTurn.turnTeam !== fired.turnTeam, 'turn passes to the other team');
// idle timeout passes the turn
const idle = game.reduce(a, { t: 'next' }, -1);
ok(idle.phase === 'aim' && idle.turnTeam !== a.turnTeam, 'idle timeout passes the turn');

// a direct hit hurts and the critter speaks
{
  const s = game.initialState(P(2), 5, { difficulty: 'normal', variant: 'luna' });
  const me = s.bichos[s.active];
  const target = s.bichos.find((x) => x.team !== me.team)!;
  const flat = { ...s, objs: [], top: Array(COLS).fill(400), wind: 0, bichos: s.bichos.map((x) => ({ ...x, y: 400, x: x.id === me.id ? 300 : x.id === target.id ? 360 : x.x < 500 ? 80 : 900 })) };
  let best: { hp: number } | null = null;
  for (let ang = 0; ang <= 85 && !best; ang += 1) {
    for (let p = 5; p <= 60; p += 1) {
      const hit = predictImpact(flat, 'globo', ang, p);
      if (hit && Math.abs(hit.x - 360) < 6) {
        const out = simulate(flat, { t: 'fire', w: 'globo', a: ang, p });
        const t = out.state.bichos.find((x) => x.id === target.id)!;
        best = { hp: t.hp };
        ok(out.state.show!.dmg.some((d) => d.id === target.id), 'damage popup');
        ok(out.state.show!.says.some((x) => x.id === target.id), 'victim says something funny');
        ok(out.state.show!.booms.length >= 1, 'boom recorded');
        break;
      }
    }
  }
  ok(best && best.hp < 100, 'a balloon on target deals damage');
}

// melee hammer + teleport
{
  const s = game.initialState(P(2), 11, { difficulty: 'normal', variant: 'desierto' });
  const me = s.bichos[s.active];
  const foe = s.bichos.find((x) => x.team !== me.team)!;
  const flat: BatallaState = { ...s, objs: [], top: Array(COLS).fill(400), bichos: s.bichos.map((x) => ({ ...x, y: 400, face: 1, x: x.id === me.id ? 500 : x.id === foe.id ? 520 : x.x < 500 ? 60 : 940 })) };
  const out = simulate(flat, { t: 'fire', w: 'martillo', a: 0, p: 0 }).state;
  const f2 = out.bichos.find((x) => x.id === foe.id)!;
  ok(f2.hp < 100 && f2.x > 540, 'hammer hurts and launches');
  const tp = simulate(flat, { t: 'fire', w: 'puerta', a: 0, p: 0, tx: 800, ty: 100 }).state;
  ok(Math.abs(tp.bichos.find((x) => x.id === me.id)!.x - 800) < 1 && tp.bichos.find((x) => x.id === me.id)!.y === 400, 'magic door teleports and falls to the ground');
}

// obstacles: barrels explode, walls block, backflip climbs, plank and pick
{
  const s = game.initialState(P(2), 21, { difficulty: 'normal', variant: 'isla' });
  const me = s.bichos[s.active];
  const foe = s.bichos.find((x) => x.team !== me.team)!;
  const base: BatallaState = {
    ...s,
    top: Array(COLS).fill(400),
    wind: 0,
    objs: [],
    crates: [],
    bichos: s.bichos.map((x) => ({ ...x, y: 400, face: 1, x: x.id === me.id ? 200 : x.id === foe.id ? 640 : x.x < 500 ? 40 : 960 })),
  };
  const barrel = (x: number, id: number): Obj => ({ id, k: 'tambor', x, y: 400 - OBJ_DEF.tambor.h + 4, w: OBJ_DEF.tambor.w, h: OBJ_DEF.tambor.h, hp: OBJ_DEF.tambor.hp });
  const withBarrels: BatallaState = { ...base, objs: [barrel(610, 0), barrel(630, 1)] };
  // pick the throw that lands on the first barrel
  let boomed = false;
  for (let ang = 10; ang <= 80 && !boomed; ang++) {
    for (let p = 10; p <= 100; p++) {
      const hit = predictImpact(withBarrels, 'globo', ang, p);
      if (hit && Math.abs(hit.x - 610) < 6) {
        const out = simulate(withBarrels, { t: 'fire', w: 'globo', a: ang, p }).state;
        ok(out.show!.gone.length >= 1 && out.show!.booms.some((b) => b.k === 'tambor'), 'a hit barrel explodes');
        ok(out.objs.length < 2, 'barrels are gone');
        ok(out.bichos.find((x) => x.id === foe.id)!.hp < 100, 'the barrel blast hurts the critter next to it');
        boomed = true;
        break;
      }
    }
  }
  ok(boomed, 'found a throw onto the barrel');
  // a wall stops walking; a backflip lands on top of a house
  const wall: Obj = { id: 5, k: 'muro', x: 230, y: 400 - OBJ_DEF.muro.h + 4, w: OBJ_DEF.muro.w, h: OBJ_DEF.muro.h, hp: OBJ_DEF.muro.hp };
  const walled = { ...base, objs: [wall] };
  const w1 = game.reduce(walled, { t: 'walk', dir: 1, n: 6 }, walled.turnTeam);
  const w2 = game.reduce(w1, { t: 'walk', dir: 1, n: 6 }, walled.turnTeam);
  ok(w2.bichos[w2.active].x < 230 - OBJ_DEF.muro.w / 2, 'a wall blocks the way');
  const house: Obj = { id: 6, k: 'casa', x: 190, y: 400 - OBJ_DEF.casa.h + 4, w: OBJ_DEF.casa.w, h: OBJ_DEF.casa.h, hp: OBJ_DEF.casa.hp };
  const nearHouse: BatallaState = { ...base, objs: [house], bichos: base.bichos.map((x) => (x.id === me.id ? { ...x, x: 225, face: 1 } : x)) };
  const flipped = game.reduce(nearHouse, { t: 'jump', back: true }, nearHouse.turnTeam);
  const fl = flipped.bichos[flipped.active];
  ok(flipped.phase === 'aim' && Math.abs(fl.y - house.y) < 1, `backflip lands on the roof (y ${fl.y}, roof ${house.y})`);
  ok(floorAt(flipped.top, flipped.objs, fl.x, fl.y - 1) === house.y, 'standing on the roof');
  // plank and pick
  const plank = simulate(base, { t: 'fire', w: 'tablon', a: 0, p: 0, tx: 400, ty: 330 }).state;
  ok(plank.objs.some((o) => o.k === 'tablon' && o.y === 330) && plank.ammo[base.turnTeam].tablon === 1 && plank.fired === 2, 'plank placed, no retreat after tools');
  const dug = simulate(base, { t: 'fire', w: 'pico', a: 0, p: 0 }).state;
  ok(dug.bichos[dug.active].y > 405 && dug.bichos[dug.active].hp === 100, 'the pick digs a hole to hide in, without hurting');
  // a bullet hits a building instead of passing through
  const shield: Obj = { ...house, id: 7, x: 420 };
  const blocked = { ...base, objs: [shield] };
  for (let p = 30; p <= 100; p += 5) {
    const hit = predictImpact(blocked, 'cohete', 12, p);
    if (hit && hit.x > 380 && hit.x < 460) {
      ok(hit.x <= 420 + OBJ_DEF.casa.w / 2 + 3, 'shots stop at the house');
      break;
    }
  }
}

// full bot games on every map end, stay small enough for a call and keep the CPU fast
let worstCpu = 0;
let biggest = 0;
for (const [i, map] of MAP_IDS.entries()) {
  for (const teams of [2, 4]) {
    let s = game.initialState(P(teams), 1000 + i * 17 + teams, { difficulty: i % 3 === 0 ? 'facil' : i % 3 === 1 ? 'normal' : 'dificil', variant: map });
    let moves = 0;
    while (!game.outcome(s) && moves < 600) {
      const auto = s.phase === 'show' || (s.phase === 'retreat' && s.stamina < RETREAT_STAMINA) ? game.autoStep!(s) : null;
      if (auto) {
        s = game.reduce(s, auto.action, -1);
      } else {
        const cp = game.currentPlayer(s);
        const t = Date.now();
        const m: BatallaAction | null = cpuMove(s, s.difficulty, moves * 31 + 7);
        worstCpu = Math.max(worstCpu, Date.now() - t);
        ok(m, 'cpu always has a move');
        const n = game.reduce(s, m!, cp);
        if (n === s) {
          // e.g. facing change rejected: pass instead
          s = game.reduce(s, { t: 'pass' }, cp);
        } else s = n;
      }
      biggest = Math.max(biggest, JSON.stringify(s).length);
      ok(s.bichos.every((x) => x.x >= 0 && x.x <= W), 'critters stay on the map');
      moves++;
    }
    const o = game.outcome(s);
    ok(o, `${map}/${teams}: game ends (moves ${moves})`);
    ok(o!.draw || teamsAlive(s).length === 1, 'one team left (or a draw)');
  }
}

// ── new gadgets, water everywhere, kid-friendly lines ──
{
  ok(!Object.values(LINES).flat().some((l) => /cresta/i.test(l)), 'no rude lines');
  for (const map of MAP_IDS) {
    const s = game.initialState(P(2), 4242, { difficulty: 'normal', variant: map });
    ok(s.top.some((y) => y > s.water), `${map}: has water to push critters into`);
  }
  const base = game.initialState(P(2), 77, { difficulty: 'normal', variant: 'luna' });
  const me = base.bichos[base.active];
  const foe = base.bichos.find((x) => x.team !== me.team)!;
  const flatTop = Array(COLS).fill(400);
  const arena = (meX: number, foeX: number, extra: Partial<BatallaState> = {}): BatallaState => ({
    ...base,
    objs: [],
    wind: 0,
    top: flatTop,
    ammo: base.ammo.map((x) => Object.fromEntries(Object.keys(x).map((k) => [k, 3])) as typeof x),
    bichos: base.bichos.map((x) => ({ ...x, face: 1, y: 400, x: x.id === me.id ? meX : x.id === foe.id ? foeX : x.x < 500 ? 40 : 960 })),
    ...extra,
  });
  // uppercut: the foe flies up and lands hurt
  const pun = simulate(arena(500, 525), { t: 'fire', w: 'puno', a: 0, p: 0 });
  const pf = pun.state.bichos.find((x) => x.id === foe.id)!;
  ok((pun.dealt[foe.id] ?? 0) >= WEAPONS.puno.damage, 'punch hurts');
  ok(pun.state.show!.paths.find((x) => x.id === foe.id)!.pts.some((v, i) => i % 2 === 1 && v < 330), 'punch lifts the foe high');
  void pf;
  // home run into the water at the edge of the map
  const edge = flatTop.map((y, i) => (i > 180 ? 600 : y));
  const bat = simulate(arena(820, 845, { top: edge }), { t: 'fire', w: 'bate', a: 0, p: 0 });
  ok(bat.state.bichos.find((x) => x.id === foe.id)!.st === 'swim', 'bat sends the foe into the water');
  // off the side of the map = water too
  const side = simulate(arena(950, 975), { t: 'fire', w: 'bate', a: 0, p: 0 });
  ok(side.state.bichos.find((x) => x.id === foe.id)!.st === 'swim', 'knocked off the map side = swimming');
  // the cows walk to the foe and explode
  const cow = simulate(arena(300, 420), { t: 'fire', w: 'vaca', a: 0, p: 0 });
  ok((cow.dealt[foe.id] ?? 0) > 10, 'cows reach the foe and blow up');
  ok(cow.state.show!.shots.filter((x) => x.e === '🐄').length === 2, 'two cows');
  // holy pineapple: huge blast
  const holy = simulate(arena(300, 600), { t: 'fire', w: 'santa', a: 60, p: 20 });
  ok(holy.state.show!.booms.some((b) => b.r === WEAPONS.santa.blast), 'holy pineapple explodes big');
  ok(holy.state.show!.says.some((x) => x.s.includes('Aleluya')), 'holy pineapple sings');
  // cluster weapons split into pieces
  for (const w of ['racimo', 'mortero'] as const) {
    const cl = simulate(arena(300, 700), { t: 'fire', w, a: 50, p: 30 });
    ok(cl.state.show!.shots.length >= 1 + WEAPONS[w].frags!.n, `${w} splits`);
    ok(cl.state.show!.booms.length >= 2, `${w} several booms`);
  }
  // the turn timer keeps its deadline while the critter moves
  const k1 = game.autoStep!(base);
  const walked2 = game.reduce(base, { t: 'walk', dir: 1, n: 2 }, base.turnTeam);
  const k2 = game.autoStep!(walked2);
  ok(k1?.key && k1.key === k2?.key && k1.delayMs === 30_000, 'a 30 s turn that moving does not reset');
}

// ── sheep, super sheep, granny, donkey, plane, quake, banana; chat; supply planes ──
{
  const base = game.initialState(P(2), 77, { difficulty: 'normal', variant: 'isla' });
  const me = base.bichos[base.active];
  const foe = base.bichos.find((x) => x.team !== me.team)!;
  const flatTop = Array(COLS).fill(400);
  const arena = (meX: number, foeX: number, extra: Partial<BatallaState> = {}): BatallaState => ({
    ...base,
    objs: [],
    wind: 0,
    top: flatTop,
    ammo: base.ammo.map((x) => Object.fromEntries(Object.keys(x).map((k) => [k, 3])) as typeof x),
    bichos: base.bichos.map((x) => ({ ...x, face: 1, y: 400, x: x.id === me.id ? meX : x.id === foe.id ? foeX : x.x < 500 ? 40 : 960 })),
    ...extra,
  });
  const wall: Obj = { id: 99, k: 'muro', x: 400, y: 354, w: 14, h: 46, hp: 90 };
  const sheep = simulate(arena(300, 520, { objs: [wall] }), { t: 'fire', w: 'oveja', a: 0, p: 0 });
  ok((sheep.dealt[foe.id] ?? 0) > 10, 'the sheep hops the wall and reaches the foe');
  const granny = simulate(arena(300, 400), { t: 'fire', w: 'abuelita', a: 0, p: 0 });
  ok((granny.dealt[foe.id] ?? 0) > 10, 'granny walks to the foe');
  const sup = simulate(arena(300, 700), { t: 'fire', w: 'superoveja', a: 0, p: 0, tx: 700, ty: 389 });
  ok((sup.dealt[foe.id] ?? 0) > 20, 'super sheep flies to the target');
  const donkey = simulate(arena(200, 700), { t: 'fire', w: 'burro', a: 0, p: 0, tx: 700 });
  ok(donkey.state.show!.booms.filter((b) => b.k === 'burro').length >= 3, 'the donkey smashes several times');
  const dig = simulate(arena(200, 900), { t: 'fire', w: 'burro', a: 0, p: 0, tx: 600 });
  ok(dig.state.top[Math.floor(600 / (W / COLS))] > 480, 'the donkey digs deep');
  const air = simulate(arena(200, 700), { t: 'fire', w: 'avion', a: 0, p: 0, tx: 700 });
  ok(air.state.show!.shots.filter((x) => x.e === '💣').length === 5, 'the plane drops 5 bombs');
  ok((air.dealt[foe.id] ?? 0) > 10, 'air strike hits around the target');
  ok(air.state.bichos.every((b) => b.x >= 0 && b.x <= W), 'everyone stays on the map after the air strike');
  const quake = simulate(arena(300, 700), { t: 'fire', w: 'terremoto', a: 0, p: 0 });
  ok(quake.state.bichos.filter((b) => b.st === 'ok').every((b) => (quake.dealt[b.id] ?? 0) >= 10), 'the quake shakes everyone');
  const ban = simulate(arena(300, 700), { t: 'fire', w: 'banana', a: 50, p: 40 });
  ok(ban.state.show!.shots.filter((x) => x.e === '🍌').length >= 6, 'banana splits into 5');
  // rare weapons start empty
  ok(base.ammo[0].banana === 0 && base.ammo[0].burro === 0, 'rare weapons only from boxes');
  // chat: any team, any time, limited
  const other = (base.turnTeam + 1) % base.teams;
  const c1 = game.reduce(base, { t: 'say', i: 3 }, other);
  ok(c1 !== base && c1.say?.emo === '😎' && base.bichos.find((b) => b.id === c1.say!.id)!.team === other, 'a kid can talk out of turn');
  let c = c1;
  for (let k = 0; k < 5; k++) c = game.reduce(c, { t: 'say', i: 11 }, other);
  ok((c.said?.[other]?.[1] ?? 0) === 3, 'three lines per turn max');
  ok(game.reduce(base, { t: 'say', i: 999 }, other) === base, 'unknown line rejected');
  ok(game.reduce(base, { t: 'say', i: 0 }, 7) === base, 'unknown team rejected');
  const showing = game.reduce(base, { t: 'fire', w: 'globo', a: 60, p: 50 }, base.turnTeam);
  const k1 = game.autoStep!(showing);
  const k2 = game.autoStep!(game.reduce(showing, { t: 'say', i: 0 }, other));
  ok(k1?.key && k1.key === k2?.key, 'talking does not stretch the shot animation');
  // supply planes show up and drop rare stuff
  let planes = 0;
  for (let seed = 1; seed < 80; seed++) {
    let s = game.initialState(P(2), seed, { difficulty: 'normal', variant: 'isla' });
    for (let t = 0; t < 6; t++) s = game.reduce(game.reduce(s, { t: 'pass' }, s.turnTeam), { t: 'next' }, -1);
    if (s.crates.some((x) => x.air)) planes++;
  }
  ok(planes > 5, `supply planes drop boxes (${planes})`);
}
console.log(`batalla: worst cpu ${worstCpu}ms, biggest state ${biggest} chars`);
ok(biggest < 14_000, 'state fits in a reliable data message');
console.log('batalla ok');
