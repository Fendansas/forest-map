/* Расчёты геометрии и расстановки деревьев (в локальных метрах). */
(function (global) {
  'use strict';

  const EARTH_R = 6378137; // м

  function toRad(deg) { return deg * Math.PI / 180; }
  function toDeg(rad) { return rad * 180 / Math.PI; }

  function normalizeLng(lng) {
    return lng;
  }

  function getOrigin(points) {
    const lat = points.reduce((s, p) => s + p.lat, 0) / points.length;
    const lng = points.reduce((s, p) => s + p.lng, 0) / points.length;
    return { lat, lng };
  }

  function toLocalMeters(latlng, origin) {
    const lat0 = toRad(origin.lat);
    const x = toRad(latlng.lng - origin.lng) * Math.cos(lat0) * EARTH_R;
    const y = toRad(latlng.lat - origin.lat) * EARTH_R;
    return { x, y };
  }

  function fromLocalMeters(pt, origin) {
    const lat0 = toRad(origin.lat);
    const lat = origin.lat + toDeg(pt.y / EARTH_R);
    const lng = origin.lng + toDeg(pt.x / (EARTH_R * Math.cos(lat0)));
    return { lat, lng: normalizeLng(lng) };
  }

  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
  function add(a, b) { return { x: a.x + b.x, y: a.y + b.y }; }
  function mul(a, k) { return { x: a.x * k, y: a.y * k }; }
  function dot(a, b) { return a.x * b.x + a.y * b.y; }
  function cross(a, b) { return a.x * b.y - a.y * b.x; }
  function len(a) { return Math.sqrt(a.x * a.x + a.y * a.y); }
  function norm(a) {
    const l = len(a);
    if (l < 1e-9) return { x: 1, y: 0 };
    return { x: a.x / l, y: a.y / l };
  }
  function perp(a) { return { x: -a.y, y: a.x }; }

  function polygonAreaM2(latlngPoints) {
    if (!latlngPoints || latlngPoints.length < 3) return 0;
    const origin = getOrigin(latlngPoints);
    const pts = latlngPoints.map(p => toLocalMeters(p, origin));
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
    }
    return Math.abs(area) / 2;
  }

  function pointInPolygon(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > pt.y) !== (yj > pt.y)) &&
        (pt.x < (xj - xi) * (pt.y - yi) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function linePolygonIntersections(originPt, dir, poly) {
    const ts = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ab = sub(b, a);
      const denom = cross(dir, ab);
      if (Math.abs(denom) < 1e-9) continue;
      const ap = sub(a, originPt);
      const t = cross(ap, ab) / denom;
      const u = cross(ap, dir) / denom;
      if (u >= -1e-9 && u <= 1 + 1e-9) {
        ts.push(t);
      }
    }
    ts.sort((a, b) => a - b);
    const uniq = [];
    for (const t of ts) {
      if (uniq.length === 0 || Math.abs(t - uniq[uniq.length - 1]) > 1e-6) uniq.push(t);
    }
    return uniq;
  }

  function buildRowSegments(originPt, dir, poly) {
    const ts = linePolygonIntersections(originPt, dir, poly);
    const segments = [];
    for (let i = 0; i + 1 < ts.length; i += 2) {
      const t1 = ts[i];
      const t2 = ts[i + 1];
      if (t2 - t1 > 1e-6) segments.push([t1, t2]);
    }
    if (segments.length === 0 && ts.length > 1) {
      for (let i = 0; i + 1 < ts.length; i++) {
        const t1 = ts[i], t2 = ts[i + 1];
        if (t2 - t1 > 1e-4) {
          segments.push([t1, t2]);
          i++;
        }
      }
    }
    return segments;
  }

  function orient(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }

  function onSegment(a, b, p) {
    const eps = 1e-7;
    return p.x >= Math.min(a.x, b.x) - eps && p.x <= Math.max(a.x, b.x) + eps &&
      p.y >= Math.min(a.y, b.y) - eps && p.y <= Math.max(a.y, b.y) + eps;
  }

  function segmentsIntersect(a, b, c, d) {
    const eps = 1e-9;
    const d1 = orient(c, d, a);
    const d2 = orient(c, d, b);
    const d3 = orient(a, b, c);
    const d4 = orient(a, b, d);
    if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
        ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))) {
      return true;
    }
    if (Math.abs(d1) <= eps && onSegment(c, d, a)) return true;
    if (Math.abs(d2) <= eps && onSegment(c, d, b)) return true;
    if (Math.abs(d3) <= eps && onSegment(a, b, c)) return true;
    if (Math.abs(d4) <= eps && onSegment(a, b, d)) return true;
    return false;
  }

  // Простой многоугольник: >= 3 точек, без совпадающих соседних вершин и самопересечений.
  function isSimplePolygon(latlngPoints) {
    if (!Array.isArray(latlngPoints) || latlngPoints.length < 3) return false;
    for (const p of latlngPoints) {
      if (!p || typeof p.lat !== 'number' || typeof p.lng !== 'number' || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return false;
    }
    const origin = getOrigin(latlngPoints);
    const pts = latlngPoints.map(p => toLocalMeters(p, origin));
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if (len(sub(b, a)) < 1e-4) return false; // совпадающие соседние точки
    }
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      for (let j = i + 1; j < n; j++) {
        const c = pts[j];
        const d = pts[(j + 1) % n];
        // пропускаем смежные рёбра (имеют общую вершину)
        if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue;
        if (segmentsIntersect(a, b, c, d)) return false;
      }
    }
    return true;
  }

  // Список пород участка: у каждой породы задана либо доля (share), либо количество (count)
  function normalizeSpeciesList(plot) {
    const raw = plot && Array.isArray(plot.speciesList) ? plot.speciesList : [];
    let list = raw.map(s => ({
      species: String((s && s.species) || '').trim() || 'Порода не указана',
      share: Number(s && s.share) > 0 ? Number(s.share) : null,
      count: Number(s && s.count) > 0 ? Math.max(0, Math.round(Number(s.count))) : null
    })).filter(s => s.share !== null || s.count !== null || String((s && s.species) || '').trim());

    if (!list.length) {
      list = [{
        species: String((plot && plot.species) || '').trim() || 'Порода не указана',
        share: 100,
        count: null
      }];
    }

    // Объединяем записи с одинаковым названием породы
    const merged = [];
    const byKey = new Map();
    for (const item of list) {
      const key = item.species.toLowerCase();
      if (byKey.has(key)) {
        const m = byKey.get(key);
        if (item.count !== null) {
          m.count = (m.count || 0) + item.count;
          m.share = null;
        } else if (m.count === null && item.share !== null) {
          m.share = (m.share || 0) + item.share;
        }
      } else {
        const copy = { species: item.species, share: item.share, count: item.count };
        byKey.set(key, copy);
        merged.push(copy);
      }
    }
    merged.forEach(s => { if (s.count !== null) s.share = null; });
    return merged;
  }

  // Сколько деревьев каждой породы посадить: количества точные, доли делят оставшиеся места.
  // Если заданы только количества и они меньше вместимости — лишние места остаются пустыми.
  function allocateSpeciesCounts(speciesList, totalPoints) {
    const counts = speciesList.map(() => 0);
    let explicitSum = 0;
    const shareIdx = [];
    speciesList.forEach((sp, i) => {
      if (sp.count !== null && Number(sp.count) > 0) {
        counts[i] = Math.round(Number(sp.count));
        explicitSum += counts[i];
      } else if (sp.share !== null && Number(sp.share) > 0) {
        shareIdx.push(i);
      }
    });

    if (explicitSum > totalPoints) {
      return {
        error: 'Сумма количеств (' + explicitSum + ' шт.) больше, чем мест на участке (' + totalPoints + ' шт.). Уменьшите количество или шаг посадки.',
        counts, empty: 0
      };
    }

    const remaining = totalPoints - explicitSum;
    if (shareIdx.length) {
      if (remaining <= 0) {
        return {
          error: 'Заданное количество уже занимает все места на участке — для пород с долей не осталось места.',
          counts, empty: 0
        };
      }
      const alloc = apportion(shareIdx.map(i => Number(speciesList[i].share)), remaining);
      shareIdx.forEach((idx, k) => { counts[idx] = alloc[k]; });
      return { counts, empty: 0, error: null };
    }

    return { counts, empty: remaining, error: null };
  }

  // Распределение total мест пропорционально весам (метод наибольших остатков)
  function apportion(weights, total) {
    if (!weights.length || total <= 0) return weights.map(() => 0);
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    const raw = weights.map(w => w / sum * total);
    const counts = raw.map(v => Math.floor(v));
    let left = total - counts.reduce((a, b) => a + b, 0);
    const order = raw
      .map((v, i) => ({ i, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac || a.i - b.i);
    for (let k = 0; left > 0 && k < order.length; k++, left--) {
      counts[order[k].i]++;
    }
    return counts;
  }

  // Равномерно-смешанное размещение по точкам посадки:
  // количества категорий выдерживаются точно, внутри рядов они чередуются,
  // а рисунок смещается от ряда к ряду, чтобы вкрапления не выстраивались в столбцы.
  // labels: названия пород (или null для пустых мест), totalCounts: сколько мест каждой категории.
  function assignSpecies(points, labels, totalCounts) {
    const n = points.length;
    if (!n) return [];
    const m = labels.length;

    const rows = [];
    for (let i = 0; i < n; i++) {
      if (!rows.length || rows[rows.length - 1].row !== points[i].row) {
        rows.push({ row: points[i].row, indices: [] });
      }
      rows[rows.length - 1].indices.push(i);
    }

    const remaining = totalCounts.slice();
    let remainingPoints = n;
    const result = new Array(n);

    for (let r = 0; r < rows.length; r++) {
      const rowIndices = rows[r].indices;
      const rowLen = rowIndices.length;
      if (!rowLen) continue;

      const exact = remaining.map(c => c * rowLen / remainingPoints);
      const rowCounts = exact.map(v => Math.floor(v));
      let left = rowLen - rowCounts.reduce((a, b) => a + b, 0);
      const fracOrder = exact
        .map((v, i) => ({ i, frac: v - Math.floor(v) }))
        .sort((a, b) => b.frac - a.frac || ((a.i + r) % m) - ((b.i + r) % m));
      for (let k = 0; left > 0 && k < fracOrder.length; k++, left--) {
        rowCounts[fracOrder[k].i]++;
      }

      for (let i = 0; i < m; i++) {
        if (rowCounts[i] > remaining[i]) {
          let excess = rowCounts[i] - remaining[i];
          rowCounts[i] -= excess;
          for (let j = 0; j < m && excess > 0; j++) {
            if (j === i) continue;
            const addCnt = Math.min(excess, remaining[j] - rowCounts[j]);
            if (addCnt > 0) {
              rowCounts[j] += addCnt;
              excess -= addCnt;
            }
          }
        }
      }

      const totalsInRow = rowCounts.slice();
      const toPlace = rowCounts.slice();
      const placed = new Array(m).fill(0);
      const seq = [];
      for (let pos = 0; pos < rowLen; pos++) {
        let best = -1;
        let bestIdeal = Infinity;
        for (let s = 0; s < m; s++) {
          if (toPlace[s] <= 0) continue;
          const ideal = (placed[s] + 0.5) * rowLen / totalsInRow[s];
          if (ideal < bestIdeal - 1e-9 ||
              (Math.abs(ideal - bestIdeal) <= 1e-9 && ((s + r) % m) < ((best + r) % m))) {
            bestIdeal = ideal;
            best = s;
          }
        }
        if (best < 0) best = toPlace.findIndex(c => c > 0);
        if (best < 0) best = 0;
        seq.push(best);
        placed[best]++;
        toPlace[best]--;
        remaining[best]--;
      }

      const shift = rowLen > 1 ? (r * 3) % rowLen : 0;
      for (let pos = 0; pos < rowLen; pos++) {
        const s = seq[(pos + shift) % rowLen];
        result[rowIndices[pos]] = labels[s];
      }
      remainingPoints -= rowLen;
    }

    return result;
  }

  function samePoint(a, b) {
    if (!a || !b) return false;
    return Math.abs(Number(a.lat) - Number(b.lat)) < 1e-9 && Math.abs(Number(a.lng) - Number(b.lng)) < 1e-9;
  }

  // Единичный вектор направления рядов в локальных метрах (x — восток, y — север).
  // Если задан rowAngle (азимут в градусах, 0 — север, по часовой) — используем его,
  // иначе сторону rowDirection или самую длинную сторону при rowDirection < 0.
  function resolveRowDirection(poly, plot) {
    const n = poly.length;
    const rawAngle = plot ? plot.rowAngle : null;
    if (rawAngle !== null && rawAngle !== undefined && rawAngle !== '' && Number.isFinite(Number(rawAngle))) {
      const a = Number(rawAngle) * Math.PI / 180;
      return { x: Math.sin(a), y: Math.cos(a) };
    }
    let sideIndex = Number(plot ? plot.rowDirection : -1);
    if (!Number.isFinite(sideIndex) || sideIndex < 0) {
      let bestLen = -1;
      sideIndex = 0;
      for (let i = 0; i < n; i++) {
        const l = len(sub(poly[(i + 1) % n], poly[i]));
        if (l > bestLen) { bestLen = l; sideIndex = i; }
      }
    }
    sideIndex = Math.floor(sideIndex) % n;
    const a = poly[sideIndex];
    const b = poly[(sideIndex + 1) % n];
    if (len(sub(b, a)) >= 1e-6) return norm(sub(b, a));
    const a2 = poly[(sideIndex + 1) % n];
    const b2 = poly[(sideIndex + 2) % n];
    return norm(sub(b2, a2));
  }

  function computePlanting(plot) {
    const rawCoords = Array.isArray(plot.coords) ? plot.coords : [];
    let coords = rawCoords.filter(p => p && isFiniteNum(p.lat) && isFiniteNum(p.lng));
    if (coords.length < 3 || coords.length !== rawCoords.length) {
      return { error: 'Нужно задать минимум 3 точки контура, у всех точек должны быть широта и долгота.', trees: [], rowsCount: 0, drivesCount: 0, areaM2: 0, treeCount: 0, speciesStats: [], species: [] };
    }
    // Если последняя точка повторяет первую (замкнутый контур) — убираем дубликат:
    // замыкание последней точки на первую и так подразумевается.
    if (coords.length > 3 && samePoint(coords[0], coords[coords.length - 1])) {
      coords = coords.slice(0, -1);
    }
    if (!isSimplePolygon(coords)) {
      return { error: 'Контур участка самопересекается или соседние точки совпадают — проверьте порядок и координаты точек.', trees: [], rowsCount: 0, drivesCount: 0, areaM2: 0, treeCount: 0, speciesStats: [], species: [] };
    }

    const spacingInRow = positiveNum(plot.spacingInRow, 0);
    const spacingBetweenRows = positiveNum(plot.spacingBetweenRows, 0);
    const driveWidth = nonNegativeNum(plot.driveWidth, 0);
    const driveEvery = Math.max(0, Math.floor(nonNegativeNum(plot.driveEvery, 0)));
    const n = coords.length;

    if (spacingInRow <= 0 || spacingBetweenRows <= 0) {
      return { error: 'Шаг посадки и шаг между рядами должны быть больше 0.', trees: [], rowsCount: 0, drivesCount: 0, areaM2: polygonAreaM2(coords), treeCount: 0, speciesStats: [], species: [] };
    }

    const origin = getOrigin(coords);
    const poly = coords.map(p => toLocalMeters(p, origin));
    const areaM2 = Math.abs(polygonSignedArea(poly));

    if (areaM2 < 1) {
      return { error: 'Площадь участка слишком мала или точки заданы некорректно.', trees: [], rowsCount: 0, drivesCount: 0, areaM2, treeCount: 0, speciesStats: [], species: [] };
    }

    // Направление рядов: свой угол (стрелка), выбранная сторона или авто (длинная сторона)
    const dir = resolveRowDirection(poly, plot);
    const prp = perp(dir);

    let minP = Infinity, maxP = -Infinity;
    let minT = Infinity, maxT = -Infinity;
    for (const p of poly) {
      const dp = dot(p, prp);
      const dt = dot(p, dir);
      if (dp < minP) minP = dp;
      if (dp > maxP) maxP = dp;
      if (dt < minT) minT = dt;
      if (dt > maxT) maxT = dt;
    }

    const points = [];
    let rowsCount = 0;
    let drivesCount = 0;
    let rowIndex = 0;

    let offset = minP + spacingBetweenRows / 2;
    const maxOffset = maxP - spacingBetweenRows / 2 + 1e-6;

    while (offset <= maxOffset) {
      const rowOrigin = mul(prp, offset);
      const segments = buildRowSegments(rowOrigin, dir, poly);
      let rowHasTree = false;

      for (const [t1, t2] of segments) {
        let t = t1 + spacingInRow / 2;
        const tEnd = t2 - spacingInRow / 2 + 1e-6;
        while (t <= tEnd) {
          const pt = add(rowOrigin, mul(dir, t));
          if (pointInPolygon(pt, poly)) {
            const ll = fromLocalMeters(pt, origin);
            points.push({
              lat: ll.lat,
              lng: ll.lng,
              row: rowIndex + 1
            });
            rowHasTree = true;
          }
          t += spacingInRow;
        }
      }

      if (rowHasTree || segments.length > 0) {
        rowsCount++;
        rowIndex++;
        if (driveEvery > 0 && driveWidth > 0 && (rowIndex % driveEvery === 0)) {
          const gap = Math.max(driveWidth, spacingBetweenRows);
          offset += gap;
          drivesCount++;
        } else {
          offset += spacingBetweenRows;
        }
      } else {
        offset += spacingBetweenRows;
      }

      if (spacingBetweenRows <= 0 || spacingInRow <= 0) break;
      if (rowsCount > 20000) break;
    }

    const speciesList = normalizeSpeciesList(plot);
    const allocation = allocateSpeciesCounts(speciesList, points.length);
    if (allocation.error) {
      return {
        error: allocation.error,
        trees: [],
        rowsCount: 0,
        drivesCount: 0,
        areaM2,
        treeCount: 0,
        species: speciesList,
        speciesStats: [],
        origin,
        dir,
        prp,
        bounds: { minP, maxP, minT, maxT }
      };
    }

    const labels = speciesList.map(s => s.species);
    const targetCounts = allocation.counts.slice();
    if (allocation.empty > 0) {
      labels.push(null);
      targetCounts.push(allocation.empty);
    }
    const assigned = assignSpecies(points, labels, targetCounts);

    const trees = [];
    const counts = new Map();
    for (const sp of speciesList) counts.set(sp.species, 0);
    for (let i = 0; i < points.length; i++) {
      const spName = assigned[i];
      if (spName === null || spName === undefined) continue;
      const p = points[i];
      trees.push({ lat: p.lat, lng: p.lng, row: p.row, species: spName });
      counts.set(spName, (counts.get(spName) || 0) + 1);
    }
    const totalPlanted = trees.length;
    const speciesStats = speciesList.map(sp => ({
      species: sp.species,
      share: totalPlanted > 0 ? Math.round((counts.get(sp.species) || 0) / totalPlanted * 1000) / 10 : 0,
      count: counts.get(sp.species) || 0
    }));

    return {
      trees,
      rowsCount,
      drivesCount,
      areaM2,
      treeCount: trees.length,
      species: speciesList,
      speciesStats,
      origin,
      dir,
      prp,
      bounds: { minP, maxP, minT, maxT }
    };
  }

  function polygonSignedArea(poly) {
    let area = 0;
    for (let i = 0; i < poly.length; i++) {
      const j = (i + 1) % poly.length;
      area += poly[i].x * poly[j].y - poly[j].x * poly[i].y;
    }
    return area / 2;
  }

  function isFiniteNum(v) { return typeof v === 'number' && Number.isFinite(v); }
  function positiveNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }
  function nonNegativeNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  function formatAreaHa(areaM2) {
    if (!Number.isFinite(areaM2) || areaM2 <= 0) return '—';
    const ha = areaM2 / 10000;
    return ha.toFixed(4) + ' га (' + Math.round(areaM2).toLocaleString('ru-RU') + ' м²)';
  }

  global.Layout = {
    getOrigin,
    toLocalMeters,
    fromLocalMeters,
    polygonAreaM2,
    computePlanting,
    normalizeSpeciesList,
    resolveRowDirection,
    isSimplePolygon,
    formatAreaHa
  };
})(window);
