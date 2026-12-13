import { describe, expect, it } from 'vitest';
import { BOSSES, COURSES } from '../src/data/courses';
import { GOLFERS } from '../src/data/golfers';
import { PLANETS, planet } from '../src/data/planets';
import { flatCarry, FULL_SIM, simulate } from '../src/sim/ball';
import { Field } from '../src/sim/field';
import { Round, STROKE_LIMIT } from '../src/sim/round';
import { availableTypes, bagFor, buildLaunch, caddie, CLUBS, puttRangeFor, type ShotInput } from '../src/sim/shots';

const base = (o: Partial<ShotInput> = {}): ShotInput => ({
  club: '7I', type: 'full', aim: 0, spin: 0, shape: 0, power: 1, face: 0, tempo: 0, shapeMode: 'execution', puttRange: 12, clock: 0, ...o,
});
const wren = GOLFERS[0];
const fieldOf = (id: string, h = 0) => {
  const c = COURSES.find((k) => k.id === id)!;
  return new Field(c.holes[h], planet(c.planet));
};

describe('shot model', () => {
  it('spaces the bag on every planet', () => {
    for (const p of PLANETS) {
      const bag = bagFor(p);
      let prev = Infinity;
      for (const c of CLUBS) {
        if (c.id === 'PT') continue;
        const { carry } = flatCarry(p, { speed: bag.get(c.id)!, loft: (c.loft * Math.PI) / 180, dir: 0, back: (c.rpm * Math.PI) / 30, side: 0 });
        expect(Math.abs(carry - p.driverCarry * c.frac)).toBeLessThan(1);
        expect(carry).toBeLessThan(prev);
        prev = carry;
      }
    }
  });

  const land = (o: Partial<ShotInput>, id = 'lowtide', opt = {}) => {
    const f = fieldOf(id);
    return simulate(f, { x: 0, z: 0 }, buildLaunch(base(o), wren, f.planet, 'fairway'), { ...FULL_SIM, wind: false, ...opt });
  };

  it('curves right for a slice, left for a hook, and more in dense air', () => {
    const slice = land({ shape: 1 }, 'lowtide', { carryOnly: true }), hook = land({ shape: -1 }, 'lowtide', { carryOnly: true });
    expect(slice.end.x).toBeGreaterThan(5);
    expect(hook.end.x).toBeLessThan(-5);
    const thin = land({ shape: 1 }, 'gallery', { carryOnly: true });
    expect(slice.end.x / slice.carry).toBeGreaterThan((1.5 * thin.end.x) / thin.carry);
  });

  it('runs further with topspin than backspin, relative to carry', () => {
    const top = land({ spin: -1 }), back = land({ spin: 1 });
    expect(top.total - top.carry).toBeGreaterThan(back.total - back.carry);
  });

  it('only lets strike error curve the ball in execution mode', () => {
    const p = planet('undertow');
    expect(buildLaunch(base({ face: 0.6, shapeMode: 'dial' }), wren, p, 'fairway').side).toBe(0);
    expect(buildLaunch(base({ face: 0.6 }), wren, p, 'fairway').side).toBeGreaterThan(5);
  });

  it('offers short-game shots only when close', () => {
    const p = planet('undertow');
    expect(availableTypes(180, 'fairway', false, p)).toEqual(['full', 'punch']);
    expect(availableTypes(25, 'fairway', false, p)).toEqual(expect.arrayContaining(['pitch', 'chip', 'flop', 'spinner', 'punch']));
    expect(availableTypes(20, 'sand', false, p)).toContain('splash');
    expect(availableTypes(6, 'green', true, p)[0]).toBe('putt');
  });

  it('is deterministic', () => {
    const a = land({ shape: 0.4, spin: 0.6 }), b = land({ shape: 0.4, spin: 0.6 });
    expect(a.end).toEqual(b.end);
    expect(a.events).toEqual(b.events);
  });

  it('replays a round from its stroke log', () => {
    const c = COURSES[2], play = () => new Round(c, planet(c.planet), [wren, GOLFERS[2]]);
    const a = play();
    for (let i = 0; i < 5; i++) a.play(base({ aim: i * 0.02 - 0.04, club: '5I' }));
    const b = play();
    for (const s of JSON.parse(JSON.stringify(a.log))) { expect(b.turn).toBe(s.player); b.play(s.input); }
    expect(b.players.map((p) => [p.pos, p.strokes])).toEqual(a.players.map((p) => [p.pos, p.strokes]));
  });
});

