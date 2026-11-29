// Canvas presentation of the voxel world. Every solid block contributes only the faces the camera
// can actually see: faces buried against an opaque neighbour are skipped, faces pointing away are
// skipped, and the rest are collected, sorted far to near and painted as textured quads. Textures
// are the 16x16 procedural tiles from the old mine, now shaded once per face kind: full top, dimmer
// sides, darkest bottom. Distance fog fades the far blocks into a bright sky.
import {
  AIR,
  BLOCK_NAME,
  COBBLE,
  CAMERA,
  DIRT,
  FLOWER_POT,
  GABEN,
  GLASS,
  GRASS,
  GRAVEL,
  LEAVES,
  MAGIC,
  MANTLE,
  MARK,
  PARTICLE,
  PLANK,
  RENDER,
  RUNE_COLOR,
  STONE,
  VIEW,
  WOOD,
  WOOL_BLACK,
  WOOL_WHITE,
} from './config.js';

const TEX = 16;
const VARIANTS = 4;

const TOP = 0;
const BOTTOM = 1;

// Palettes kept from the old 2D renderer: soil, grass, stone, timber and wool all come from here.
const DIRT_PALETTE = ['#79553a', '#966c4a', '#b9855c', '#593d29'];
const GRAVEL_PALETTE = ['#8b847a', '#6f6a61', '#a49c8e'];
const STONE_PALETTE = ['#7f7f7f', '#747474', '#8f8f8f', '#686868'];
const GRASS_PALETTE = ['#5c7d3a', '#49672c', '#6f914a', '#3b5424'];
const COBBLE_PALETTE = ['#8b8b85', '#777771', '#9c9c95', '#666660'];
const WOOD_PALETTE = ['#75512c', '#634426', '#86603a', '#553a22'];
const PLANK_PALETTE = ['#a9814f', '#95703f', '#b98f5e', '#805d33'];
const LEAF_PALETTE = ['#3f6b2a', '#4f7d33', '#33581f', '#5f9440'];
const WHITE_WOOL = ['#e8e8e6', '#dcdcda', '#f2f2f0'];
const BLACK_WOOL = ['#2b2b2f', '#232327', '#35353a'];

/* --------------------------------------------------------------- textures */

function put(g, x, y, color) {
  g.fillStyle = color;
  g.fillRect(x, y, 1, 1);
}

function hash3(x, y, i) {
  let h = (x * 374761393 + y * 668265263 + i * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Broad blotches with a little per-pixel grain, so soil lumps instead of fizzing. */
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
function paintGrassSide(g, variant) {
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

/** The seen-from-above grass tile: the same green, with a few pale blades for grain. */
function paintGrassTop(g, variant) {
  const salt = 1201 + variant * 29;
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const n = clump(x, y, salt, 0.5);
      put(g, x, y, GRASS_PALETTE[n < 0.18 ? 2 : n < 0.5 ? 0 : n < 0.8 ? 1 : 3]);
    }
  }
  for (let i = 0; i < 9; i += 1) {
    const x = Math.floor(hash3(i, 0, salt + 7) * TEX);
    const y = Math.floor(hash3(i, 1, salt + 7) * TEX);
    put(g, x, y, '#8bb15d');
  }
}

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

function paintStone(g, variant) {
  const salt = 201 + variant * 13;
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const n = clump(x, y, salt, 0.5);
      put(g, x, y, STONE_PALETTE[n < 0.22 ? 2 : n < 0.5 ? 0 : n < 0.78 ? 1 : 3]);
    }
  }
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

function paintWoodBark(g, variant) {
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

/** A cut log end: dark bark rim around concentric growth rings. */
function paintWoodRings(g, variant) {
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const distance = Math.hypot(dx, dy);
      const ring = Math.sin(distance * 2.2 + variant * 1.7) * 0.5 + 0.5;
      let color = ring < 0.34 ? '#5c3f21' : ring < 0.68 ? '#75512c' : '#86603a';
      if (distance < 1.5) color = '#8a6238';
      if (distance > 6.9) color = '#4b331b';
      if (hash3(x, y, 1501 + variant) > 0.93) color = '#4b331b';
      put(g, x, y, color);
    }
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

/** Clear panes inside a pale frame, with a diagonal shine so glass reads as glass. */
function paintGlass(g) {
  g.clearRect(0, 0, TEX, TEX);
  g.fillStyle = 'rgba(196, 228, 240, 0.22)';
  g.fillRect(1, 1, TEX - 2, TEX - 2);
  g.fillStyle = 'rgba(228, 246, 252, 0.6)';
  g.fillRect(0, 0, TEX, 1);
  g.fillRect(0, TEX - 1, TEX, 1);
  g.fillRect(0, 0, 1, TEX);
  g.fillRect(TEX - 1, 0, 1, TEX);
  g.fillStyle = 'rgba(255, 255, 255, 0.72)';
  g.fillRect(3, 3, 6, 1);
  g.fillRect(3, 4, 1, 4);
  g.fillRect(11, 8, 3, 1);
  g.fillStyle = 'rgba(160, 205, 220, 0.55)';
  g.fillRect(3, 13, 1, 2);
  g.fillRect(12, 11, 1, 2);
}

function paintWool(g, palette, salt) {
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const n = hash3(x, y, salt);
      put(g, x, y, n < 0.2 ? palette[1] : n > 0.82 ? palette[2] : palette[0]);
    }
  }
  g.fillStyle = 'rgba(0, 0, 0, 0.10)';
  g.fillRect(0, 3, TEX, 1);
  g.fillRect(0, 11, TEX, 1);
  g.fillStyle = 'rgba(255, 255, 255, 0.09)';
  g.fillRect(6, 0, 1, TEX);
  g.fillRect(14, 0, 1, TEX);
}

