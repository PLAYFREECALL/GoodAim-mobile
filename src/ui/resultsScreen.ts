import { computeBenchmarkGrade } from '@sim/rulesets/drills';
import type { RoundResult } from '@sim/types';
import type { ScenarioBaselineStats, SettingsStore } from '@state/settings';
import { t } from './i18n';
import { ICONS } from './icons';
import { exportOrShareResultCard } from './resultCardExporter';

export interface ResultsCallbacks {
  onPlayAgain: () => void;
  onBackLobby: () => void;
  onNextPlaylistItem?: () => void;
  onPlayRecommended?: (scenarioId: string) => void;
  onToast?: (msg: string) => void;
}

export interface WarmupProgressInfo {
  stageIndex: number; // 1-based completed stage
  totalStages: number;
  readinessPct: number; // 0..100
}

/**
 * Post-Round Results Screen with VALORANT Benchmark Grade (IRON -> RADIANT),
 * Personal Baseline Delta & progress history, Adaptive Smart Coach (AimX style),
 * Warm-Up Readiness Bar (0% -> 100%), openVaim Position Map Replay, and Result Share Card.
 */
export class ResultsView {
  private root: HTMLElement;
  private store: SettingsStore;
  private callbacks: ResultsCallbacks;

  private replayTimer: number | null = null;
  private playlistTimer: number | null = null;
  private replayPlaying = true;
  private replayIndex = 0;

  constructor(root: HTMLElement, store: SettingsStore, callbacks: ResultsCallbacks) {
    this.root = root;
    this.store = store;
    this.callbacks = callbacks;
  }

