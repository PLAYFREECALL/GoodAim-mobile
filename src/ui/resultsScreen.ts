import type { RoundResult } from '@sim/types';
import type { SettingsStore } from '@state/settings';
import { t } from './i18n';

export interface ResultsCallbacks {
  onPlayAgain: () => void;
  onBackLobby: () => void;
  onNextPlaylistItem?: () => void;
}

/**
 * Post-Round Results Screen with openVaim-style Position Map Replay
 * and 5-second Playlist Auto-Next countdown.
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

  show(result: RoundResult, isNewBest: boolean, playlistRemaining = 0): void {
    this.stopTimers();
    this.replayPlaying = true;
    this.replayIndex = 0;
    this.root.classList.remove('hidden');

    const lang = this.store.get().basic.language;
    const best = this.store.getBestScore(result.scenarioId, result.rank);

    this.root.innerHTML = `
      <div class="results-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--border-subtle);padding-bottom:8px;">
          <div>
            <div style="font-size:18px;font-weight:900;color:#fff;">
              ${result.scenarioName}
              ${isNewBest ? '<span style="color:var(--val-gold);font-size:12px;margin-left:8px;">★ NEW PB!</span>' : ''}
            </div>
            <div style="font-size:11px;color:var(--text-muted);">
              Rank: ${result.rank.toUpperCase()} • ${result.elapsedSeconds}s ${result.playerDied ? '• ELIMINATED' : ''}
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:24px;font-weight:900;color:var(--val-cyan);">${result.score.toLocaleString()}</div>
            <div style="font-size:10px;color:var(--text-muted);">${t(lang, 'bestScore')}: ${best.toLocaleString()}</div>
          </div>
        </div>

        <div class="results-grid">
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
            <div class="stat-box-label">AVG REACTION</div>
            <div class="stat-box-val">${result.avgReactionMs > 0 ? `${result.avgReactionMs}ms` : '—'}</div>
          </div>
        </div>

        <div class="replay-wrap">
          <canvas class="replay-canvas" id="res-replay-canvas" width="220" height="180"></canvas>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div style="font-size:12px;font-weight:700;color:#fff;">
              ${lang === 'th' ? 'Position Map Replay (10Hz)' : 'Position Map Replay (10Hz)'}
            </div>
            <div style="font-size:11px;color:var(--text-muted);">
              ${lang === 'th' ? 'จุดเขียว = ผู้เล่น | จุดแดง = บอท | เส้น = จังหวะยิง' : 'Cyan = Player | Red = Bots | Lines = Shots'}
              ${result.flashesDodged + result.flashesBlinded > 0 ? `<br/>Anti-Flash Dodged: <b style="color:var(--val-cyan);">${result.flashesDodged}</b> / Blinded: ${result.flashesBlinded}` : ''}
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <button class="btn-secondary" id="res-replay-toggle">⏸ Pause</button>
              <input type="range" class="val-range" id="res-replay-scrub" min="0" max="${Math.max(0, result.replay.samples.length - 1)}" value="0" />
            </div>
            <div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap;">
              <button class="btn-primary" id="res-again-btn">${t(lang, 'playAgain')}</button>
              <button class="btn-secondary" id="res-lobby-btn">${t(lang, 'backLobby')}</button>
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
        toggleBtn.textContent = this.replayPlaying ? '⏸ Pause' : '▶ Play';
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
