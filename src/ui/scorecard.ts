import { planet } from '../data/planets';
import type { BossDef, CourseDef, HoleDef, PropDef } from '../sim/types';
import { save } from '../store';

/**
 * A printed scorecard for the golfer screen: a hole-by-hole map drawn from the course data,
 * the usual rows of a card, and a look of its own for each course.
 */

type P = { x: number; z: number; w: number };
const f1 = (n: number) => +n.toFixed(1);

/** The centreline, sampled the same way the field builds it (Catmull-Rom through the authored points). */
function spine(h: HoleDef): P[] {
  const L = h.line, get = (i: number) => L[Math.max(0, Math.min(L.length - 1, i))], out: P[] = [];
  const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < L.length - 1; i++) {
    const a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2);
    for (let k = 0; k < 10; k++) {
      const t = k / 10;
      out.push({ x: cr(a[0], b[0], c[0], d[0], t), z: -cr(a[1], b[1], c[1], d[1], t), w: b[3] + (c[3] - b[3]) * t });
    }
  }
  const e = L[L.length - 1];
  out.push({ x: e[0], z: -e[1], w: e[3] });
  return out;
}

const length = (s: P[]) => s.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - s[i].x, p.z - s[i].z), 0);
export const holeLength = (h: HoleDef) => length(spine(h));

const ell = (x: number, z: number, rx: number, rz: number, rot: number | undefined, cls: string) =>
  `<ellipse class="${cls}" cx="${f1(x)}" cy="${f1(z)}" rx="${rx}" ry="${rz}"${rot ? ` transform="rotate(${rot} ${f1(x)} ${f1(z)})"` : ''}/>`;

function prop(p: PropDef, u: number): string {
  const [x, z] = [p.at[0], -p.at[1]], rot = p.rot ? ` transform="rotate(${p.rot} ${x} ${z})"` : '';
  switch (p.kind) {
    case 'frame': { const w = (p.size?.[0] ?? 60) / 2; return `<path class="pf" d="M${x - w} ${z}H${x + w}"${rot}/>`; }
    case 'house': return `<rect class="ph" x="${x - 4}" y="${z - 4}" width="8" height="8"${rot}/>`;
    case 'lamp': return `<circle class="pl" cx="${x}" cy="${z}" r="${f1(u * 0.9)}"/>`;
    case 'tripod': return `<path class="pt" d="M${x} ${f1(z - u * 1.6)}l${f1(u * 1.4)} ${f1(u * 2.6)}h${f1(-u * 2.8)}z"/>`;
    case 'monolith': { const w = (p.size?.[0] ?? 12) / 2; return `<rect class="pm" x="${x - w}" y="${f1(z - u * 0.6)}" width="${w * 2}" height="${f1(u * 1.2)}"${rot}/>`; }
    default: return '';
  }
}

