// Everything the eye sees: the floodlit cage pitch with its marked lines,
// the two goals, the two teams in readable kits, the ball, the scoreboard
// and clock, the crowd in the stands, the goal banner and the screens.
// All canvas primitives, no images, no network.
import { FIELD, PLAYER, TEAMS } from './config.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;

const W = 1280;
const H = 720;
const PX = FIELD.marginX;
const PY = FIELD.marginY;
const GOAL_HALF = FIELD.goalWidth / 2;

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const crowd = [];
  // Deterministic crowd dots: two stands, above and below the pitch.
  let seed = 1234567;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 340; i += 1) {
    crowd.push({
      x: 20 + rnd() * (W - 40),
      y: rnd() < 0.5 ? 6 + rnd() * 44 : H - 26 + rnd() * 20,
      c: ['#e9d8a6', '#f4a261', '#e76f51', '#8ab4f8', '#a3e635', '#f8edeb'][Math.floor(rnd() * 6)],
      p: rnd() * Math.PI * 2,
    });
  }
  const confetti = [];
  let excitement = 0;
  let excitementTarget = 0;

  function goalBurst(teamColour) {
    excitementTarget = 1;
    for (let i = 0; i < 160; i += 1) {
      confetti.push({
        x: W / 2 + (Math.random() - 0.5) * 500,
        y: 120 + Math.random() * 60,
        vx: (Math.random() - 0.5) * 260,
        vy: 60 + Math.random() * 160,
        c: [teamColour, '#ffffff', '#ffd43b', '#ff8787'][i % 4],
        life: 2.2 + Math.random(),
      });
    }
  }

  function drawCrowd(now) {
    excitement += (excitementTarget - excitement) * 0.02;
    if (excitementTarget > 0 && excitement > 0.92) excitementTarget = 0;
    for (const d of crowd) {
      const jump = excitement * Math.abs(Math.sin(now / 160 + d.p)) * 3;
      ctx.fillStyle = d.c;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(d.x, d.y - jump, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawPitch() {
    // The green: alternating mowing stripes.
    for (let i = 0; i < 10; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2b8a3e';
      ctx.fillRect(PX + (i * FIELD.width) / 10, PY, FIELD.width / 10, FIELD.height);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.strokeRect(PX, PY, FIELD.width, FIELD.height);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(PX + FIELD.width / 2, PY);
    ctx.lineTo(PX + FIELD.width / 2, PY + FIELD.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PX + FIELD.width / 2, PY + FIELD.height / 2, FIELD.centreRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(PX + FIELD.width / 2, PY + FIELD.height / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes and goal areas, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PX : PX + FIELD.width - FIELD.boxWidth;
      ctx.strokeRect(x0, PY + (FIELD.height - FIELD.boxHeight) / 2, FIELD.boxWidth, FIELD.boxHeight);
      const gx = side === 0 ? PX : PX + FIELD.width - 52;
      ctx.strokeRect(gx, PY + (FIELD.height - 190) / 2, 52, 190);
      // Penalty spot.
      ctx.beginPath();
      ctx.arc(side === 0 ? PX + 92 : PX + FIELD.width - 92, PY + FIELD.height / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Corner arcs.
    for (const [cx, cy, a0] of [
      [PX, PY, 0], [PX + FIELD.width, PY, Math.PI / 2],
      [PX, PY + FIELD.height, -Math.PI / 2], [PX + FIELD.width, PY + FIELD.height, Math.PI],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 14, a0, a0 + Math.PI / 2);
      ctx.stroke();
    }
  }

  function drawGoal(side) {
    const cy = PY + FIELD.height / 2;
    const x = side === 0 ? PX - FIELD.goalDepth : PX + FIELD.width;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x, cy - GOAL_HALF, FIELD.goalDepth, FIELD.goalWidth);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, cy - GOAL_HALF, FIELD.goalDepth, FIELD.goalWidth);
    // Net mesh.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x + (i * FIELD.goalDepth) / 5, cy - GOAL_HALF);
      ctx.lineTo(x + (i * FIELD.goalDepth) / 5, cy + GOAL_HALF);
      ctx.stroke();
    }
    for (let i = 1; i < 8; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x, cy - GOAL_HALF + (i * FIELD.goalWidth) / 8);
      ctx.lineTo(x + FIELD.goalDepth, cy - GOAL_HALF + (i * FIELD.goalWidth) / 8);
      ctx.stroke();
    }
  }

  function drawPlayer(p, controlled) {
    const x = PX + p.x;
    const y = PY + p.y;
    const team = p.team === 0 ? TEAMS.home : TEAMS.away;
    if (controlled === p) {
      ctx.strokeStyle = '#ffd43b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, PLAYER.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
      // Direction arrow above the controlled player.
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(p.face) * 26, y + Math.sin(p.face) * 26);
      ctx.lineTo(x + Math.cos(p.face + 2.6) * 18, y + Math.sin(p.face + 2.6) * 18);
      ctx.lineTo(x + Math.cos(p.face - 2.6) * 18, y + Math.sin(p.face - 2.6) * 18);
      ctx.closePath();
      ctx.fill();
    }
    // Shadow, then the kit: a circle with a white ring and the shirt number.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 4, PLAYER.radius, PLAYER.radius * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = team.colour;
    ctx.beginPath();
    ctx.arc(x, y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, PLAYER.radius, 0, Math.PI * 2);
    ctx.stroke();
    // Facing tick.
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(p.face) * (PLAYER.radius - 4), y + Math.sin(p.face) * (PLAYER.radius - 4));
    ctx.lineTo(x + Math.cos(p.face) * (PLAYER.radius + 2), y + Math.sin(p.face) * (PLAYER.radius + 2));
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), x, y + 0.5);
    if (controlled === p) {
      // Stamina bar under the controlled player.
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x - 22, y + PLAYER.radius + 8, 44, 6);
      ctx.fillStyle = p.stamina > 30 ? '#69db7c' : '#ffa94d';
      ctx.fillRect(x - 21, y + PLAYER.radius + 9, 42 * (p.stamina / 100), 4);
    }
  }

  function drawBall(ball) {
    const x = PX + ball.x;
    const y = PY + ball.y;
    const lift = ball.lift || 0;
    // Shadow stays on the grass; the ball rises above it when struck hard.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 3, 9, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = y - lift * 14;
    const r = 9 + lift * 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, by, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(x, by, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawScoreboard(state) {
    const cx = W / 2;
    ctx.fillStyle = 'rgba(10,14,20,0.88)';
    const bw = 420;
    ctx.fillRect(cx - bw / 2, 6, bw, 46);
    ctx.strokeStyle = '#ffd43b';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - bw / 2, 6, bw, 46);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = TEAMS.home.colour;
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(TEAMS.home.short, cx - 168, 29);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`${state.scoreHome} – ${state.scoreAway}`, cx - 30, 29);
    ctx.fillStyle = TEAMS.away.colour;
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(TEAMS.away.short, cx + 62, 29);
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(fmtClock(state.clock), cx + 158, 29);
  }

  function drawHints(state, controlled) {
    // A dark bar along the bottom edge, so the hints read over the crowd.
    ctx.fillStyle = 'rgba(8,12,18,0.9)';
    ctx.fillRect(0, H - 26, W, 26);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '14px sans-serif';
    const left = controlled
      ? `You: #${controlled.number} ${controlled.role} — WASD move · Shift sprint · J shoot · K pass · click pass · Q switch · P pause`
      : 'WASD move · Shift sprint · J shoot · K pass · click pass · Q switch · P pause';
    ctx.fillText(left, 16, H - 8);
    ctx.textAlign = 'right';
    ctx.fillText(state.phase === 'kickoff' ? 'Kick-off…' : '', W - 16, H - 8);
  }

  function drawGoalBanner(state, now) {
    const team = state.goalTeam === 0 ? TEAMS.home : TEAMS.away;
    const pulse = 1 + Math.sin(now / 90) * 0.06;
    ctx.save();
    ctx.translate(W / 2, 300);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(10,14,20,0.82)';
    ctx.fillRect(-260, -58, 520, 116);
    ctx.strokeStyle = '#ffd43b';
    ctx.lineWidth = 3;
    ctx.strokeRect(-260, -58, 520, 116);
    ctx.textAlign = 'center';
    ctx.fillStyle = team.colour;
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('GOAL!', 0, 6);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`${team.name} — ${state.scoreHome} : ${state.scoreAway}`, 0, 44);
    ctx.restore();
  }

  function drawConfetti(dt) {
    for (let i = confetti.length - 1; i >= 0; i -= 1) {
      const c = confetti[i];
      c.life -= dt;
      if (c.life <= 0) { confetti.splice(i, 1); continue; }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 40 * dt;
      ctx.fillStyle = c.c;
      ctx.fillRect(c.x, c.y, 5, 8);
    }
  }

  function panel(title, lines, foot) {
    ctx.fillStyle = 'rgba(8,12,18,0.88)';
    ctx.fillRect(W / 2 - 330, 150, 660, 400);
    ctx.strokeStyle = '#ffd43b';
    ctx.lineWidth = 3;
    ctx.strokeRect(W / 2 - 330, 150, 660, 400);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(title, W / 2, 210);
    ctx.fillStyle = '#ffffff';
    ctx.font = '19px sans-serif';
    let y = 258;
    for (const line of lines) {
      ctx.fillText(line, W / 2, y);
      y += 30;
    }
    if (foot) {
      ctx.fillStyle = '#ffd43b';
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText(foot, W / 2, y + 18);
    }
  }

  function drawTitle(state) {
    ctx.fillStyle = 'rgba(6,10,16,0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 84px sans-serif';
    ctx.fillText('EMBER CAGE', W / 2, 210);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('Floodlight Football — five-a-side, walled pitch, three minutes', W / 2, 258);
    ctx.font = '24px sans-serif';
    ctx.fillStyle = TEAMS.home.colour;
    ctx.fillText(TEAMS.home.name, W / 2 - 170, 312);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('vs', W / 2, 312);
    ctx.fillStyle = TEAMS.away.colour;
    ctx.fillText(TEAMS.away.name, W / 2 + 170, 312);
    ctx.fillStyle = '#e9ecef';
    ctx.font = '19px sans-serif';
    ctx.fillText('WASD / arrows — move · Shift — sprint (stamina) · J — shoot / tackle', W / 2, 380);
    ctx.fillText('K or click — pass toward a teammate · Q — switch player · P — pause · M — mute', W / 2, 410);
    ctx.fillText('Outscore Gullwick before the clock runs out. The boards keep every ball live.', W / 2, 452);
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('Press Enter or click to kick off', W / 2, 520);
  }

  function drawOver(state) {
    const homeWin = state.scoreHome > state.scoreAway;
    const draw = state.scoreHome === state.scoreAway;
    const title = draw ? 'FULL TIME — DRAW' : homeWin ? 'FULL TIME — EMBER WIN!' : 'FULL TIME — GULLWICK WIN';
    const possTotal = Math.max(1, state.possessionHome + state.possessionAway);
    const poss = Math.round((state.possessionHome / possTotal) * 100);
    panel(title, [
      `${TEAMS.home.name} ${state.scoreHome} – ${state.scoreAway} ${TEAMS.away.name}`,
      `Shots   ${state.shotsHome} – ${state.shotsAway}`,
      `Passes   ${state.passesHome} – ${state.passesAway}`,
      `Tackles   ${state.tacklesHome} – ${state.tacklesAway}`,
      `Saves   ${state.savesHome} – ${state.savesAway}`,
      `Possession   ${poss}% – ${100 - poss}%`,
    ], 'Press R to play again');
  }

  function draw(state, screen, controlled, now, dt) {
    ctx.fillStyle = '#14231a';
    ctx.fillRect(0, 0, W, H);
    drawCrowd(now);
    drawPitch();
    drawGoal(0);
    drawGoal(1);
    // Goalkeepers behind the ball, outfielders by team, ball on top.
    const sorted = [...state.players].sort((a, b) => (a.role === 'GK' ? -1 : 0) - (b.role === 'GK' ? -1 : 0));
    for (const p of sorted) drawPlayer(p, controlled);
    drawBall(state.ball);
    drawScoreboard(state);
    if (state.phase === 'goal') drawGoalBanner(state, now);
    drawConfetti(dt);
    if (screen === SCREEN_TITLE) drawTitle(state);
    else if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(6,10,16,0.6)';
      ctx.fillRect(0, 0, W, H);
      panel('PAUSED', ['The clock is stopped.', 'P — resume · R — restart the match'], '');
    } else if (screen === SCREEN_OVER) drawOver(state);
    if (screen === SCREEN_PLAY) drawHints(state, controlled);
  }

  return { draw, goalBurst };
}
