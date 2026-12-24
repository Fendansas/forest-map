/* Основная логика приложения. */
(function () {
  'use strict';

  const STORAGE_KEY = 'forest-master-rb-v1';

  let state = {
    plots: [],
    activePlotId: null
  };

  // ---------- Утилиты ----------
  function uid() {
    return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function $(id) { return document.getElementById(id); }

  function numVal(id) {
    const v = $(id).value.trim();
    if (v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function strVal(id) { return $(id).value.trim(); }

  function setVal(id, value) {
    const el = $(id);
    if (!el) return;
    el.value = (value === null || value === undefined) ? '' : value;
  }

  function isFiniteNum(v) { return typeof v === 'number' && Number.isFinite(v); }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showStatus(msg, type) {
    const el = $('status');
    el.textContent = msg || '';
    el.className = 'status ' + (type || '');
  }

  function getActivePlot() {
    return state.plots.find(p => p.id === state.activePlotId) || null;
  }

  const DEFAULT_SPECIES = 'Сосна обыкновенная';

  function readNumInput(el) {
    if (!el) return null;
    const v = String(el.value).trim();
    if (v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function speciesOptionsHtml(selected) {
    const list = (window.Species && window.Species.LIST) || [];
    const known = list.some(item => item.name === selected);
    const isCustom = !!selected && selected !== '__other__' && !known;
    let html = list.map(item =>
      `<option value="${escapeHtml(item.name)}"${item.name === selected ? ' selected' : ''}>${escapeHtml(item.name)}</option>`
    ).join('');
    const otherSelected = selected === '__other__' || isCustom || !selected;
    html += `<option value="__other__"${otherSelected ? ' selected' : ''}>Другая…</option>`;
    return html;
  }

  function speciesRowHtml(sp, index) {
    const list = (window.Species && window.Species.LIST) || [];
    const name = String(sp.species || '');
    const known = list.some(item => item.name === name);
    const isCustom = !!name && !known;
    const selVal = isCustom ? '__other__' : (name || (index === 0 ? DEFAULT_SPECIES : '__other__'));
    const customHidden = (isCustom || selVal === '__other__') ? '' : ' hidden';
    const numAttr = (v) => (v === null || v === undefined || v === '') ? '' : ' value="' + escapeHtml(String(v)) + '"';
    return `<div class="species-row" data-index="${index}">
      <label class="field sp-name"><span>Порода</span>
        <select class="sp-species">${speciesOptionsHtml(selVal)}</select>
        <input type="text" class="sp-species-custom" placeholder="Название породы" value="${escapeHtml(isCustom ? name : '')}"${customHidden}>
      </label>
      <label class="field sp-height"><span>Высота, м</span>
        <input type="number" step="0.1" min="0" class="sp-height"${numAttr(sp.height)} placeholder="25">
      </label>
      <label class="field sp-diameter"><span>Диаметр, см</span>
        <input type="number" step="0.1" min="0" class="sp-diameter"${numAttr(sp.diameter)} placeholder="24">
      </label>
      <label class="field sp-share"><span>Доля, %</span>
        <input type="number" step="1" min="0" class="sp-share"${numAttr(sp.share)} placeholder="—">
      </label>
      <label class="field sp-count"><span>Кол-во, шт.</span>
        <input type="number" step="1" min="0" class="sp-count"${numAttr(sp.count)} placeholder="—">
      </label>
      <button type="button" class="btn btn-ghost btn-small sp-remove" title="Убрать породу">✕</button>
    </div>`;
  }

  function renderSpeciesEditor(plot) {
    const container = $('species-list');
    if (!container) return;
    if (!plot) {
      container.innerHTML = '<div class="muted small">Сначала выберите участок.</div>';
      updateSpeciesSummary(null);
      return;
    }
    const list = (Array.isArray(plot.speciesList) && plot.speciesList.length)
      ? plot.speciesList
      : [{ species: plot.species || DEFAULT_SPECIES, height: plot.height, diameter: plot.diameter, share: 100 }];
    container.innerHTML = list.map((sp, i) => speciesRowHtml(sp, i)).join('');
    updateSpeciesSummary(plot);
  }

  function readSpeciesFromForm(plot) {
    if (!plot) return;
    const rows = document.querySelectorAll('#species-list .species-row');
    if (!rows.length) return;
    const list = [];
    rows.forEach(row => {
      const sel = row.querySelector('select.sp-species');
      const custom = row.querySelector('input.sp-species-custom');
      let name = sel.value === '__other__' ? custom.value.trim() : sel.value;
      if (!name) name = sel.value === '__other__' ? 'Другая порода' : DEFAULT_SPECIES;
      list.push({
        species: name,
        height: readNumInput(row.querySelector('input.sp-height')),
        diameter: readNumInput(row.querySelector('input.sp-diameter')),
        share: readNumInput(row.querySelector('input.sp-share')),
        count: readNumInput(row.querySelector('input.sp-count'))
      });
    });
    if (list.length) {
      plot.speciesList = list;
      plot.species = list[0].species;
      plot.height = list[0].height;
      plot.diameter = list[0].diameter;
    }
  }

  function updateSpeciesSummary(plot) {
    const el = $('species-summary');
    if (!el) return;
    if (!plot) { el.innerHTML = ''; el.className = 'species-summary muted small'; return; }
    const list = Array.isArray(plot.speciesList) ? plot.speciesList : [];
    const valid = list.filter(s => s && String(s.species || '').trim() && (Number(s.share) > 0 || Number(s.count) > 0));
    if (!valid.length) {
      el.className = 'species-summary small warn';
      el.textContent = 'Укажите для каждой породы долю в % или количество в шт.';
      return;
    }

    const countList = valid.filter(s => Number(s.count) > 0);
    const shareList = valid.filter(s => !(Number(s.count) > 0) && Number(s.share) > 0);
    const shareSum = shareList.reduce((sum, s) => sum + Number(s.share), 0);

    const chips = valid.map(s => {
      const color = window.Species.colorFor(s.species);
      if (Number(s.count) > 0) {
        return `<span class="chip"><span class="dot-sp" style="background:${color}"></span>` +
          `${escapeHtml(s.species)} — ${Math.round(Number(s.count))} шт.</span>`;
      }
      const pct = shareSum > 0 ? Math.round((Number(s.share) / shareSum * 100) * 10) / 10 : 0;
      return `<span class="chip"><span class="dot-sp" style="background:${color}"></span>` +
        `${escapeHtml(s.species)} — ${pct}%</span>`;
    }).join('');

    let formula = '';
    if (countList.length && !shareList.length) {
      formula = window.Species.composition(valid.map(s => ({ species: s.species, share: Number(s.count) }))).formula;
    } else if (shareList.length && !countList.length) {
      formula = window.Species.composition(valid).formula;
    }

    let warn = '';
    if (shareList.length && Math.abs(shareSum - 100) > 0.01) {
      warn = `<div style="color:#8a5a00">Сумма долей пород с долей: ${Math.round(shareSum * 10) / 10}% — при расчёте они будут пересчитаны пропорционально` +
        (countList.length ? ' на оставшиеся места (после пород с количеством)' : '') + '.</div>';
    } else if (countList.length && !shareList.length) {
      warn = '<div class="muted">Количества точные: если сумма меньше вместимости участка, оставшиеся места останутся пустыми.</div>';
    } else if (countList.length && shareList.length) {
      warn = '<div class="muted">Породы с количеством сажаются точно, породы с долей делят оставшиеся места.</div>';
    }

    el.className = 'species-summary muted small';
    el.innerHTML = (formula ? `<div>Состав: <strong>${escapeHtml(formula)}</strong></div>` : '') +
      `<div>${chips}</div>${warn}`;
  }

  function onSpeciesListChanged() {
    const plot = getActivePlot();
    if (!plot) return;
    readSpeciesFromForm(plot);
    updateSpeciesSummary(plot);
    saveState();
    renderPlotsList();
    renderSchemeSelect();
  }

  function syncSpeciesShareCount(row, changedClass) {
    const shareEl = row.querySelector('input.sp-share');
    const countEl = row.querySelector('input.sp-count');
    if (!shareEl || !countEl) return;
    if (changedClass === 'sp-share' && shareEl.value.trim() !== '') {
      countEl.value = '';
    } else if (changedClass === 'sp-count' && countEl.value.trim() !== '') {
      shareEl.value = '';
    }
  }

  function onSpeciesListInput(e) {
    const row = e.target.closest('.species-row');
    if (!row) return;
    if (e.target.classList.contains('sp-share') || e.target.classList.contains('sp-count')) {
      syncSpeciesShareCount(row, e.target.classList.contains('sp-share') ? 'sp-share' : 'sp-count');
      const plot = getActivePlot();
      if (plot) {
        readSpeciesFromForm(plot);
        updateSpeciesSummary(plot);
      }
    }
  }

  function onSpeciesListChange(e) {
    const row = e.target.closest('.species-row');
    if (!row) return;
    if (e.target.classList.contains('sp-species')) {
      const custom = row.querySelector('input.sp-species-custom');
      if (e.target.value === '__other__') {
        custom.hidden = false;
        custom.focus();
      } else {
        custom.hidden = true;
      }
    }
    if (e.target.classList.contains('sp-share') || e.target.classList.contains('sp-count')) {
      syncSpeciesShareCount(row, e.target.classList.contains('sp-share') ? 'sp-share' : 'sp-count');
    }
    onSpeciesListChanged();
  }

  function onSpeciesListClick(e) {
    const plot = getActivePlot();
    if (!plot) return;
    const removeBtn = e.target.closest('.sp-remove');
    if (!removeBtn) return;
    const rowEl = removeBtn.closest('.species-row');
    const index = Number(rowEl && rowEl.getAttribute('data-index'));
    readSpeciesFromForm(plot);
    const list = plot.speciesList || [];
    if (list.length <= 1) {
      showStatus('На участке должна остаться хотя бы одна порода.', 'warn');
      return;
    }
    list.splice(index, 1);
    plot.speciesList = list;
    renderSpeciesEditor(plot);
    saveState();
    renderPlotsList();
    renderSchemeSelect();
  }

  function addSpeciesRow() {
    const plot = getActivePlot();
    if (!plot) {
      showStatus('Сначала добавьте участок.', 'warn');
      return;
    }
    readSpeciesFromForm(plot);
    if (!Array.isArray(plot.speciesList)) plot.speciesList = [];
    const used = new Set(plot.speciesList.map(s => String(s.species || '').toLowerCase()));
    const next = ((window.Species && window.Species.LIST) || []).find(item => !used.has(item.name.toLowerCase()));
    const first = plot.speciesList[0] || {};
    plot.speciesList.push({
      species: next ? next.name : '',
      height: next ? (first.height ?? plot.height ?? null) : null,
      diameter: next ? (first.diameter ?? plot.diameter ?? null) : null,
      share: plot.speciesList.length ? 10 : 100,
      count: null
    });
    renderSpeciesEditor(plot);
    readSpeciesFromForm(plot);
    updateSpeciesSummary(plot);
    saveState();
    renderPlotsList();
    renderSchemeSelect();
    showStatus('Порода добавлена. Задайте её долю, высоту и диаметр.', 'ok');
  }

  let initialSyncDone = false;
  let localChangedDuringSync = false;
  let localStateLoaded = false;
  let remoteTimer = null;
  let remoteSaving = false;
  let remoteDirty = false;
  const API_URL = '/api/db';
  const REMOTE_DEBOUNCE_MS = 800;

  function setSyncStatus(text, cls) {
    const el = $('sync-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'sync-status' + (cls ? ' ' + cls : '');
  }

  function saveLocalOnly() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Не удалось сохранить в localStorage', e);
    }
  }

  function saveState() {
    state.updatedAt = new Date().toISOString();
    saveLocalOnly();
    if (!initialSyncDone) {
      localChangedDuringSync = true;
      return;
    }
    scheduleRemoteSave();
  }

  function scheduleRemoteSave() {
    if (remoteTimer) clearTimeout(remoteTimer);
    setSyncStatus('Сохранение в облако…', 'saving');
    remoteTimer = setTimeout(pushRemoteState, REMOTE_DEBOUNCE_MS);
  }

  function makeRemotePayload() {
    return {
      version: 1,
      updatedAt: state.updatedAt || new Date().toISOString(),
      activePlotId: state.activePlotId,
      plots: state.plots
    };
  }

  async function pushRemoteState() {
    if (remoteTimer) { clearTimeout(remoteTimer); remoteTimer = null; }
    if (remoteSaving) { remoteDirty = true; return; }
    remoteSaving = true;
    let ok = false;
    try {
      const payload = JSON.stringify(makeRemotePayload());
      const options = {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: payload
      };
      // Браузер разрешает keepalive только для тел до 64 КБ, а рассчитанный участок
      // с деревьями весит больше — иначе fetch падал бы с TypeError.
      if (payload.length < 60000) options.keepalive = true;
      const res = await fetch(API_URL, options);
      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        remoteSaving = false;
        setSyncStatus('Сессия истекла — перенаправление на вход…', 'err');
        setTimeout(() => { window.location.href = '/'; }, 800);
        return;
      }
      ok = res.ok && !!data && data.ok === true;
    } catch (e) {
      console.warn('Не удалось сохранить в облако', e);
    }
    remoteSaving = false;
    if (ok) {
      if (remoteDirty) {
        remoteDirty = false;
        scheduleRemoteSave();
      } else {
        setSyncStatus('Сохранено в облаке', 'ok');
      }
    } else {
      setSyncStatus('Облако недоступно — данные сохранены в этом браузере', 'err');
    }
  }

  async function fetchRemoteState() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(API_URL, { cache: 'no-store', signal: controller.signal });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || !Array.isArray(data.plots)) return null;
      return data;
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.plots)) return false;
      state.plots = data.plots.map(normalizePlot).filter(Boolean);
      state.activePlotId = data.activePlotId && state.plots.some(p => p.id === data.activePlotId)
        ? data.activePlotId
        : ((state.plots[0] && state.plots[0].id) || null);
      state.updatedAt = data.updatedAt || '';
      return true;
    } catch (e) {
      console.warn('Не удалось загрузить localStorage', e);
      return false;
    }
  }

  function applyStateData(data) {
    state.plots = (data.plots || []).map(normalizePlot).filter(Boolean);
    state.activePlotId = data.activePlotId && state.plots.some(p => p.id === data.activePlotId)
      ? data.activePlotId
      : ((state.plots[0] && state.plots[0].id) || null);
    state.updatedAt = data.updatedAt || '';
  }

  async function syncWithRemote() {
    setSyncStatus('Загрузка из облака…', 'saving');
    const remote = await fetchRemoteState();
    initialSyncDone = true;

    if (localChangedDuringSync) {
      localChangedDuringSync = false;
      scheduleRemoteSave();
      return;
    }

    const localTime = state.updatedAt || '';
    const remoteTime = (remote && remote.updatedAt) || '';

    // Локальная копия новее облака (например, KV ещё не успел обновиться) — отправляем её.
    // Важно: это работает и для пустого списка участков (пользователь удалил все участки).
    if (remote && localTime && localTime > remoteTime) {
      scheduleRemoteSave();
      return;
    }

    if (remote) {
      applyStateData(remote);
      saveLocalOnly();
      renderAllUI(false);
      setSyncStatus('Данные загружены из облака', 'ok');
    } else {
      // Облако пустое или недоступно — пробуем отправить локальные данные.
      if (!localStateLoaded && state.plots.length === 0) ensureInitialData();
      saveLocalOnly();
      await pushRemoteState();
    }
  }

  // ---------- Данные ----------
  function createPlot(name) {
    return {
      id: uid(),
      name: name || 'Новый участок',
      coords: [
        { lat: null, lng: null },
        { lat: null, lng: null },
        { lat: null, lng: null },
        { lat: null, lng: null }
      ],
      rowDirection: -1,
      rowAngle: null,
      species: 'Сосна обыкновенная',
      height: 25,
      diameter: 24,
      speciesList: [
        { species: 'Сосна обыкновенная', height: 25, diameter: 24, share: 100, count: null }
      ],
      speciesStats: [],
      spacingInRow: 1.0,
      spacingBetweenRows: 2.0,
      driveWidth: 4.0,
      driveEvery: 10,
      trees: [],
      treeCount: 0,
      rowsCount: 0,
      drivesCount: 0,
      areaM2: 0
    };
  }

  function ensureInitialData() {
    if (state.plots.length > 0) return;
    const demo = createPlot('Участок 1 (пример)');
    // Пример в РБ (условные координаты около Минского района)
    demo.coords = [
      { lat: 53.728264, lng: 24.161932 },
      { lat: 53.728264, lng: 24.165932 },
      { lat: 53.726264, lng: 24.165932 },
      { lat: 53.726264, lng: 24.161932 }
    ];
    state.plots.push(demo);
    state.activePlotId = demo.id;
  }

  // ---------- Координаты контура ----------
  function normalizeAngle(deg) {
    let a = Number(deg);
    if (!Number.isFinite(a)) return 0;
    a = ((a % 360) + 360) % 360;
    return a;
  }

  function hasRowAngle(plot) {
    return !!(plot && plot.rowAngle !== null && plot.rowAngle !== undefined && plot.rowAngle !== '' && Number.isFinite(Number(plot.rowAngle)));
  }

  function updateRowDial(plot) {
    const arrow = $('row-dial-arrow');
    const label = $('row-dial-label');
    if (!arrow || !label) return;
    let deg = null;
    let text = '—';
    if (plot) {
      if (hasRowAngle(plot)) {
        deg = normalizeAngle(plot.rowAngle);
        text = 'Свой угол: ' + Math.round(deg) + '°';
      } else {
        const coords = (Array.isArray(plot.coords) ? plot.coords : []).filter(c => isFiniteNum(c.lat) && isFiniteNum(c.lng));
        if (coords.length >= 3 && window.Layout.isSimplePolygon(coords)) {
          const origin = window.Layout.getOrigin(coords);
          const poly = coords.map(c => window.Layout.toLocalMeters(c, origin));
          const dir = window.Layout.resolveRowDirection(poly, plot);
          deg = normalizeAngle(Math.atan2(dir.x, dir.y) * 180 / Math.PI);
        }
        if (Number.isFinite(Number(plot.rowDirection)) && Number(plot.rowDirection) >= 0) {
          const n = coords.length >= 3 ? coords.length : 4;
          const i = Math.floor(Number(plot.rowDirection)) % n;
          text = 'Сторона ' + (i + 1) + '–' + ((i + 1) % n + 1) + (deg !== null ? ' · ' + Math.round(deg) + '°' : '');
        } else {
          text = 'Авто (длинная сторона)' + (deg !== null ? ' · ' + Math.round(deg) + '°' : '');
        }
      }
    }
    arrow.setAttribute('transform', 'rotate(' + (deg === null ? 0 : deg) + ' 50 50)');
    label.textContent = text;
  }

  function updateRowDirectionOptions(plot) {
    const sel = $('row-direction');
    if (!sel) { updateRowDial(plot); return; }
    const n = plot && Array.isArray(plot.coords) && plot.coords.length >= 3 ? plot.coords.length : 4;
    let current = plot ? Number(plot.rowDirection) : -1;
    if (!Number.isFinite(current) || current < 0 || current >= n) current = -1;
    const angleMode = hasRowAngle(plot);
    let html = '<option value="-1">Авто (по длинной стороне)</option>';
    for (let i = 0; i < n; i++) {
      html += `<option value="${i}">Параллельно стороне ${i + 1}–${(i + 1) % n + 1}</option>`;
    }
    if (angleMode) {
      html += `<option value="__angle__">Свой угол (${Math.round(normalizeAngle(plot.rowAngle))}°)</option>`;
    }
    sel.innerHTML = html;
    if (angleMode) {
      sel.value = '__angle__';
      if (plot) plot.rowDirection = -1;
    } else {
      sel.value = String(current);
      if (plot) plot.rowDirection = current;
    }
    updateRowDial(plot);
  }

  function renderCoordsEditor(plot) {
    const container = $('coords-list');
    if (!container) return;
    if (!plot) {
      container.innerHTML = '<div class="muted small">Сначала выберите участок.</div>';
      updateRowDirectionOptions(null);
      return;
    }
    if (!Array.isArray(plot.coords) || plot.coords.length === 0) {
      plot.coords = [{ lat: null, lng: null }, { lat: null, lng: null }, { lat: null, lng: null }, { lat: null, lng: null }];
    }
    container.innerHTML = plot.coords.map((c, i) => {
      const lat = c && c.lat !== null && c.lat !== undefined ? c.lat : '';
      const lng = c && c.lng !== null && c.lng !== undefined ? c.lng : '';
      return `<div class="coord-row" data-index="${i}">
        <span class="coord-num">${i + 1}</span>
        <input type="number" step="any" class="p-lat" placeholder="Широта" value="${lat === '' ? '' : escapeHtml(String(lat))}">
        <input type="number" step="any" class="p-lng" placeholder="Долгота" value="${lng === '' ? '' : escapeHtml(String(lng))}">
        <button type="button" class="btn btn-ghost btn-small point-remove" title="Удалить точку">✕</button>
      </div>`;
    }).join('');
    updateRowDirectionOptions(plot);
  }

  function readCoordsFromForm(plot) {
    if (!plot) return;
    const rows = document.querySelectorAll('#coords-list .coord-row');
    if (!rows.length) return;
    plot.coords = Array.from(rows).map(row => ({
      lat: readNumInput(row.querySelector('input.p-lat')),
      lng: readNumInput(row.querySelector('input.p-lng'))
    }));
  }

  function resetPlotCalculation(plot) {
    if (!plot) return;
    plot.trees = [];
    plot.treeCount = 0;
    plot.rowsCount = 0;
    plot.drivesCount = 0;
    plot.speciesStats = [];
    const valid = (plot.coords || []).filter(c => isFiniteNum(c.lat) && isFiniteNum(c.lng));
    plot.areaM2 = valid.length >= 3 ? window.Layout.polygonAreaM2(valid) : 0;
  }

  function onCoordsListChange(e) {
    const row = e.target.closest('.coord-row');
    if (!row) return;
    const plot = getActivePlot();
    if (!plot) return;
    readCoordsFromForm(plot);
    resetPlotCalculation(plot);
    saveState();
    renderPlotsList();
    renderResults(plot);
    renderSummary();
    refreshMap();
    refreshScheme();
    showStatus('Координаты изменены. Нажмите «Рассчитать и нарисовать» для пересчёта.', 'ok');
  }

  function onCoordsListClick(e) {
    const btn = e.target.closest('.point-remove');
    if (!btn) return;
    const plot = getActivePlot();
    if (!plot) return;
    readCoordsFromForm(plot);
    if (plot.coords.length <= 3) {
      showStatus('В контуре должно быть минимум 3 точки.', 'warn');
      return;
    }
    const row = btn.closest('.coord-row');
    const idx = Number(row && row.getAttribute('data-index'));
    if (!Number.isInteger(idx) || idx < 0 || idx >= plot.coords.length) return;
    plot.coords.splice(idx, 1);
    resetPlotCalculation(plot);
    renderCoordsEditor(plot);
    saveState();
    renderPlotsList();
    renderResults(plot);
    renderSummary();
    refreshMap();
    refreshScheme();
    showStatus('Точка удалена. Осталось точек: ' + plot.coords.length + '.', 'ok');
  }

  function addCoordPoint() {
    const plot = getActivePlot();
    if (!plot) { showStatus('Сначала добавьте участок.', 'warn'); return; }
    readCoordsFromForm(plot);
    plot.coords.push({ lat: null, lng: null });
    resetPlotCalculation(plot);
    renderCoordsEditor(plot);
    saveState();
    renderPlotsList();
    renderResults(plot);
    renderSummary();
    refreshMap();
    refreshScheme();
    showStatus('Добавлена точка ' + plot.coords.length + '. Заполните её координаты или укажите точки на карте.', 'ok');
  }

  function togglePastePanel() {
    const panel = $('paste-coords-panel');
    if (!panel) return;
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      const ta = $('paste-coords-text');
      if (ta) ta.focus();
    }
  }

  function sameLatLng(a, b) {
    if (!a || !b) return false;
    return Math.abs(Number(a.lat) - Number(b.lat)) < 1e-9 && Math.abs(Number(a.lng) - Number(b.lng)) < 1e-9;
  }

  function stripClosingDuplicate(points) {
    if (Array.isArray(points) && points.length > 3 && sameLatLng(points[0], points[points.length - 1])) {
      return points.slice(0, -1);
    }
    return points;
  }

  function parseCoordsText(text) {
    const points = [];
    const lines = String(text || '').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      const parts = line.split(/[;,\s]+/).map(x => x.trim()).filter(Boolean);
      if (parts.length < 2) continue;
      const lat = Number(parts[0].replace(',', '.'));
      const lng = Number(parts[1].replace(',', '.'));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
      points.push({ lat: roundCoord(lat), lng: roundCoord(lng) });
    }
    return stripClosingDuplicate(points);
  }

  function applyPastedCoords() {
    const plot = getActivePlot();
    if (!plot) { showStatus('Сначала добавьте участок.', 'warn'); return; }
    const ta = $('paste-coords-text');
    const points = parseCoordsText(ta ? ta.value : '');
    if (points.length < 3) {
      showStatus('Нужно минимум 3 строки вида «широта, долгота» (десятичные градусы через точку).', 'err');
      return;
    }
    plot.coords = points;
    resetPlotCalculation(plot);
    fillFormFromPlot(plot);
    const panel = $('paste-coords-panel');
    if (panel) panel.hidden = true;
    saveState();
    renderPlotsList();
    renderResults(plot);
    renderSummary();
    refreshMap();
    if (window.MapView) window.MapView.focusPlot(plot);
    refreshScheme();
    showStatus('Загружено точек: ' + points.length + '. Нажмите «Рассчитать и нарисовать».', 'ok');
  }

  function setPickButtonsVisible(visible) {
    const fin = $('btn-finish-pick');
    const undo = $('btn-undo-pick');
    if (fin) fin.hidden = !visible;
    if (undo) undo.hidden = !visible;
  }

  function undoPickPoint() {
    if (!window.MapView) return;
    const count = window.MapView.undoPick();
    if (count < 3) {
      showStatus('Режим выбора точек: выбрано ' + count + ' (нужно минимум 3).', 'warn');
    } else {
      showStatus('Режим выбора точек: выбрано ' + count + '.', 'warn');
    }
  }

  function finishPickPoints() {
    if (!window.MapView) return;
    const ok = window.MapView.finishPick();
    if (!ok) {
      showStatus('Нужно выбрать минимум 3 точки контура.', 'warn');
    }
  }

  // ---------- Форма ----------
  function readFormToPlot(plot) {
    if (!plot) return;
    plot.name = strVal('plot-name') || 'Без названия';
    const rdRaw = $('row-direction').value;
    if (rdRaw === '__angle__') {
      if (!hasRowAngle(plot)) plot.rowAngle = 0;
      plot.rowDirection = -1;
    } else {
      plot.rowAngle = null;
      const rd = parseInt(rdRaw, 10);
      plot.rowDirection = Number.isFinite(rd) ? rd : -1;
    }
    readCoordsFromForm(plot);
    readSpeciesFromForm(plot);
    plot.spacingInRow = numVal('spacing-in-row');
    plot.spacingBetweenRows = numVal('spacing-between-rows');
    plot.driveWidth = numVal('drive-width');
    plot.driveEvery = numVal('drive-every');
  }

  function fillFormFromPlot(plot) {
    if (!plot) {
      setVal('plot-name', '');
      renderCoordsEditor(null);
      renderSpeciesEditor(null);
      setVal('spacing-in-row', '');
      setVal('spacing-between-rows', '');
      setVal('drive-width', '');
      setVal('drive-every', '');
      $('active-plot-name').textContent = 'участок не выбран';
      return;
    }
    setVal('plot-name', plot.name);
    renderCoordsEditor(plot);
    renderSpeciesEditor(plot);
    setVal('spacing-in-row', plot.spacingInRow);
    setVal('spacing-between-rows', plot.spacingBetweenRows);
    setVal('drive-width', plot.driveWidth);
    setVal('drive-every', plot.driveEvery);
    $('active-plot-name').textContent = plot.name || 'Без названия';
  }

  function collectFormAndSave() {
    const plot = getActivePlot();
    if (!plot) return;
    readFormToPlot(plot);
    updateSpeciesSummary(plot);
    saveState();
    renderPlotsList();
    renderSchemeSelect();
  }

  // ---------- Рендер ----------
  function renderPlotsList() {
    const container = $('plots-list');
    if (state.plots.length === 0) {
      container.innerHTML = '<div class="plots-empty">Нет участков. Нажмите «Добавить участок».</div>';
      return;
    }
    container.innerHTML = state.plots.map(plot => {
      const active = plot.id === state.activePlotId ? 'active' : '';
      const meta = [];
      if (isFiniteNum(plot.areaM2) && plot.areaM2 > 0) meta.push((plot.areaM2 / 10000).toFixed(4) + ' га');
      if (isFiniteNum(plot.treeCount) && plot.treeCount > 0) meta.push(plot.treeCount + ' дер.');
      return `<div class="plot-item ${active}" data-id="${escapeHtml(plot.id)}">
        <div>
          <div class="plot-item-name">${escapeHtml(plot.name || 'Без названия')}</div>
          <div class="plot-item-meta">${escapeHtml(meta.join(' · ') || 'не рассчитан')}</div>
        </div>
        <div class="plot-item-meta">${(() => {
          const total = Array.isArray(plot.coords) ? plot.coords.length : 0;
          const valid = Array.isArray(plot.coords) ? plot.coords.filter(c => isFiniteNum(c.lat) && isFiniteNum(c.lng)).length : 0;
          return (total >= 3 && valid === total) ? (total + ' точ.') : 'нет координат';
        })()}</div>
      </div>`;
    }).join('');

    container.querySelectorAll('.plot-item').forEach(el => {
      el.addEventListener('click', () => {
        selectPlot(el.getAttribute('data-id'));
      });
    });
  }

  function renderSummary() {
    const body = $('summary-body');
    const plots = state.plots.filter(p => isFiniteNum(p.treeCount) && p.treeCount > 0);
    if (plots.length === 0) {
      body.innerHTML = '<tr><td colspan="8" class="muted">Пока нет рассчитанных участков</td></tr>';
      return;
    }
    const rowsHtml = [];
    plots.forEach(p => {
      const drive = (Number(p.driveWidth) > 0 && Number(p.driveEvery) > 0)
        ? `${p.driveWidth} м / ${p.driveEvery} ряд.`
        : '—';
      const stats = (Array.isArray(p.speciesStats) && p.speciesStats.length)
        ? p.speciesStats
        : [{ species: p.species || '—', share: 100, count: p.treeCount }];
      const list = Array.isArray(p.speciesList) ? p.speciesList : [];
      const comp = window.Species.composition(stats.map(s => ({ species: s.species, share: Number(s.count) || 0 })));
      const plotCell = `<td rowspan="${stats.length}"><strong>${escapeHtml(p.name || '')}</strong>` +
        `<div class="muted small">${comp.formula ? escapeHtml(comp.formula) + ' · ' : ''}всего ${p.treeCount} дер.</div></td>`;
      stats.forEach((st, idx) => {
        const meta = list.find(s => String(s.species || '').toLowerCase() === String(st.species || '').toLowerCase()) || {};
        const pct = Math.round(Number(st.share || 0) * 10) / 10;
        const shareText = Number(meta.count) > 0 ? Math.round(Number(meta.count)) + ' шт.' : pct + '%';
        rowsHtml.push(`<tr>
          ${idx === 0 ? plotCell : ''}
          <td>${escapeHtml(st.species || '—')}<div class="muted small">${shareText}</div></td>
          <td>${fmt(meta.height)}</td>
          <td>${fmt(meta.diameter)}</td>
          <td>${fmt(p.spacingInRow)}</td>
          <td>${fmt(p.spacingBetweenRows)}</td>
          <td>${escapeHtml(drive)}</td>
          <td><strong>${st.count ?? 0}</strong></td>
        </tr>`);
      });
    });
    body.innerHTML = rowsHtml.join('');
  }

  function fmt(v) {
    if (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) return '—';
    return String(v);
  }

  function renderSchemeSelect() {
    const sel = $('scheme-plot-select');
    const prev = sel.value;
    sel.innerHTML = '';
    if (state.plots.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Нет участков';
      sel.appendChild(opt);
      return;
    }
    state.plots.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name || 'Без названия';
      sel.appendChild(opt);
    });
    // выбираем активный или предыдущий
    if (state.activePlotId && state.plots.some(p => p.id === state.activePlotId)) {
      sel.value = state.activePlotId;
    } else if (prev && state.plots.some(p => p.id === prev)) {
      sel.value = prev;
    }
  }

  function renderResults(plot) {
    const bd = $('res-species');
    if (!plot || !isFiniteNum(plot.areaM2) || plot.areaM2 <= 0) {
      $('res-area').textContent = '—';
      $('res-trees').textContent = '—';
      $('res-rows').textContent = '—';
      $('res-drives').textContent = '—';
      if (bd) bd.innerHTML = '';
      return;
    }
    $('res-area').textContent = (plot.areaM2 / 10000).toFixed(4) + ' га';
    $('res-trees').textContent = String(plot.treeCount ?? '—');
    $('res-rows').textContent = String(plot.rowsCount ?? '—');
    $('res-drives').textContent = String(plot.drivesCount ?? '—');
    if (bd) {
      const stats = Array.isArray(plot.speciesStats) ? plot.speciesStats : [];
      bd.innerHTML = stats.map(st => {
        const color = window.Species.colorFor(st.species);
        const pct = Math.round(Number(st.share || 0) * 10) / 10;
        return `<span class="chip"><span class="dot-sp" style="background:${color}"></span>` +
          `${escapeHtml(st.species)} — <strong>${st.count}</strong> дер. (${pct}%)</span>`;
      }).join('');
    }
  }

  function refreshMap() {
    window.MapView.renderPlots(state.plots, state.activePlotId, {
      onPointMove: function (plotId, pointIndex, latlng) {
        const plot = state.plots.find(p => p.id === plotId);
        if (!plot) return;
        if (!Array.isArray(plot.coords)) plot.coords = [{lat:null,lng:null},{lat:null,lng:null},{lat:null,lng:null},{lat:null,lng:null}];
        plot.coords[pointIndex] = { lat: roundCoord(latlng.lat), lng: roundCoord(latlng.lng) };
        // при ручном перемещении сбрасываем старый расчёт деревьев, чтобы не было путаницы
        resetPlotCalculation(plot);

        if (state.activePlotId === plotId) {
          fillFormFromPlot(plot);
          renderResults(plot);
        }
        saveState();
        renderPlotsList();
        renderSummary();
        refreshMap();
        refreshScheme();
        showStatus('Точка ' + (pointIndex + 1) + ' перемещена мышкой. Нажмите «Рассчитать и нарисовать» для пересчёта.', 'ok');
      }
    });
  }

  function refreshScheme() {
    const sel = $('scheme-plot-select');
    const plot = state.plots.find(p => p.id === sel.value) || getActivePlot();
    window.Scheme.renderScheme($('scheme-container'), plot);
  }

  function renderAllUI(focusActive) {
    fillFormFromPlot(getActivePlot());
    renderPlotsList();
    renderResults(getActivePlot());
    renderSummary();
    renderSchemeSelect();
    $('scheme-plot-select').value = state.activePlotId || '';
    refreshMap();
    if (focusActive) {
      const active = getActivePlot();
      if (active) window.MapView.focusPlot(active);
      else window.MapView.focusAll(state.plots);
    }
    refreshScheme();
  }

  // ---------- Действия ----------
  function selectPlot(id) {
    // сохранить текущую форму перед переключением
    const current = getActivePlot();
    if (current) readFormToPlot(current);

    state.activePlotId = id;
    const plot = getActivePlot();
    fillFormFromPlot(plot);
    renderPlotsList();
    renderResults(plot);
    refreshMap();
    renderSchemeSelect();
    if (plot) $('scheme-plot-select').value = plot.id;
    refreshScheme();
    saveState();
  }

  function addPlot() {
    const current = getActivePlot();
    if (current) readFormToPlot(current);

    const n = state.plots.length + 1;
    const plot = createPlot('Участок ' + n);
    state.plots.push(plot);
    state.activePlotId = plot.id;
    fillFormFromPlot(plot);
    renderPlotsList();
    renderResults(plot);
    renderSchemeSelect();
    $('scheme-plot-select').value = plot.id;
    refreshMap();
    refreshScheme();
    saveState();
    showStatus('Добавлен новый участок. Задайте координаты и параметры.', 'ok');
  }

  function deleteActivePlot() {
    const plot = getActivePlot();
    if (!plot) return;
    if (!confirm('Удалить участок «' + (plot.name || 'Без названия') + '»?')) return;
    state.plots = state.plots.filter(p => p.id !== plot.id);
    state.activePlotId = state.plots[0] ? state.plots[0].id : null;
    fillFormFromPlot(getActivePlot());
    renderPlotsList();
    renderResults(getActivePlot());
    renderSchemeSelect();
    refreshMap();
    refreshScheme();
    saveState();
    showStatus('Участок удалён.', 'ok');
  }

  function calculateAndDraw() {
    const plot = getActivePlot();
    if (!plot) {
      showStatus('Сначала добавьте участок.', 'warn');
      return;
    }
    readFormToPlot(plot);

    // Если пользователь повторил первую точку в конце (замкнутый контур) — убираем дубликат
    if (Array.isArray(plot.coords) && plot.coords.length > 3 && sameLatLng(plot.coords[0], plot.coords[plot.coords.length - 1])) {
      plot.coords = plot.coords.slice(0, -1);
      fillFormFromPlot(plot);
    }

    const coords = plot.coords || [];
    const valid = coords.filter(c => isFiniteNum(c.lat) && isFiniteNum(c.lng));
    if (coords.length < 3 || valid.length !== coords.length) {
      showStatus('Нужно указать минимум 3 точки контура, у всех точек должны быть широта и долгота.', 'err');
      saveState();
      renderPlotsList();
      refreshMap();
      return;
    }
    if (!window.Layout.isSimplePolygon(valid)) {
      showStatus('Контур участка самопересекается или соседние точки совпадают — проверьте порядок и координаты точек.', 'err');
      saveState();
      renderPlotsList();
      refreshMap();
      return;
    }

    if (!Number.isFinite(Number(plot.spacingInRow)) || Number(plot.spacingInRow) <= 0 ||
        !Number.isFinite(Number(plot.spacingBetweenRows)) || Number(plot.spacingBetweenRows) <= 0) {
      showStatus('Шаг посадки и шаг между рядами должны быть больше 0.', 'err');
      saveState();
      return;
    }

    const spList = Array.isArray(plot.speciesList) ? plot.speciesList : [];
    if (!spList.length) {
      showStatus('Добавьте хотя бы одну породу.', 'err');
      saveState();
      return;
    }
    const emptyName = spList.findIndex(s => !String((s && s.species) || '').trim());
    if (emptyName >= 0) {
      showStatus('Укажите название породы для всех строк (или удалите лишнюю).', 'err');
      saveState();
      return;
    }
    const bothFilled = spList.findIndex(s => Number(s && s.share) > 0 && Number(s && s.count) > 0);
    if (bothFilled >= 0) {
      showStatus('У породы «' + spList[bothFilled].species + '» заполнены и доля, и количество — оставьте только одно.', 'err');
      saveState();
      return;
    }
    const noAmount = spList.findIndex(s => !(Number(s && s.share) > 0) && !(Number(s && s.count) > 0));
    if (noAmount >= 0) {
      showStatus('У породы «' + spList[noAmount].species + '» укажите долю в % или количество в шт.', 'err');
      saveState();
      return;
    }

    const result = window.Layout.computePlanting(plot);
    if (result.error) {
      showStatus(result.error, 'err');
      plot.trees = [];
      plot.treeCount = 0;
      plot.rowsCount = 0;
      plot.drivesCount = 0;
      plot.speciesStats = [];
      plot.areaM2 = result.areaM2 || window.Layout.polygonAreaM2(plot.coords);
    } else {
      plot.trees = result.trees;
      plot.treeCount = result.treeCount;
      plot.rowsCount = result.rowsCount;
      plot.drivesCount = result.drivesCount;
      plot.areaM2 = result.areaM2;
      plot.speciesStats = result.speciesStats || [];
      const comp = window.Species.composition(plot.speciesStats.map(s => ({ species: s.species, share: Number(s.count) || 0 })));
      showStatus(
        'Готово: ' + plot.treeCount + ' деревьев, рядов — ' + plot.rowsCount +
        ', площадь — ' + (plot.areaM2 / 10000).toFixed(4) + ' га' +
        (comp.formula ? ', состав — ' + comp.formula + ' (' + comp.text + ')' : '') + '.',
        'ok'
      );
    }

    saveState();
    renderPlotsList();
    renderResults(plot);
    renderSummary();
    renderSchemeSelect();
    $('scheme-plot-select').value = plot.id;
    refreshMap();
    window.MapView.focusPlot(plot);
    refreshScheme();
  }

  function startPickCoords() {
    const plot = getActivePlot();
    if (!plot) {
      showStatus('Сначала добавьте участок.', 'warn');
      return;
    }
    if (typeof window.L === 'undefined') {
      showStatus('Карта недоступна (Leaflet не загружен). Введите координаты вручную или вставьте списком.', 'warn');
      return;
    }
    readFormToPlot(plot);
    saveState();

    setPickButtonsVisible(true);
    $('map-hint').textContent = 'Кликните на карте первую точку контура...';
    showStatus('Режим выбора точек: кликайте точки по обходу участка (минимум 3). Двойной клик или «Завершить выбор» — закончить.', 'warn');

    window.MapView.setPickMode(true, {
      onProgress: function (count) {
        if (count === 0) {
          $('map-hint').textContent = 'Кликните на карте первую точку контура...';
        } else {
          $('map-hint').textContent = 'Точек выбрано: ' + count + '. Кликните следующую; двойной клик или «Завершить выбор» — закончить (минимум 3).';
        }
        showStatus('Режим выбора точек: выбрано ' + count + (count < 3 ? ' (нужно минимум 3).' : '.'), 'warn');
      },
      onComplete: function (points) {
        const p = getActivePlot();
        if (!p) return;
        p.coords = points.map(pt => ({ lat: roundCoord(pt.lat), lng: roundCoord(pt.lng) }));
        resetPlotCalculation(p);
        setPickButtonsVisible(false);
        fillFormFromPlot(p);
        saveState();
        renderPlotsList();
        renderResults(p);
        renderSummary();
        refreshMap();
        refreshScheme();
        $('map-hint').textContent = 'Точек выбрано: ' + points.length + '. Проверьте контур и нажмите «Рассчитать и нарисовать».';
        showStatus('Координаты ' + points.length + ' точек заполнены. Нажмите «Рассчитать и нарисовать».', 'ok');
      }
    });
  }

  function roundCoord(v) {
    return Math.round(v * 1000000) / 1000000;
  }

  function clearCoords() {
    const plot = getActivePlot();
    if (!plot) return;
    plot.coords = [
      { lat: null, lng: null }, { lat: null, lng: null },
      { lat: null, lng: null }, { lat: null, lng: null }
    ];
    resetPlotCalculation(plot);
    setPickButtonsVisible(false);
    window.MapView.clearPick();
    fillFormFromPlot(plot);
    saveState();
    renderPlotsList();
    renderResults(plot);
    renderSummary();
    refreshMap();
    refreshScheme();
    showStatus('Координаты очищены.', 'ok');
  }

  // ---------- Экспорт/импорт ----------
  function exportJSON() {
    collectFormAndSave();
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      app: 'Мастер леса РБ',
      state: state
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'les-uchastki.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showStatus('Проект экспортирован в файл les-uchastki.json.', 'ok');
  }

  function importJSON(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const data = JSON.parse(String(e.target.result));
        const importedState = data && data.state ? data.state : data;
        if (!importedState || !Array.isArray(importedState.plots)) {
          throw new Error('В файле нет данных участков.');
        }
        // нормализация
        state.plots = importedState.plots.map(normalizePlot).filter(Boolean);
        state.activePlotId = importedState.activePlotId && state.plots.some(p => p.id === importedState.activePlotId)
          ? importedState.activePlotId
          : (state.plots[0] ? state.plots[0].id : null);
        saveState();
        fillFormFromPlot(getActivePlot());
        renderPlotsList();
        renderResults(getActivePlot());
        renderSummary();
        renderSchemeSelect();
        refreshMap();
        if (getActivePlot()) window.MapView.focusPlot(getActivePlot());
        else window.MapView.focusAll(state.plots);
        refreshScheme();
        showStatus('Проект импортирован: участков — ' + state.plots.length + '.', 'ok');
      } catch (err) {
        console.error(err);
        showStatus('Ошибка импорта: ' + (err.message || 'неверный файл'), 'err');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function normalizePlot(p) {
    if (!p || typeof p !== 'object') return null;
    const plot = createPlot(p.name || 'Участок');
    plot.id = p.id || plot.id;
    plot.name = p.name || plot.name;
    const rd = (p.rowDirection === null || p.rowDirection === undefined || p.rowDirection === '') ? NaN : Number(p.rowDirection);
    plot.rowDirection = Number.isFinite(rd) ? rd : -1;
    plot.rowAngle = (p.rowAngle === null || p.rowAngle === undefined || p.rowAngle === '') ? null : (Number.isFinite(Number(p.rowAngle)) ? normalizeAngle(p.rowAngle) : null);

    let spList = [];
    if (Array.isArray(p.speciesList)) {
      spList = p.speciesList.map(s => ({
        species: String((s && s.species) || '').trim(),
        height: toNumOrNull(s && s.height),
        diameter: toNumOrNull(s && s.diameter),
        share: toNumOrNull(s && s.share),
        count: toNumOrNull(s && s.count)
      })).filter(s => s.species || s.height !== null || s.diameter !== null || s.share !== null || s.count !== null);
    }
    if (!spList.length) {
      spList = [{
        species: String(p.species || '').trim() || 'Сосна обыкновенная',
        height: toNumOrNull(p.height),
        diameter: toNumOrNull(p.diameter),
        share: 100,
        count: null
      }];
    }
    spList.forEach(s => { if (!s.species) s.species = 'Порода не указана'; });
    plot.speciesList = spList;
    plot.species = spList[0].species;
    plot.height = spList[0].height;
    plot.diameter = spList[0].diameter;

    plot.spacingInRow = toNumOrNull(p.spacingInRow);
    plot.spacingBetweenRows = toNumOrNull(p.spacingBetweenRows);
    plot.driveWidth = toNumOrNull(p.driveWidth);
    plot.driveEvery = toNumOrNull(p.driveEvery);
    plot.treeCount = toNumOrNull(p.treeCount) || 0;
    plot.rowsCount = toNumOrNull(p.rowsCount) || 0;
    plot.drivesCount = toNumOrNull(p.drivesCount) || 0;
    plot.areaM2 = toNumOrNull(p.areaM2) || 0;
    plot.trees = Array.isArray(p.trees)
      ? p.trees.filter(t => isFiniteNum(Number(t.lat)) && isFiniteNum(Number(t.lng))).map(t => ({
          lat: Number(t.lat),
          lng: Number(t.lng),
          row: t.row,
          species: t.species || spList[0].species
        }))
      : [];
    if (Array.isArray(p.speciesStats)) {
      plot.speciesStats = p.speciesStats.map(st => ({
        species: String((st && st.species) || ''),
        share: toNumOrNull(st && st.share) || 0,
        count: toNumOrNull(st && st.count) || 0
      }));
    } else if (plot.trees.length) {
      const counts = new Map();
      plot.trees.forEach(t => counts.set(t.species, (counts.get(t.species) || 0) + 1));
      const total = plot.trees.length || 1;
      plot.speciesStats = spList.map(s => ({
        species: s.species,
        share: Math.round((counts.get(s.species) || 0) / total * 1000) / 10,
        count: counts.get(s.species) || 0
      }));
    } else {
      plot.speciesStats = [];
    }
    if (Array.isArray(p.coords) && p.coords.length >= 3) {
      plot.coords = p.coords.map(c => ({
        lat: toNumOrNull(c && c.lat),
        lng: toNumOrNull(c && c.lng)
      }));
    }
    return plot;
  }

  function toNumOrNull(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  // ---------- Вращаемая стрелка направления рядов ----------
  function setRowAngleFromPointer(dial, ev) {
    const plot = getActivePlot();
    if (!plot) return;
    const rect = dial.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = ev.clientX - cx;
    const dy = ev.clientY - cy;
    if (Math.hypot(dx, dy) < 2) return;
    const deg = normalizeAngle(Math.atan2(dx, -dy) * 180 / Math.PI);
    plot.rowAngle = Math.round(deg);
    plot.rowDirection = -1;
    updateRowDirectionOptions(plot);
    saveState();
  }

  function initRowDial() {
    const dial = $('row-dial');
    if (!dial) return;
    let dragging = false;
    dial.addEventListener('pointerdown', function (e) {
      if (!getActivePlot()) {
        showStatus('Сначала добавьте участок.', 'warn');
        return;
      }
      dragging = true;
      try { dial.setPointerCapture(e.pointerId); } catch (err) {}
      setRowAngleFromPointer(dial, e);
      e.preventDefault();
    });
    dial.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      setRowAngleFromPointer(dial, e);
      e.preventDefault();
    });
    const endDrag = function (e) {
      if (!dragging) return;
      dragging = false;
      try { dial.releasePointerCapture(e.pointerId); } catch (err) {}
      refreshScheme();
      showStatus('Направление рядов задано стрелкой. Нажмите «Рассчитать и нарисовать».', 'ok');
    };
    dial.addEventListener('pointerup', endDrag);
    dial.addEventListener('pointercancel', endDrag);
  }

  function resetRowAngle() {
    const plot = getActivePlot();
    if (!plot) return;
    plot.rowAngle = null;
    plot.rowDirection = -1;
    updateRowDirectionOptions(plot);
    saveState();
    refreshScheme();
    showStatus('Направление рядов: авто (по длинной стороне).', 'ok');
  }

  // ---------- Привязка событий ----------
  function addListener(id, event, handler) {
    const el = $(id);
    if (el) el.addEventListener(event, handler);
  }

  function bindEvents() {
    addListener('btn-add-plot', 'click', addPlot);
    addListener('btn-add-species', 'click', addSpeciesRow);
    addListener('species-list', 'change', onSpeciesListChange);
    addListener('species-list', 'input', onSpeciesListInput);
    addListener('species-list', 'click', onSpeciesListClick);
    addListener('btn-delete-plot', 'click', deleteActivePlot);
    addListener('btn-calc', 'click', calculateAndDraw);
    addListener('btn-pick-coords', 'click', startPickCoords);
    addListener('btn-finish-pick', 'click', finishPickPoints);
    addListener('btn-undo-pick', 'click', undoPickPoint);
    addListener('btn-add-point', 'click', addCoordPoint);
    addListener('btn-paste-coords', 'click', togglePastePanel);
    addListener('btn-apply-paste', 'click', applyPastedCoords);
    addListener('btn-cancel-paste', 'click', () => { const panel = $('paste-coords-panel'); if (panel) panel.hidden = true; });
    addListener('coords-list', 'change', onCoordsListChange);
    addListener('btn-row-dial-reset', 'click', resetRowAngle);
    initRowDial();
    addListener('coords-list', 'click', onCoordsListClick);
    addListener('btn-clear-coords', 'click', clearCoords);
    addListener('btn-export', 'click', exportJSON);
    addListener('btn-logout', 'click', () => {
      window.location.href = '/api/logout';
    });
    addListener('btn-print', 'click', () => {
      collectFormAndSave();
      refreshScheme();
      window.print();
    });
    addListener('input-import', 'change', (e) => {
      const file = e.target.files && e.target.files[0];
      importJSON(file);
      e.target.value = '';
    });
    addListener('btn-scheme-refresh', 'click', () => {
      collectFormAndSave();
      refreshScheme();
    });
    addListener('scheme-plot-select', 'change', refreshScheme);

    // Дослать несохранённые изменения при закрытии/уходе со страницы
    window.addEventListener('pagehide', () => {
      if (remoteTimer) {
        clearTimeout(remoteTimer);
        remoteTimer = null;
        pushRemoteState();
      }
    });

    // Автосохранение при изменении полей
    const inputs = [
      'plot-name','row-direction',
      'spacing-in-row','spacing-between-rows','drive-width','drive-every'
    ];
    inputs.forEach(id => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('change', () => {
        collectFormAndSave();
        if (id === 'row-direction') {
          const p = getActivePlot();
          updateRowDirectionOptions(p);
          refreshScheme();
        }
        // при изменении координат обновим контур на карте
        if (id.startsWith('p') || id === 'plot-name') refreshMap();
      });
    });
  }

  // ---------- Старт ----------
  function init() {
    bindEvents();
    const hasLeaflet = typeof window.L !== 'undefined';
    if (hasLeaflet) {
      window.MapView.initMap();
    } else {
      const mapEl = $('map');
      if (mapEl) {
        mapEl.innerHTML = '<div style="padding:20px;color:#8a3a2a;font-size:14px;line-height:1.5">' +
          '<strong>Карта не загрузилась</strong> (библиотека Leaflet недоступна).<br>' +
          'Проверьте интернет или откройте файл через локальный сервер. ' +
          'Координаты можно вводить вручную, расчёт и схема работают без карты.</div>';
      }
    }

    localStateLoaded = loadLocalState();
    if (!localStateLoaded) ensureInitialData();

    fillFormFromPlot(getActivePlot());
    renderPlotsList();
    renderResults(getActivePlot());
    renderSummary();
    renderSchemeSelect();
    if (state.activePlotId) $('scheme-plot-select').value = state.activePlotId;

    if (hasLeaflet) {
      refreshMap();
      // При открытии страницы карта остаётся в обзоре Гродненской области
    }

    refreshScheme();
    syncWithRemote();

    if (hasLeaflet) {
      showStatus('Готово. Можно выбрать точки на карте или ввести координаты вручную. Если карта не видна — переключите слой (кнопка слоёв справа сверху на карте).', 'ok');
    } else {
      showStatus('Карта недоступна, но можно вводить координаты вручную и считать схему.', 'warn');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
