// Canvas presentation only: it reads game state and never writes it. The camera is the game's
// window, tiles are drawn relative to it, and the reason on a lost screen comes straight from the
// run, so a cave-in and a dead lamp never look alike.
import {
  AIR,
  COBBLE,
  DIRT,
  GEM,
  GRASS,
  GRAVEL,
  LAMP,
  LAVA,
  ORE,
  PLANK,
  PLAYER,
  ROOT,
  STONE,
  TILE,
  VIEW,
  WOOD,
} from './config.js';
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

// Every block is a 16x16 pixel texture painted once, then scaled onto a tile. Four fixed variants
// per kind are chosen per cell by a hash of its coordinates, so rock varies without ever flickering
// and no two neighbouring cells repeat the same pattern too often.
const TEX = 16;
const TEX_VARIANTS = 4;

const DIRT_PALETTE = ['#79553a', '#966c4a', '#b9855c', '#593d29'];
const GRAVEL_PALETTE = ['#8b847a', '#6f6a61', '#a49c8e'];
const STONE_PALETTE = ['#7f7f7f', '#747474', '#8f8f8f', '#686868'];
const GRASS_PALETTE = ['#5c7d3a', '#49672c', '#6f914a', '#3b5424'];
const COBBLE_PALETTE = ['#8b8b85', '#777771', '#9c9c95', '#666660'];
const WOOD_PALETTE = ['#75512c', '#634426', '#86603a', '#553a22'];
const PLANK_PALETTE = ['#a9814f', '#95703f', '#b98f5e', '#805d33'];
const LAVA_PALETTE = ['#6d2109', '#a63d13', '#d75f1b', '#f29a35'];

function put(g, x, y, color) {
  g.fillStyle = color;
  g.fillRect(x, y, 1, 1);
}

/** Broad blotches with a little per-pixel grain on top, so soil lumps instead of fizzing. */
function clump(x, y, salt, grain = 0.62) {
  return hash3(x >> 1, y >> 1, salt) * grain + hash3(x, y, salt + 1) * (1 - grain);
}

function paintDirt(g, variant) {
  const salt = 101 + variant * 17;
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const n = clump(x, y, salt);
      put(g, x, y, DIRT_PALETTE[n < 0.2 ? 0 : n < 0.5 ? 1 : n < 0.76 ? 2 : 3]);
    }
  }
  // Grey gravel grit: the soil is the most chaotic surface in the mine, never flat brown.
  for (let i = 0; i < 4; i += 1) {
    const x = Math.floor(hash3(i, 0, salt + 31) * TEX);
    const y = Math.floor(hash3(i, 1, salt + 31) * TEX);
    const size = 1 + Math.floor(hash3(i, 2, salt + 31) * 2);
    const color = GRAVEL_PALETTE[Math.floor(hash3(i, 3, salt + 31) * GRAVEL_PALETTE.length)];
    for (let dy = 0; dy <= size; dy += 1) {
      for (let dx = 0; dx <= size; dx += 1) put(g, (x + dx) % TEX, (y + dy) % TEX, color);
    }
  }
}

/** Soil with a grass crust that drips to an uneven depth, plus a dark shadow row beneath it. */
function paintGrass(g, variant) {
  paintDirt(g, variant);
  for (let x = 0; x < TEX; x += 1) {
    const depth = 3 + Math.floor(hash3(x, 0, 701 + variant) * 3);
    for (let y = 0; y < depth; y += 1) {
      const n = hash3(x, y, 711 + variant);
      put(g, x, y, GRASS_PALETTE[n < 0.28 ? 3 : n < 0.55 ? 1 : n < 0.82 ? 0 : 2]);
    }
    put(g, x, depth, '#3c2d1c');
  }
}

/** Loose pebbles packed in a dark bed: round grit, each stone lit along its top-left edge. */
function paintGravel(g, variant) {
  const salt = 901 + variant * 19;
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const n = clump(x, y, salt, 0.35);
      put(g, x, y, n < 0.3 ? '#4f4a43' : GRAVEL_PALETTE[n < 0.6 ? 1 : n < 0.85 ? 0 : 2]);
    }
  }
  for (let i = 0; i < 5; i += 1) {
    const x = Math.floor(hash3(i, 0, salt + 41) * (TEX - 3));
    const y = Math.floor(hash3(i, 1, salt + 41) * (TEX - 3));
    const size = 2 + Math.floor(hash3(i, 2, salt + 41) * 2);
    g.fillStyle = GRAVEL_PALETTE[Math.floor(hash3(i, 3, salt + 41) * GRAVEL_PALETTE.length)];
    g.fillRect(x, y, size, size);
    put(g, x, y, '#b8b0a1');
    put(g, x, y + size - 1, '#4a453e');
  }
}

