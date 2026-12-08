// Tuning for Ember Cage — Floodlight Football: a 5-a-side cage football
// match on a walled pitch (no throw-ins, the boards keep the ball live).
// Home (Ember Town, amber) attacks right; away (Gullwick Rovers, blue)
// attacks left. One match lasts MATCH_SECONDS of play.
export const STEP = 1 / 60;
export const MATCH_SECONDS = 180;
export const FIELD = {
  width: 1000,
  height: 620,
  // Pitch drawn inside the 1280x720 canvas with this margin.
  marginX: 140,
  marginY: 64,
  goalWidth: 150,
  goalDepth: 26,
  centreRadius: 80,
  boxWidth: 130,
  boxHeight: 300,
};
export const BALL = {
  radius: 9,
  friction: 0.55, // per second, exponential damping
  maxSpeed: 900,
  dribbleGap: 16,
  passSpeed: 560,
  shootSpeed: 820,
  controlRadius: 24,
  stealRadius: 22,
};
export const PLAYER = {
  radius: 15,
  walkSpeed: 205,
  sprintSpeed: 295,
  dribbleSpeed: 185,
  sprintDrain: 34, // stamina per second while sprinting
  regen: 20, // stamina per second while not sprinting
  tackleCooldown: 0.45,
  tackleRange: 30,
  tackleSuccess: 0.62,
  stealCooldown: 0.6,
  stealChance: 0.35,
  aiSpeed: 0.92, // AI players run at this fraction of the human speeds
};
export const TEAMS = {
  home: { name: 'Ember Town', short: 'EMBER', colour: '#f08c00', dark: '#a35c00', trim: '#fff3d6' },
  away: { name: 'Gullwick Rovers', short: 'GULLWK', colour: '#1971c2', dark: '#0d4a85', trim: '#d6ecff' },
};
// Formation anchors, as fractions of the pitch (x across, y down), for the
// team attacking right. Away anchors are mirrored.
export const FORMATION = [
  { role: 'GK', x: 0.045, y: 0.5 },
  { role: 'DF', x: 0.24, y: 0.24 },
  { role: 'DF', x: 0.24, y: 0.76 },
  { role: 'MF', x: 0.46, y: 0.5 },
  { role: 'FW', x: 0.68, y: 0.5 },
];
export const NUMBERS = [1, 2, 3, 8, 9];
export const GOAL_CELEBRATION = 2.6;
export const KICKOFF_DELAY = 0.9;
export const BEST_KEY = 'ember-cage-best';
