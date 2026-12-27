(function () {
  'use strict';

  var CATS = {
    all: { label: '全部', glyph: '全' },
    anime: { label: '动漫', glyph: '动' },
    movie: { label: '电影', glyph: '影' },
    series: { label: '剧集', glyph: '剧' },
    other: { label: '其他', glyph: '视' }
  };

  var state = {
    catalog: null,
    groups: [],
    query: '',
    category: 'all',
    sort: 'updated',
    lastFocus: null,
    loadToken: 0
  };

  function $(id) {
    return document.getElementById(id);
  }

  var els = {
    stamp: $('stamp'),
    refresh: $('refresh'),
    stats: $('stats'),
    search: $('search'),
    sort: $('sort'),
    filters: $('filters'),
    resultLine: $('resultLine'),
    grid: $('grid'),
    empty: $('empty'),
    emptyTitle: $('empty-title'),
    emptyText: $('empty-text'),
    footerNote: $('footer-note'),
    modal: $('modal'),
    modalTags: $('modal-tags'),
    modalTitle: $('modal-title'),
    modalPath: $('modal-path'),
    modalMeta: $('modal-meta'),
    modalBody: $('modal-body'),
    modalClose: $('modal-close'),
    toast: $('toast')
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function formatBytes(bytes) {
    var value = Number(bytes) || 0;
    if (value < 1024) return value + ' B';
    var units = ['KB', 'MB', 'GB', 'TB', 'PB'];
    var n = value;
    var unit = -1;
    while (n >= 1024 && unit < units.length - 1) {
      n /= 1024;
      unit += 1;
    }
    var digits = n >= 100 ? 0 : n >= 10 ? 1 : 2;
    return n.toFixed(digits) + ' ' + units[unit];
  }

  function formatWhen(value, withTime) {
    if (value === null || value === undefined || value === '') return '—';
    var date = typeof value === 'number' ? new Date(value) : new Date(String(value));
    if (Number.isNaN(date.getTime())) return '—';
    function p(n) { return String(n).padStart(2, '0'); }
    var ymd = date.getFullYear() + '-' + p(date.getMonth() + 1) + '-' + p(date.getDate());
    if (!withTime) return ymd;
    return ymd + ' ' + p(date.getHours()) + ':' + p(date.getMinutes());
  }

  function categoryLabel(key) {
    return (CATS[key] || CATS.other).label;
  }

  function categoryGlyph(key) {
    return (CATS[key] || CATS.other).glyph;
  }

  function catTag(key) {
    var tag = el('span', 'cat-tag', categoryLabel(key));
    tag.setAttribute('data-cat', key);
    return tag;
  }

  function modalPill(text) {
    var pill = el('span', 'modal-pill', text);
    return pill;
  }

  function prepareCatalog(catalog) {
    var groups = Array.isArray(catalog && catalog.groups) ? catalog.groups : [];
    return groups.map(function (group) {
      var files = Array.isArray(group.files) ? group.files : [];
      var haystack = [group.title || '', (group.path || []).join(' '), group.root || ''];
      for (var i = 0; i < files.length; i += 1) {
        haystack.push((files[i].path || '') + ' ' + (files[i].name || ''));
      }
      return Object.assign({}, group, {
        files: files,
        _search: haystack.join(' ').toLowerCase()
      });
    });
  }

  function showToast(text) {
    els.toast.textContent = text;
    els.toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      els.toast.classList.remove('show');
    }, 1800);
  }

  function renderStats() {
    var stats = (state.catalog && state.catalog.stats) || {};
    var items = [
      ['条目', String(Number(stats.groups) || state.groups.length || 0)],
      ['视频', String(Number(stats.videos) || 0)],
      ['总容量', formatBytes(stats.bytes)],
      ['文件夹', String(Number(stats.folders) || 0)]
    ];
    els.stats.replaceChildren();
    items.forEach(function (item) {
      var box = el('div', 'stat');
      box.appendChild(el('div', 'stat-value', item[1]));
      box.appendChild(el('div', 'stat-label', item[0]));
      els.stats.appendChild(box);
    });
  }

  function renderStamp() {
    var catalog = state.catalog;
    if (!catalog || !catalog.generatedAt) {
      els.stamp.textContent = '尚未扫描';
      els.footerNote.textContent = '还没有片库数据 · 去 DSH 设置里扫描一次';
      return;
    }
    var when = formatWhen(catalog.generatedAt, true);
    var duration = Number(catalog.durationMs) > 0
      ? ' · 扫描用时 ' + Math.max(1, Math.round(Number(catalog.durationMs) / 1000)) + ' 秒'
      : '';
    els.stamp.textContent = '最后扫描 ' + when + duration;
    els.footerNote.textContent = '数据来自夸克网盘 ' + when + ' 的扫描';
  }

  function categoryCount(key) {
    if (key === 'all') return state.groups.length;
    var stats = (state.catalog && state.catalog.stats) || {};
    var bucket = stats.categories && stats.categories[key];
    if (bucket && Number.isFinite(Number(bucket.groups))) return Number(bucket.groups);
    var count = 0;
    for (var i = 0; i < state.groups.length; i += 1) {
      if (state.groups[i].category === key) count += 1;
    }
    return count;
  }

  function renderFilters() {
    els.filters.replaceChildren();
    Object.keys(CATS).forEach(function (key) {
      var btn = el('button', 'chip');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', state.category === key ? 'true' : 'false');
      btn.appendChild(document.createTextNode(CATS[key].label));
      btn.appendChild(el('span', 'count', String(categoryCount(key))));
      btn.addEventListener('click', function () {
        state.category = key;
        renderFilters();
        renderGrid();
      });
      els.filters.appendChild(btn);
    });
  }

  function visibleGroups() {
    var list = state.groups.slice();
    var query = state.query.trim().toLowerCase();
    if (state.category !== 'all') {
      list = list.filter(function (group) { return group.category === state.category; });
    }
    if (query) {
      list = list.filter(function (group) { return group._search.indexOf(query) !== -1; });
    }
    list.sort(function (a, b) {
      if (state.sort === 'size') return (Number(b.bytes) || 0) - (Number(a.bytes) || 0);
      if (state.sort === 'count') return (Number(b.videoCount) || 0) - (Number(a.videoCount) || 0) || (Number(b.bytes) || 0) - (Number(a.bytes) || 0);
      if (state.sort === 'name') return String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN', { numeric: true });
      return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0) || (Number(b.bytes) || 0) - (Number(a.bytes) || 0);
    });
    return list;
  }

  function buildCard(group) {
    var card = el('article', 'card');
    card.setAttribute('data-cat', group.category || 'other');
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', (group.title || '未命名') + '，' + categoryLabel(group.category) + '，' + group.videoCount + ' 个视频');

    var top = el('div', 'card-top');
    top.appendChild(el('span', 'card-glyph', categoryGlyph(group.category)));
    if (group.quality) top.appendChild(el('span', 'quality-badge', group.quality));
    top.appendChild(el('span', 'root-badge', group.root || (group.path && group.path[0]) || '网盘'));
    card.appendChild(top);

    var body = el('div', 'card-body');
    body.appendChild(el('h3', 'card-title', group.title || '未命名'));
    var meta = el('div', 'card-meta');
    meta.appendChild(catTag(group.category || 'other'));
    meta.appendChild(el('span', null, String(Number(group.videoCount) || 0) + ' 个视频'));
    meta.appendChild(el('span', null, formatBytes(group.bytes)));
    body.appendChild(meta);
    var bottom = el('div', 'card-bottom');
    bottom.appendChild(el('span', null, group.updatedAt ? '更新于 ' + formatWhen(group.updatedAt, false) : '—'));
    bottom.appendChild(el('span', null, '查看清单 →'));
    body.appendChild(bottom);
    card.appendChild(body);

    function open() { openModal(group, card); }
    card.addEventListener('click', open);
    card.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    });
    return card;
  }

  function renderGrid() {
    var list = visibleGroups();
    var hasCatalog = Boolean(state.catalog && state.catalog.generatedAt);
    els.resultLine.textContent = hasCatalog
      ? '显示 ' + list.length + ' / ' + state.groups.length + ' 个条目' + (state.query.trim() ? ' · 搜索「' + state.query.trim() + '」' : '')
      : '';

    if (list.length === 0) {
      els.grid.replaceChildren();
      els.empty.hidden = false;
      if (!hasCatalog) {
        els.emptyTitle.textContent = '还没扫描过网盘';
        els.emptyText.textContent = '打开 DSH 设置里的「网盘片库」，点「立即扫描」；或者让助手调用 pan_shelf 工具的 scan 动作。';
      } else {
        els.emptyTitle.textContent = '没有匹配的条目';
        els.emptyText.textContent = '换个关键词，或者切到「全部」再看看。';
      }
      return;
    }

    els.empty.hidden = true;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < list.length; i += 1) frag.appendChild(buildCard(list[i]));
    els.grid.replaceChildren(frag);
  }

  function renderAll() {
    renderStamp();
    renderStats();
    renderFilters();
    renderGrid();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast('已复制文件名');
      }).catch(function () {
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var area = el('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
    area.remove();
    showToast(ok ? '已复制文件名' : '复制失败');
  }

  function naturalCompare(a, b) {
    return String(a).localeCompare(String(b), 'zh-CN', { numeric: true, sensitivity: 'base' });
  }

  function renderModalFiles(group) {
    var files = (group.files || []).slice();
    files.sort(function (a, b) {
      return naturalCompare((a.path || '') + '/' + (a.name || ''), (b.path || '') + '/' + (b.name || ''));
    });
    els.modalBody.replaceChildren();

    var note = el('div', 'modal-note', '共 ' + files.length + ' 个视频文件 · 点「复制」复制文件名');
    els.modalBody.appendChild(note);

    files.forEach(function (file, index) {
      var row = el('div', 'file-row');
      row.appendChild(el('span', 'file-index', String(index + 1)));
      var main = el('div', 'file-main');
      main.appendChild(el('div', 'file-name', file.name || ''));
      if (file.path) main.appendChild(el('div', 'file-path', file.path));
      row.appendChild(main);
      row.appendChild(el('span', 'file-size', formatBytes(file.size)));
      var copy = el('button', 'copy-btn', '复制');
      copy.type = 'button';
      copy.setAttribute('aria-label', '复制文件名 ' + (file.name || ''));
      copy.addEventListener('click', function (event) {
        event.stopPropagation();
        copyText(file.name || '');
      });
      row.appendChild(copy);
      els.modalBody.appendChild(row);
    });
  }

  function openModal(group, opener) {
    state.lastFocus = opener || document.activeElement;
    els.modalTags.replaceChildren();
    els.modalTags.appendChild(catTag(group.category || 'other'));
    if (group.quality) els.modalTags.appendChild(modalPill(group.quality));
    els.modalTitle.textContent = group.title || '未命名';
    els.modalPath.textContent = (group.path || []).join(' / ');
    els.modalMeta.textContent = group.videoCount + ' 个视频 · ' + formatBytes(group.bytes)
      + (group.updatedAt ? ' · 更新于 ' + formatWhen(group.updatedAt, true) : '');
    renderModalFiles(group);
    els.modal.hidden = false;
    document.body.style.overflow = 'hidden';
    els.modalClose.focus();
  }

  function closeModal() {
    if (els.modal.hidden) return;
    els.modal.hidden = true;
    document.body.style.overflow = '';
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
      try { state.lastFocus.focus(); } catch (error) { /* ignore */ }
    }
    state.lastFocus = null;
  }

  function loadCatalog(options) {
    var token = ++state.loadToken;
    els.refresh.disabled = true;
    fetch('/api/catalog', { cache: 'no-store' }).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }).then(function (catalog) {
      if (token !== state.loadToken) return;
      state.catalog = catalog;
      state.groups = prepareCatalog(catalog);
      renderAll();
      if (options && options.toast) showToast('片库已刷新');
    }).catch(function (error) {
      if (token !== state.loadToken) return;
      els.resultLine.textContent = '读取片库失败：' + (error && error.message ? error.message : error);
    }).finally(function () {
      if (token === state.loadToken) els.refresh.disabled = false;
    });
  }

  els.search.addEventListener('input', function () {
    state.query = els.search.value || '';
    renderGrid();
  });

  els.sort.addEventListener('change', function () {
    state.sort = els.sort.value;
    renderGrid();
  });

  els.refresh.addEventListener('click', function () {
    loadCatalog({ toast: true });
  });

  els.modalClose.addEventListener('click', closeModal);
  els.modal.addEventListener('click', function (event) {
    if (event.target && event.target.getAttribute && event.target.getAttribute('data-close') !== null) closeModal();
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      closeModal();
      return;
    }
    if (event.key === '/' && els.modal.hidden) {
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        event.preventDefault();
        els.search.focus();
        els.search.select();
      }
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && els.modal.hidden) loadCatalog();
  });

  setInterval(function () {
    if (els.modal.hidden) loadCatalog();
  }, 60000);

  loadCatalog();
})();
