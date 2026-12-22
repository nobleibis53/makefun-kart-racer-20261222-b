// The five rivals: they follow the racing line with lookahead, drift the hairpins,
// grab boxes, and rubber-band just enough that races stay honest but close.
import { KART, STEP } from './config.js';

const LOOKAHEAD_BASE = 8;      // racing-line samples to aim at, grows with speed

/** Steering decision for one AI kart. Returns { steer, throttle, drift }. */
export function aiControls(kart, track, raceStarted) {
  if (kart.spinSeconds > 0) return { steer: 0, throttle: 0, drift: false };
  const line = track.racingLine;
  const speedFactor = kart.speed / (KART.maxSpeed * kart.skill);
  const ahead = Math.round(LOOKAHEAD_BASE + speedFactor * 10);
  const target = line[(kart.hint ?? 0) + ahead] ?? line[(kart.progress + ahead) % track.n];

  // Steer toward the target point.
  const dx = target[0] - kart.x, dy = target[1] - kart.y;
  const wanted = Math.atan2(dy, dx);
  let diff = wanted - kart.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.2));

  // Sharpen into hairpins, lift a touch if the turn is far too sharp to hold.
  const t1 = track.tangent[(kart.hint ?? 0) % track.n], t2 = track.tangent[((kart.hint ?? 0) + 8) % track.n];
  const turn = Math.abs(t1[0] * t2[1] - t1[1] * t2[0]);
  let throttle = 1;
  if (turn > 0.35) throttle = 0.8;

  const drift = Math.abs(steer) > 0.75 && kart.speed > KART.maxSpeed * 0.6;
  return { steer, throttle, drift };
}

/** Race-long AI behaviour beyond steering: box grabbing, item use, gentle rubber-banding. */
export function aiThink(kart, world) {
  // A light rubber-band: far behind the player and the engine breathes easier.
  const player = world.player;
  const gap = (player.lap - kart.lap) + (player.lapProgress - kart.lapProgress);
  if (gap > 0.25 && kart.boostSeconds <= 0 && kart.spinSeconds <= 0 && world.rng() < 0.005) kart.takeBoost(0.6);
  // Final-lap fury: everyone near the podium pushes once more, if they can find the legs.
  if (player.lap === 3 && kart.lap >= 2 && kart.boostSeconds <= 0 && world.rng() < 0.004) kart.takeBoost(0.5);
}
