/* Расчёты геометрии и расстановки деревьев (в локальных метрах). */
(function (global) {
  'use strict';

  const EARTH_R = 6378137; // м

  function toRad(deg) { return deg * Math.PI / 180; }
  function toDeg(rad) { return rad * 180 / Math.PI; }

  function normalizeLng(lng) {
    // не критично для РБ, но пусть будет аккуратно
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

  function dist(a, b) {
    const dx = a.x - b.x, dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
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
    // ray casting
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
    // Линия: originPt + dir * t. Возвращает отсортированные значения t пересечений.
    const ts = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ab = sub(b, a);
      const denom = cross(dir, ab); // dir.x*ab.y - dir.y*ab.x
      if (Math.abs(denom) < 1e-9) continue; // параллельно
      const ap = sub(a, originPt);
      const t = cross(ap, ab) / denom;
      const u = cross(ap, dir) / denom;
      if (u >= -1e-9 && u <= 1 + 1e-9) {
        ts.push(t);
      }
    }
    ts.sort((a, b) => a - b);
    // Убираем дубли (касания/вершины)
    const uniq = [];
    for (const t of ts) {
      if (uniq.length === 0 || Math.abs(t - uniq[uniq.length - 1]) > 1e-6) uniq.push(t);
      else {
        // дубликат от вершины - оставляем один, чтобы не ломать парность
        // но лучше сохранить парность: пропускаем
      }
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
    // fallback: если из-за численных особенностей получилось нечётное число,
    // пробуем попарно по ближайшим
    if (segments.length === 0 && ts.length > 1) {
      for (let i = 0; i + 1 < ts.length; i++) {
        const t1 = ts[i], t2 = ts[i + 1];
        if (t2 - t1 > 1e-4) {
          const mid = originPt.x + dir.x * (t1 + t2) / 2; // not used
          segments.push([t1, t2]);
          i++;
        }
      }
    }
    return segments;
  }

  function computePlanting(plot) {
    const coords = (plot.coords || []).filter(p => isFiniteNum(p.lat) && isFiniteNum(p.lng));
    if (coords.length !== 4) {
      return { error: 'Нужно задать 4 координаты участка.', trees: [], rowsCount: 0, drivesCount: 0, areaM2: 0, treeCount: 0 };
    }

    const spacingInRow = positiveNum(plot.spacingInRow, 0);
    const spacingBetweenRows = positiveNum(plot.spacingBetweenRows, 0);
    const driveWidth = nonNegativeNum(plot.driveWidth, 0);
    const driveEvery = Math.max(0, Math.floor(nonNegativeNum(plot.driveEvery, 0)));
    const sideIndex = Math.max(0, Math.min(3, Math.floor(nonNegativeNum(plot.rowDirection, 0))));

    if (spacingInRow <= 0 || spacingBetweenRows <= 0) {
      return { error: 'Шаг посадки и шаг между рядами должны быть больше 0.', trees: [], rowsCount: 0, drivesCount: 0, areaM2: polygonAreaM2(coords), treeCount: 0 };
    }

    const origin = getOrigin(coords);
    const poly = coords.map(p => toLocalMeters(p, origin));
    const areaM2 = Math.abs(polygonSignedArea(poly));

    if (areaM2 < 1) {
      return { error: 'Площадь участка слишком мала или точки заданы некорректно.', trees: [], rowsCount: 0, drivesCount: 0, areaM2, treeCount: 0 };
    }

    // Направление рядов: вдоль выбранной стороны
    const a = poly[sideIndex];
    const b = poly[(sideIndex + 1) % 4];
    let dir = norm(sub(b, a));
    if (len(sub(b, a)) < 1e-6) {
      // fallback: следующая сторона
      const a2 = poly[(sideIndex + 1) % 4];
      const b2 = poly[(sideIndex + 2) % 4];
      dir = norm(sub(b2, a2));
    }
    const prp = perp(dir); // перпендикуляр (направление "между рядами")

    // Проекции полигона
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

    const trees = [];
    let rowsCount = 0;
    let drivesCount = 0;
    let rowIndex = 0; // индекс ряда (посаженного)

    // начинаем с отступа половины шага от края
    let offset = minP + spacingBetweenRows / 2;
    const maxOffset = maxP - spacingBetweenRows / 2 + 1e-6;

    // Базовая точка для линии ряда: точка с проекцией offset на prp и 0 на dir
    // line point = prp * offset + dir * t
    while (offset <= maxOffset) {
      const rowOrigin = mul(prp, offset);
      const segments = buildRowSegments(rowOrigin, dir, poly);
      let rowHasTree = false;

      for (const [t1, t2] of segments) {
        // отступаем по полшага от краёв
        let t = t1 + spacingInRow / 2;
        const tEnd = t2 - spacingInRow / 2 + 1e-6;
        while (t <= tEnd) {
          const pt = add(rowOrigin, mul(dir, t));
          if (pointInPolygon(pt, poly)) {
            const ll = fromLocalMeters(pt, origin);
            trees.push({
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
        // после каждого N-го ряда вставляем проезд
        if (driveEvery > 0 && driveWidth > 0 && (rowIndex % driveEvery === 0)) {
          // следующий ряд должен быть через driveWidth от текущего
          const gap = Math.max(driveWidth, spacingBetweenRows);
          offset += gap;
          drivesCount++;
        } else {
          offset += spacingBetweenRows;
        }
      } else {
        // пустая линия (ряд не попал) - просто двигаемся дальше
        offset += spacingBetweenRows;
      }

      // защита от бесконечного цикла
      if (spacingBetweenRows <= 0 || spacingInRow <= 0) break;
      if (rowsCount > 20000) break;
    }

    return {
      trees,
      rowsCount,
      drivesCount,
      areaM2,
      treeCount: trees.length,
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
    formatAreaHa
  };
})(window);
