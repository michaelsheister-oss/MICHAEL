import { ProcessedFighterSheet, SpriteFrame, spriteManager } from './spriteManager';
import {
  AssistEntity,
  BonusItem,
  CarameloDog,
  ComicPopup,
  EggCar,
  FighterId,
  FighterRuntime,
  MascotRuntime,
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

  if (id === 'loira') {
    // Haunted cyan-midnight portrait backdrop with glowing moonlight aura
    const grad = ctx.createRadialGradient(
      canvasWidth * 0.5,
      canvasHeight * 0.35,
      4,
      canvasWidth * 0.5,
      canvasHeight * 0.5,
      canvasWidth * 0.65
    );
    grad.addColorStop(0, '#0e4f6b');
    grad.addColorStop(0.65, '#071b30');
    grad.addColorStop(1, '#020612');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    const loira = spriteManager.getLoiraSheet();
    if (loira && loira.idle[0]) {
      const f = loira.idle[0];
      const headH = Math.round(f.h * 0.58);
      const cropW = Math.round(f.w * 0.72);
      const cropX = f.x + Math.round((f.w - cropW) / 2);
      ctx.drawImage(loira.canvas, cropX, f.y, cropW, headH, 0, 2, canvasWidth, canvasHeight);
      return;
    }

    // Crisp fallback portrait while sprite sheet loads
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(14, 10, 44, 46);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(22, 18, 28, 30);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(27, 29, 5, 4);
    ctx.fillRect(40, 29, 5, 4);
    return;
  }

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
  if (fighter.id === 'loira') {
    drawLoiraBossSprite(ctx, fighter, groundY, targetIdleHeight);
    return;
  }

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
 * Draws the Secret Final Boss "LOIRA DO BONFIM" floating eternally above the Rua Lambari asphalt
 * with cyan ghostly aura, glowing eyes, teleport mist vanish/reappear, and dissolution into rising souls on KO!
 */
function drawLoiraBossSprite(
  ctx: CanvasRenderingContext2D,
  fighter: FighterRuntime,
  groundY: number,
  targetIdleHeight: number
) {
  const sheet = spriteManager.getLoiraSheet();
  const { facing, hitFlash, state, animTime, stateTimer, stateDuration } = fighter;
  const tpPhase = fighter.teleportPhase ?? 'none';

  // Smooth supernatural hover — feet NEVER touch the ground!
  const hoverBob = -11 + Math.sin(animTime * 4.6) * 4.8;
  const drawBaseY = fighter.y + hoverBob;

  // Spectral blue-cyan shadow on the asphalt below her floating dress
  const shadowPulse = 0.75 + 0.25 * Math.sin(animTime * 4.6);
  ctx.fillStyle = 'rgba(8, 145, 178, 0.32)';
  ctx.beginPath();
  ctx.ellipse(
    Math.round(fighter.x),
    Math.round(groundY + 2),
    Math.round(24 * shadowPulse),
    5,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Pulsing cyan ghostly aura halo behind her
  if (state !== 'ko' || animTime < 1.1) {
    const auraAlpha = state === 'ko' ? Math.max(0, 1 - animTime / 1.1) * 0.28 : 0.22 + 0.09 * Math.sin(animTime * 7);
    const auraGrad = ctx.createRadialGradient(
      Math.round(fighter.x),
      Math.round(drawBaseY - 48),
      6,
      Math.round(fighter.x),
      Math.round(drawBaseY - 48),
      44
    );
    auraGrad.addColorStop(0, `rgba(34, 211, 238, ${auraAlpha.toFixed(2)})`);
    auraGrad.addColorStop(0.65, `rgba(14, 165, 233, ${(auraAlpha * 0.5).toFixed(2)})`);
    auraGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(Math.round(fighter.x), Math.round(drawBaseY - 48), 44, 0, Math.PI * 2);
    ctx.fill();
  }

  if (!sheet) {
    // Brief ghostly silhouette while sprite sheet finishes decoding
    ctx.fillStyle = 'rgba(165, 243, 252, 0.65)';
    ctx.fillRect(Math.round(fighter.x - 14), Math.round(drawBaseY - 82), 28, 74);
    return;
  }

  const progress =
    stateDuration > 0 ? Math.max(0, Math.min(0.999, 1 - stateTimer / stateDuration)) : 0;

  let frame: SpriteFrame | undefined = sheet.idle[0];
  let extraAlpha = 1;
  let forwardAnchor = false;

  if (tpPhase === 'vanish') {
    frame = sheet.moveTeleport[1] || sheet.idle[0];
    extraAlpha = 0.58;
  } else if (tpPhase === 'reappear') {
    frame = sheet.moveTeleport[2] || sheet.moveTeleport[3] || sheet.idle[0];
    extraAlpha = 0.72;
  } else if (state === 'ko') {
    // Dissolves into rising cyan soul wisps and sparkling stardust!
    if (animTime < 0.35) {
      frame = sheet.hurtDefeat[1] || sheet.hurtDefeat[0];
      extraAlpha = 0.9;
    } else if (animTime < 0.85) {
      frame = sheet.hurtDefeat[2] || sheet.hurtDefeat[1];
      extraAlpha = 0.82;
    } else if (animTime < 1.35) {
      frame = sheet.hurtDefeat[3] || sheet.hurtDefeat[2];
      extraAlpha = Math.max(0, 1 - (animTime - 0.85) / 0.5);
    } else {
      return; // Completely vanished into the night sky!
    }
  } else if (state === 'special') {
    const sp = sheet.special;
    if (progress < 0.28) {
      frame = sp[0];
    } else if (progress < 0.48) {
      frame = sp[1] || sp[0];
      forwardAnchor = true;
    } else if (progress < 0.82) {
      // Crop body portion of frame 2/1 so live ONDA DE ALMAS projectiles fly cleanly across screen
      const base = sp[1] || sp[0];
      frame = base;
      forwardAnchor = true;
    } else {
      frame = sp[3] ? { x: sp[3].x, y: sp[3].y, w: Math.min(sp[3].w, Math.round(sheet.idleWidth * 1.15)), h: sp[3].h } : sp[1];
      forwardAnchor = true;
    }
  } else if (state === 'punch' || state === 'kick') {
    const atk = sheet.attacks;
    if (state === 'kick') {
      // Spectral cast pose
      const idx = progress < 0.3 ? 0 : progress < 0.65 ? 1 : 2;
      const base = atk[idx] || atk[0];
      if (idx === 2 && base) {
        frame = { x: base.x, y: base.y, w: Math.min(base.w, Math.round(sheet.idleWidth * 1.2)), h: base.h };
      } else {
        frame = base;
      }
      forwardAnchor = true;
    } else {
      const idx = progress < 0.45 ? 1 : 3;
      frame = atk[idx] || atk[0];
      forwardAnchor = true;
    }
  } else if (state === 'hurt') {
    frame = sheet.hurtDefeat[0] || sheet.idle[0];
  } else if (state === 'walk' || state === 'jump') {
    frame = sheet.moveTeleport[0] || sheet.idle[0];
  } else if (state === 'block') {
    frame = sheet.moveTeleport[3] || sheet.idle[0];
  } else {
    frame = safeLoopFrame(sheet.idle, animTime * 6, sheet.idle[0]);
  }

  if (!frame) return;

  const scale = (targetIdleHeight * 1.04) / Math.max(1, sheet.idleHeight);
  const drawW = Math.round(frame.w * scale);
  const drawH = Math.round(frame.h * scale);
  const idleDrawW = Math.round(sheet.idleWidth * scale);
  const anchorX = forwardAnchor
    ? Math.round(Math.min(drawW * 0.5, idleDrawW * 0.52))
    : Math.round(drawW * 0.5);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(fighter.x), Math.round(drawBaseY));
  if (facing === -1) {
    ctx.scale(-1, 1);
  }

  const flashOn = hitFlash > 0 && Math.floor(hitFlash * 36) % 2 === 0;
  if (flashOn) {
    ctx.filter = 'brightness(2.2) contrast(1.15)';
  } else {
    ctx.globalAlpha = extraAlpha * (fighter.invulnerableTimer > 0 && Math.floor(animTime * 26) % 2 === 0 ? 0.5 : 1);
  }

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

  // Spectral cyan shield shimmer when blocking
  if (state === 'block') {
    ctx.fillStyle = 'rgba(34, 211, 238, 0.38)';
    ctx.fillRect(Math.round(idleDrawW * 0.34), Math.round(-drawH * 0.88), 8, Math.round(drawH * 0.74));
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
  } else if (proj.kind === 'spectral_skull' || proj.kind === 'soul_wave') {
    const isWave = proj.kind === 'soul_wave';
    const loiraSheet = spriteManager.getLoiraSheet();
    const bob = Math.sin(proj.rotation * 1.4) * (isWave ? 3.5 : 2);
    ctx.translate(0, Math.round(bob));
    if (proj.facing === -1) {
      ctx.scale(-1, 1);
    }

    // Glowing cyan spirit aura behind skull/soul
    const glowR = isWave ? 24 : 15;
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, glowR);
    grad.addColorStop(0, 'rgba(165, 243, 252, 0.72)');
    grad.addColorStop(0.55, 'rgba(34, 211, 238, 0.35)');
    grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Trailing cyan ectoplasm streaks behind projectile
    px(ctx, isWave ? -34 : -22, -4, isWave ? 28 : 16, 8, 'rgba(34, 211, 238, 0.55)');
    px(ctx, isWave ? -26 : -16, -2, isWave ? 22 : 12, 4, 'rgba(207, 250, 254, 0.85)');

    const fxIdx = isWave && Math.floor(proj.id) % 2 === 1 ? 1 : 0; // 0 = flying skull, 1 = ghost wisp
    const fxFrame = loiraSheet?.fx[fxIdx] || loiraSheet?.fx[0];
    if (loiraSheet && fxFrame) {
      const targetSize = isWave ? 42 : 28;
      const sc = targetSize / Math.max(fxFrame.w, fxFrame.h);
      const dw = Math.round(fxFrame.w * sc);
      const dh = Math.round(fxFrame.h * sc);
      ctx.drawImage(
        loiraSheet.canvas,
        fxFrame.x,
        fxFrame.y,
        fxFrame.w,
        fxFrame.h,
        -Math.round(dw / 2),
        -Math.round(dh / 2),
        dw,
        dh
      );
    } else {
      // Crisp pixel skull fallback
      const r = isWave ? 11 : 7;
      px(ctx, -r, -r, r * 2, r * 2, '#cffafe');
      px(ctx, -r + 2, -r + 3, 4, 4, '#083344');
      px(ctx, 2, -r + 3, 4, 4, '#083344');
    }
  } else if (proj.kind === 'mascot_bullet') {
    if (proj.facing === -1) ctx.scale(-1, 1);
    // Bright pixel muzzle tracer streak + brass 8-bit bullet
    px(ctx, -18, -2, 14, 4, 'rgba(254, 240, 138, 0.55)');
    px(ctx, -11, -1, 10, 2, '#ffffff');
    px(ctx, -4, -3, 10, 6, '#0f172a');
    px(ctx, -3, -2, 8, 4, '#f59e0b');
    px(ctx, 1, -2, 4, 2, '#fef08a');
  } else if (proj.kind === 'mascot_snowball') {
    // Frosty icy aura + crisp pixel snowball
    ctx.fillStyle = 'rgba(125, 211, 252, 0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    px(ctx, -6, -6, 12, 12, '#0f172a');
    px(ctx, -5, -5, 10, 10, '#bae6fd');
    px(ctx, -5, -5, 8, 8, '#ffffff');
    px(ctx, -3, -3, 3, 3, '#e0f2fe');
    px(ctx, 2, 2, 3, 3, '#38bdf8');
  } else if (proj.kind === 'mascot_soccer_ball') {
    // Spinning classic black-and-white pixel soccer ball!
    ctx.rotate(proj.rotation);
    px(ctx, -7, -7, 14, 14, '#0f172a');
    px(ctx, -6, -6, 12, 12, '#f8fafc');
    px(ctx, -2, -2, 4, 4, '#0f172a');
    px(ctx, -6, -2, 2, 4, '#0f172a');
    px(ctx, 4, -2, 2, 4, '#0f172a');
    px(ctx, -2, -6, 4, 2, '#0f172a');
    px(ctx, -2, 4, 4, 2, '#0f172a');
    px(ctx, -4, -4, 2, 2, '#cbd5e1');
  }

  ctx.restore();
}