function paintWoolWhite(g) {
  paintWool(g, WHITE_WOOL, 1901);
}

function paintWoolBlack(g) {
  paintWool(g, BLACK_WOOL, 1913);
}

function paintLeaves(g, variant) {
  const salt = 1701 + variant * 37;
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const n = clump(x, y, salt, 0.45);
      put(g, x, y, n < 0.22 ? '#2b4a1c' : LEAF_PALETTE[n < 0.5 ? 0 : n < 0.75 ? 1 : n < 0.9 ? 2 : 3]);
    }
  }
  // Dark gaps between leaf clumps, so a canopy looks loose rather than painted on.
  for (let i = 0; i < 6; i += 1) {
    const x = Math.floor(hash3(i, 0, salt + 13) * (TEX - 2));
    const y = Math.floor(hash3(i, 1, salt + 13) * (TEX - 2));
    g.fillStyle = '#243d17';
    g.fillRect(x, y, 2, 1);
  }
}

/** A terracotta pot with a stem and petals, on a transparent tile so the pot is its own shape. */
function paintPotSide(g) {
  g.clearRect(0, 0, TEX, TEX);
  g.fillStyle = '#a4553a';
  g.fillRect(4, 9, 8, 6);
  g.fillStyle = '#b96545';
  g.fillRect(3, 8, 10, 2);
  g.fillStyle = '#7a3c28';
  g.fillRect(5, 14, 6, 1);
  g.fillStyle = '#8a4630';
  g.fillRect(4, 9, 1, 6);
  g.fillRect(11, 9, 1, 6);
  g.fillStyle = '#3f6b2a';
  g.fillRect(7, 4, 2, 5);
  g.fillRect(5, 5, 2, 1);
  g.fillRect(10, 6, 2, 1);
  g.fillStyle = '#e05a6b';
  g.fillRect(4, 2, 3, 2);
  g.fillRect(9, 2, 3, 2);
  g.fillRect(7, 0, 2, 3);
  g.fillStyle = '#f0a6ae';
  put(g, 5, 3, '#f0a6ae');
  put(g, 10, 3, '#f0a6ae');
  put(g, 7, 1, '#f0a6ae');
}

function paintPotTop(g) {
  g.clearRect(0, 0, TEX, TEX);
  g.fillStyle = '#6b4126';
  g.fillRect(4, 5, 8, 7);
  g.fillStyle = '#8a5733';
  g.fillRect(4, 5, 8, 1);
  g.fillStyle = '#3f6b2a';
  g.fillRect(7, 3, 2, 3);
  g.fillStyle = '#e05a6b';
  g.fillRect(5, 1, 2, 2);
  g.fillRect(9, 1, 2, 2);
  g.fillStyle = '#f0a6ae';
  put(g, 5, 1, '#f0a6ae');
  put(g, 10, 1, '#f0a6ae');
}

function paintFor(kind, face) {
  switch (kind) {
    case GRASS:
      return face === TOP ? paintGrassTop : face === BOTTOM ? paintDirt : paintGrassSide;
    case DIRT:
      return paintDirt;
    case STONE:
      return paintStone;
    case COBBLE:
      return paintCobble;
    case GRAVEL:
      return paintGravel;
    case WOOD:
      return face === TOP || face === BOTTOM ? paintWoodRings : paintWoodBark;
    case PLANK:
      return paintPlank;
    case GLASS:
      return paintGlass;
    case WOOL_WHITE:
      return paintWoolWhite;
    case WOOL_BLACK:
      return paintWoolBlack;
    case LEAVES:
      return paintLeaves;
    case FLOWER_POT:
      return face === TOP ? paintPotTop : paintPotSide;
    default:
      return paintStone;
  }
}

/** How dark a face is painted once: full sun on top, dimmer sides, darkest underside. */
function brightnessFor(face) {
  if (face === TOP) return 1;
  if (face === BOTTOM) return 0.56;
  return 0.8;
}

