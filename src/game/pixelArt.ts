import { ProcessedFighterSheet, SpriteFrame, spriteManager } from './spriteManager';
import {
  AssistEntity,
  BonusItem,
  CarameloDog,
  ComicPopup,
  EggCar,
  FighterId,
  FighterRuntime,
  Particle,
  Projectile,
} from './types';

export const STAGE_W = 480;
export const STAGE_H = 270;
export const WORLD_W = 720; // 1.5x visible canvas width for smooth horizontal fighting-game scrolling
export const GROUND_Y = 250;

// Helper for crisp integer pixel rects (used for projectiles & effects)
function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/**
 * Fallback portrait canvas renderer (FighterPortrait.tsx primarily displays extracted reference portraits).
 */
export function drawFighterPortrait(
  ctx: CanvasRenderingContext2D,
  id: FighterId,
  canvasWidth: number,
  canvasHeight: number,
  _redStarOverride = false
) {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  const sheet = spriteManager.getSheet(id);
  if (sheet && sheet.animations.idle[0]) {
    const f = sheet.animations.idle[0];
    const headH = Math.round(f.h * 0.55);
    ctx.drawImage(sheet.canvas, f.x, f.y, f.w, headH, 0, 0, canvasWidth, canvasHeight);
  }
}

function safeLoopFrame(frames: SpriteFrame[], rawIdx: number, fallback: SpriteFrame): SpriteFrame {
  if (!frames || frames.length === 0) return fallback;
  const len = frames.length;
  const idx = ((Math.floor(rawIdx) % len) + len) % len;
  return frames[idx] || fallback;
}

/**
 * Selects the exact sprite frame + anchor mode for a fighter's current animation state.
 */
