/* Справочник пород: список для дропдауна, цвета, обозначения. */
(function (global) {
  'use strict';

  const LIST = [
    { name: 'Сосна обыкновенная', short: 'С', color: '#2f8f3a', conifer: true },
    { name: 'Ель европейская', short: 'Е', color: '#1f6f5a', conifer: true },
    { name: 'Лиственница европейская', short: 'Л', color: '#9ac43a', conifer: true },
    { name: 'Пихта', short: 'П', color: '#2b7a6a', conifer: true },
    { name: 'Дуб черешчатый', short: 'Д', color: '#c27c1e', conifer: false },
    { name: 'Берёза повислая', short: 'Б', color: '#7fb84a', conifer: false },
    { name: 'Ольха чёрная', short: 'Ол', color: '#4f7f5a', conifer: false },
    { name: 'Ясень обыкновенный', short: 'Яс', color: '#8a9a2e', conifer: false },
    { name: 'Клён остролистный', short: 'Кл', color: '#d99a2b', conifer: false },
    { name: 'Липа мелколистная', short: 'Лп', color: '#5ea34a', conifer: false },
    { name: 'Осина', short: 'Ос', color: '#a7b84a', conifer: false },
    { name: 'Ива', short: 'Ив', color: '#86a85a', conifer: false },
    { name: 'Граб', short: 'Г', color: '#5f8a4a', conifer: false },
    { name: 'Вяз', short: 'В', color: '#6e8f3a', conifer: false },
    { name: 'Тополь', short: 'Т', color: '#4e9a5a', conifer: false }
  ];

  const FALLBACK_COLORS = ['#c27c1e', '#7b5ea7', '#2a8fa0', '#c0504d', '#4f7f5a', '#b8860b', '#6e8f3a'];

  function norm(name) {
    return String(name || '').trim().toLowerCase();
  }

  function isConiferName(name) {
    const n = norm(name);
    return n.includes('сосн') || n.includes('ел') || n.includes('пихт') ||
      n.includes('листвен') || n.includes('можж') || n.includes('кедр');
  }

  function hashStr(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  function find(name) {
    const n = norm(name);
    if (!n) return null;
    return LIST.find(item => item.name.toLowerCase() === n) || null;
  }

  function info(name) {
    const raw = String(name || '').trim() || 'Порода не указана';
    const found = find(raw);
    if (found) return { name: found.name, short: found.short, color: found.color, conifer: found.conifer };
    const conifer = isConiferName(raw);
    const color = FALLBACK_COLORS[hashStr(raw) % FALLBACK_COLORS.length];
    return { name: raw, short: raw.charAt(0).toUpperCase(), color, conifer };
  }

  function colorFor(name) { return info(name).color; }
  function shortFor(name) { return info(name).short; }
  function isConifer(name) { return info(name).conifer; }
  function initials(name) { return info(name).short; }

  // Состав насаждения: формула в единицах из 10 (как принято в лесном хозяйстве) + расшифровка
  function composition(speciesList) {
    const list = (Array.isArray(speciesList) ? speciesList : [])
      .map(s => ({ species: String((s && s.species) || '').trim() || 'Порода', share: Number(s && s.share) }))
      .filter(s => Number.isFinite(s.share) && s.share > 0);
    const total = list.reduce((sum, s) => sum + s.share, 0);
    if (!list.length || total <= 0) return { formula: '', text: '' };

    const normList = list.map(s => ({ ...s, pct: s.share / total * 100 }));
    const rawUnits = normList.map(s => s.pct / 10);
    const units = rawUnits.map(v => Math.floor(v));
    let left = 10 - units.reduce((a, b) => a + b, 0);
    const order = rawUnits
      .map((v, i) => ({ i, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac || a.i - b.i);
    for (let k = 0; left > 0 && k < order.length; k++, left--) units[order[k].i]++;

    const formula = normList
      .map((s, i) => (units[i] > 0 ? units[i] + initials(s.species) : ''))
      .filter(Boolean)
      .join(' ');
    const text = normList
      .map(s => s.species + ' — ' + (Math.round(s.pct * 10) / 10) + '%')
      .join(', ');
    return { formula, text };
  }

  global.Species = {
    LIST,
    info,
    colorFor,
    shortFor,
    isConifer,
    composition
  };
})(window);
