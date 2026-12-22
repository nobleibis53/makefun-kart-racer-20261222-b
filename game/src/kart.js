// Kart physics: arcade steering with drift, surfaces, boosts, spinouts and kart-on-kart shoves.
import { KART, LAPS, STEP } from './config.js';

export class Kart {
  constructor(spec, slot, track) {
    this.name = spec.name;
    this.color = spec.color;
    this.accent = spec.accent;
    this.isPlayer = !!spec.isPlayer;
    this.skill = spec.skill;
    this.track = track;
    this.x = slot.x; this.y = slot.y;
    this.heading = slot.heading;
    this.vx = 0; this.vy = 0;
    this.speed = 0;
    this.steer = 0;            // -1..1, from input or AI
    this.throttle = 1;
    this.drifting = false;
    this.driftCharge = 0;
    this.driftDirection = 0;
    this.boostSeconds = 0;
    this.shielded = false;
    this.spinSeconds = 0;
    this.spinAngle = 0;
    this.item = null;
    this.pickupSeconds = 0;    // brief cooldown after taking a box
    this.place = 1;
    this.lap = 1;
    this.progress = 0;         // centerline index, last passed
    this.lapProgress = 0;      // 0..1 around the lap, for the standings
    this.finished = false;
    this.finishTime = 0;
    this.raceTime = 0;
    this.dust = [];            // particle positions, recycled
    this.hint = undefined;
  }

  surface() {
    return this.track.surfaceAt(this.x, this.y);
  }

  maxSpeedNow(surface) {
    let s = KART.maxSpeed * this.skill;
    if (surface === 'sand') s *= KART.offroadFactor;
    if (this.boostSeconds > 0) s *= KART.boostFactor;
    if (this.shielded) s *= 1.1;
    return s;
  }

  /** One fixed physics step. `controls` is { steer, throttle, drift }. */
  step(controls, raceStarted) {
    this.raceTime += STEP;
    if (this.spinSeconds > 0) {
      this.spinSeconds -= STEP;
      this.spinAngle += STEP * 10;
      this.speed *= 0.94;
      this.x += this.vx * STEP; this.y += this.vy * STEP;
      this.updateProgress();
      return;
    }
    if (!raceStarted) { this.throttle = 0; }

    const surface = this.surface();
    const target = this.maxSpeedNow(surface) * (this.finished ? 0.3 : 1) * controls.throttle;
    // Accelerate toward target; heavy braking only when clearly over it.
    if (this.speed < target) this.speed = Math.min(target, this.speed + KART.accel * STEP);
    else this.speed = Math.max(target, this.speed - KART.brake * STEP * 0.5);

    // Steering: full lock scales down a little at speed, and drifts pull harder into the corner.
    const steerScale = 1 - 0.25 * (this.speed / (KART.maxSpeed * KART.boostFactor * this.skill));
    const driftBonus = this.drifting ? 0.45 : 0;
    this.heading += controls.steer * KART.steerRate * (steerScale + driftBonus) * STEP * Math.sign(this.speed || 1);

    // Drift state machine: holding drift while steering starts a slide; release banks the charge.
    if (controls.drift && this.speed > KART.maxSpeed * 0.55) {
      if (!this.drifting && Math.abs(controls.steer) > 0.4) {
        this.drifting = true;
        this.driftDirection = Math.sign(controls.steer);
        this.driftCharge = 0;
      } else if (this.drifting) {
        this.driftCharge += STEP;
        this.heading += this.driftDirection * 0.5 * STEP; // the slide itself widens the arc
      }
    } else if (this.drifting) {
      this.drifting = false;
      if (this.driftCharge >= KART.driftCharge) this.boostSeconds = Math.max(this.boostSeconds, this.driftCharge >= KART.driftCharge * 2 ? 1.4 : 0.9);
      this.driftCharge = 0;
    }

    // Boost pads.
    for (const pad of this.track.pads) {
      const p = pad.shortcut ? this.track.shortcut[this.track.shortcut.length - 1] : this.track.center[pad.index % this.track.n];
      if ((this.x - p[0]) ** 2 + (this.y - p[1]) ** 2 < 30 * 30) {
        this.boostSeconds = Math.max(this.boostSeconds, BOOST_PAD_SECONDS);
      }
    }

    if (this.boostSeconds > 0) this.boostSeconds -= STEP;
    if (this.pickupSeconds > 0) this.pickupSeconds -= STEP;

    // Velocity: heading carries most of it; sand and drift let the tail wander.
    const grip = this.drifting ? KART.driftGrip : KART.gripDrag;
    const dirx = Math.cos(this.heading), diry = Math.sin(this.heading);
    const lateral = (this.vx * -diry + this.vy * dirx) * (surface === 'road' || surface === 'shortcut' ? 0.9 : 0.82);
    const along = this.speed;
    this.vx = dirx * along - diry * lateral * (1 - grip);
    this.vy = diry * along + dirx * lateral * (1 - grip);
    this.x += this.vx * STEP;
    this.y += this.vy * STEP;

    // Dust trail: more while drifting or boosting or off in the sand.
    const trail = this.drifting || this.boostSeconds > 0 || surface === 'sand';
    if (trail && this.dust.length < 40) this.dust.push({ x: this.x, y: this.y, life: 0.5 + (this.drifting ? 0.3 : 0) });
    for (const d of this.dust) d.life -= STEP;
    this.dust = this.dust.filter((d) => d.life > 0);

    this.updateProgress();
  }

  updateProgress() {
    const idx = this.track.nearestIndex(this.x, this.y, this.hint);
    this.hint = idx;
    // Lap logic: pass the mid gate, then cross the start gate, to count a lap.
    const prev = this.progress;
    const half = Math.floor(this.track.n / 2);
    if (prev < half && idx >= half && idx - prev < half) this.midPassed = true;
    if (prev > this.track.n * 0.75 && idx < this.track.n * 0.25 && this.midPassed) {
      this.lap += 1;
      this.midPassed = false;
      if (this.lap > LAPS) {
        this.finished = true;
        this.finishTime = this.raceTime;
      }
    }
    this.progress = idx;
    this.lapProgress = idx / this.track.n;
  }

  spinOut() {
    if (this.shielded) { this.shielded = false; return false; }
    if (this.spinSeconds <= 0) {
      this.spinSeconds = KART.spinSeconds;
      this.spinAngle = 0;
      return true;
    }
    return false;
  }

  takeBoost(seconds) { this.boostSeconds = Math.max(this.boostSeconds, seconds); }
}

const BOOST_PAD_SECONDS = 0.9;

/** Resolve kart-kart contact: push apart, heavier spin if one was boosted. */
export function resolveKartContacts(karts) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = 24;
      if (dist > minDist || dist === 0) continue;
      const nx = dx / dist, ny = dy / dist;
      const push = (minDist - dist) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const aFast = a.boostSeconds > 0, bFast = b.boostSeconds > 0;
      if (aFast && !bFast) b.spinOut();
      if (bFast && !aFast) a.spinOut();
    }
  }
}
