// Canvas presentation only: it reads game state and never writes it. The camera is the game's
// window, tiles are drawn relative to it, and the reason on a lost screen comes straight from the
// run, so a cave-in and a dead lamp never look alike.
import { AIR, DIRT, GEM, LAMP, LAVA, ORE, PLAYER, STONE, TILE, VIEW } from './config.js';
import {
  BURIED_REASON,
  DARK_REASON,
  MODE_LOST,
  MODE_PAUSED,
  MODE_PLAY,
  MODE_TITLE,
  MODE_WON,
} from './game.js';
import { roofRatioAt } from './roof.js';

const BLOCK_COLORS = {
  [STONE]: '#343744',
  [DIRT]: '#5d4433',
  [LAVA]: '#b8481f',
};

const CRACK_START = 0.5; // share of the collapse limit where the first crack shows
const CRACK_FULL = 1; // at this share the cell is drawn fully cracked
const HUD_MARGIN = 8;
const HUD_WIDTH = 248;
const HUD_HEIGHT = 82;
const SCORE_PER_GEM = 100;
const SCORE_PER_BLOCK = 5;

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

/** Green with a full lamp, yellow mid-way, red as it dies. */
function lampColor(ratio) {
  return `hsl(${8 + 112 * clamp01(ratio)}, 72%, 55%)`;
}

/** Green with a calm roof, red as the worst visible ceiling reaches collapse. */
function roofColor(risk) {
  return `hsl(${120 - 112 * clamp01(risk)}, 78%, 55%)`;
}

function scoreOf(run) {
  return run.gems * SCORE_PER_GEM + run.blocksDug * SCORE_PER_BLOCK;
}

/**
 * A stable hash in 0..1 from cell coordinates and a part index. Cracks need varied shapes, and
 * this gives them that without Math.random(), so the same roof cracks the same way every frame.
 */
