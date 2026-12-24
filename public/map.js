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
  let onMapClick = null;

  function initMap() {
    // По умолчанию открываем озёра Гродненской области (озеро Рыбница, координаты пользователя)
    map = L.map('map', { zoomControl: true }).setView([53.728264, 24.161932], 13);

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
      addPickPoint(e.latlng);
    });
  }

  function setPickMode(on, opts) {
    if (!map) return;
    pickMode = !!on;
    onPickComplete = (opts && opts.onComplete) || null;
    onPickProgress = (opts && opts.onProgress) || null;
    pickPoints = [];
    pickLayer.clearLayers();
    const el = document.getElementById('map');
    if (el) el.style.cursor = pickMode ? 'crosshair' : '';
    if (pickMode && onPickProgress) onPickProgress(0);
  }

  function addPickPoint(latlng) {
    if (pickPoints.length >= 4) return;
    pickPoints.push({ lat: latlng.lat, lng: latlng.lng });

    L.circleMarker(latlng, {
      radius: 6,
      color: '#c0392b',
      weight: 2,
      fillColor: '#e74c3c',
      fillOpacity: 0.9
    }).addTo(pickLayer).bindTooltip(String(pickPoints.length), { permanent: true, direction: 'top', className: 'pick-label' });

    if (pickPoints.length > 1) {
      L.polyline(pickPoints.map(p => [p.lat, p.lng]), { color: '#c0392b', weight: 2, dashArray: '5 4' }).addTo(pickLayer);
    }

    if (onPickProgress) onPickProgress(pickPoints.length);

    if (pickPoints.length === 4) {
      // замыкаем
      L.polygon(pickPoints.map(p => [p.lat, p.lng]), { color: '#c0392b', weight: 2, fill: false, dashArray: '5 4' }).addTo(pickLayer);
      pickMode = false;
      const el = document.getElementById('map');
      if (el) el.style.cursor = '';
      const pts = pickPoints.slice();
      // оставим маркеры на мгновение, затем очистим (основной полигон отрисует renderPlots)
      setTimeout(() => { pickLayer.clearLayers(); }, 800);
      if (onPickComplete) onPickComplete(pts);
    }
  }

  function clearPick() {
    pickPoints = [];
    pickMode = false;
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
      if (coords.length !== 4) return;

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
        // Для производительности: при большом количестве используем canvas renderer через circleMarker
        const showTrees = isActive || plots.length === 1;
        if (showTrees) {
          const limit = 6000; // защита от подвисания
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
      if (coords.length === 4) bounds.push(...coords.map(p => [p.lat, p.lng]));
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
    renderPlots,
    focusPlot,
    focusAll,
    invalidate
  };
})(window);
