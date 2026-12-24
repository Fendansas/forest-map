/* Лесная схема (SVG). */
(function (global) {
  'use strict';

  function renderScheme(container, plot) {
    if (!plot) {
      container.innerHTML = '<div class="scheme-empty">Выберите участок.</div>';
      return;
    }
    const coords = (plot.coords || []).filter(p => isFinite(p.lat) && isFinite(p.lng));
    if (coords.length !== 4) {
      container.innerHTML = '<div class="scheme-empty">У участка нет 4 координат.</div>';
      return;
    }

    const layout = window.Layout.computePlanting(plot);
    const origin = window.Layout.getOrigin(coords);
    const poly = coords.map(p => window.Layout.toLocalMeters(p, origin));
    // Преобразуем в систему SVG: x вправо, y вниз (инвертируем y)
    const polySvg = poly.map(p => ({ x: p.x, y: -p.y }));
    const treesSvg = (layout.trees || []).map(t => {
      const m = window.Layout.toLocalMeters({ lat: t.lat, lng: t.lng }, origin);
      return { x: m.x, y: -m.y, row: t.row };
    });

    // Границы
    const allPts = polySvg.concat(treesSvg.length ? treesSvg : []);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of allPts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (!isFinite(minX)) { container.innerHTML = '<div class="scheme-empty">Нет данных для схемы.</div>'; return; }

    const pad = Math.max(20, Math.max(maxX - minX, maxY - minY) * 0.12);
    minX -= pad; maxX += pad; minY -= pad; maxY += pad;
    const widthM = maxX - minX;
    const heightM = maxY - minY;

    const maxW = 1100;
    const maxH = 760;
    const scale = Math.min(maxW / widthM, maxH / heightM, 8);
    const W = Math.max(600, Math.round(widthM * scale));
    const H = Math.max(360, Math.round(heightM * scale));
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
    const species = escapeHtml(plot.species || '—');
    const height = fmtNum(plot.height);
    const diameter = fmtNum(plot.diameter);
    const spacingInRow = fmtNum(plot.spacingInRow);
    const spacingRows = fmtNum(plot.spacingBetweenRows);
    const driveText = (Number(plot.driveWidth) > 0 && Number(plot.driveEvery) > 0)
      ? fmtNum(plot.driveWidth) + ' м через каждые ' + fmtNum(plot.driveEvery) + ' ряд.'
      : 'нет';

    // Цвет/символ по породе (простая эвристика)
    const speciesStyle = getSpeciesStyle(plot.species || '');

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

    // Полигон
    const polyPoints = polySvg.map(p => X(p.x) + ',' + Y(p.y)).join(' ');

    // Деревья
    let treesMarkup = '';
    const r = Math.max(2.2, Math.min(5, s * 0.35));
    const maxDraw = 5000;
    const drawStep = treesSvg.length > maxDraw ? Math.ceil(treesSvg.length / maxDraw) : 1;
    for (let i = 0; i < treesSvg.length; i += drawStep) {
      const t = treesSvg[i];
      const cx = X(t.x);
      const cy = Y(t.y);
      treesMarkup += speciesStyle.symbol(cx, cy, r);
    }
    const sampledNote = drawStep > 1
      ? `<text x="${W/2}" y="${H - 18}" text-anchor="middle" font-size="10" font-family="Arial" fill="#777">На схеме показана часть деревьев (каждое ${drawStep}-е) для скорости; общее количество: ${layout.treeCount}</text>`
      : '';

    // Направление рядов (стрелка)
    let dirArrow = '';
    if (polySvg.length === 4) {
      const sideIndex = Math.max(0, Math.min(3, Math.floor(Number(plot.rowDirection) || 0)));
      const a = polySvg[sideIndex];
      const b = polySvg[(sideIndex + 1) % 4];
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const vl = Math.sqrt(vx * vx + vy * vy) || 1;
      const ux = vx / vl;
      const uy = vy / vl;
      // стрелка чуть внутрь от стороны
      const centroid = { x: polySvg.reduce((s,p)=>s+p.x,0)/4, y: polySvg.reduce((s,p)=>s+p.y,0)/4 };
      // нормаль, направленная внутрь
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
        <text x="${X(p.x) + 6}" y="${Y(p.y) - 6}" font-size="11" fill="#2f6b2f" font-family="Arial" font-weight="700">${i+1}</text>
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
        <line x1="${scaleX}" y1="${scaleY-5}" x2="${scaleX}" y2="${scaleY+5}" stroke="#333" stroke-width="1.5"/>
        <line x1="${scaleX + scaleBarPx}" y1="${scaleY-5}" x2="${scaleX + scaleBarPx}" y2="${scaleY+5}" stroke="#333" stroke-width="1.5"/>
        <text x="${scaleX + scaleBarPx/2}" y="${scaleY - 7}" text-anchor="middle" font-size="11" font-family="Arial" fill="#333">${formatMeters(scaleBarM)}</text>
        <text x="${scaleX + scaleBarPx/2}" y="${scaleY + 18}" text-anchor="middle" font-size="10" font-family="Arial" fill="#666">масштаб</text>
      </g>`;

    // Легенда
    const legendX = margin;
    const legendY = margin - 52;
    const legend = `
      <g>
        <text x="${W/2}" y="24" text-anchor="middle" font-size="18" font-family="Arial" font-weight="700" fill="#1f3f22">Схема насаждений — ${plotName}</text>
        <text x="${W/2}" y="42" text-anchor="middle" font-size="12" font-family="Arial" fill="#556655">Площадь: ${ha.toFixed(4)} га (${Math.round(areaM2).toLocaleString('ru-RU')} м²) | Деревьев: ${layout.treeCount} | Рядов: ${layout.rowsCount} | Проездов: ${layout.drivesCount}</text>
      </g>`;

    const infoX = W - margin - 260;
    const infoY = H - margin - 95;
    const infoBox = `
      <g>
        <rect x="${infoX}" y="${infoY}" width="260" height="112" rx="4" fill="#fbfdf9" stroke="#cfdccc"/>
        <text x="${infoX + 10}" y="${infoY + 18}" font-size="12" font-family="Arial" font-weight="700" fill="#234a28">Условные обозначения / данные</text>
        ${speciesStyle.symbol(infoX + 18, infoY + 35, 4)}
        <text x="${infoX + 30}" y="${infoY + 39}" font-size="11" font-family="Arial" fill="#333">${species} (дерево)</text>
        <line x1="${infoX+10}" y1="${infoY+54}" x2="${infoX+26}" y2="${infoY+54}" stroke="#2f6b2f" stroke-width="2"/>
        <text x="${infoX + 30}" y="${infoY + 58}" font-size="11" font-family="Arial" fill="#333">граница участка</text>
        <text x="${infoX + 10}" y="${infoY + 75}" font-size="10.5" font-family="Arial" fill="#444">H=${height} м, D=${diameter} см</text>
        <text x="${infoX + 10}" y="${infoY + 90}" font-size="10.5" font-family="Arial" fill="#444">Шаг: ${spacingInRow} м (в ряду), ${spacingRows} м (между рядами)</text>
        <text x="${infoX + 10}" y="${infoY + 105}" font-size="10.5" font-family="Arial" fill="#444">Проезд: ${escapeHtml(driveText)}</text>
      </g>`;

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Схема насаждений">
        <defs>
          <style>
            text { fill: #223; }
          </style>
        </defs>
        <rect x="0" y="0" width="${W}" height="${H}" fill="#fcfefd"/>
        <rect x="20" y="50" width="${W-40}" height="${H-70}" fill="none" stroke="#dbe6d8" stroke-width="1"/>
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
    const n = (name || '').toLowerCase();
    // хвойные
    if (n.includes('сосн') || n.includes('ел') || n.includes('пихт') || n.includes('листвен') || n.includes('можж')) {
      return {
        symbol: (x, y, r) => {
          const s = r * 1.6;
          return `<g>
            <line x1="${x}" y1="${y - s}" x2="${x}" y2="${y + s}" stroke="#2f6b2f" stroke-width="0.8"/>
            <line x1="${x - s}" y1="${y}" x2="${x + s}" y2="${y}" stroke="#2f6b2f" stroke-width="0.8"/>
            <line x1="${x - s*0.7}" y1="${y - s*0.7}" x2="${x + s*0.7}" y2="${y + s*0.7}" stroke="#2f6b2f" stroke-width="0.6"/>
            <line x1="${x + s*0.7}" y1="${y - s*0.7}" x2="${x - s*0.7}" y2="${y + s*0.7}" stroke="#2f6b2f" stroke-width="0.6"/>
            <circle cx="${x}" cy="${y}" r="${r*0.5}" fill="#5a9a4a" fill-opacity="0.35" stroke="none"/>
          </g>`;
        }
      };
    }
    // лиственные по умолчанию
    return {
      symbol: (x, y, r) => `<g>
        <circle cx="${x}" cy="${y}" r="${r}" fill="#7fc46a" fill-opacity="0.35" stroke="#3f7a2a" stroke-width="0.8"/>
        <circle cx="${x}" cy="${y}" r="${Math.max(0.8, r*0.28)}" fill="#3f7a2a"/>
      </g>`
    };
  }

  function arrowHead(x, y, ux, uy, size) {
    // ux,uy - direction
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
    if (!Number.isFinite(n)) return '—';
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