/** Looks one shot ahead over a small grid of aims and powers. Good enough to prove a hole can be played. */
function bot(round: Round): ShotInput {
  const { field, player: p, planet: pl } = round;
  const dist = round.distance(), near = round.nearGreen();
  const aim = Math.atan2(field.pin.x - p.pos.x, -(field.pin.z - p.pos.z));
  const pick = caddie(dist, p.lie, near, pl);
  const left = (x: number, z: number) => {
    // Distance still to play along the hole, so the bot follows doglegs.
    let bi = 0, bd = 1e9;
    field.nodes.forEach((n, i) => { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; bi = i; } });
    let s = bd;
    for (let i = bi; i + 1 < field.nodes.length; i++) s += Math.hypot(field.nodes[i + 1].x - field.nodes[i].x, field.nodes[i + 1].z - field.nodes[i].z);
    const direct = Math.hypot(field.pin.x - x, field.pin.z - z);
    return direct < pl.driverCarry * 0.95 ? direct : Math.max(direct, s);
  };
  let best = base({ ...pick, aim }), score = 1e9;
  const putt = pick.type === 'putt';
  const aims = putt ? 17 : 9, spread = putt ? 0.16 : 0.5;
  const clubs = putt || pick.type !== 'full' ? [pick.club] : [pick.club, '5I', '8I', 'SW'] as const;
  // Besides the pin, aim down the hole: at the centreline a drive ahead, so doglegs and island chains are played as designed.
  const aimsAt = [aim];
  if (!putt && dist > pl.driverCarry * 0.6) {
    let bi = 0, bd = 1e9;
    field.nodes.forEach((n, i) => { const d = Math.hypot(n.x - p.pos.x, n.z - p.pos.z); if (d < bd) { bd = d; bi = i; } });
    for (const frac of [0.55, 0.8]) {
      let run = 0, j = bi;
      while (j + 1 < field.nodes.length && run < pl.driverCarry * frac) { run += Math.hypot(field.nodes[j + 1].x - field.nodes[j].x, field.nodes[j + 1].z - field.nodes[j].z); j++; }
      const n = field.nodes[j], a2 = Math.atan2(n.x - p.pos.x, -(n.z - p.pos.z));
      if (Math.abs(a2 - aim) > spread * 0.6) aimsAt.push(a2);
    }
  }
  for (const centre of aimsAt) for (const club of clubs) for (let a = 0; a < aims; a++) for (const power of putt ? [0.5, 0.6, 0.7, 0.8, 0.9, 1] : [0.45, 0.6, 0.75, 0.88, 1]) {
    const i = base({ club, type: pick.type, aim: centre + ((a / (aims - 1)) * 2 - 1) * (centre === aim ? spread : spread * 0.5), power, puttRange: puttRangeFor(dist), clock: 1 });
    const r = simulate(field, p.pos, buildLaunch(i, p.golfer, pl, p.lie), { ...FULL_SIM, clock: 1, dt: 1 / 120 });
    const surf = field.surface(r.end.x, r.end.z);
    const v = r.outcome === 'holed' ? -1 : (r.outcome === 'rest' ? 0 : 150) + left(r.end.x, r.end.z) + (surf === 'wild' ? 25 : surf === 'sand' ? 15 : surf === 'rough' ? 6 : 0);
    if (v < score) { score = v; best = i; }
  }
  return best;
}