/**
 * Draws Stage 1: Rua Lambari across the entire 1.5x scrolling world (WORLD_W = 720px).
 * When hauntedNight is true (Secret Boss: Loira do Bonfim), transforms Rua Lambari into a
 * Haunted Night with dark blue nocturnal filter, glowing Full Moon, stars, and drifting blue-green mist!
 */
export function drawRuaLambariStage(
  ctx: CanvasRenderingContext2D,
  hauntedNight = false,
  animTime = 0
) {
  ctx.imageSmoothingEnabled = false;
  const bgImg = spriteManager.getStageBackground();
  if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
    const overscanX = 8;
    const drawW = WORLD_W + overscanX * 2; // 736px
    const aspect = bgImg.naturalHeight / bgImg.naturalWidth; // exact 9/16
    const drawH = Math.round(drawW * aspect); // 414px (zero distortion!)
    const drawY = -117;
    ctx.drawImage(bgImg, -overscanX, drawY, drawW, drawH);
  } else {
    px(ctx, -12, -12, WORLD_W + 24, 220, hauntedNight ? '#0a1633' : '#4f9be8');
    px(ctx, -12, 208, WORLD_W + 24, 22, '#a59e8c');
    px(ctx, -12, 230, WORLD_W + 24, STAGE_H - 210, '#696d70');
  }

  if (!hauntedNight) return;

  // --- HAUNTED NIGHT OVERLAY (NOITE ASSOMBRADA NA RUA LAMBARI) ---
  // 1. Deep nocturnal blue atmospheric tint across entire scrolling world
  const nightGrad = ctx.createLinearGradient(0, -40, 0, STAGE_H + 20);
  nightGrad.addColorStop(0, 'rgba(3, 10, 32, 0.78)');
  nightGrad.addColorStop(0.55, 'rgba(6, 18, 48, 0.62)');
  nightGrad.addColorStop(1, 'rgba(4, 20, 38, 0.55)');
  ctx.fillStyle = nightGrad;
  ctx.fillRect(-30, -40, WORLD_W + 60, STAGE_H + 80);

  // 2. Twinkling pixel stars in the haunted sky
  const starCoords: Array<[number, number]> = [
    [54, 24], [118, 42], [174, 18], [238, 36], [298, 22], [430, 28],
    [492, 46], [556, 20], [622, 34], [678, 26], [142, 64], [588, 58],
  ];
  for (let i = 0; i < starCoords.length; i++) {
    const [sx, sy] = starCoords[i];
    const twinkle = Math.sin(animTime * 4 + i * 1.7) > -0.25 ? 1 : 0.35;
    ctx.fillStyle = `rgba(224, 242, 254, ${twinkle})`;
    ctx.fillRect(sx, sy, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? 3 : 2);
  }

  // 3. Giant glowing pixel-art Full Moon (Lua Cheia) hovering over Rua Lambari!
  const moonX = Math.round(WORLD_W * 0.52);
  const moonY = 58;
  const moonHalo = ctx.createRadialGradient(moonX, moonY, 18, moonX, moonY, 72);
  moonHalo.addColorStop(0, 'rgba(186, 230, 253, 0.42)');
  moonHalo.addColorStop(0.5, 'rgba(34, 211, 238, 0.16)');
  moonHalo.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = moonHalo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 72, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(moonX - 3, moonY - 3, 19, 0, Math.PI * 2);
  ctx.fill();
  // Subtle pixel craters on the moon
  px(ctx, moonX - 10, moonY - 8, 6, 5, '#bae6fd');
  px(ctx, moonX + 6, moonY - 4, 5, 5, '#cbd5e1');
  px(ctx, moonX - 4, moonY + 7, 7, 4, '#bae6fd');

  // 4. Drifting blue-green cemetery mist floating low along the Rua Lambari asphalt!
  const mistShift1 = (animTime * 22) % 160;
  const mistShift2 = (animTime * 14) % 180;
  for (let x = -180; x < WORLD_W + 180; x += 120) {
    const mx1 = Math.round(x + mistShift1);
    const mx2 = Math.round(x - mistShift2);
    ctx.fillStyle = 'rgba(45, 212, 191, 0.16)';
    ctx.beginPath();
    ctx.ellipse(mx1, GROUND_Y + 4, 72, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.beginPath();
    ctx.ellipse(mx2, GROUND_Y - 5, 62, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const groundFog = ctx.createLinearGradient(0, GROUND_Y - 22, 0, STAGE_H + 10);
  groundFog.addColorStop(0, 'rgba(20, 184, 166, 0)');
  groundFog.addColorStop(0.65, 'rgba(45, 212, 191, 0.22)');
  groundFog.addColorStop(1, 'rgba(14, 116, 144, 0.36)');
  ctx.fillStyle = groundFog;
  ctx.fillRect(-30, GROUND_Y - 22, WORLD_W + 60, STAGE_H - GROUND_Y + 32);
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

/**
 * Draws an always-on-screen Companion Mascot (~50% fighter height) behind its fighter's heel
 * or performing its exclusive automatic attack / victory celebration!
 */
export function drawMascot(ctx: CanvasRenderingContext2D, mascot: MascotRuntime) {
  const groundDist = Math.max(0, GROUND_Y - mascot.y);
  const shadowScale = Math.max(0.42, 1 - groundDist / 160);

  // Crisp oval shadow on Rua Lambari asphalt
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.ellipse(
    Math.round(mascot.x),
    Math.round(GROUND_Y + 2),
    Math.round(14 * shadowScale),
    Math.round(3.5 * shadowScale),
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  let bobY = 0;
  if (mascot.phase === 'victory') {
    bobY = -Math.abs(Math.sin(mascot.animTime * 9.5)) * 10;
  } else if (mascot.stateAnim === 'walk' || mascot.phase === 'dash_out' || mascot.phase === 'return') {
    bobY = -Math.abs(Math.sin(mascot.animTime * 16)) * 3.5;
  } else if (mascot.stateAnim === 'idle') {
    bobY = Math.sin(mascot.animTime * 5.5) * 1.1;
  }

  const sheet = spriteManager.getMascotsSheet();
  const frames = sheet?.byFighter[mascot.kind];
  const frame = frames?.[mascot.stateAnim] || frames?.idle;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(mascot.x), Math.round(mascot.y + bobY));

  const isSpinningDumbbell = mascot.kind === 'michael' && mascot.phase === 'dash_out';
  if (isSpinningDumbbell) {
    ctx.translate(0, -18);
    ctx.rotate(mascot.spinAngle);
  }

  if (mascot.facing === -1 && !isSpinningDumbbell) {
    ctx.scale(-1, 1);
  }

  if (sheet && frame && frames) {
    // Target ~50% of fighter height (~43px tall compared to 86px fighter sprites!)
    const targetIdleH = mascot.kind === 'michael' ? 35 : 44;
    const baseScale = targetIdleH / Math.max(1, frames.idle.h);
    const drawW = Math.round(frame.w * baseScale);
    const drawH = Math.round(frame.h * baseScale);
    const dy = isSpinningDumbbell ? -Math.round(drawH / 2) : -drawH + 2;

    ctx.drawImage(
      sheet.canvas,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      -Math.round(drawW / 2),
      dy,
      drawW,
      drawH
    );
  } else {
    // Crisp 8-bit procedural fallback while mascot sheet decodes
    const bodyColors: Record<MascotRuntime['kind'], string> = {
      lucas: '#ea580c',
      paulo: '#1e293b',
      vinicius: '#0f172a',
      samuel: '#dc2626',
      michael: '#64748b',
    };
    const yOff = isSpinningDumbbell ? -12 : -26;
    px(ctx, -11, yOff, 22, 24, '#0f172a');
    px(ctx, -9, yOff + 2, 18, 20, bodyColors[mascot.kind]);
    px(ctx, 2, yOff + 5, 4, 4, '#ffffff');
  }

  ctx.restore();
}
