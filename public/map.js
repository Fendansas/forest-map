/* Карта Leaflet: отображение участков и деревьев. */
(function (global) {
  'use strict';

  let map;
  let plotsLayer;
  let treesLayer;
  let pickLayer;
  let pickMode = false;
  let pickPoints = [];
  let onPickComplete = null;
  let onPickProgress = null;
  let clickTimer = null;
  let pendingClick = null;

  function initMap() {
    // По умолчанию открываем озёра Гродненской области (озеро Рыбница, координаты пользователя)
    map = L.map('map', { zoomControl: true }).setView([53.728264, 24.161932], 18);

    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    });

    const osmDe = L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors'
    });

    const carto = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 20,
      subdomains: 'abcd',
      attribution: '&copy; OpenStreetMap &copy; CARTO'
    });

    const esriSat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri'
    });

    const esriTopo = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri'
    });

    // По умолчанию пробуем OSM.de (часто доступнее), пользователь может переключить
    osmDe.addTo(map);

    L.control.layers({
      'OpenStreetMap (DE)': osmDe,
      'OpenStreetMap': osm,
      'CARTO (светлая)': carto,
      'Esri Спутник': esriSat,
      'Esri Топо': esriTopo
    }, null, { position: 'topright' }).addTo(map);

    plotsLayer = L.layerGroup().addTo(map);
    treesLayer = L.layerGroup().addTo(map);
    pickLayer = L.layerGroup().addTo(map);

    map.on('click', function (e) {
      if (!pickMode) return;
      if (clickTimer) {
        // Второй клик подряд — двойной клик: добавляем отложенную точку и завершаем контур
        clearTimeout(clickTimer);
        clickTimer = null;
        const p = pendingClick;
        pendingClick = null;
        if (p && pickPoints.length < 500) addPickPoint(p);
        finishPick();
        return;
      }
      pendingClick = e.latlng;
      clickTimer = setTimeout(function () {
        clickTimer = null;
        const p = pendingClick;
        pendingClick = null;
        if (pickMode && p) addPickPoint(p);
      }, 230);
    });
  }

  function stopClickTimer() {
    if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; }
    pendingClick = null;
  }

  function setPickMode(on, opts) {
    if (!map) return;
    stopClickTimer();
    pickMode = !!on;
    onPickComplete = (opts && opts.onComplete) || null;
    onPickProgress = (opts && opts.onProgress) || null;
    pickPoints = [];
    pickLayer.clearLayers();
    if (map.doubleClickZoom) {
      if (pickMode) map.doubleClickZoom.disable();
      else map.doubleClickZoom.enable();
    }
    const el = document.getElementById('map');
    if (el) el.style.cursor = pickMode ? 'crosshair' : '';
    if (pickMode && onPickProgress) onPickProgress(0);
  }

  function redrawPick() {
    if (!pickLayer) return;
    pickLayer.clearLayers();
    const pts = pickPoints;
    if (!pts.length) return;
    if (pts.length >= 2) {
      L.polyline(pts.map(p => [p.lat, p.lng]), { color: '#c0392b', weight: 2, dashArray: '5 4' }).addTo(pickLayer);
    }
    if (pts.length >= 3) {
      // Замкнутый контур: последняя точка соединяется с первой
      L.polygon(pts.map(p => [p.lat, p.lng]), {
        color: '#c0392b', weight: 2, dashArray: '5 4',
        fill: true, fillColor: '#e74c3c', fillOpacity: 0.12
      }).addTo(pickLayer);
    }
    pts.forEach((p, i) => {
      const canClose = i === 0 && pts.length >= 3;
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: canClose ? 8 : 6,
        color: canClose ? '#1f6b24' : '#c0392b',
        weight: 2,
        fillColor: canClose ? '#4ea352' : '#e74c3c',
        fillOpacity: 0.9,
        bubblingMouseEvents: false
      }).addTo(pickLayer);
      marker.bindTooltip(String(i + 1) + (canClose ? ' — замкнуть' : ''), { permanent: true, direction: 'top', className: 'pick-label' });
      if (canClose) {
        marker.on('click', function (e) {
          L.DomEvent.stopPropagation(e);
          finishPick();
        });
      }
    });
  }

  function addPickPoint(latlng) {
    if (!pickMode) return;
    if (pickPoints.length >= 500) return;
    pickPoints.push({ lat: latlng.lat, lng: latlng.lng });
    redrawPick();
    if (onPickProgress) onPickProgress(pickPoints.length);
  }

  function undoPick() {
    if (!pickMode) return 0;
    stopClickTimer();
    pickPoints.pop();
    redrawPick();
    if (onPickProgress) onPickProgress(pickPoints.length);
    return pickPoints.length;
  }

  function finishPick() {
    if (!pickMode) return false;
    stopClickTimer();
    if (pickPoints.length < 3) {
      if (onPickProgress) onPickProgress(pickPoints.length);
      return false;
    }
    pickMode = false;
    if (map && map.doubleClickZoom) map.doubleClickZoom.enable();
    const el = document.getElementById('map');
    if (el) el.style.cursor = '';
    const pts = pickPoints.slice();
    const cb = onPickComplete;
    onPickComplete = null;
    if (cb) cb(pts);
    setTimeout(function () { if (!pickMode) pickLayer.clearLayers(); }, 800);
    return true;
  }

  function clearPick() {
    stopClickTimer();
    pickPoints = [];
    pickMode = false;
    if (map && map.doubleClickZoom) map.doubleClickZoom.enable();
    if (pickLayer) pickLayer.clearLayers();
    const el = document.getElementById('map');
    if (el) el.style.cursor = '';
  }

  function renderPlots(plots, activeId, handlers) {
    if (!map || !plotsLayer) return [];
    plotsLayer.clearLayers();
    treesLayer.clearLayers();

    const allBounds = [];

    plots.forEach(plot => {
      const coords = (plot.coords || []).filter(p => isFinite(p.lat) && isFinite(p.lng));
      if (coords.length < 3) return;

      const latlngs = coords.map(p => [p.lat, p.lng]);
      const isActive = plot.id === activeId;
      const polygon = L.polygon(latlngs, {
        color: isActive ? '#1f6b24' : '#5f8f5a',
        weight: isActive ? 3 : 2,
        fillColor: isActive ? '#4ea352' : '#8fc08f',
        fillOpacity: isActive ? 0.18 : 0.10
      }).addTo(plotsLayer);

      polygon.bindTooltip(plot.name || 'Участок', { permanent: false, direction: 'center' });

      // подпись названия
      if (plot.name) {
        const center = polygon.getBounds().getCenter();
        L.marker(center, {
          icon: L.divIcon({
            className: 'plot-label-icon',
            html: '<span class="plot-label">' + escapeHtml(plot.name) + '</span>',
            iconSize: null
          }),
          interactive: false
        }).addTo(plotsLayer);
      }

      // вершины (для активного участка — перетаскиваемые мышкой)
      coords.forEach((p, idx) => {
        const marker = L.marker([p.lat, p.lng], {
          draggable: isActive && !!(handlers && handlers.onPointMove),
          icon: L.divIcon({
            className: 'vertex-icon',
            html: '<span class="vertex-dot ' + (isActive ? 'active' : '') + '">' + (idx + 1) + '</span>',
            iconSize: [22, 22],
            iconAnchor: [11, 11]
          })
        }).addTo(plotsLayer);

        marker.bindTooltip('Точка ' + (idx + 1) + (isActive ? ' (можно перетащить мышкой)' : ''), { direction: 'top', offset: [0, -8] });

        if (isActive && handlers && handlers.onPointMove) {
          marker.on('dragend', function (e) {
            const ll = e.target.getLatLng();
            handlers.onPointMove(plot.id, idx, { lat: ll.lat, lng: ll.lng });
          });
        }
      });

      // деревья
      if (Array.isArray(plot.trees) && plot.trees.length > 0) {
        const showTrees = isActive || plots.length === 1;
        if (showTrees) {
          const limit = 6000;
          const step = plot.trees.length > limit ? Math.ceil(plot.trees.length / limit) : 1;
          for (let i = 0; i < plot.trees.length; i += step) {
            const t = plot.trees[i];
            const treeColor = (window.Species && t.species) ? window.Species.colorFor(t.species) : '#7fc46a';
            L.circleMarker([t.lat, t.lng], {
              radius: 2,
              color: treeColor,
              weight: 0.5,
              fillColor: treeColor,
              fillOpacity: 0.85,
              interactive: false
            }).addTo(treesLayer);
          }
        }
      }

      allBounds.push(polygon.getBounds());
    });

    return allBounds;
  }

  function focusPlot(plot) {
    if (!map || !plot) return;
    const coords = (plot.coords || []).filter(p => isFinite(p.lat) && isFinite(p.lng));
    if (coords.length === 0) return;
    if (coords.length === 1) {
      map.setView([coords[0].lat, coords[0].lng], 16);
      return;
    }
    const bounds = L.latLngBounds(coords.map(p => [p.lat, p.lng]));
    map.fitBounds(bounds.pad(0.2));
  }

  function focusAll(plots) {
    if (!map) return;
    const bounds = [];
    plots.forEach(plot => {
      const coords = (plot.coords || []).filter(p => isFinite(p.lat) && isFinite(p.lng));
      if (coords.length >= 3) bounds.push(...coords.map(p => [p.lat, p.lng]));
    });
    if (bounds.length > 0) map.fitBounds(L.latLngBounds(bounds).pad(0.2));
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function invalidate() {
    if (map) map.invalidateSize();
  }

  global.MapView = {
    initMap,
    setPickMode,
    clearPick,
    addPickPoint,
    undoPick,
    finishPick,
    renderPlots,
    focusPlot,
    focusAll,
    invalidate
  };
})(window);
