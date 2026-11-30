// The canvas painter. The world is a pile of cubes, so every frame the renderer asks a narrow
// question: which faces can this camera possibly see? A face is worth drawing only when its
// neighbour is see-through, when the camera stands on its outward side, and when it is inside the
// draw radius. Those faces are collected, sorted far to near, clipped at the near plane projected
// through the camera basis, and painted as two textured triangles each. A distance haze blends the
// far ones into the sky, and a flat-colour undercoat keeps triangle seams from showing.
//
// On top of the world sit the spell effects (mantle rings, rune seals, sparks, GABEN), then the
// interface: target outline, crosshair, pocket bar, CAHAYA/ESENSI meters, the open phrase, and the
// two full-screen states — the title card and the blackout that waits for light.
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

// One texture tile is 16 x 16 pixels, and each block type has a few deterministic variants so a
// field of grass does not repeat the same speckle pattern. UVs run in texture pixels, which keeps
// the affine transform below in the same units as the source image.
const TILE = 16;
const VARIANTS = 4;

const TOP = 0;
const BOTTOM = 1;

// Faces in a fixed order: top, bottom, north (-Z), south (+Z), west (-X), east (+X). Corners run
// around the quad so the UV square maps to the face without mirroring. The normal is also the
// neighbour offset used for hidden-face rejection.
const FACES = [
  { n: [0, 1, 0], quad: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] },
  { n: [0, -1, 0], quad: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, -1], quad: [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]] },
  { n: [0, 0, 1], quad: [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]] },
  { n: [-1, 0, 0], quad: [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]] },
  { n: [1, 0, 0], quad: [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]] },
];

const CORNERS_UV = [[0, 0], [TILE, 0], [TILE, TILE], [0, TILE]];

// How much light each face direction appears to receive: the sun is high and a little to the east,
// so tops are brightest, bottoms darkest, and the four sides sit between them.
const FACE_SHADE = [1, 0.56, 0.82, 0.78, 0.72, 0.88];

const EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

// Base colours, before the face shading and texture pattern are applied.
const PALETTE = {
  [GRASS]: '#5c7d3a',
  [DIRT]: '#8b6340',
  [STONE]: '#7a7a7a',
  [COBBLE]: '#858580',
  [GRAVEL]: '#8a837a',
  [WOOD]: '#6e4a26',
  [PLANK]: '#a37a4a',
  [GLASS]: '#c4e4f0',
  [WOOL_WHITE]: '#e6e6e4',
  [WOOL_BLACK]: '#2a2a2e',
  [LEAVES]: '#4a7a30',
  [FLOWER_POT]: '#a4553a',
};

const NEAR = CAMERA.near;
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

/** Mix a hex colour toward black by `factor` (0 = black, 1 = untouched). */
function shadeHex(hex, factor) {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = Math.round(((value >> 16) & 255) * factor);
  const g = Math.round(((value >> 8) & 255) * factor);
  const b = Math.round((value & 255) * factor);
  return `rgb(${r},${g},${b})`;
}

/** Smooth distance haze, zero until fogStart and complete at fogEnd. */
function hazeAt(dist2) {
  const t = clamp01((Math.sqrt(dist2) - RENDER.fogStart) / (RENDER.fogEnd - RENDER.fogStart));
  return t * t * (3 - 2 * t);
}

/** Pick a stable texture variant from the block position, so a seed always paints the same world. */
function variantAt(kind, x, y, z) {
  // Glass, pots and wool are deliberately uniform: a repeat would read as noise in a pane or a
  // stripe. Every other material gets four variants spread by a position hash.
  if (kind === GLASS || kind === FLOWER_POT || kind === WOOL_WHITE || kind === WOOL_BLACK) return 0;
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x85ebca6b) ^ Math.imul(z, 0xc2b2ae35) ^ kind;
  h ^= h >>> 15;
  h = Math.imul(h, 0x9e3779b1);
  h ^= h >>> 13;
  return ((h >>> 0) % VARIANTS);
}