function hash3(x, y, i) {
  let h = (x * 374761393 + y * 668265263 + i * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;

  function label(text, x, y, size, color, align = 'center') {
    ctx.font = `bold ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function drawBlock(block, px, py) {
    if (block === GEM) {
      ctx.fillStyle = BLOCK_COLORS[STONE];
      ctx.fillRect(px, py, TILE, TILE);
      const cx = px + TILE / 2;
      const cy = py + TILE / 2;
      const r = TILE * 0.3;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fillStyle = '#63f5d6';
      ctx.fill();
      ctx.strokeStyle = '#b7fff1';
      ctx.lineWidth = 1;
      ctx.stroke();
      return;
    }
    ctx.fillStyle = BLOCK_COLORS[block] ?? '#2a2c36';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(px, py, TILE, 2);
  }

  /**
   * Cracks grow from the rim toward the middle of a roof cell as it nears its collapse limit.
   * Severity is 0..1, so the first hairline appears early and a cell about to give way is covered.
   */
  function drawCracks(px, py, x, y, severity) {
    const branches = 1 + Math.floor(severity * 3);
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < branches; i += 1) {
      const angle = hash3(x, y, i) * Math.PI * 2;
      let cx = px + TILE * (0.5 + 0.3 * Math.cos(angle));
      let cy = py + TILE * (0.5 + 0.3 * Math.sin(angle));
      let dir = angle + Math.PI; // head inward from the rim
      for (let s = 0; s < 3; s += 1) {
        const len = TILE * (0.11 + severity * 0.15);
        const nx = cx + Math.cos(dir) * len;
        const ny = cy + Math.sin(dir) * len;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(nx, ny);
        ctx.lineWidth = 1 + severity * 1.3;
        ctx.strokeStyle = `rgba(18, 14, 12, ${0.4 + severity * 0.5})`;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx + 0.8, cy + 0.8);
        ctx.lineTo(nx + 0.8, ny + 0.8);
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = `rgba(232, 220, 190, ${0.2 + severity * 0.55})`;
        ctx.stroke();
        cx = nx;
        cy = ny;
        // A small kink per segment keeps the crack from reading as a straight scratch.
        dir += (hash3(x, y, i * 7 + s + 11) - 0.5) * 1.2;
      }
    }
    ctx.restore();
  }

  /** Draw the visible mine and return the worst roof stress ratio on screen, for the HUD. */
  function drawWorld(game) {
    const { world, camera } = game;
    let worst = 0;
    const firstX = Math.max(0, Math.floor(camera.x));
    const lastX = Math.min(world.width - 1, Math.ceil(camera.x + VIEW.width / TILE));
    const firstY = Math.max(0, Math.floor(camera.y));
    const lastY = Math.min(world.height - 1, Math.ceil(camera.y + VIEW.height / TILE));

    for (let y = firstY; y <= lastY; y += 1) {
      for (let x = firstX; x <= lastX; x += 1) {
        const block = world.get(x, y);
        if (block === AIR) continue;
        const px = Math.round((x - camera.x) * TILE);
        const py = Math.round((y - camera.y) * TILE);
        drawBlock(block, px, py);

        const ratio = roofRatioAt(world, x, y);
        if (ratio > worst) worst = ratio;
        if (ratio >= CRACK_START) {
          // Map the last stretch before collapse onto the full crack range so the warning is
          // readable while there is still time to back out from under the cell.
          const severity = clamp01((ratio - CRACK_START) / (CRACK_FULL - CRACK_START));
          drawCracks(px, py, x, y, severity);
        }
      }
    }
    return worst;
  }

  function drawFalls(game) {
    for (const fall of game.falls) {
      const px = Math.round((fall.x - game.camera.x) * TILE);
      const py = Math.round((fall.y - game.camera.y) * TILE);
      drawBlock(fall.block, px, py);
      ctx.strokeStyle = 'rgba(255, 190, 120, 0.85)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
    }
  }

  function drawPlayer(game) {
    const { body } = game.player;
    const px = (body.x - game.camera.x) * TILE;
    const py = (body.y - game.camera.y) * TILE;
    const w = PLAYER.width * TILE;
    const h = PLAYER.height * TILE;

    // A small pool of lamp light travels with the digger; its reach shrinks as the lamp dies, which
    // makes the meter legible in the mine itself rather than only in the HUD.
    const ratio = clamp01(game.run.lamp.ratio);
    const glow = ctx.createRadialGradient(px + w / 2, py + h / 2, 4, px + w / 2, py + h / 2, 56 + 90 * ratio);
    glow.addColorStop(0, `rgba(255, 214, 140, ${0.12 + 0.14 * ratio})`);
    glow.addColorStop(1, 'rgba(255, 214, 140, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px - 140, py - 140, w + 280, h + 280);

    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(px, py, w, h);
    ctx.fillStyle = '#1b1409';
    const eyeX = body.facing >= 0 ? px + w * 0.58 : px + w * 0.28;
    ctx.fillRect(eyeX, py + h * 0.18, w * 0.14, h * 0.1);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(px, py, w, 3);
  }

  function drawMouseCell(game, mouse) {
    if (!mouse || game.run.mode !== MODE_PLAY) return;
    const cell = game.cellAt(mouse);
    const px = (cell.x - game.camera.x) * TILE;
    const py = (cell.y - game.camera.y) * TILE;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  }

  function drawPanel(x, y, width, height) {
    ctx.fillStyle = 'rgba(4, 6, 10, 0.72)';
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
  }

  function drawBar(x, y, width, height, ratio, color) {
    ctx.fillStyle = '#151924';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = color;
    // The fill is the meter: it shrinks as the lamp drains, so the width itself carries the value.
    ctx.fillRect(x, y, width * clamp01(ratio), height);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
  }

  /** A thin notch on a bar, so a threshold reads as a line rather than a colour change alone. */
  function drawTick(x, y, height) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(Math.round(x), y, 1, height);
  }

  /**
   * Corner HUD only. The camera keeps the player in the middle of the view and both panels sit in
   * the top corners, so the meter never covers the digger or the cell being aimed at.
   */
  function drawHud(game, roofRisk) {
    const lamp = game.run.lamp;
    const left = HUD_MARGIN;
    const right = VIEW.width - HUD_MARGIN;
    const barX = left + 8;
    const barW = HUD_WIDTH - 16;

    drawPanel(left, HUD_MARGIN, HUD_WIDTH, HUD_HEIGHT);
    label('LAMP', left + 8, HUD_MARGIN + 13, 12, '#cdd3e0', 'left');
    label(
      lamp.critical ? 'CRITICAL' : `${Math.ceil(lamp.ratio * 100)}%`,
      left + HUD_WIDTH - 8,
      HUD_MARGIN + 13,
      12,
      lamp.critical ? '#ff5d4d' : '#cdd3e0',
      'right',
    );
    drawBar(barX, HUD_MARGIN + 25, barW, 13, lamp.ratio, lampColor(lamp.ratio));
    // The notch marks where CRITICAL begins, so the bar warns before the label flips.
    drawTick(barX + barW * LAMP.criticalRatio, HUD_MARGIN + 24, 15);
    label(`DEPTH ${Math.round(game.run.depth)} tiles`, left + 8, HUD_MARGIN + 58, 12, '#9aa3b8', 'left');
    label(`TIER ${lamp.tier + 1}`, left + HUD_WIDTH - 8, HUD_MARGIN + 58, 11, '#6f788c', 'right');

    const panelX = right - 208;
    drawPanel(panelX, HUD_MARGIN, 208, HUD_HEIGHT);
    label('GEMS', panelX + 10, HUD_MARGIN + 13, 12, '#9aa3b8', 'left');
    label(`${game.run.gems} / ${ORE.target}`, right - 10, HUD_MARGIN + 13, 13, '#63f5d6', 'right');
    label('ROOF RISK', panelX + 10, HUD_MARGIN + 38, 12, '#9aa3b8', 'left');
    label(`${Math.round(clamp01(roofRisk) * 100)}%`, right - 10, HUD_MARGIN + 38, 12, roofColor(roofRisk), 'right');
    drawBar(panelX + 10, HUD_MARGIN + 48, 188, 9, roofRisk, roofColor(roofRisk));
    drawTick(panelX + 10 + 188 * CRACK_START, HUD_MARGIN + 47, 11);
    label(
      roofRisk >= 1 ? 'GIVE WAY' : roofRisk >= 0.75 ? 'FAILING' : roofRisk >= CRACK_START ? 'CRACKING' : 'HOLDING',
      panelX + 10,
      HUD_MARGIN + 68,
      11,
      roofRisk >= 0.75 ? '#ff5d4d' : '#9aa3b8',
      'left',
    );
  }

  function drawBuriedIcon(cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#4a2419';
    ctx.strokeStyle = '#ff8a66';
    ctx.lineWidth = 2;
    const slabs = [
      [-42, -28, 42],
      [2, -28, 42],
      [-24, 2, 48],
      [26, 6, 40],
      [-4, 36, 52],
    ];
    for (const [x, y, size] of slabs) {
      ctx.fillRect(x, y, size, 24);
      ctx.strokeRect(x + 0.5, y + 0.5, size - 1, 23);
      ctx.beginPath();
      ctx.moveTo(x + size * 0.25, y + 4);
      ctx.lineTo(x + size * 0.45, y + 13);
      ctx.lineTo(x + size * 0.3, y + 20);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawDarkIcon(cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#8fb8ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -4, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-12, 20);
    ctx.lineTo(12, 20);
    ctx.moveTo(-9, 28);
    ctx.lineTo(9, 28);
    ctx.stroke();
    ctx.strokeStyle = '#ff5d4d';
    ctx.beginPath();
    ctx.moveTo(-22, -30);
    ctx.lineTo(22, 24);
    ctx.stroke();
    ctx.restore();
  }

  function drawOverlay(game, best) {
    const { mode, reason } = game.run;
    if (mode === MODE_PLAY) return;

    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2;

    if (mode === MODE_TITLE) {
      ctx.fillStyle = 'rgba(4, 5, 9, 0.74)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      label('VEINLIGHT', cx, cy - 70, 64, '#63f5d6');
      label('Six gems. One lamp. A roof that remembers every block you take.', cx, cy - 10, 18, '#d8dce8');
      label('A / D move   W or Space jump   left click dig   right click build   P pause', cx, cy + 32, 14, '#9aa3b8');
      label('Click or press Space to enter the mine', cx, cy + 82, 16, '#f2c14e');
      if (best > 0) label(`Best escape: ${best}s`, cx, cy + 112, 14, '#9aa3b8');
      return;
    }

    if (mode === MODE_PAUSED) {
      ctx.fillStyle = 'rgba(4, 5, 9, 0.74)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      label('PAUSED', cx, cy - 10, 52, '#d8dce8');
      label('P or Escape to keep digging', cx, cy + 48, 16, '#9aa3b8');
      return;
    }

    if (mode === MODE_WON) {
      ctx.fillStyle = 'rgba(2, 12, 11, 0.8)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      label('YOU MADE IT OUT', cx, cy - 70, 52, '#63f5d6');
      label(reason, cx, cy - 8, 22, '#d8dce8');
      label(`SCORE ${scoreOf(game.run)}`, cx, cy + 50, 30, '#f2c14e');
      label('Click or press Space to dive again', cx, cy + 100, 16, '#d8dce8');
      return;
    }

    if (mode === MODE_LOST) {
      const buried = reason === BURIED_REASON;
      const dark = reason === DARK_REASON;
      const accent = buried ? '#ff7a5c' : '#8fb8ff';
      // Two clearly different palettes, icons and headlines: rock and heat for a cave-in, cold blue
      // and a dead wick for the lamp. The reason line is the run's own string, never rewritten.
      ctx.fillStyle = buried ? 'rgba(34, 8, 5, 0.84)' : 'rgba(2, 7, 19, 0.88)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, VIEW.width, 4);
      if (buried) drawBuriedIcon(cx, cy - 188);
      else drawDarkIcon(cx, cy - 188);
      label(
        buried ? 'BURIED' : dark ? 'DARKNESS' : 'THE MINE WINS',
        cx,
        cy - 116,
        54,
        accent,
      );
      label(reason, cx, cy - 62, 24, '#eef1f8');
      label('FINAL SCORE', cx, cy - 14, 12, '#aab2c5');
      label(String(scoreOf(game.run)), cx, cy + 16, 34, '#f2c14e');
      label(
        `${game.run.gems} / ${ORE.target} gems  ·  ${Math.round(game.run.depth)} tiles deep`,
        cx,
        cy + 52,
        15,
        '#aab2c5',
      );
      label('Click or press Space to try again', cx, cy + 100, 16, '#d8dce8');
    }
  }

  function draw(game, mouse, best) {
    const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    gradient.addColorStop(0, '#0b0d15');
    gradient.addColorStop(1, '#040509');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    const roofRisk = drawWorld(game);
    drawMouseCell(game, mouse);
    drawFalls(game);
    drawPlayer(game);
    drawHud(game, roofRisk);
    drawOverlay(game, best);
  }

  return { draw };
}