function pickFighterFrame(
  sheet: ProcessedFighterSheet,
  fighter: FighterRuntime,
  previewPose: boolean
): { frame: SpriteFrame; forwardAnchor: boolean } | null {
  const anims = sheet.animations;
  const idleFrames = anims.idle;
  const fallback = idleFrames[0];
  if (!fallback) return null;

  const { id, state, animTime, stateTimer, stateDuration, vy, redStarShirtActive } =
    fighter;
  const safeTime = Math.max(0, animTime);

  // Select Screen preview poses (Michael double-bicep flex; others animated idle)
  if (previewPose) {
    if (id === 'michael' && anims.special.length >= 5) {
      const flexIdx = Math.floor(safeTime * 2.5) % 2 === 0 ? 0 : 4;
      return { frame: anims.special[flexIdx] || fallback, forwardAnchor: false };
    }
    return { frame: safeLoopFrame(idleFrames, safeTime * 6, fallback), forwardAnchor: false };
  }

  const progress =
    stateDuration > 0 ? Math.max(0, Math.min(0.999, 1 - stateTimer / stateDuration)) : 0;

  switch (state) {
    case 'idle': {
      if (id === 'paulo' && redStarShirtActive && anims.special[5]) {
        return { frame: anims.special[5], forwardAnchor: false };
      }
      return { frame: safeLoopFrame(idleFrames, safeTime * 7, fallback), forwardAnchor: false };
    }

    case 'walk': {
      const frames = anims.walk.length ? anims.walk : idleFrames;
      return { frame: safeLoopFrame(frames, safeTime * 11, fallback), forwardAnchor: false };
    }

    case 'crouch': {
      // Every official sheet has a crouch knee-bend on JUMP frame 0!
      const frame = anims.jump[0] || fallback;
      return { frame, forwardAnchor: false };
    }

    case 'jump': {
      const frames = anims.jump;
      if (frames.length >= 3) {
        if (vy < -235) return { frame: frames[0] || fallback, forwardAnchor: false };
        if (vy < 145) return { frame: frames[1] || fallback, forwardAnchor: false };
        return { frame: frames[2] || fallback, forwardAnchor: false };
      }
      return { frame: frames[0] || fallback, forwardAnchor: false };
    }

    case 'punch': {
      const frames = anims.punch;
      if (frames.length) {
        const idx = Math.max(0, Math.min(frames.length - 1, Math.floor(progress * frames.length)));
        return { frame: frames[idx] || fallback, forwardAnchor: true };
      }
      return { frame: fallback, forwardAnchor: false };
    }

    case 'kick': {
      const frames = anims.kick;
      if (frames.length) {
        const idx = Math.max(0, Math.min(frames.length - 1, Math.floor(progress * frames.length)));
        return { frame: frames[idx] || fallback, forwardAnchor: true };
      }
      return { frame: fallback, forwardAnchor: false };
    }

    case 'hurt': {
      const frames = anims.hurt;
      if (frames.length) {
        const idx = Math.max(0, Math.min(frames.length - 1, Math.floor(progress * frames.length)));
        return { frame: frames[idx] || fallback, forwardAnchor: false };
      }
      return { frame: fallback, forwardAnchor: false };
    }

    case 'block': {
      // Braced stance using hurt recovery or idle frame
      const frame = anims.hurt[2] || idleFrames[0] || fallback;
      return { frame, forwardAnchor: false };
    }

    case 'ko': {
      const frames = anims.ko;
      if (frames.length >= 3) {
        const koElapsed = safeTime % 10;
        if (!fighter.isGrounded) return { frame: frames[0] || fallback, forwardAnchor: false };
        if (koElapsed < 0.14) return { frame: frames[1] || fallback, forwardAnchor: false };
        return { frame: frames[2] || fallback, forwardAnchor: false };
      }
      return { frame: frames[frames.length - 1] || fallback, forwardAnchor: false };
    }

    case 'victory': {
      if (id === 'michael' && anims.special.length >= 5) {
        const fIdx = Math.floor(safeTime * 3) % 2 === 0 ? 4 : 0;
        return { frame: anims.special[fIdx] || fallback, forwardAnchor: false };
      }
      if (id === 'paulo' && anims.special.length >= 2) {
        const fIdx = Math.floor(safeTime * 5) % 2;
        return { frame: anims.special[fIdx] || fallback, forwardAnchor: false };
      }
      return { frame: safeLoopFrame(idleFrames, safeTime * 6, fallback), forwardAnchor: false };
    }

    case 'special': {
      const sp = anims.special;
      if (!sp.length) return { frame: fallback, forwardAnchor: false };

      if (id === 'lucas') {
        // Row 7 (SPECIAL - PETECA):
        // 0=toss peteca, 1=slap/serve impact, 2=peteca shoots skyward,
        // 3=pointing pose + falling petecas (crop to Lucas body so live projectiles rain cleanly), 4=explosion cluster
        if (progress < 0.20) return { frame: sp[0], forwardAnchor: true };
        if (progress < 0.40) return { frame: sp[1] || sp[0], forwardAnchor: true };
        if (progress < 0.62) return { frame: sp[2] || sp[0], forwardAnchor: true };
        const pointFrame = sp[3] || sp[2] || sp[0];
        const bodyW = Math.min(pointFrame.w, Math.round(sheet.idleWidth * 1.24));
        return {
          frame: { x: pointFrame.x, y: pointFrame.y, w: bodyW, h: pointFrame.h },
          forwardAnchor: true,
        };
      }

      if (id === 'vinicius') {
        // Row 7 (ONDA PEIXE): 0=hands out + small wave, 1=hands out + big rising wave;
        // once the wave launches forward, keep Vinicius in his hands-extended summoning pose (cropped to body only)!
        if (progress < 0.22) return { frame: sp[0], forwardAnchor: true };
        if (progress < 0.44) return { frame: sp[1] || sp[0], forwardAnchor: true };
        const castBase = sp[0];
        const bodyW = Math.min(castBase.w, Math.round(sheet.idleWidth * 1.32));
        return {
          frame: { x: castBase.x, y: castBase.y, w: bodyW, h: castBase.h },
          forwardAnchor: true,
        };
      }

      if (id === 'samuel') {
        // Frames: 0=windup, 1=lean, 2=GIANT HEAD, 3=HEADBUTT DASH + IMPACT, 4=recovery
        if (progress < 0.12) return { frame: sp[0], forwardAnchor: true };
        if (progress < 0.24) return { frame: sp[1] || sp[0], forwardAnchor: true };
        if (progress < 0.42) return { frame: sp[2] || sp[0], forwardAnchor: true };
        if (progress < 0.84) return { frame: sp[3] || sp[0], forwardAnchor: true };
        return { frame: sp[4] || sp[0], forwardAnchor: false };
      }

      if (id === 'paulo') {
        // Frames 0, 1 = Paulo cheering in red yellow-star shirt; Frame 5 = Paulo red shirt idle
        // (Frames 2, 3, 4 are the summoned Lula Assist!)
        if (progress < 0.82) {
          const idx = Math.floor(animTime * 8) % 2;
          return { frame: sp[idx] || sp[0], forwardAnchor: false };
        }
        return { frame: sp[5] || sp[0], forwardAnchor: false };
      }

      if (id === 'michael') {
        // Frames: 0=flex, 1=powerup, 2=dash, 3=MULTI-FIST BARRAGE, 4=flex
        if (progress < 0.12) return { frame: sp[0], forwardAnchor: false };
        if (progress < 0.28) return { frame: sp[1] || sp[0], forwardAnchor: false };
        if (Math.abs(fighter.vx) > 90) {
          return { frame: sp[2] || sp[1], forwardAnchor: true };
        }
        const flurryToggle = Math.floor(animTime * 14) % 2;
        return {
          frame: flurryToggle === 0 ? sp[3] || sp[1] : sp[2] || sp[3],
          forwardAnchor: true,
        };
      }

      const idx = Math.min(sp.length - 1, Math.floor(progress * sp.length));
      return { frame: sp[idx], forwardAnchor: true };
    }
  }
}

/**
 * Draws the official 8-bit sprite sheet frame for a fighter using ctx.drawImage(),
 * strictly pixel-aligned to the street floor with horizontal flip when facing left.
 */