/** One hole, tee at the bottom, as a yardage-book sketch. */
function holeMap(h: HoleDef, scale = 1): string {
  const s = spine(h), g = s[s.length - 1];
  // Frame the playing corridor and everything that touches it.
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  const grow = (x: number, z: number, r: number) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); };
  for (const p of s) grow(p.x, p.z, p.w);
  for (const b of h.sand ?? []) grow(b.at[0], -b.at[1], Math.max(b.rx, b.rz));
  for (const m of h.mirrors ?? []) grow(m.at[0], -m.at[1], Math.max(m.hw, m.hl));
  for (const w of h.wells ?? []) grow(w.at[0], -w.at[1], w.r * 3);
  for (const v of h.vents ?? []) grow(v.at[0], -v.at[1], v.r);
  for (const b of h.basins ?? []) grow(b.at[0], -b.at[1], Math.min(Math.max(b.rx, b.rz), 90));
  grow(g.x, g.z, Math.max(h.green.rx, h.green.rz) * 1.6);
  // Keep the sketch from getting too thin to read on long, straight holes.
  const span = z1 - z0, minW = span * 0.42;
  if (x1 - x0 < minW) { const c = (x0 + x1) / 2; x0 = c - minW / 2; x1 = c + minW / 2; }
  const pad = span * 0.05; x0 -= pad; x1 += pad; z0 -= pad; z1 += pad;
  const u = span / 100;

  // Fairway as a ribbon of varying width.
  const left: string[] = [], right: string[] = [];
  s.forEach((p, i) => {
    const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    left.push(`${f1(p.x + nx * p.w)} ${f1(p.z + nz * p.w)}`); right.unshift(`${f1(p.x - nx * p.w)} ${f1(p.z - nz * p.w)}`);
  });
  const fair = `<path class="f" d="M${left.join('L')}L${right.join('L')}Z"/><circle class="f" cx="0" cy="0" r="${s[0].w}"/>`;

  // Marks every 100 m back from the green, as a yardage book would.
  const total = length(s), ticks: string[] = [];
  let run = 0;
  for (let i = 1; i < s.length; i++) {
    const seg = Math.hypot(s[i].x - s[i - 1].x, s[i].z - s[i - 1].z);
    for (let m = Math.ceil((total - run - seg) / 100) * 100; m <= total - run && m > 0; m += 100) {
      if (m >= total - 30) continue;
      const t = (total - run - m) / seg, x = s[i - 1].x + (s[i].x - s[i - 1].x) * t, z = s[i - 1].z + (s[i].z - s[i - 1].z) * t;
      if (Number.isFinite(x)) ticks.push(`<circle class="k" cx="${f1(x)}" cy="${f1(z)}" r="${f1(u * 0.9)}"/>`);
    }
    run += seg;
  }

  const G = h.green, pin = { x: g.x + h.pin[0], z: g.z - h.pin[1] };
  const island = (h.basins ?? []).some((b) => {
    const r = ((b.rot ?? 0) * Math.PI) / 180, dx = g.x - b.at[0], dz = g.z + b.at[1];
    const u = (dx * Math.cos(r) + dz * Math.sin(r)) / b.rx, v = (-dx * Math.sin(r) + dz * Math.cos(r)) / b.rz;
    return u * u + v * v < 1;
  });
  const parts = [
    `<rect class="r" x="${f1(x0)}" y="${f1(z0)}" width="${f1(x1 - x0)}" height="${f1(z1 - z0)}"/>`,
    fair,
    // Liquid carves through the fairway, so it is drawn over it: channels split the ribbon and moats ring island greens.
    ...(h.basins ?? []).map((b) => ell(b.at[0], -b.at[1], b.rx, b.rz, b.rot, 'w')),
    // An island green keeps a collar of dry ground round the putting surface.
    ...(island ? [ell(g.x, g.z, f1(G.rx + 9 * scale), f1(G.rz + 9 * scale), G.rot, 'f')] : []),
    ...(h.mirrors ?? []).map((m) => `<rect class="m" x="${m.at[0] - m.hw}" y="${-m.at[1] - m.hl}" width="${m.hw * 2}" height="${m.hl * 2}"${m.rot ? ` transform="rotate(${m.rot} ${m.at[0]} ${-m.at[1]})"` : ''}/>`),
    ...(h.sand ?? []).map((b) => ell(b.at[0], -b.at[1], b.rx, b.rz, b.rot, 's')),
    ell(g.x, g.z, G.rx, G.rz, G.rot, 'g'),
    ...(G.lobes ?? []).map((L) => ell(g.x + L.at[0], g.z - L.at[1], L.rx, L.rz, L.rot, 'g')),
    ...ticks,
    ...(h.props ?? []).map((p) => prop(p, u)),
    ...(h.wells ?? []).map((w) => `<circle class="reach" cx="${w.at[0]}" cy="${-w.at[1]}" r="${w.reach}"/><circle class="${w.strength > 0 ? 'pull' : 'push'}" cx="${w.at[0]}" cy="${-w.at[1]}" r="${Math.max(w.r, u * 2.4)}"/>`),
    ...(h.crust ?? []).map((k) => ell(k.at[0], -k.at[1], k.rx, k.rz, k.rot, 'crust')),
    ...(h.caps ?? []).map((k) => `<circle class="vent" cx="${k.at[0]}" cy="${-k.at[1]}" r="${k.r}"/>`),
    ...(h.ribbons ?? []).map((k) => `<path class="flux" d="M${k.from[0]} ${-k.from[1]}L${k.to[0]} ${-k.to[1]}" stroke-width="${k.r}"/>`),
    ...(h.domes ?? []).map((k) => `<circle class="push" cx="${k.at[0]}" cy="${-k.at[1]}" r="${k.r}" fill-opacity=".25"/>`),
    ...(h.vents ?? []).map((v) => [1, 0.62, 0.28].map((k) => `<circle class="vent" cx="${v.at[0]}" cy="${-v.at[1]}" r="${f1(v.r * k)}"/>`).join('')),
    ...(h.boss ? [`<circle class="shield" cx="${f1(g.x)}" cy="${f1(g.z)}" r="${h.boss.shield}"/>`, ...h.boss.cores.map((c) => `<circle class="reach" cx="${c.at[0]}" cy="${-c.at[1]}" r="${c.orbit}"/><circle class="core" cx="${f1(c.at[0] + c.orbit)}" cy="${-c.at[1]}" r="${c.r}"/>`)] : []),
    `<rect class="t" x="${f1(-u * 1.8)}" y="${f1(-u * 1.1)}" width="${f1(u * 3.6)}" height="${f1(u * 2.2)}" rx="${f1(u * 0.4)}"/>`,
    `<path class="pin" d="M${f1(pin.x)} ${f1(pin.z)}v${f1(-u * 7)}"/><path class="flag" d="M${f1(pin.x)} ${f1(pin.z - u * 7)}l${f1(u * 4)} ${f1(u * 1.4)}l${f1(-u * 4)} ${f1(u * 1.4)}z"/>`,
  ];
  return `<svg viewBox="${f1(x0)} ${f1(z0)} ${f1(x1 - x0)} ${f1(z1 - z0)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${parts.join('')}</svg>`;
}

