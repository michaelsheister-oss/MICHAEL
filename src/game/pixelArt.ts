import { ProcessedFighterSheet, SpriteFrame, spriteManager } from './spriteManager';
import { AssistEntity, ComicPopup, FighterId, FighterRuntime, Particle, Projectile } from './types';

export const STAGE_W = 480;
export const STAGE_H = 270;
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

  // Hit flash visual feedback
  const flashOn = hitFlash > 0 && Math.floor(hitFlash * 36) % 2 === 0;
  if (flashOn) {
    ctx.filter = 'brightness(2.4) contrast(1.15)';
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
 * Draws Stage 1: Rua Lambari — 100% pixel-art background covering the entire canvas!
 */
export function drawRuaLambariStage(ctx: CanvasRenderingContext2D) {
  ctx.imageSmoothingEnabled = false;
  const bgImg = spriteManager.getStageBackground();
  if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
    ctx.drawImage(bgImg, 0, 0, STAGE_W, STAGE_H);
    return;
  }

  // Brief fallback while cenario_lambari.png decodes
  px(ctx, 0, 0, STAGE_W, 208, '#4f9be8');
  px(ctx, 0, 208, STAGE_W, 20, '#a59e8c');
  px(ctx, 0, 228, STAGE_W, STAGE_H - 228, '#696d70');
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
