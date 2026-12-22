// Entry point: boot the world, wire input, run the fixed-step loop, render every frame.
// With ?shot=<name>&seed=<n> the autopilot instead stages a deterministic screenshot scene.
import { World, PHASE } from './world.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 1) >>> 0;

if (params.get('shot')) {
  // Screenshot mode: stage the scene, draw one frame, hand control to the taker.
  const shot = stageShot(params.get('shot'), seed);
  const renderer = createRenderer(canvas, shot.world);
  renderer.draw(shot.overlay);
  window.__shotDone = true;
  window.__world = shot.world; // debug handle for the screenshot taker
} else {
  const world = new World(seed);
  const renderer = createRenderer(canvas, world);
  const input = createInput();
  const STEP_MS = 1000 / 60;
  let last = performance.now();
  let accumulator = 0;

  function frame(now) {
    accumulator += now - last;
    last = now;
    // Clamp the accumulator so a background tab never fast-forwards the race on return.
    if (accumulator > 250) accumulator = 250;
    while (accumulator >= STEP_MS) {
      const controls = input.read();
      if (controls.restart || (world.phase === PHASE.FINISHED && controls.throttle)) {
        // Rebuild the race in place, same seed, fresh legs.
        Object.assign(world, new World(seed));
        break;
      }
      world.step(controls);
      accumulator -= STEP_MS;
    }
    renderer.draw(null);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
