// Keyboard and mouse input: arrows/WASD to drive, SPACE to drift, E to fire the held item, R to restart.
export function createInput() {
  const held = new Set();
  let useItemQueued = false;
  let restartQueued = false;

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'KeyE') useItemQueued = true;
    if (e.code === 'KeyR') restartQueued = true;
    held.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear()); // losing focus must not leave keys stuck down

  return {
    /** Read the current controls; consumes one-shot flags. */
    read() {
      const left = held.has('ArrowLeft') || held.has('KeyA');
      const right = held.has('ArrowRight') || held.has('KeyD');
      const useItem = useItemQueued;
      const restart = restartQueued;
      useItemQueued = false;
      restartQueued = false;
      return {
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        throttle: held.has('ArrowDown') || held.has('KeyS') ? 0.3 : 1,
        drift: held.has('Space') || held.has('ShiftLeft'),
        useItem,
        restart,
      };
    },
  };
}