/** Packed soil with old roots running through it: dark strands with a lighter core and small forks. */
function paintRoot(g, variant) {
  paintDirt(g, variant);
  const salt = 1001 + variant * 23;
  for (let i = 0; i < 3; i += 1) {
    let x = 1 + Math.floor(hash3(i, 0, salt) * (TEX - 3));
    for (let y = 0; y < TEX; y += 1) {
      put(g, x, y, '#3a2a19');
      put(g, x + 1, y, '#5b4126');
      if (hash3(x, y, salt) > 0.72) {
        x = Math.min(TEX - 3, Math.max(1, x + (hash3(x, y, salt + 3) < 0.5 ? -1 : 1)));
      }
      if (y % 5 === 2) put(g, x + 2, y, '#3a2a19'); // a short side twig
    }
  }
}

function paintStone(g, variant) {
  const salt = 201 + variant * 13;
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const n = clump(x, y, salt, 0.5);
      put(g, x, y, STONE_PALETTE[n < 0.22 ? 2 : n < 0.5 ? 0 : n < 0.78 ? 1 : 3]);
    }
  }
  // Faint horizontal bedding lines, too soft to read as a tile border.
  g.fillStyle = 'rgba(24, 24, 24, 0.16)';
  g.fillRect(0, 5, TEX, 1);
  g.fillRect(0, 12, TEX, 1);
}

/** 2-4 px stone lumps in black mortar, each lit along its top and left edge. */
function paintCobble(g, variant) {
  g.fillStyle = '#1b1815';
  g.fillRect(0, 0, TEX, TEX);
  for (let gy = 0; gy < 4; gy += 1) {
    for (let gx = 0; gx < 4; gx += 1) {
      const w = 2 + Math.floor(hash3(gx, gy, 401 + variant) * 3);
      const h = 2 + Math.floor(hash3(gx, gy, 411 + variant) * 3);
      const x = gx * 4 + Math.floor(hash3(gx, gy, 421 + variant) * 2);
      const y = gy * 4 + Math.floor(hash3(gx, gy, 431 + variant) * 2);
      const base = COBBLE_PALETTE[Math.floor(hash3(gx, gy, 441 + variant) * COBBLE_PALETTE.length)];
      g.fillStyle = base;
      g.fillRect(x, y, w, h);
      g.fillStyle = '#a3a39b';
      g.fillRect(x, y, w, 1);
      g.fillRect(x, y, 1, h);
      g.fillStyle = '#55554f';
      g.fillRect(x, y + h - 1, w, 1);
      g.fillRect(x + w - 1, y, 1, h);
    }
  }
}

function paintWood(g, variant) {
  for (let x = 0; x < TEX; x += 1) {
    const base = WOOD_PALETTE[Math.floor(hash3(x, 0, 501 + variant) * WOOD_PALETTE.length)];
    for (let y = 0; y < TEX; y += 1) {
      const n = hash3(x, y, 511 + variant);
      put(g, x, y, n > 0.9 ? WOOD_PALETTE[3] : n < 0.06 ? WOOD_PALETTE[2] : base);
    }
  }
  for (let i = 0; i < 2; i += 1) {
    const x = 2 + Math.floor(hash3(i, 0, 521 + variant) * 12);
    const y = 2 + Math.floor(hash3(i, 1, 521 + variant) * 12);
    put(g, x, y, '#402a16');
    put(g, x + 1, y, '#5a3c21');
    put(g, x, y + 1, '#5a3c21');
  }
}

/** Four horizontal boards, each with a dark mortar row and the odd vertical seam. */
function paintPlank(g, variant) {
  for (let board = 0; board < 4; board += 1) {
    const top = board * 4;
    const base = PLANK_PALETTE[Math.floor(hash3(board, 0, 601 + variant) * PLANK_PALETTE.length)];
    for (let y = top; y < top + 3; y += 1) {
      for (let x = 0; x < TEX; x += 1) {
        const n = hash3(x, y, 611 + variant * 7);
        put(g, x, y, n > 0.9 ? PLANK_PALETTE[3] : n < 0.08 ? PLANK_PALETTE[2] : base);
      }
    }
    g.fillStyle = '#4a3218';
    g.fillRect(0, top + 3, TEX, 1);
    if (hash3(board, 1, 621 + variant) > 0.45) {
      const seam = 2 + Math.floor(hash3(board, 2, 621 + variant) * 12);
      g.fillStyle = '#513619';
      g.fillRect(seam, top, 1, 3);
    }
  }
}

function paintLava(g, variant) {
  const salt = 801 + variant * 11;
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const n = clump(x, y, salt, 0.55);
      put(g, x, y, LAVA_PALETTE[n < 0.2 ? 0 : n < 0.5 ? 1 : n < 0.8 ? 2 : 3]);
    }
  }
}

