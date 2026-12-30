import {
  ASSET_PACKS,
  DEFAULT_OPENVAIM_MIRRORS,
  getAssetPack,
  OPENVAIM_AGENTS,
  OPENVAIM_PLAYER_ARMS,
  OPENVAIM_WEAPONS,
  PLAYABLE_AGENT_IDS,
  resolveLocalFileKey,
  type AssetPackId,
  type PlayableAgentId,
  type RemoteAssetFile,
} from '@render/openVaimCatalog';
import type { WeaponId } from '@sim/types';

export interface StoredAssetRecord {
  key: string;
  bytes: ArrayBuffer;
  contentType: string;
  updatedAt: number;
}

export interface PackDownloadProgress {
  packId: AssetPackId;
  fileIndex: number;
  totalFiles: number;
  currentFile: string;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface AssetPackSummary {
  storedKeys: Set<string>;
  totalBytes: number;
  installedWeapons: WeaponId[];
  installedAgents: string[];
  installedAgentArms: PlayableAgentId[];
  packInstalled: Record<AssetPackId, boolean>;
}

const DB_NAME = 'goodaim-valm-packs-v1';
const STORE_NAME = 'files';
const CUSTOM_MIRROR_KEY = 'goodaim-valm-pack-mirror-v1';

function openPackDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in this environment'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Offline IndexedDB asset pack manager for GoodAim Valm.
 * Supports 1-tap downloading directly from openVaim (with automatic CDN fallback)
 * AND offline local import (.goodaimpack bundle or raw .bin/.json/.png/.jpg files).
 */
export class AssetPackStore {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private memFallback = new Map<string, StoredAssetRecord>();
  private keySizes = new Map<string, number>();
  private listeners = new Set<() => void>();
  private initialized = false;
  private downloadingPack: AssetPackId | null = null;

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  isDownloading(): AssetPackId | null {
    return this.downloadingPack;
  }

  getCustomMirror(): string {
    try {
      return localStorage.getItem(CUSTOM_MIRROR_KEY) ?? '';
    } catch {
      return '';
    }
  }

  setCustomMirror(url: string): void {
    try {
      const trimmed = url.trim();
      if (!trimmed) localStorage.removeItem(CUSTOM_MIRROR_KEY);
      else localStorage.setItem(CUSTOM_MIRROR_KEY, trimmed.endsWith('/') ? trimmed : `${trimmed}/`);
    } catch {
      // ignore storage errors
    }
  }

  private async getDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return null;
    if (!this.dbPromise) {
      this.dbPromise = openPackDb().catch(() => null as unknown as IDBDatabase);
    }
    return this.dbPromise;
  }

  async init(): Promise<AssetPackSummary> {
    if (!this.initialized) {
      await this.refreshIndex();
      this.initialized = true;
    }
    return this.getSummary();
  }

