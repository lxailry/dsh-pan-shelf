import crypto from 'node:crypto';
import { QuarkClient, sleep } from './quark.js';
import { CATEGORY_KEYS, emptyCatalog } from './store.js';
import { formatBytes } from './config.js';

export const VIDEO_EXT = new Set([
  '.mp4', '.mkv', '.webm', '.mov', '.m4v', '.avi', '.ts', '.flv',
  '.wmv', '.mpg', '.mpeg', '.rmvb', '.rm', '.m2ts', '.vob', '.ogv',
]);

const ROOT_GROUP = '(根目录)';

// Folder-name hints for classifying a group. They are heuristics only — the
// site's category chip is a convenience, not an authoritative library record.
const ANIME_RE = /(动漫|动画|番剧|新番|国漫|日漫|漫剧|ova|oad|剧场版|アニメ|アオアシ|我推的孩子|刀剑神域|排球少年|咒术回战|噬神者|青之芦苇|全职法师|斩神|坂本日常|感谢对战|大小姐才不玩格斗|进击的巨人|Shingeki|Haikyuu|\[VCB|\[Breeze\]|鬼灭|芙莉莲|间谍过家家|孤独摇滚|桃源暗鬼|Tougen\s*Anki)/i;
const OPAQUE_NAME_RE = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,}|wonderfulVideos\d+|[\d_-]{8,})$/i;
const SERIES_RE = /(电视剧|连续剧|美剧|英剧|韩剧|日剧|港剧|台剧|泰剧|剧集|全\s*\d+\s*季|第\s*[零一二三四五六七八九十百两\d]+\s*季|S\d{1,2}\s*E\d{1,3}|Season\s*\d+)/i;
const OTHER_RE = /(手机备份|Moto\s*XT|Camera|DCIM|IMG_\d|VID_\d|录像|监控)/i;
const MOVIE_RE = /(电影|院线|蓝光|Blu-?Ray|REMUX|WEB-?DL|HDR|杜比|BD版|原盘)/i;
const EPISODE_RE = /(S\d{1,2}\s*E\d{1,3}|第\s*[零一二三四五六七八九十百两\d]+\s*[集话話]|\bEP?\s*\d{1,3}\b|第\s*\d+\s*[-~至到]\s*\d+\s*[集话話]?)/i;

function extOf(name) {
  const match = /\.[^.]+$/.exec(name || '');
  return match ? match[0].toLowerCase() : '';
}

function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), 'zh-CN', { numeric: true, sensitivity: 'base' });
}

function groupId(key) {
  return `g-${crypto.createHash('sha1').update(key).digest('hex').slice(0, 10)}`;
}

function detectQuality(text) {
  if (/2160p|4k/i.test(text)) return '4K';
  if (/1080p|1080i/i.test(text)) return '1080P';
  if (/720p/i.test(text)) return '720P';
  return '';
}

const NUMERIC_EPISODE_RE = /^(?:EP?\s*|第\s*)?\d{1,3}(?:\s*[集话話])?\s*[.\-_]?\s*\.(?:mp4|mkv|webm|mov|avi|ts|flv)$/i;

function looksEpisodic(files) {
  if (files.length < 2) return false;
  let hits = 0;
  for (const file of files) {
    const name = file.name || '';
    if (EPISODE_RE.test(`${file.path || ''} / ${name}`) || NUMERIC_EPISODE_RE.test(name.trim())) hits += 1;
  }
  return hits >= Math.max(2, Math.ceil(files.length * 0.5));
}

export function classifyGroup(group) {
  const titlePath = group.path.join(' ');
  const fileText = group.files.map((file) => `${file.path || ''} ${file.name || ''}`).join(' ');
  if (OTHER_RE.test(titlePath)) return 'other';
  if (ANIME_RE.test(titlePath) || ANIME_RE.test(fileText)) return 'anime';
  if (SERIES_RE.test(titlePath) || looksEpisodic(group.files)) return 'series';
  if (OPAQUE_NAME_RE.test(group.title)) return 'other';
  if (group.files.length <= 2) return 'movie';
  if (MOVIE_RE.test(titlePath)) return 'movie';
  return 'movie';
}

/**
 * Walk the Quark drive tree from (usually) root fid "0" and build a catalog of
 * anime / movie / series groups. Only metadata is kept — never cookies, never
 * download URLs.
 */
