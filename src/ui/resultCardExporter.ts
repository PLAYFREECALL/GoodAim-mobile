import { nativeDevice } from '@input/nativeDevice';
import type { BenchmarkGrade } from '@sim/rulesets/drills';
import type { RoundResult } from '@sim/types';
import type { AppSettings, ScenarioBaselineStats } from '@state/settings';

export type ResultExportOutcome = 'shared' | 'gallery' | 'downloaded' | 'cancelled';

function drawChamferRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut = 18,
): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w - cut, y);
  ctx.lineTo(x + w, y + cut);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + cut, y + h);
  ctx.lineTo(x, y + h - cut);
  ctx.closePath();
}

/**
 * Renders a crisp 1600x900 VALORANT Mobile Tactical Performance Summary Card
 * onto an offscreen Canvas2D (100% client-side, zero external fonts/CDNs).
 */
export function renderTacticalResultCardCanvas(
  result: RoundResult,
  grade: BenchmarkGrade,
  isNewBest: boolean,
  stats: ScenarioBaselineStats,
  settings: AppSettings,
): HTMLCanvasElement {
  const W = 1600;
  const H = 900;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // 1. Matte Obsidian-Slate Tactical Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0a1017');
  bg.addColorStop(0.55, '#101924');
  bg.addColorStop(1, '#0b121b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural tactical grid
  ctx.strokeStyle = 'rgba(236, 232, 225, 0.035)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < W; gx += 64) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 0; gy < H; gy += 64) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Diagonal crimson & cyan accent slashes
  ctx.fillStyle = 'rgba(255, 70, 85, 0.09)';
  ctx.beginPath();
  ctx.moveTo(W * 0.62, 0);
  ctx.lineTo(W * 0.76, 0);
  ctx.lineTo(W * 0.54, H);
  ctx.lineTo(W * 0.4, H);
  ctx.closePath();
  ctx.fill();

  // Top crimson bar + outer chamfered frame
  ctx.fillStyle = '#ff4655';
  ctx.fillRect(48, 38, 120, 6);
  drawChamferRect(ctx, 48, 48, W - 96, H - 96, 28);
  ctx.strokeStyle = 'rgba(236, 232, 225, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const fontStack = "'Segoe UI', system-ui, -apple-system, 'Noto Sans Thai', sans-serif";

  // 2. Header: Brand + Scenario + Rank Crest
  ctx.fillStyle = '#ff4655';
  ctx.font = `900 18px ${fontStack}`;
  ctx.fillText('GOODAIM VALM  //  TACTICAL PERFORMANCE REPORT', 88, 98);

  ctx.fillStyle = '#ece8e1';
  ctx.font = `900 54px ${fontStack}`;
  ctx.fillText(result.scenarioName.toUpperCase(), 88, 164);

  const subMeta = [
    `RANK BOT: ${result.rank.toUpperCase()}`,
    `DURATION: ${result.elapsedSeconds}S`,
    `AGENT: ${settings.basic.selectedAgent.toUpperCase()}`,
    `FOV: ${Math.round(settings.basic.fov)}°`,
  ].join('   •   ');
  ctx.fillStyle = '#8f9cad';
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillText(subMeta, 88, 202);

  // Rank Grade Crest Card (Top-Right)
  const crestX = W - 460;
  const crestY = 82;
  const crestW = 372;
  const crestH = 132;
  drawChamferRect(ctx, crestX, crestY, crestW, crestH, 20);
  ctx.fillStyle = 'rgba(15, 25, 35, 0.92)';
  ctx.fill();
  ctx.strokeStyle = grade.color;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Rank diamond emblem
  ctx.save();
  ctx.translate(crestX + 58, crestY + 66);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = grade.color;
  ctx.fillRect(-24, -24, 48, 48);
  ctx.strokeStyle = '#0b1118';
  ctx.lineWidth = 4;
  ctx.strokeRect(-14, -14, 28, 28);
  ctx.restore();

  ctx.fillStyle = '#8f9cad';
  ctx.font = `800 16px ${fontStack}`;
  ctx.fillText('BENCHMARK TIER', crestX + 112, crestY + 46);

  ctx.fillStyle = grade.color;
  ctx.font = `900 40px ${fontStack}`;
  ctx.fillText(grade.label.toUpperCase(), crestX + 112, crestY + 90);

  ctx.fillStyle = '#ece8e1';
  ctx.font = `800 18px ${fontStack}`;
  ctx.fillText(`RATING ${grade.rating} / 100`, crestX + 112, crestY + 116);

  // 3. Hero Score Block + Baseline Delta
  drawChamferRect(ctx, 88, 242, 900, 196, 22);
  ctx.fillStyle = 'rgba(19, 28, 40, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(24, 226, 181, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#8f9cad';
  ctx.font = `800 19px ${fontStack}`;
  ctx.fillText(result.isReactionMode ? 'AVERAGE REACTION TIME' : 'FINAL TACTICAL SCORE', 122, 286);

  const heroValue = result.isReactionMode
    ? result.avgReactionMs > 0
      ? `${result.avgReactionMs} ms`
      : '—'
    : result.score.toLocaleString();
  ctx.fillStyle = '#18e2b5';
  ctx.font = `900 92px ${fontStack}`;
  ctx.fillText(heroValue, 122, 382);

  if (isNewBest) {
    drawChamferRect(ctx, 700, 266, 270, 44, 10);
    ctx.fillStyle = 'rgba(245, 185, 66, 0.18)';
    ctx.fill();
    ctx.strokeStyle = '#f5b942';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f5b942';
    ctx.font = `900 18px ${fontStack}`;
    ctx.fillText('★ NEW PERSONAL BEST', 718, 294);
  }

  let baseText = `PERSONAL BEST: ${Math.max(stats.bestScore, result.score).toLocaleString()}   •   TOTAL RUNS: ${Math.max(1, stats.totalRuns)}`;
  if (stats.baseline && stats.totalRuns > 1 && !result.isReactionMode && stats.baseline.score > 0) {
    const pct = Math.round(((result.score - stats.baseline.score) / stats.baseline.score) * 100);
    baseText += `   •   VS BASELINE: ${pct >= 0 ? `+${pct}%` : `${pct}%`}`;
  }
  ctx.fillStyle = '#b4c0cf';
  ctx.font = `700 19px ${fontStack}`;
  ctx.fillText(baseText, 122, 418);

  // 4. Four Primary KPI Tiles
  const tiles: { label: string; value: string; accent: string }[] = result.isReactionMode
    ? [
        {
          label: 'BEST REACTION',
          value: result.bestReactionMs > 0 ? `${result.bestReactionMs}ms` : '—',
          accent: '#f5b942',
        },
        {
          label: 'HITS / TRIALS',
          value: `${result.kills}/${result.kills + result.reactionMisses}`,
          accent: '#ece8e1',
        },
        {
          label: 'ACCURACY',
          value: `${result.accuracy}%`,
          accent: '#18e2b5',
        },
        {
          label: 'FALSE STARTS',
          value: String(result.falseStarts),
          accent: result.falseStarts > 0 ? '#ff4655' : '#ece8e1',
        },
      ]
    : [
        { label: 'ELIMINATIONS', value: String(result.kills), accent: '#ece8e1' },
        { label: 'ACCURACY', value: `${result.accuracy}%`, accent: '#18e2b5' },
        { label: 'HEADSHOT %', value: `${result.headshotPct}%`, accent: '#ff4655' },
        {
          label: 'AVG / BEST RT',
          value: result.avgReactionMs > 0 ? `${result.avgReactionMs}ms` : '—',
          accent: '#f5b942',
        },
      ];

  const tileW = 210;
  const tileH = 166;
  const tileGap = 20;
  tiles.forEach((tile, idx) => {
    const tx = 88 + idx * (tileW + tileGap);
    const ty = 466;
    drawChamferRect(ctx, tx, ty, tileW, tileH, 16);
    ctx.fillStyle = 'rgba(18, 26, 36, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(236, 232, 225, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = tile.accent;
    ctx.fillRect(tx, ty, 54, 4);

    ctx.fillStyle = '#8f9cad';
    ctx.font = `800 16px ${fontStack}`;
    ctx.fillText(tile.label, tx + 22, ty + 44);

    ctx.fillStyle = tile.accent;
    ctx.font = `900 46px ${fontStack}`;
    ctx.fillText(tile.value, tx + 22, ty + 114);
  });

  // Recent progress spark-bars along bottom-left
  const recent = stats.recent;
  if (recent.length > 0) {
    drawChamferRect(ctx, 88, 656, 900, 124, 16);
    ctx.fillStyle = 'rgba(15, 22, 31, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(236, 232, 225, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#8f9cad';
    ctx.font = `800 15px ${fontStack}`;
    ctx.fillText('RECENT SESSION PROGRESSION (BASELINE -> LATEST)', 114, 688);

    const maxV = Math.max(
      1,
      ...recent.map((r) => (result.isReactionMode ? Math.max(100, 750 - (r.avgReactionMs || 700)) : r.score)),
    );
    const barAreaW = 840;
    const bw = Math.min(82, Math.floor((barAreaW - (recent.length - 1) * 12) / recent.length));
    recent.forEach((r, i) => {
      const val = result.isReactionMode ? Math.max(60, 750 - (r.avgReactionMs || 700)) : r.score;
      const bh = Math.max(12, Math.round((val / maxV) * 58));
      const bx = 114 + i * (bw + 12);
      const by = 762 - bh;
      ctx.fillStyle =
        i === recent.length - 1 ? '#18e2b5' : i === 0 ? '#f5b942' : 'rgba(236, 232, 225, 0.25)';
      ctx.fillRect(bx, by, bw, bh);
    });
  }

  // 5. Right Panel: Arena Shot & Movement Tactical Map
  const mapX0 = 1024;
  const mapY0 = 242;
  const mapW = 488;
  const mapH = 538;
  drawChamferRect(ctx, mapX0, mapY0, mapW, mapH, 22);
  ctx.fillStyle = 'rgba(13, 20, 29, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(236, 232, 225, 0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ece8e1';
  ctx.font = `800 18px ${fontStack}`;
  ctx.fillText('TACTICAL ARENA SHOT & MOVEMENT TRACE', mapX0 + 26, mapY0 + 40);

  const plotPad = 34;
  const px0 = mapX0 + plotPad;
  const py0 = mapY0 + 66;
  const pw = mapW - plotPad * 2;
  const ph = mapH - 118;

  ctx.strokeStyle = 'rgba(236, 232, 225, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(px0, py0, pw, ph);

  const b = result.replay.arenaBounds;
  const spanX = Math.max(1, b.maxX - b.minX);
  const spanZ = Math.max(1, b.maxZ - b.minZ);
  const toPlotX = (x: number) => px0 + 16 + ((x - b.minX) / spanX) * (pw - 32);
  const toPlotY = (z: number) => py0 + 16 + ((z - b.minZ) / spanZ) * (ph - 32);

  // Shot lines
  for (const sh of result.replay.shots.slice(-90)) {
    ctx.strokeStyle = sh.headshot
      ? 'rgba(255, 70, 85, 0.72)'
      : sh.hit
        ? 'rgba(245, 185, 66, 0.52)'
        : 'rgba(236, 232, 225, 0.12)';
    ctx.lineWidth = sh.headshot ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(toPlotX(sh.px), toPlotY(sh.pz));
    ctx.lineTo(toPlotX(sh.tx), toPlotY(sh.tz));
    ctx.stroke();

    if (sh.hit) {
      ctx.fillStyle = sh.headshot ? '#ff4655' : '#f5b942';
      ctx.beginPath();
      ctx.arc(toPlotX(sh.tx), toPlotY(sh.tz), sh.headshot ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Player movement path
  const samples = result.replay.samples;
  if (samples.length > 0) {
    ctx.strokeStyle = '#18e2b5';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    samples.forEach((s, idx) => {
      const sx = toPlotX(s.px);
      const sy = toPlotY(s.pz);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();

    const last = samples[samples.length - 1];
    ctx.fillStyle = '#18e2b5';
    ctx.beginPath();
    ctx.arc(toPlotX(last.px), toPlotY(last.pz), 6.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#8f9cad';
  ctx.font = `700 15px ${fontStack}`;
  ctx.fillText('CYAN = PATH  •  RED = HEADSHOT  •  GOLD = BODY', mapX0 + 26, mapY0 + mapH - 22);

  // 6. Footer Bar (Sensitivity + Gyro + Timestamp)
  const sens = settings.sensitivity;
  const gyroTxt =
    sens.gyro.mode === 'off'
      ? 'GYRO: OFF'
      : `GYRO: ${sens.gyro.overallPercent}% (${sens.gyro.mode.toUpperCase()})`;
  const footerLeft = `TOUCH SENS: ${sens.touch.overallPercent}% (${sens.touch.rotationMode.toUpperCase()})   •   ${gyroTxt}   •   QUALITY: ${settings.audioVideo.quality.toUpperCase()}`;
  const dateStr = new Date().toISOString().slice(0, 16).replace('T', ' ');

  ctx.fillStyle = '#8f9cad';
  ctx.font = `700 17px ${fontStack}`;
  ctx.fillText(footerLeft, 88, 822);

  ctx.textAlign = 'right';
  ctx.fillText(`GOODAIM VALM  •  ${dateStr}`, W - 88, 822);
  ctx.textAlign = 'left';

  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 0.96);
  });
}

export async function exportOrShareResultCard(
  result: RoundResult,
  grade: BenchmarkGrade,
  isNewBest: boolean,
  stats: ScenarioBaselineStats,
  settings: AppSettings,
  mode: 'share' | 'save',
): Promise<ResultExportOutcome> {
  const canvas = renderTacticalResultCardCanvas(result, grade, isNewBest, stats, settings);
  const safeSlug = result.scenarioId.replace(/[^a-z0-9_-]/gi, '_');
  const fileName = `GoodAimValm_${safeSlug}_${result.score}.png`;

  if (mode === 'share' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const blob = await canvasToBlob(canvas);
    if (blob) {
      const file = new File([blob], fileName, { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShareFiles) {
        try {
          await navigator.share({
            title: `GoodAim Valm — ${result.scenarioName}`,
            text: `${result.scenarioName} • ${grade.label} (${result.score.toLocaleString()} pts, HS ${result.headshotPct}%)`,
            files: [file],
          });
          return 'shared';
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return 'cancelled';
          }
          // Fall through to save if share rejected
        }
      }
    }
  }

  const dataUrl = canvas.toDataURL('image/png');

  // 1. Native Android APK MediaStore Gallery Save (zero permission dialog needed on Android 10+)
  if (nativeDevice.isNativeAndroid()) {
    const saved = nativeDevice.savePngToGallery(dataUrl, fileName);
    if (saved) return 'gallery';
  }

  // 2. Standard Web / iOS / Desktop download
  const blob = await canvasToBlob(canvas);
  const url = blob ? URL.createObjectURL(blob) : dataUrl;
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (blob) {
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return 'downloaded';
}
