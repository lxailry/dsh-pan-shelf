import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const CSP = "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'";

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

function lanAddresses() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const item of list || []) {
      if (!item || item.internal) continue;
      if (item.family !== 'IPv4') continue;
      if (!item.address || item.address.startsWith('169.254.')) continue;
      if (!out.includes(item.address)) out.push(item.address);
    }
  }
  return out;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * After an HMR reload, a previous PanShelf instance can occasionally still own
 * the configured port for a moment. If that listener answers /api/catalog with
 * a PanShelf catalog, close it before retrying our own listen.
 */
async function reclaimStalePanShelf(port) {
  let catalog;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/catalog`, {
      signal: AbortSignal.timeout(1200),
      cache: 'no-store',
    });
    if (!response.ok) return false;
    catalog = await response.json();
  } catch {
    return false;
  }
  if (!catalog || catalog.version !== 1 || !Array.isArray(catalog.groups)) return false;
  if (!catalog.stats || catalog.source?.provider !== 'quark') return false;
  const handles = typeof process._getActiveHandles === 'function' ? process._getActiveHandles() : [];
  let closed = 0;
  for (const handle of handles) {
    try {
      if (!(handle instanceof http.Server) || !handle.listening) continue;
      const address = handle.address();
      if (!address || typeof address !== 'object' || Number(address.port) !== port) continue;
      handle.close();
      if (typeof handle.closeAllConnections === 'function') handle.closeAllConnections();
      closed += 1;
    } catch { /* keep looking */ }
  }
  if (closed > 0) await sleep(200);
  return closed > 0;
}

export class PanShelfSite {
  constructor({ store, siteDir, iconPath }) {
    this.store = store;
    this.siteDir = siteDir;
    this.iconPath = iconPath;
    this.server = null;
    this._url = null;
    this._lastError = null;
    this._starting = null;
  }

  get running() {
    return Boolean(this.server?.listening);
  }

  get url() {
    return this._url;
  }

  get lastError() {
    return this._lastError;
  }

  info() {
    const config = this.store.config;
    const port = config.sitePort;
    const lan = config.siteHost === '0.0.0.0' ? lanAddresses().map((ip) => `http://${ip}:${port}/`) : [];
    return {
      running: this.running,
      host: config.siteHost,
      port,
      url: this.running ? `http://127.0.0.1:${port}/` : null,
      lanUrls: this.running ? lan : [],
      lastError: this._lastError,
    };
  }

  async start() {
    if (this.running) return this.info();
    if (this._starting) return this._starting;
    this._starting = this.#startInner();
    try {
      return await this._starting;
    } finally {
      this._starting = null;
    }
  }

  async #startInner() {
    this._lastError = null;
    const config = this.store.config;
    const port = Number(config.sitePort);
    const host = config.siteHost === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1';
    this.store.ensure();

    const server = http.createServer((req, res) => {
      this.#handle(req, res).catch((error) => {
        try {
          if (!res.headersSent) sendJson(res, 500, { error: String(error?.message || error) });
          else res.end();
        } catch { /* ignore */ }
      });
    });
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await new Promise((resolve, reject) => {
          const onError = (error) => {
            server.removeListener('listening', onListening);
            reject(error);
          };
          const onListening = () => {
            server.removeListener('error', onError);
            resolve();
          };
          server.once('error', onError);
          server.once('listening', onListening);
          server.listen(port, host);
        });
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        if (error?.code === 'EADDRINUSE' && attempt === 0 && await reclaimStalePanShelf(port)) continue;
        const message = error?.code === 'EADDRINUSE'
          ? `端口 ${port} 已被占用，换一个端口再启动`
          : `本地资源站启动失败：${error?.message || error}`;
        this._lastError = message;
        throw new Error(message);
      }
    }
    if (lastError) throw lastError;
    server.on('error', (error) => {
      this._lastError = String(error?.message || error);
    });
    this.server = server;
    this._url = `http://127.0.0.1:${port}/`;
    return this.info();
  }

  async stop() {
    const server = this.server;
    if (!server) {
      this._url = null;
      return;
    }
    this.server = null;
    this._url = null;
    await new Promise((resolve) => {
      try {
        server.close(() => resolve());
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      } catch {
        resolve();
      }
    });
  }

  async restart() {
    const wasRunning = this.running;
    if (wasRunning) await this.stop();
    const config = this.store.config;
    if (wasRunning || config.autoStart) {
      return this.start();
    }
    return this.info();
  }

  #readAsset(name) {
    return fs.readFileSync(path.join(this.siteDir, name));
  }

  #serveStatic(res, name, type) {
    try {
      const body = this.#readAsset(name);
      res.writeHead(200, {
        'content-type': MIME[type] || 'application/octet-stream',
        'cache-control': 'no-store',
        'content-length': body.length,
        'x-content-type-options': 'nosniff',
        ...(name.endsWith('.html') ? { 'content-security-policy': CSP } : {}),
      });
      res.end(body);
    } catch {
      sendJson(res, 404, { error: 'not found' });
    }
  }

  async #handle(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('allow', 'GET, HEAD');
      sendJson(res, 405, { error: 'method not allowed' });
      return;
    }
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;
    if (pathname === '/api/catalog') {
      sendJson(res, 200, this.store.readCatalog());
      return;
    }
    if (pathname === '/api/status') {
      sendJson(res, 200, this.store.readCatalog().stats || null);
      return;
    }
    if (pathname === '/' || pathname === '/index.html') {
      this.#serveStatic(res, 'index.html', '.html');
      return;
    }
    if (pathname === '/app.js') {
      this.#serveStatic(res, 'app.js', '.js');
      return;
    }
    if (pathname === '/style.css') {
      this.#serveStatic(res, 'style.css', '.css');
      return;
    }
    if (pathname === '/favicon.svg' || pathname === '/favicon.ico') {
      try {
        const body = fs.readFileSync(this.iconPath);
        res.writeHead(200, {
          'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=3600',
          'content-length': body.length, 'x-content-type-options': 'nosniff',
        });
        res.end(body);
      } catch {
        sendJson(res, 404, { error: 'not found' });
      }
      return;
    }
    sendJson(res, 404, { error: 'not found' });
  }
}
