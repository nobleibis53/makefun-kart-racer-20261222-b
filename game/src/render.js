// Everything drawn: the pre-rendered track blitted under a moving camera, karts with shadows
// and drift sparks, mystery boxes, tumbleweeds, the HUD, and the finish board.
import { PALETTE, LAPS, KART, ITEMS } from './config.js';
import { PHASE } from './world.js';
import { ROAD_HALF } from './track.js';

const VIEW = { w: 1280, h: 720 }; // canvas logical size; screenshots take exactly this
const ZOOM = 1.5;                 // camera scale: close enough to read the karts, wide enough to see the race
const TRACK_SCALE = 1;            // prerender at world scale, blit a window

export function createRenderer(canvas, world) {
  canvas.width = VIEW.w;
  canvas.height = VIEW.h;
  const g = canvas.getContext('2d');
  const trackBitmap = world.track.prerender(TRACK_SCALE);
  const minimap = buildMinimap(world.track);
  const ITEM_LABELS = {
    [ITEMS.CYCLONE]: 'Cyclone', [ITEMS.TAILWIND]: 'Tailwind',
    [ITEMS.DUSTSHIELD]: 'Dust Shield', [ITEMS.TUMBLEWEED]: 'Tumbleweed',
  };
  const itemName = (item) => ITEM_LABELS[item] ?? 'Twister';

  return { draw };

  function draw(hudExtra) {
    g.save();
    // Camera window centered on the player, clamped inside the world (zoom-aware).
    const half = { w: VIEW.w / (2 * ZOOM), h: VIEW.h / (2 * ZOOM) };
    const camX = Math.max(half.w, Math.min(world.track.worldWidth - half.w, world.camera.x));
    const camY = Math.max(half.h, Math.min(world.track.worldHeight - half.h, world.camera.y));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = PALETTE.sand;
    g.fillRect(0, 0, VIEW.w, VIEW.h);
    g.translate(VIEW.w / 2, VIEW.h / 2);
    g.scale(ZOOM, ZOOM);
    g.translate(-camX, -camY);

    g.drawImage(trackBitmap, 0, 0);

    drawBoostPads(world);
    drawBoxes(world);
    drawProjectiles(world);
    drawDevils(world);
    // Karts in reverse standings so leaders draw on top.
    for (const kart of [...world.karts].sort((a, b) => b.place - a.place)) drawKart(kart);
    g.restore();

    if (world.night) drawNight(camX, camY);
    drawHud();
    if (world.phase === PHASE.COUNTDOWN) drawCountdown();
    if (world.phase === PHASE.FINISHED) drawFinishBoard();
    if (hudExtra) hudExtra(g);
  }

  function drawBoostPads(world) {
    // Pads are painted into the bitmap; here we pulse them so they read as live.
    const pulse = 0.6 + 0.4 * Math.sin(world.elapsed * 8);
    g.globalAlpha = pulse * 0.5;
    g.fillStyle = '#ffe08a';
    for (const pad of world.track.pads) {
      const p = pad.shortcut ? world.track.shortcut[world.track.shortcut.length - 1] : world.track.center[pad.index % world.track.n];
      g.beginPath(); g.arc(p[0], p[1], 34, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }

  function drawBoxes(world) {
    for (const box of world.items.boxes) {
      if (box.taken > 0) continue;
      const spin = world.elapsed * 2 + box.spin * 6;
      g.save();
      g.translate(box.x, box.y);
      g.fillStyle = PALETTE.shadow;
      g.beginPath(); g.ellipse(3, 8, 16, 6, 0, 0, Math.PI * 2); g.fill();
      g.translate(0, Math.sin(spin) * 3 - 6);
      g.rotate(spin * 0.5);
      // A star-shaped mystery box, amber with a question mark.
      g.fillStyle = '#ffb340';
      g.strokeStyle = '#5a3c14'; g.lineWidth = 3;
      g.beginPath();
      for (let k = 0; k < 8; k++) {
        const r = k % 2 === 0 ? 20 : 13;
        const a = (k / 8) * Math.PI * 2;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath(); g.fill(); g.stroke();
      g.rotate(-spin * 0.5);
      g.fillStyle = '#5a3c14';
      g.font = 'bold 16px sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('?', 0, 1);
      g.restore();
    }
  }

  function drawProjectiles(world) {
    for (const p of world.items.projectiles) {
      g.save();
      g.translate(p.x, p.y);
      g.fillStyle = PALETTE.shadow;
      g.beginPath(); g.ellipse(0, 6, 14, 5, 0, 0, Math.PI * 2); g.fill();
      g.rotate(p.roll);
      // A tumbleweed: scrappy circle of twigs.
      g.strokeStyle = '#8a6b3a'; g.lineWidth = 2;
      for (let k = 0; k < 5; k++) {
        g.beginPath();
        g.ellipse(0, 0, 14 - k, 10 - k * 1.5, k * 0.7, 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
    }
  }

  function drawDevils(world) {
    // A dust devil: three swirling arcs of sand over a soft dust base, tall in spirit but
    // read flat here — it wanders, it leans on karts, it never stops spinning.
    for (const dv of world.devilPositions()) {
      g.save();
      g.translate(dv.x, dv.y);
      const wobble = Math.sin(world.elapsed * 6 + dv.spin) * 4;
      g.fillStyle = 'rgba(216, 178, 110, 0.30)';
      g.beginPath(); g.arc(0, 0, 52 + wobble, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(163, 130, 74, 0.75)';
      g.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        g.lineWidth = 5 - k;
        g.beginPath();
        g.arc(0, -k * 5, 34 - k * 9, world.elapsed * dv.spin + k * 1.4, world.elapsed * dv.spin + k * 1.4 + 4.2);
        g.stroke();
      }
      g.fillStyle = 'rgba(232, 201, 138, 0.55)';
      for (let k = 0; k < 6; k++) {
        const a = world.elapsed * dv.spin * 1.4 + k * 1.05;
        const r = 20 + ((k * 23 + Math.floor(world.elapsed * 30)) % 26);
        g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r * 0.8, 3.5, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
  }

  function drawKart(kart) {
    g.save();
    g.translate(kart.x, kart.y);
    // Drift dust and boost flames first, under the body.
    for (const d of kart.dust) {
      g.globalAlpha = Math.min(0.45, d.life);
      g.fillStyle = kart.boostSeconds > 0 ? '#ffcf6e' : PALETTE.sandLight;
      g.beginPath(); g.arc(d.x - kart.x, d.y - kart.y, Math.max(1, 3 + (0.5 - Math.min(d.life, 0.5)) * 12), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    if (kart.boostSeconds > 0) {
      g.save();
      g.rotate(kart.heading);
      g.fillStyle = '#ff8a3a';
      g.beginPath(); g.moveTo(-16, -6); g.lineTo(-30 - (Math.floor(kart.x) % 6), 0); g.lineTo(-16, 6); g.closePath(); g.fill();
      g.fillStyle = '#ffe08a';
      g.beginPath(); g.moveTo(-16, -3); g.lineTo(-24, 0); g.lineTo(-16, 3); g.closePath(); g.fill();
      g.restore();
    }
    // Shadow.
    g.fillStyle = PALETTE.shadow;
    g.save(); g.translate(4, 5); g.rotate(kart.heading);
    roundRect(-KART.length / 2, -KART.width / 2, KART.length, KART.width, 5); g.fill();
    g.restore();
    // Body.
    g.rotate(kart.heading + (kart.spinSeconds > 0 ? kart.spinAngle : 0));
    g.fillStyle = kart.color;
    g.strokeStyle = 'rgba(30,20,10,0.7)'; g.lineWidth = 2;
    roundRect(-KART.length / 2, -KART.width / 2, KART.length, KART.width, 5); g.fill(); g.stroke();
    // Wheels.
    g.fillStyle = '#241d15';
    g.fillRect(-KART.length / 2 + 1, -KART.width / 2 - 2, 7, 4);
    g.fillRect(-KART.length / 2 + 1, KART.width / 2 - 2, 7, 4);
    g.fillRect(KART.length / 2 - 9, -KART.width / 2 - 2, 7, 4);
    g.fillRect(KART.length / 2 - 9, KART.width / 2 - 2, 7, 4);
    // Rear wing and nose cone: a kart's silhouette, not just a box.
    g.fillStyle = 'rgba(25, 18, 12, 0.85)';
    g.fillRect(-KART.length / 2 - 3, -KART.width / 2 + 1, 4, KART.width - 2);
    g.beginPath();
    g.moveTo(KART.length / 2, -5); g.lineTo(KART.length / 2 + 7, 0); g.lineTo(KART.length / 2, 5);
    g.closePath(); g.fill();
    // A cyclone hit: a blue vortex wraps the kart while it spins.
    if (kart.spinSeconds > 0) {
      g.rotate(-kart.spinAngle);
      g.strokeStyle = 'rgba(140, 200, 255, 0.85)';
      g.lineWidth = 3;
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        g.arc(0, 0, 18 + k * 6, kart.spinAngle * 1.5 + k * 1.6, kart.spinAngle * 1.5 + k * 1.6 + 3.6);
        g.stroke();
      }
    }
    // Cockpit stripe and driver helmet.
    g.fillStyle = kart.accent;
    g.fillRect(-6, -3, 12, 6);
    g.beginPath(); g.arc(2, 0, 4.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2b2118';
    g.beginPath(); g.arc(3, 0, 2.6, 0, Math.PI * 2); g.fill();
    // Drift sparks: blue while charging, gold when banked — drawn bright at the rear wheels.
    if (kart.drifting && kart.driftCharge > 0.12) {
      const hot = kart.driftCharge >= KART.driftCharge;
      g.save();
      g.rotate(kart.heading);
      g.fillStyle = hot ? '#ffd24a' : '#6ec6ff';
      g.shadowColor = hot ? '#ffb340' : '#6ec6ff';
      g.shadowBlur = 14;
      for (let k = 0; k < 6; k++) {
        const sx = -KART.length / 2 - 4 - ((k * 37 + Math.floor(kart.driftCharge * 20)) % 9);
        const sy = (k % 2 === 0 ? -1 : 1) * (KART.width / 2 - 1) + ((k * 17) % 5) - 2;
        g.beginPath(); g.arc(sx, sy, 4.5, 0, Math.PI * 2); g.fill();
      }
      g.shadowBlur = 0;
      g.restore();
    }
    // Shield ring.
    if (kart.shielded) {
      g.strokeStyle = 'rgba(140, 200, 255, 0.8)'; g.lineWidth = 3;
      g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
    // Name tag above.
    g.save();
    g.translate(kart.x, kart.y - 24);
    g.font = 'bold 12px sans-serif';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(20,15,8,0.6)';
    g.fillText(kart.name, 1, 1);
    g.fillStyle = kart.isPlayer ? PALETTE.hudAccent : '#fdf6e3';
    g.fillText(kart.name, 0, 0);
    g.restore();
  }

  function roundRect(x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  /** Night mode: dusk over the whole frame, then a warm flood of light around the player. */
  function drawNight(camX, camY) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = 'rgba(10, 14, 38, 0.42)';
    g.fillRect(0, 0, VIEW.w, VIEW.h);
    const px = VIEW.w / 2 + (world.player.x - camX) * ZOOM;
    const py = VIEW.h / 2 + (world.player.y - camY) * ZOOM;
    const pool = g.createRadialGradient(px, py, 30, px, py, 360);
    pool.addColorStop(0, 'rgba(255, 196, 100, 0.42)');
    pool.addColorStop(0.5, 'rgba(255, 176, 80, 0.20)');
    pool.addColorStop(1, 'rgba(255, 176, 80, 0)');
    g.fillStyle = pool;
    g.fillRect(0, 0, VIEW.w, VIEW.h);
    // Every kart throws a soft headlight cone ahead; the night stage reads as headlights.
    for (const kart of world.karts) {
      if (kart === world.player) continue;
      const kx = VIEW.w / 2 + (kart.x - camX) * ZOOM;
      const ky = VIEW.h / 2 + (kart.y - camY) * ZOOM;
      const lx = kx + Math.cos(kart.heading) * 55, ly = ky + Math.sin(kart.heading) * 55;
      const cone = g.createRadialGradient(lx, ly, 4, lx, ly, 110);
      cone.addColorStop(0, 'rgba(255, 236, 170, 0.42)');
      cone.addColorStop(1, 'rgba(255, 236, 170, 0)');
      g.fillStyle = cone;
      g.beginPath();
      g.arc(lx, ly, 110, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255, 236, 170, 0.5)';
      g.beginPath(); g.arc(kx, ky, 14, 0, Math.PI * 2); g.fill();
    }
  }

  function drawHud() {
    const player = world.player;
    // Top-left: lap counter on a dark plate.
    plate(16, 14, 170, 64);
    g.fillStyle = PALETTE.hudText;
    g.font = 'bold 26px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 30, 26);
    g.font = 'bold 15px sans-serif';
    g.fillStyle = PALETTE.hudAccent;
    g.fillText(placeLabel(player.place), 30, 52);

    // Top-right: standings ladder.
    plate(VIEW.w - 218, 14, 202, 20 + world.karts.length * 20);
    g.font = 'bold 13px sans-serif'; g.textBaseline = 'top';
    world.standings().forEach((k, i) => {
      g.fillStyle = k.isPlayer ? PALETTE.hudAccent : PALETTE.hudText;
      g.fillText(`${i + 1}. ${k.name}${k.finished ? ' ✓' : ''}`, VIEW.w - 202, 24 + i * 20);
      g.fillStyle = k.color;
      g.fillRect(VIEW.w - 40, 26 + i * 20, 12, 12);
    });

    // Bottom-left: held item, then a speed bar beside it.
    plate(16, VIEW.h - 78, 96, 62);
    if (player.item) {
      drawItemGlyph(player.item, 64, VIEW.h - 47);
      g.fillStyle = PALETTE.hudText;
      g.font = 'bold 11px sans-serif'; g.textAlign = 'center';
      g.fillText(itemName(player.item), 64, VIEW.h - 30);
    } else {
      g.fillStyle = 'rgba(253,246,227,0.35)';
      g.font = 'bold 11px sans-serif'; g.textAlign = 'center';
      g.fillText('empty', 64, VIEW.h - 47);
    }
    plate(122, VIEW.h - 78, 132, 62);
    g.fillStyle = PALETTE.hudText;
    g.font = 'bold 10px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText('SPEED', 134, VIEW.h - 70);
    const spd = Math.min(1, player.speed / (KART.maxSpeed * KART.boostFactor));
    g.fillStyle = 'rgba(253,246,227,0.18)';
    roundRect(134, VIEW.h - 54, 108, 12, 6); g.fill();
    g.fillStyle = spd > 0.92 ? '#ff8a3a' : PALETTE.hudAccent;
    roundRect(134, VIEW.h - 54, Math.max(6, 108 * spd), 12, 6); g.fill();
    g.fillStyle = PALETTE.hudText;
    g.font = 'bold 13px sans-serif'; g.textAlign = 'left';
    g.fillText(`${Math.round(player.speed / 3.2)} km/h`, 134, VIEW.h - 36);

    // Bottom-center: controls hint on the first lap only.
    if (player.lap === 1 && world.phase === PHASE.RACING) {
      g.fillStyle = 'rgba(22,19,16,0.72)';
      const msg = '←→ steer · ↑ gas · SPACE drift (hold for turbo) · E use item';
      g.font = 'bold 13px sans-serif';
      const w = g.measureText(msg).width + 28;
      roundRect(VIEW.w / 2 - w / 2, VIEW.h - 40, w, 26, 13); g.fill();
      g.fillStyle = PALETTE.hudText;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(msg, VIEW.w / 2, VIEW.h - 27);
    }

    // Minimap, bottom-right.
    g.drawImage(minimap, VIEW.w - minimap.width - 16, VIEW.h - minimap.height - 16);
    for (const k of world.karts) {
      const mx = VIEW.w - minimap.width - 16 + (k.x / world.track.worldWidth) * minimap.width;
      const my = VIEW.h - minimap.height - 16 + (k.y / world.track.worldHeight) * minimap.height;
      g.fillStyle = k.isPlayer ? '#ffffff' : k.color;
      g.strokeStyle = '#1c1710'; g.lineWidth = 1;
      g.beginPath(); g.arc(mx, my, k.isPlayer ? 4.5 : 3.5, 0, Math.PI * 2); g.fill(); g.stroke();
    }

    // Hit flash.
    if (world.flash > 0) {
      g.fillStyle = `rgba(255, 90, 60, ${world.flash * 0.8})`;
      g.fillRect(0, 0, VIEW.w, VIEW.h);
    }
  }

  function plate(x, y, w, h) {
    g.fillStyle = 'rgba(22,19,16,0.72)';
    roundRect(x, y, w, h, 10); g.fill();
  }

  function drawItemGlyph(item, x, y) {
    g.save(); g.translate(x, y);
    if (item === ITEMS.CYCLONE) {
      g.strokeStyle = '#8fd4ff'; g.lineWidth = 3;
      g.beginPath(); g.arc(0, 0, 12, 0.4, Math.PI * 1.6); g.stroke();
      g.beginPath(); g.arc(0, 0, 6, Math.PI, Math.PI * 2.6); g.stroke();
    } else if (item === ITEMS.TAILWIND) {
      g.fillStyle = '#ffcf6e';
      g.beginPath(); g.moveTo(-10, 8); g.lineTo(10, 0); g.lineTo(-10, -8); g.closePath(); g.fill();
    } else if (item === ITEMS.DUSTSHIELD) {
      g.strokeStyle = '#9fd8ff'; g.lineWidth = 3;
      g.beginPath(); g.arc(0, 0, 11, 0, Math.PI * 2); g.stroke();
    } else {
      g.strokeStyle = '#c9a15e'; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, 10, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  }

  function drawCountdown() {
    const n = Math.ceil(world.countdown);
    const bx = VIEW.w / 2 - 330; // left of the grid, so it never covers the staged karts
    g.fillStyle = 'rgba(22,19,16,0.45)';
    g.fillRect(bx, 60, 180, 110);
    g.fillStyle = n === 1 ? '#7ee08a' : PALETTE.hudText;
    g.font = 'bold 84px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(n), bx + 90, 118);
  }

  function drawFinishBoard() {
    g.fillStyle = 'rgba(22,19,16,0.82)';
    g.fillRect(VIEW.w / 2 - 250, 40, 500, 320);
    g.fillStyle = PALETTE.hudAccent;
    g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    g.fillText('FINISH!', VIEW.w / 2, 56);
    const place = world.player.place;
    g.fillStyle = PALETTE.hudText;
    g.font = 'bold 20px sans-serif';
    g.fillText(placeLabel(place) + ' — Piston', VIEW.w / 2, 100);
    g.font = 'bold 15px sans-serif';
    world.standings().forEach((k, i) => {
      g.fillStyle = k.isPlayer ? PALETTE.hudAccent : PALETTE.hudText;
      g.fillText(`${i + 1}. ${k.name}`, VIEW.w / 2 - 90, 140 + i * 26);
      g.textAlign = 'left';
      g.fillStyle = 'rgba(253,246,227,0.7)';
      g.fillText(formatTime(k.finished ? k.finishTime : k.raceTime), VIEW.w / 2 + 10, 140 + i * 26);
      g.textAlign = 'center';
    });
    g.fillStyle = 'rgba(253,246,227,0.8)';
    g.font = 'bold 14px sans-serif';
    g.fillText('press R to race again', VIEW.w / 2, 336);
  }

  function placeLabel(p) {
    return p === 1 ? '1st place!' : `${p}${p === 2 ? 'nd' : p === 3 ? 'rd' : 'th'} place`;
  }
  function formatTime(t) {
    const m = Math.floor(t / 60), s = (t % 60).toFixed(1);
    return `${m}:${s.padStart(4, '0')}`;
  }
}

function buildMinimap(track) {
  const c = document.createElement('canvas');
  c.width = 190; c.height = Math.round(190 * track.worldHeight / track.worldWidth);
  const m = c.getContext('2d');
  m.fillStyle = 'rgba(22,19,16,0.72)';
  m.beginPath(); m.roundRect(0, 0, c.width, c.height, 10); m.fill();
  m.strokeStyle = PALETTE.road; m.lineWidth = 7; m.lineJoin = 'round';
  m.beginPath();
  track.center.forEach((p, i) => {
    const x = (p[0] / track.worldWidth) * c.width, y = (p[1] / track.worldHeight) * c.height;
    if (i === 0) m.moveTo(x, y); else m.lineTo(x, y);
  });
  m.closePath(); m.stroke();
  m.strokeStyle = PALETTE.hudText; m.lineWidth = 2.5;
  m.stroke();
  // Shortcut in its dirt colour.
  m.strokeStyle = '#c4a065'; m.lineWidth = 3;
  m.beginPath();
  track.shortcut.forEach((p, i) => {
    const x = (p[0] / track.worldWidth) * c.width, y = (p[1] / track.worldHeight) * c.height;
    if (i === 0) m.moveTo(x, y); else m.lineTo(x, y);
  });
  m.stroke();
  return c;
}