/** Each course's own row and header ornament. */
const FLAVOUR: Record<string, { kicker: string; row: [string, (h: HoleDef) => string]; crest: string; legend: [string, string][] }> = {
  gallery: {
    kicker: 'Admission card',
    row: ['Mirrors', (h) => String(h.mirrors?.length ?? 0)],
    crest: '<svg viewBox="0 0 40 40"><rect x="5" y="7" width="30" height="26" fill="none" stroke="currentColor" stroke-width="3"/><rect x="11" y="13" width="18" height="14" fill="none" stroke="currentColor" stroke-width="1"/></svg>',
    legend: [['m', 'Mirror floor'], ['w', 'Still glass'], ['pf', 'Frame']],
  },
  plumbline: {
    kicker: 'Survey sheet',
    row: ['Anomalies', (h) => (h.wells ?? []).map((w) => (w.strength > 0 ? '●' : '○')).join(' ') || '–'],
    crest: '<svg viewBox="0 0 40 40"><path d="M20 3v14" stroke="currentColor" stroke-width="1.5"/><path d="M20 17l7 9-7 11-7-11z" fill="currentColor"/></svg>',
    legend: [['pull', 'Pulls the ball'], ['push', 'Pushes it off'], ['w', 'Still glass']],
  },
  lowtide: {
    kicker: 'Tide table',
    row: ['Tide / stroke', (h) => (h.tide ? `+${Math.round(h.tide * 100)} cm` : '–')],
    crest: '<svg viewBox="0 0 40 40"><path d="M20 6v18" stroke="currentColor" stroke-width="2"/><circle cx="20" cy="8" r="4" fill="currentColor"/><path d="M4 30q4-4 8 0t8 0 8 0 8 0M4 36q4-4 8 0t8 0 8 0 8 0" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    legend: [['w', 'Black water'], ['ph', 'House'], ['pl', 'Streetlight']],
  },
  breathing: {
    kicker: 'Order of service',
    row: ['Vents', (h) => (h.vents?.length ? `${h.vents.length} · ${h.vents[0].period}s` : '–')],
    crest: '<svg viewBox="0 0 40 40"><path d="M2 10h36M2 16h36M2 22h36M2 28h36M2 34h36" stroke="currentColor" stroke-width=".8" opacity=".6"/><ellipse cx="14" cy="25" rx="4" ry="3" fill="currentColor"/><path d="M18 25V8" stroke="currentColor" stroke-width="1.5"/><ellipse cx="27" cy="19" rx="4" ry="3" fill="currentColor"/><path d="M31 19V4" stroke="currentColor" stroke-width="1.5"/></svg>',
    legend: [['vent', 'Breathing vent'], ['w', 'Black water'], ['s', 'Sand']],
  },
};