/* ----------------------------------------------------------------- faces */

// Corners run top-left, top-right, bottom-right, bottom-left as seen from outside the block, with
// texture u across and v down. Normals point out of the block.
const FACES = [
  { n: [0, 1, 0], corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] }, // top
  { n: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] }, // bottom
  { n: [0, 0, -1], corners: [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]] }, // north
  { n: [0, 0, 1], corners: [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]] }, // south
  { n: [-1, 0, 0], corners: [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]] }, // west
  { n: [1, 0, 0], corners: [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]] }, // east
];

const UVS = [[0, 0], [TEX, 0], [TEX, TEX], [0, TEX]];
const NEAR = CAMERA.near;
const BOX_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  ctx.imageSmoothingEnabled = false;

  const textures = new Map();

  /** Paint (once) and cache a texture tile, with the face's brightness baked in. */
  function textureFor(kind, face, variant) {
    const key = (kind * 6 + face) * VARIANTS + variant;
    let texture = textures.get(key);
    if (texture) return texture;

    texture = document.createElement('canvas');
    texture.width = TEX;
    texture.height = TEX;
    const g = texture.getContext('2d');
    paintFor(kind, face)(g, variant);

    const brightness = brightnessFor(face);
    if (brightness < 1) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(0, 0, 0, ${1 - brightness})`;
      g.fillRect(0, 0, TEX, TEX);
      g.globalCompositeOperation = 'source-over';
    }

    textures.set(key, texture);
    return texture;
  }

  function variantAt(kind, x, y, z) {
    if (kind === GLASS || kind === FLOWER_POT || kind === WOOL_WHITE || kind === WOOL_BLACK) return 0;
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2246822519) ^ kind;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return Math.floor((((h ^ (h >>> 16)) >>> 0) / 4294967296) * VARIANTS) % VARIANTS;
  }

  function fogAt(dist2) {
    const distance = Math.sqrt(dist2);
    const t = clamp01((distance - RENDER.fogStart) / (RENDER.fogEnd - RENDER.fogStart));
    return t * t * (3 - 2 * t);
  }

  /* ---------------------------------------------------------- the sky */

  function drawSky() {
    const sky = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    sky.addColorStop(0, RENDER.skyTop);
    sky.addColorStop(0.62, RENDER.skyMid);
    sky.addColorStop(1, RENDER.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    const sunX = VIEW.width * 0.78;
    const sunY = VIEW.height * 0.17;
    const glow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 120);
    glow.addColorStop(0, 'rgba(255, 252, 226, 0.95)');
    glow.addColorStop(0.25, 'rgba(255, 244, 198, 0.45)');
    glow.addColorStop(1, 'rgba(255, 244, 198, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 120, sunY - 120, 240, 240);
    ctx.fillStyle = '#fffbe4';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ------------------------------------------------------ face drawing */

  /** Clip a camera-space polygon against the near plane, interpolating texture coordinates. */
  function clipNear(verts) {
    const out = [];
    for (let i = 0; i < verts.length; i += 1) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      const aIn = a.z >= NEAR;
      const bIn = b.z >= NEAR;
      if (aIn) out.push(a);
      if (aIn !== bIn) {
        const t = (NEAR - a.z) / (b.z - a.z);
        out.push({
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: NEAR,
          u: a.u + (b.u - a.u) * t,
          v: a.v + (b.v - a.v) * t,
        });
      }
    }
    return out;
  }

  /**
   * Map a texture triangle onto a screen triangle. The clip is grown a little around its centroid
   * so two triangles sharing a diagonal cannot show a hairline of background between them.
   */
  function drawTriangle(texture, a, b, c) {
    const du1 = b.u - a.u;
    const dv1 = b.v - a.v;
    const du2 = c.u - a.u;
    const dv2 = c.v - a.v;
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-9) return;

    const dx1 = b.x - a.x;
    const dy1 = b.y - a.y;
    const dx2 = c.x - a.x;
    const dy2 = c.y - a.y;
    const m11 = (dx1 * dv2 - dx2 * dv1) / det;
    const m21 = (du1 * dx2 - du2 * dx1) / det;
    const m12 = (dy1 * dv2 - dy2 * dv1) / det;
    const m22 = (du1 * dy2 - du2 * dy1) / det;
    const m31 = a.x - m11 * a.u - m21 * a.v;
    const m32 = a.y - m12 * a.u - m22 * a.v;

    const gx = (a.x + b.x + c.x) / 3;
    const gy = (a.y + b.y + c.y) / 3;
    const grow = (px, py) => {
      const dx = px - gx;
      const dy = py - gy;
      const length = Math.hypot(dx, dy) || 1;
      return [px + (dx / length) * 0.55, py + (dy / length) * 0.55];
    };
    const pa = grow(a.x, a.y);
    const pb = grow(b.x, b.y);
    const pc = grow(c.x, c.y);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pa[0], pa[1]);
    ctx.lineTo(pb[0], pb[1]);
    ctx.lineTo(pc[0], pc[1]);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(m11, m12, m21, m22, m31, m32);
    ctx.drawImage(texture, 0, 0);
    ctx.restore();
  }

  /** A quad that projects almost to a parallelogram only needs one transform, no clip. */
  function drawParallelogram(texture, p0, p1, p3) {
    const a = (p1.x - p0.x) / TEX;
    const c = (p3.x - p0.x) / TEX;
    const b = (p1.y - p0.y) / TEX;
    const d = (p3.y - p0.y) / TEX;
    ctx.save();
    ctx.setTransform(a, b, c, d, p0.x, p0.y);
    // A hair larger than the tile hides seams where two faces meet.
    ctx.drawImage(texture, -0.3, -0.3, TEX + 0.6, TEX + 0.6);
    ctx.restore();
  }

  /** Draw one block face, from its camera-space quad to textured screen triangles plus fog. */
  function drawFace(record, camera) {
    const face = FACES[record.f];
    const verts = [];
    for (let i = 0; i < 4; i += 1) {
      const corner = face.corners[i];
      const v = camera.toCamera(
        record.x + corner[0],
        record.y + corner[1],
        record.z + corner[2],
      );
      verts.push({ x: v.x, y: v.y, z: v.z, u: UVS[i][0], v: UVS[i][1] });
    }

    const poly = clipNear(verts);
    if (poly.length < 3) return;

    const halfW = VIEW.width / 2;
    const halfH = VIEW.height / 2;
    const focal = camera.focal;
    const points = poly.map((p) => ({
      x: halfW + (p.x * focal) / p.z,
      y: halfH - (p.y * focal) / p.z,
      u: p.u,
      v: p.v,
    }));

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (maxX < -2 || minX > VIEW.width + 2 || maxY < -2 || minY > VIEW.height + 2) return;

    const texture = textureFor(record.kind, record.f, variantAt(record.kind, record.x, record.y, record.z));

    if (points.length === 4) {
      const skewX = points[0].x + points[2].x - points[1].x - points[3].x;
      const skewY = points[0].y + points[2].y - points[1].y - points[3].y;
      if (skewX * skewX + skewY * skewY < 4) {
        drawParallelogram(texture, points[0], points[1], points[3]);
      } else {
        drawTriangle(texture, points[0], points[1], points[2]);
        drawTriangle(texture, points[0], points[2], points[3]);
      }
    } else {
      for (let i = 1; i + 1 < points.length; i += 1) drawTriangle(texture, points[0], points[i], points[i + 1]);
    }

    const fog = fogAt(record.dist2);
    if (fog > 0.004) {
      ctx.globalAlpha = fog;
      ctx.fillStyle = RENDER.fog;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  /* ------------------------------------------------------ face gathering */

  /** Every visible face within the render distance, furthest first. */
  function collectFaces(game) {
    const { world, camera } = game;
    const limit = RENDER.distance;
    const limit2 = limit * limit;
    const x0 = Math.max(0, Math.floor(camera.x - limit));
    const x1 = Math.min(world.width - 1, Math.floor(camera.x + limit));
    const z0 = Math.max(0, Math.floor(camera.z - limit));
    const z1 = Math.min(world.depth - 1, Math.floor(camera.z + limit));
    const tanH = VIEW.width / 2 / camera.focal;
    const tanV = VIEW.height / 2 / camera.focal;
    const faces = [];

    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        for (let y = 0; y < world.height; y += 1) {
          const kind = world.get(x, y, z);
          if (kind === AIR) continue;

          for (let f = 0; f < 6; f += 1) {
            const face = FACES[f];
            const n = face.n;
            if (world.opaque(x + n[0], y + n[1], z + n[2])) continue;

            const cx = x + 0.5 + n[0] * 0.5;
            const cy = y + 0.5 + n[1] * 0.5;
            const cz = z + 0.5 + n[2] * 0.5;
            const dx = camera.x - cx;
            const dy = camera.y - cy;
            const dz = camera.z - cz;
            // Only faces whose outward side the camera is on; the back of the block is never seen.
            if (dx * n[0] + dy * n[1] + dz * n[2] <= 0) continue;

            const dist2 = dx * dx + dy * dy + dz * dz;
            if (dist2 > limit2) continue;

            // Cheap frustum rejection from the face centre; the near plane is handled by clipping.
            const view = camera.toCamera(cx, cy, cz);
            if (view.z < -1.5) continue;
            if (view.z > 0.1) {
              const margin = view.z + 1.5;
              if (Math.abs(view.x) > margin * tanH || Math.abs(view.y) > margin * tanV) continue;
            }

            faces.push({ x, y, z, f, kind, dist2 });
          }
        }
      }
    }

    faces.sort((a, b) => b.dist2 - a.dist2);
    return faces;
  }

  /* ------------------------------------------------------------ overlay */

  function drawTargetBox(camera, hit) {
    const x0 = hit.x;
    const y0 = hit.y;
    const z0 = hit.z;
    const x1 = x0 + 1;
    const y1 = y0 + 1;
    const z1 = z0 + 1;
    const corners = [
      [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
      [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
    ];

    const paths = [];
    for (const [a, b] of BOX_EDGES) {
      const pa = corners[a];
      const pb = corners[b];
      let va = camera.toCamera(pa[0], pa[1], pa[2]);
      let vb = camera.toCamera(pb[0], pb[1], pb[2]);
      if (va.z < NEAR && vb.z < NEAR) continue;
      if (va.z < NEAR) {
        const t = (NEAR - va.z) / (vb.z - va.z);
        va = { x: va.x + (vb.x - va.x) * t, y: va.y + (vb.y - va.y) * t, z: NEAR };
      } else if (vb.z < NEAR) {
        const t = (NEAR - vb.z) / (va.z - vb.z);
        vb = { x: vb.x + (va.x - vb.x) * t, y: vb.y + (va.y - vb.y) * t, z: NEAR };
      }
      const ax = VIEW.width / 2 + (va.x * camera.focal) / va.z;
      const ay = VIEW.height / 2 - (va.y * camera.focal) / va.z;
      const bx = VIEW.width / 2 + (vb.x * camera.focal) / vb.z;
      const by = VIEW.height / 2 - (vb.y * camera.focal) / vb.z;
      paths.push([ax, ay, bx, by]);
    }
    if (paths.length === 0) return;

    for (const [width, color] of [[3.5, 'rgba(10, 12, 16, 0.55)'], [1.8, 'rgba(255, 255, 255, 0.9)']]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const [ax, ay, bx, by] of paths) {
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
    }
  }

  function drawCrosshair() {
    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2;
    for (const [width, color] of [[3.5, 'rgba(12, 16, 22, 0.55)'], [1.6, 'rgba(255, 255, 255, 0.92)']]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(cx - 9, cy);
      ctx.lineTo(cx - 3, cy);
      ctx.moveTo(cx + 3, cy);
      ctx.lineTo(cx + 9, cy);
      ctx.moveTo(cx, cy - 9);
      ctx.lineTo(cx, cy - 3);
      ctx.moveTo(cx, cy + 3);
      ctx.lineTo(cx, cy + 9);
      ctx.stroke();
    }
  }

  const HUD_MARGIN = 16;

  function fontFor(size) {
    return `bold ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  }

  function textWidth(text, size) {
    ctx.font = fontFor(size);
    return ctx.measureText(text).width;
  }

  /** Shrink a label until it fits `maxWidth`, so no HUD line can run off a wide or narrow screen. */
  function fittedSize(text, size, maxWidth, minSize = 8) {
    let fitted = size;
    while (fitted > minSize && textWidth(text, fitted) > maxWidth) fitted -= 1;
    return fitted;
  }

  function label(text, x, y, size, color, align = 'center') {
    ctx.font = fontFor(size);
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function labelFit(text, x, y, size, color, maxWidth, align = 'center', minSize = 8) {
    label(text, x, y, fittedSize(text, size, maxWidth, minSize), color, align);
  }

  /* ------------------------------------------------------------ runewright */

  /** One glowing ground ring around a mantle, projected point by point so it lies on the terrain. */
  function drawRing(camera, mantle, radius, color, width, alpha) {
    const segments = 36;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      const v = camera.toCamera(
        mantle.x + Math.cos(angle) * radius,
        mantle.y + 0.04,
        mantle.z + Math.sin(angle) * radius,
      );
      if (v.z < NEAR) {
        started = false;
        continue;
      }
      const px = VIEW.width / 2 + (v.x * camera.focal) / v.z;
      const py = VIEW.height / 2 - (v.y * camera.focal) / v.z;
      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function drawMantles(game) {
    if (!game.mantles) return;
    const camera = game.camera;
    const pulse = 0.5 + 0.5 * Math.sin(game.run.time * 2.4);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const mantle of game.mantles) {
      drawRing(camera, mantle, MANTLE.radius, '#63f5d6', 2.4, 0.32 + 0.28 * pulse);
      drawRing(camera, mantle, MANTLE.radius * 0.62, '#b78cff', 1.4, 0.2 + 0.16 * pulse);
    }
    ctx.restore();
  }

  /** Bright rune sparks: every magic dig and every popped GABEN leaves a noisy burst. */
  function drawParticles(game) {
    const camera = game.camera;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const particle of game.particles) {
      const v = camera.toCamera(particle.x, particle.y, particle.z);
      if (v.z < NEAR) continue;
      const px = VIEW.width / 2 + (v.x * camera.focal) / v.z;
      const py = VIEW.height / 2 - (v.y * camera.focal) / v.z;
      const size = Math.max(1, (camera.focal * PARTICLE.size) / v.z);
      ctx.globalAlpha = Math.min(1, Math.max(0, particle.life / particle.max) * 1.3);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** A GABEN: a small dark-violet cube with a violet halo and two bright eyes, closing in. */
  function drawGabens(game) {
    const camera = game.camera;
    ctx.save();
    for (const gaben of game.gabens.list) {
      const bob = Math.sin(gaben.phase) * 0.07;
      const v = camera.toCamera(gaben.x, gaben.y + bob, gaben.z);
      if (v.z < NEAR) continue;
      const px = VIEW.width / 2 + (v.x * camera.focal) / v.z;
      const py = VIEW.height / 2 - (v.y * camera.focal) / v.z;
      // GABEN.size is in blocks, so the creature keeps its size on screen at any distance.
      const size = Math.max(6, (camera.focal * GABEN.size) / v.z);
      const half = size / 2;

      // Violet halo first, in additive light so it glows against the dark cube.
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(px, py, size * 0.15, px, py, size * 1.85);
      glow.addColorStop(0, 'rgba(150, 110, 255, 0.55)');
      glow.addColorStop(0.55, 'rgba(110, 70, 210, 0.24)');
      glow.addColorStop(1, 'rgba(80, 40, 170, 0)');
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, size * 1.85, 0, Math.PI * 2);
      ctx.fill();

      // The body: a dark violet cube, lighter on top so its shape does not read as a flat hole.
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      const body = ctx.createLinearGradient(px - half, py - half, px + half, py + half);
      body.addColorStop(0, '#2b2145');
      body.addColorStop(0.55, '#191129');
      body.addColorStop(1, '#0c0814');
      ctx.fillStyle = body;
      ctx.fillRect(px - half, py - half, size, size);

      // A bright violet rim plus a soft outside bleed, so the silhouette always reads.
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(150, 110, 255, 0.28)';
      ctx.lineWidth = Math.max(2, size * 0.2);
      ctx.strokeRect(px - half, py - half, size, size);
      ctx.strokeStyle = 'rgba(196, 168, 255, 0.95)';
      ctx.lineWidth = Math.max(1, size * 0.055);
      ctx.strokeRect(px - half, py - half, size, size);

      // Two small, bright eyes: the one cue that says this is alive and looking at you.
      const eye = Math.max(1.5, size * 0.13);
      for (const side of [-1, 1]) {
        const ex = px + side * size * 0.17 - eye / 2;
        const ey = py - size * 0.06;
        const eyeGlow = ctx.createRadialGradient(ex + eye / 2, ey + eye / 2, 0, ex + eye / 2, ey + eye / 2, eye * 1.7);
        eyeGlow.addColorStop(0, 'rgba(235, 225, 255, 0.85)');
        eyeGlow.addColorStop(1, 'rgba(190, 160, 255, 0)');
        ctx.fillStyle = eyeGlow;
        ctx.beginPath();
        ctx.arc(ex + eye / 2, ey + eye / 2, eye * 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f4efff';
        ctx.fillRect(ex, ey, eye, eye);
      }
    }
    ctx.restore();
  }

  /** Two tangents for a face normal, so a seal can be laid flat on that face. */
  function faceBasis(n) {
    if (Math.abs(n[1]) > 0.5) return [[1, 0, 0], [0, 0, 1]];
    if (Math.abs(n[0]) > 0.5) return [[0, 0, 1], [0, 1, 0]];
    return [[1, 0, 0], [0, 1, 0]];
  }

  /** Rune seals: a glowing ring spreading on the face the spell touched, then fading away. */
  function drawMarks(game) {
    if (!game.marks || game.marks.length === 0) return;
    const camera = game.camera;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const mark of game.marks) {
      const t = 1 - mark.life / mark.max; // 0 at birth, 1 at death
      const radius = MARK.radius * (0.35 + 0.85 * t);
      const alpha = (1 - t) * 0.95;
      const basis = faceBasis([mark.nx, mark.ny, mark.nz]);
      const [u, w] = basis;
      const segments = 28;

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = mark.color;
      ctx.lineWidth = Math.max(1.2, MARK.width * (1 - 0.4 * t));
      ctx.beginPath();
      let drawing = false;
      for (let i = 0; i <= segments; i += 1) {
        const angle = (i / segments) * Math.PI * 2;
        const cos = Math.cos(angle) * radius;
        const sin = Math.sin(angle) * radius;
        const v = camera.toCamera(
          mark.x + u[0] * cos + w[0] * sin,
          mark.y + u[1] * cos + w[1] * sin,
          mark.z + u[2] * cos + w[2] * sin,
        );
        if (v.z < NEAR) {
          drawing = false;
          continue;
        }
        const sx = VIEW.width / 2 + (v.x * camera.focal) / v.z;
        const sy = VIEW.height / 2 - (v.y * camera.focal) / v.z;
        if (!drawing) {
          ctx.moveTo(sx, sy);
          drawing = true;
        } else {
          ctx.lineTo(sx, sy);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLightHud(game) {
    const magic = game.magic;
    const x = 18;
    const y = 24;
    const w = 196;
    const h = 16;

    ctx.fillStyle = 'rgba(6, 10, 16, 0.62)';
    ctx.fillRect(x - 8, y - 22, w + 16, 70);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 7.5, y - 21.5, w + 15, 69);

    label('CAHAYA', x, y - 9, 10, 'rgba(190, 230, 255, 0.75)', 'left');
    label(String(Math.ceil(magic.light)), x + w, y - 9, 11, '#e8fbff', 'right');

    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(x, y, w, h);
    const ratio = Math.max(0, Math.min(1, magic.light / MAGIC.lightMax));
    const bar = ctx.createLinearGradient(x, 0, x + w, 0);
    if (magic.dead) {
      bar.addColorStop(0, '#3a3f46');
      bar.addColorStop(1, '#5a626c');
    } else {
      bar.addColorStop(0, '#2ee6c4');
      bar.addColorStop(0.6, '#63f5d6');
      bar.addColorStop(1, ratio > 0.4 ? '#f2c14e' : '#ff6b5c');
    }
    ctx.fillStyle = bar;
    ctx.fillRect(x, y, w * ratio, h);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    const ey = y + h + 15;
    ctx.fillStyle = '#b78cff';
    ctx.beginPath();
    ctx.moveTo(x + 4, ey - 5);
    ctx.lineTo(x + 9, ey);
    ctx.lineTo(x + 4, ey + 5);
    ctx.lineTo(x - 1, ey);
    ctx.closePath();
    ctx.fill();
    label('ESENSI', x + 16, ey, 10, 'rgba(210, 190, 255, 0.8)', 'left');
    label(String(Math.floor(magic.essence)), x + w, ey, 13, '#e5d8ff', 'right');
  }

  /** The composed phrase, name by name, at the bottom of the screen with its light price. */
  function drawDraft(game) {
    const magic = game.magic;
    const cx = VIEW.width / 2;
    const baseY = VIEW.height - 118;
    const maxWidth = VIEW.width - HUD_MARGIN * 2;

    if (magic.messageTimer > 0) {
      labelFit(
        magic.message,
        cx,
        baseY - 30,
        13,
        magic.flash > 0 ? '#ff8a5c' : '#d8e6ff',
        maxWidth,
      );
    }

    if (magic.draft.length === 0) {
      labelFit(
        'Q BALIK   ⇧W KUKUH   E SULAP   R JADI   ·   klik untuk menutup ejaan',
        cx,
        baseY,
        11,
        'rgba(210, 230, 255, 0.42)',
        maxWidth,
      );
      return;
    }

    // Lay the rune row out at 13px, then shrink it step by step if the phrase would run off screen.
    let size = 13;
    let pad = 9;
    let gap = 30;
    let height = 24;
    let widths = [];
    let total = 0;
    for (;;) {
      ctx.font = fontFor(size);
      widths = magic.draft.map((name) => ctx.measureText(name).width + pad * 2);
      total = gap * (magic.draft.length - 1);
      for (const width of widths) total += width;
      if (total <= maxWidth || size <= 8) break;
      size -= 1;
      pad = Math.max(4, Math.round((9 * size) / 13));
      gap = Math.max(14, Math.round((30 * size) / 13));
      height = Math.max(18, Math.round((24 * size) / 13));
    }

    let x = Math.max(HUD_MARGIN, cx - total / 2);
    for (let i = 0; i < magic.draft.length; i += 1) {
      const name = magic.draft[i];
      const width = widths[i];
      const color = RUNE_COLOR[name] || '#ffffff';
      ctx.fillStyle = 'rgba(8, 12, 20, 0.82)';
      ctx.fillRect(x, baseY - height / 2, width, height);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.75, baseY - height / 2 + 0.75, width - 1.5, height - 1.5);
      labelFit(name, x + width / 2, baseY, size, color, width - 6);
      x += width;
      if (i < magic.draft.length - 1) {
        label('→', x + gap / 2, baseY, Math.max(10, size + 1), 'rgba(255, 255, 255, 0.45)');
        x += gap;
      }
    }

    labelFit(
      `− ${magic.draft.length * MAGIC.runeCost} CAHAYA`,
      cx,
      baseY + height / 2 + 12,
      10,
      'rgba(190, 230, 255, 0.6)',
      maxWidth,
    );
  }

  /** CAHAYA 0: the view is completely black, no HUD and no aim, only a clear wait message. */
  function drawBlackout(game) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    const pulse = 0.62 + 0.12 * Math.sin(game.run.time * 1.6);
    ctx.globalAlpha = pulse;
    label('GELAP TOTAL', VIEW.width / 2, VIEW.height / 2 - 18, 28, '#8fb4d6');
    label('CAHAYA HABIS', VIEW.width / 2, VIEW.height / 2 + 16, 13, '#6f8fae');
    ctx.globalAlpha = pulse * 0.75;
    label('diam dan tunggu cahaya kembali', VIEW.width / 2, VIEW.height / 2 + 42, 12, '#5c7896');
    ctx.globalAlpha = 1;

    // A thin meter of what is creeping back, so the wait has a visible end.
    const width = 180;
    const ratio = Math.max(0, Math.min(1, game.magic.light / MAGIC.reviveAt));
    if (ratio > 0) {
      ctx.fillStyle = 'rgba(120, 160, 200, 0.9)';
      ctx.fillRect(VIEW.width / 2 - width / 2, VIEW.height / 2 + 66, width * ratio, 2);
      ctx.strokeStyle = 'rgba(120, 160, 200, 0.28)';
      ctx.strokeRect(VIEW.width / 2 - width / 2, VIEW.height / 2 + 66, width, 2);
    }
  }

  function drawHotbar(game) {
    const slots = game.run.slots;
    const maxWidth = VIEW.width - HUD_MARGIN * 2;
    const baseSize = 48;
    const baseGap = 6;
    const baseWidth = slots.length * baseSize + (slots.length - 1) * baseGap;
    const scale = Math.min(1, maxWidth / baseWidth);
    const size = Math.max(28, Math.floor(baseSize * scale));
    const gap = Math.max(2, Math.floor(baseGap * scale));
    const width = slots.length * size + (slots.length - 1) * gap;
    const x0 = Math.round((VIEW.width - width) / 2);
    const y = VIEW.height - size - 14;

    for (let i = 0; i < slots.length; i += 1) {
      const x = x0 + i * (size + gap);
      const selected = i === game.run.selected;
      ctx.fillStyle = selected ? 'rgba(28, 22, 12, 0.92)' : 'rgba(8, 12, 18, 0.72)';
      ctx.fillRect(x, y, size, size);
      ctx.strokeStyle = selected ? '#f2c14e' : 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);

      const stack = slots[i];
      if (stack.kind !== AIR && stack.count > 0) {
        const pad = Math.max(4, Math.round((7 * size) / 48));
        ctx.drawImage(textureFor(stack.kind, 2, 0), x + pad, y + pad, size - pad * 2, size - pad * 2);
        label(String(stack.count), x + size - 5, y + size - 9, 11, 'rgba(10, 8, 6, 0.85)', 'right');
        label(String(stack.count), x + size - 6, y + size - 10, 11, '#f4f0e6', 'right');
      }
      label(String(i + 1), x + 5, y + 9, 9, 'rgba(255, 255, 255, 0.42)', 'left');
    }

    const stack = slots[game.run.selected];
    const name = stack && stack.kind !== AIR ? BLOCK_NAME[stack.kind] : 'Pocket empty';
    labelFit(name, VIEW.width / 2, y - 14, 13, 'rgba(255, 255, 255, 0.88)', maxWidth);
  }

  /** The click-to-enter card: controls, title and a reminder that the pointer is free. */
  function drawIntro() {
    ctx.fillStyle = 'rgba(6, 10, 18, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2;
    ctx.fillStyle = 'rgba(7, 12, 20, 0.72)';
    ctx.fillRect(cx - 300, cy - 150, 600, 300);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 299.5, cy - 149.5, 599, 299);

    label('VEINLIGHT', cx, cy - 104, 54, '#f2c14e');
    label('A runewright voxel mine: spell the stone, spend the light.', cx, cy - 54, 16, '#d8dce8');
    label('WASD walk   Space jump   Mouse look   1-5 pick a stack', cx, cy - 12, 14, '#9fb0c6');
    label('Runes: Q BALIK   ⇧W KUKUH   E SULAP   R JADI', cx, cy + 14, 14, '#9fb0c6');
    label('Compose 1-3 runes, then left click to dig or right click to build', cx, cy + 40, 13, '#7f93ab');
    label('Click to enter the mine', cx, cy + 92, 17, '#63f5d6');
  }

  function draw(game, showHud) {
    const camera = game.camera;
    drawSky();
    const faces = collectFaces(game);
    for (const record of faces) drawFace(record, camera);

    drawMantles(game);
    drawMarks(game);
    drawGabens(game);
    drawParticles(game);

    if (!showHud) {
      drawIntro();
      return;
    }
    if (game.magic.dead) {
      drawBlackout(game);
      return;
    }
    if (game.run.target) drawTargetBox(camera, game.run.target);
    drawCrosshair();
    drawHotbar(game);
    drawLightHud(game);
    drawDraft(game);
  }

  return { draw };
}
