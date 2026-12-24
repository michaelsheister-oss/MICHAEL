import { FighterId, MascotKind } from './types';

export type AnimationRowKey =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'punch'
  | 'kick'
  | 'hurt'
  | 'special'
  | 'ko';

export interface SpriteFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ProcessedFighterSheet {
  id: FighterId;
  canvas: HTMLCanvasElement;
  idleWidth: number;
  idleHeight: number;
  animations: Record<AnimationRowKey, SpriteFrame[]>;
}

export interface ProcessedUnoSheet {
  canvas: HTMLCanvasElement;
  stages: [SpriteFrame, SpriteFrame, SpriteFrame, SpriteFrame];
  debris: SpriteFrame[];
}

export interface ProcessedLoiraSheet {
  canvas: HTMLCanvasElement;
  idleWidth: number;
  idleHeight: number;
  idle: SpriteFrame[];
  moveTeleport: SpriteFrame[];
  attacks: SpriteFrame[];
  special: SpriteFrame[];
  hurtDefeat: SpriteFrame[];
  fx: SpriteFrame[];
}

export interface MascotSpriteSet {
  idle: SpriteFrame;
  walk: SpriteFrame;
  attack: SpriteFrame;
  retreat: SpriteFrame;
}

export interface ProcessedMascotsSheet {
  canvas: HTMLCanvasElement;
  byFighter: Record<MascotKind, MascotSpriteSet>;
}

const SHEET_CONFIG: Record<
  Exclude<FighterId, 'loira'>,
  { url: string; expectedCounts: [number, number, number, number, number, number, number, number] }
> = {
  lucas: {
    url: '/assets/sprites/lucas.png?v=2',
    expectedCounts: [4, 4, 3, 3, 3, 3, 5, 3],
  },
  vinicius: {
    url: '/assets/sprites/vinicius.png?v=2',
    expectedCounts: [4, 4, 3, 3, 3, 3, 5, 3],
  },
  samuel: {
    url: '/assets/sprites/samuel.png',
    expectedCounts: [4, 4, 3, 3, 3, 3, 5, 3],
  },
  paulo: {
    url: '/assets/sprites/paulo.png',
    expectedCounts: [4, 4, 3, 3, 3, 3, 6, 3],
  },
  michael: {
    url: '/assets/sprites/michael.png',
    expectedCounts: [4, 4, 3, 3, 3, 3, 5, 3],
  },
};

const STAGE_BG_URL = '/assets/stages/cenario_lambari.png?v=2';
const UNO_SHEET_URL = '/assets/aistudio/Gemini_Generated_Image_0e11edee8c4731c7_3c92cd12.jpeg';
const LOIRA_SHEET_URL = '/assets/aistudio/Gemini_Generated_Image_dcc0d7ee4152e88f_3a1f63c8.jpeg';
const MASCOTS_SHEET_URL = '/assets/aistudio/Gemini_Generated_Image_f73d07dfbc71e55f_6c6db030.jpeg';

const ROW_KEYS: AnimationRowKey[] = [
  'idle',
  'walk',
  'jump',
  'punch',
  'kick',
  'hurt',
  'special',
  'ko',
];

// Offscreen processing resolution (half of 2304x1728 = crisp 1152x864, fast & sharp!)
const PROC_W = 1152;
const PROC_H = 864;

/**
 * Offscreen white/near-white background removal using exterior flood-fill (BFS)
 * seeded from image borders and already-transparent pixels.
 * Preserves interior white art like Samuel's white dress shirt, Lula's white beard / "PT" letters, and eye whites.
 */
function removeWhiteBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  threshold = 240
): ImageData {
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isRemovableBg = (idx: number): boolean => {
    const p = idx * 4;
    const a = data[p + 3];
    if (a < 24) return true;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    return r > threshold && g > threshold && b > threshold;
  };

  const enqueue = (idx: number) => {
    if (!visited[idx] && isRemovableBg(idx)) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Seed borders + any already-transparent pixels so enclosed exterior pockets get cleaned too
  for (let x = 0; x < w; x++) {
    enqueue(x);
    enqueue((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    enqueue(y * w);
    enqueue(y * w + (w - 1));
  }
  for (let i = 0; i < total; i++) {
    if (data[i * 4 + 3] < 24) {
      enqueue(i);
    }
  }

  while (head < tail) {
    const cur = queue[head++];
    data[cur * 4 + 3] = 0;

    const x = cur % w;
    const y = (cur - x) / w;
    if (x > 0) enqueue(cur - 1);
    if (x < w - 1) enqueue(cur + 1);
    if (y > 0) enqueue(cur - w);
    if (y < h - 1) enqueue(cur + w);
  }

  ctx.putImageData(imgData, 0, 0);
  return imgData;
}

/**
 * Automatic bounding-box slicer for all 8 animation rows in a sprite sheet.
 * Automatically detects and skips the top title banner and left text label column.
 */
function sliceSpriteSheet(
  imgData: ImageData,
  w: number,
  h: number,
  expectedCounts: [number, number, number, number, number, number, number, number]
): Record<AnimationRowKey, SpriteFrame[]> {
  const data = imgData.data;
  const isOpaque = (x: number, y: number): boolean => data[(y * w + x) * 4 + 3] > 28;

  // 1. Detect top title end (scan down from y=36..120 for first empty horizontal line)
  let startY = 60;
  for (let y = 36; y < 130; y++) {
    let empty = true;
    for (let x = 0; x < w; x += 2) {
      if (isOpaque(x, y)) {
        empty = false;
        break;
      }
    }
    if (empty) {
      startY = y;
      break;
    }
  }

  // 2. Detect vertical gap separating left text labels from sprite frames (x in 180..336)
  let startX = 250;
  let bestGapLen = 0;
  let curStart = -1;
  for (let x = 180; x < 336; x++) {
    let empty = true;
    for (let y = startY + 8; y < h; y += 2) {
      if (isOpaque(x, y)) {
        empty = false;
        break;
      }
    }
    if (empty) {
      if (curStart === -1) curStart = x;
    } else if (curStart !== -1) {
      const len = x - curStart;
      if (len > bestGapLen) {
        bestGapLen = len;
        startX = curStart + Math.floor(len / 2);
      }
      curStart = -1;
    }
  }

  // 3. Horizontal row projection in sprite area (x >= startX)
  const rowCounts = new Int32Array(h);
  for (let y = startY; y < h; y++) {
    let count = 0;
    for (let x = startX; x < w; x += 2) {
      if (isOpaque(x, y)) count++;
    }
    rowCounts[y] = count;
  }

  const rawRows: Array<[number, number]> = [];
  let inRow = false;
  let r0 = 0;
  for (let y = startY; y < h; y++) {
    if (rowCounts[y] > 3 && !inRow) {
      inRow = true;
      r0 = y;
    } else if (rowCounts[y] <= 3 && inRow) {
      if (y - r0 > 24) rawRows.push([r0, y - 1]);
      inRow = false;
    }
  }
  if (inRow && h - r0 > 24) rawRows.push([r0, h - 1]);

  // Split any tall merged row (e.g., fishing rod or golden flame touching row above) at its density valley
  const rows: Array<[number, number]> = [];
  for (const [y0, y1] of rawRows) {
    if (y1 - y0 > 130) {
      const mid = Math.floor((y0 + y1) / 2);
      let bestY = mid;
      let minVal = Infinity;
      for (let y = mid - 24; y <= mid + 24; y++) {
        if (rowCounts[y] < minVal) {
          minVal = rowCounts[y];
          bestY = y;
        }
      }
      rows.push([y0, bestY - 1]);
      rows.push([bestY + 1, y1]);
    } else {
      rows.push([y0, y1]);
    }
  }

  const animations = {} as Record<AnimationRowKey, SpriteFrame[]>;

  ROW_KEYS.forEach((key, rIdx) => {
    const band = rows[rIdx];
    const exp = expectedCounts[rIdx];
    if (!band) {
      animations[key] = [];
      return;
    }

    const [y0, y1] = band;
    const colCounts = new Int32Array(w);
    for (let x = startX; x < w; x++) {
      let c = 0;
      for (let y = y0; y <= y1; y++) {
        if (isOpaque(x, y)) c++;
      }
      colCounts[x] = c;
    }

    const maxGap = rIdx === 6 ? 4 : 2;
    const segs: Array<[number, number]> = [];
    let inSeg = false;
    let s0 = 0;
    let gap = 0;

    for (let x = startX; x < w; x++) {
      if (colCounts[x] > 0) {
        if (!inSeg) {
          inSeg = true;
          s0 = x;
        }
        gap = 0;
      } else if (inSeg) {
        gap++;
        if (gap > maxGap) {
          const s1 = x - gap;
          if (s1 - s0 > 16) segs.push([s0, s1]);
          inSeg = false;
        }
      }
    }
    if (inSeg && w - 1 - s0 > 16) segs.push([s0, w - 1]);

    // Filter out tiny stray fragments poking from row below (e.g., tall flames poking into hurt row)
    if (rIdx !== 6 && rIdx !== 7) {
      const bandH = y1 - y0 + 1;
      const filtered = segs.filter(([sx0, sx1]) => {
        let minY = y1;
        let maxY = y0;
        for (let y = y0; y <= y1; y++) {
          for (let x = sx0; x <= sx1; x++) {
            if (isOpaque(x, y)) {
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        return maxY - minY >= bandH * 0.45;
      });
      if (filtered.length > 0) {
        segs.length = 0;
        segs.push(...filtered);
      }
    }

    // Merge detached small parts (like sparks/effects) into nearest neighbor if count > expected
    while (segs.length > exp && segs.length > 1) {
      let bestPair = 0;
      let minGap = Infinity;
      for (let i = 0; i < segs.length - 1; i++) {
        const g = segs[i + 1][0] - segs[i][1];
        if (g < minGap) {
          minGap = g;
          bestPair = i;
        }
      }
      segs.splice(bestPair, 2, [segs[bestPair][0], segs[bestPair + 1][1]]);
    }

    // Split bridged frames (e.g., speed lines touching adjacent frame) at minimum column valley if count < expected
    while (segs.length < exp && segs.length > 0) {
      let widestIdx = 0;
      for (let i = 1; i < segs.length; i++) {
        if (segs[i][1] - segs[i][0] > segs[widestIdx][1] - segs[widestIdx][0]) {
          widestIdx = i;
        }
      }
      const [a, b] = segs[widestIdx];
      const m0 = a + Math.floor((b - a) * 0.25);
      const m1 = b - Math.floor((b - a) * 0.25);
      let splitX = Math.floor((a + b) / 2);
      let minV = Infinity;
      for (let x = m0; x <= m1; x++) {
        if (colCounts[x] < minV) {
          minV = colCounts[x];
          splitX = x;
        }
      }
      segs.splice(widestIdx, 1, [a, splitX - 1], [splitX + 1, b]);
    }

    // Tight-crop each individual frame vertically & horizontally so frame.y + frame.h is exact shoe-bottom!
    const frames: SpriteFrame[] = segs.map(([sx0, sx1]) => {
      let minX = sx1;
      let maxX = sx0;
      let minY = y1;
      let maxY = y0;

      for (let y = y0; y <= y1; y++) {
        for (let x = sx0; x <= sx1; x++) {
          if (isOpaque(x, y)) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX < minX || maxY < minY) {
        return { x: sx0, y: y0, w: Math.max(1, sx1 - sx0 + 1), h: Math.max(1, y1 - y0 + 1) };
      }

      return {
        x: minX,
        y: minY,
        w: maxX - minX + 1,
        h: maxY - minY + 1,
      };
    });

    animations[key] = frames;
  });

  return animations;
}

/**
 * Slices the 4 Uno Mille damage stages (100%, 75%, 50%, 0%) and the bottom debris row
 * from the attached NES 8-bit Uno Mille sprite sheet.
 */
function sliceUnoSheet(imgData: ImageData, w: number, h: number): {
  stages: [SpriteFrame, SpriteFrame, SpriteFrame, SpriteFrame];
  debris: SpriteFrame[];
} {
  const data = imgData.data;
  const isOpaque = (x: number, y: number): boolean => data[(y * w + x) * 4 + 3] > 28;

  // Skip the left text column ("100% INTACTO", etc.) and top title banner
  const startX = Math.floor(w * 0.39);
  const startY = Math.floor(h * 0.09);

  // Detect horizontal rows in the right-hand artwork region
  const rowCounts = new Int32Array(h);
  for (let y = startY; y < h; y++) {
    let c = 0;
    for (let x = startX; x < w; x += 2) {
      if (isOpaque(x, y)) c++;
    }
    rowCounts[y] = c;
  }

  const rawRows: Array<[number, number]> = [];
  let inRow = false;
  let r0 = 0;
  let emptyGap = 0;
  for (let y = startY; y < h; y++) {
    if (rowCounts[y] > 2) {
      if (!inRow) {
        inRow = true;
        r0 = y;
      }
      emptyGap = 0;
    } else if (inRow) {
      emptyGap++;
      if (emptyGap > 6) {
        const r1 = y - emptyGap;
        if (r1 - r0 > 24) rawRows.push([r0, r1]);
        inRow = false;
      }
    }
  }
  if (inRow && h - 1 - r0 > 24) rawRows.push([r0, h - 1]);

  // Fallback fixed bands if anything merges unexpectedly
  const defaultStageBands: Array<[number, number]> = [
    [Math.floor(h * 0.10), Math.floor(h * 0.30)],
    [Math.floor(h * 0.305), Math.floor(h * 0.50)],
    [Math.floor(h * 0.505), Math.floor(h * 0.70)],
    [Math.floor(h * 0.705), Math.floor(h * 0.88)],
  ];

  const tightCropBand = (y0: number, y1: number, xMin: number, xMax: number): SpriteFrame => {
    let minX = xMax;
    let maxX = xMin;
    let minY = y1;
    let maxY = y0;
    for (let y = y0; y <= y1; y++) {
      for (let x = xMin; x <= xMax; x++) {
        if (isOpaque(x, y)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) {
      return { x: xMin, y: y0, w: Math.max(1, xMax - xMin), h: Math.max(1, y1 - y0) };
    }
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  };

  const stagesList: SpriteFrame[] = [0, 1, 2, 3].map((idx) => {
    const band = rawRows[idx] ?? defaultStageBands[idx];
    return tightCropBand(band[0], band[1], startX, w - 1);
  });

  // Slice row 4 (PECAS / EFEITOS): glass shards, bumper, tire, starburst, flame, smoke
  const debrisBand = rawRows[4] ?? [Math.floor(h * 0.885), h - 4];
  const [dy0, dy1] = debrisBand;
  const colCounts = new Int32Array(w);
  for (let x = startX; x < w; x++) {
    let c = 0;
    for (let y = dy0; y <= dy1; y++) {
      if (isOpaque(x, y)) c++;
    }
    colCounts[x] = c;
  }

  const debris: SpriteFrame[] = [];
  let inSeg = false;
  let sx0 = 0;
  let gap = 0;
  for (let x = startX; x < w; x++) {
    if (colCounts[x] > 0) {
      if (!inSeg) {
        inSeg = true;
        sx0 = x;
      }
      gap = 0;
    } else if (inSeg) {
      gap++;
      if (gap > 8) {
        const sx1 = x - gap;
        if (sx1 - sx0 > 12) {
          debris.push(tightCropBand(dy0, dy1, sx0, sx1));
        }
        inSeg = false;
      }
    }
  }
  if (inSeg && w - 1 - sx0 > 12) {
    debris.push(tightCropBand(dy0, dy1, sx0, w - 1));
  }

  return {
    stages: [stagesList[0], stagesList[1], stagesList[2], stagesList[3]],
    debris,
  };
}

/**
 * Slices the 6 rows of the Loira do Bonfim NES 8-bit sprite sheet:
 * Row 0: PARADA / FLUTUANDO (4), Row 1: MOVIMENTO / TELEPORTE (4),
 * Row 2: ATAQUES / ESPECTRAL (4), Row 3: ESPECIAL (ALMAS) (4),
 * Row 4: DANO / DERROTA (4), Row 5: EFEITOS / FX (6)
 */
function sliceLoiraSheet(imgData: ImageData, w: number, h: number): {
  idle: SpriteFrame[];
  moveTeleport: SpriteFrame[];
  attacks: SpriteFrame[];
  special: SpriteFrame[];
  hurtDefeat: SpriteFrame[];
  fx: SpriteFrame[];
} {
  const data = imgData.data;
  const isOpaque = (x: number, y: number): boolean => data[(y * w + x) * 4 + 3] > 28;

  const startX = Math.floor(w * 0.235);
  const startY = Math.floor(h * 0.095);

  const rowCounts = new Int32Array(h);
  for (let y = startY; y < h; y++) {
    let c = 0;
    for (let x = startX; x < w; x += 2) {
      if (isOpaque(x, y)) c++;
    }
    rowCounts[y] = c;
  }

  const rawRows: Array<[number, number]> = [];
  let inRow = false;
  let r0 = 0;
  let emptyGap = 0;
  for (let y = startY; y < h; y++) {
    if (rowCounts[y] > 2) {
      if (!inRow) {
        inRow = true;
        r0 = y;
      }
      emptyGap = 0;
    } else if (inRow) {
      emptyGap++;
      if (emptyGap > 6) {
        const r1 = y - emptyGap;
        if (r1 - r0 > 20) rawRows.push([r0, r1]);
        inRow = false;
      }
    }
  }
  if (inRow && h - 1 - r0 > 20) rawRows.push([r0, h - 1]);

  const fallbackBands: Array<[number, number]> = [
    [Math.floor(h * 0.11), Math.floor(h * 0.27)],
    [Math.floor(h * 0.275), Math.floor(h * 0.425)],
    [Math.floor(h * 0.43), Math.floor(h * 0.58)],
    [Math.floor(h * 0.585), Math.floor(h * 0.735)],
    [Math.floor(h * 0.74), Math.floor(h * 0.885)],
    [Math.floor(h * 0.89), h - 4],
  ];

  const sliceRow = (band: [number, number], expected: number, maxGap: number): SpriteFrame[] => {
    const [y0, y1] = band;
    const colCounts = new Int32Array(w);
    for (let x = startX; x < w; x++) {
      let c = 0;
      for (let y = y0; y <= y1; y++) {
        if (isOpaque(x, y)) c++;
      }
      colCounts[x] = c;
    }

    const segs: Array<[number, number]> = [];
    let inSeg = false;
    let s0 = 0;
    let gap = 0;
    for (let x = startX; x < w; x++) {
      if (colCounts[x] > 0) {
        if (!inSeg) {
          inSeg = true;
          s0 = x;
        }
        gap = 0;
      } else if (inSeg) {
        gap++;
        if (gap > maxGap) {
          const s1 = x - gap;
          if (s1 - s0 > 14) segs.push([s0, s1]);
          inSeg = false;
        }
      }
    }
    if (inSeg && w - 1 - s0 > 14) segs.push([s0, w - 1]);

    // Merge tiny nearby ghost wisps into their parent frame if over-segmented
    while (segs.length > expected && segs.length > 1) {
      let bestPair = 0;
      let minGap = Infinity;
      for (let i = 0; i < segs.length - 1; i++) {
        const g = segs[i + 1][0] - segs[i][1];
        if (g < minGap) {
          minGap = g;
          bestPair = i;
        }
      }
      segs.splice(bestPair, 2, [segs[bestPair][0], segs[bestPair + 1][1]]);
    }

    return segs.map(([sx0, sx1]) => {
      let minX = sx1;
      let maxX = sx0;
      let minY = y1;
      let maxY = y0;
      for (let y = y0; y <= y1; y++) {
        for (let x = sx0; x <= sx1; x++) {
          if (isOpaque(x, y)) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX || maxY < minY) {
        return { x: sx0, y: y0, w: Math.max(1, sx1 - sx0 + 1), h: Math.max(1, y1 - y0 + 1) };
      }
      return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    });
  };

  return {
    idle: sliceRow(rawRows[0] ?? fallbackBands[0], 4, 16),
    moveTeleport: sliceRow(rawRows[1] ?? fallbackBands[1], 4, 18),
    attacks: sliceRow(rawRows[2] ?? fallbackBands[2], 4, 16),
    special: sliceRow(rawRows[3] ?? fallbackBands[3], 4, 18),
    hurtDefeat: sliceRow(rawRows[4] ?? fallbackBands[4], 4, 20),
    fx: sliceRow(rawRows[5] ?? fallbackBands[5], 6, 12),
  };
}

/**
 * Slices the 5x4 Companion Mascots 8-bit sprite sheet:
 * Row 0: lucas (Galo de um Olho Só)
 * Row 1: paulo (Mini Policial Civil)
 * Row 2: vinicius (Pinguim)
 * Row 3: samuel (Mini Cristiano Ronaldo)
 * Row 4: michael (Halter Vivo)
 * Columns: PARADO (idle), ANDANDO (walk), ATAQUE (attack), RECUO (retreat)
 */
function sliceMascotsSheet(
  imgData: ImageData,
  w: number,
  h: number
): Record<MascotKind, MascotSpriteSet> {
  const data = imgData.data;
  const isOpaque = (x: number, y: number): boolean => data[(y * w + x) * 4 + 3] > 28;

  const startX = Math.floor(w * 0.215);
  const startY = Math.floor(h * 0.175);

  const rowCounts = new Int32Array(h);
  for (let y = startY; y < h; y++) {
    let c = 0;
    for (let x = startX; x < w; x += 2) {
      if (isOpaque(x, y)) c++;
    }
    rowCounts[y] = c;
  }

  const rawRows: Array<[number, number]> = [];
  let inRow = false;
  let r0 = 0;
  let emptyGap = 0;
  for (let y = startY; y < h; y++) {
    if (rowCounts[y] > 2) {
      if (!inRow) {
        inRow = true;
        r0 = y;
      }
      emptyGap = 0;
    } else if (inRow) {
      emptyGap++;
      if (emptyGap > 5) {
        const r1 = y - emptyGap;
        if (r1 - r0 > 24) rawRows.push([r0, r1]);
        inRow = false;
      }
    }
  }
  if (inRow && h - 1 - r0 > 24) rawRows.push([r0, h - 1]);

  const fallbackBands: Array<[number, number]> = [
    [Math.floor(h * 0.185), Math.floor(h * 0.34)],
    [Math.floor(h * 0.345), Math.floor(h * 0.505)],
    [Math.floor(h * 0.51), Math.floor(h * 0.655)],
    [Math.floor(h * 0.66), Math.floor(h * 0.83)],
    [Math.floor(h * 0.835), Math.floor(h * 0.985)],
  ];

  const tightCrop = (y0: number, y1: number, x0: number, x1: number): SpriteFrame => {
    let minX = x1;
    let maxX = x0;
    let minY = y1;
    let maxY = y0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (isOpaque(x, y)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) {
      return { x: x0, y: y0, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) };
    }
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  };

  const order: MascotKind[] = ['lucas', 'paulo', 'vinicius', 'samuel', 'michael'];
  const colBands: Array<[number, number]> = [
    [Math.floor(w * 0.215), Math.floor(w * 0.382)],
    [Math.floor(w * 0.382), Math.floor(w * 0.552)],
    [Math.floor(w * 0.552), Math.floor(w * 0.75)],
    [Math.floor(w * 0.752), Math.floor(w * 0.985)],
  ];

  const byFighter = {} as Record<MascotKind, MascotSpriteSet>;
  order.forEach((kind, rIdx) => {
    const [y0, y1] = rawRows[rIdx] ?? fallbackBands[rIdx];
    const idle = tightCrop(y0, y1, colBands[0][0], colBands[0][1]);
    const walk = tightCrop(y0, y1, colBands[1][0], colBands[1][1]);
    const attack = tightCrop(y0, y1, colBands[2][0], colBands[2][1]);
    // For Michael's Halter Vivo, crop the right-hand landed flexing figure cleanly in col 3!
    const retreatX0 = kind === 'michael' ? Math.floor(w * 0.85) : colBands[3][0];
    const retreat = tightCrop(y0, y1, retreatX0, colBands[3][1]);
    byFighter[kind] = { idle, walk, attack, retreat };
  });

  return byFighter;
}

class SpriteSheetManager {
  private cache = new Map<FighterId, ProcessedFighterSheet>();
  private loading = new Map<FighterId, Promise<ProcessedFighterSheet | null>>();
  private stageBg: HTMLImageElement | null = null;
  private stageBgLoading: Promise<HTMLImageElement | null> | null = null;
  private unoSheet: ProcessedUnoSheet | null = null;
  private unoSheetLoading: Promise<ProcessedUnoSheet | null> | null = null;
  private loiraSheet: ProcessedLoiraSheet | null = null;
  private loiraSheetLoading: Promise<ProcessedLoiraSheet | null> | null = null;
  private mascotsSheet: ProcessedMascotsSheet | null = null;
  private mascotsSheetLoading: Promise<ProcessedMascotsSheet | null> | null = null;
  private listeners = new Set<() => void>();

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }

  public getStageBackground(): HTMLImageElement | null {
    if (this.stageBg) return this.stageBg;
    if (!this.stageBgLoading) {
      void this.loadStageBackground();
    }
    return null;
  }

  public loadStageBackground(): Promise<HTMLImageElement | null> {
    if (this.stageBg) return Promise.resolve(this.stageBg);
    if (this.stageBgLoading) return this.stageBgLoading;

    this.stageBgLoading = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.stageBg = img;
        this.notify();
        resolve(img);
      };
      img.onerror = () => {
        resolve(null);
      };
      img.src = STAGE_BG_URL;
    });

    return this.stageBgLoading;
  }

  public getSheet(id: FighterId): ProcessedFighterSheet | null {
    const existing = this.cache.get(id);
    if (existing) return existing;
    if (!this.loading.has(id)) {
      void this.loadSheet(id);
    }
    return null;
  }

  public getUnoSheet(): ProcessedUnoSheet | null {
    if (this.unoSheet) return this.unoSheet;
    if (!this.unoSheetLoading) {
      void this.loadUnoSheet();
    }
    return null;
  }

  public loadUnoSheet(): Promise<ProcessedUnoSheet | null> {
    if (this.unoSheet) return Promise.resolve(this.unoSheet);
    if (this.unoSheetLoading) return this.unoSheetLoading;

    this.unoSheetLoading = new Promise<ProcessedUnoSheet | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const w = 1024;
          const h = Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w) || 768;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.imageSmoothingEnabled = false;
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          // Exterior BFS flood-fill cleanly removes outer white JPEG backdrop while preserving the white Uno paint!
          const imgData = removeWhiteBackground(ctx, w, h, 232);
          const { stages, debris } = sliceUnoSheet(imgData, w, h);

          this.unoSheet = { canvas, stages, debris };
          this.notify();
          resolve(this.unoSheet);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = UNO_SHEET_URL;
    });

    return this.unoSheetLoading;
  }

  public getLoiraSheet(): ProcessedLoiraSheet | null {
    if (this.loiraSheet) return this.loiraSheet;
    if (!this.loiraSheetLoading) {
      void this.loadLoiraSheet();
    }
    return null;
  }

  public loadLoiraSheet(): Promise<ProcessedLoiraSheet | null> {
    if (this.loiraSheet) return Promise.resolve(this.loiraSheet);
    if (this.loiraSheetLoading) return this.loiraSheetLoading;

    this.loiraSheetLoading = new Promise<ProcessedLoiraSheet | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const w = 1152;
          const h = Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w) || 864;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.imageSmoothingEnabled = false;
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          // Exterior BFS flood-fill cleanly removes white JPEG backdrop while keeping her white ghost dress!
          const imgData = removeWhiteBackground(ctx, w, h, 232);
          const sliced = sliceLoiraSheet(imgData, w, h);
          const idle0 = sliced.idle[0] || { x: 0, y: 0, w: 96, h: 120 };

          this.loiraSheet = {
            canvas,
            idleWidth: idle0.w,
            idleHeight: idle0.h,
            ...sliced,
          };
          this.notify();
          resolve(this.loiraSheet);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = LOIRA_SHEET_URL;
    });

    return this.loiraSheetLoading;
  }

  public getMascotsSheet(): ProcessedMascotsSheet | null {
    if (this.mascotsSheet) return this.mascotsSheet;
    if (!this.mascotsSheetLoading) {
      void this.loadMascotsSheet();
    }
    return null;
  }

  public loadMascotsSheet(): Promise<ProcessedMascotsSheet | null> {
    if (this.mascotsSheet) return Promise.resolve(this.mascotsSheet);
    if (this.mascotsSheetLoading) return this.mascotsSheetLoading;

    this.mascotsSheetLoading = new Promise<ProcessedMascotsSheet | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const w = 1152;
          const h = Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w) || 864;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.imageSmoothingEnabled = false;
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          // Exterior BFS flood-fill preserves white penguin belly, snowball, soccer ball, and eyes!
          const imgData = removeWhiteBackground(ctx, w, h, 232);
          const byFighter = sliceMascotsSheet(imgData, w, h);

          this.mascotsSheet = { canvas, byFighter };
          this.notify();
          resolve(this.mascotsSheet);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = MASCOTS_SHEET_URL;
    });

    return this.mascotsSheetLoading;
  }

  public preloadAll(): Promise<void> {
    const ids: FighterId[] = ['lucas', 'vinicius', 'samuel', 'paulo', 'michael'];
    return Promise.all([
      ...ids.map((id) => this.loadSheet(id)),
      this.loadStageBackground(),
      this.loadUnoSheet(),
      this.loadLoiraSheet(),
      this.loadMascotsSheet(),
    ]).then(() => undefined);
  }

  public loadSheet(id: FighterId): Promise<ProcessedFighterSheet | null> {
    if (id === 'loira') {
      void this.loadLoiraSheet();
      return Promise.resolve(null);
    }
    if (this.cache.has(id)) {
      return Promise.resolve(this.cache.get(id)!);
    }
    const inflight = this.loading.get(id);
    if (inflight) return inflight;

    const cfg = SHEET_CONFIG[id as Exclude<FighterId, 'loira'>];
    if (!cfg) return Promise.resolve(null);
    const promise = new Promise<ProcessedFighterSheet | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = PROC_W;
          canvas.height = PROC_H;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.imageSmoothingEnabled = false;
          ctx.clearRect(0, 0, PROC_W, PROC_H);
          ctx.drawImage(img, 0, 0, PROC_W, PROC_H);

          // Step 1: Remove white/near-white background on offscreen canvas
          const imgData = removeWhiteBackground(ctx, PROC_W, PROC_H);

          // Step 2: Auto-detect all 8 animation rows & tight frame bounding boxes
          const animations = sliceSpriteSheet(imgData, PROC_W, PROC_H, cfg.expectedCounts);

          const idle0 = animations.idle[0] || { x: 0, y: 0, w: 58, h: 86 };
          const processed: ProcessedFighterSheet = {
            id,
            canvas,
            idleWidth: idle0.w,
            idleHeight: idle0.h,
            animations,
          };

          this.cache.set(id, processed);
          this.notify();
          resolve(processed);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        resolve(null);
      };
      img.src = cfg.url;
    });

    this.loading.set(id, promise);
    return promise;
  }
}

export const spriteManager = new SpriteSheetManager();