const windArrow = (h: HoleDef) =>
  `<span class="wind"><svg viewBox="-6 -6 12 12" aria-hidden="true"><path d="M0 4.5V-4M-2.6 -1.4L0 -4.4 2.6 -1.4" transform="rotate(${h.wind[1]})"/></svg>${h.wind[0]}</span>`;

/** Expansion courses share one card style per planet quirk. */
const QUIRK_FLAVOUR = (c: CourseDef) => {
  const q = (h: HoleDef) => (h.crust?.length ? `${h.crust.length} crust` : h.caps?.length ? `${h.caps.length} caps` : h.ribbons?.length ? `${h.ribbons.length} ribbons` : h.domes?.length ? `${h.domes.length} domes` : h.jet ? `${h.jet.speed} m/s @ ${h.jet.height} m` : '–');
  const k: Record<string, [string, string, [string, string][]]> = {
    hearth: ['Heat chart', 'Crust', [['crust', 'Brittle crust'], ['w', 'Magma'], ['s', 'Ash']]],
    orchard: ['Grafting log', 'Caps', [['vent', 'Bounce cap'], ['w', 'Nectar'], ['s', 'Pollen']]],
    tether: ['Berth manifest', 'Ribbons', [['flux', 'Flux ribbon'], ['w', 'Coolant'], ['s', 'Filings']]],
    lull: ['Vigil card', 'Domes', [['push', 'Slow dome'], ['w', 'Mist'], ['s', 'Chalk']]],
    aloft: ['Flight card', 'Jet', [['w', 'Cloud sea'], ['s', 'Drift']]],
  };
  const [kicker, label, legend] = k[c.planet] ?? ['Course card', 'Holes', [['s', 'Sand']]];
  return { kicker, row: [label, q] as [string, (h: HoleDef) => string], crest: '<svg viewBox="0 0 40 40"><path d="M20 4l14 16-14 16L6 20z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="20" cy="20" r="4" fill="currentColor"/></svg>', legend };
};
FLAVOUR.annex = { ...FLAVOUR.plumbline, kicker: 'Overflow register' };
FLAVOUR.floodgate = { ...FLAVOUR.breathing, kicker: 'Pump log' };

