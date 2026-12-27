import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PanShelfStore, emptyCatalog } from '../src/store.js';
import { PanShelfSite } from '../src/site.js';
import { defineToolCompat } from '../src/define-tool.js';
import { apply } from '../index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pan-shelf-smoke-'));
const SITE_PORT = 8795;
const API_PORT = 8796;

function fixtureCatalog() {
  const catalog = emptyCatalog();
  catalog.generatedAt = '2026-12-27T04:00:00.000Z';
  catalog.durationMs = 12000;
  catalog.stats = {
    folders: 12,
    files: 40,
    videos: 3,
    bytes: 5 * 1024 * 1024 * 1024,
    groups: 2,
    categories: {
      anime: { groups: 1, videos: 2, bytes: 3 * 1024 * 1024 * 1024 },
      movie: { groups: 1, videos: 1, bytes: 2 * 1024 * 1024 * 1024 },
      series: { groups: 0, videos: 0, bytes: 0 },
      other: { groups: 0, videos: 0, bytes: 0 },
    },
  };
  catalog.groups = [
    {
      id: 'g-anime', title: '测试动画 第一季', category: 'anime', path: ['来自：分享', '测试动画 第一季'],
      root: '来自：分享', videoCount: 2, bytes: 3 * 1024 * 1024 * 1024,
      updatedAt: 1797692871212, quality: '1080P',
      files: [
        { name: 'S01E01.mkv', size: 1.5 * 1024 ** 3, ext: '.mkv', updatedAt: 1797692871212, path: '' },
        { name: 'S01E02.mkv', size: 1.5 * 1024 ** 3, ext: '.mkv', updatedAt: 1797692871212, path: '' },
      ],
    },
    {
      id: 'g-movie', title: '测试电影', category: 'movie', path: ['来自：分享', '测试电影'],
      root: '来自：分享', videoCount: 1, bytes: 2 * 1024 * 1024 * 1024,
      updatedAt: 1797600000000, quality: '4K',
      files: [{ name: '测试电影.2026.4K.mkv', size: 2 * 1024 ** 3, ext: '.mkv', updatedAt: 1797600000000, path: '' }],
    },
  ];
  return catalog;
}

async function main() {
  const store = new PanShelfStore({
    dataDir: temp, sitePort: SITE_PORT, siteHost: '127.0.0.1',
    cookiePath: path.join(temp, 'missing-cookie.txt'), autoStart: false,
  });
  store.writeCatalog(fixtureCatalog());
  const site = new PanShelfSite({ store, siteDir: path.join(ROOT, 'site'), iconPath: path.join(ROOT, 'icon.svg') });
  const info = await site.start();
  assert.equal(info.running, true);
  assert.equal(info.url, `http://127.0.0.1:${SITE_PORT}/`);

  const base = `http://127.0.0.1:${SITE_PORT}`;
  let res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /网盘片库/);
  assert.match(html, /id="search"/);

  res = await fetch(`${base}/app.js`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /\/api\/catalog/);

  res = await fetch(`${base}/style.css`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /\.card/);

  res = await fetch(`${base}/api/catalog`);
  assert.equal(res.status, 200);
  const catalog = await res.json();
  assert.equal(catalog.groups.length, 2);
  assert.equal(catalog.groups[0].title, '测试动画 第一季');
  assert.equal(catalog.stats.videos, 3);

  res = await fetch(`${base}/favicon.svg`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /svg/);

  res = await fetch(`${base}/no-such-file`);
  assert.equal(res.status, 404);
  await site.stop();
  assert.equal(site.running, false);

  // The Host entry: tool registration + query/status against the same fixture.
  let capturedTool = null;
  const fakeCtx = {
    tools: {
      register(tool) {
        capturedTool = tool;
        return () => {};
      },
    },
    logger: { warn() {} },
  };
  const dispose = apply(fakeCtx, {
    dataDir: temp,
    sitePort: API_PORT,
    siteHost: '127.0.0.1',
    cookiePath: path.join(temp, 'missing-cookie.txt'),
    autoStart: false,
  });
  assert.ok(capturedTool);
  assert.equal(capturedTool.name, 'pan_shelf');
  assert.equal(capturedTool.parameters.type, 'object');
  assert.equal(capturedTool.output.schema.additionalProperties, true);

  const query = await capturedTool.execute({ action: 'query', query: '动画', category: 'all' }, {});
  assert.equal(query.ok, true);
  assert.equal(query.data.total, 1);
  assert.equal(query.data.items[0].title, '测试动画 第一季');

  const status = await capturedTool.execute({ action: 'status' }, {});
  assert.equal(status.ok, true);
  assert.equal(status.data.catalog.groups, 2);
  assert.equal(status.data.cookieExists, false);

  const missing = await capturedTool.execute({ action: 'nope' }, {});
  assert.equal(missing.ok, false);

  dispose();
  const toolDef = defineToolCompat({
    name: 'x', description: 'x', parameters: { a: { type: 'string', required: true } },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: String(v) }] },
    execute: async (a) => a.a,
  });
  assert.deepEqual(toolDef.parameters.required, ['a']);

  fs.rmSync(temp, { recursive: true, force: true });
  console.log('smoke ok: site, catalog API, static assets, plugin tool, defineToolCompat');
}

main().catch((error) => {
  console.error(error);
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* ignore */ }
  process.exit(1);
});
