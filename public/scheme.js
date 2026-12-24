/* Лесная схема (SVG). */
(function (global) {
  'use strict';

  function renderScheme(container, plot) {
    if (!plot) {
      container.innerHTML = '<div class="scheme-empty">Выберите участок.</div>';
      return;
    }
    const coords = (plot.coords || []).filter(p => isFinite(p.lat) && isFinite(p.lng));
    if (coords.length < 3) {
      container.innerHTML = '<div class="scheme-empty">У участка нет координат (нужно минимум 3 точки).</div>';
      return;
    }

    const layout = window.Layout.computePlanting(plot);
    const origin = window.Layout.getOrigin(coords);
    const poly = coords.map(p => window.Layout.toLocalMeters(p, origin));
    const polySvg = poly.map(p => ({ x: p.x, y: -p.y }));
    const treesSvg = (layout.trees || []).map(t => {
      const m = window.Layout.toLocalMeters({ lat: t.lat, lng: t.lng }, origin);
      return { x: m.x, y: -m.y, row: t.row, species: t.species };
    });

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of polySvg) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (!isFinite(minX)) { container.innerHTML = '<div class="scheme-empty">Нет данных для схемы.</div>'; return; }

    if (treesSvg.length) {
      for (const t of treesSvg) {
        if (t.x < minX) minX = t.x;
        if (t.x > maxX) maxX = t.x;
        if (t.y < minY) minY = t.y;
        if (t.y > maxY) maxY = t.y;
      }
    }

    const pad = Math.max(20, Math.max(maxX - minX, maxY - minY) * 0.12);
    minX -= pad; maxX += pad; minY -= pad; maxY += pad;
    const widthM = maxX - minX;
    const heightM = maxY - minY;

    const maxW = 1100;
    const maxH = 760;
    const scale = Math.min(maxW / widthM, maxH / heightM, 8);
    const W = Math.max(600, Math.round(widthM * scale));
    const H = Math.max(380, Math.round(heightM * scale));
    const margin = 70;
    const innerW = W - margin * 2;
    const innerH = H - margin * 2;
    const sx = innerW / widthM;
    const sy = innerH / heightM;
    const s = Math.min(sx, sy);
    const ox = margin + (innerW - widthM * s) / 2;
    const oy = margin + (innerH - heightM * s) / 2;

    function X(x) { return ox + (x - minX) * s; }
    function Y(y) { return oy + (y - minY) * s; }

    const areaM2 = layout.areaM2 || window.Layout.polygonAreaM2(coords);
    const ha = areaM2 / 10000;
    const plotName = escapeHtml(plot.name || 'Участок');
    const spacingInRow = fmtNum(plot.spacingInRow);
    const spacingRows = fmtNum(plot.spacingBetweenRows);
    const driveText = (Number(plot.driveWidth) > 0 && Number(plot.driveEvery) > 0)
      ? fmtNum(plot.driveWidth) + ' м через каждые ' + fmtNum(plot.driveEvery) + ' ряд.'
      : 'нет';

    const speciesStats = Array.isArray(layout.speciesStats) ? layout.speciesStats : [];
    const rawSpeciesList = Array.isArray(plot.speciesList) ? plot.speciesList : [];
    const defaultSpecies = (speciesStats[0] && speciesStats[0].species) || (layout.species && layout.species[0] && layout.species[0].species) || plot.species || '—';

    const compSource = speciesStats.length
      ? speciesStats.map(s => ({ species: s.species, share: Number(s.count) || 0 }))
      : (rawSpeciesList.length ? rawSpeciesList : []);
    const comp = window.Species.composition(compSource);

    function speciesMeta(name) {
      const n = String(name || '').toLowerCase();
      const found = rawSpeciesList.find(s => String(s.species || '').toLowerCase() === n);
      return {
        height: found ? found.height : plot.height,
        diameter: found ? found.diameter : plot.diameter
      };
    }

    const styleCache = new Map();
    function styleFor(name) {
      const key = name || '';
      if (!styleCache.has(key)) styleCache.set(key, getSpeciesStyle(key));
      return styleCache.get(key);
    }

    // Сетка координат (лёгкая)
    let grid = '';
    const gridStep = niceStep(Math.max(widthM, heightM) / 8);
    const gridStartX = Math.floor(minX / gridStep) * gridStep;
    const gridStartY = Math.floor(minY / gridStep) * gridStep;
    for (let gx = gridStartX; gx <= maxX; gx += gridStep) {
      grid += `<line x1="${X(gx)}" y1="${Y(minY)}" x2="${X(gx)}" y2="${Y(maxY)}" stroke="#eef3ea" stroke-width="1"/>`;
    }
    for (let gy = gridStartY; gy <= maxY; gy += gridStep) {
      grid += `<line x1="${X(minX)}" y1="${Y(gy)}" x2="${X(maxX)}" y2="${Y(gy)}" stroke="#eef3ea" stroke-width="1"/>`;
    }

    const polyPoints = polySvg.map(p => X(p.x) + ',' + Y(p.y)).join(' ');

    // Деревья разных пород
    let treesMarkup = '';
    const r = Math.max(2.2, Math.min(5, s * 0.35));
    const maxDraw = 5000;
    const drawStep = treesSvg.length > maxDraw ? Math.ceil(treesSvg.length / maxDraw) : 1;
    for (let i = 0; i < treesSvg.length; i += drawStep) {
      const t = treesSvg[i];
      const cx = X(t.x);
      const cy = Y(t.y);
      treesMarkup += styleFor(t.species || defaultSpecies).symbol(cx, cy, r);
    }
    const sampledNote = drawStep > 1
      ? `<text x="${W/2}" y="${H - 18}" text-anchor="middle" font-size="10" font-family="Arial" fill="#777">На схеме показана часть деревьев (каждое ${drawStep}-е) для скорости; общее количество: ${layout.treeCount}</text>`
      : '';

    // Направление рядов (стрелка)
    let dirArrow = '';
    if (polySvg.length >= 3) {
      const nPts = polySvg.length;
      let sideIndex = Number(plot.rowDirection);
      if (!Number.isFinite(sideIndex) || sideIndex < 0) {
        // авто — вдоль самой длинной стороны
        let bestLen = -1;
        sideIndex = 0;
        for (let i = 0; i < nPts; i++) {
          const a0 = polySvg[i];
          const b0 = polySvg[(i + 1) % nPts];
          const l = Math.hypot(b0.x - a0.x, b0.y - a0.y);
          if (l > bestLen) { bestLen = l; sideIndex = i; }
        }
      } else {
        sideIndex = Math.floor(sideIndex) % nPts;
      }
      const a = polySvg[sideIndex];
      const b = polySvg[(sideIndex + 1) % nPts];
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const vl = Math.sqrt(vx * vx + vy * vy) || 1;
      const ux = vx / vl;
      const uy = vy / vl;
      const centroid = { x: polySvg.reduce((sum, p) => sum + p.x, 0) / nPts, y: polySvg.reduce((sum, p) => sum + p.y, 0) / nPts };
      let nx = -uy, ny = ux;
      const toCenter = { x: centroid.x - mx, y: centroid.y - my };
      if (nx * toCenter.x + ny * toCenter.y < 0) { nx = -nx; ny = -ny; }
      const base = { x: mx + nx * Math.max(8, widthM * 0.06), y: my + ny * Math.max(8, widthM * 0.06) };
      const Lm = Math.max(15, Math.min(widthM * 0.18, 50));
      const p1 = { x: base.x - ux * Lm * 0.5, y: base.y - uy * Lm * 0.5 };
      const p2 = { x: base.x + ux * Lm * 0.5, y: base.y + uy * Lm * 0.5 };
      dirArrow = `
        <g>
          <line x1="${X(p1.x)}" y1="${Y(p1.y)}" x2="${X(p2.x)}" y2="${Y(p2.y)}" stroke="#8a5a00" stroke-width="2"/>
          <polygon points="${arrowHead(X(p2.x),Y(p2.y),ux,uy,8)}" fill="#8a5a00"/>
          <text x="${X(base.x)}" y="${Y(base.y) - 8}" font-size="11" fill="#8a5a00" text-anchor="middle" font-family="Arial">направление рядов</text>
        </g>`;
    }

    // Подписи вершин
    let vertexLabels = '';
    polySvg.forEach((p, i) => {
      vertexLabels += `<g>
        <circle cx="${X(p.x)}" cy="${Y(p.y)}" r="3.5" fill="#fff" stroke="#2f6b2f" stroke-width="1.5"/>
        <text x="${X(p.x) + 6}" y="${Y(p.y) - 6}" font-size="11" fill="#2f6b2f" font-family="Arial" font-weight="700">${i + 1}</text>
      </g>`;
    });

    // Север
    const northX = W - margin + 10;
    const northY = margin + 10;
    const north = `
      <g transform="translate(${northX},${northY})">
        <circle cx="0" cy="18" r="16" fill="none" stroke="#666" stroke-width="1"/>
        <polygon points="0,4 4,20 -4,20" fill="#444"/>
        <polygon points="0,32 4,20 -4,20" fill="#fff" stroke="#444" stroke-width="0.8"/>
        <text x="0" y="1" text-anchor="middle" font-size="11" font-family="Arial" font-weight="700" fill="#333">С</text>
      </g>`;

    // Масштаб
    const scaleBarM = niceStep(widthM / 5);
    const scaleBarPx = scaleBarM * s;
    const scaleY = H - margin + 35;
    const scaleX = margin;
    const scaleBar = `
      <g>
        <line x1="${scaleX}" y1="${scaleY}" x2="${scaleX + scaleBarPx}" y2="${scaleY}" stroke="#333" stroke-width="1.5"/>
        <line x1="${scaleX}" y1="${scaleY - 5}" x2="${scaleX}" y2="${scaleY + 5}" stroke="#333" stroke-width="1.5"/>
        <line x1="${scaleX + scaleBarPx}" y1="${scaleY - 5}" x2="${scaleX + scaleBarPx}" y2="${scaleY + 5}" stroke="#333" stroke-width="1.5"/>
        <text x="${scaleX + scaleBarPx / 2}" y="${scaleY - 7}" text-anchor="middle" font-size="11" font-family="Arial" fill="#333">${formatMeters(scaleBarM)}</text>
        <text x="${scaleX + scaleBarPx / 2}" y="${scaleY + 18}" text-anchor="middle" font-size="10" font-family="Arial" fill="#666">масштаб</text>
      </g>`;

    // Заголовок и состав
    const compLine = comp.text
      ? `<text x="${W / 2}" y="57" text-anchor="middle" font-size="11" font-family="Arial" fill="#4a5f4a">Состав: ${escapeHtml(comp.formula)} — ${escapeHtml(comp.text)}</text>`
      : '';
    const legend = `
      <g>
        <text x="${W / 2}" y="23" text-anchor="middle" font-size="18" font-family="Arial" font-weight="700" fill="#1f3f22">Схема насаждений — ${plotName}</text>
        <text x="${W / 2}" y="41" text-anchor="middle" font-size="12" font-family="Arial" fill="#556655">Площадь: ${ha.toFixed(4)} га (${Math.round(areaM2).toLocaleString('ru-RU')} м²) | Деревьев: ${layout.treeCount} | Рядов: ${layout.rowsCount} | Проездов: ${layout.drivesCount}</text>
        ${compLine}
      </g>`;

    // Условные обозначения / данные
    const infoW = 350;
    const spLineH = 19;
    const tailLines = 3;
    const infoH = 28 + speciesStats.length * spLineH + 8 + tailLines * 17 + 10;
    const infoX = W - margin - infoW;
    const infoY = Math.max(margin + 26, H - margin - infoH);
    let infoContent = `<text x="${infoX + 10}" y="${infoY + 18}" font-size="12" font-family="Arial" font-weight="700" fill="#234a28">Породы и условные обозначения</text>`;
    let yy = infoY + 38;
    speciesStats.forEach(stat => {
      const st = styleFor(stat.species);
      const meta = speciesMeta(stat.species);
      infoContent += st.symbol(infoX + 19, yy - 3, 4);
      const pct = Math.round(stat.share * 10) / 10;
      const label = `${stat.species}: ${stat.count} дер. (${pct}%)` +
        (meta.height !== null && meta.height !== undefined ? `, H=${fmtNum(meta.height)} м` : '') +
        (meta.diameter !== null && meta.diameter !== undefined ? `, D=${fmtNum(meta.diameter)} см` : '');
      infoContent += `<text x="${infoX + 32}" y="${yy}" font-size="10.5" font-family="Arial" fill="#333">${escapeHtml(label)}</text>`;
      yy += spLineH;
    });
    yy += 6;
    infoContent += `<line x1="${infoX + 10}" y1="${yy - 4}" x2="${infoX + 26}" y2="${yy - 4}" stroke="#2f6b2f" stroke-width="2"/>`;
    infoContent += `<text x="${infoX + 32}" y="${yy}" font-size="10.5" font-family="Arial" fill="#333">граница участка</text>`;
    yy += 17;
    infoContent += `<text x="${infoX + 10}" y="${yy}" font-size="10.5" font-family="Arial" fill="#444">Шаг: ${spacingInRow} м (в ряду), ${spacingRows} м (между рядами)</text>`;
    yy += 17;
    infoContent += `<text x="${infoX + 10}" y="${yy}" font-size="10.5" font-family="Arial" fill="#444">Проезд: ${escapeHtml(driveText)}</text>`;

    const infoBox = `
      <g>
        <rect x="${infoX}" y="${infoY}" width="${infoW}" height="${infoH}" rx="4" fill="#fbfdf9" stroke="#cfdccc"/>
        ${infoContent}
      </g>`;

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Схема насаждений">
        <defs>
          <style>
            text { fill: #223; }
          </style>
        </defs>
        <rect x="0" y="0" width="${W}" height="${H}" fill="#fcfefd"/>
        <rect x="20" y="66" width="${W - 40}" height="${H - 86}" fill="none" stroke="#dbe6d8" stroke-width="1"/>
        ${grid}
        <polygon points="${polyPoints}" fill="#edf6e8" fill-opacity="0.8" stroke="#2f6b2f" stroke-width="2.2"/>
        ${treesMarkup}
        ${dirArrow}
        ${vertexLabels}
        ${north}
        ${scaleBar}
        ${legend}
        ${infoBox}
        ${sampledNote}
      </svg>`;

    container.innerHTML = svg;
  }

  function getSpeciesStyle(name) {
    const speciesInfo = window.Species ? window.Species.info(name) : { color: '#3f7a2a', conifer: false };
    const color = speciesInfo.color;
    if (speciesInfo.conifer) {
      return {
        symbol: (x, y, r) => {
          const sz = r * 1.6;
          return `<g>
            <line x1="${x}" y1="${y - sz}" x2="${x}" y2="${y + sz}" stroke="${color}" stroke-width="0.9"/>
            <line x1="${x - sz}" y1="${y}" x2="${x + sz}" y2="${y}" stroke="${color}" stroke-width="0.9"/>
            <line x1="${x - sz * 0.7}" y1="${y - sz * 0.7}" x2="${x + sz * 0.7}" y2="${y + sz * 0.7}" stroke="${color}" stroke-width="0.6"/>
            <line x1="${x + sz * 0.7}" y1="${y - sz * 0.7}" x2="${x - sz * 0.7}" y2="${y + sz * 0.7}" stroke="${color}" stroke-width="0.6"/>
            <circle cx="${x}" cy="${y}" r="${r * 0.5}" fill="${color}" fill-opacity="0.4" stroke="none"/>
          </g>`;
        }
      };
    }
    return {
      symbol: (x, y, r) => `<g>
        <circle cx="${x}" cy="${y}" r="${r}" fill="${color}" fill-opacity="0.4" stroke="${color}" stroke-width="0.8"/>
        <circle cx="${x}" cy="${y}" r="${Math.max(0.8, r * 0.28)}" fill="${color}"/>
      </g>`
    };
  }

  function arrowHead(x, y, ux, uy, size) {
    const px = -uy, py = ux;
    const tipX = x + ux * size;
    const tipY = y + uy * size;
    const leftX = x - ux * size * 0.4 + px * size * 0.5;
    const leftY = y - uy * size * 0.4 + py * size * 0.5;
    const rightX = x - ux * size * 0.4 - px * size * 0.5;
    const rightY = y - uy * size * 0.4 - py * size * 0.5;
    return `${tipX},${tipY} ${leftX},${leftY} ${rightX},${rightY}`;
  }

  function niceStep(raw) {
    if (!isFinite(raw) || raw <= 0) return 10;
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / pow;
    let nice;
    if (n <= 1) nice = 1;
    else if (n <= 2) nice = 2;
    else if (n <= 5) nice = 5;
    else nice = 10;
    return nice * pow;
  }

  function formatMeters(m) {
    if (m >= 1000) return (m / 1000).toFixed(2) + ' км';
    if (m >= 10) return Math.round(m) + ' м';
    return m.toFixed(1) + ' м';
  }

  function fmtNum(v) {
    const n = Number(v);
    if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return '—';
    return String(n);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  global.Scheme = { renderScheme };
})(window);
