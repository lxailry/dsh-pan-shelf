/**
 * dsh-pan-shelf 客户端半：在 DSH 设置页注册「网盘片库」区块。
 * 零依赖、零构建；数据走同源 /api/pan-shelf/* 路由。
 */
window.__ModuleLoader__.load({
  id: 'dsh-pan-shelf',
  factory: (require) => {
    const module = { exports: {} };
    const React = require('react');
    const h = React.createElement;
    const NS = 'pan-shelf';
    const API = '/api/pan-shelf';

    const DICTS = {
      zh: {
        sectionLabel: '网盘片库',
        title: '网盘片库',
        subtitle: '扫描夸克网盘里的动漫与电影，运行一个只读的本地资源站。',
        siteTitle: '本地资源站',
        running: '运行中',
        stopped: '未运行',
        openSite: '打开资源站',
        startSite: '启动站点',
        stopSite: '停止站点',
        scanNow: '立即扫描',
        scanning: '正在扫描…',
        refresh: '刷新',
        statGroups: '条目',
        statVideos: '视频',
        statBytes: '总容量',
        statLast: '最后扫描',
        never: '还没扫描过',
        scanProgress: '扫描中：已看 {folders} 个文件夹 / {videos} 个视频',
        cookieMissing: 'Cookie 文件不存在：{path}',
        settingsTitle: '设置',
        fieldCookie: '夸克 Cookie 文件',
        fieldPort: '本地站端口',
        fieldHost: '访问范围',
        hostLoopback: '仅本机（127.0.0.1）',
        hostAny: '局域网可访问（0.0.0.0）',
        fieldAuto: '插件加载时自动启动本地站',
        save: '保存设置',
        saving: '保存中…',
        saved: '已保存',
        loading: '正在读取状态…',
        cookieNote: 'Cookie 只留在服务端，不会写进网站或浏览器请求。',
        lanNote: '局域网模式下同一网络的人都能打开这个目录（不含 Cookie 和下载链接）。',
        error: '出错：{message}',
        noStatus: '拿不到插件状态。',
      },
      en: {
        sectionLabel: 'Pan shelf',
        title: 'Pan shelf',
        subtitle: 'Scan Quark Drive for anime and movies, and serve a read-only local resource catalog.',
        siteTitle: 'Local catalog site',
        running: 'Running',
        stopped: 'Stopped',
        openSite: 'Open site',
        startSite: 'Start site',
        stopSite: 'Stop site',
        scanNow: 'Scan now',
        scanning: 'Scanning…',
        refresh: 'Refresh',
        statGroups: 'Titles',
        statVideos: 'Videos',
        statBytes: 'Total size',
        statLast: 'Last scan',
        never: 'Never',
        scanProgress: 'Scanning: {folders} folders / {videos} videos',
        cookieMissing: 'Cookie file not found: {path}',
        settingsTitle: 'Settings',
        fieldCookie: 'Quark cookie file',
        fieldPort: 'Site port',
        fieldHost: 'Listen on',
        hostLoopback: 'This computer only (127.0.0.1)',
        hostAny: 'LAN accessible (0.0.0.0)',
        fieldAuto: 'Start the site when the plugin loads',
        save: 'Save settings',
        saving: 'Saving…',
        saved: 'Saved',
        loading: 'Loading…',
        cookieNote: 'The cookie stays server-side and is never sent to the site or browser.',
        lanNote: 'In LAN mode anyone on the same network can open this catalog (no cookie, no download links).',
        error: 'Error: {message}',
        noStatus: 'Could not read plugin status.',
      },
    };

    function fill(template, values) {
      return String(template || '').replace(/\{(\w+)\}/g, (match, key) => (
        values && Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match
      ));
    }

    function getLanguage(ctx) {
      try {
        return ctx.locale.getSnapshot().active === 'en' ? 'en' : 'zh';
      } catch {
        return 'zh';
      }
    }

    function makeT(language) {
      const dict = DICTS[language] || DICTS.zh;
      return (key, values) => fill(dict[key] !== undefined ? dict[key] : key, values);
    }

    function sectionLabel(ctx) {
      return (DICTS[getLanguage(ctx)] || DICTS.zh).sectionLabel;
    }

    const cardStyle = {
      margin: '4px 16px 16px',
      padding: '16px 18px',
      border: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2))',
      borderRadius: '10px',
      background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.05))',
    };
    const headingStyle = { fontSize: '15px', fontWeight: 600, lineHeight: '22px', margin: 0 };
    const subStyle = { fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-secondary, #999)', margin: '2px 0 0' };
    const rowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' };
    const metricsStyle = { display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '12px 0' };
    const metricStyle = {
      flex: '1 1 88px', minWidth: '88px', padding: '8px 10px', borderRadius: '8px',
      border: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.15))',
      background: 'var(--dsw-alias-bg-layer-1, transparent)',
    };
    const metricValueStyle = { fontSize: '17px', lineHeight: '24px', fontWeight: 600, fontVariantNumeric: 'tabular-nums' };
    const metricLabelStyle = { fontSize: '11px', lineHeight: '16px', color: 'var(--dsw-alias-label-secondary, #999)' };
    const mutedStyle = { fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-secondary, #999)' };
    const errorStyle = { fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary, #e5484d)', marginTop: '6px' };
    const linkWrapStyle = { display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', fontSize: '12px' };
    const linkStyle = { color: 'var(--dsw-alias-brand-primary, #4c8bf5)', wordBreak: 'break-all' };
    const fieldRowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '6px 0', flexWrap: 'wrap' };
    const fieldLabelStyle = { fontSize: '13px', lineHeight: '20px' };
    const inputStyle = {
      width: '320px', maxWidth: '100%', padding: '6px 8px', fontSize: '13px', borderRadius: '6px',
      border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))',
      background: 'var(--dsw-alias-bg-layer-1, transparent)',
      color: 'var(--dsw-alias-label-primary, inherit)',
    };
    const buttonStyle = (primary, disabled) => ({
      padding: '6px 12px', fontSize: '12px', lineHeight: '18px', borderRadius: '7px',
      border: '1px solid ' + (primary ? 'transparent' : 'var(--dsw-alias-border-l2, rgba(128,128,128,0.35))'),
      background: primary ? 'var(--dsw-alias-brand-primary, #4c8bf5)' : 'transparent',
      color: primary ? '#fff' : 'var(--dsw-alias-label-primary, inherit)',
      cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.55 : 1,
    });

    function Metric({ value, label }) {
      return h('div', { style: metricStyle },
        h('div', { style: metricValueStyle }, value),
        h('div', { style: metricLabelStyle }, label),
      );
    }

    function Button({ children, onClick, disabled, primary }) {
      return h('button', { type: 'button', style: buttonStyle(primary, disabled), disabled: !!disabled, onClick }, children);
    }

    function formatWhen(value) {
      if (!value) return '';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      const p = (n) => String(n).padStart(2, '0');
      return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`;
    }

    function PanShelfSection(props) {
      const lang = props && props.__lang ? props.__lang : 'zh';
      const t = makeT(lang);
      const [status, setStatus] = React.useState(null);
      const [error, setError] = React.useState('');
      const [busy, setBusy] = React.useState('');
      const [saved, setSaved] = React.useState(false);
      const [form, setForm] = React.useState(null);
      const dirtyRef = React.useRef(false);
      const aliveRef = React.useRef(true);

      const adoptStatus = React.useCallback((data) => {
        setStatus(data);
        if (!dirtyRef.current && data && data.settings) {
          setForm({
            cookiePath: data.settings.cookiePath || '',
            sitePort: String(data.settings.sitePort || ''),
            siteHost: data.settings.siteHost || '127.0.0.1',
            autoStart: Boolean(data.settings.autoStart),
          });
        }
      }, []);

      const refresh = React.useCallback(async () => {
        try {
          const res = await fetch(`${API}/status`, { cache: 'no-store' });
          const data = await res.json();
          if (!res.ok || !data || data.ok === false) throw new Error((data && data.error) || `HTTP ${res.status}`);
          if (!aliveRef.current) return;
          setError('');
          adoptStatus(data);
        } catch (e) {
          if (aliveRef.current) setError(String((e && e.message) || e));
        }
      }, [adoptStatus]);

      React.useEffect(() => {
        aliveRef.current = true;
        refresh();
        const timer = setInterval(refresh, 2000);
        return () => {
          aliveRef.current = false;
          clearInterval(timer);
        };
      }, [refresh]);

      const post = async (path, body, busyKey) => {
        setBusy(busyKey || '');
        setError('');
        try {
          const res = await fetch(`${API}${path}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body || {}),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
          if (data.status) adoptStatus(data.status);
          return data;
        } catch (e) {
          setError(String((e && e.message) || e));
          return null;
        } finally {
          setBusy('');
        }
      };

      const startScan = () => post('/scan', {}, 'scan');
      const startSite = () => post('/site', { action: 'start' }, 'site');
      const stopSite = () => post('/site', { action: 'stop' }, 'site');

      const saveSettings = async () => {
        if (!form) return;
        const payload = {
          cookiePath: String(form.cookiePath || '').trim(),
          sitePort: Number(form.sitePort),
          siteHost: form.siteHost,
          autoStart: Boolean(form.autoStart),
        };
        const data = await post('/settings', payload, 'save');
        if (data) {
          dirtyRef.current = false;
          setSaved(true);
          if (data.status) adoptStatus(data.status);
          setTimeout(() => setSaved(false), 1800);
        }
      };

      const updateForm = (patch) => {
        dirtyRef.current = true;
        setSaved(false);
        setForm((previous) => ({ ...(previous || {}), ...patch }));
      };

      const site = status && status.site ? status.site : null;
      const catalog = status && status.catalog ? status.catalog : null;
      const scanning = Boolean(status && status.scanning);
      const progress = status && status.scanProgress;

      return h('div', { 'data-dsh-pan-shelf-panel': '', style: { padding: '8px 0' } },
        h('div', { style: { padding: '0 16px 6px' } },
          h('h2', { style: { ...headingStyle, fontSize: '18px' } }, t('title')),
          h('p', { style: subStyle }, t('subtitle')),
        ),
        h('div', { style: cardStyle },
          h('div', { style: rowStyle },
            h('div', null,
              h('div', { style: headingStyle }, t('siteTitle')),
              h('div', { style: { ...mutedStyle, marginTop: '4px' } },
                site
                  ? (site.running ? `${t('running')} · ${site.url || ''}` : t('stopped'))
                  : t('loading'),
              ),
            ),
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
              site && site.running
                ? h('a', {
                  href: site.url || '#', target: '_blank', rel: 'noreferrer',
                  style: { ...buttonStyle(true, false), textDecoration: 'none', display: 'inline-block' },
                }, t('openSite'))
                : null,
              site
                ? (site.running
                  ? h(Button, { onClick: stopSite, disabled: busy === 'site' }, t('stopSite'))
                  : h(Button, { onClick: startSite, disabled: busy === 'site' }, t('startSite')))
                : null,
              h(Button, { onClick: refresh, disabled: busy === 'refresh' }, t('refresh')),
            ),
          ),
          site && site.lanUrls && site.lanUrls.length > 0
            ? h('div', { style: { ...linkWrapStyle, marginTop: '6px' } },
              ...site.lanUrls.map((u) => h('span', { key: u, style: linkStyle }, u)))
            : null,
          catalog
            ? h('div', { style: metricsStyle },
              h(Metric, { value: String(catalog.groups || 0), label: t('statGroups') }),
              h(Metric, { value: String(catalog.videos || 0), label: t('statVideos') }),
              h(Metric, { value: catalog.bytesText || '0 B', label: t('statBytes') }),
              h(Metric, { value: catalog.generatedAt ? formatWhen(catalog.generatedAt) : t('never'), label: t('statLast') }),
            )
            : null,
          h('div', { style: rowStyle },
            h('div', { style: mutedStyle },
              scanning && progress
                ? t('scanProgress', { folders: progress.foldersScanned || 0, videos: progress.videosFound || 0 })
                : (status && status.cookieExists === false ? t('cookieMissing', { path: status.cookiePath || '' }) : ''),
            ),
            h(Button, { onClick: startScan, disabled: scanning || busy === 'scan', primary: true },
              scanning ? t('scanning') : t('scanNow')),
          ),
          error ? h('div', { style: errorStyle }, t('error', { message: error })) : null,
          status && status.lastError && !scanning
            ? h('div', { style: errorStyle }, t('error', { message: status.lastError }))
            : null,
        ),
        form
          ? h('div', { style: cardStyle },
            h('div', { style: headingStyle }, t('settingsTitle')),
            h('div', { style: { ...fieldRowStyle, marginTop: '8px' } },
              h('div', { style: fieldLabelStyle }, t('fieldCookie')),
              h('input', {
                type: 'text', value: form.cookiePath || '', style: inputStyle, spellCheck: false,
                onChange: (event) => updateForm({ cookiePath: event.target.value }),
              }),
            ),
            h('div', { style: mutedStyle }, t('cookieNote')),
            h('div', { style: fieldRowStyle },
              h('div', { style: fieldLabelStyle }, t('fieldPort')),
              h('input', {
                type: 'number', min: 1024, max: 65535, value: form.sitePort || '',
                style: { ...inputStyle, width: '120px' },
                onChange: (event) => updateForm({ sitePort: event.target.value }),
              }),
            ),
            h('div', { style: fieldRowStyle },
              h('div', { style: fieldLabelStyle }, t('fieldHost')),
              h('select', {
                value: form.siteHost || '127.0.0.1', style: { ...inputStyle, width: '260px' },
                onChange: (event) => updateForm({ siteHost: event.target.value }),
              },
                h('option', { value: '127.0.0.1' }, t('hostLoopback')),
                h('option', { value: '0.0.0.0' }, t('hostAny')),
              ),
            ),
            form.siteHost === '0.0.0.0' ? h('div', { style: mutedStyle }, t('lanNote')) : null,
            h('div', { style: fieldRowStyle },
              h('label', { style: { ...fieldLabelStyle, display: 'inline-flex', alignItems: 'center', gap: '8px' } },
                h('input', {
                  type: 'checkbox', checked: Boolean(form.autoStart),
                  onChange: (event) => updateForm({ autoStart: event.target.checked }),
                }),
                t('fieldAuto'),
              ),
            ),
            h('div', { style: { ...rowStyle, marginTop: '8px' } },
              h(Button, { onClick: saveSettings, disabled: busy === 'save', primary: true },
                busy === 'save' ? t('saving') : (saved ? t('saved') : t('save'))),
            ),
          )
          : null,
      );
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, DICTS), 'pan-shelf: dictionaries');
      const Section = (props) => h(PanShelfSection, { ...props, __lang: getLanguage(ctx) });
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'pan-shelf',
        order: 110,
        locale: NS,
        label: () => sectionLabel(ctx),
      }, Section));
      try {
        fetch(`${API}/client-ready`, { method: 'POST' }).catch(() => {});
      } catch { /* optional diagnostic */ }
    }

    module.exports.apply = apply;
    module.exports.inject = ['slots', 'locale'];
    return module.exports;
  },
});