export function drawFighterSprite(
  ctx: CanvasRenderingContext2D,
  fighter: FighterRuntime,
  previewPose = false,
  groundY = GROUND_Y,
  targetIdleHeight = 96
) {
  const sheet = spriteManager.getSheet(fighter.id);
  const { facing, hitFlash, state } = fighter;

  // Ground shadow
  const groundDist = Math.max(0, groundY - fighter.y);
  const shadowScale = Math.max(0.42, 1 - groundDist / 160);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(
    Math.round(fighter.x),
    Math.round(groundY + 2),
    Math.round((fighter.id === 'michael' ? 28 : 24) * shadowScale),
    Math.round(6 * shadowScale),
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  if (!sheet) {
    // Brief unobtrusive loading silhouette while PNG decodes on first frame
    ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.fillRect(Math.round(fighter.x - 16), Math.round(fighter.y - 76), 32, 76);
    return;
  }

  const picked = pickFighterFrame(sheet, fighter, previewPose);
  if (!picked || !picked.frame) return;

  const { frame, forwardAnchor } = picked;
  // Uniform scale anchored to the fighter's IDLE height so wide attacks/specials never shrink the fighter!
  const scale = targetIdleHeight / Math.max(1, sheet.idleHeight);
  const drawW = Math.round(frame.w * scale);
  const drawH = Math.round(frame.h * scale);
  const idleDrawW = Math.round(sheet.idleWidth * scale);

  // Keep torso/back-foot planted when arm/leg/rod extends forward!
  const anchorX = forwardAnchor
    ? Math.round(Math.min(drawW * 0.5, idleDrawW * 0.52))
    : Math.round(drawW * 0.5);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(fighter.x), Math.round(fighter.y));
  if (facing === -1) {
    ctx.scale(-1, 1);
  }

  // Hit flash & 300ms recovery invulnerability flicker feedback
  const flashOn = hitFlash > 0 && Math.floor(hitFlash * 36) % 2 === 0;
  if (flashOn) {
    ctx.filter = 'brightness(2.4) contrast(1.15)';
  } else if (fighter.invulnerableTimer > 0 && Math.floor(fighter.animTime * 28) % 2 === 0) {
    ctx.globalAlpha = 0.52;
  }

  // Draw the crisp 8-bit sprite frame with feet aligned exactly to y = 0 (street floor)!
  ctx.drawImage(
    sheet.canvas,
    frame.x,
    frame.y,
    frame.w,
    frame.h,
    -anchorX,
    -drawH,
    drawW,
    drawH
  );

  ctx.filter = 'none';

  // Crisp pixel block shield shimmer when blocking
  if (state === 'block') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.fillRect(Math.round(idleDrawW * 0.35), Math.round(-drawH * 0.88), 7, Math.round(drawH * 0.72));
    ctx.fillStyle = 'rgba(224, 242, 254, 0.75)';
    ctx.fillRect(Math.round(idleDrawW * 0.35 + 2), Math.round(-drawH * 0.84), 2, Math.round(drawH * 0.64));
  }

  ctx.restore();
}

/**
 * Draws the summoned Lula Assist using the real official Lula frames (Row 7 frames 2, 3, 4)
 * extracted directly from Paulo's sprite sheet!
 */
export function drawLulaAssist(ctx: CanvasRenderingContext2D, assist: AssistEntity) {
  const pauloSheet = spriteManager.getSheet('paulo');
  if (!pauloSheet) return;

  const sp = pauloSheet.animations.special;
  // Frames 2 = Lula running in red "PT" shirt; Frames 3 & 4 = Lula rapid punch flurry!
  let frame: SpriteFrame | undefined;
  if (assist.phase === 'flurry') {
    const toggle = Math.floor(assist.animTime * 15) % 2;
    frame = toggle === 0 ? sp[3] : sp[4];
  } else {
    frame = sp[2];
  }
  if (!frame) return;

  const scale = 96 / Math.max(1, pauloSheet.idleHeight);
  const drawW = Math.round(frame.w * scale);
  const drawH = Math.round(frame.h * scale);

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.44)';
  ctx.beginPath();
  ctx.ellipse(Math.round(assist.x), Math.round(assist.y + 2), 24, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(assist.x), Math.round(assist.y));
  if (assist.facing === -1) {
    ctx.scale(-1, 1);
  }

  ctx.drawImage(
    pauloSheet.canvas,
    frame.x,
    frame.y,
    frame.w,
    frame.h,
    -Math.round(drawW * 0.5),
    -drawH,
    drawW,
    drawH
  );

  ctx.restore();
}

/**
 * Draws Vinicius's ONDA PEIXE advancing water wave & multi-hit slapping giant fish
 * using the official Row 7 frames (1=wave, 2=fish leap, 3=fin slap 1, 4=fin slap 2)
 * cropped cleanly past Vinicius's extended fingertips!
 */
