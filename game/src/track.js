// The track: a closed loop sampled from control points, plus one risky dirt shortcut chord.
// Also owns the pre-rendered track bitmap, the minimap, the start/finish gate and the boost pads.
import { PALETTE } from './config.js';

const ROAD_HALF = 78;          // half width of the tarmac
const SHOULDER = 10;           // red/white curb thickness
const SHORTCUT_HALF = 46;      // the dirt chord is narrower

// Control points of the lap (clockwise). The loop crosses itself only in spirit — the
// shortcut chord runs straight over the sand between the two marked points.
const CONTROL = [
  [400, 1800], [520, 1100], [820, 620], [1400, 520], [2100, 480],
  [2700, 640], [2900, 1050], [2780, 1500], [2300, 1720], [1750, 1780],
  [1300, 1850], [900, 2000], [520, 2100], [380, 1950],
];
// The shortcut: an index range it bypasses, and its two endpoints on the centerline.
const SHORTCUT = { from: 4, to: 9, half: SHORTCUT_HALF };

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function sampleLoop(points, samplesPerSegment) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
    for (let s = 0; s < samplesPerSegment; s++) out.push(catmull(p0, p1, p2, p3, s / samplesPerSegment));
  }
  return out;
}

function resample(points, spacing) {
  // Walk the loop at even arc length so progress maths and the racing line are honest.
  const out = [];
  let carry = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    let d = carry;
    while (d < len) { out.push([a[0] + (dx * d) / len, a[1] + (dy * d) / len]); d += spacing; }
    carry = d - len;
  }
  return out;
}

