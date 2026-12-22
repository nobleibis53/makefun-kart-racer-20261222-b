// Tuning constants and the desert palette. Every number that shapes feel lives here.
export const STEP = 1 / 60;              // fixed physics step, seconds
export const LAPS = 3;
export const KART_COUNT = 6;

export const KART = {
  length: 26, width: 16,
  accel: 310, brake: 520,
  maxSpeed: 330,             // px/s on tarmac
  offroadFactor: 0.42,       // speed multiplier in the sand
  boostFactor: 1.55,
  steerRate: 3.5,            // rad/s at full lock
  gripDrag: 0.985,           // per-step velocity retention
  driftGrip: 0.965,          // looser while drifting, so the tail steps out
  driftCharge: 0.8,          // seconds of drift before a mini-turbo (was 0.85 — banks a touch easier)
  spinSeconds: 1.1,          // a cyclone hit spins you exactly once, for this long
  respawnSeconds: 1.6,
};

export const BOOST_PAD = { factor: 1.5, minSeconds: 0.9 };
export const ITEM_PICKUP_SECONDS = 0.45;

// The pickup twisters: what a mystery box may hand you.
export const ITEMS = {
  CYCLONE: 'cyclone',   // spins out the nearest kart ahead (or behind, if none ahead)
  TAILWIND: 'tailwind', // a straight-line boost for you
  DUSTSHIELD: 'dustshield', // blocks the next hit and speeds you a little
  TUMBLEWEED: 'tumbleweed', // a rolling hazard dropped behind you
};

export const PALETTE = {
  sand: '#d8b26e', sandDark: '#c39f58', sandLight: '#e8c98a',
  scrub: '#7a9a4e', scrubDark: '#5d7c3a',
  road: '#5a554e', roadEdge: '#46423c',
  curbRed: '#c2452e', curbWhite: '#efe6d6',
  rock: '#8a7258',
  startBanner: '#2b2b2b',
  hud: '#161310', hudText: '#fdf6e3', hudAccent: '#ffb340',
  shadow: 'rgba(40, 30, 15, 0.35)',
};

// The field, in grid order. Piston starts mid grid — a race worth watching, not a procession.
export const KART_ROSTER = [
  { name: 'Coyote',  color: '#e05a3a', accent: '#ffd9c9', skill: 0.92 },
  { name: 'Mirage',  color: '#3aa0e0', accent: '#cfe9ff', skill: 0.90 },
  { name: 'Piston',  color: '#f2c230', accent: '#fff3c9', skill: 1.00, isPlayer: true },
  { name: 'Sage',    color: '#67b357', accent: '#d9f2d0', skill: 0.88 },
  { name: 'Dune',    color: '#9a6ad1', accent: '#e9dbff', skill: 0.86 },
  { name: 'Haboo',   color: '#e07ab5', accent: '#ffe0f0', skill: 0.84 },
];
