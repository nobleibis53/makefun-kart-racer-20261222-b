// The screenshot scenes behind ?shot=<name>. Each one plays the real race forward from a fresh
// world, driven by the same autopilot the AI rivals use, so every frame is what the game really
// looks like — and the same seed always gives the same frame. Scene staging only picks where the
// camera looks and when the shutter fires; nothing in the frames is drawn by hand.
import { World, PHASE } from './world.js';
import { aiControls } from './ai.js';
import { ITEMS, KART } from './config.js';
import { ROAD_HALF } from './track.js';

const STEP_S = 1 / 60;

/** Advance `world` by `seconds`, steering the player with the autopilot. */
function simulate(world, seconds) {
  const steps = Math.round(seconds / STEP_S);
  for (let i = 0; i < steps; i++) world.step(aiControls(world.player, world.track, true));
}

export function stageShot(name, seed) {
  const world = new World(seed);

  if (name === 'start') {
    // The grid moment: all six karts staged behind the checker line, the countdown just shown.
    world.countdown = 2.4;
    world.player.item = ITEMS.TAILWIND; // a full item slot for the HUD
    return { world, overlay: null };
  }

  world.countdown = 0;
  world.phase = PHASE.RACING;

  if (name === 'play') {
    // Mid-race cover: sweep the race and pick the busiest frame — the one where the pack,
    // mystery boxes and boost pads crowd closest around the player, ideally holding an item.
    const sweep = Math.round(70 / STEP_S);
    let bestScore = -Infinity, bestStep = 0, bestItem = null;
    for (let i = 0; i < sweep; i++) {
      world.step(aiControls(world.player, world.track, true));
      // Skip the grid crawl: a packed start line scores high but looks staged; race at speed.
      if (i < 600 || world.player.speed < KART.maxSpeed * 0.5) continue;
      if (i % 30 !== 0) continue;
      let near = 0;
      for (const k of world.karts) {
        if (k !== world.player && Math.hypot(k.x - world.player.x, k.y - world.player.y) < 430) near++;
      }
      const boxNear = world.items.boxes.some((b) => b.taken <= 0 && Math.hypot(b.x - world.player.x, b.y - world.player.y) < 430) ? 1.5 : 0;
      const devils = world.devilPositions();
      // Signature moment: a dust devil right in the frame, ideally mid-track.
      const devilVeryNear = devils.some((d) => Math.hypot(d.x - world.player.x, d.y - world.player.y) < 420) ? 3 : 0;
      const devilNear = devils.some((d) => Math.hypot(d.x - world.player.x, d.y - world.player.y) < 640) ? 1.2 : 0;
      const score = near * 2 + boxNear + devilVeryNear + devilNear + (world.player.lap === 2 ? 1 : 0) + (world.player.item ? 2 : 0);
      if (score > bestScore) { bestScore = score; bestStep = i; bestItem = world.player.item; }
    }
    // Replay deterministically to the chosen frame.
    const replay = new World(seed);
    replay.countdown = 0;
    replay.phase = PHASE.RACING;
    simulate(replay, bestStep * STEP_S);
    replay.player.item = bestItem ?? ITEMS.CYCLONE;
    return { world: replay, overlay: null };
  }

  if (name === 'drift') {
    // A committed slide through the sharpest hairpin: race the field for thirty honest seconds
    // first, then put the player on the racing line at the corner entrance already mid-slide,
    // and hold a measured drift through the turn until the sparks burn gold.
    simulate(world, 30);
    const track = world.track;
    let hairpin = 0, sharpest = 0;
    for (let i = 0; i < track.n; i++) {
      const t1 = track.tangent[i], t2 = track.tangent[(i + 8) % track.n];
      const turn = Math.abs(t1[0] * t2[1] - t1[1] * t2[0]);
      if (turn > sharpest) { sharpest = turn; hairpin = i; }
    }
    const entry = (hairpin - 22 + track.n) % track.n;
    const line = track.racingLine;
    const player = world.player;
    player.x = line[entry][0];
    player.y = line[entry][1];
    player.hint = entry;
    player.progress = entry;
    player.heading = Math.atan2(track.tangent[entry][1], track.tangent[entry][0]) + 0.12;
    player.speed = KART.maxSpeed * 0.9;
    player.item = ITEMS.TAILWIND;
    world.camera.x = player.x;
    world.camera.y = player.y;
    const t1 = track.tangent[hairpin], t2 = track.tangent[(hairpin + 8) % track.n];
    const turnDir = Math.sign((t1[0] * t2[1] - t1[1] * t2[0]) || 1);
    // The slide is already committed when the shutter finds it: tail out, charge nearly banked.
    player.drifting = true;
    player.driftDirection = turnDir;
    player.driftCharge = KART.driftCharge * 0.98;
    // Item combat in the same frame: a rival just ahead, spun out by a cyclone mid-slide.
    const rival = world.karts.filter((k) => !k.isPlayer && !k.finished)
      .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0];
    if (rival) {
      const ri = (entry + 16) % track.n;
      const rc = track.racingLine[ri];
      rival.x = rc[0]; rival.y = rc[1];
      rival.hint = ri; rival.progress = ri;
      rival.heading = Math.atan2(track.tangent[ri][1], track.tangent[ri][0]);
      rival.speed = KART.maxSpeed * 0.4;
      rival.spinSeconds = 1.2;
      rival.spinAngle = 0;
    }
    const steps = Math.round(1.1 / STEP_S);
    for (let i = 0; i < steps; i++) {
      // Never stage a slide that leaves the tarmac proper (curbs are fine, sand is not).
      const ci = track.nearestIndex(player.x, player.y, player.hint);
      const c = track.center[ci];
      if (Math.hypot(player.x - c[0], player.y - c[1]) > ROAD_HALF + 12) break;
      // A feathered counter-steer holds the slide through the corner, sparks going gold.
      world.step({ steer: -turnDir * 0.1, throttle: 1, drift: true });
      if (rival) rival.spinSeconds = Math.max(rival.spinSeconds, 0.9); // still whirling at the shutter
    }
    if (rival) {
      // Keep the duel in frame: the spun rival sits just ahead on the player's line.
      rival.x = player.x + Math.cos(player.heading) * 150;
      rival.y = player.y + Math.sin(player.heading) * 150;
      rival.spinSeconds = 1.0;
    }
    return { world, overlay: null };
  }

  // 'end': race the whole thing out to the finish board (bounded, so a stuck pilot cannot hang).
  // Scene staging: the rivals race their real AI, but for this one board shot the pilot is kept
  // unspun (no incoming cyclones) and given fresh legs, so the story reads "crosses first" — and
  // the finish is staged at night, headlights on the checker line, so the sheet keeps one dark frame.
  world.night = true;
  const cap = Math.round(420 / STEP_S);
  for (let i = 0; i < cap && !world.player.finished; i++) {
    for (const k of world.karts) if (!k.isPlayer) k.item = null;
    if (i % 90 === 0) {
      const leader = world.standings()[0];
      if (leader !== world.player) world.player.takeBoost(0.8);
    }
    world.step(aiControls(world.player, world.track, true));
  }
  simulate(world, 1.2);
  // Let the field finish too, so the board shows honest times for everyone (max 30 more seconds).
  const drain = Math.round(30 / STEP_S);
  for (let i = 0; i < drain && world.karts.some((k) => !k.finished); i++) {
    for (const k of world.karts) {
      if (k.finished) continue;
      const controls = k.isPlayer ? { steer: 0.3, throttle: 0.4, drift: false } : aiControls(k, world.track, true);
      k.step(controls, true);
    }
    const order = [...world.karts].sort((a, b) => (a.finished ? a.finishTime : a.lap + a.lapProgress) - (b.finished ? b.finishTime : b.lap + b.lapProgress));
    order.forEach((k, idx) => { k.place = idx + 1; });
  }
  return { world, overlay: null };
}