describe('courses', () => {
  for (const c of COURSES) {
    it(`${c.name} can be played to a fair score`, () => {
      const round = new Round(c, planet(c.planet), [wren]);
      for (let h = 0; h < c.holes.length; h++) {
        const f = round.field, hole = round.def;
        expect(f.surface(0, 0), hole.name).toBe('tee');
        expect(f.surface(f.pin.x, f.pin.z), hole.name).toBe('green');
        f.setStrokes(hole.par + STROKE_LIMIT);
        expect(f.surface(f.pin.x, f.pin.z), `${hole.name} cup stays dry`).toBe('green');
        f.setStrokes(0);
        const slope = f.normal(f.pin.x, f.pin.z, { x: 0, y: 0, z: 0 }).y;
        expect(slope, `${hole.name} pin slope`).toBeGreaterThan(0.996);
        const trace: string[] = [];
        while (!round.holeDone) {
          const i = bot(round), from = round.distance();
          const o = round.play(i);
          trace.push(`${from.toFixed(0)}m ${i.club}/${i.type}@${i.power}>${o.result.outcome} ${o.result.duration.toFixed(1)}s ${round.player.lie}`);
        }
        console.log(`${c.name} / ${hole.name} par ${hole.par}: ${round.player.card[h]}\n   ${trace.join('\n   ')}`);
        expect(round.player.card[h], trace.join(' | ')).toBeLessThanOrEqual(hole.par + 1);
        if (!round.roundDone) round.nextHole();
      }
    }, 120000);
  }
});

describe('house rules', () => {
  const near = () => {
    const c = COURSES.find((k) => k.id === 'lowtide')!, r = new Round(c, planet(c.planet), [wren]);
    const pin = r.field.pin;
    r.player.pos = { x: pin.x + 0.8, z: pin.z };
    r.player.lie = 'green';
    return r;
  };
  const away = base({ club: 'PT', type: 'putt', aim: Math.PI / 2, power: 0.01, puttRange: 1.5 });

  it('concedes a ball left inside three feet', () => {
    const r = near(), o = r.play(away);
    expect(o.gimme).toBe(true);
    expect(o.finished).toBe(true);
    expect(r.players[0].card[0]).toBe(2);
  });

  it('plays it out when gimmes are off', () => {
    const r = near();
    r.gimme = 0;
    expect(r.play(away).finished).toBe(false);
  });

  it('takes a stroke back with a mulligan', () => {
    const c = COURSES.find((k) => k.id === 'gallery')!, r = new Round(c, planet(c.planet), [wren]);
    r.play(base({ club: 'D', aim: 0.3 }));
    expect(r.player.strokes).toBe(1);
    r.undo();
    expect(r.player.strokes).toBe(0);
    expect(r.player.pos).toEqual({ x: 0, z: 0 });
    expect(r.player.lie).toBe('tee');
    expect(r.log.length).toBe(0);
    expect(r.canUndo).toBe(false);
  });

  it('takes several strokes back, one at a time, all the way to the tee', () => {
    const c = COURSES.find((k) => k.id === 'gallery')!, r = new Round(c, planet(c.planet), [wren]);
    const spots: { x: number; z: number }[] = [{ ...r.player.pos }];
    for (let i = 0; i < 3; i++) { r.play(base({ club: 'D', aim: 0.3 + i * 0.1 })); spots.push({ ...r.player.pos }); }
    expect(r.player.strokes).toBeGreaterThanOrEqual(3);
    for (let i = 2; i >= 0; i--) {
      expect(r.canUndo).toBe(true);
      r.undo();
      expect(r.player.pos).toEqual(spots[i]);
    }
    expect(r.canUndo).toBe(false);
    expect(r.player.strokes).toBe(0);
    expect(r.log.length).toBe(0);
    expect(r.player.lie).toBe('tee');
  });
});

