// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays
// the real rules forward from a fresh world, steered by a simple autopilot
// that drives the home team's controlled player (chase the ball, pass when
// pressed, shoot when in range), so every frame is what a real match
// looks like and the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { EVENT_FULL_TIME, EVENT_GOAL_AWAY, EVENT_GOAL_HOME } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_SECONDS = 55;
const GOAL_LIMIT_SECONDS = 240;
const END_LIMIT_SECONDS = 240;

/** Steer the controlled player: chase the ball, dribble upfield, pass when pressed, shoot in range. */
function autopilotControl(state, controlled) {
  const control = { dx: 0, dy: 0, sprint: false, pass: null, shoot: false, tackle: false };
  if (!controlled) return control;
  const ball = state.ball;
  const goalX = FIELD.width;
  const goalY = FIELD.height / 2;
  if (controlled.hasBall) {
    const dGoal = Math.hypot(goalX - controlled.x, goalY - controlled.y);
    if (dGoal < 260) {
      control.shoot = true;
      return control;
    }
    // A defender breathing down the neck, after a first touch to settle:
    // pass to the best-placed mate. Inside shooting range the shot above
    // already fired, so a pass here never gives a shot away.
    let nearestOpp = Infinity;
    for (const p of state.players) {
      if (p.team !== controlled.team) nearestOpp = Math.min(nearestOpp, Math.hypot(p.x - controlled.x, p.y - controlled.y));
    }
    if (nearestOpp < 50 && state.elapsed - controlled.ballSince > 0.8) {
      let best = null;
      let bestScore = -Infinity;
      for (const mate of state.players) {
        if (mate.team !== controlled.team || mate === controlled) continue;
        const score = (mate.x - controlled.x) - Math.abs(mate.y - goalY) * 0.5;
        if (score > bestScore) { bestScore = score; best = mate; }
      }
      if (best) {
        control.pass = { x: best.x, y: best.y };
        return control;
      }
    }
    const dx = goalX - controlled.x;
    const dy = (goalY - controlled.y) * 0.5;
    const len = Math.hypot(dx, dy) || 1;
    control.dx = dx / len;
    control.dy = dy / len;
    control.sprint = true;
    return control;
  }
  if (ball.owner && ball.owner.team === controlled.team) {
    // Support run: get ahead of the ball.
    const tx = Math.min(FIELD.width - 60, ball.x + 120);
    const ty = ball.y + (controlled.index % 2 === 0 ? -110 : 110);
    const len = Math.hypot(tx - controlled.x, ty - controlled.y) || 1;
    control.dx = (tx - controlled.x) / len;
    control.dy = (ty - controlled.y) / len;
    return control;
  }
  // Chase the ball (or close it down when the other team has it).
  const len = Math.hypot(ball.x - controlled.x, ball.y - controlled.y) || 1;
  control.dx = (ball.x - controlled.x) / len;
  control.dy = (ball.y - controlled.y) / len;
  control.sprint = Math.hypot(ball.x - controlled.x, ball.y - controlled.y) > 160;
  if (ball.owner && ball.owner.team !== controlled.team) {
    control.tackle = Math.hypot(ball.x - controlled.x, ball.y - controlled.y) < 40;
  }
  return control;
}

/** The home player the human would drive: the carrier, else nearest to the ball. */
function pickControlled(state) {
  if (state.ball.owner && state.ball.owner.team === 0) return state.ball.owner;
  let best = null;
  let bestD = Infinity;
  for (const p of state.players) {
    if (p.team !== 0 || p.role === 'GK') continue;
    const d = Math.hypot(p.x - state.ball.x, p.y - state.ball.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

/** Play `seconds` of the match through the real step, autopilot driving. Goals do not stop it: the celebration runs its course and play resumes. */
function playFor(world, seconds) {
  let events = 0;
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const controlled = pickControlled(world.state);
    const control = autopilotControl(world.state, controlled);
    events = world.step(STEP, control, controlled);
    if (events & EVENT_FULL_TIME) break;
  }
  return events;
}

/** Step until the match is in live play again (a goal celebration has ended). */
function waitForLivePlay(world, limitSeconds) {
  const steps = Math.floor(limitSeconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.state.phase === 'play' || world.state.phase === 'kickoff') return;
    const controlled = pickControlled(world.state);
    world.step(STEP, autopilotControl(world.state, controlled), controlled);
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * start: title over a settled kick-off. play: a mid-match frame. goal:
 * play until a goal lands, then freeze inside the celebration. end: play
 * the match to full time (the clock is wound to its last seconds first).
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    // The cover: the title over the untouched kick-off shape, 0–0 at 03:00.
    return { screen: SCREEN_TITLE };
  }
  if (name === 'play') {
    playFor(world, PLAY_SECONDS);
    // A goal may have just landed: wait the celebration out so the frame
    // is live mid-match play, not a banner.
    waitForLivePlay(world, 5);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    let events = 0;
    const steps = Math.floor(GOAL_LIMIT_SECONDS / STEP);
    for (let i = 0; i < steps; i += 1) {
      const controlled = pickControlled(world.state);
      events = world.step(STEP, autopilotControl(world.state, controlled), controlled);
      if (events & (EVENT_GOAL_HOME | EVENT_GOAL_AWAY)) break;
      if (events & EVENT_FULL_TIME) break;
    }
    // If no goal fell, settle for a live play frame rather than an empty one.
    return { screen: SCREEN_PLAY, goal: (events & (EVENT_GOAL_HOME | EVENT_GOAL_AWAY)) !== 0 };
  }
  // end: play a real stretch of the match first, then wind the clock to
  // its final seconds and play to the whistle, so the full-time panel
  // carries a match's worth of stats rather than a four-second one.
  playFor(world, 60);
  waitForLivePlay(world, 5);
  world.state.clock = 4;
  for (let i = 0; i < END_LIMIT_SECONDS; i += 1) {
    playFor(world, 1);
    if (world.state.phase === 'fulltime') break;
  }
  return { screen: world.state.phase === 'fulltime' ? SCREEN_OVER : SCREEN_PLAY };
}
