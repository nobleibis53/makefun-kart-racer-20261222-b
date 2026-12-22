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
