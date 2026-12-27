import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PanShelfStore, catalogSummary } from './src/store.js';
import { PanShelfSite } from './src/site.js';
import { scanQuarkDrive } from './src/scanner.js';
import { defineToolCompat } from './src/define-tool.js';
import { formatBytes, HOST_ANY, HOST_LOOPBACK } from './src/config.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.join(ROOT, 'site');
const ICON_PATH = path.join(ROOT, 'icon.svg');
const VERSION = '0.1.0';
const ROUTE_BASE = '/api/pan-shelf';
const MAX_BODY = 64 * 1024;

export const name = 'dsh-pan-shelf';
export const inject = ['tools'];

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('请求体太大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('请求体不是合法 JSON'));
      }
    });
    req.on('error', reject);
  });
}

function summarizeConfig(config) {
  return {
    cookiePath: config.cookiePath,
    sitePort: config.sitePort,
    siteHost: config.siteHost,
    autoStart: config.autoStart,
  };
}

export function apply(ctx, rowConfig = {}) {
  const store = new PanShelfStore(rowConfig);
  const site = new PanShelfSite({ store, siteDir: SITE_DIR, iconPath: ICON_PATH });
  const state = {
    scanning: false,
    scanStartedAt: null,
    scanProgress: null,
    lastError: null,
    clientReadyAt: null,
  };
  let scanPromise = null;
  let scanAbort = null;
  let disposed = false;
  let lastStatusWrite = 0;
  const disposers = [];

  function statusPayload() {
    const config = store.config;
    const catalog = store.readCatalog();
    const summary = catalogSummary(catalog);
    return {
      ok: true,
      version: VERSION,
      pluginLoaded: true,
      dataDir: store.dataDir,
      cookiePath: config.cookiePath,
      cookieExists: fs.existsSync(config.cookiePath),
      site: site.info(),
      scanning: state.scanning,
      scanStartedAt: state.scanStartedAt,
      scanProgress: state.scanProgress,
      catalog: summary,
      lastError: state.lastError,
      clientReadyAt: state.clientReadyAt,
      settings: summarizeConfig(config),
    };
  }

  function persistStatus(force = true) {
    const now = Date.now();
    if (!force && now - lastStatusWrite < 1000) return;
    lastStatusWrite = now;
    store.writeStatus({ pluginLoaded: true, version: VERSION, ...statusPayload() });
  }

  function describeStatus(payload) {
    const lines = [];
    const siteInfo = payload.site;
    if (siteInfo.running) {
      lines.push(`本地资源站：运行中 ${siteInfo.url}${siteInfo.lanUrls?.length ? `（局域网：${siteInfo.lanUrls.join(' , ')}）` : ''}`);
    } else {
      lines.push('本地资源站：未运行');
    }
    const catalog = payload.catalog;
    lines.push(`片库：${catalog.groups} 个条目 / ${catalog.videos} 个视频 / ${catalog.bytesText}`);
    lines.push(catalog.generatedAt ? `最后扫描：${catalog.generatedAt}` : '还没扫描过');
    if (payload.scanning) {
      const p = payload.scanProgress || {};
      lines.push(`扫描中：已看 ${p.foldersScanned || 0} 个文件夹 / ${p.videosFound || 0} 个视频`);
    }
    if (!payload.cookieExists) lines.push(`Cookie 文件不存在：${payload.cookiePath}`);
    if (payload.lastError) lines.push(`上次错误：${payload.lastError}`);
    return lines.join('\n');
  }

  function startScan() {
    if (scanPromise) return scanPromise;
    const config = store.config;
    state.scanning = true;
    state.lastError = null;
    state.scanStartedAt = new Date().toISOString();
    state.scanProgress = { foldersScanned: 0, filesScanned: 0, videosFound: 0, groupsFound: 0, bytes: 0, queueLength: 0 };
    scanAbort = new AbortController();
    persistStatus(true);
    scanPromise = scanQuarkDrive({
      cookiePath: config.cookiePath,
      rootFid: '0',
      concurrency: 4,
      signal: scanAbort.signal,
      onProgress: (progress) => {
        if (disposed) return;
        state.scanProgress = progress;
        persistStatus(false);
      },
    }).then((catalog) => {
      store.writeCatalog(catalog);
      state.lastError = null;
      persistStatus(true);
      return catalog;
    }).catch((error) => {
      state.lastError = String(error?.message || error);
      throw error;
    }).finally(() => {
      state.scanning = false;
      state.scanProgress = null;
      scanPromise = null;
      scanAbort = null;
      persistStatus(true);
    });
    return scanPromise;
  }

  async function updateConfig(patch) {
    const before = store.config;
    const next = store.saveSettings(patch);
    const moved = before.siteHost !== next.siteHost || before.sitePort !== next.sitePort;
    if (moved && site.running) {
      try {
        await site.restart();
      } catch (error) {
        state.lastError = String(error?.message || error);
      }
    } else if (!before.autoStart && next.autoStart && !site.running) {
      site.start().catch((error) => {
        state.lastError = String(error?.message || error);
        persistStatus(true);
      });
    }
    persistStatus(true);
    return next;
  }

  const tool = defineToolCompat({
    name: 'pan_shelf',
    description: '网盘片库：扫描夸克网盘里的动漫、电影和剧集，运行一个只读的本地资源目录站。'
      + 'action=status 看状态；scan 重新扫描网盘（默认等扫描完成，约 20–60 秒）；site 启动/停止本地站；'
      + 'query 搜索片目；config 查看或修改 Cookie 路径/端口/访问范围；open 返回本地站地址。',
    parameters: {
      action: { type: 'string', enum: ['status', 'scan', 'site', 'query', 'config', 'open'], description: '要执行的操作（默认 status）。' },
      wait: { type: 'boolean', description: 'action=scan 时是否等扫描完成，默认 true。' },
      state: { type: 'string', enum: ['start', 'stop'], description: 'action=site 时的动作：start 或 stop。' },
      query: { type: 'string', description: 'action=query 的搜索词（匹配片名、文件夹、文件名）。' },
      category: { type: 'string', enum: ['all', 'anime', 'movie', 'series', 'other'], description: 'action=query 的分类过滤。' },
      limit: { type: 'number', description: 'action=query 最多返回多少条，默认 15，最大 50。' },
      cookiePath: { type: 'string', description: 'action=config：夸克 Cookie 文件路径。' },
      sitePort: { type: 'number', description: 'action=config：本地资源站端口（1024–65535）。' },
      siteHost: { type: 'string', description: 'action=config：127.0.0.1（仅本机）或 0.0.0.0（局域网可访问）。' },
      autoStart: { type: 'boolean', description: 'action=config：插件加载时是否自动启动本地站。' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          ok: { type: 'boolean', required: true },
          action: { type: 'string', required: true },
          message: { type: 'string', required: true },
          url: { type: 'string' },
          data: { type: 'json' },
        },
      },
      render(_args, value) {
        return [{ type: 'text', text: value.message + (value.url ? `\n${value.url}` : '') }];
      },
    },
    timeoutMs: 300000,
    isConcurrencySafe(args) {
      return !args || args.action === 'status' || args.action === 'query' || args.action === 'open' || args.action === 'config';
    },
    async execute(args = {}) {
      const action = typeof args?.action === 'string' ? args.action : 'status';
      if (action === 'status') {
        const payload = statusPayload();
        const result = { ok: true, action, message: describeStatus(payload), data: payload };
        if (payload.site.url) result.url = payload.site.url;
        return result;
      }
      if (action === 'scan') {
        const waiting = startScan();
        if (args.wait === false) {
          return { ok: true, action, message: '已开始扫描夸克网盘；稍后用 action=status 查看进度。' };
        }
        const catalog = await waiting;
        const payload = statusPayload();
        const summary = `扫描完成：${catalog.stats.groups} 个条目 / ${catalog.stats.videos} 个视频 / ${formatBytes(catalog.stats.bytes)}（用时 ${Math.max(1, Math.round(catalog.durationMs / 1000))} 秒）。`;
        const result = { ok: true, action, message: `${summary}\n${describeStatus(payload)}`, data: payload };
        if (payload.site.url) result.url = payload.site.url;
        return result;
      }
      if (action === 'site') {
        if (args.state === 'stop') {
          await site.stop();
          persistStatus(true);
          const payload = statusPayload();
          return { ok: true, action, message: '本地资源站已停止。', data: payload };
        }
        try {
          await site.start();
        } catch (error) {
          state.lastError = String(error?.message || error);
          persistStatus(true);
          return { ok: false, action, message: state.lastError };
        }
        state.lastError = null;
        persistStatus(true);
        const payload = statusPayload();
        const result = { ok: true, action, message: describeStatus(payload), data: payload };
        if (payload.site.url) result.url = payload.site.url;
        return result;
      }
      if (action === 'open') {
        const config = store.config;
        if (!site.running) {
          try {
            await site.start();
          } catch (error) {
            state.lastError = String(error?.message || error);
            persistStatus(true);
            return { ok: false, action, message: state.lastError };
          }
          state.lastError = null;
          persistStatus(true);
        }
        const payload = statusPayload();
        const urls = payload.site.url ? ['本地：' + payload.site.url, ...payload.site.lanUrls.map((u) => '局域网：' + u)] : [];
        const result = {
          ok: true,
          action,
          message: payload.site.url ? `资源站地址：\n${urls.join('\n')}` : '本地资源站还没启动。',
          data: { site: payload.site, host: config.siteHost },
        };
        if (payload.site.url) result.url = payload.site.url;
        return result;
      }
      if (action === 'query') {
        const catalog = store.readCatalog();
        const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
        const category = ['anime', 'movie', 'series', 'other'].includes(args.category) ? args.category : 'all';
        const limit = Math.max(1, Math.min(50, Math.round(Number(args.limit) || 15)));
        const matches = (catalog.groups || []).filter((group) => {
          if (category !== 'all' && group.category !== category) return false;
          if (!q) return true;
          const hay = `${group.title || ''} ${(group.path || []).join(' ')} ${(group.files || []).map((f) => `${f.path || ''} ${f.name || ''}`).join(' ')}`.toLowerCase();
          return hay.includes(q);
        });
        const list = matches.slice(0, limit).map((group) => ({
          id: group.id,
          title: group.title,
          category: group.category,
          root: group.root,
          videoCount: group.videoCount,
          bytes: group.bytes,
          quality: group.quality || '',
          updatedAt: group.updatedAt || null,
          files: (group.files || []).slice(0, 5).map((f) => f.name),
        }));
        const message = `搜到 ${matches.length} 个条目${q ? `（关键词「${args.query.trim()}」）` : ''}，显示前 ${list.length} 个：\n`
          + (list.length ? list.map((entry, i) => `${i + 1}. ${entry.title} · ${entry.category} · ${entry.videoCount} 个视频 · ${formatBytes(entry.bytes)}`).join('\n') : '（没有匹配）');
        return { ok: true, action, message, data: { total: matches.length, items: list } };
      }
      if (action === 'config') {
        const patch = {};
        if (typeof args.cookiePath === 'string' && args.cookiePath.trim()) patch.cookiePath = args.cookiePath.trim();
        if (args.sitePort !== undefined && args.sitePort !== null && args.sitePort !== '') patch.sitePort = args.sitePort;
        if (args.siteHost === HOST_LOOPBACK || args.siteHost === HOST_ANY) patch.siteHost = args.siteHost;
        if (typeof args.autoStart === 'boolean') patch.autoStart = args.autoStart;
        if (Object.keys(patch).length > 0) await updateConfig(patch);
        const payload = statusPayload();
        const current = summarizeConfig(store.config);
        const result = {
          ok: true,
          action,
          message: `当前设置：Cookie 路径 ${current.cookiePath} · 端口 ${current.sitePort} · 监听 ${current.siteHost} · 自动启动 ${current.autoStart ? '是' : '否'}\n${describeStatus(payload)}`,
          data: { settings: current, status: payload },
        };
        if (payload.site.url) result.url = payload.site.url;
        return result;
      }
      return { ok: false, action, message: `未知 action：${action}` };
    },
  });
  disposers.push(ctx.tools.register(tool));

  const routeHandler = async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const sub = url.pathname.slice(ROUTE_BASE.length) || '/';
      if (sub === '/status' && req.method === 'GET') {
        sendJson(res, 200, statusPayload());
        return;
      }
      if (sub === '/client-ready' && req.method === 'POST') {
        state.clientReadyAt = new Date().toISOString();
        persistStatus(true);
        sendJson(res, 200, { ok: true });
        return;
      }
      if (sub === '/scan' && req.method === 'POST') {
        startScan();
        sendJson(res, 200, { ok: true, scanning: true, status: statusPayload() });
        return;
      }
      if (sub === '/site' && req.method === 'POST') {
        const body = await readRequestBody(req);
        const action = body?.action === 'stop' ? 'stop' : 'start';
        if (action === 'stop') {
          await site.stop();
        } else {
          try {
            await site.start();
          } catch (error) {
            state.lastError = String(error?.message || error);
            persistStatus(true);
            sendJson(res, 500, { ok: false, error: state.lastError, status: statusPayload() });
            return;
          }
        }
        persistStatus(true);
        sendJson(res, 200, { ok: true, status: statusPayload() });
        return;
      }
      if (sub === '/settings' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, settings: summarizeConfig(store.config), status: statusPayload() });
        return;
      }
      if (sub === '/settings' && req.method === 'POST') {
        const body = await readRequestBody(req);
        const patch = {};
        if (body && typeof body === 'object') {
          if (typeof body.cookiePath === 'string' && body.cookiePath.trim()) patch.cookiePath = body.cookiePath.trim();
          if (body.sitePort !== undefined) patch.sitePort = body.sitePort;
          if (body.siteHost === HOST_LOOPBACK || body.siteHost === HOST_ANY) patch.siteHost = body.siteHost;
          if (typeof body.autoStart === 'boolean') patch.autoStart = body.autoStart;
        }
        await updateConfig(patch);
        sendJson(res, 200, { ok: true, settings: summarizeConfig(store.config), status: statusPayload() });
        return;
      }
      sendJson(res, 404, { ok: false, error: 'not found' });
    } catch (error) {
      try {
        sendJson(res, 400, { ok: false, error: String(error?.message || error) });
      } catch { /* ignore */ }
    }
  };

  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (webCtx) => {
      try {
        const dispose = webCtx.webServer.register({ kind: 'prefix', path: ROUTE_BASE, handler: routeHandler });
        if (typeof webCtx.effect === 'function') webCtx.effect(() => dispose, 'pan-shelf: http routes');
        else if (typeof dispose === 'function') disposers.push(dispose);
      } catch (error) {
        ctx.logger?.warn?.(`[dsh-pan-shelf] 路由注册失败：${String(error?.message || error)}`);
      }
    });
  }

  try {
    store.ensure();
    persistStatus(true);
    if (store.config.autoStart) {
      site.start().then(() => persistStatus(true)).catch((error) => {
        state.lastError = String(error?.message || error);
        persistStatus(true);
      });
    }
  } catch (error) {
    state.lastError = String(error?.message || error);
    try { persistStatus(true); } catch { /* ignore */ }
  }

  return async () => {
    disposed = true;
    try { scanAbort?.abort(); } catch { /* ignore */ }
    for (const dispose of disposers.reverse()) {
      try { await dispose?.(); } catch { /* ignore */ }
    }
    try { await site.stop(); } catch { /* ignore */ }
    try {
      store.writeStatus({ pluginLoaded: false, version: VERSION, site: site.info(), lastError: state.lastError });
    } catch { /* ignore */ }
  };
}
