import { bossFor, COURSES } from '../data/courses';
import { GOLFERS } from '../data/golfers';
import { PLANETS, planet } from '../data/planets';
import type { Round } from '../sim/round';
import { toPar } from '../sim/round';
import type { ShotTypeId } from '../sim/shots';
import { shotType } from '../sim/shots';
import { bossCard, scorecard } from './scorecard';
import type { CourseDef } from '../sim/types';
import { dist, persist, save, type Settings } from '../store';
import { touch } from '../device';
import { dailyChallenge, dateKey, formatScorecard, MARK_GLYPH, MARK_LABEL, msUntilNextDaily, scoreLine, streakFrom } from '../sim/daily';
import { canPlayCourse, grantFullPass, grantPlanet, ownsFullPass, ownsPlanet, PREVIEW_STORE, PRICES, revokeAll } from '../entitlements';
import { leaderboard } from '../net/leaderboard';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clockText = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`; };
const doneDays = () => Object.entries(save.daily).filter(([, r]) => r.status === 'done').map(([k]) => k);
const streakNow = () => streakFrom(doneDays(), dateKey());
const gravity = (g: number) => `${(g / 9.81).toFixed(2)} g`;

/** Shown on the title screen, so it is easy to tell which build is live. Keep in step with package.json. */
const VERSION = '0.4.0';
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const total = (a: number[]) => a.reduce((x, y) => x + y, 0);
const coursePar = (c: CourseDef) => total(c.holes.map((h) => h.par));
const hostScore = (c: CourseDef) => total(c.holes.map((h) => h.rival));

export interface HudState {
  hole: string; par: number; stroke: number; score: string; course: string;
  pin: string; rise: string; windSpeed: string; windAngle: number; gravity: string;
  lie: string; club: string; clubName: string; carry: string;
  types: ShotTypeId[]; type: ShotTypeId; spin: number; shape: number; plan: number | null; putting: boolean;
  note: string;
  /** Glimpses left, or null when the full preview makes them pointless. */
  glimpses: number | null; glimpseOn: boolean; mulligan: boolean;
}

export interface Actions {
  planet(id: string): void; golferView(id: string, x: number): void; home(): void;
  start(course: string, golfer: string, boss: boolean): void; faceBoss(): void;
  club(step: number): void; type(id: ShotTypeId): void; strike(spin: number, shape: number): void; address(): void; survey(): void; board(): void; glimpse(): void; mulligan(): void;
  resume(): void; quit(): void; next(): void; settings(): void; sound(): void;
  daily(): void; practice(): void; pause(): void; back(): void;
}

const SETTINGS: { key: keyof Settings; label: string; note: string; options?: [string, string][]; range?: [number, number, number] }[] = [
  { key: 'swing', label: 'Swing', note: 'Pull back and push through with the mouse, or hold to charge and time the strike.', options: [['mouse', 'Mouse swing'], ['timing', 'Hold and release']] },
  { key: 'shape', label: 'Shot shape', note: 'With execution, a poor strike adds curve and big shapes are harder to hit. Dial only bends exactly as set.', options: [['execution', 'Dial and execution'], ['dial', 'Dial only']] },
  { key: 'assist', label: 'Shot preview', note: 'Partial leaves out wind, vents, bounce and roll. Full shows the finished shot.', options: [['minimal', 'Minimal'], ['partial', 'Partial'], ['full', 'Full']] },
  { key: 'mulligans', label: 'Mulligans', note: 'Take a shot back as if it never happened.', options: [['off', 'Off'], ['hole', 'One per hole'], ['on', 'Unlimited']] },
  { key: 'gimmes', label: 'Gimmes', note: 'Balls left within 3 feet of the cup are holed for one more stroke.', options: [['true', 'On'], ['false', 'Off']] },
  { key: 'flight', label: 'Between shots', note: 'Auto jumps to your ball after each shot. Manual lets you fly the ship there with the keyboard.', options: [['auto', 'Auto'], ['manual', 'Manual flight']] },
  { key: 'transit', label: 'Between holes', note: 'Race the host to the next tee for a Glimpse, or go straight there.', options: [['race', 'Race'], ['skip', 'Skip']] },
  { key: 'quality', label: 'Graphics', note: 'Terrain detail changes on the next hole.', options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] },
  { key: 'units', label: 'Distance', note: '', options: [['m', 'Metres'], ['yd', 'Yards']] },
  { key: 'reduceFx', label: 'Visual distortion', note: 'Reduced removes screen warping and colour shifts.', options: [['false', 'On'], ['true', 'Reduced']] },
  { key: 'sensitivity', label: 'Mouse swing sensitivity', note: '', range: [0.5, 2, 0.05] },
  { key: 'music', label: 'Ambience volume', note: '', range: [0, 1, 0.05] },
  { key: 'sfx', label: 'Effects volume', note: '', range: [0, 1, 0.05] },
];

const CONTROLS: [string, [string, string][]][] = [
  ['Aim', [['Drag', 'Move the target: sideways to aim, up and down for distance. In survey, drag it anywhere'], ['← →', 'Turn your aim. Hold Shift for fine steps'], ['↑ ↓', 'Tilt the camera'], ['Wheel, Q E', 'Change club, or putt length'], ['Ctrl + wheel', 'Zoom. In survey, the wheel alone zooms'], ['Tab, 1–8', 'Change shot type'], ['W S', 'Topspin or backspin'], ['A D', 'Draw and hook, or fade and slice'], ['Z X', 'Target distance, within the club’s range. The meter marks the power it needs'], ['R', 'Centre the strike'], ['V', 'Survey the landing area, then the pin'], ['G', 'Glimpse: see where a perfect strike comes to rest. One per hole, more from signal and races'], ['M', 'Mulligan, if allowed in Settings'], ['Space', 'Address the ball']]],
  ['Mouse swing', [['Hold left button', 'Start the swing'], ['Pull down', 'Backswing. Further is more power'], ['Push up', 'Swing through the line, quick and straight'], ['Release early', 'Back off without hitting']]],
  ['Hold and release', [['Hold Space or left button', 'Charge power'], ['Release', 'Set power'], ['Press again', 'Strike as the ring meets the ball']]],
  ['Ship', [['W S', 'Thrust and brake'], ['A D', 'Turn'], ['Space, C', 'Climb and descend'], ['Shift', 'Boost'], ['E', 'Step out at your ball'], ['T', 'Go straight to your ball, or skip a race'], ['B', 'Board the ship while aiming'], ['Fly through motes', 'Six signal motes charge a Glimpse'], ['F, left button', 'Fire, in a race or at a boss. On a boss hole the gun cracks each core once per stroke']]],
  ['Any time', [['Hold F', 'Speed up the ball in flight'], ['Drag, wheel', 'Turn and zoom the camera while the ball flies'], ['Esc', 'Back, or pause']]],
];

const CONTROLS_TOUCH: [string, [string, string][]][] = [
  ['Aim', [['Drag', 'Sideways to aim, up and down to move the target closer or further'], ['− and +', 'Change club, or putt length'], ['Shot types', 'Tap one above the club'], ['Strike pad', 'Drag the dot for topspin, backspin, draw or fade. Double-tap to centre'], ['Survey', 'See the landing area, then the pin. Drag to place the target anywhere'], ['Glimpse', 'See where a perfect strike comes to rest. One per hole']]],
  ['Swing', [['Address ball', 'Step up and get set'], ['Touch and hold', 'Anywhere on the screen to start the swing'], ['Pull down', 'Backswing. Further is more power'], ['Push up', 'Swing through the line, quick and straight'], ['Back', 'Step away without hitting']]],
  ['Between shots', [['Automatic', 'Once the ball stops you jump straight to it'], ['Drag', 'Look around while the ball flies'], ['Pause', 'The button at the top right']]],
];

export class UI {
  private countdown = 0;
  private screen = '';
  private padDrag = false;
  private lineTimer = 0;
  private toastTimer = 0;
  private pick = { course: 'gallery', golfer: save.golfer, planet: 'vitrine', boss: false };

  constructor(private act: Actions) {
    $('#ui').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
      if (!b) return;
      this.act.sound();
      this.handle(b.dataset.do!, b.dataset.v ?? '');
      // Keep Space and Enter free for the game after using a HUD button.
      if (b.closest('#hud')) b.blur();
    });
    const pad = $('#pad');
    const set = (e: PointerEvent) => {
      const r = pad.getBoundingClientRect();
      let x = ((e.clientX - r.left) / r.width) * 2 - 1, y = ((e.clientY - r.top) / r.height) * 2 - 1;
      x /= 0.78; y /= 0.78;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      if (Math.abs(x) < 0.07) x = 0;
      if (Math.abs(y) < 0.07) y = 0;
      this.act.strike(y, x);
    };
    pad.addEventListener('pointerdown', (e) => { this.padDrag = true; pad.setPointerCapture(e.pointerId); set(e); });
    pad.addEventListener('pointermove', (e) => { if (this.padDrag) set(e); });
    pad.addEventListener('pointerup', () => { this.padDrag = false; });
    pad.addEventListener('dblclick', () => this.act.strike(0, 0));
    addEventListener('resize', () => { if (this.screen === 'golfer-screen') this.frameGolfer(); });
  }

  private handle(what: string, v: string) {
    switch (what) {
      case 'planets': this.planets(v || this.pick.planet); break;
      case 'title': this.title(); this.act.home(); break;
      case 'course': if (!canPlayCourse(v)) { this.offer(COURSES.find((c) => c.id === v)!.planet); break; } this.pick.course = v; this.pick.boss = false; this.closeModal(); this.golfers(); break;
      case 'daily': this.act.daily(); break;
      case 'daily-result': this.dailyComplete(dateKey(), false); break;
      case 'practice': this.act.practice(); break;
      case 'home': this.act.quit(); break;
      case 'pause': this.act.pause(); break;
      case 'back-off': this.act.back(); break;
      case 'account': this.account(); break;
      case 'offer': this.offer(v); break;
      case 'unlock': this.unlock(v); break;
      case 'revoke': revokeAll(); this.account(); this.refresh(); break;
      case 'copy-card': void this.copyCard(); break;
      case 'share-card': void this.shareCard(); break;
      case 'dc-tab': document.querySelectorAll<HTMLElement>('.dc [data-tab]').forEach((s) => { s.hidden = s.dataset.tab !== v; }); document.querySelectorAll<HTMLElement>('.dc .tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); break;
      case 'boss-pick': if (!ownsPlanet(v)) { this.offer(v); break; } this.pick.course = save.boss[v]?.via ?? COURSES.find((c) => c.planet === v)!.id; this.pick.boss = true; this.golfers(); break;
      case 'boss': this.act.faceBoss(); break;
      case 'golfer': this.pick.golfer = v; this.golfers(); break;
      case 'launch': save.golfer = this.pick.golfer; persist(); this.act.start(this.pick.course, this.pick.golfer, this.pick.boss); break;
      case 'settings': this.settings(); break;
      case 'controls': this.controls(); break;
      case 'close': this.closeModal(); break;
      case 'resume': this.act.resume(); break;
      case 'quit': this.act.quit(); break;
      case 'next': this.act.next(); break;
      case 'club': this.act.club(+v); break;
      case 'type': this.act.type(v as ShotTypeId); break;
      case 'address': this.act.address(); break;
      case 'survey': this.act.survey(); break;
      case 'board': this.act.board(); break;
      case 'glimpse': this.act.glimpse(); break;
      case 'mulligan': this.act.mulligan(); break;
      case 'set': {
        const [k, val] = v.split('=');
        (save.settings as unknown as Record<string, unknown>)[k] = val === 'true' ? true : val === 'false' ? false : val;
        persist(); this.act.settings(); this.settings();
        $(`[data-v="${v}"]`)?.focus();
        break;
      }
    }
  }

  private show(html: string, name: string) {
    const s = $('#screen');
    s.className = name;
    s.innerHTML = html;
    s.hidden = !html;
    this.screen = name;
    s.querySelector<HTMLElement>('.main')?.focus({ preventScroll: true });
    clearInterval(this.countdown);
    if (s.querySelector('[data-countdown]')) {
      const tick = () => s.querySelectorAll<HTMLElement>('[data-countdown]').forEach((e) => { e.textContent = clockText(msUntilNextDaily()); });
      tick();
      this.countdown = window.setInterval(tick, 1000);
    }
  }
  get open() { return this.screen !== ''; }
  get choosingPlanet() { return this.screen === 'planet-screen' ? this.pick.planet : null; }
  /** A planet clicked in the 3D view. */
  pickPlanet(id: string) { if (id !== this.pick.planet) { this.act.sound(); this.planets(id); } }
  clear() { this.show('', ''); }

  /** The landing screen: today's hole first, everything else second. */
  title() {
    const k = dateKey(), ch = dailyChallenge(k), rec = save.daily[k], streak = streakNow();
    const date = new Date(k + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    const done = rec?.status === 'done', playing = rec?.status === 'playing' && rec.log.length > 0;
    this.show(`
      <div class="daily-home">
        <div class="brand"><h1>FAR<br>GREEN</h1><p class="tag">One hole a day, on a planet that should be empty.</p></div>
        <section class="today" aria-label="Today's daily hole">
          <header><span class="kicker">Daily #${ch.dayNumber}</span><span class="date">${date}</span></header>
          <h2>${ch.planet.name}</h2>
          <div class="badges"><span>${gravity(ch.planet.gravity)}</span><span>${ch.planet.quirk}</span></div>
          <p class="hole"><strong>${ch.holeIndex + 1}. ${ch.hole.name}</strong><span>${ch.course.name} · Par ${ch.par}</span></p>
          <p class="twist">${ch.course.twist}</p>
          ${done ? `<p class="mine">Today: <strong>${scoreLine(rec.strokes!, rec.par!, rec.pickedUp)}</strong> <span class="bar">${rec.marks?.map((m) => MARK_GLYPH[m]).join('') ?? ''}</span></p>` : playing ? `<p class="mine">In progress: stroke ${rec.log.length + 1}. Your first attempt is the one that counts.</p>` : ''}
          <div class="meta"><span>Streak <b>${streak}</b></span><span>Next hole in <b data-countdown></b></span></div>
          <div class="ctas">
            <button class="main go play" data-do="${done ? 'daily-result' : 'daily'}">${done ? 'Today’s result' : playing ? 'Resume daily' : 'Play daily'}</button>
            ${done ? '<button data-do="practice">Practice</button>' : ''}
          </div>
        </section>
        <nav class="more">
          <button data-do="planets">Planets</button><button data-do="account">Account</button>
          <button data-do="controls">Controls</button><button data-do="settings">Settings</button>
        </nav>
      </div>
      <span class="version">Version ${VERSION}</span>`, 'title-screen daily-screen');
  }

  planets(id: string) {
    this.pick.planet = id;
    this.act.planet(id);
    const p = planet(id);
    const g = (p.gravity / 9.81).toFixed(2), other = PLANETS.find((q) => q.id !== id)!;
    this.show(`
      <div class="side">
        <button class="back" data-do="title">Back</button>
        <h2>${p.name}</h2>
        <p class="lead">${p.tagline}</p>
        <p>${p.blurb}</p>
        <dl class="facts">
          <div><dt>Gravity</dt><dd>${g} g</dd></div>
          <div><dt>Air density</dt><dd>${p.density}× Earth</dd></div>
          <div><dt>Driver carry</dt><dd>${dist(p.driverCarry)}</dd></div>
        </dl>
        <p class="own ${ownsPlanet(id) ? 'yes' : ''}">${ownsPlanet(id) ? `Unlocked${ownsFullPass() ? ' with the Full Game Pass' : ''}. Every course, any time.` : `Locked. Today’s daily hole is free; unlock ${p.name} to play all of its courses.`}</p>
        <ul class="courses">${COURSES.filter((c) => c.planet === id).map((c, i) => {
          const b = save.best[c.id], locked = !canPlayCourse(c.id);
          return `<li class="${locked ? 'locked' : ''}"><button class="${i ? '' : 'main'}" data-do="course" data-v="${c.id}">
            <strong>${c.name}</strong><span class="twist">${c.twist}</span>
            <span class="detail">${c.twistDetail}</span>
            <span class="meta">${locked ? `<b class="lock">Locked</b> · ` : ''}3 holes, par ${coursePar(c)}. ${c.host.name} holds ${hostScore(c)}.${b ? ` Your best is ${b.score}${b.beat ? ', host beaten' : ''}.` : ''}</span>
          </button></li>`;
        }).join('')}${save.boss[id]?.open ? (() => {
          const b = bossFor(id), s = save.boss[id];
          return `<li class="boss"><button data-do="boss-pick" data-v="${id}">
            <strong>${b.name}</strong><span class="twist">Boss battle</span>
            <span class="detail">${b.title}. Break three ${b.core[1]} to unseal the green.</span>
            <span class="meta">1 hole, par ${b.hole.par}.${s.score ? ` Your best is ${s.score}.` : ' Not yet beaten.'}</span>
          </button></li>`;
        })() : ''}</ul>
        ${ownsPlanet(id) ? '' : `<button class="go unlock" data-do="offer" data-v="${id}">Unlock ${p.name} · ${PRICES.planet}</button>`}
      </div>
      <button class="travel" data-do="planets" data-v="${other.id}">Set course for ${other.name}</button>`, 'planet-screen');
  }

  golfers() {
    const g = GOLFERS.find((q) => q.id === this.pick.golfer) ?? GOLFERS[0], c = COURSES.find((q) => q.id === this.pick.course)!;
    const bar = (n: string, v: number) => `<div class="stat"><dt>${n}</dt><dd aria-label="${v} of 10"><i style="width:${v * 10}%"></i></dd></div>`;
    this.show(`
      <div class="side">
        <button class="back" data-do="planets">Back</button>
        <div class="roster" role="group" aria-label="Golfer">${GOLFERS.map((q) => `<button data-do="golfer" data-v="${q.id}" aria-pressed="${q.id === g.id}">${q.name}</button>`).join('')}</div>
        <h2>${g.name}</h2>
        <p class="lead">${g.role}</p>
        <p>${g.bio}</p>
        <dl class="stats">${bar('Power', g.stats.power)}${bar('Control', g.stats.control)}${bar('Spin', g.stats.spin)}${bar('Touch', g.stats.touch)}</dl>
        <p class="trait"><strong>${g.trait}</strong> ${g.traitDetail}</p>
        <button class="main go" data-do="launch">${this.pick.boss ? `Face ${bossFor(c.planet).name}` : `Fly to ${c.name}`}</button>
        ${this.pick.boss ? bossCard(bossFor(c.planet)) : scorecard(c)}
      </div>`, 'golfer-screen');
    this.frameGolfer();
  }

  /** Stands the golfer in the space left between the panel and the scorecard. */
  private frameGolfer() {
    const side = $('.side')?.getBoundingClientRect(), card = $('.scorecard');
    if (!side) return;
    const right = card && getComputedStyle(card).position === 'fixed' ? card.getBoundingClientRect().left : innerWidth;
    const x = ((side.right + right) / 2 / innerWidth) * 2 - 1;
    this.act.golferView(this.pick.golfer, Math.max(-0.3, Math.min(0.6, x)));
  }

  // Modals sit above whatever is showing.
  private modal(html: string) { const m = $('#modal'); m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false; m.querySelector<HTMLElement>('.main')?.focus({ preventScroll: true }); }
  get modalOpen() { return !$('#modal').hidden; }
  closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }

  settings() {
    const s = save.settings as unknown as Record<string, unknown>;
    const scroll = $('.sheet')?.scrollTop ?? 0;
    this.modal(`<h2>Settings</h2>${SETTINGS.filter((o) => !(touch && (o.key === 'flight' || o.key === 'transit' || o.key === 'sensitivity'))).map((o) => `
      <div class="row"><div><strong>${o.label}</strong>${o.note ? `<p>${o.note}</p>` : ''}</div>
      ${o.options
        ? `<div class="seg" role="group" aria-label="${o.label}">${o.options.map(([v, l]) => `<button data-do="set" data-v="${o.key}=${v}" aria-pressed="${String(s[o.key]) === v}">${l}</button>`).join('')}</div>`
        : `<input type="range" aria-label="${o.label}" data-range="${o.key}" min="${o.range![0]}" max="${o.range![1]}" step="${o.range![2]}" value="${s[o.key]}">`}
      </div>`).join('')}<button class="main go" data-do="close">Done</button>`);
    $('.sheet').scrollTop = scroll;
    document.querySelectorAll<HTMLInputElement>('[data-range]').forEach((i) => i.addEventListener('input', () => { s[i.dataset.range!] = +i.value; persist(); this.act.settings(); }));
  }

  controls() {
    this.modal(`<h2>Controls${touch ? ' · touch' : ''}</h2><div class="keys">${(touch ? CONTROLS_TOUCH : CONTROLS).map(([h, rows]) => `<section><h3>${h}</h3><dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>`).join('')}</div><button class="main go" data-do="close">Done</button>`);
  }

  pause(mode = 'course') {
    const leave = mode === 'daily' ? 'Leave. Progress is saved' : mode === 'practice' ? 'End practice' : 'Abandon round';
    this.show(`<div class="center"><h2>Paused</h2><nav>
      <button class="main go" data-do="resume">Resume</button><button data-do="controls">Controls</button>
      <button data-do="settings">Settings</button><button data-do="quit">${leave}</button></nav></div>`, 'pause-screen');
  }

  /** The course's holes and their total, then the boss in a column of its own when it is part of the round. */
  private card(r: Round): string {
    const me = r.players[0], n = me.card.length;
    const idx = r.holes.map((h, i) => ({ h, i })), holes = idx.filter((x) => !x.h.boss), boss = idx.find((x) => x.h.boss);
    const cell = (v: number | undefined, par: number, cls = '') => v === undefined ? `<td class="none ${cls}">–</td>` : `<td class="${v < par ? 'under' : v > par ? 'over' : ''} ${cls}">${v}</td>`;
    const sum = (a: number[]) => holes.length ? `<td class="sum">${total(a)}</td>` : '';
    const bcol = (f: (x: { h: typeof r.holes[0]; i: number }) => string) => boss ? f(boss) : '';
    return `<table class="card"><thead><tr><th scope="col">Hole</th>${holes.map(({ i }) => `<th scope="col">${i + 1}</th>`).join('')}${holes.length ? '<th scope="col">Total</th>' : ''}${bcol(() => '<th scope="col" class="boss-col">Boss</th>')}</tr></thead><tbody>
      <tr><th scope="row">Par</th>${holes.map(({ h }) => `<td>${h.par}</td>`).join('')}${sum(holes.map(({ h }) => h.par))}${bcol(({ h }) => `<td class="boss-col">${h.par}</td>`)}</tr>
      <tr class="me"><th scope="row">${me.golfer.name}</th>${holes.map(({ h, i }) => cell(me.card[i], h.par)).join('')}${sum(holes.map(({ i }) => me.card[i] ?? 0))}${bcol(({ h, i }) => cell(me.card[i], h.par, 'boss-col'))}</tr>
      ${holes.length ? `<tr><th scope="row">${r.course.host.name}</th>${holes.map(({ h, i }) => cell(i < n ? h.rival : undefined, h.par)).join('')}${sum(holes.filter(({ i }) => i < n).map(({ h }) => h.rival))}${bcol(() => '<td class="none boss-col">–</td>')}</tr>` : ''}</tbody></table>`;
  }

  holeDone(r: Round, headline: string, line: string) {
    this.show(`<div class="lower"><h2>${headline}</h2><p class="quote">${line}</p>${this.card(r)}
      <button class="main go" data-do="next">${r.roundDone ? (r.def.boss ? 'Leave the field' : 'Finish round') : `Fly to hole ${r.hole + 2}`}</button></div>`, 'hole-screen');
  }

  /** End of the course's holes. The planet's boss is offered as an optional fourth. */
  summary(r: Round, verdict: string, line: string, record: boolean) {
    const me = total(r.players[0].card), b = bossFor(r.planet.id);
    this.show(`<div class="lower"><h2>${verdict}</h2><p class="lead">${me} strokes, ${toPar(me - coursePar(r.course))} to par${record ? '. New personal best' : ''}</p><p class="quote">${line}</p>${this.card(r)}
      <p class="boss-offer">Something is waiting over the last green. ${b.name}: one hole, par ${b.hole.par}, scored on its own.</p>
      <nav class="row-btns"><button class="main go" data-do="boss">Face ${b.name}</button><button data-do="quit">Return to orbit</button></nav></div>`, 'hole-screen');
  }

  /** End of a boss battle. */
  bossSummary(r: Round, verdict: string, line: string, record: boolean) {
    const b = r.def, me = r.players[0].card[r.hole];
    this.show(`<div class="lower"><h2>${verdict}</h2><p class="lead">${me} strokes on a par ${b.par}, ${toPar(me - b.par)}${record ? '. New best against it' : ''}</p><p class="quote">${line}</p>${this.card(r)}
      <button class="main go" data-do="quit">Return to orbit</button></div>`, 'hole-screen');
  }

  /** The boss's cores: gun hits left on each, as pips. null hides the bar. */
  bossBar(name: string | null, hp: number[] = [], max = 3, note = '') {
    const el = $('#bossbar');
    el.hidden = name === null;
    if (name === null) return;
    $('#b-name').textContent = name;
    const html = hp.map((h) => `<span class="${h <= 0 ? 'gone' : ''}">${Array.from({ length: max }, (_, k) => `<i class="${k < h ? '' : 'off'}"></i>`).join('')}</span>`).join('');
    const c = $('#b-cores');
    if (c.innerHTML !== html) c.innerHTML = html;
    $('#b-note').textContent = note;
  }

  transit(to: string, sub: string) { $('#transit').innerHTML = to ? `<strong>${to}</strong><span>${sub}</span>` : ''; $('#transit').classList.toggle('on', !!to); }

  say(who: string, text: string, ms = 5200) {
    const d = $('#line');
    d.innerHTML = `<strong>${who}</strong><p>${text}</p>`;
    d.classList.add('on');
    clearTimeout(this.lineTimer);
    if (ms) this.lineTimer = window.setTimeout(() => d.classList.remove('on'), ms);
  }
  hush() { clearTimeout(this.lineTimer); $('#line').classList.remove('on'); }

  toast(big: string, small = '', ms = 2600) {
    const t = $('#toast');
    t.innerHTML = `<strong>${big}</strong>${small ? `<span>${small}</span>` : ''}`;
    t.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('on'), ms);
  }

  prompt(html: string) { const p = $('#prompt'); if (p.innerHTML !== html) p.innerHTML = html; }

  /** Which parts of the HUD are showing. */
  mode(m: 'none' | 'aim' | 'swing' | 'watch' | 'fly' | 'race') { $('#hud').dataset.mode = m; }

  race(pos: string, gate: string, boost: number, note: string) {
    $('#r-pos').textContent = pos;
    $('#r-gate').textContent = gate;
    $('#r-boost').style.transform = `scaleX(${boost})`;
    $('#r-note').textContent = note;
  }

  hud(h: HudState) {
    $('#h-hole').textContent = h.hole;
    $('#h-info').textContent = `${h.course}. Par ${h.par}, stroke ${h.stroke}`;
    $('#h-score').textContent = h.score;
    $('#h-pin').textContent = h.pin;
    $('#h-rise').textContent = h.rise;
    $('#h-wind').textContent = h.windSpeed;
    $('#h-arrow').style.transform = `rotate(${h.windAngle}deg)`;
    $('#h-grav').textContent = h.gravity;
    $('#h-lie').textContent = h.lie;
    $('#h-club').textContent = h.clubName;
    $('#h-carry').textContent = h.carry;
    $('#h-note').textContent = h.note;
    const key = h.types.join() + h.type, t = $('#types');
    if (t.dataset.key !== key) {
      t.dataset.key = key;
      t.innerHTML = h.types.map((id) => `<button data-do="type" data-v="${id}" aria-pressed="${id === h.type}">${shotType(id).name}</button>`).join('');
    }
    $('#padwrap').classList.toggle('off', h.putting);
    $('#dot').style.transform = `translate(${h.shape * 39}px, ${h.spin * 39}px)`;
    const a = Math.abs(h.shape), side = h.shape < 0 ? ['Draw', 'Hook'] : ['Fade', 'Slice'];
    $('#s-shape').textContent = a < 0.05 ? 'Straight' : `${side[a > 0.55 ? 1 : 0]} ${Math.round(a * 100)}%`;
    const b = Math.abs(h.spin);
    $('#s-spin').textContent = b < 0.05 ? 'Stock spin' : `${h.spin < 0 ? 'Topspin' : 'Backspin'} ${Math.round(b * 100)}%`;
    this.plan(h.plan);
    const g = $('#b-glimpse');
    g.hidden = h.glimpses === null;
    g.toggleAttribute('disabled', !h.glimpseOn && !h.glimpses);
    g.setAttribute('aria-pressed', String(h.glimpseOn));
    $('#h-glimpse').textContent = h.glimpseOn ? 'on' : String(h.glimpses ?? 0);
    $('#b-mull').hidden = !h.mulligan;
  }
  plan(p: number | null) { const m = $('#plan'); m.hidden = p === null; if (p !== null) m.style.left = `${(p / 1.08) * 100}%`; }

  private lastDaily = '';
  private cardText = '';

  /** Redraws whatever screen is showing after something changed underneath it, such as an unlock. */
  private refresh() {
    if (this.screen.includes('daily-done')) this.dailyComplete(this.lastDaily, false);
    else if (this.screen === 'planet-screen') this.planets(this.pick.planet);
    else if (this.screen.includes('daily-screen')) this.title();
  }

  /** The end of the daily hole: the official score, the card for the group chat, the board and the planet offer. */
  dailyComplete(k: string, fresh: boolean) {
    const rec = save.daily[k];
    if (!rec || rec.status !== 'done') { this.title(); return; }
    this.lastDaily = k;
    const ch = dailyChallenge(k), strokes = rec.strokes!, par = rec.par!, marks = rec.marks ?? [], streak = streakFrom(doneDays(), k);
    this.cardText = formatScorecard({ dayNumber: ch.dayNumber, planet: ch.planet.name, hole: ch.hole.name, par, strokes, marks, streak, pickedUp: rec.pickedUp });
    const [name, diff] = scoreLine(strokes, par, rec.pickedUp).split(' (');
    const p = ch.planet, courses = COURSES.filter((c) => c.planet === p.id), holes = courses.reduce((a, c) => a + c.holes.length, 0), boss = bossFor(p.id);
    const owned = ownsPlanet(p.id);
    const offer = owned ? `
      <section class="offer owned"><span class="kicker">${p.name} unlocked</span><h3>Play the rest of ${p.name}</h3>
        <div class="course-btns">${courses.map((c) => `<button data-do="course" data-v="${c.id}"><strong>${c.name}</strong><span>${c.twist}</span></button>`).join('')}</div></section>` : `
      <section class="offer"><span class="kicker">Planet unlock</span>
        <h3>Unlock all of ${p.name}</h3>
        <p>Every course on ${p.name}. Play any time, on any device, with your scores and progress saved.</p>
        <ul><li>${courses.length} courses · ${holes} holes, plus the boss, ${boss.name}</li><li>Unlimited replays and practice</li><li>Progress and bests synced across devices</li></ul>
        <button class="go buy" data-do="offer" data-v="${p.id}">Unlock ${p.name} · ${PRICES.planet}</button>
        <p class="pass"><strong>Full Game Pass</strong> Every planet, now and later. ${PRICES.full}. <button class="link" data-do="offer" data-v="full">See the pass</button></p>
      </section>`;
    this.show(`<div class="dc"><div class="dc-panel">
      <header><span class="kicker">Daily #${ch.dayNumber} · ${fresh ? 'Complete' : 'Today’s result'}</span>
        <h2>${name}</h2><p class="lead">${rec.pickedUp ? 'Picked up' : `${strokes} ${strokes === 1 ? 'stroke' : 'strokes'}`} · ${diff.replace(')', '')} · par ${par}</p>
        <p class="where">${p.name} · ${ch.course.name} · ${ch.holeIndex + 1}. ${ch.hole.name}</p></header>
      <ol class="strokes">${marks.map((m) => `<li title="${MARK_LABEL[m]}"><i>${MARK_GLYPH[m]}</i><span>${MARK_LABEL[m]}</span></li>`).join('')}</ol>
      <dl class="dc-stats"><div><dt>Streak</dt><dd>${streak} ${streak === 1 ? 'day' : 'days'}</dd></div><div><dt>Next hole</dt><dd data-countdown></dd></div><div><dt>Days played</dt><dd>${doneDays().length}</dd></div></dl>
      <div class="tabs" role="group" aria-label="Result"><button data-do="dc-tab" data-v="card" aria-pressed="true">Scorecard</button><button data-do="dc-tab" data-v="board" aria-pressed="false">Leaderboard</button></div>
      <section data-tab="card" class="share">
        <pre aria-label="Scorecard text">${esc(this.cardText)}</pre>
        <div class="row-btns"><button class="main go" data-do="copy-card" id="copy-card">Copy scorecard</button>${typeof navigator.share === 'function' ? '<button data-do="share-card">Share</button>' : ''}</div>
        <p class="hint">Paste it in the group chat. Friends who play today land on the same hole.</p>
      </section>
      <section data-tab="board" class="board" hidden><ol id="dc-board"><li class="muted">Loading…</li></ol>
        <p class="hint"><strong>Friend leagues</strong> Start a league, drop its link in your group chat, and everyone who joins shows up here each day, ranked by strokes and verified by replaying every shot. Arrives with accounts.</p>
        <button disabled>Create a league · soon</button>
      </section>
      ${offer}
      <nav class="row-btns end"><button data-do="practice">Practice this hole</button><button data-do="home">Home</button></nav>
    </div></div>`, 'daily-done-screen');
    void leaderboard.board(k).then((b) => {
      const el = document.querySelector('#dc-board');
      if (!el) return;
      el.innerHTML = b.entries.length ? b.entries.map((e, i) => `<li class="${e.you ? 'you' : ''}"><b>${i + 1}</b><span>${esc(e.name)}${e.you ? ' · you' : ''}</span><span class="bar">${e.marks.map((m) => MARK_GLYPH[m]).join('')}</span><strong>${e.strokes}</strong></li>`).join('')
        + (leaderboard.online ? '' : '<li class="muted">Only your score so far. Global and friend boards go live with sync.</li>') : '<li class="muted">No scores yet</li>';
    });
  }

  private async copyCard() {
    const text = this.cardText, b = document.querySelector<HTMLButtonElement>('#copy-card');
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      // Older browsers and plain-http LAN testing have no async clipboard.
      const t = document.createElement('textarea');
      t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      t.remove();
    }
    if (b) { b.textContent = ok ? 'Copied!' : 'Select the text to copy'; setTimeout(() => { b.textContent = 'Copy scorecard'; }, 1800); }
  }

  private async shareCard() {
    try { await navigator.share({ text: this.cardText }); } catch { /* Dismissed. */ }
  }

  practiceDone(r: Round, name: string, k: string) {
    const rec = save.daily[k], me = r.players[0].strokes;
    this.show(`<div class="lower"><span class="kicker">Practice</span><h2>${name}</h2><p class="lead">${me} on a par ${r.def.par}, ${toPar(me - r.def.par)}.${rec?.status === 'done' ? ` Your official score stays ${scoreLine(rec.strokes!, rec.par!, rec.pickedUp)}.` : ''}</p>
      <nav class="row-btns"><button class="main go" data-do="practice">Again</button>${rec?.status === 'done' ? '<button data-do="daily-result">Today’s result</button>' : ''}<button data-do="home">Home</button></nav></div>`, 'hole-screen');
  }

  /** Guest profile now; the sign-in that syncs it arrives with the Worker. */
  account() {
    const days = doneDays().length, owned = ownsFullPass() ? 'Full Game Pass' : save.owned.planets.map((id) => planet(id).name).join(', ') || 'None yet';
    this.modal(`<h2>Account</h2>
      <p class="sub">Playing as a guest on this device. Your daily scores and streak are saved here.</p>
      <label class="field"><span>Display name</span><input id="acct-name" maxlength="24" value="${esc(save.profile.name)}" autocomplete="nickname"></label>
      <dl class="facts"><div><dt>Days played</dt><dd>${days}</dd></div><div><dt>Streak</dt><dd>${streakNow()}</dd></div><div><dt>Unlocked</dt><dd>${owned}</dd></div></dl>
      <section class="signin"><h3>Sign in to sync</h3>
        <ul class="perks"><li>Your streak, scores and unlocked planets on every device</li><li>Friend leagues for your group chats</li><li>Restore purchases anywhere</li></ul>
        <div class="row-btns"><button disabled>Continue with email</button><button disabled>Continue with Google</button><button disabled>Continue with Apple</button></div>
        <p class="sub">Coming soon. Guest progress carries over when you sign in.</p></section>
      ${PREVIEW_STORE ? `<section class="dev"><h3>Preview store <em>developer preview</em></h3><p class="sub">No payments yet. These simulate purchases on this device only.</p>
        <div class="row-btns">${PLANETS.map((q) => `<button data-do="unlock" data-v="${q.id}" ${ownsPlanet(q.id) ? 'disabled' : ''}>Unlock ${q.name}</button>`).join('')}<button data-do="unlock" data-v="full" ${ownsFullPass() ? 'disabled' : ''}>Full Game Pass</button><button data-do="revoke">Reset purchases</button></div></section>` : ''}
      <button class="main go" data-do="close">Done</button>`);
    const n = document.querySelector<HTMLInputElement>('#acct-name')!;
    n.addEventListener('change', () => { const v = n.value.trim().slice(0, 24); if (v) { save.profile.name = v; persist(); } });
  }

  /** The checkout step. Stripe Checkout opens here in Phase 2; the preview build unlocks locally instead. */
  offer(what: string) {
    const full = what === 'full', p = full ? null : planet(what);
    if (!full && !p) return;
    const title = full ? 'Full Game Pass' : `Unlock ${p!.name}`;
    const courses = full ? [] : COURSES.filter((c) => c.planet === p!.id);
    this.modal(`<span class="kicker">${full ? 'Every planet' : 'Planet unlock'}</span><h2>${title}</h2>
      <p class="sub">${full ? 'Every planet and course in Far Green, including every planet added later. One purchase, all devices.' : `All of ${p!.name}: ${courses.map((c) => c.name).join(' and ')}, and ${bossFor(p!.id).name}. Play any time, with progress saved across devices.`}</p>
      <p class="price">${full ? PRICES.full : PRICES.planet} <span>one time · preview price</span></p>
      <p class="sub">Secure checkout opens here once accounts and payments are live.${PREVIEW_STORE ? ' In this preview build you can unlock on this device to try the flow.' : ''}</p>
      <div class="row-btns">${PREVIEW_STORE ? `<button class="main go" data-do="unlock" data-v="${what}">Preview: unlock now</button>` : '<button class="main go" disabled>Checkout · soon</button>'}<button data-do="close">Not now</button></div>
      ${full ? '' : `<p class="sub pass">Or get the <button class="link" data-do="offer" data-v="full">Full Game Pass</button> for ${PRICES.full}.</p>`}`);
  }

  private unlock(what: string) {
    if (!PREVIEW_STORE) return;
    if (what === 'full') grantFullPass(); else grantPlanet(what);
    const wasAccount = !!document.querySelector('#acct-name');
    if (wasAccount) this.account(); else this.closeModal();
    this.toast(what === 'full' ? 'Full Game Pass unlocked' : `${planet(what).name} unlocked`, 'Preview purchase, saved on this device', 2400);
    this.refresh();
  }

  pin(text: string) { $('#h-pin').textContent = text; }

  meter(power: number, drift: number, ring: number | null, phase: string) {
    $('#fill').style.transform = `scaleX(${power / 1.08})`;
    $('#fill').classList.toggle('over', power > 1.001);
    $('#pct').textContent = phase === 'ready' ? '' : `${Math.round(power * 100)}%`;
    $('#drift').style.transform = `translateX(${drift * 60}px)`;
    const r = $('#ring');
    r.hidden = ring === null;
    if (ring !== null) { r.style.setProperty('--s', String(Math.max(0.35, 1 + ring * 3.4))); r.classList.toggle('near', Math.abs(ring) < 0.06); }
  }
}
