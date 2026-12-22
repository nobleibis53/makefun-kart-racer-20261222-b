// The twister economy: mystery boxes on the track, the items they deal, and what each does.
// Boxes respawn a few seconds after someone takes one, so the race never runs dry.
import { ITEMS, KART, STEP, ITEM_PICKUP_SECONDS } from './config.js';
import { Kart } from './kart.js';

const BOX_RESPAWN_SECONDS = 6;
const CYCLONE_RANGE = 520;

export class ItemSystem {
  constructor(track, rng) {
    this.track = track;
    this.rng = rng;
    // Mystery boxes in tidy rows of three at two spots per lap, plus one on the shortcut
    // (a shortcut that pays boost is a shortcut worth finding).
    this.boxes = [];
    const rows = [0.16, 0.38, 0.70];
    for (const at of rows) {
      const idx = Math.floor(this.track.n * at);
      const c = this.track.center[idx], nrm = this.track.normal[idx], t = this.track.tangent[idx];
      for (let k = -1; k <= 1; k++) {
        this.boxes.push({
          x: c[0] + nrm[0] * k * 42, y: c[1] + nrm[1] * k * 42,
          heading: Math.atan2(t[1], t[0]),
          taken: 0, spin: rng(),
        });
      }
    }
    const sc = this.track.shortcut[Math.floor(this.track.shortcut.length / 2)];
    this.boxes.push({ x: sc[0], y: sc[1], heading: 0, taken: 0, spin: rng() });
    this.projectiles = []; // tumbleweeds rolling free
  }

  pickItem(kart, field) {
    const place = kart.place;
    const front = field[0] && field[0].place <= 2;
    if (place <= 2) return front ? ITEMS.TUMBLEWEED : (this.rng() < 0.5 ? ITEMS.TAILWIND : ITEMS.DUSTSHIELD);
    if (place <= 4) return this.rng() < 0.45 ? ITEMS.CYCLONE : (this.rng() < 0.5 ? ITEMS.TAILWIND : ITEMS.DUSTSHIELD);
    return this.rng() < 0.55 ? ITEMS.CYCLONE : ITEMS.TAILWIND;
  }

  /** Called when a kart touches a box. */
  touchBox(kart, boxes) {
    for (const box of this.boxes) {
      if (box.taken > 0) continue;
      if ((kart.x - box.x) ** 2 + (kart.y - box.y) ** 2 < 30 * 30 && kart.pickupSeconds <= 0) {
        box.taken = BOX_RESPAWN_SECONDS;
        kart.pickupSeconds = ITEM_PICKUP_SECONDS;
        kart.item = this.pickItem(kart, boxes);
        return true;
      }
    }
    return false;
  }

  /** Use the kart's held item. `field` is the finishing-order array. */
  useItem(kart, field) {
    const what = kart.item;
    if (!what) return;
    kart.item = null;
    if (what === ITEMS.TAILWIND) kart.takeBoost(1.5);
    else if (what === ITEMS.DUSTSHIELD) kart.shielded = true;
    else if (what === ITEMS.CYCLONE) {
      // Spin the nearest kart ahead within range; fall back to the nearest behind.
      let victim = null, bestDist = Infinity;
      for (const other of field) {
        if (other === kart || other.finished) continue;
        const d = Math.hypot(other.x - kart.x, other.y - kart.y);
        const ahead = other.lapProgress > kart.lapProgress || other.lap > kart.lap;
        if (d < CYCLONE_RANGE && (ahead === (kart.place > 1) || d < bestDist) && d < bestDist && (ahead || kart.place === 1)) {
          if (ahead || (bestDist === Infinity && d < 200)) { victim = other; bestDist = d; }
        }
      }
      if (victim) victim.spinOut();
    } else if (what === ITEMS.TUMBLEWEED) {
      const back = 60;
      this.projectiles.push({
        x: kart.x - Math.cos(kart.heading) * back, y: kart.y - Math.sin(kart.heading) * back,
        vx: -Math.cos(kart.heading) * 120, vy: -Math.sin(kart.heading) * 120,
        roll: 0, life: 6, owner: kart,
      });
    }
  }

  step(seconds, karts) {
    for (const box of this.boxes) if (box.taken > 0) box.taken -= STEP;
    for (const p of this.projectiles) {
      p.x += p.vx * STEP; p.y += p.vy * STEP;
      p.roll += STEP * 6;
      p.life -= STEP;
      for (const kart of karts) {
        if (kart === p.owner || kart.finished) continue;
        if ((kart.x - p.x) ** 2 + (kart.y - p.y) ** 2 < 28 * 28) {
          if (kart.spinOut()) p.life = 0;
        }
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.life > 0);
  }
}
