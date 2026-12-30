import { nativeDevice } from '@input/nativeDevice';
import type { FpsLimitOption, GraphicsQuality } from '@state/settings';

export interface HardwareBenchmarkProfile {
  tier: 1 | 2 | 3 | 4;
  tierLabel: string;
  gpuRenderer: string;
  cpuCores: number;
  deviceMemoryGb: number | null;
  maxRefreshHz: number;
  recommendedQuality: GraphicsQuality;
  recommendedResolutionScale: number;
  recommendedFpsLimit: FpsLimitOption;
}

/**
 * Mobile SoC & GPU Tier Classifier modeled after VALORANT Mobile's
 * `assets/benchmark/soc_models.json` & `cpu_infos.json`.
 * Inspects WebGL unmasked GPU renderer, CPU core count, RAM hint, and native refresh rate
 * to recommend real, stutter-free graphics & FPS settings.
 */
export function detectHardwareProfile(gl?: WebGLRenderingContext | WebGL2RenderingContext | null): HardwareBenchmarkProfile {
  let gpuRenderer = 'Unknown GPU';
  try {
    let ctx = gl ?? null;
    let tempCanvas: HTMLCanvasElement | null = null;
    if (!ctx && typeof document !== 'undefined') {
      tempCanvas = document.createElement('canvas');
      ctx =
        (tempCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ??
        (tempCanvas.getContext('webgl') as WebGLRenderingContext | null);
    }
    if (ctx) {
      const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
      const raw = dbg
        ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
        : String(ctx.getParameter(ctx.RENDERER) || '');
      if (raw.trim()) gpuRenderer = raw.trim();
    }
  } catch {
    // Keep fallback string
  }

  const cpuCores =
    typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
      ? navigator.hardwareConcurrency
      : 4;
  const navMem =
    typeof navigator !== 'undefined' && 'deviceMemory' in navigator
      ? Number((navigator as unknown as { deviceMemory?: number }).deviceMemory) || null
      : null;
  const maxRefreshHz = nativeDevice.getMaxSupportedRefreshRate();

  const gpuLower = gpuRenderer.toLowerCase();

  // Score GPU family (inspired by soc_models.json Tiers 1..5)
  let tier: 1 | 2 | 3 | 4 = 2;

  const isFlagshipMobileOrDesktop =
    /adreno \(tm\) (7[3-9]\d|8\d\d)/.test(gpuLower) ||
    /adreno (7[3-9]\d|8\d\d)/.test(gpuLower) ||
    /immortalis-g(715|720|925)/.test(gpuLower) ||
    /mali-g(710|715|720|78)/.test(gpuLower) ||
    /apple gpu|apple m[1-9]|apple a1[5-9]/.test(gpuLower) ||
    /rtx|radeon rx|arc a\d|geforce gtx 1[06]|geforce gtx [234]/.test(gpuLower);

  const isUpperMid =
    /adreno \(tm\) (6[4-9]\d|7[0-2]\d)/.test(gpuLower) ||
    /adreno (6[4-9]\d|7[0-2]\d)/.test(gpuLower) ||
    /mali-g(76|77|610|615|68)/.test(gpuLower) ||
    /xclipse/.test(gpuLower) ||
    /intel.*iris|intel.*uhd/.test(gpuLower);

  const isEntryBudget =
    /adreno \(tm\) ([345]\d\d|61[025689])/.test(gpuLower) ||
    /adreno ([345]\d\d|61[025689])/.test(gpuLower) ||
    /mali-g(51|52|57 mc[12])|mali-t|powervr|ge8320|swiftshader|llvmpipe/.test(gpuLower);

  if (isEntryBudget || (navMem !== null && navMem <= 3) || cpuCores <= 4) {
    tier = 4;
  } else if (isFlagshipMobileOrDesktop && (navMem === null || navMem >= 6) && cpuCores >= 6) {
    tier = 1;
  } else if (isUpperMid || (navMem !== null && navMem >= 6 && cpuCores >= 8)) {
    tier = 2;
  } else {
    tier = 3;
  }

  // Pick optimal target FPS matching supported display modes
  const pickFps = (ideal: number): FpsLimitOption => {
    const cap = Math.min(ideal, maxRefreshHz);
    if (cap >= 144) return 144;
    if (cap >= 120) return 120;
    if (cap >= 90) return 90;
    return 60;
  };

  if (tier === 1) {
    return {
      tier: 1,
      tierLabel: 'Tier 1 • Flagship / Ultra',
      gpuRenderer,
      cpuCores,
      deviceMemoryGb: navMem,
      maxRefreshHz,
      recommendedQuality: 'ultra',
      recommendedResolutionScale: 1.0,
      recommendedFpsLimit: nativeDevice.isNativeAndroid() ? 0 : pickFps(120),
    };
  }
  if (tier === 2) {
    return {
      tier: 2,
      tierLabel: 'Tier 2 • High Performance',
      gpuRenderer,
      cpuCores,
      deviceMemoryGb: navMem,
      maxRefreshHz,
      recommendedQuality: 'high',
      recommendedResolutionScale: 0.95,
      recommendedFpsLimit: pickFps(120),
    };
  }
  if (tier === 3) {
    return {
      tier: 3,
      tierLabel: 'Tier 3 • Balanced Mobile',
      gpuRenderer,
      cpuCores,
      deviceMemoryGb: navMem,
      maxRefreshHz,
      recommendedQuality: 'medium',
      recommendedResolutionScale: 0.85,
      recommendedFpsLimit: pickFps(90),
    };
  }
  return {
    tier: 4,
    tierLabel: 'Tier 4 • Competitive Battery / Low',
    gpuRenderer,
    cpuCores,
    deviceMemoryGb: navMem,
    maxRefreshHz,
    recommendedQuality: 'low',
    recommendedResolutionScale: 0.7,
    recommendedFpsLimit: 60,
  };
}