export function scorecard(c: CourseDef): string {
  const fl = FLAVOUR[c.id] ?? QUIRK_FLAVOUR(c), yd = save.settings.units === 'yd', k = yd ? 1.09361 : 1;
  const lens = c.holes.map(holeLength), sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  // Stroke index: the hole that asks most per shot is the hardest.
  const order = c.holes.map((h, i) => [lens[i] / h.par, i]).sort((a, b) => b[0] - a[0]).map(([, i]) => i);
  const best = save.best[c.id];
  const cols = (f: (h: HoleDef, i: number) => string, tot = '') => `${c.holes.map((h, i) => `<td>${f(h, i)}</td>`).join('')}<td class="tot">${tot}</td>`;
  const swatch = (cls: string) => `<svg viewBox="0 0 10 10" aria-hidden="true">${cls === 'pf' ? '<path class="pf" d="M1 5h8"/>' : cls === 'vent' ? '<circle class="vent" cx="5" cy="5" r="4"/><circle class="vent" cx="5" cy="5" r="1.8"/>' : cls === 'pl' ? '<circle class="pl" cx="5" cy="5" r="2.4"/>' : `<rect class="${cls}" x="1" y="1" width="8" height="8" rx="${cls === 'pull' || cls === 'push' ? 4 : 1}"/>`}</svg>`;

  return `<aside class="scorecard sc-planet-${c.planet} sc-${c.id}" aria-label="${c.name} scorecard">
    <header>
      <div><span class="kicker">${planet(c.planet).name} · ${fl.kicker}</span><h3>${c.name}</h3></div>
      <span class="crest" aria-hidden="true">${fl.crest}</span>
    </header>
    <div class="maps">${c.holes.map((h, i) => `<figure>
      <span class="no">${i + 1}</span>${holeMap(h, planet(c.planet).scale)}
      <figcaption><strong>${h.name}</strong><span>Par ${h.par} · ${Math.round(lens[i] * k)} ${yd ? 'yd' : 'm'}</span></figcaption>
    </figure>`).join('')}</div>
    <table class="sc-table">
      <thead><tr><th scope="col">Hole</th>${c.holes.map((_, i) => `<th scope="col">${i + 1}</th>`).join('')}<th scope="col">Tot</th></tr></thead>
      <tbody>
        <tr><th scope="row">${yd ? 'Yards' : 'Metres'}</th>${cols((_, i) => String(Math.round(lens[i] * k)), String(Math.round(sum(lens) * k)))}</tr>
        <tr class="par"><th scope="row">Par</th>${cols((h) => String(h.par), String(sum(c.holes.map((h) => h.par))))}</tr>
        <tr><th scope="row">Index</th>${cols((_, i) => String(order.indexOf(i) + 1))}</tr>
        <tr><th scope="row">Wind m/s</th>${cols(windArrow)}</tr>
        <tr><th scope="row">${fl.row[0]}</th>${cols(fl.row[1])}</tr>
        <tr class="host"><th scope="row">${c.host.name}</th>${cols((h) => String(h.rival), String(sum(c.holes.map((h) => h.rival))))}</tr>
        <tr class="blank"><th scope="row">Player</th>${cols(() => '')}</tr>
      </tbody>
    </table>
    <footer>
      <p class="legend">${fl.legend.map(([cls, l]) => `<span>${swatch(cls)}${l}</span>`).join('')}<span>${swatch('k')}Every 100 m to the green</span></p>
      <p><strong>Local rule.</strong> ${c.twistDetail}</p>
      <p class="sign"><span>${best ? `Best round ${best.score}${best.beat ? ', host beaten' : ''}` : 'Marker'}</span><span>Attested <em>${c.host.name}</em></span></p>
    </footer>
  </aside>`;
}

/** The boss's file on the golfer screen: one hole, its cores, and the rule that matters. */
export function bossCard(b: BossDef): string {
  const h = b.hole, yd = save.settings.units === 'yd', k = yd ? 1.09361 : 1, best = save.boss[b.planet];
  return `<aside class="scorecard sc-boss sc-${b.id}" aria-label="${b.name}">
    <header>
      <div><span class="kicker">${planet(b.planet).name} · Boss battle</span><h3>${b.name}</h3></div>
    </header>
    <div class="maps one"><figure>${holeMap(h)}
      <figcaption><strong>${b.title}</strong><span>Par ${h.par} · ${Math.round(holeLength(h) * k)} ${yd ? 'yd' : 'm'} · 3 ${b.core[1]}</span></figcaption>
    </figure></div>
    <footer>
      <p>${b.blurb}</p>
      <p><strong>Rule.</strong> The green is sealed until all three ${b.core[1]} break. A ball breaks a ${b.core[0]} outright. Hole out to win. At par + 5 the boss keeps the green.</p>
      <p class="sign"><span>${best?.score ? `Best ${best.score}` : 'Not yet beaten'}</span><span>Attested <em>${b.name}</em></span></p>
    </footer>
  </aside>`;
}