/** A pale crystal embedded in rough stone, lit from its top-left. */
function paintGem(g, variant) {
  paintStone(g, variant);
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const distance = Math.abs(dx) + Math.abs(dy);
      if (distance > 5.4) continue;
      const color = distance > 3.6 ? '#2fae98' : dx < -0.5 || dy < -0.5 ? '#b7fff1' : '#63f5d6';
      put(g, x, y, color);
    }
  }
}

function paintUnknown(g) {
  g.fillStyle = '#2a2c36';
  g.fillRect(0, 0, TEX, TEX);
}

const PAINTERS = {
  [DIRT]: paintDirt,
  [GRASS]: paintGrass,
  [GRAVEL]: paintGravel,
  [ROOT]: paintRoot,
  [STONE]: paintStone,
  [COBBLE]: paintCobble,
  [WOOD]: paintWood,
  [PLANK]: paintPlank,
  [LAVA]: paintLava,
  [GEM]: paintGem,
};

const CRACK_START = 0.5; // share of the collapse limit where the first crack shows
const CRACK_FULL = 1; // at this share the cell is drawn fully cracked
const HUD_MARGIN = 8;
const HUD_WIDTH = 248;
const HUD_HEIGHT = 82;
const HOTBAR_SLOT = 46;
const HOTBAR_GAP = 6;
const HOTBAR_BOTTOM = 12;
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
  ctx.imageSmoothingEnabled = false; // keep the 16x16 pixels square when scaled onto a tile

  const textures = new Map();

  /** Paint (once) and cache a texture variant; a tile draws the same pattern every frame. */
  function textureFor(kind, variant) {
    const key = `${kind}:${variant}`;
    let texture = textures.get(key);
    if (texture) return texture;
    texture = document.createElement('canvas');
    texture.width = TEX;
    texture.height = TEX;
    const paint = PAINTERS[kind] ?? paintUnknown;
    paint(texture.getContext('2d'), variant);
    textures.set(key, texture);
    return texture;
  }

  /** The variant a cell uses, fixed by its world coordinates so the pattern never flickers. */
  function variantAt(wx, wy) {
    return Math.floor(hash3(wx, wy, 977) * TEX_VARIANTS) % TEX_VARIANTS;
  }

  function label(text, x, y, size, color, align = 'center') {
    ctx.font = `bold ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function drawBlock(block, px, py, wx, wy) {
    ctx.drawImage(textureFor(block, variantAt(wx, wy)), px, py, TILE, TILE);
  }

  /** A block icon at an arbitrary size, for the hotbar; the same cached texture as the world. */
  function drawIcon(block, px, py, size, variant) {
    ctx.drawImage(textureFor(block, variant), px, py, size, size);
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
        drawBlock(block, px, py, x, y);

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
      drawBlock(fall.block, px, py, fall.x, fall.y);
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

  /** Five stacks along the bottom: the block itself, its count, and which stack is selected. */
  function drawHotbar(game) {
    if (game.run.mode !== MODE_PLAY) return;
    const slots = game.run.slots;
    const width = slots.length * HOTBAR_SLOT + (slots.length - 1) * HOTBAR_GAP;
    const x0 = Math.round((VIEW.width - width) / 2);
    const y = VIEW.height - HOTBAR_SLOT - HOTBAR_BOTTOM;
    for (let i = 0; i < slots.length; i += 1) {
      const x = x0 + i * (HOTBAR_SLOT + HOTBAR_GAP);
      const selected = i === game.run.selected;
      ctx.fillStyle = selected ? 'rgba(26, 19, 11, 0.9)' : 'rgba(4, 6, 10, 0.72)';
      ctx.fillRect(x, y, HOTBAR_SLOT, HOTBAR_SLOT);
      ctx.strokeStyle = selected ? '#f2c14e' : 'rgba(255, 255, 255, 0.13)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.strokeRect(x + 0.5, y + 0.5, HOTBAR_SLOT - 1, HOTBAR_SLOT - 1);

      const slot = slots[i];
      if (slot.kind !== AIR && slot.count > 0) {
        const pad = 6;
        drawIcon(slot.kind, x + pad, y + pad, HOTBAR_SLOT - pad * 2, i % TEX_VARIANTS);
        // Dark shadow under the count keeps it legible over any texture.
        label(String(slot.count), x + HOTBAR_SLOT - 4, y + HOTBAR_SLOT - 8, 11, '#120d07', 'right');
        label(String(slot.count), x + HOTBAR_SLOT - 5, y + HOTBAR_SLOT - 9, 11, '#f3efe6', 'right');
      }
      label(String(i + 1), x + 4, y + 8, 9, 'rgba(255, 255, 255, 0.4)', 'left');
    }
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
    gradient.addColorStop(0, '#15110c');
    gradient.addColorStop(1, '#070604');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    const roofRisk = drawWorld(game);
    drawMouseCell(game, mouse);
    drawFalls(game);
    drawPlayer(game);
    drawHud(game, roofRisk);
    drawHotbar(game);
    drawOverlay(game, best);
  }

  return { draw };
}