/** While cores stand, aims at them across the bag, and otherwise sets up the next attempt. Once the shield is down, plays the ordinary bot. */
function bossBot(round: Round): ShotInput {
  const { field, player: p, planet: pl } = round;
  if (field.cupOpen) return bot(round);
  const cp = { x: 0, y: 0, z: 0 };
  const live = field.cores.map((_, i) => i).filter((i) => !field.broken[i]);
  const near = live.map((i) => { field.coreAt(i, 1, cp); return { i, x: cp.x, z: cp.z, d: Math.hypot(cp.x - p.pos.x, cp.z - p.pos.z) }; }).sort((a, b) => a.d - b.d);
  let best = bot(round), score = 1e9;
  const clubs = p.lie === 'green' ? (['PW', 'SW', 'LW'] as const) : (['D', '3W', '5H', '4I', '5I', '6I', '7I', '8I', '9I', 'PW', 'SW', 'LW'] as const);
  for (const t of near.slice(0, 2)) {
    const aim = Math.atan2(t.x - p.pos.x, -(t.z - p.pos.z));
    const kinds = [...clubs.map((club) => ({ club, type: 'full' as const })), ...(p.lie === 'tee' ? [] : (['PW', 'SW', 'LW'] as const).flatMap((club) => [{ club, type: 'pitch' as const }, { club, type: 'punch' as const }]))];
    for (const { club, type } of kinds) for (let a = 0; a < 7; a++) for (const power of [0.45, 0.55, 0.65, 0.75, 0.85, 1]) {
      if (club === 'D' && p.lie !== 'tee') continue;
      const i = base({ club, type, aim: aim + (a / 6 - 0.5) * 0.16, power, clock: 1 });
      const r = simulate(field, p.pos, buildLaunch(i, p.golfer, pl, p.lie), { ...FULL_SIM, clock: 1, dt: 1 / 120 });
      // Otherwise finish a mid-iron away from the nearest core still standing, on dry ground.
      const left = near.filter((n) => !r.cores.includes(n.i));
      const rest = left.length ? Math.min(...left.map((n) => Math.abs(Math.hypot(n.x - r.end.x, n.z - r.end.z) - pl.driverCarry * 0.4))) : 0;
      const surf = field.surface(r.end.x, r.end.z);
      const v = -1000 * r.cores.length + (r.outcome === 'rest' ? 0 : 400) + rest + (surf === 'wild' ? 25 : surf === 'sand' ? 15 : 0);
      if (v < score) { score = v; best = i; }
    }
  }
  return best;
}

describe('bosses', () => {
  for (const b of BOSSES) {
    it(`${b.name} can be beaten`, () => {
      const c = COURSES.find((k) => k.planet === b.planet)!;
      const round = new Round(c, planet(b.planet), [wren], [b.hole]);
      const f = round.field, hole = round.def;
      expect(f.cupOpen).toBe(false);
      expect(f.surface(0, 0)).toBe('tee');
      expect(f.surface(f.pin.x, f.pin.z)).toBe('green');
      f.setStrokes(hole.par + STROKE_LIMIT);
      expect(f.surface(f.pin.x, f.pin.z), 'cup stays dry').toBe('green');
      f.setStrokes(0);
      const trace: string[] = [];
      while (!round.holeDone) {
        const i = bossBot(round), from = round.distance();
        const o = round.play(i);
        trace.push(`${from.toFixed(0)}m ${i.club}/${i.type}@${i.power}>${o.result.outcome}${o.broke.length ? ` broke ${o.broke}` : ''} cores ${round.hp} ${round.player.lie}`);
      }
      console.log(`${b.name} par ${hole.par}: ${round.player.card[0]}\n   ${trace.join('\n   ')}`);
      expect(round.field.cupOpen, trace.join(' | ')).toBe(true);
      expect(round.player.card[0], trace.join(' | ')).toBeLessThanOrEqual(hole.par + 2);
    }, 240000);
  }

  it('seals the cup until every core is broken', () => {
    const b = BOSSES[1], c = COURSES.find((k) => k.planet === b.planet)!;
    const r = new Round(c, planet(b.planet), [wren], [b.hole]);
    const pin = r.field.pin;
    expect(r.field.cupOpen).toBe(false);
    expect(r.field.phase).toBe(0);
    r.hp.fill(0);
    r.field.setBroken(r.hp.map(() => true));
    expect(r.field.phase).toBe(3);
    expect(r.field.liquid).toBeLessThan(r.planet.liquidLevel + b.hole.tide! * 2);
    // A putt straight at the sealed cup is turned away by the shield.
    r.player.pos = { x: pin.x, z: pin.z + 30 };
    const sealed = r.play(base({ club: 'PT', type: 'putt', aim: 0, power: 1, puttRange: 40 }));
    expect(sealed.result.outcome).not.toBe('holed');
    r.undo();
    expect(r.field.phase).toBe(3);
  });
});