export function drawFishWaveAssist(ctx: CanvasRenderingContext2D, assist: AssistEntity) {
  const viniciusSheet = spriteManager.getSheet('vinicius');
  if (!viniciusSheet) return;

  const sp = viniciusSheet.animations.special;
  let frameIdx = 1;
  if (assist.phase === 'enter') {
    frameIdx = assist.animTime < 0.14 ? 1 : 2;
  } else if (assist.phase === 'flurry') {
    const toggle = Math.floor(assist.animTime * 13) % 2;
    frameIdx = toggle === 0 ? 3 : 4;
  } else {
    frameIdx = 1;
  }

  const rawFrame = sp[frameIdx] || sp[2] || sp[1];
  if (!rawFrame) return;

  // Crop strictly to the blue water wave + giant fish on the right side of Vinicius's hands
  const cropOffset =
    frameIdx === 4
      ? Math.round(viniciusSheet.idleWidth * 1.15)
      : Math.round(viniciusSheet.idleWidth * 1.28);
  const srcX = rawFrame.x + Math.min(cropOffset, Math.max(0, rawFrame.w - 24));
  const srcW = Math.max(24, rawFrame.x + rawFrame.w - srcX);
  const srcY = rawFrame.y;
  const srcH = rawFrame.h;

  const scale = 96 / Math.max(1, viniciusSheet.idleHeight);
  const drawW = Math.round(srcW * scale * 1.08);
  const drawH = Math.round(srcH * scale * 1.08);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(assist.x), Math.round(assist.y));
  if (assist.facing === -1) {
    ctx.scale(-1, 1);
  }

  if (assist.phase === 'exit') {
    ctx.globalAlpha = Math.max(0.2, Math.min(1, assist.timer / 0.28));
  }

  // Crisp 8-bit rushing blue water wave trail skimming the street floor behind the giant fish
  const waveBob = Math.round(Math.sin(assist.animTime * 24) * 2);
  const trailBaseX = -Math.round(drawW * 0.5) - 24;
  px(ctx, trailBaseX, -12 + waveBob, drawW + 26, 12 - waveBob, '#0369a1');
  px(ctx, trailBaseX + 6, -15 + waveBob, drawW + 14, 7, '#0ea5e9');
  px(ctx, trailBaseX + 12, -17 + waveBob, drawW + 4, 4, '#7dd3fc');
  // Animated white pixel sea-foam crests along the rushing wave base
  const foamShift = Math.floor(assist.animTime * 40) % 14;
  for (let fx = trailBaseX + 4; fx < drawW * 0.45; fx += 14) {
    px(ctx, fx + (foamShift % 6), -14 + waveBob, 6, 3, '#e0f2fe');
    px(ctx, fx + 3, -6, 5, 2, '#bae6fd');
  }

  // Draw the official pixel-art wave + giant slapping fish aligned flush with the street floor!
  ctx.drawImage(
    viniciusSheet.canvas,
    srcX,
    srcY,
    srcW,
    srcH,
    -Math.round(drawW * 0.5),
    -drawH + 2,
    drawW,
    drawH
  );

  ctx.restore();
}

/**
 * Draws Lucas's flaming diagonal Peteca meteors & official Row 7 Frame 4 pixel-art fire explosions!
 */
export function drawProjectile(ctx: CanvasRenderingContext2D, proj: Projectile) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(proj.x), Math.round(proj.y));

  if (proj.kind === 'peteca_meteor') {
    const angle = Math.atan2(proj.vy, proj.vx);
    ctx.rotate(angle);
    const flicker = Math.sin(proj.rotation * 2.4) > 0 ? 1 : 0;

    // 1. Streaking pixel-art flame tail behind the falling peteca (-X direction)
    px(ctx, -34 - flicker * 4, -4, 18, 8, '#dc2626');
    px(ctx, -28 - flicker * 2, -6, 22, 12, '#f97316');
    px(ctx, -20, -4, 18, 8, '#facc15');
    px(ctx, -14, -2, 12, 4, '#fef9c3');
    // Detached flying fire sparks in tail
    px(ctx, -40 + flicker * 3, -7, 4, 3, '#f97316');
    px(ctx, -36 - flicker * 2, 5, 4, 3, '#facc15');
    px(ctx, -26, -9 - flicker, 3, 3, '#ef4444');
    px(ctx, -24, 7 + flicker, 3, 3, '#fb923c');

    // 2. Crisp 8-bit blazing shuttlecock/peteca feathers (fanned behind leather pad)
    px(ctx, -12, -8, 12, 16, '#0f172a');
    px(ctx, -10, -7, 10, 14, '#f97316');
    px(ctx, -9, -5, 9, 10, '#ffffff');
    px(ctx, -8, -4, 6, 3, '#e2e8f0');
    px(ctx, -8, 1, 6, 3, '#e2e8f0');
    // Feather rib lines
    px(ctx, -9, -1, 7, 2, '#94a3b8');

    // 3. Bold red peteca leather pad nose (+X direction leading impact)
    px(ctx, 0, -6, 10, 12, '#0f172a');
    px(ctx, 1, -5, 8, 10, '#dc2626');
    px(ctx, 3, -4, 5, 8, '#ef4444');
    px(ctx, 5, -3, 3, 3, '#fca5a5');
    px(ctx, 1, 2, 7, 3, '#991b1b');
    // White-hot leading impact glow
    px(ctx, 9, -3, 3, 6, '#fef08a');
    px(ctx, 11, -1, 2, 2, '#ffffff');
  } else if (proj.kind === 'peteca_explosion') {
    const lucasSheet = spriteManager.getSheet('lucas');
    const expFrame = lucasSheet?.animations.special[4];
    const progress = Math.max(0, Math.min(1, 1 - proj.life / 0.34));
    const alpha = progress > 0.65 ? Math.max(0, (1 - progress) / 0.35) : 1;
    const popScale = 0.78 + progress * 0.38;
    ctx.globalAlpha = alpha;
    if (proj.facing === -1) {
      ctx.scale(-1, 1);
    }

    if (lucasSheet && expFrame) {
      const baseScale = 86 / Math.max(1, lucasSheet.idleHeight);
      const drawW = Math.round(expFrame.w * baseScale * popScale);
      const drawH = Math.round(expFrame.h * baseScale * popScale);
      ctx.drawImage(
        lucasSheet.canvas,
        expFrame.x,
        expFrame.y,
        expFrame.w,
        expFrame.h,
        -Math.round(drawW * 0.5),
        -Math.round(drawH * 0.58),
        drawW,
        drawH
      );
    } else {
      const r = Math.round(14 * popScale);
      px(ctx, -r, -r, r * 2, r * 2, '#ea580c');
      px(ctx, -Math.round(r * 0.7), -Math.round(r * 0.7), Math.round(r * 1.4), Math.round(r * 1.4), '#facc15');
      px(ctx, -Math.round(r * 0.35), -Math.round(r * 0.35), Math.round(r * 0.7), Math.round(r * 0.7), '#ffffff');
    }
  }

  ctx.restore();
}