/** A tiny deterministic random in [0, 1) for texture speckles. */
function texRand(i, salt, seed) {
  let h = Math.imul(i + 1, 0x45d9f3b) ^ Math.imul(salt + 1, 0x119de1f3) ^ Math.imul(seed + 1, 0x27d4eb2d);
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  ctx.imageSmoothingEnabled = false;

  const textures = new Map();

  /* ---------------------------------------------------------------- textures */

  /**
   * Draw one 16 x 16 material tile. Patterns are built from integer rectangles so the pixels stay
   * crisp when the face is magnified on screen. `face` only affects the final shade, `variant`
   * shifts the speckle seed.
   */
  function paintTile(g, kind, face, variant) {
    const base = PALETTE[kind] || '#888888';
    const seed = kind * 131 + variant * 17 + face * 7;
    g.fillStyle = base;
    g.fillRect(0, 0, TILE, TILE);

    if (kind === GRASS) {
      // Short blades and a few dry flecks over the green.
      for (let i = 0; i < 15; i += 1) {
        const x = Math.floor(texRand(i, 1, seed) * TILE);
        const y = Math.floor(texRand(i, 2, seed) * TILE);
        g.fillStyle = i % 3 === 0 ? 'rgba(210,230,130,0.20)' : 'rgba(28,56,18,0.32)';
        g.fillRect(x, y, 1, 1 + (i % 2));
      }
      for (let i = 0; i < 5; i += 1) {
        const x = Math.floor(texRand(i, 9, seed) * TILE);
        const y = Math.floor(texRand(i, 10, seed) * TILE);
        g.fillStyle = 'rgba(180,200,110,0.18)';
        g.fillRect(x, y, 1, 1);
      }
    } else if (kind === DIRT) {
      // Packed earth: dark pits and a few pale crumbs.
      for (let i = 0; i < 18; i += 1) {
        const x = Math.floor(texRand(i, 3, seed) * TILE);
        const y = Math.floor(texRand(i, 4, seed) * TILE);
        g.fillStyle = i % 2 === 0 ? 'rgba(48,28,12,0.34)' : 'rgba(225,185,135,0.18)';
        g.fillRect(x, y, 1, 1);
      }
      g.fillStyle = 'rgba(40,24,10,0.25)';
      g.fillRect(3, 11, 2, 1);
      g.fillRect(12, 4, 1, 2);
    } else if (kind === STONE) {
      // A couple of dark fractures and a lighter face.
      g.fillStyle = 'rgba(40,40,44,0.30)';
      g.fillRect(2, 3, 4, 1);
      g.fillRect(5, 4, 1, 4);
      g.fillRect(9, 10, 5, 1);
      g.fillStyle = 'rgba(220,220,225,0.14)';
      g.fillRect(3, 2, 3, 1);
      g.fillRect(10, 9, 3, 1);
      for (let i = 0; i < 10; i += 1) {
        g.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.09)';
        g.fillRect(Math.floor(texRand(i, 5, seed) * TILE), Math.floor(texRand(i, 6, seed) * TILE), 1, 1);
      }
    } else if (kind === COBBLE) {
      // Stones separated by mortar: four blocks in two staggered rows.
      g.fillStyle = shadeHex(base, 0.62);
      g.fillRect(0, 0, TILE, TILE);
      const stones = [
        [1, 1, 6, 6], [9, 1, 6, 6], [1, 9, 7, 6], [10, 9, 5, 6],
      ];
      for (let i = 0; i < stones.length; i += 1) {
        const [x, y, w, h] = stones[i];
        g.fillStyle = i % 2 === 0 ? shadeHex(base, 1.06) : base;
        g.fillRect(x, y, w, h);
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.fillRect(x, y, w, 1);
        g.fillStyle = 'rgba(0,0,0,0.16)';
        g.fillRect(x, y + h - 1, w, 1);
      }
    } else if (kind === GRAVEL) {
      // Loose pebbles of mixed warmth.
      for (let i = 0; i < 22; i += 1) {
        const x = Math.floor(texRand(i, 7, seed) * (TILE - 1));
        const y = Math.floor(texRand(i, 8, seed) * (TILE - 1));
        const tone = texRand(i, 9, seed);
        g.fillStyle = tone > 0.66
          ? 'rgba(220,210,195,0.28)'
          : tone > 0.33 ? 'rgba(70,60,50,0.30)' : 'rgba(150,135,115,0.30)';
        g.fillRect(x, y, 1 + (i % 2), 1);
      }
    } else if (kind === WOOD) {
      // Vertical grain with two knots.
      for (let x = 1; x < TILE; x += 3) {
        g.fillStyle = 'rgba(45,26,10,0.32)';
        g.fillRect(x, 0, 1, TILE);
        g.fillStyle = 'rgba(230,185,130,0.10)';
        g.fillRect(x + 1, 0, 1, TILE);
      }
      g.fillStyle = 'rgba(38,20,8,0.5)';
      g.fillRect(4 + variant, 5, 2, 2);
      g.fillRect(11 - (variant % 2), 11, 2, 1);
    } else if (kind === PLANK) {
      // Four boards with seams and staggered butt joints.
      g.fillStyle = 'rgba(60,34,14,0.34)';
      for (let y = 0; y < TILE; y += 5) g.fillRect(0, y, TILE, 1);
      g.fillStyle = 'rgba(255,225,180,0.10)';
      for (let y = 1; y < TILE; y += 5) g.fillRect(0, y, TILE, 1);
      g.fillStyle = 'rgba(55,30,12,0.40)';
      g.fillRect(4 + variant * 2, 1, 1, 4);
      g.fillRect(11 - variant, 6, 1, 4);
      g.fillRect(7, 11, 1, 4);
      for (let i = 0; i < 8; i += 1) {
        g.fillStyle = 'rgba(80,45,18,0.18)';
        g.fillRect(Math.floor(texRand(i, 11, seed) * TILE), Math.floor(texRand(i, 12, seed) * TILE), 2, 1);
      }
    } else if (kind === GLASS) {
      // A pale pane with a highlight along one diagonal and a thin frame.
      g.fillStyle = 'rgba(255,255,255,0.28)';
      g.fillRect(0, 0, TILE, 1);
      g.fillRect(0, 0, 1, TILE);
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.fillRect(3, 10, 1, 1);
      g.fillRect(4, 9, 1, 1);
      g.fillRect(5, 8, 2, 1);
      g.fillRect(11, 3, 1, 1);
      g.fillRect(12, 4, 1, 1);
      g.fillStyle = 'rgba(120,170,195,0.30)';
      g.fillRect(0, TILE - 1, TILE, 1);
      g.fillRect(TILE - 1, 0, 1, TILE);
    } else if (kind === WOOL_WHITE || kind === WOOL_BLACK) {
      // Plain weave: alternating two-pixel threads.
      const woven = kind === WOOL_WHITE ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.11)';
      const raised = kind === WOOL_WHITE ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.06)';
      for (let y = 0; y < TILE; y += 2) {
        for (let x = 0; x < TILE; x += 2) {
          g.fillStyle = (x + y) % 4 === 0 ? woven : raised;
          g.fillRect(x, y, 1, 1);
        }
      }
    } else if (kind === LEAVES) {
      // Clumped foliage rather than a flat green square.
      for (let i = 0; i < 16; i += 1) {
        const x = Math.floor(texRand(i, 13, seed) * (TILE - 2));
        const y = Math.floor(texRand(i, 14, seed) * (TILE - 1));
        g.fillStyle = i % 3 === 0 ? 'rgba(28,58,16,0.45)' : 'rgba(150,200,90,0.18)';
        g.fillRect(x, y, 2, 1);
      }
      g.fillStyle = 'rgba(18,38,10,0.28)';
      g.fillRect(5, 7, 1, 3);
      g.fillRect(10, 3, 1, 2);
    } else if (kind === FLOWER_POT) {
      // Terracotta with a pale rim and a band of dark soil at the mouth.
      g.fillStyle = shadeHex(base, 1.18);
      g.fillRect(0, 0, TILE, 3);
      g.fillStyle = 'rgba(60,34,20,0.55)';
      g.fillRect(0, 3, TILE, 3);
      g.fillStyle = shadeHex(base, 0.82);
      g.fillRect(0, 12, TILE, 4);
      g.fillStyle = 'rgba(255,210,170,0.16)';
      g.fillRect(0, 2, TILE, 1);
      g.fillStyle = 'rgba(40,18,10,0.28)';
      for (let x = 2; x < TILE; x += 4) g.fillRect(x, 8, 1, 3);
    } else {
      for (let i = 0; i < 8; i += 1) {
        g.fillStyle = 'rgba(0,0,0,0.12)';
        g.fillRect(Math.floor(texRand(i, 15, seed) * TILE), Math.floor(texRand(i, 16, seed) * TILE), 1, 1);
      }
    }

    // Bake the face's light into its own tile, so every draw of it is just a blit.
    const shade = FACE_SHADE[face] ?? 0.8;
    if (shade < 1) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(0,0,0,${(1 - shade).toFixed(3)})`;
      g.fillRect(0, 0, TILE, TILE);
      g.globalCompositeOperation = 'source-over';
    }
  }

  /** The cached texture for one block type, face and variant. */
  function textureFor(kind, face, variant) {
    const key = (kind * 6 + face) * VARIANTS + variant;
    let tile = textures.get(key);
    if (tile) return tile;

    tile = document.createElement('canvas');
    tile.width = TILE;
    tile.height = TILE;
    paintTile(tile.getContext('2d'), kind, face, variant);
    textures.set(key, tile);
    return tile;
  }

  /* -------------------------------------------------------------- projection */

  /**
   * Clip a camera-space polygon against the near plane. Vertices that cross it are cut at the
   * plane, interpolating position and UV so the texture does not slide.
   */
  function clipNear(verts) {
    const out = [];
    for (let i = 0; i < verts.length; i += 1) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      const aInside = a.z >= NEAR;
      const bInside = b.z >= NEAR;

      if (aInside) out.push(a);
      if (aInside !== bInside) {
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

  /** Paint one textured triangle. Canvas clips the shape; the transform maps texture to screen. */
  function textureTriangle(texture, a, b, c) {
    const du1 = b.u - a.u;
    const dv1 = b.v - a.v;
    const du2 = c.u - a.u;
    const dv2 = c.v - a.v;
    const uvArea = du1 * dv2 - du2 * dv1;
    if (Math.abs(uvArea) < 1e-9) return;

    const dx1 = b.x - a.x;
    const dy1 = b.y - a.y;
    const dx2 = c.x - a.x;
    const dy2 = c.y - a.y;

    // Screen = M * UV + offset. Solve M and the offset from the three correspondences above.
    const m11 = (dx1 * dv2 - dx2 * dv1) / uvArea;
    const m21 = (du1 * dx2 - du2 * dx1) / uvArea;
    const m12 = (dy1 * dv2 - dy2 * dv1) / uvArea;
    const m22 = (du1 * dy2 - du2 * dy1) / uvArea;
    const tx = a.x - m11 * a.u - m21 * a.v;
    const ty = a.y - m12 * a.u - m22 * a.v;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(m11, m12, m21, m22, tx, ty);
    ctx.drawImage(texture, 0, 0);
    ctx.restore();
  }

  /** Fill a projected polygon with the face's shaded base colour. */
  function undercoat(points, kind, face) {
    const base = PALETTE[kind] || '#888888';
    ctx.fillStyle = shadeHex(base, FACE_SHADE[face] ?? 0.8);
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.fill();
  }

  /** Project one cube face and paint it, or return early if it is off-screen or behind the eye. */
  function paintFace(record, camera) {
    const face = FACES[record.f];
    const verts = [];

    for (let i = 0; i < 4; i += 1) {
      const corner = face.quad[i];
      const v = camera.toCamera(
        record.x + corner[0],
        record.y + corner[1],
        record.z + corner[2],
      );
      verts.push({ x: v.x, y: v.y, z: v.z, u: CORNERS_UV[i][0], v: CORNERS_UV[i][1] });
    }

    const clipped = clipNear(verts);
    if (clipped.length < 3) return;

    const halfW = VIEW.width / 2;
    const halfH = VIEW.height / 2;
    const focal = camera.focal;
    const points = clipped.map((p) => ({
      x: halfW + (p.x * focal) / p.z,
      y: halfH - (p.y * focal) / p.z,
      u: p.u,
      v: p.v,
    }));

    // Bounding-box rejection before touching the texture cache.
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

    // The flat undercoat closes the hairline seams that antialiasing leaves between the two
    // triangles, so the sky cannot shine through the middle of a cube face.
    undercoat(points, record.kind, record.f);

    const texture = textureFor(
      record.kind,
      record.f,
      variantAt(record.kind, record.x, record.y, record.z),
    );

    if (points.length === 4) {
      textureTriangle(texture, points[0], points[1], points[2]);
      textureTriangle(texture, points[0], points[2], points[3]);
    } else {
      for (let i = 1; i + 1 < points.length; i += 1) {
        textureTriangle(texture, points[0], points[i], points[i + 1]);
      }
    }

    // Distance haze: the same polygon, filled with the fog colour at increasing opacity.
    const haze = hazeAt(record.dist2);
    if (haze > 0.004) {
      ctx.globalAlpha = haze;
      ctx.fillStyle = RENDER.fog;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  /**
   * Walk the columns around the camera and keep every face that survives all three tests:
   * a see-through neighbour, an outward side facing the camera, and a distance inside the radius.
   * Sorting the result back-to-front is what makes the painter's algorithm work without a z-buffer.
   */
  function gatherFaces(game) {
    const { world, camera } = game;
    const reach = RENDER.distance;
    const reach2 = reach * reach;

    const x0 = Math.max(0, Math.floor(camera.x - reach));
    const x1 = Math.min(world.width - 1, Math.floor(camera.x + reach));
    const z0 = Math.max(0, Math.floor(camera.z - reach));
    const z1 = Math.min(world.depth - 1, Math.floor(camera.z + reach));

    const faces = [];
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        for (let y = 0; y < world.height; y += 1) {
          const kind = world.get(x, y, z);
          if (kind === AIR) continue;

          for (let f = 0; f < FACES.length; f += 1) {
            const n = FACES[f].n;
            if (world.opaque(x + n[0], y + n[1], z + n[2])) continue;

            // Face centre, pushed half a cell out along its normal.
            const cx = x + 0.5 + n[0] * 0.5;
            const cy = y + 0.5 + n[1] * 0.5;
            const cz = z + 0.5 + n[2] * 0.5;
            const dx = camera.x - cx;
            const dy = camera.y - cy;
            const dz = camera.z - cz;

            if (dx * n[0] + dy * n[1] + dz * n[2] <= 0) continue;

            const dist2 = dx * dx + dy * dy + dz * dz;
            if (dist2 > reach2) continue;

            faces.push({ x, y, z, f, kind, dist2 });
          }
        }
      }
    }

    faces.sort((a, b) => b.dist2 - a.dist2);
    return faces;
  }

  /* -------------------------------------------------------------------- sky */

  function paintSky() {
    const sky = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    sky.addColorStop(0, RENDER.skyTop);
    sky.addColorStop(0.62, RENDER.skyMid);
    sky.addColorStop(1, RENDER.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    const sunX = VIEW.width * 0.78;
    const sunY = VIEW.height * 0.17;
    const glow = ctx.createRadialGradient(sunX, sunY, 5, sunX, sunY, 128);
    glow.addColorStop(0, 'rgba(255, 252, 226, 0.95)');
    glow.addColorStop(0.24, 'rgba(255, 244, 198, 0.42)');
    glow.addColorStop(1, 'rgba(255, 244, 198, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 128, sunY - 128, 256, 256);

    ctx.fillStyle = '#fffbe4';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ----------------------------------------------------------------- effects */

  /**
   * Draw a horizontal ring in world space. Segments behind the near plane break the path and the
   * next visible segment starts a fresh one, so nothing is drawn across the eye.
   */
  function paintGroundRing(camera, cx, cy, cz, radius, color, width, alpha) {
    const segments = 36;
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i <= segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      const v = camera.toCamera(
        cx + Math.cos(angle) * radius,
        cy,
        cz + Math.sin(angle) * radius,
      );
      if (v.z < NEAR) {
        drawing = false;
        continue;
      }
      const px = VIEW.width / 2 + (v.x * camera.focal) / v.z;
      const py = VIEW.height / 2 - (v.y * camera.focal) / v.z;
      if (!drawing) {
        ctx.moveTo(px, py);
        drawing = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function paintMantles(game) {
    if (!game.mantles) return;
    const pulse = 0.5 + 0.5 * Math.sin(game.run.time * 2.4);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const ring of game.mantles) {
      paintGroundRing(
        game.camera,
        ring.x,
        ring.y + 0.04,
        ring.z,
        MANTLE.radius,
        '#63f5d6',
        2.4,
        0.32 + 0.28 * pulse,
      );
      paintGroundRing(
        game.camera,
        ring.x,
        ring.y + 0.04,
        ring.z,
        MANTLE.radius * 0.62,
        '#b78cff',
        1.4,
        0.2 + 0.16 * pulse,
      );
    }
    ctx.restore();
  }

  /**
   * A rune seal is a ring lying on the face it touched. The face normal picks two tangent axes,
   * and the circle is sampled in those tangents so it looks painted on the surface.
   */
  function paintMarks(game) {
    if (!game.marks || game.marks.length === 0) return;
    const camera = game.camera;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const mark of game.marks) {
      const t = 1 - mark.life / mark.max;
      const radius = MARK.radius * (0.35 + 0.85 * t);
      const alpha = (1 - t) * 0.95;

      let ux = 1, uy = 0, uz = 0;
      let wx = 0, wy = 0, wz = 1;
      const nx = mark.nx;
      const ny = mark.ny;
      if (Math.abs(ny) > 0.5) {
        ux = 1; uy = 0; uz = 0;
        wx = 0; wy = 0; wz = 1;
      } else if (Math.abs(nx) > 0.5) {
        ux = 0; uy = 0; uz = 1;
        wx = 0; wy = 1; wz = 0;
      } else {
        ux = 1; uy = 0; uz = 0;
        wx = 0; wy = 1; wz = 0;
      }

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
          mark.x + ux * cos + wx * sin,
          mark.y + uy * cos + wy * sin,
          mark.z + uz * cos + wz * sin,
        );
        if (v.z < NEAR) {
          drawing = false;
          continue;
        }
        const px = VIEW.width / 2 + (v.x * camera.focal) / v.z;
        const py = VIEW.height / 2 - (v.y * camera.focal) / v.z;
        if (!drawing) {
          ctx.moveTo(px, py);
          drawing = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function paintParticles(game) {
    const camera = game.camera;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const particle of game.particles) {
      const v = camera.toCamera(particle.x, particle.y, particle.z);
      if (v.z < NEAR) continue;
      const px = VIEW.width / 2 + (v.x * camera.focal) / v.z;
      const py = VIEW.height / 2 - (v.y * camera.focal) / v.z;
      const size = Math.max(1, (camera.focal * PARTICLE.size) / v.z);
      ctx.globalAlpha = Math.min(1, clamp01(particle.life / particle.max) * 1.3);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** A GABEN: violet halo, dark body, bright eyes, bobbing slightly on its phase. */
  function paintGabens(game) {
    const camera = game.camera;
    ctx.save();
    for (const gaben of game.gabens.list) {
      const bob = Math.sin(gaben.phase) * 0.07;
      const v = camera.toCamera(gaben.x, gaben.y + bob, gaben.z);
      if (v.z < NEAR) continue;

      const px = VIEW.width / 2 + (v.x * camera.focal) / v.z;
      const py = VIEW.height / 2 - (v.y * camera.focal) / v.z;
      const size = Math.max(6, (camera.focal * GABEN.size) / v.z);
      const half = size / 2;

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
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      const body = ctx.createLinearGradient(px - half, py - half, px + half, py + half);
      body.addColorStop(0, '#2b2145');
      body.addColorStop(0.55, '#191129');
      body.addColorStop(1, '#0c0814');
      ctx.fillStyle = body;
      ctx.fillRect(px - half, py - half, size, size);

      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(196, 168, 255, 0.95)';
      ctx.lineWidth = Math.max(1, size * 0.055);
      ctx.strokeRect(px - half, py - half, size, size);

      const eye = Math.max(1.5, size * 0.13);
      for (const side of [-1, 1]) {
        const ex = px + side * size * 0.17 - eye / 2;
        const ey = py - size * 0.06;
        ctx.fillStyle = '#f4efff';
        ctx.fillRect(ex, ey, eye, eye);
      }
    }
    ctx.restore();
  }

  /* --------------------------------------------------------------------- HUD */

  function setFont(size) {
    ctx.font = `bold ${size}px ${MONO}`;
  }

  function text(value, x, y, size, color, align = 'center') {
    setFont(size);
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }

  function fitText(value, x, y, size, color, maxWidth, align = 'center', minSize = 8) {
    let fitted = size;
    setFont(fitted);
    while (fitted > minSize && ctx.measureText(value).width > maxWidth) {
      fitted -= 1;
      setFont(fitted);
    }
    text(value, x, y, fitted, color, align);
  }

  /** The cube under the crosshair: twelve near-clipped edges, dark under light. */
  function paintTargetBox(camera, hit) {
    const corners = [
      [hit.x, hit.y, hit.z], [hit.x + 1, hit.y, hit.z],
      [hit.x + 1, hit.y, hit.z + 1], [hit.x, hit.y, hit.z + 1],
      [hit.x, hit.y + 1, hit.z], [hit.x + 1, hit.y + 1, hit.z],
      [hit.x + 1, hit.y + 1, hit.z + 1], [hit.x, hit.y + 1, hit.z + 1],
    ];
    const segments = [];

    for (const [from, to] of EDGES) {
      let a = camera.toCamera(...corners[from]);
      let b = camera.toCamera(...corners[to]);
      if (a.z < NEAR && b.z < NEAR) continue;

      if (a.z < NEAR) {
        const t = (NEAR - a.z) / (b.z - a.z);
        a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR };
      } else if (b.z < NEAR) {
        const t = (NEAR - b.z) / (a.z - b.z);
        b = { x: b.x + (a.x - b.x) * t, y: b.y + (a.y - b.y) * t, z: NEAR };
      }

      segments.push([
        VIEW.width / 2 + (a.x * camera.focal) / a.z,
        VIEW.height / 2 - (a.y * camera.focal) / a.z,
        VIEW.width / 2 + (b.x * camera.focal) / b.z,
        VIEW.height / 2 - (b.y * camera.focal) / b.z,
      ]);
    }

    if (segments.length === 0) return;
    for (const [width, color] of [[3.5, 'rgba(10, 12, 16, 0.55)'], [1.8, 'rgba(255, 255, 255, 0.9)']]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const [ax, ay, bx, by] of segments) {
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
    }
  }

  function paintCrosshair() {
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

  function paintHotbar(game) {
    const slots = game.run.slots;
    const maxWidth = VIEW.width - 32;
    const baseSize = 48;
    const baseGap = 6;
    const baseWidth = slots.length * baseSize + (slots.length - 1) * baseGap;
    const scale = Math.min(1, maxWidth / baseWidth);
    const size = Math.max(28, Math.floor(baseSize * scale));
    const gap = Math.max(2, Math.floor(baseGap * scale));
    const total = slots.length * size + (slots.length - 1) * gap;
    const left = Math.round((VIEW.width - total) / 2);
    const top = VIEW.height - size - 14;

    for (let i = 0; i < slots.length; i += 1) {
      const x = left + i * (size + gap);
      const active = i === game.run.selected;

      ctx.fillStyle = active ? 'rgba(28, 22, 12, 0.92)' : 'rgba(8, 12, 18, 0.72)';
      ctx.fillRect(x, top, size, size);
      ctx.strokeStyle = active ? '#f2c14e' : 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = active ? 2 : 1;
      ctx.strokeRect(x + 0.5, top + 0.5, size - 1, size - 1);

      const stack = slots[i];
      if (stack.kind !== AIR && stack.count > 0) {
        const pad = Math.max(4, Math.round((7 * size) / 48));
        ctx.drawImage(textureFor(stack.kind, 2, 0), x + pad, top + pad, size - pad * 2, size - pad * 2);
        text(String(stack.count), x + size - 5, top + size - 9, 11, 'rgba(10, 8, 6, 0.85)', 'right');
        text(String(stack.count), x + size - 6, top + size - 10, 11, '#f4f0e6', 'right');
      }
      text(String(i + 1), x + 5, top + 9, 9, 'rgba(255, 255, 255, 0.42)', 'left');
    }

    const stack = slots[game.run.selected];
    const name = stack && stack.kind !== AIR ? BLOCK_NAME[stack.kind] : 'Pocket empty';
    fitText(name, VIEW.width / 2, top - 14, 13, 'rgba(255, 255, 255, 0.88)', VIEW.width - 32);
  }

  function paintLightMeter(game) {
    const magic = game.magic;
    const x = 18;
    const y = 24;
    const w = 196;
    const h = 16;

    ctx.fillStyle = 'rgba(6, 10, 16, 0.62)';
    ctx.fillRect(x - 8, y - 22, w + 16, 70);

    text('CAHAYA', x, y - 9, 10, 'rgba(190, 230, 255, 0.75)', 'left');
    text(String(Math.ceil(magic.light)), x + w, y - 9, 11, '#e8fbff', 'right');

    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(x, y, w, h);
    const ratio = clamp01(magic.light / MAGIC.lightMax);
    ctx.fillStyle = magic.dead ? '#5a626c' : '#63f5d6';
    ctx.fillRect(x, y, w * ratio, h);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    const ey = y + h + 15;
    text('ESENSI', x + 16, ey, 10, 'rgba(210, 190, 255, 0.8)', 'left');
    text(String(Math.floor(magic.essence)), x + w, ey, 13, '#e5d8ff', 'right');
  }

  function paintPhrase(game) {
    const magic = game.magic;
    const cx = VIEW.width / 2;
    const baseY = VIEW.height - 118;
    const maxWidth = VIEW.width - 32;

    if (magic.messageTimer > 0) {
      fitText(magic.message, cx, baseY - 30, 13, magic.flash > 0 ? '#ff8a5c' : '#d8e6ff', maxWidth);
    }

    if (magic.draft.length === 0) {
      // The help line stays in the top corner, out of the centre of the view where it would
      // otherwise sit on top of the world the player is reading.
      fitText(
        'Q BALIK · Shift+W KUKUH · E SULAP · R JADI · klik menutup ejaan',
        VIEW.width - 16,
        24,
        10,
        'rgba(210, 230, 255, 0.34)',
        VIEW.width - 32,
        'right',
      );
      return;
    }

    // Shrink the whole row until it fits, then lay the chips out centred.
    let size = 15;
    let pad = 10;
    let gap = 34;
    let height = 28;
    let widths = [];
    let total = 0;
    for (;;) {
      setFont(size);
      widths = magic.draft.map((name) => ctx.measureText(name).width + pad * 2);
      total = gap * (magic.draft.length - 1);
      for (const width of widths) total += width;
      if (total <= maxWidth || size <= 8) break;
      size -= 1;
      pad = Math.max(4, Math.round((10 * size) / 15));
      gap = Math.max(16, Math.round((34 * size) / 15));
      height = Math.max(20, Math.round((28 * size) / 15));
    }

    let x = Math.max(16, cx - total / 2);
    for (let i = 0; i < magic.draft.length; i += 1) {
      const name = magic.draft[i];
      const width = widths[i];
      const color = RUNE_COLOR[name] || '#ffffff';

      ctx.fillStyle = 'rgba(4, 8, 16, 0.92)';
      ctx.fillRect(x, baseY - height / 2, width, height);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 0.75, baseY - height / 2 + 0.75, width - 1.5, height - 1.5);

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 6;
      fitText(name, x + width / 2, baseY, size, color, width - 6);
      ctx.restore();

      x += width;
      if (i < magic.draft.length - 1) {
        text('→', x + gap / 2, baseY, Math.max(10, size + 1), 'rgba(255, 255, 255, 0.45)');
        x += gap;
      }
    }

    fitText(
      `− ${magic.draft.length * MAGIC.runeCost} CAHAYA`,
      cx,
      baseY + height / 2 + 14,
      11,
      'rgba(190, 230, 255, 0.78)',
      maxWidth,
    );
  }

  /** The dark screen: no body, no phrase, only the slow climb back to the revive threshold. */
  function paintBlackout(game) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    const pulse = 0.62 + 0.12 * Math.sin(game.run.time * 1.6);
    ctx.globalAlpha = pulse;
    text('GELAP TOTAL', VIEW.width / 2, VIEW.height / 2 - 18, 28, '#8fb4d6');
    text('CAHAYA HABIS', VIEW.width / 2, VIEW.height / 2 + 16, 13, '#6f8fae');
    ctx.globalAlpha = pulse * 0.75;
    text('diam dan tunggu cahaya kembali', VIEW.width / 2, VIEW.height / 2 + 42, 12, '#5c7896');
    ctx.globalAlpha = 1;

    const width = 180;
    const ratio = clamp01(game.magic.light / MAGIC.reviveAt);
    if (ratio > 0) {
      const left = VIEW.width / 2 - width / 2;
      ctx.fillStyle = 'rgba(120, 160, 200, 0.9)';
      ctx.fillRect(left, VIEW.height / 2 + 66, width * ratio, 2);
      ctx.strokeStyle = 'rgba(120, 160, 200, 0.28)';
      ctx.strokeRect(left, VIEW.height / 2 + 66, width, 2);
    }
  }

  /** The title card over the live world behind it. */
  function paintIntro() {
    ctx.fillStyle = 'rgba(6, 10, 18, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2;
    ctx.fillStyle = 'rgba(7, 12, 20, 0.72)';
    ctx.fillRect(cx - 300, cy - 150, 600, 300);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 299.5, cy - 149.5, 599, 299);

    text('VEINLIGHT', cx, cy - 104, 54, '#f2c14e');
    text('A runewright voxel mine: spell the stone, spend the light.', cx, cy - 54, 16, '#d8dce8');
    text('WASD walk   Space jump   Mouse look   1-5 pick a stack', cx, cy - 12, 14, '#9fb0c6');
    text('Runes: Q BALIK   Shift+W KUKUH   E SULAP   R JADI', cx, cy + 14, 14, '#9fb0c6');
    text('Compose 1-3 runes, then left click to dig or right click to build', cx, cy + 40, 13, '#7f93ab');
    text('Click to enter the mine', cx, cy + 92, 17, '#63f5d6');
  }

  /* -------------------------------------------------------------------- draw */

  function draw(game, showHud) {
    paintSky();

    const faces = gatherFaces(game);
    for (const record of faces) paintFace(record, game.camera);

    paintMantles(game);
    paintMarks(game);
    paintGabens(game);
    paintParticles(game);

    if (!showHud) {
      paintIntro();
      return;
    }
    if (game.magic.dead) {
      paintBlackout(game);
      return;
    }

    if (game.run.target) paintTargetBox(game.camera, game.run.target);
    paintCrosshair();
    paintHotbar(game);
    paintLightMeter(game);
    paintPhrase(game);
  }

  return { draw };
}
