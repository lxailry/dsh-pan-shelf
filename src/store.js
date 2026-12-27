import fs from 'node:fs';
import path from 'node:path';
import { defaultConfig, formatBytes, HOST_ANY, HOST_LOOPBACK } from './config.js';

export const CATEGORY_KEYS = ['anime', 'movie', 'series', 'other'];
export const CATEGORY_LABELS = {
  anime: '动漫',
  movie: '电影',
  series: '剧集',
  other: '其他',
};

export function emptyCatalog() {
  return {
    version: 1,
    generatedAt: null,
    durationMs: 0,
    stats: {
      folders: 0,
      files: 0,
      videos: 0,
      bytes: 0,
      groups: 0,
      categories: Object.fromEntries(CATEGORY_KEYS.map((key) => [key, { groups: 0, videos: 0, bytes: 0 }])),
    },
    groups: [],
  };
}

function clampInt(value, fallback, min, max) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function pickSettings(input, base) {
  const out = { ...base };
  if (input && typeof input === 'object') {
    if (typeof input.cookiePath === 'string' && input.cookiePath.trim()) out.cookiePath = input.cookiePath.trim();
    if (input.sitePort !== undefined) out.sitePort = clampInt(input.sitePort, base.sitePort, 1024, 65535);
    if (input.siteHost === HOST_ANY || input.siteHost === HOST_LOOPBACK) out.siteHost = input.siteHost;
    if (typeof input.autoStart === 'boolean') out.autoStart = input.autoStart;
  }
  return out;
}

export class PanShelfStore {
  constructor(rowConfig = {}) {
    const defaults = defaultConfig();
    const dataDir = typeof rowConfig?.dataDir === 'string' && rowConfig.dataDir.trim()
      ? path.resolve(rowConfig.dataDir.trim())
      : defaults.dataDir;
    this.dataDir = dataDir;
    this.defaults = pickSettings({ ...defaults, ...rowConfig, dataDir }, defaults);
    this.settingsFile = path.join(dataDir, 'settings.json');
    this.catalogFile = path.join(dataDir, 'catalog.json');
    this.statusFile = path.join(dataDir, 'status.json');
    this._catalogCache = null;
    this._settingsCache = null;
  }

  ensure() {
    fs.mkdirSync(this.dataDir, { recursive: true });
  }

  readSettings() {
    let stored = {};
    try {
      stored = JSON.parse(fs.readFileSync(this.settingsFile, 'utf8'));
    } catch {
      stored = {};
    }
    return pickSettings(stored, this.defaults);
  }

  get config() {
    return this.readSettings();
  }

  saveSettings(patch = {}) {
    const next = pickSettings({ ...this.config, ...patch }, this.defaults);
    this.ensure();
    const tmp = `${this.settingsFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, this.settingsFile);
    return next;
  }

  readCatalog() {
    try {
      const stat = fs.statSync(this.catalogFile);
      const stamp = `${stat.mtimeMs}:${stat.size}`;
      if (this._catalogCache && this._catalogCache.stamp === stamp) return this._catalogCache.data;
      const parsed = JSON.parse(fs.readFileSync(this.catalogFile, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.groups)) return emptyCatalog();
      const data = {
        ...emptyCatalog(),
        ...parsed,
        stats: { ...emptyCatalog().stats, ...(parsed.stats || {}) },
      };
      this._catalogCache = { stamp, data };
      return data;
    } catch {
      return emptyCatalog();
    }
  }

  writeCatalog(catalog) {
    this.ensure();
    const tmp = `${this.catalogFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, this.catalogFile);
    this._catalogCache = null;
  }

  writeStatus(status) {
    try {
      this.ensure();
      const tmp = `${this.statusFile}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify({ ...status, updatedAt: new Date().toISOString() }, null, 2)}\n`, 'utf8');
      fs.renameSync(tmp, this.statusFile);
    } catch {
      /* diagnostics only */
    }
  }
}

export function catalogSummary(catalog) {
  const stats = catalog?.stats || emptyCatalog().stats;
  return {
    generatedAt: catalog?.generatedAt || null,
    groups: Number(stats.groups) || 0,
    videos: Number(stats.videos) || 0,
    bytes: Number(stats.bytes) || 0,
    bytesText: formatBytes(Number(stats.bytes) || 0),
    folders: Number(stats.folders) || 0,
    files: Number(stats.files) || 0,
  };
}