export async function scanQuarkDrive({
  cookiePath,
  rootFid = '0',
  concurrency = 3,
  onProgress = null,
  signal = null,
} = {}) {
  if (!cookiePath) throw new Error('缺少 cookiePath');
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const client = new QuarkClient(cookiePath);

  const queue = [{ fid: rootFid, parts: [] }];
  const groups = new Map();
  let cursor = 0;
  let foldersScanned = 0;
  let filesScanned = 0;
  let videosFound = 0;
  let bytes = 0;
  let lastProgressAt = 0;

  const emit = (current = '', force = false) => {
    if (!onProgress) return;
    const now = Date.now();
    if (!force && now - lastProgressAt < 350) return;
    lastProgressAt = now;
    onProgress({
      foldersScanned,
      filesScanned,
      videosFound,
      groupsFound: groups.size,
      bytes,
      queueLength: queue.length,
      current,
    });
  };

  while (cursor < queue.length) {
    if (signal?.aborted) throw new Error('扫描已取消');
    const batch = queue.slice(cursor, cursor + concurrency);
    cursor += batch.length;
    const batchResults = await Promise.all(batch.map(async (dir) => {
      let entries;
      let lastError;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          entries = await client.listFolderAll(dir.fid, { signal });
          break;
        } catch (error) {
          lastError = error;
          if (error?.auth || error?.code === 'api' || attempt === 2) throw error;
          await sleep(800 * (attempt + 1));
        }
      }
      if (!entries) throw lastError || new Error('读取目录失败');
      return { dir, entries };
    }));

    for (const { dir, entries } of batchResults) {
      foldersScanned += 1;
      for (const entry of entries) {
        if (entry.isDir) {
          if (!entry.fid) continue;
          if (dir.parts.length >= 48) continue;
          queue.push({ fid: entry.fid, parts: [...dir.parts, entry.name] });
          continue;
        }
        filesScanned += 1;
        const ext = extOf(entry.name) || `.${entry.format}`.toLowerCase();
        if (!VIDEO_EXT.has(ext)) continue;
        videosFound += 1;
        bytes += entry.size;
        const parts = dir.parts;
        let groupParts;
        if (parts.length === 0) groupParts = [ROOT_GROUP];
        else groupParts = parts.slice(0, Math.min(2, parts.length));
        const key = groupParts.join('\u0000');
        let group = groups.get(key);
        if (!group) {
          group = {
            key,
            path: groupParts,
            title: groupParts[groupParts.length - 1],
            files: [],
            bytes: 0,
            updatedAt: 0,
          };
          groups.set(key, group);
        }
        const relParts = parts.slice(groupParts.length);
        group.files.push({
          name: entry.name,
          size: entry.size,
          ext,
          updatedAt: entry.updatedAt,
          path: relParts.join('/'),
        });
        group.bytes += entry.size;
        if (entry.updatedAt > group.updatedAt) group.updatedAt = entry.updatedAt;
      }
    }
    emit(batchResults.map((item) => item.dir.parts.join('/')).slice(0, 2).join(' · '));
  }

  const outGroups = [];
  for (const group of groups.values()) {
    group.files.sort((a, b) => naturalCompare(`${a.path}/${a.name}`, `${b.path}/${b.name}`));
    const category = classifyGroup(group);
    const qualityText = `${group.path.join(' ')} ${group.files.slice(0, 12).map((file) => file.name).join(' ')}`;
    outGroups.push({
      id: groupId(group.key),
      title: group.title,
      category,
      path: group.path,
      root: group.path[0],
      videoCount: group.files.length,
      bytes: group.bytes,
      updatedAt: group.updatedAt || null,
      quality: detectQuality(qualityText),
      files: group.files,
    });
  }
  outGroups.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || b.bytes - a.bytes || naturalCompare(a.title, b.title));

  const categories = Object.fromEntries(CATEGORY_KEYS.map((key) => [key, { groups: 0, videos: 0, bytes: 0 }]));
  for (const group of outGroups) {
    const bucket = categories[group.category] || categories.other;
    bucket.groups += 1;
    bucket.videos += group.videoCount;
    bucket.bytes += group.bytes;
  }

  const catalog = {
    ...emptyCatalog(),
    version: 1,
    generatedAt: new Date().toISOString(),
    startedAt,
    durationMs: Date.now() - t0,
    source: { provider: 'quark', rootFid: String(rootFid) },
    stats: {
      folders: foldersScanned,
      files: filesScanned,
      videos: videosFound,
      bytes,
      groups: outGroups.length,
      categories,
    },
    groups: outGroups,
  };
  emit('', true);
  return catalog;
}

export function describeCatalog(catalog) {
  const stats = catalog.stats;
  return `${stats.groups} 个条目 / ${stats.videos} 个视频 / ${formatBytes(stats.bytes)}`;
}
