import {
  resolveCrosshairColor,
  type CrosshairLinesConfig,
  type CrosshairProfile,
  type CrosshairReticleConfig,
} from './types';

export interface CrosshairRenderState {
  profile: CrosshairProfile;
  mode: 'primary' | 'ads' | 'sniper';
  movementErrorDeg: number;
  firingErrorDeg: number;
  hitMarkerTimer?: number;
  hitMarkerHeadshot?: boolean;
  scale?: number;
}

function drawOutlinedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  alpha: number,
  outline: boolean,
  outlineThick: number,
  outlineOpacity: number,
): void {
  if (w <= 0 || h <= 0 || alpha <= 0.01) return;
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.max(1, Math.round(w));
  const rh = Math.max(1, Math.round(h));

  if (outline && outlineOpacity > 0.01 && outlineThick > 0) {
    const ot = Math.max(1, Math.round(outlineThick));
    ctx.save();
    ctx.globalAlpha = outlineOpacity * alpha;
    ctx.fillStyle = '#000000';
    ctx.fillRect(rx - ot, ry - ot, rw + ot * 2, rh + ot * 2);
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.fillRect(rx, ry, rw, rh);
  ctx.restore();
}

function drawLinesGroup(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  lines: CrosshairLinesConfig,
  reticle: CrosshairReticleConfig,
  color: string,
  moveErrDeg: number,
  fireErrDeg: number,
  scale: number,
): void {
  if (!lines.show || lines.opacity <= 0.01) return;

  const dynamicMove = lines.movementError ? moveErrDeg * 4.2 * lines.movementErrorScale : 0;
  const dynamicFire = lines.firingError ? fireErrDeg * 4.8 * lines.firingErrorScale : 0;
  const offset = (lines.offset + dynamicMove + dynamicFire) * scale;
  const thick = Math.max(1, lines.thickness * scale);
  const lenH = lines.length * scale;
  const lenV = (lines.allowVertScaling ? lines.lengthVertical : lines.length) * scale;

  const topFade =
    reticle.fadeWithFiringError && fireErrDeg > 0.65
      ? Math.max(0.12, 1 - (fireErrDeg - 0.65) * 0.45)
      : 1;

  // Top line
  drawOutlinedRect(
    ctx,
    cx - thick * 0.5,
    cy - offset - lenV,
    thick,
    lenV,
    color,
    lines.opacity * topFade,
    reticle.outlines,
    reticle.outlineThickness * scale,
    reticle.outlineOpacity,
  );
  // Bottom line
  drawOutlinedRect(
    ctx,
    cx - thick * 0.5,
    cy + offset,
    thick,
    lenV,
    color,
    lines.opacity,
    reticle.outlines,
    reticle.outlineThickness * scale,
    reticle.outlineOpacity,
  );
  // Left line
  drawOutlinedRect(
    ctx,
    cx - offset - lenH,
    cy - thick * 0.5,
    lenH,
    thick,
    color,
    lines.opacity,
    reticle.outlines,
    reticle.outlineThickness * scale,
    reticle.outlineOpacity,
  );
  // Right line
  drawOutlinedRect(
    ctx,
    cx + offset,
    cy - thick * 0.5,
    lenH,
    thick,
    color,
    lines.opacity,
    reticle.outlines,
    reticle.outlineThickness * scale,
    reticle.outlineOpacity,
  );
}

/**
 * Renders crisp Primary, ADS, or Sniper Scope crosshair onto any Canvas2D
 * (both live in-game overlay and Settings live preview).
 */
export function renderCrosshair(
  canvas: HTMLCanvasElement,
  state: CrosshairRenderState,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || canvas.width;
  const h = canvas.clientHeight || canvas.height;
  if (w === 0 || h === 0) return;

  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const scale = state.scale ?? 1.0;

  if (state.mode === 'sniper') {
    const radius = Math.min(w, h) * 0.44;
    // Outer scope vignette mask
    ctx.save();
    ctx.fillStyle = 'rgba(5, 9, 14, 0.94)';
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.arc(cx, cy, radius, 0, Math.PI * 2, true);
    ctx.fill('evenodd');

    // Scope ring & crosshairs
    ctx.strokeStyle = 'rgba(20, 26, 34, 0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // Tick marks along horizontal/vertical bars
    for (let i = 1; i <= 4; i++) {
      const off = i * (radius * 0.16);
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy + off);
      ctx.lineTo(cx + 4, cy + off);
      ctx.moveTo(cx + off, cy - 4);
      ctx.lineTo(cx + off, cy + 4);
      ctx.moveTo(cx - off, cy - 4);
      ctx.lineTo(cx - off, cy + 4);
      ctx.stroke();
    }
    ctx.restore();

    // Sniper center dot (fades when moving accurately like VALORANT Operator dot)
    const sniper = state.profile.sniper;
    if (sniper.showCenterDot && sniper.centerDotOpacity > 0.01) {
      const dotColor = resolveCrosshairColor(sniper.colorIndex, sniper.customHex);
      const r = Math.max(1.2, sniper.centerDotSize * 1.4 * scale);
      const moveBlur = state.movementErrorDeg > 0.4 ? 0.35 : 1.0;
      ctx.save();
      ctx.globalAlpha = sniper.centerDotOpacity * moveBlur;
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else {
    const reticle =
      state.mode === 'ads' && !state.profile.usePrimaryForAds
        ? state.profile.ads
        : state.profile.primary;
    const color = resolveCrosshairColor(reticle.colorIndex, reticle.customHex);

    drawLinesGroup(
      ctx,
      cx,
      cy,
      reticle.outerLines,
      reticle,
      color,
      state.movementErrorDeg,
      state.firingErrorDeg,
      scale,
    );
    drawLinesGroup(
      ctx,
      cx,
      cy,
      reticle.innerLines,
      reticle,
      color,
      state.movementErrorDeg,
      state.firingErrorDeg,
      scale,
    );

    if (reticle.centerDot && reticle.centerDotOpacity > 0.01) {
      const dotSize = Math.max(1, reticle.centerDotSize * scale);
      drawOutlinedRect(
        ctx,
        cx - dotSize * 0.5,
        cy - dotSize * 0.5,
        dotSize,
        dotSize,
        color,
        reticle.centerDotOpacity,
        reticle.outlines,
        reticle.outlineThickness * scale,
        reticle.outlineOpacity,
      );
    }
  }

  // Crisp outlined hitmarker flash with pop animation
  if (state.hitMarkerTimer && state.hitMarkerTimer > 0) {
    const tNorm = Math.min(1, state.hitMarkerTimer / 0.16);
    const alpha = Math.min(1, tNorm * 1.3);
    const pop = (1 - tNorm) * 4;
    const isHs = Boolean(state.hitMarkerHeadshot);
    const inner = (isHs ? 6 : 5) + pop * 0.4;
    const outer = (isHs ? 15 : 10.5) + pop;
    const drawX = (stroke: string, width: number) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.lineCap = 'square';
      ctx.beginPath();
      ctx.moveTo(cx - outer, cy - outer);
      ctx.lineTo(cx - inner, cy - inner);
      ctx.moveTo(cx + outer, cy - outer);
      ctx.lineTo(cx + inner, cy - inner);
      ctx.moveTo(cx - outer, cy + outer);
      ctx.lineTo(cx - inner, cy + inner);
      ctx.moveTo(cx + outer, cy + outer);
      ctx.lineTo(cx + inner, cy + inner);
      ctx.stroke();
    };
    ctx.save();
    ctx.globalAlpha = alpha;
    drawX('rgba(0,0,0,0.85)', isHs ? 4.4 : 3.4);
    drawX(isHs ? '#ff4655' : '#f8fafc', isHs ? 2.4 : 1.7);
    if (isHs) {
      // Inner secondary tick for unmistakable headshot feedback
      const hIn = 3.5;
      const hOut = 6.5;
      ctx.strokeStyle = '#ffe09c';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - hOut, cy);
      ctx.lineTo(cx - hIn, cy);
      ctx.moveTo(cx + hIn, cy);
      ctx.lineTo(cx + hOut, cy);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}