  async refreshIndex(): Promise<void> {
    const db = await this.getDb();
    this.keySizes.clear();
    if (!db) {
      for (const [k, rec] of this.memFallback.entries()) {
        this.keySizes.set(k, rec.bytes.byteLength);
      }
      return;
    }
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (cur) {
          const val = cur.value as StoredAssetRecord;
          this.keySizes.set(val.key, val.bytes?.byteLength ?? 0);
          cur.continue();
        } else {
          resolve();
        }
      };
      req.onerror = () => resolve();
    });
  }

  getSummary(): AssetPackSummary {
    const storedKeys = new Set(this.keySizes.keys());
    let totalBytes = 0;
    for (const sz of this.keySizes.values()) totalBytes += sz;

    const installedWeapons = (Object.keys(OPENVAIM_WEAPONS) as WeaponId[]).filter((wid) => {
      const spec = OPENVAIM_WEAPONS[wid];
      return storedKeys.has(spec.jsonKey) && storedKeys.has(spec.binKey);
    });

    const installedAgents = Object.keys(OPENVAIM_AGENTS).filter((aid) => {
      const spec = OPENVAIM_AGENTS[aid];
      return storedKeys.has(spec.binKey) && storedKeys.has(spec.albedoKey);
    });

    const installedAgentArms = PLAYABLE_AGENT_IDS.filter((aid) => {
      const spec = OPENVAIM_PLAYER_ARMS[aid];
      return storedKeys.has(spec.jsonKey) && storedKeys.has(spec.binKey) && storedKeys.has(spec.textureKey);
    });

    const packInstalled = {
      'starter-weapons': false,
      'full-weapons': false,
      'bot-agents': false,
      'agent-arms': false,
    } as Record<AssetPackId, boolean>;

    for (const pack of ASSET_PACKS) {
      packInstalled[pack.id] = pack.files.every((f) => storedKeys.has(f.key));
    }

    return {
      storedKeys,
      totalBytes,
      installedWeapons,
      installedAgents,
      installedAgentArms,
      packInstalled,
    };
  }

  hasWeapon(weaponId: WeaponId): boolean {
    const spec = OPENVAIM_WEAPONS[weaponId];
    return this.keySizes.has(spec.jsonKey) && this.keySizes.has(spec.binKey);
  }

  hasAgent(agentId: string): boolean {
    const spec = OPENVAIM_AGENTS[agentId];
    return Boolean(spec && this.keySizes.has(spec.binKey) && this.keySizes.has(spec.albedoKey));
  }

  hasAgentArms(agentId: PlayableAgentId): boolean {
    const spec = OPENVAIM_PLAYER_ARMS[agentId];
    return Boolean(
      spec &&
        this.keySizes.has(spec.jsonKey) &&
        this.keySizes.has(spec.binKey) &&
        this.keySizes.has(spec.textureKey),
    );
  }

  getInstalledAgentIds(): string[] {
    return Object.keys(OPENVAIM_AGENTS).filter((id) => this.hasAgent(id));
  }

  async putFile(key: string, bytes: ArrayBuffer, contentType: string): Promise<void> {
    const record: StoredAssetRecord = {
      key,
      bytes,
      contentType,
      updatedAt: Date.now(),
    };
    this.keySizes.set(key, bytes.byteLength);
    const db = await this.getDb();
    if (!db) {
      this.memFallback.set(key, record);
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write IndexedDB'));
    });
  }

  async getFile(key: string): Promise<StoredAssetRecord | null> {
    const db = await this.getDb();
    if (!db) {
      return this.memFallback.get(key) ?? null;
    }
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as StoredAssetRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  }

  async getJson<T = unknown>(key: string): Promise<T | null> {
    const rec = await this.getFile(key);
    if (!rec) return null;
    const text = new TextDecoder().decode(rec.bytes);
    return JSON.parse(text) as T;
  }

  async deletePack(packId: AssetPackId): Promise<void> {
    const pack = getAssetPack(packId);
    // Keep shared files (like arms.png or silencer-s0.png) if still needed by another installed pack
    const otherPacks = ASSET_PACKS.filter((p) => p.id !== packId);
    const summary = this.getSummary();
    const keepKeys = new Set<string>();
    for (const op of otherPacks) {
      if (summary.packInstalled[op.id]) {
        for (const f of op.files) keepKeys.add(f.key);
      }
    }

    const keysToDelete = pack.files.map((f) => f.key).filter((k) => !keepKeys.has(k));
    await this.deleteKeys(keysToDelete);
    this.emit();
  }

  async clearAll(): Promise<void> {
    this.keySizes.clear();
    this.memFallback.clear();
    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
    this.emit();
  }

  private async deleteKeys(keys: string[]): Promise<void> {
    for (const k of keys) {
      this.keySizes.delete(k);
      this.memFallback.delete(k);
    }
    const db = await this.getDb();
    if (!db || keys.length === 0) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const k of keys) store.delete(k);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  private async fetchWithMirrors(file: RemoteAssetFile): Promise<ArrayBuffer> {
    const custom = this.getCustomMirror();
    const mirrors = custom ? [custom, ...DEFAULT_OPENVAIM_MIRRORS] : [...DEFAULT_OPENVAIM_MIRRORS];
    let lastError: unknown = null;

    for (const baseUrl of mirrors) {
      const url = `${baseUrl}${file.repoPath}`;
      try {
        const res = await fetch(url, { mode: 'cors', cache: 'default' });
        if (!res.ok) {
          lastError = new Error(`HTTP ${res.status} (${url})`);
          continue;
        }
        return await res.arrayBuffer();
      } catch (err) {
        lastError = err;
      }
    }
    throw new Error(
      `Download failed for ${file.fileName}: ${lastError instanceof Error ? lastError.message : 'Network error'}`,
    );
  }

  /**
   * 1-Tap download of a prepared openVaim pack directly inside GoodAim.
   * Skips files already cached in IndexedDB so retries/resumes are instant.
   */
  async downloadPack(
    packId: AssetPackId,
    onProgress?: (p: PackDownloadProgress) => void,
  ): Promise<{ downloadedFiles: number; totalBytes: number }> {
    if (this.downloadingPack) {
      throw new Error('Another pack download is already in progress');
    }
    this.downloadingPack = packId;
    const pack = getAssetPack(packId);
    let loadedBytes = 0;
    let downloadedFiles = 0;

    try {
      for (let i = 0; i < pack.files.length; i++) {
        const f = pack.files[i];
        onProgress?.({
          packId,
          fileIndex: i,
          totalFiles: pack.files.length,
          currentFile: f.fileName,
          loadedBytes,
          totalBytes: pack.totalBytes,
          percent: Math.min(99, Math.round((loadedBytes / Math.max(1, pack.totalBytes)) * 100)),
        });

        if (this.keySizes.has(f.key)) {
          loadedBytes += this.keySizes.get(f.key) ?? f.approxBytes;
          continue;
        }

        const buf = await this.fetchWithMirrors(f);
        await this.putFile(f.key, buf, f.contentType);
        loadedBytes += buf.byteLength;
        downloadedFiles++;
      }

      onProgress?.({
        packId,
        fileIndex: pack.files.length,
        totalFiles: pack.files.length,
        currentFile: 'Done',
        loadedBytes: pack.totalBytes,
        totalBytes: pack.totalBytes,
        percent: 100,
      });

      this.emit();
      return { downloadedFiles, totalBytes: loadedBytes };
    } finally {
      this.downloadingPack = null;
    }
  }

  /**
   * 1-Tap download of a single Agent's 1P hands & sleeves (~2.5 MB).
   */
  async downloadAgentArms(
    agentId: PlayableAgentId,
    onProgress?: (p: PackDownloadProgress) => void,
  ): Promise<void> {
    if (this.downloadingPack) {
      throw new Error('Another pack download is already in progress');
    }
    this.downloadingPack = 'agent-arms';
    const spec = OPENVAIM_PLAYER_ARMS[agentId];
    let loadedBytes = 0;

    try {
      for (let i = 0; i < spec.files.length; i++) {
        const f = spec.files[i];
        onProgress?.({
          packId: 'agent-arms',
          fileIndex: i,
          totalFiles: spec.files.length,
          currentFile: f.fileName,
          loadedBytes,
          totalBytes: spec.totalBytes,
          percent: Math.min(99, Math.round((loadedBytes / Math.max(1, spec.totalBytes)) * 100)),
        });
        if (this.keySizes.has(f.key)) {
          loadedBytes += this.keySizes.get(f.key) ?? f.approxBytes;
          continue;
        }
        const buf = await this.fetchWithMirrors(f);
        await this.putFile(f.key, buf, f.contentType);
        loadedBytes += buf.byteLength;
      }
      onProgress?.({
        packId: 'agent-arms',
        fileIndex: spec.files.length,
        totalFiles: spec.files.length,
        currentFile: 'Done',
        loadedBytes: spec.totalBytes,
        totalBytes: spec.totalBytes,
        percent: 100,
      });
      this.emit();
    } finally {
      this.downloadingPack = null;
    }
  }

  /**
   * Imports either a `.goodaimpack` JSON bundle (`{ format: "goodaim-pack-v1", files: { key: { contentType, base64 } } }`)
   * OR multiple raw openVaim files (`.bin`, `.json`, `.png`, `.jpg`) selected from the user's device.
   */
  async importLocalFiles(files: FileList | File[]): Promise<{ imported: number; skipped: number }> {
    const arr = Array.from(files);
    let imported = 0;
    let skipped = 0;

    for (const file of arr) {
      if (file.name.toLowerCase().endsWith('.goodaimpack')) {
        const text = await file.text();
        const bundle = JSON.parse(text) as {
          format?: string;
          files?: Record<string, { contentType?: string; base64?: string; text?: string }>;
        };
        if (bundle.format !== 'goodaim-pack-v1' || !bundle.files) {
          throw new Error(`Invalid pack bundle: ${file.name}`);
        }
        for (const [key, entry] of Object.entries(bundle.files)) {
          if (entry.base64) {
            const buf = base64ToArrayBuffer(entry.base64);
            await this.putFile(key, buf, entry.contentType ?? 'application/octet-stream');
            imported++;
          } else if (entry.text !== undefined) {
            const buf = new TextEncoder().encode(entry.text).buffer;
            await this.putFile(key, buf, entry.contentType ?? 'application/json');
            imported++;
          }
        }
        continue;
      }

      const resolved = resolveLocalFileKey(file.name);
      if (!resolved) {
        skipped++;
        continue;
      }
      const buf = await file.arrayBuffer();
      await this.putFile(resolved.key, buf, resolved.contentType);
      imported++;
    }

    if (imported > 0) this.emit();
    return { imported, skipped };
  }
}