  show(
    result: RoundResult,
    isNewBest: boolean,
    playlistRemaining = 0,
    baselineStats?: ScenarioBaselineStats,
    warmupProgress?: WarmupProgressInfo,
  ): void {
    this.stopTimers();
    this.replayPlaying = true;
    this.replayIndex = 0;
    this.root.classList.remove('hidden');

    const lang = this.store.get().basic.language;
    const isTh = lang === 'th';
    const best = this.store.getBestScore(result.scenarioId, result.rank);
    const grade = computeBenchmarkGrade(result);
    const stats = baselineStats ?? this.store.getBaselineStats(result.scenarioId, result.rank);

    // Baseline comparison summary
    let baselineHtml = '';
    if (stats.baseline && stats.totalRuns > 1) {
      if (result.isReactionMode && stats.baseline.avgReactionMs > 0 && result.avgReactionMs > 0) {
        const diffMs = result.avgReactionMs - stats.baseline.avgReactionMs;
        const faster = diffMs <= 0;
        const color = faster ? 'var(--val-cyan)' : 'var(--val-red)';
        baselineHtml = `
          <span style="color:${color};font-weight:800;">
            ${faster ? `${diffMs}ms (${isTh ? 'เร็วกว่า Baseline!' : 'faster vs Baseline!'})` : `+${diffMs}ms (${isTh ? 'ช้ากว่า Baseline' : 'slower vs Baseline'})`}
          </span>
          <span style="color:var(--text-muted);margin-left:6px;">
            • Baseline: ${stats.baseline.avgReactionMs}ms • ${isTh ? 'เร็วสุด' : 'Best'}: ${stats.bestReactionMs > 0 ? `${stats.bestReactionMs}ms` : '—'}
          </span>
        `;
      } else if (stats.baseline.score > 0) {
        const pct = Math.round(((result.score - stats.baseline.score) / stats.baseline.score) * 100);
        const up = pct >= 0;
        const color = up ? 'var(--val-cyan)' : 'var(--val-red)';
        baselineHtml = `
          <span style="color:${color};font-weight:800;">
            ${up ? `+${pct}%` : `${pct}%`} ${isTh ? 'เทียบ Baseline' : 'vs Baseline'}
          </span>
          <span style="color:var(--text-muted);margin-left:6px;">
            • Baseline: ${stats.baseline.score.toLocaleString()} (${stats.totalRuns} ${isTh ? 'รอบ' : 'runs'})
          </span>
        `;
      }
    } else {
      baselineHtml = `<span class="inline-ico" style="color:var(--val-gold);font-weight:700;">${ICONS.star}<span>${isTh ? 'บันทึกเป็น Personal Baseline แรกของด่านนี้แล้ว' : 'Saved as your initial Personal Baseline'}</span></span>`;
    }

    // Mini recent-runs progress bars (up to 8 runs)
    const recent = stats.recent;
    const maxRecentVal = Math.max(
      1,
      ...recent.map((r) => (result.isReactionMode ? Math.max(100, 750 - (r.avgReactionMs || 700)) : r.score)),
    );
    const barsHtml =
      recent.length > 1
        ? `
      <div style="display:flex;align-items:flex-end;gap:4px;height:30px;margin-top:4px;" title="${isTh ? 'กราฟพัฒนาการรอบล่าสุด' : 'Recent runs progress'}">
        ${recent
          .map((r, i) => {
            const val = result.isReactionMode ? Math.max(60, 750 - (r.avgReactionMs || 700)) : r.score;
            const hPct = Math.max(18, Math.round((val / maxRecentVal) * 100));
            const isLast = i === recent.length - 1;
            const isBase = i === 0;
            const bg = isLast ? 'var(--val-cyan)' : isBase ? 'var(--val-gold)' : 'rgba(255,255,255,0.28)';
            return `<div style="flex:1;height:${hPct}%;background:${bg};border-radius:1px 1px 0 0;min-width:10px;" title="${result.isReactionMode ? `${r.avgReactionMs}ms` : r.score.toLocaleString()}"></div>`;
          })
          .join('')}
      </div>`
        : '';

    const warmupHtml = warmupProgress
      ? `
        <div class="warmup-progress-card">
          <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:800;margin-bottom:4px;">
            <span style="color:var(--val-cyan);">${isTh ? `FULL WARM-UP READINESS (${warmupProgress.stageIndex}/${warmupProgress.totalStages})` : `FULL WARM-UP READINESS (${warmupProgress.stageIndex}/${warmupProgress.totalStages})`}</span>
            <span style="color:${warmupProgress.readinessPct >= 100 ? 'var(--val-gold)' : '#fff'};">${warmupProgress.readinessPct}%${warmupProgress.readinessPct >= 100 ? (isTh ? ' พร้อมลงแรงก์!' : ' READY!') : ''}</span>
          </div>
          <div class="warmup-bar-track"><div class="warmup-bar-fill" style="width:${warmupProgress.readinessPct}%;"></div></div>
        </div>`
      : '';

    const extraChips: string[] = [];
    if (result.spikeOutcome) {
      const won = result.spikeOutcome === 'defused' || result.spikeOutcome === 'defended';
      extraChips.push(
        `<span class="mode-meta-chip" style="border-color:${won ? 'var(--val-cyan)' : 'var(--val-red)'};color:${won ? 'var(--val-cyan)' : 'var(--val-red)'};">SPIKE: ${result.spikeOutcome.toUpperCase()}</span>`,
      );
    }
    if (result.rhythmBpm && result.rhythmBpm > 0) {
      const onBeatPct =
        result.rhythmTotalHits && result.rhythmTotalHits > 0
          ? Math.round(((result.rhythmOnBeatHits ?? 0) / result.rhythmTotalHits) * 100)
          : 0;
      extraChips.push(
        `<span class="mode-meta-chip" style="border-color:#c084fc;color:#c084fc;">${result.rhythmBpm} BPM • ON-BEAT ${onBeatPct}%</span>`,
      );
    }
    if (result.vanishMisses !== undefined) {
      extraChips.push(
        `<span class="mode-meta-chip" style="border-color:var(--val-gold);color:var(--val-gold);">ESCAPED: ${result.vanishMisses}</span>`,
      );
    }
    if (result.overshootPct !== undefined && result.undershootPct !== undefined) {
      extraChips.push(
        `<span class="mode-meta-chip">OVERSHOOT ${result.overshootPct}% / UNDERSHOOT ${result.undershootPct}%</span>`,
      );
    }
    if (result.dailyDateKey) {
      extraChips.push(
        `<span class="mode-meta-chip" style="border-color:var(--val-gold);color:var(--val-gold);">DAILY ${result.dailyDateKey}</span>`,
      );
    }

    const hint = result.adaptiveHint;
    const adaptiveHtml =
      hint && !warmupProgress
        ? `
        <div class="adaptive-coach-card">
          <div class="adaptive-coach-left">
            <div class="adaptive-coach-kicker">${ICONS.aiSpark}<span>${isTh ? 'โค้ชอัจฉริยะแนะนำด่านถัดไป (ADAPTIVE COACH)' : 'ADAPTIVE COACH NEXT STEP'}</span></div>
            <div class="adaptive-coach-title">${isTh ? hint.titleTh : hint.titleEn}</div>
            <div class="adaptive-coach-reason">${isTh ? hint.reasonTh : hint.reasonEn}</div>
          </div>
          <button class="btn-secondary btn-teal" id="res-adaptive-btn" style="white-space:nowrap;">${isTh ? 'ฝึกด่านนี้ต่อ →' : 'Train Next →'}</button>
        </div>`
        : '';

    const statBoxes = result.isReactionMode
      ? `
        <div class="stat-box">
          <div class="stat-box-label">AVG REACTION</div>
          <div class="stat-box-val" style="color:var(--val-cyan);">${result.avgReactionMs > 0 ? `${result.avgReactionMs}ms` : '—'}</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-label">BEST REACTION</div>
          <div class="stat-box-val" style="color:var(--val-gold);">${result.bestReactionMs > 0 ? `${result.bestReactionMs}ms` : '—'}</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-label">HITS / TRIALS</div>
          <div class="stat-box-val">${result.kills}/${result.kills + result.reactionMisses}</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-label">FALSE STARTS</div>
          <div class="stat-box-val" style="color:${result.falseStarts > 0 ? 'var(--val-red)' : '#fff'};">${result.falseStarts}</div>
        </div>
      `
      : `
        <div class="stat-box">
          <div class="stat-box-label">KILLS</div>
          <div class="stat-box-val">${result.kills}</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-label">ACCURACY</div>
          <div class="stat-box-val">${result.accuracy}%</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-label">HEADSHOT %</div>
          <div class="stat-box-val" style="color:var(--val-red);">${result.headshotPct}%</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-label">AVG / BEST RT</div>
          <div class="stat-box-val" style="font-size:14px;">${result.avgReactionMs > 0 ? `${result.avgReactionMs}ms` : '—'}${result.bestReactionMs > 0 ? ` <small style="color:var(--val-cyan);font-size:10px;">(${result.bestReactionMs})</small>` : ''}</div>
        </div>
      `;

    this.root.innerHTML = `
      <div class="results-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--border-subtle);padding-bottom:8px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:17px;font-weight:900;color:#fff;">${result.scenarioName}</span>
              <span class="rank-chip" style="padding:2px 8px;font-size:11px;border-color:${grade.color};color:${grade.color};background:rgba(15,25,35,0.8);">
                ${grade.label} • ${grade.rating}/100
              </span>
              ${isNewBest ? `<span class="inline-ico" style="color:var(--val-gold);font-size:12px;font-weight:800;">${ICONS.star}<span>NEW PB</span></span>` : ''}
            </div>
            <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">
              Rank: ${result.rank.toUpperCase()} • ${result.elapsedSeconds}s ${result.playerDied ? '• ELIMINATED' : ''}
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:24px;font-weight:900;color:var(--val-cyan);">${result.score.toLocaleString()}</div>
            <div style="font-size:10px;color:var(--text-muted);">${t(lang, 'bestScore')}: ${best.toLocaleString()}</div>
          </div>
        </div>

        ${warmupHtml}

        ${extraChips.length > 0 ? `<div style="display:flex;flex-wrap:wrap;gap:6px;">${extraChips.join('')}</div>` : ''}

        <div style="font-size:11px;background:rgba(255,255,255,0.03);border:1px solid var(--border-subtle);padding:6px 10px;">
          <div>${baselineHtml}</div>
          ${barsHtml}
        </div>

        <div class="results-grid">
          ${statBoxes}
        </div>

        ${adaptiveHtml}

        <div class="replay-wrap">
          <canvas class="replay-canvas" id="res-replay-canvas" width="220" height="180"></canvas>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div style="font-size:12px;font-weight:700;color:#fff;">
              Position Map Replay (10Hz)
            </div>
            <div style="font-size:11px;color:var(--text-muted);">
              ${isTh ? 'จุดเขียว = ผู้เล่น | จุดแดง = บอท | เส้น = จังหวะยิง' : 'Cyan = Player | Red = Bots | Lines = Shots'}
              ${result.flashesDodged + result.flashesBlinded > 0 ? `<br/>Anti-Flash Dodged: <b style="color:var(--val-cyan);">${result.flashesDodged}</b> / Blinded: ${result.flashesBlinded}` : ''}
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <button class="btn-secondary btn-ico" id="res-replay-toggle">${ICONS.pause}<span>Pause</span></button>
              <input type="range" class="val-range" id="res-replay-scrub" min="0" max="${Math.max(0, result.replay.samples.length - 1)}" value="0" />
            </div>
            <div style="display:flex;gap:7px;margin-top:6px;flex-wrap:wrap;">
              <button class="btn-primary" id="res-again-btn">${t(lang, 'playAgain')}</button>
              <button class="btn-secondary" id="res-lobby-btn">${t(lang, 'backLobby')}</button>
              <button class="btn-secondary btn-ico" id="res-save-card-btn" title="${isTh ? 'บันทึกภาพการ์ดสรุปผล PNG' : 'Save Tactical Result Card PNG'}">${ICONS.imageSave}<span>${isTh ? 'บันทึกการ์ด PNG' : 'Save PNG'}</span></button>
              <button class="btn-secondary btn-ico" id="res-share-card-btn" title="${isTh ? 'แชร์การ์ดสรุปผล' : 'Share Result Card'}">${ICONS.share}<span>${isTh ? 'แชร์ผล' : 'Share'}</span></button>
              ${
                playlistRemaining > 0
                  ? `<button class="btn-primary" id="res-next-btn" style="background:var(--val-cyan);color:#0f1923;">NEXT (<span id="res-countdown">5</span>s)</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      </div>
    `;

    const pausePlaylistCountdown = () => {
      if (this.playlistTimer !== null) {
        window.clearInterval(this.playlistTimer);
        this.playlistTimer = null;
      }
    };

    const handleCardExport = async (mode: 'save' | 'share') => {
      pausePlaylistCountdown();
      try {
        const outcome = await exportOrShareResultCard(
          result,
          grade,
          isNewBest,
          stats,
          this.store.get(),
          mode,
        );
        if (outcome === 'gallery') {
          this.callbacks.onToast?.(
            isTh
              ? 'บันทึกการ์ดลงคลังภาพ (Pictures/GoodAimValm) แล้ว!'
              : 'Saved card to Gallery (Pictures/GoodAimValm)!',
          );
        } else if (outcome === 'shared') {
          this.callbacks.onToast?.(isTh ? 'แชร์การ์ดสรุปผลสำเร็จ!' : 'Shared Tactical Result Card!');
        } else if (outcome === 'downloaded') {
          this.callbacks.onToast?.(isTh ? 'ดาวน์โหลดไฟล์ PNG การ์ดสรุปผลแล้ว!' : 'Downloaded Tactical Result Card PNG!');
        }
      } catch {
        this.callbacks.onToast?.(isTh ? 'ไม่สามารถบันทึกการ์ดได้' : 'Failed to export result card');
      }
    };

    this.root.querySelector('#res-save-card-btn')?.addEventListener('click', () => {
      void handleCardExport('save');
    });
    this.root.querySelector('#res-share-card-btn')?.addEventListener('click', () => {
      void handleCardExport('share');
    });

    this.root.querySelector('#res-adaptive-btn')?.addEventListener('click', () => {
      if (hint) {
        this.hide();
        this.callbacks.onPlayRecommended?.(hint.recommendedScenarioId);
      }
    });

    this.root.querySelector('#res-again-btn')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onPlayAgain();
    });
    this.root.querySelector('#res-lobby-btn')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onBackLobby();
    });
    this.root.querySelector('#res-next-btn')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onNextPlaylistItem?.();
    });

    const toggleBtn = this.root.querySelector<HTMLButtonElement>('#res-replay-toggle');
    const scrub = this.root.querySelector<HTMLInputElement>('#res-replay-scrub');

    if (toggleBtn) {
      toggleBtn.onclick = () => {
        this.replayPlaying = !this.replayPlaying;
        toggleBtn.innerHTML = this.replayPlaying ? `${ICONS.pause}<span>Pause</span>` : `${ICONS.play}<span>Play</span>`;
      };
    }
    if (scrub) {
      scrub.oninput = () => {
        this.replayIndex = Number(scrub.value);
        this.drawReplayFrame(result, this.replayIndex);
      };
    }

    this.drawReplayFrame(result, 0);
    if (result.replay.samples.length > 1) {
      this.replayTimer = window.setInterval(() => {
        if (!this.replayPlaying) return;
        this.replayIndex = (this.replayIndex + 1) % result.replay.samples.length;
        if (scrub) scrub.value = String(this.replayIndex);
        this.drawReplayFrame(result, this.replayIndex);
      }, 100);
    }

    if (playlistRemaining > 0 && this.callbacks.onNextPlaylistItem) {
      let secs = 5;
      this.playlistTimer = window.setInterval(() => {
        secs--;
        const cd = this.root.querySelector('#res-countdown');
        if (cd) cd.textContent = String(Math.max(0, secs));
        if (secs <= 0) {
          this.hide();
          this.callbacks.onNextPlaylistItem?.();
        }
      }, 1000);
    }
  }

  hide(): void {
    this.stopTimers();
    this.root.classList.add('hidden');
  }

  private stopTimers(): void {
    if (this.replayTimer !== null) {
      window.clearInterval(this.replayTimer);
      this.replayTimer = null;
    }
    if (this.playlistTimer !== null) {
      window.clearInterval(this.playlistTimer);
      this.playlistTimer = null;
    }
  }

  private drawReplayFrame(result: RoundResult, sampleIdx: number): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>('#res-replay-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const b = result.replay.arenaBounds;
    const pad = 12;
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanZ = Math.max(1, b.maxZ - b.minZ);
    const mapX = (x: number) => pad + ((x - b.minX) / spanX) * (w - pad * 2);
    const mapZ = (z: number) => pad + ((z - b.minZ) / spanZ) * (h - pad * 2);

    // Arena frame
    ctx.strokeStyle = 'rgba(236, 232, 225, 0.25)';
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);

    // Player trail up to sampleIdx
    const samples = result.replay.samples;
    if (samples.length === 0) return;
    const idx = Math.min(sampleIdx, samples.length - 1);

    ctx.strokeStyle = 'rgba(24, 226, 181, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= idx; i++) {
      const s = samples[i];
      const x = mapX(s.px);
      const y = mapZ(s.pz);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    const cur = samples[idx];

    // Recent shots near cur.t
    for (const sh of result.replay.shots) {
      if (sh.t <= cur.t && cur.t - sh.t < 0.45) {
        ctx.strokeStyle = sh.headshot ? '#ff4655' : sh.hit ? '#facc15' : 'rgba(255,255,255,0.3)';
        ctx.lineWidth = sh.headshot ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(mapX(sh.px), mapZ(sh.pz));
        ctx.lineTo(mapX(sh.tx), mapZ(sh.tz));
        ctx.stroke();
      }
    }

    // Bots
    ctx.fillStyle = '#ff4655';
    for (const bot of cur.bots) {
      ctx.beginPath();
      ctx.arc(mapX(bot.x), mapZ(bot.z), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player
    ctx.fillStyle = '#18e2b5';
    ctx.beginPath();
    ctx.arc(mapX(cur.px), mapZ(cur.pz), 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}
