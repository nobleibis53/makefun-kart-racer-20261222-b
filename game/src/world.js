// The whole race state: the grid start, the countdown, every kart's step, standings, laps, finish.
import { KART, KART_COUNT, KART_ROSTER, LAPS, STEP } from './config.js';
import { Kart, resolveKartContacts } from './kart.js';
import { Track } from './track.js';
import { ItemSystem } from './items.js';
import { aiControls, aiThink } from './ai.js';
import { mulberry32 } from './random.js';

export const PHASE = { COUNTDOWN: 'countdown', RACING: 'racing', FINISHED: 'finished' };
const COUNTDOWN_SECONDS = 3;

export class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.track = new Track();
    this.items = new ItemSystem(this.track, this.rng);
    const slots = this.track.gridSlots();
    this.karts = KART_ROSTER.slice(0, KART_COUNT).map((spec, i) => new Kart(spec, slots[i], this.track));
    this.player = this.karts.find((k) => k.isPlayer) ?? this.karts[0];
    this.phase = PHASE.COUNTDOWN;
    this.countdown = COUNTDOWN_SECONDS;
    this.elapsed = 0;
    this.camera = { x: this.player.x, y: this.player.y };
    this.flash = 0;          // screen flash when the player is hit
    // Two dust devils wandering the infield, the derby's namesake: their positions are pure
    // functions of race time (deterministic), and they shove karts aside as they pass.
    this.devils = [
      { cx: 900, cy: 900, rx: 640, ry: 460, sx: 0.11, sy: 0.07, phase: this.rng() * Math.PI * 2, spin: 1.6 },
      { cx: 2300, cy: 1500, rx: 560, ry: 520, sx: 0.09, sy: 0.13, phase: this.rng() * Math.PI * 2, spin: -2.1 },
    ];
  }

  /** Where the dust devils are right now — a pure function of race time, so every replay agrees. */
  devilPositions() {
    const t = this.elapsed;
    return this.devils.map((d) => ({ x: d.cx + Math.cos(t * d.sx + d.phase) * d.rx, y: d.cy + Math.sin(t * d.sy + d.phase) * d.ry, spin: d.spin }));
  }

  /** One fixed step. `input` = { steer, throttle, drift, useItem } from the human, or autopilot. */
  step(input) {
    if (this.phase === PHASE.COUNTDOWN) {
      this.countdown -= STEP;
      if (this.countdown <= 0) this.phase = PHASE.RACING;
      return 0;
    }
    if (this.phase === PHASE.FINISHED) return 0;
    this.elapsed += STEP;

    for (const kart of this.karts) {
      if (kart.finished) { kart.step({ steer: 0.4, throttle: 0.5, drift: false }, true); continue; }
      if (kart.isPlayer) {
        kart.step(input, true);
        if (input.useItem) { this.items.useItem(kart, this.standings()); }
      } else {
        kart.step(aiControls(kart, this.track, true), true);
        aiThink(kart, this);
        if (kart.item && this.rng() < 0.012) this.items.useItem(kart, this.standings());
      }
      this.items.touchBox(kart, this.karts);
    }
    resolveKartContacts(this.karts);
    this.items.step(this.elapsed, this.karts);

    // Dust devil shoves: a passing devil leans on nearby karts (never spins them), so the
    // infield wanders read as live weather. Positions are pure functions of elapsed time.
    const devils = this.devilPositions();
    for (const kart of this.karts) {
      if (kart.finished || kart.spinSeconds > 0) continue;
      for (const dv of devils) {
        const dx = kart.x - dv.x, dy = kart.y - dv.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 26 && dist < 110) {
          const push = (110 - dist) / 110 * 0.55;
          kart.x += (dx / dist) * push;
          kart.y += (dy / dist) * push;
          if (kart.dust.length < 40 && this.rng() < 0.4) kart.dust.push({ x: kart.x, y: kart.y, life: 0.5 });
        }
      }
    }

    // Standings: laps first, then lap progress.
    const order = [...this.karts].sort((a, b) => (b.lap + b.lapProgress) - (a.lap + a.lapProgress) || a.raceTime - b.raceTime);
    order.forEach((k, i) => { k.place = i + 1; });

    // Camera follows the player smoothly (still deterministic: fixed step).
    this.camera.x += (this.player.x - this.camera.x) * 0.12;
    this.camera.y += (this.player.y - this.camera.y) * 0.12;
    if (this.player.spinSeconds > 0) this.flash = 0.3;
    if (this.flash > 0) this.flash -= STEP;

    if (this.player.finished) this.phase = PHASE.FINISHED;
    return 0;
  }

  standings() {
    return [...this.karts].sort((a, b) => a.place - b.place);
  }
}