/**
 * Draws Stage 1: Rua Lambari across the entire 1.5x scrolling world (WORLD_W = 720px),
 * preserving exact 16:9 proportions with zero distortion and slight overscan so camera shake never reveals black edges!
 */
export function drawRuaLambariStage(ctx: CanvasRenderingContext2D) {
  ctx.imageSmoothingEnabled = false;
  const bgImg = spriteManager.getStageBackground();
  if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
    const overscanX = 8;
    const drawW = WORLD_W + overscanX * 2; // 736px
    const aspect = bgImg.naturalHeight / bgImg.naturalWidth; // exact 9/16
    const drawH = Math.round(drawW * aspect); // 414px (zero distortion!)
    // Anchor vertically so curb sits at y~230, asphalt fills y=230..270+, and GROUND_Y=250 is centered on the street
    const drawY = -117;
    ctx.drawImage(bgImg, -overscanX, drawY, drawW, drawH);
    return;
  }

  // Brief fallback while cenario_lambari.png decodes
  px(ctx, -12, -12, WORLD_W + 24, 220, '#4f9be8');
  px(ctx, -12, 208, WORLD_W + 24, 22, '#a59e8c');
  px(ctx, -12, 230, WORLD_W + 24, STAGE_H - 210, '#696d70');
}

/**
 * Draws falling / grounded pixel-art bonus items (Espetinho +HP & Energético +ESPECIAL)
 * with glowing aura, orbiting pixel sparkles, and rapid blinking during the last 2 seconds!
 */