export class Track {
  constructor() {
    this.center = resample(sampleLoop(CONTROL, 24), 14);
    this.n = this.center.length;
    // Tangents and normals at every sample.
    this.tangent = [];
    this.normal = [];
    for (let i = 0; i < this.n; i++) {
      const a = this.center[(i - 2 + this.n) % this.n], b = this.center[(i + 2) % this.n];
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      this.tangent.push([dx / len, dy / len]);
      this.normal.push([-dy / len, dx / len]);
    }
    // The shortcut chord, sampled straight between its endpoints, widened a touch at the mouths.
    const A = this.center[SHORTCUT.from], B = this.center[SHORTCUT.to];
    this.shortcut = [];
    const steps = 40;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const bulge = Math.sin(t * Math.PI) * 120; // it bows off the straight line, over the dunes
      this.shortcut.push([
        A[0] + (B[0] - A[0]) * t + this.normal[SHORTCUT.from][0] * bulge,
        A[1] + (B[1] - A[1]) * t + this.normal[SHORTCUT.from][1] * bulge,
      ]);
    }
    // A coarser racing line (the AI's target path) runs a little inside the apexes.
    this.racingLine = this.buildRacingLine();
    // Start/finish gate at sample 0; the mid gate guards against cut laps.
    this.startIndex = 0;
    this.midIndex = Math.floor(this.n * 0.5);
    // Boost pads: a few fixed spots on the loop and one on the shortcut mouth.
    this.pads = [
      { index: Math.floor(this.n * 0.08) }, { index: Math.floor(this.n * 0.30) },
      { index: Math.floor(this.n * 0.44) }, { index: Math.floor(this.n * 0.62) },
      { index: Math.floor(this.n * 0.82) }, { index: Math.floor(this.n * 0.93) },
      { index: SHORTCUT.to + 2, shortcut: true },
    ];
    this.worldWidth = 3200;
    this.worldHeight = 2400;
  }

  buildRacingLine() {
    // Pull each centerline point toward the inside of its local turn.
    const line = [];
    for (let i = 0; i < this.n; i++) {
      const t1 = this.tangent[i], t2 = this.tangent[(i + 4) % this.n];
      const turn = t1[0] * t2[1] - t1[1] * t2[0];
      const pull = Math.sign(turn || 1) * Math.min(1, Math.abs(turn) * 9) * (ROAD_HALF * 0.55);
      const nrm = this.normal[i];
      line.push([this.center[i][0] - nrm[0] * pull, this.center[i][1] - nrm[1] * pull]);
    }
    return line;
  }

  /** Nearest centerline sample index to a point, searched around a hint for speed. */
  nearestIndex(x, y, hint) {
    if (hint === undefined) {
      let best = 0, bestD = Infinity;
      for (let i = 0; i < this.n; i += 3) {
        const d = (this.center[i][0] - x) ** 2 + (this.center[i][1] - y) ** 2;
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    }
    let best = hint, bestD = Infinity;
    for (let k = -14; k <= 14; k++) {
      const i = (hint + k + this.n) % this.n;
      const d = (this.center[i][0] - x) ** 2 + (this.center[i][1] - y) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  /** Is a point on tarmac, on the shortcut, or in the sand? */
  surfaceAt(x, y) {
    if (this.onPath(x, y, this.shortcut, SHORTCUT_HALF)) return 'shortcut';
    const i = this.nearestIndex(x, y);
    const c = this.center[i];
    const dx = x - c[0], dy = y - c[1];
    return dx * dx + dy * dy <= ROAD_HALF * ROAD_HALF ? 'road' : 'sand';
  }

  onPath(x, y, path, half) {
    const limit = (half + SHOULDER) ** 2;
    for (let s = 1; s < path.length; s++) {
      const a = path[s - 1], b = path[s];
      const abx = b[0] - a[0], aby = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * abx + (y - a[1]) * aby) / (abx * abx + aby * aby)));
      const px = a[0] + abx * t, py = a[1] + aby * t;
      const dx = x - px, dy = y - py;
      if (dx * dx + dy * dy <= limit) return true;
    }
    return false;
  }

  /** Build the whole track into an offscreen bitmap once; the render step only blits it. */
  prerender(scale) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(this.worldWidth * scale);
    canvas.height = Math.ceil(this.worldHeight * scale);
    const g = canvas.getContext('2d');
    g.scale(scale, scale);
    this.paintGround(g);
    this.paintShortcut(g);
    this.paintLoop(g);
    this.paintFurniture(g);
    return canvas;
  }

  paintGround(g) {
    g.fillStyle = PALETTE.sand;
    g.fillRect(0, 0, this.worldWidth, this.worldHeight);
    // Speckled dunes: deterministic, since nothing here draws before the seed feeds it.
    let s = 7;
    const rand = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    for (let i = 0; i < 1400; i++) {
      const x = rand() * this.worldWidth, y = rand() * this.worldHeight, r = 8 + rand() * 40;
      g.fillStyle = rand() < 0.5 ? PALETTE.sandLight : PALETTE.sandDark;
      g.globalAlpha = 0.25;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    // Scrub bushes for texture near the edges.
    for (let i = 0; i < 90; i++) {
      const x = rand() * this.worldWidth, y = rand() * this.worldHeight;
      g.fillStyle = rand() < 0.6 ? PALETTE.scrub : PALETTE.scrubDark;
      g.beginPath(); g.arc(x, y, 6 + rand() * 9, 0, Math.PI * 2); g.fill();
    }
    // Rock outcrops well off the road.
    for (let i = 0; i < 26; i++) {
      const x = rand() * this.worldWidth, y = rand() * this.worldHeight;
      g.fillStyle = PALETTE.rock;
      g.beginPath();
      g.ellipse(x, y, 14 + rand() * 26, 10 + rand() * 18, rand() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    // Saguaro cacti, the desert's signature: trunk plus two arms, kept clear of the tarmac.
    for (let i = 0; i < 46; i++) {
      const x = rand() * this.worldWidth, y = rand() * this.worldHeight, h = 26 + rand() * 30;
      if (this.onPath(x, y, this.center, ROAD_HALF + SHOULDER + 34) || this.onPath(x, y, this.shortcut, SHORTCUT_HALF + 30)) continue;
      const dark = rand() < 0.5;
      g.strokeStyle = dark ? '#3f632f' : '#4e7a3a';
      g.lineWidth = 9; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h); g.stroke();
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(x, y - h * 0.55); g.lineTo(x - 11, y - h * 0.55); g.lineTo(x - 11, y - h * 0.85); g.stroke();
      g.beginPath(); g.moveTo(x, y - h * 0.4); g.lineTo(x + 10, y - h * 0.4); g.lineTo(x + 10, y - h * 0.72); g.stroke();
    }
  }

  /** Braking lines into the corners: short dark skid arcs on the inside of the tarmac. */
  paintSkidMarks(g) {
    g.strokeStyle = 'rgba(25, 18, 12, 0.22)';
    g.lineCap = 'round';
    for (let i = 0; i < this.n; i += 2) {
      const t1 = this.tangent[i], t2 = this.tangent[(i + 4) % this.n];
      const turn = Math.abs(t1[0] * t2[1] - t1[1] * t2[0]);
      if (turn < 0.055) continue;
      const line = this.racingLine[i], next = this.racingLine[(i + 2) % this.n];
      g.lineWidth = 7;
      g.beginPath(); g.moveTo(line[0], line[1]); g.lineTo(next[0], next[1]); g.stroke();
    }
  }

  paintPath(g, path, half, fill, edge) {
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = edge; g.lineWidth = (half + SHOULDER) * 2;
    g.beginPath(); g.moveTo(path[0][0], path[0][1]);
    for (let s = 1; s < path.length; s++) g.lineTo(path[s][0], path[s][1]);
    g.stroke();
    g.strokeStyle = fill; g.lineWidth = half * 2;
    g.stroke();
  }

  paintShortcut(g) {
    // The dirt chord: warmer sand colour with a dashed centre line, plainly not tarmac.
    const path = this.shortcut;
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = '#a98a52'; g.lineWidth = (SHORTCUT_HALF + SHOULDER) * 2;
    g.beginPath(); g.moveTo(path[0][0], path[0][1]);
    for (let s = 1; s < path.length; s++) g.lineTo(path[s][0], path[s][1]);
    g.stroke();
    g.strokeStyle = '#c4a065'; g.lineWidth = SHORTCUT_HALF * 2;
    g.stroke();
    g.setLineDash([16, 22]);
    g.strokeStyle = '#8f7442'; g.lineWidth = 4;
    g.stroke();
    g.setLineDash([]);
  }

  paintLoop(g) {
    const path = this.center.concat([this.center[0]]);
    g.lineJoin = 'round'; g.lineCap = 'round';
    // Dark rim, then tarmac, then the dashed centre line.
    g.strokeStyle = PALETTE.roadEdge; g.lineWidth = (ROAD_HALF + SHOULDER) * 2;
    g.beginPath(); g.moveTo(path[0][0], path[0][1]);
    for (let s = 1; s < path.length; s++) g.lineTo(path[s][0], path[s][1]);
    g.stroke();
    g.strokeStyle = PALETTE.road; g.lineWidth = ROAD_HALF * 2;
    g.stroke();
    this.paintSkidMarks(g);
    g.setLineDash([14, 26]); g.strokeStyle = 'rgba(240,230,210,0.35)'; g.lineWidth = 4;
    g.stroke(); g.setLineDash([]);
    // Red/white curbs on the tight corners only: short alternating blocks on the outer edge.
    this.paintCurbs(g);
  }

  paintCurbs(g) {
    for (let i = 0; i < this.n; i += 1) {
      const t1 = this.tangent[i], t2 = this.tangent[(i + 4) % this.n];
      const turn = Math.abs(t1[0] * t2[1] - t1[1] * t2[0]);
      if (turn < 0.05) continue;
      if (i % 6 >= 3) continue; // alternating blocks
      const nrm = this.normal[i];
      const side = Math.sign((t1[0] * t2[1] - t1[1] * t2[0]) || 1);
      const cx = this.center[i][0] + nrm[0] * side * (ROAD_HALF + SHOULDER / 2);
      const cy = this.center[i][1] + nrm[1] * side * (ROAD_HALF + SHOULDER / 2);
      g.fillStyle = (i % 6 < 3 && Math.floor(i / 3) % 2 === 0) ? PALETTE.curbRed : PALETTE.curbWhite;
      g.save();
      g.translate(cx, cy);
      g.rotate(Math.atan2(this.tangent[i][1], this.tangent[i][0]));
      g.fillRect(-8, -SHOULDER / 2, 16, SHOULDER);
      g.restore();
    }
  }

  paintFurniture(g) {
    // Start/finish: a wide checker band across the road at sample 0, plus the start banner.
    const i0 = this.startIndex;
    const c = this.center[i0], t = this.tangent[i0];
    g.save();
    g.translate(c[0], c[1]);
    g.rotate(Math.atan2(t[1], t[0]));
    const w = ROAD_HALF * 2, cell = ROAD_HALF / 4;
    for (let row = -2; row < 2; row++) {
      for (let col = 0; col < 8; col++) {
        g.fillStyle = (row + col) % 2 === 0 ? '#f2ede2' : '#1d1d1d';
        g.fillRect(row * cell, -ROAD_HALF + col * cell, cell, cell);
      }
    }
    // Arch posts beside the road.
    g.fillStyle = PALETTE.startBanner;
    g.fillRect(-10, -ROAD_HALF - 26, 16, 20);
    g.fillRect(-10, ROAD_HALF + 6, 16, 20);
    g.fillStyle = PALETTE.hudAccent;
    g.fillRect(-6, -ROAD_HALF - 26, 8, ROAD_HALF * 2 + 32);
    g.restore();
    // Boost pads: bright chevrons on the tarmac.
    for (const pad of this.pads) {
      const pi = pad.index % this.n;
      const p = pad.shortcut ? this.shortcut[this.shortcut.length - 1] : this.center[pi];
      const pt = this.tangent[pi];
      g.save();
      g.translate(p[0], p[1]);
      g.rotate(Math.atan2(pt[1], pt[0]));
      g.fillStyle = '#ffb340';
      g.fillRect(-26, -22, 52, 44);
      g.fillStyle = '#2b2013';
      for (let k = -1; k <= 1; k++) {
        g.beginPath();
        g.moveTo(-14, k * 12 - 6); g.lineTo(2, k * 12); g.lineTo(-14, k * 12 + 6);
        g.lineTo(-8, k * 12); g.closePath();
        g.fill();
      }
      g.restore();
    }
  }

  /** Grid slots for the six karts: staggered rows behind the start line. */
  gridSlots() {
    const slots = [];
    const i0 = this.startIndex;
    for (let k = 0; k < 6; k++) {
      const back = 120 + Math.floor(k / 2) * 88;
      const idx = (i0 - Math.round(back / 14) + this.n) % this.n;
      const c = this.center[idx], nrm = this.normal[idx];
      const side = (k % 2 === 0 ? -1 : 1) * ROAD_HALF * 0.45;
      const t = this.tangent[idx];
      slots.push({ x: c[0] + nrm[0] * side, y: c[1] + nrm[1] * side, heading: Math.atan2(t[1], t[0]) });
    }
    return slots;
  }
}

export { ROAD_HALF, SHORTCUT };
