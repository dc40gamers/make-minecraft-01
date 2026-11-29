// Canvas presentation only: it reads game state and never writes it. The camera is the game's
// window, tiles are drawn relative to it, and the two loss reasons come straight from the run so
// the player can tell a cave-in from an empty lamp.
import { AIR, DIRT, GEM, LAVA, ORE, PLAYER, STONE, TILE, VIEW } from './config.js';
import { MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';
import { roofLimitAt } from './roof.js';

const BLOCK_COLORS = {
  [STONE]: '#343744',
  [DIRT]: '#5d4433',
  [LAVA]: '#b8481f',
};

const CRACK_START = 0.45; // share of the collapse limit where the first crack shows
const CRACK_FULL = 0.95;  // at this share the cell is drawn fully cracked
const HUD_MARGIN = 16;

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

  /** Cracks grow with how close the roof cell is to its collapse limit; the pattern is seeded by the cell. */
  function drawCracks(px, py, x, y, severity) {
    const lines = 1 + Math.floor(severity * 2.999);
    ctx.strokeStyle = `rgba(8, 8, 12, ${0.35 + severity * 0.55})`;
    ctx.lineWidth = 1 + severity;
    for (let i = 0; i < lines; i += 1) {
      const seed = (x * 47 + y * 83 + i * 131) % 97;
      const ox = 4 + (seed % 13);
      const oy = 4 + ((seed >> 3) % 13);
      ctx.beginPath();
      ctx.moveTo(px + ox, py + oy);
      ctx.lineTo(px + ox + 4 + severity * 4, py + oy + 5 + severity * 3);
      ctx.lineTo(px + ox + 2, py + oy + 10 + severity * 4);
      ctx.stroke();
    }
  }

  function drawWorld(game) {
    const { world, camera } = game;
    const camX = camera.x;
    const camY = camera.y;
    const firstX = Math.max(0, Math.floor(camX));
    const lastX = Math.min(world.width - 1, Math.ceil(camX + VIEW.width / TILE));
    const firstY = Math.max(0, Math.floor(camY));
    const lastY = Math.min(world.height - 1, Math.ceil(camY + VIEW.height / TILE));

    for (let y = firstY; y <= lastY; y += 1) {
      for (let x = firstX; x <= lastX; x += 1) {
        const block = world.get(x, y);
        if (block === AIR) continue;
        const px = Math.round((x - camX) * TILE);
        const py = Math.round((y - camY) * TILE);
        drawBlock(block, px, py);

        const limit = roofLimitAt(world, x, y);
        if (limit > 0) {
          const stress = world.stressAt(x, y);
          if (stress > 0) {
            const ratio = stress / limit;
            if (ratio >= CRACK_START) {
              const severity = Math.min(1, (ratio - CRACK_START) / (CRACK_FULL - CRACK_START));
              drawCracks(px, py, x, y, severity);
            }
          }
        }
      }
    }
  }

  function drawFalls(game) {
    for (const fall of game.falls) {
      const px = Math.round((fall.x - game.camera.x) * TILE);
      const py = Math.round((fall.y - game.camera.y) * TILE);
      drawBlock(fall.block, px, py);
      ctx.strokeStyle = 'rgba(255, 214, 120, 0.8)';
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

  function drawHud(game) {
    const lamp = game.run.lamp;
    const barW = 190;
    const barH = 14;
    const x = HUD_MARGIN;
    const y = HUD_MARGIN + 18;

    ctx.fillStyle = 'rgba(4, 5, 9, 0.65)';
    ctx.fillRect(x - 2, y - 2, barW + 4, barH + 4);
    ctx.fillStyle = lamp.critical ? '#ff5d4d' : '#8fe3c6';
    ctx.fillRect(x, y, barW * lamp.ratio, barH);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, barW - 1, barH - 1);

    label('LAMP', x, HUD_MARGIN + 6, 12, '#cdd3e0', 'left');
    label(`${Math.ceil(lamp.ratio * 100)}%`, x + barW, HUD_MARGIN + 6, 12, '#cdd3e0', 'right');
    label(`GEMS ${game.run.gems} / ${ORE.target}`, VIEW.width - HUD_MARGIN, HUD_MARGIN + 12, 18, '#63f5d6', 'right');
  }

  function drawOverlay(game, best) {
    const { mode, reason } = game.run;
    if (mode === MODE_PLAY) return;

    ctx.fillStyle = 'rgba(4, 5, 9, 0.74)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2;

    if (mode === MODE_TITLE) {
      label('VEINLIGHT', cx, cy - 70, 64, '#63f5d6');
      label('Six gems. One lamp. A roof that remembers every block you take.', cx, cy - 10, 18, '#d8dce8');
      label('A / D move   W or Space jump   left click dig   right click build   P pause', cx, cy + 32, 14, '#9aa3b8');
      label('Click or press Space to enter the mine', cx, cy + 82, 16, '#f2c14e');
      if (best > 0) label(`Best escape: ${best}s`, cx, cy + 112, 14, '#9aa3b8');
      return;
    }

    if (mode === MODE_PAUSED) {
      label('PAUSED', cx, cy - 10, 52, '#d8dce8');
      label('P or Escape to keep digging', cx, cy + 48, 16, '#9aa3b8');
      return;
    }

    if (mode === MODE_WON) {
      label('YOU MADE IT OUT', cx, cy - 46, 52, '#63f5d6');
      label(reason, cx, cy + 16, 22, '#d8dce8');
      label('Click or press Space to dive again', cx, cy + 72, 16, '#f2c14e');
      return;
    }

    if (mode === MODE_LOST) {
      const buried = reason === 'Buried under the roof';
      label(buried ? 'BURIED' : 'DARKNESS', cx, cy - 56, 56, '#ff5d4d');
      label(reason, cx, cy + 12, 26, '#d8dce8');
      label('Click or press Space to try again', cx, cy + 72, 16, '#f2c14e');
    }
  }

  function draw(game, mouse, best) {
    const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    gradient.addColorStop(0, '#0b0d15');
    gradient.addColorStop(1, '#040509');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    drawWorld(game);
    drawFalls(game);
    drawPlayer(game);
    drawMouseCell(game, mouse);
    drawHud(game);
    drawOverlay(game, best);
  }

  return { draw };
}
