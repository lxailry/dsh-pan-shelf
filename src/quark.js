import fs from 'node:fs';

export const QUARK_ORIGIN = 'https://pan.quark.cn';
export const QUARK_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) quark-cloud-drive/2.5.20 Chrome/100.0.4896.160 Electron/18.3.5.4-b478491100 Safari/537.36 Channel/pckk_other_ch';
const SORT_URL = 'https://drive-pc.quark.cn/1/clouddrive/file/sort';

export class QuarkError extends Error {
  constructor(message, { code = 'quark_error', status = 0, auth = false } = {}) {
    super(message);
    this.name = 'QuarkError';
    this.code = code;
    this.status = status;
    this.auth = auth;
  }
}

export function readQuarkCookie(cookiePath) {
  let cookie = '';
  try {
    cookie = fs.readFileSync(cookiePath, 'utf8').trim();
  } catch {
    cookie = '';
  }
  if (!cookie) {
    throw new QuarkError(
      `没有找到夸克 Cookie：${cookiePath}（先在浏览器的 quark 登录后把 Cookie 存到这个文件，或在插件设置里改路径）`,
      { code: 'cookie_missing', status: 401, auth: true },
    );
  }
  return cookie;
}

export class QuarkClient {
  constructor(cookiePath) {
    this.cookiePath = cookiePath;
    this.cookie = readQuarkCookie(cookiePath);
  }

  headers() {
    return {
      'User-Agent': QUARK_UA,
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      Origin: QUARK_ORIGIN,
      Referer: `${QUARK_ORIGIN}/`,
      Cookie: this.cookie,
    };
  }

  async request(url, { method = 'GET', body, timeout = 20000 } = {}) {
    const headers = this.headers();
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let res;
    let text = '';
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        redirect: 'follow',
        signal: AbortSignal.timeout(timeout),
      });
      text = await res.text();
    } catch (error) {
      if (error?.name === 'TimeoutError') {
        throw new QuarkError('夸克接口超时，稍后再试', { code: 'timeout', status: 504 });
      }
      throw new QuarkError(`连夸克接口失败：${error?.message || error}`, { code: 'network', status: 502 });
    }
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }
    const hasCode = data && typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, 'code');
    const code = hasCode ? data.code : undefined;
    const message = typeof data?.message === 'string' ? data.message.trim() : '';
    if (res.status === 401 || code === 31001 || /require login/i.test(message)) {
      throw new QuarkError('夸克登录已过期，请重新扫码登录并更新 Cookie 文件', {
        code: 'auth_expired', status: 401, auth: true,
      });
    }
    if (!res.ok || (hasCode && code !== 0)) {
      const suffix = code !== undefined ? `（${code}）` : '';
      throw new QuarkError(`夸克接口失败${suffix}：${message || `HTTP ${res.status}`}`, {
        code: 'api', status: 502,
      });
    }
    return data;
  }

  async listFolder(fid, page = 1, size = 100) {
    const qs = new URLSearchParams({
      pr: 'ucpro',
      fr: 'pc',
      pdir_fid: String(fid || '0'),
      _page: String(page),
      _size: String(size),
      _fetch_total: '1',
      fetch_all_file: '1',
      _sort: 'file_type:asc,file_name:asc',
    });
    const data = await this.request(`${SORT_URL}?${qs}`);
    const raw = Array.isArray(data?.data?.list) ? data.data.list : [];
    return {
      entries: raw.map((entry) => ({
        fid: String(entry?.fid || ''),
        name: String(entry?.file_name || ''),
        isDir: Boolean(entry?.dir),
        size: Number(entry?.size) || 0,
        format: String(entry?.format_type || ''),
        updatedAt: Number(entry?.updated_at) || 0,
      })),
      total: Number(data?.data?.total) || 0,
    };
  }

  /**
   * List every page of one folder. Retries transient network/timeout errors;
   * auth and API errors are thrown immediately.
   */
  async listFolderAll(fid, { pageSize = 100, onPage = null, signal = null } = {}) {
    const all = [];
    for (let page = 1; page <= 300; page += 1) {
      if (signal?.aborted) throw new QuarkError('扫描已取消', { code: 'aborted' });
      let result;
      let lastError;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          result = await this.listFolder(fid, page, pageSize);
          break;
        } catch (error) {
          lastError = error;
          const retryable = error instanceof QuarkError
            && (error.code === 'network' || error.code === 'timeout')
            && !error.auth;
          if (!retryable || attempt === 2) throw error;
          await sleep(500 * (attempt + 1));
        }
      }
      const entries = result?.entries || [];
      all.push(...entries);
      onPage?.(entries.length);
      if (entries.length < pageSize) break;
      await sleep(30);
    }
    return all;
  }
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