export function drawBonusItem(ctx: CanvasRenderingContext2D, item: BonusItem) {
  // Blink rapidly during final 2 seconds before disappearing
  if (item.isGrounded && item.life <= 2.0 && Math.floor(item.animTime * 16) % 2 === 0) {
    return;
  }

  const isHeal = item.kind === 'espetinho';
  const groundDist = Math.max(0, GROUND_Y - item.y);
  const shadowScale = Math.max(0.35, 1 - groundDist / 220);

  // Ground shadow on the Rua Lambari asphalt
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(
    Math.round(item.x),
    Math.round(GROUND_Y + 2),
    Math.round(14 * shadowScale),
    Math.round(4 * shadowScale),
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  const bob = item.isGrounded ? Math.round(Math.sin(item.animTime * 7) * 2.5) : 0;
  const cx = Math.round(item.x);
  const cy = Math.round(item.y - 16 + bob);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(cx, cy);

  // Pulsing pixel aura glow behind item
  const pulse = 0.5 + 0.5 * Math.sin(item.animTime * 10);
  const auraR = Math.round(15 + pulse * 3);
  ctx.fillStyle = isHeal ? 'rgba(74, 222, 128, 0.28)' : 'rgba(250, 204, 21, 0.30)';
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = isHeal ? 'rgba(134, 239, 172, 0.75)' : 'rgba(254, 240, 138, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, auraR - 3, 0, Math.PI * 2);
  ctx.stroke();

  // Orbiting 8-bit sparkle pixels
  for (let i = 0; i < 4; i++) {
    const ang = item.animTime * 4.5 + (i * Math.PI) / 2;
    const sx = Math.round(Math.cos(ang) * 14);
    const sy = Math.round(Math.sin(ang) * 12);
    px(ctx, sx - 1, sy - 1, 3, 3, i % 2 === 0 ? '#ffffff' : isHeal ? '#4ade80' : '#facc15');
  }

  if (isHeal) {
    // 1. ESPETINHO / PÃO DE QUEIJO (+15% HP) — appetizing diagonal pixel-art skewer!
    // Wooden skewer stick sticking out bottom-left -> top-right
    for (let s = -10; s <= 10; s += 2) {
      px(ctx, s - 1, -s - 1, 4, 4, '#0f172a');
    }
    for (let s = -10; s <= 10; s += 2) {
      px(ctx, s, -s, 2, 2, '#f5d0a9');
    }

    // Chunk 1 (bottom-left): Golden roasted meat cube
    px(ctx, -8, 1, 9, 8, '#0f172a');
    px(ctx, -7, 2, 7, 6, '#9a3412');
    px(ctx, -6, 3, 5, 3, '#c2410c');
    px(ctx, -5, 3, 2, 2, '#fdba74');

    // Chunk 2 (center): Crispy golden Pão de Queijo ball!
    px(ctx, -4, -5, 9, 9, '#0f172a');
    px(ctx, -3, -4, 7, 7, '#f59e0b');
    px(ctx, -2, -3, 5, 4, '#fde047');
    px(ctx, -1, -3, 2, 2, '#fef9c3');

    // Chunk 3 (top-right): Juicy seasoned meat + green herb pixel
    px(ctx, 1, -10, 9, 8, '#0f172a');
    px(ctx, 2, -9, 7, 6, '#9a3412');
    px(ctx, 3, -8, 5, 3, '#ea580c');
    px(ctx, 4, -8, 2, 2, '#4ade80');
  } else {
    // 2. ENERGÉTICO (+50% ESPECIAL) — iconic electric-blue & gold 8-bit energy drink can!
    // Outer black pixel border
    px(ctx, -8, -12, 16, 24, '#0f172a');
    // Silver can top rim & pull tab
    px(ctx, -6, -11, 12, 3, '#cbd5e1');
    px(ctx, -4, -10, 8, 1, '#ffffff');
    px(ctx, -1, -12, 3, 2, '#94a3b8');
    // Electric-blue / deep navy can body
    px(ctx, -7, -8, 14, 17, '#1d4ed8');
    px(ctx, -7, -8, 4, 17, '#38bdf8'); // left specular highlight
    px(ctx, 3, -8, 4, 17, '#1e3a8a'); // right shadow
    // Bold yellow-gold band + crisp pixel lightning bolt right in the center!
    px(ctx, -7, -2, 14, 7, '#0f172a');
    px(ctx, -6, -1, 12, 5, '#0284c7');
    // Pixel lightning bolt
    px(ctx, 0, -6, 4, 3, '#facc15');
    px(ctx, -2, -3, 5, 3, '#fde047');
    px(ctx, -1, 0, 5, 3, '#facc15');
    px(ctx, -3, 3, 4, 3, '#fef08a');
    // Silver bottom rim
    px(ctx, -6, 9, 12, 2, '#94a3b8');
    px(ctx, -5, 9, 7, 1, '#e2e8f0');
  }

  ctx.restore();
}

/**
 * Draws the iconic Brazilian Vira-lata Caramelo sprinting across Rua Lambari
 * with a lively 4-frame pixel-art gallop animation!
 */
export function drawCarameloDog(ctx: CanvasRenderingContext2D, dog: CarameloDog) {
  if (!dog.active) return;

  const frame = Math.floor(dog.animTime * 14) % 4;
  const bounceY = frame === 1 || frame === 3 ? -3 : 0;

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(Math.round(dog.x), Math.round(dog.y + 2), 18, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(dog.x), Math.round(dog.y + bounceY));
  if (dog.facing === -1) {
    ctx.scale(-1, 1);
  }

  // Animated tail wagging up behind rump
  const tailWag = frame % 2 === 0 ? -1 : 2;
  px(ctx, -22, -20 + tailWag, 7, 4, '#0f172a');
  px(ctx, -21, -19 + tailWag, 5, 2, '#d97706');
  px(ctx, -22, -21 + tailWag, 3, 2, '#fde68a');

  // 4-frame galloping back & front legs
  const legOffsets: [number, number, number, number][] = [
    [-14, -7, 8, 14], // Frame 0: full stretch
    [-10, -4, 4, 9],  // Frame 1: mid stride
    [-7, -1, 1, 5],   // Frame 2: tucked bound
    [-12, -5, 6, 12], // Frame 3: push off
  ];
  const [bl1, bl2, fl1, fl2] = legOffsets[frame];

  // Far legs (darker caramel)
  px(ctx, bl2 - 1, -10, 5, 10, '#0f172a');
  px(ctx, bl2, -9, 3, 8, '#b45309');
  px(ctx, fl2 - 1, -10, 5, 10, '#0f172a');
  px(ctx, fl2, -9, 3, 8, '#b45309');

  // Torso (warm caramel coat + lighter cream belly)
  px(ctx, -17, -20, 28, 13, '#0f172a');
  px(ctx, -16, -19, 26, 10, '#d97706');
  px(ctx, -15, -18, 24, 5, '#f59e0b');
  px(ctx, -11, -11, 17, 3, '#fde68a'); // cream belly

  // Near legs (bright caramel + cream paws)
  px(ctx, bl1 - 1, -10, 5, 10, '#0f172a');
  px(ctx, bl1, -9, 3, 7, '#f59e0b');
  px(ctx, bl1, -3, 4, 2, '#fde68a');

  px(ctx, fl1 - 1, -10, 5, 10, '#0f172a');
  px(ctx, fl1, -9, 3, 7, '#f59e0b');
  px(ctx, fl1, -3, 4, 2, '#fde68a');

  // Head & expressive caramel snout
  px(ctx, 7, -28, 15, 13, '#0f172a');
  px(ctx, 8, -27, 13, 11, '#f59e0b');
  px(ctx, 18, -24, 8, 8, '#0f172a');
  px(ctx, 18, -23, 7, 6, '#fde68a'); // cream muzzle
  // Shiny black nose
  px(ctx, 23, -24, 3, 3, '#0f172a');
  // Happy eye + white glint
  px(ctx, 14, -25, 3, 3, '#0f172a');
  px(ctx, 15, -25, 1, 1, '#ffffff');
  // Floppy dark-brown ear bouncing as it runs
  px(ctx, 8, -26 + (frame % 2), 5, 7, '#0f172a');
  px(ctx, 9, -25 + (frame % 2), 3, 5, '#78350f');
  // Happy pink tongue flopping out!
  px(ctx, 19, -17, 4, 3 + (frame % 2), '#fb7185');
  // Cute red street bandana / collar accent
  px(ctx, 7, -16, 8, 3, '#dc2626');

  ctx.restore();
}

/**
 * Draws the classic white Brazilian boxy hatchback ("CARRO DO OVO" — Uno/Gol quadrado)
 * slowly cruising along the background sidewalk line behind the fighters with roof megaphone,
 * "30 OVOS R$ 10" sign, floating musical notes, and "OLHA O CARRO DO OVO!" comic bubble!
 */
export function drawEggCar(ctx: CanvasRenderingContext2D, car: EggCar) {
  if (!car.active) return;

  const engineBob = Math.floor(car.animTime * 10) % 2 === 0 ? 0 : -1;
  const cx = Math.round(car.x);
  const cy = Math.round(car.y);

  // Subtle shadow along the curb line
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.fillRect(cx - 45, cy - 2, 90, 5);

  // 1. Car body (oriented in travel direction)
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(cx, cy + engineBob);
  if (car.facing === -1) {
    ctx.scale(-1, 1);
  }

  // Roof megaphone (alto-falante) mounted on a roof bar!
  px(ctx, -10, -41, 20, 3, '#334155');
  px(ctx, -3, -49, 10, 8, '#0f172a');
  px(ctx, -2, -48, 8, 6, '#94a3b8');
  px(ctx, 6, -51, 8, 12, '#0f172a');
  px(ctx, 7, -50, 6, 10, '#e2e8f0');
  px(ctx, 11, -49, 3, 8, '#dc2626'); // classic red speaker horn inside!

  // Animated sound wave arcs pulsing from the megaphone
  const wavePhase = Math.floor(car.animTime * 8) % 3;
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.5;
  for (let w = 0; w <= wavePhase; w++) {
    ctx.beginPath();
    ctx.arc(15, -45, 4 + w * 4, -0.65, 0.65);
    ctx.stroke();
  }

  // Classic boxy white Uno/Gol quadrado upper cabin
  px(ctx, -34, -38, 52, 16, '#0f172a');
  px(ctx, -33, -37, 50, 15, '#f8fafc');
  // Tinted square side windows + windshield
  px(ctx, -29, -35, 14, 11, '#1e293b');
  px(ctx, -27, -34, 4, 4, '#38bdf8');
  px(ctx, -12, -35, 15, 11, '#1e293b');
  px(ctx, -10, -34, 4, 4, '#38bdf8');
  px(ctx, 6, -35, 10, 11, '#0f172a');
  px(ctx, 7, -34, 8, 9, '#38bdf8');

  // Boxy white lower body & flat hood
  px(ctx, -42, -23, 84, 17, '#0f172a');
  px(ctx, -41, -22, 82, 14, '#f8fafc');
  px(ctx, -41, -13, 82, 5, '#cbd5e1'); // lower shadow trim
  // Black plastic bumpers (front & back)
  px(ctx, -44, -13, 6, 6, '#1e293b');
  px(ctx, 38, -13, 6, 6, '#1e293b');
  // Square retro headlight + orange turn blinker & red tail light
  px(ctx, 37, -20, 4, 5, '#fef08a');
  px(ctx, 39, -15, 3, 2, '#f97316');
  px(ctx, -41, -20, 4, 6, '#ef4444');

  // Spinning retro pixel wheels
  const wheelSpin = Math.floor(car.animTime * 14) % 2;
  for (const wx of [-26, 24]) {
    px(ctx, wx - 8, -12, 16, 13, '#0f172a');
    px(ctx, wx - 6, -10, 12, 9, '#334155');
    px(ctx, wx - 3, -8, 6, 5, '#cbd5e1');
    if (wheelSpin === 0) {
      px(ctx, wx - 1, -9, 2, 7, '#0f172a');
    } else {
      px(ctx, wx - 4, -6, 8, 2, '#0f172a');
    }
  }

  ctx.restore();

  // 2. Always-readable side sign "30 OVOS R$ 10" & comic bubble "OLHA O CARRO DO OVO!" (never mirrored!)
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(cx, cy + engineBob);

  // Yellow promo sign right on the side door
  px(ctx, -23, -21, 46, 10, '#0f172a');
  px(ctx, -22, -20, 44, 8, '#fde047');
  ctx.font = 'bold 5.5px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#991b1b';
  ctx.fillText('30 OVOS R$10', 0, -15.5);

  // Floating pixel musical notes drifting up from the megaphone!
  const noteBob = Math.sin(car.animTime * 6) * 3;
  ctx.font = 'bold 9px monospace';
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2.5;
  ctx.strokeText('♪', -22, -52 + noteBob);
  ctx.fillText('♪', -22, -52 + noteBob);
  ctx.strokeText('♫', 24, -56 - noteBob);
  ctx.fillText('♫', 24, -56 - noteBob);

  // Retro comic speech balloon: "OLHA O CARRO DO OVO!"
  const bx = 0;
  const by = -68 + Math.round(Math.sin(car.animTime * 5) * 1.5);
  px(ctx, bx - 64, by - 9, 128, 16, '#0f172a');
  px(ctx, bx - 62, by - 7, 124, 12, '#ffffff');
  // Speech balloon tail pointing down to megaphone
  px(ctx, bx - 3, by + 7, 6, 4, '#0f172a');
  px(ctx, bx - 2, by + 5, 4, 4, '#ffffff');

  ctx.font = 'bold 5.5px "Press Start 2P", monospace';
  ctx.fillStyle = '#0f172a';
  ctx.fillText('OLHA O CARRO DO OVO!', bx, by - 0.5);

  ctx.restore();
}

/**
 * Draws particles & pixel comic popups ("POW!", "BLOCK!", etc.)
 */
export function drawEffects(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
  popups: ComicPopup[]
) {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;

    if (p.shape === 'air_ring') {
      // Crisp 8-bit expanding pixel-art air ring & cloud puff beneath feet on Double Jump!
      const progress = 1 - alpha;
      const rx = Math.round(10 + progress * 22);
      const ry = Math.round(3 + progress * 5);
      const cx = Math.round(p.x);
      const cy = Math.round(p.y);

      // Dark pixel outline ring
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - rx - 1, cy - 2, rx * 2 + 2, 5);
      ctx.fillRect(cx - Math.round(rx * 0.72) - 1, cy - ry - 1, Math.round(rx * 1.44) + 2, 3);
      ctx.fillRect(cx - Math.round(rx * 0.72) - 1, cy + ry - 1, Math.round(rx * 1.44) + 2, 3);

      // Bright sky-blue / white inner pixel air ring
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(cx - rx, cy - 1, rx * 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - Math.round(rx * 0.7), cy - ry, Math.round(rx * 1.4), 2);
      ctx.fillRect(cx - Math.round(rx * 0.7), cy + ry - 1, Math.round(rx * 1.4), 2);
      // Side pixel cloud puffs
      ctx.fillRect(cx - rx - 3, cy - 2, 4, 4);
      ctx.fillRect(cx + rx - 1, cy - 2, 4, 4);
      continue;
    }

    ctx.fillStyle = '#0f0f14';
    ctx.fillRect(
      Math.round(p.x - 1),
      Math.round(p.y - 1),
      Math.round(p.size + 2),
      Math.round(p.size + 2)
    );
    ctx.fillStyle = p.color;
    ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(p.size), Math.round(p.size));
  }
  ctx.globalAlpha = 1;

  for (const pop of popups) {
    const progress = 1 - pop.life / pop.maxLife;
    const alpha = progress > 0.72 ? Math.max(0, 1 - (progress - 0.72) / 0.28) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(pop.x), Math.round(pop.y));
    const bounceScale = progress < 0.15 ? 0.6 + (progress / 0.15) * 0.55 : pop.scale;
    ctx.scale(bounceScale, bounceScale);

    if (pop.text === 'POW!' || pop.text === 'K.O.!' || pop.text === 'CRACK!') {
      ctx.fillStyle = '#facc15';
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        ctx.fillRect(Math.cos(ang) * 14 - 3, Math.sin(ang) * 10 - 3, 6, 6);
      }
    }

    ctx.font = 'bold 11px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = pop.outlineColor;
    ctx.strokeText(pop.text, 0, 0);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, 0, 0);
    ctx.restore();
  }
}
