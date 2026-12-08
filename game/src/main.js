// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The match moves between four screens:
// title, play, paused and full time.
//
// ?seed=N fixes the match. ?shot=start|play|goal|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. ?test=1 exposes window.__soccer,
// the playtest hook that drives the real update path.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULL_TIME, EVENT_GOAL_AWAY, EVENT_GOAL_HOME, EVENT_PASS, EVENT_SHOT, EVENT_TACKLE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, ACTION_SWITCH, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const test = params.get('test') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function runShot(name) {
  const scene = stageShot(name, world);
  if (scene.goal) {
    const team = world.state.goalTeam;
    renderer.goalBurst(team === 0 ? '#f08c00' : '#1971c2');
  }
  let painted = 0;
  function paint() {
    const controlled = world.state.ball.owner && world.state.ball.owner.team === 0
      ? world.state.ball.owner : null;
    renderer.draw(world.state, scene.screen, controlled, performance.now(), 1 / 60);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let controlled = null;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  /** The home player the human drives: the carrier, else nearest to the ball. */
  function pickControlled() {
    const ball = world.state.ball;
    if (ball.owner && ball.owner.team === 0) return ball.owner;
    let best = null;
    let bestD = Infinity;
    for (const p of world.state.players) {
      if (p.team !== 0 || p.role === 'GK') continue;
      const d = Math.hypot(p.x - ball.x, p.y - ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function startMatch() {
    world.reset();
    controlled = pickControlled();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.startMurmur();
    audio.whistle(1);
    announce('Kick-off. Ember Town against Gullwick Rovers.');
  }

  function endMatch() {
    screen = SCREEN_OVER;
    audio.whistle(3);
    const s = world.state;
    announce(`Full time. Ember Town ${s.scoreHome}, Gullwick Rovers ${s.scoreAway}.`);
  }

  function react(events) {
    if (events & EVENT_GOAL_HOME) {
      audio.goal();
      renderer.goalBurst('#f08c00');
      announce(`Goal! Ember Town ${world.state.scoreHome}, Gullwick Rovers ${world.state.scoreAway}.`);
    } else if (events & EVENT_GOAL_AWAY) {
      audio.goal();
      renderer.goalBurst('#1971c2');
      announce(`Goal for Gullwick. Ember Town ${world.state.scoreHome}, Gullwick Rovers ${world.state.scoreAway}.`);
    }
    if (events & EVENT_SHOT) audio.kick();
    if (events & EVENT_PASS) audio.pass();
    if (events & EVENT_TACKLE) audio.tackle();
    if (events & EVENT_FULL_TIME) endMatch();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startMatch();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) startMatch();
    if (actions & ACTION_MUTE) audio.setMuted(!audio.muted);
    if (actions & ACTION_SWITCH && screen === SCREEN_PLAY) {
      // Cycle to the next outfielder, nearest the ball first.
      const outfield = world.state.players
        .filter((p) => p.team === 0 && p.role !== 'GK')
        .sort((a, b) => Math.hypot(a.x - world.state.ball.x, a.y - world.state.ball.y)
          - Math.hypot(b.x - world.state.ball.x, b.y - world.state.ball.y));
      const at = outfield.indexOf(controlled);
      controlled = outfield[(at + 1) % outfield.length];
    }
  }

  function stepOnce() {
    const control = input.takeControl();
    resolvePassKey(control);
    const events = world.step(STEP, control, controlled);
    // Keep driving the carrier when possession changes hands.
    const next = pickControlled();
    if (next !== controlled && world.state.ball.owner && world.state.ball.owner.team === 0) controlled = next;
    react(events);
  }

  // A K/X tap passes upfield in the direction the controlled player faces.
  function resolvePassKey(control) {
    if (control.passKey && controlled && !control.pass) {
      control.pass = {
        x: controlled.x + Math.cos(controlled.face) * 220,
        y: controlled.y + Math.sin(controlled.face) * 220,
      };
    }
    control.passKey = false;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE) {
      // The title's backdrop: the teams hold their kick-off shape. Once the
      // kick-off countdown would end, reset it so the clock never runs
      // before the player starts the match.
      while (accumulator >= STEP) {
        world.step(STEP, { dx: 0, dy: 0, sprint: false, pass: null, shoot: false, tackle: false }, null);
        accumulator -= STEP;
        if (world.state.phase === 'play') world.reset();
      }
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        stepOnce();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, controlled, now, 1 / 60);
  }

  // Leaving the tab pauses a running match rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  if (test) {
    // The playtest hook: the same step path the loop uses, driven directly.
    window.__soccer = {
      state: world.state,
      screen: () => screen,
      controlled: () => controlled,
      start: startMatch,
      tick(dt) {
        const control = input.takeControl();
        resolvePassKey(control);
        const events = world.step(dt, control, controlled);
        const next = pickControlled();
        if (next !== controlled && world.state.ball.owner && world.state.ball.owner.team === 0) controlled = next;
        react(events);
        return events;
      },
      clickAt(x, y) {
        const rect = canvas.getBoundingClientRect();
        const e = new MouseEvent('mousedown', {
          clientX: rect.left + (x / canvas.width) * rect.width,
          clientY: rect.top + (y / canvas.height) * rect.height,
          bubbles: true,
        });
        canvas.dispatchEvent(e);
      },
    };
  }

  announce('Ember Cage. Press Enter or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
