// The match itself, with no drawing and no browser in it: two 5-a-side
// teams on a walled pitch, ball physics, dribbling, passing, shooting,
// tackling, goalkeeper dives, stamina, the match clock and the score.
// step() advances one fixed step and returns what happened as bit flags,
// so the caller can react (sounds, banners) without the world knowing
// about screens. Nothing here allocates after createWorld returns.
import { BALL, FIELD, FORMATION, GOAL_CELEBRATION, KICKOFF_DELAY, MATCH_SECONDS, NUMBERS, PLAYER, STEP, TEAMS } from './config.js';

export const EVENT_GOAL_HOME = 1;
export const EVENT_GOAL_AWAY = 2;
export const EVENT_FULL_TIME = 4;
export const EVENT_SHOT = 8;
export const EVENT_PASS = 16;
export const EVENT_SAVE = 32;
export const EVENT_TACKLE = 64;

const HOME = 0;
const AWAY = 1;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}
function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let i = 0; i < 5; i += 1) {
      players.push({
        team,
        index: i,
        role: FORMATION[i].role,
        number: NUMBERS[i],
        x: 0, y: 0, vx: 0, vy: 0,
        face: team === HOME ? 0 : Math.PI,
        stamina: 100,
        sprinting: false,
        ballSince: 0, // match time the player last gained the ball
        tackleTimer: 0,
        stealTimer: 0,
        diveTimer: 0,
        diveVx: 0, diveVy: 0,
        anchorX: 0, anchorY: 0,
        hasBall: false,
      });
    }
  }
  const ball = { x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0, owner: null, lift: 0, lastTouch: HOME, coolFrom: null, coolTimer: 0 };
  const state = {
    players, ball,
    scoreHome: 0, scoreAway: 0,
    clock: MATCH_SECONDS,
    elapsed: 0,
    phase: 'kickoff', // kickoff | play | goal | fulltime
    phaseTimer: KICKOFF_DELAY,
    goalTeam: -1,
    kickoffTeam: HOME,
    shotsHome: 0, shotsAway: 0,
    passesHome: 0, passesAway: 0,
    tacklesHome: 0, tacklesAway: 0,
    savesHome: 0, savesAway: 0,
    possessionHome: 0, possessionAway: 0,
    lastEvent: '',
  };

  function anchorOf(p) {
    const f = FORMATION[p.index];
    const x = p.team === HOME ? f.x : 1 - f.x;
    return { x: x * FIELD.width, y: f.y * FIELD.height };
  }

  function placeForKickoff() {
    for (const p of players) {
      const a = anchorOf(p);
      p.anchorX = a.x;
      p.anchorY = a.y;
      p.x = a.x;
      p.y = a.y;
      p.vx = 0; p.vy = 0;
      p.face = p.team === HOME ? 0 : Math.PI;
      p.stamina = 100;
      p.tackleTimer = 0; p.stealTimer = 0; p.diveTimer = 0;
      p.hasBall = false;
    }
    // The kickoff team's forward starts on the ball at the centre spot.
    const fw = players.find((p) => p.team === state.kickoffTeam && p.role === 'FW');
    fw.x = FIELD.width / 2;
    fw.y = FIELD.height / 2;
    ball.x = FIELD.width / 2;
    ball.y = FIELD.height / 2;
    ball.vx = 0; ball.vy = 0;
    ball.lift = 0;
    ball.coolFrom = null;
    ball.coolTimer = 0;
    giveBall(fw);
    state.phase = 'kickoff';
    state.phaseTimer = KICKOFF_DELAY;
  }

  function reset() {
    state.scoreHome = 0;
    state.scoreAway = 0;
    state.clock = MATCH_SECONDS;
    state.elapsed = 0;
    state.shotsHome = 0; state.shotsAway = 0;
    state.passesHome = 0; state.passesAway = 0;
    state.tacklesHome = 0; state.tacklesAway = 0;
    state.savesHome = 0; state.savesAway = 0;
    state.possessionHome = 0; state.possessionAway = 0;
    state.goalTeam = -1;
    state.kickoffTeam = HOME;
    state.lastEvent = '';
    placeForKickoff();
  }

  function goalScored(team) {
    if (team === HOME) state.scoreHome += 1;
    else state.scoreAway += 1;
    state.goalTeam = team;
    state.phase = 'goal';
    state.phaseTimer = GOAL_CELEBRATION;
    state.lastEvent = team === HOME ? 'goal-home' : 'goal-away';
    ball.owner = null;
    for (const p of players) p.hasBall = false;
  }

  function movePlayer(p, dx, dy, speed) {
    const len = Math.hypot(dx, dy);
    if (len < 0.001) {
      p.vx = 0; p.vy = 0;
      return;
    }
    p.vx = (dx / len) * speed;
    p.vy = (dy / len) * speed;
    p.face = Math.atan2(dy, dx);
    p.x = clamp(p.x + p.vx * STEP, PLAYER.radius, FIELD.width - PLAYER.radius);
    p.y = clamp(p.y + p.vy * STEP, PLAYER.radius, FIELD.height - PLAYER.radius);
  }

  /** The player on `team` closest to the ball (ignoring the goalkeeper unless asked). */
  function nearestToBall(team, includeGk) {
    let best = null;
    let bestD = Infinity;
    for (const p of players) {
      if (p.team !== team) continue;
      if (!includeGk && p.role === 'GK') continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function giveBall(p) {
    if (ball.owner) ball.owner.hasBall = false;
    ball.owner = p;
    ball.lastTouch = p.team;
    p.hasBall = true;
    p.ballSince = state.elapsed;
    ball.vx = 0; ball.vy = 0;
    ball.lift = 0;
  }

  function looseBall(vx, vy, team) {
    // The player who just lost the ball cannot trap it straight back for a
    // moment, or a pass would bounce off the passer and a steal off the victim.
    if (ball.owner) {
      ball.coolFrom = ball.owner;
      ball.coolTimer = 0.35;
      ball.owner.hasBall = false;
    }
    ball.owner = null;
    ball.lastTouch = team;
    ball.vx = clamp(vx, -BALL.maxSpeed, BALL.maxSpeed);
    ball.vy = clamp(vy, -BALL.maxSpeed, BALL.maxSpeed);
  }

  /** Pass the ball from `p` toward `aimX, aimY` (a point or a teammate). */
  function passBall(p, aimX, aimY) {
    if (!p.hasBall) return 0;
    // Pick the teammate best aligned with the aim direction, preferring
    // one with space around them over one a defender is standing on.
    const ax = aimX - p.x;
    const ay = aimY - p.y;
    const aimLen = Math.hypot(ax, ay) || 1;
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== p.team || mate === p) continue;
      const mx = mate.x - p.x;
      const my = mate.y - p.y;
      const d = Math.hypot(mx, my) || 1;
      const align = (ax * mx + ay * my) / (aimLen * d);
      let space = Infinity;
      for (const opp of players) {
        if (opp.team === p.team) continue;
        space = Math.min(space, dist(mate.x, mate.y, opp.x, opp.y));
      }
      const score = align * 2 - d / FIELD.width + space / 400;
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    const target = best ?? { x: aimX, y: aimY };
    // Lead the receiver slightly along their movement.
    const tx = target.x + target.vx * 0.25;
    const ty = target.y + target.vy * 0.25;
    const a = angleTo(p.x, p.y, tx, ty);
    looseBall(Math.cos(a) * BALL.passSpeed, Math.sin(a) * BALL.passSpeed, p.team);
    if (p.team === HOME) state.passesHome += 1;
    else state.passesAway += 1;
    return EVENT_PASS;
  }

  /** Shoot at the opponent's goal from `p`; aim spreads with the shooter's facing. */
  function shootBall(p) {
    if (!p.hasBall) return 0;
    const goalX = p.team === HOME ? FIELD.width : 0;
    // Shots are not perfect: a little spread, more when shooting across the face.
    const goalY = FIELD.height / 2 + Math.sin(p.face) * 40 + (random() - 0.5) * 70;
    const a = angleTo(p.x, p.y, goalX, goalY);
    looseBall(Math.cos(a) * BALL.shootSpeed, Math.sin(a) * BALL.shootSpeed, p.team);
    ball.lift = 1;
    if (p.team === HOME) state.shotsHome += 1;
    else state.shotsAway += 1;
    return EVENT_SHOT;
  }

  /** A lunge tackle: the tackler bursts toward the ball; a steal pops it loose. */
  function tackle(p) {
    if (p.tackleTimer > 0 || ball.owner === null || ball.owner.team === p.team) return 0;
    p.tackleTimer = PLAYER.tackleCooldown;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d > PLAYER.tackleRange + 14) return 0;
    const carrier = ball.owner;
    if (random() < PLAYER.tackleSuccess) {
      const a = angleTo(carrier.x, carrier.y, p.x, p.y) + (random() - 0.5) * 1.2;
      looseBall(Math.cos(a) * 300, Math.sin(a) * 300, p.team);
      if (p.team === HOME) state.tacklesHome += 1;
      else state.tacklesAway += 1;
      return EVENT_TACKLE;
    }
    return 0;
  }

  function updateAi(p, dt) {
    const speedScale = PLAYER.aiSpeed;
    const carrier = ball.owner;
    const myGoalX = p.team === HOME ? 0 : FIELD.width;
    const theirGoalX = p.team === HOME ? FIELD.width : 0;
    p.sprinting = false;

    if (p.diveTimer > 0) {
      p.diveTimer -= dt;
      p.x = clamp(p.x + p.diveVx * dt, PLAYER.radius, FIELD.width - PLAYER.radius);
      p.y = clamp(p.y + p.diveVy * dt, PLAYER.radius, FIELD.height - PLAYER.radius);
      return 0;
    }

    if (p.role === 'GK') {
      // The keeper plays it out to a defender instead of dribbling upfield.
      if (carrier === p) {
        let df = null;
        let bestD = Infinity;
        for (const mate of players) {
          if (mate.team !== p.team || mate.role !== 'DF') continue;
          const d = dist(p.x, p.y, mate.x, mate.y);
          if (d < bestD) { bestD = d; df = mate; }
        }
        if (df) return passBall(p, df.x, df.y);
        return 0;
      }
      // Hold the line between the ball and the goal mouth, a step out.
      const gx = myGoalX === 0 ? 34 : FIELD.width - 34;
      const t = clamp((ball.x - myGoalX) / (theirGoalX - myGoalX), 0, 1);
      const tx = gx + (ball.x - gx) * 0.12;
      const ty = FIELD.height / 2 + (ball.y - FIELD.height / 2) * 0.55;
      // Dive at a hard shot that is close and heading for the goal.
      const ballSpeed = Math.hypot(ball.vx, ball.vy);
      const headingHere = (myGoalX === 0 && ball.vx < -250) || (myGoalX !== 0 && ball.vx > 250);
      if (!carrier && ballSpeed > 420 && headingHere && dist(p.x, p.y, ball.x, ball.y) < 330) {
        p.diveTimer = 0.45;
        const a = angleTo(p.x, p.y, ball.x, ball.y + (random() - 0.5) * 60);
        p.diveVx = Math.cos(a) * 540;
        p.diveVy = Math.sin(a) * 540;
        if (p.team === HOME) state.savesHome += 1;
        else state.savesAway += 1;
        return EVENT_SAVE;
      }
      movePlayer(p, tx - p.x, ty - p.y, PLAYER.walkSpeed * speedScale * (1 + t * 0.4));
      return 0;
    }

    if (carrier && carrier.team === p.team) {
      if (carrier === p) {
        // Shoot once the goal is in range; closer means sooner.
        const dGoal = dist(p.x, p.y, theirGoalX, FIELD.height / 2);
        const shootChance = dGoal < 120 ? dt * 6 : dGoal < 260 ? dt * 1.5 : 0;
        if (shootChance > 0 && random() < shootChance) return shootBall(p);
        // Pressed by a defender and outside shooting range: pass upfield
        // to the best-placed mate. Inside range the carrier keeps the ball
        // and shoots; a pass there would give the shot away.
        let nearestOpp = Infinity;
        let nearestOppP = null;
        for (const opp of players) {
          if (opp.team === p.team) continue;
          const d = dist(p.x, p.y, opp.x, opp.y);
          if (d < nearestOpp) { nearestOpp = d; nearestOppP = opp; }
        }
        if (nearestOpp < 50 && dGoal >= 260 && state.elapsed - p.ballSince > 0.8) {
          return passBall(p, theirGoalX, FIELD.height / 2 + (p.y > FIELD.height / 2 ? -90 : 90));
        }
        // Dribble upfield, veering away from the nearest opponent. Pressed
        // close, knock the ball ahead and sprint after it (costs stamina).
        let dx = theirGoalX - p.x;
        let dy = (FIELD.height / 2 - p.y) * 0.4;
        let nearest = nearestOppP;
        let nearestD = nearestOpp;
        if (nearest && nearestD < 110) {
          dx += (p.x - nearest.x) * 0.8;
          dy += (p.y - nearest.y) * 0.8;
        }
        const sprintDribble = nearestD < 120 && p.stamina > 1;
        p.sprinting = sprintDribble;
        movePlayer(p, dx, dy, PLAYER.dribbleSpeed * speedScale * (sprintDribble ? 1.35 : 1));
        return 0;
      }
      // Support: spread into space ahead of the ball.
      const lane = p.index % 2 === 0 ? -1 : 1;
      const tx = clamp(ball.x + (theirGoalX > ball.x ? 90 : -90), 60, FIELD.width - 60);
      const ty = clamp(ball.y + lane * 130, 60, FIELD.height - 60);
      movePlayer(p, tx - p.x, ty - p.y, PLAYER.walkSpeed * speedScale);
      return 0;
    }

    if (carrier) {
      // We are defending: the closest outfielder presses, the rest go goal-side.
      const presser = nearestToBall(p.team, false);
      if (presser === p) {
        // Close the carrier down at a run, not a sprint: the carrier has
        // time to pass or shoot, and the press still forces mistakes.
        movePlayer(p, ball.x - p.x, ball.y - p.y, PLAYER.walkSpeed * speedScale * 1.15);
        // Automatic steal attempts when right on the carrier.
        if (p.stealTimer <= 0 && dist(p.x, p.y, carrier.x, carrier.y) < BALL.stealRadius) {
          p.stealTimer = PLAYER.stealCooldown;
          if (random() < PLAYER.stealChance) {
            const a = angleTo(carrier.x, carrier.y, p.x, p.y) + (random() - 0.5) * 1.0;
            looseBall(Math.cos(a) * 280, Math.sin(a) * 280, p.team);
            if (p.team === HOME) state.tacklesHome += 1;
            else state.tacklesAway += 1;
            return EVENT_TACKLE;
          }
        }
        return 0;
      }
      const tx = (p.anchorX + myGoalX) / 2 + (ball.x - myGoalX) * 0.15;
      const ty = clamp(p.anchorY * 0.6 + ball.y * 0.4, 60, FIELD.height - 60);
      movePlayer(p, tx - p.x, ty - p.y, PLAYER.walkSpeed * speedScale);
      return 0;
    }

    // Loose ball: the closest outfielder chases it, the rest hold shape.
    const chaser = nearestToBall(p.team, false);
    if (chaser === p) {
      p.sprinting = true;
      movePlayer(p, ball.x - p.x, ball.y - p.y, PLAYER.sprintSpeed * speedScale);
      return 0;
    }
    const tx = p.anchorX + (ball.x - FIELD.width / 2) * 0.25;
    const ty = p.anchorY + (ball.y - FIELD.height / 2) * 0.25;
    movePlayer(p, tx - p.x, ty - p.y, PLAYER.walkSpeed * speedScale);
    return 0;
  }

  function updateBall(dt) {
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + Math.cos(o.face) * (PLAYER.radius + BALL.dribbleGap);
      ball.y = o.y + Math.sin(o.face) * (PLAYER.radius + BALL.dribbleGap);
      ball.vx = 0; ball.vy = 0;
      if (ball.lift > 0) ball.lift = Math.max(0, ball.lift - dt * 2);
      return;
    }
    const damp = Math.exp(-BALL.friction * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.lift > 0) ball.lift = Math.max(0, ball.lift - dt * 1.4);

    // The cage boards: the ball bounces off every wall except the goal mouths.
    const goalHalf = FIELD.goalWidth / 2;
    const cy = FIELD.height / 2;
    const inMouth = Math.abs(ball.y - cy) < goalHalf - BALL.radius;
    if (ball.y < BALL.radius) { ball.y = BALL.radius; ball.vy = Math.abs(ball.vy) * 0.82; }
    if (ball.y > FIELD.height - BALL.radius) { ball.y = FIELD.height - BALL.radius; ball.vy = -Math.abs(ball.vy) * 0.82; }
    if (ball.x < BALL.radius && !(inMouth && ball.vx < 0)) { ball.x = BALL.radius; ball.vx = Math.abs(ball.vx) * 0.82; }
    if (ball.x > FIELD.width - BALL.radius && !(inMouth && ball.vx > 0)) { ball.x = FIELD.width - BALL.radius; ball.vx = -Math.abs(ball.vx) * 0.82; }
    // A goal is the ball crossing a goal line inside the mouth.
    if (ball.x <= -FIELD.goalDepth) goalScored(AWAY);
    else if (ball.x >= FIELD.width + FIELD.goalDepth) goalScored(HOME);
  }

  function updatePossession() {
    if (ball.owner) return;
    if (ball.coolTimer > 0) ball.coolTimer -= STEP;
    const speed = Math.hypot(ball.vx, ball.vy);
    let best = null;
    let bestD = Infinity;
    for (const p of players) {
      // A diving keeper catches the ball: the dive is the save.
      if (p === ball.coolFrom && ball.coolTimer > 0) continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (!best) return;
    // A hard ball is too hot to trap — unless the player is diving for it.
    const catchRadius = best.diveTimer > 0 ? 30 : BALL.controlRadius;
    if (speed > 620 && best.diveTimer <= 0) return;
    if (bestD < catchRadius) giveBall(best);
  }

  function updateTimers(dt) {
    for (const p of players) {
      if (p.tackleTimer > 0) p.tackleTimer -= dt;
      if (p.stealTimer > 0) p.stealTimer -= dt;
      if (p.sprinting) p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
      else p.stamina = Math.min(100, p.stamina + PLAYER.regen * dt);
    }
  }

  /**
   * One fixed step. `control` drives the human team's controlled player:
   * { dx, dy, sprint, pass: {x,y}|null, shoot, tackle }. `controlled`
   * is the player the human currently drives (null on the title screen).
   * Returns event bit flags.
   */
  function step(dt, control, controlled) {
    let events = 0;
    state.elapsed += dt;

    if (state.phase === 'goal') {
      state.phaseTimer -= dt;
      // Players drift back toward their spots during the celebration.
      for (const p of players) movePlayer(p, p.anchorX - p.x, p.anchorY - p.y, PLAYER.walkSpeed * 0.5);
      if (state.phaseTimer <= 0) {
        state.kickoffTeam = state.goalTeam === HOME ? AWAY : HOME;
        placeForKickoff();
      }
      return events;
    }
    if (state.phase === 'fulltime') return events;

    if (state.phase === 'kickoff') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) state.phase = 'play';
    }

    if (state.phase === 'play') {
      state.clock -= dt;
      if (ball.owner) {
        if (ball.owner.team === HOME) state.possessionHome += dt;
        else state.possessionAway += dt;
      }
      if (state.clock <= 0) {
        state.clock = 0;
        state.phase = 'fulltime';
        state.lastEvent = 'fulltime';
        return EVENT_FULL_TIME;
      }
    }

    // Human control. Allowed during the kick-off countdown too: a kick-off
    // pass is a real move, and the clock does not run until play starts.
    if (controlled && (state.phase === 'play' || state.phase === 'kickoff')) {
      const sprint = control.sprint && controlled.stamina > 1 && (control.dx !== 0 || control.dy !== 0);
      controlled.sprinting = sprint;
      // With the ball, a sprint knocks it ahead and chases it: faster than
      // a dribble, slower than a free sprint, and it costs stamina.
      const speed = controlled.hasBall
        ? (sprint ? PLAYER.dribbleSpeed * 1.35 : PLAYER.dribbleSpeed)
        : sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
      movePlayer(controlled, control.dx, control.dy, speed);
      if (control.pass) events |= passBall(controlled, control.pass.x, control.pass.y);
      if (control.shoot) events |= shootBall(controlled);
      if (control.tackle) events |= tackle(controlled);
      // Chasing works too: the controlled player steals like the AI presser
      // when right on the carrier, so a tackle is a bonus, not a requirement.
      const carrier = ball.owner;
      if (carrier && carrier.team !== controlled.team && controlled.stealTimer <= 0
        && dist(controlled.x, controlled.y, carrier.x, carrier.y) < BALL.stealRadius) {
        controlled.stealTimer = PLAYER.stealCooldown;
        if (random() < PLAYER.stealChance) {
          const a = angleTo(carrier.x, carrier.y, controlled.x, controlled.y) + (random() - 0.5) * 1.0;
          looseBall(Math.cos(a) * 280, Math.sin(a) * 280, controlled.team);
          if (controlled.team === HOME) state.tacklesHome += 1;
          else state.tacklesAway += 1;
          events |= EVENT_TACKLE;
        }
      }
    } else if (controlled) {
      controlled.sprinting = false;
    }

    // AI drives everyone else (and the controlled player on the title screen).
    for (const p of players) {
      if (p === controlled) continue;
      events |= updateAi(p, dt);
    }

    updateBall(dt);
    if (state.phase === 'play' || state.phase === 'kickoff') updatePossession();
    updateTimers(dt);
    if (state.phase === 'goal') {
      events |= state.goalTeam === HOME ? EVENT_GOAL_HOME : EVENT_GOAL_AWAY;
    }
    return events;
  }

  reset();
  return {
    state, reset, step, passBall, shootBall, tackle,
    nearestToBall,
    homeTeam: TEAMS.home,
    awayTeam: TEAMS.away,
  };
}
