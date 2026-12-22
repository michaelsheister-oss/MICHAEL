import { FighterId } from './types';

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

const SHEET_CONFIG: Record<
  FighterId,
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
function removeWhiteBackground(ctx: CanvasRenderingContext2D, w: number, h: number): ImageData {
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
    return r > 240 && g > 240 && b > 240;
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

class SpriteSheetManager {
  private cache = new Map<FighterId, ProcessedFighterSheet>();
  private loading = new Map<FighterId, Promise<ProcessedFighterSheet | null>>();
  private stageBg: HTMLImageElement | null = null;
  private stageBgLoading: Promise<HTMLImageElement | null> | null = null;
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

  public preloadAll(): Promise<void> {
    const ids: FighterId[] = ['lucas', 'vinicius', 'samuel', 'paulo', 'michael'];
    return Promise.all([
      ...ids.map((id) => this.loadSheet(id)),
      this.loadStageBackground(),
    ]).then(() => undefined);
  }

  public loadSheet(id: FighterId): Promise<ProcessedFighterSheet | null> {
    if (this.cache.has(id)) {
      return Promise.resolve(this.cache.get(id)!);
    }
    const inflight = this.loading.get(id);
    if (inflight) return inflight;

    const cfg = SHEET_CONFIG[id];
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
