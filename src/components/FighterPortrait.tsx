import React, { useEffect, useRef, useState } from 'react';
import { drawFighterPortrait } from '../game/pixelArt';
import { spriteManager } from '../game/spriteManager';
import { FighterId } from '../game/types';

interface FighterPortraitProps {
  id: FighterId;
  className?: string;
  redStarOverride?: boolean;
  mirrored?: boolean;
}

export const FighterPortrait: React.FC<FighterPortraitProps> = ({
  id,
  className = 'w-12 h-12',
  redStarOverride = false,
  mirrored = false,
}) => {
  const isCanvasOnly = id === 'loira';
  const [imgFailed, setImgFailed] = useState(isCanvasOnly);
  const [sheetTick, setSheetTick] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const src =
    id === 'paulo' && redStarOverride
      ? '/assets/portraits/paulo_red.png'
      : `/assets/portraits/${id}.png`;

  useEffect(() => {
    setImgFailed(isCanvasOnly);
  }, [src, isCanvasOnly]);

  useEffect(() => {
    if (!isCanvasOnly && !imgFailed) return;
    if (id === 'loira') {
      void spriteManager.loadLoiraSheet();
    }
    return spriteManager.subscribe(() => setSheetTick((t) => t + 1));
  }, [id, isCanvasOnly, imgFailed]);

  useEffect(() => {
    if (!imgFailed && !isCanvasOnly) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawFighterPortrait(ctx, id, canvas.width, canvas.height, redStarOverride);
  }, [imgFailed, isCanvasOnly, id, redStarOverride, sheetTick]);

  if (imgFailed || isCanvasOnly) {
    return (
      <canvas
        ref={canvasRef}
        width={96}
        height={96}
        className={`pixel-canvas block ${mirrored ? 'scale-x-[-1]' : ''} ${className}`}
        aria-label={`Retrato de ${id}`}
      />
    );
  }

  return (
    <img
      src={src}
      alt={`Retrato de ${id}`}
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setImgFailed(true)}
      className={`pixel-canvas block object-cover object-top select-none ${
        mirrored ? 'scale-x-[-1]' : ''
      } ${className}`}
    />
  );
};
