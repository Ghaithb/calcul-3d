(() => {
  'use strict';

  const element = id => document.getElementById(id);
  const storageKey = 'calcul3d-atelier-v1';
  const paperFields = ['paper-width', 'paper-length', 'paper-price'];
  const cutFields = ['roll-width', 'roll-length', 'roll-price'];
  const types = ['paper-type', 'cut-type', 'shape-type'];
  const fields = [
    'plot-width', 'plot-length', 'cut-width', 'cut-length', 'cut-quantity', 'cut-gap',
    'cut-rotate', 'shape-surface', 'shape-width', 'shape-length',
  ];
  const inputDefaults = { 'cut-quantity': '1', 'cut-gap': '0', 'shape-surface': '1' };
  const surfaceFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 8 });
  const lengthFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 });
  const countFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  const state = load();
  let priceFormat;

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      return saved && typeof saved === 'object' ? saved : {};
    } catch {
      return {};
    }
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Les calculs fonctionnent aussi lorsque le stockage est indisponible.
    }
  }

  function restoreProfile(type, ids) {
    const profile = state.profiles?.[type]?.[element(type).value];
    for (const id of ids) element(id).value = typeof profile?.[id] === 'string' ? profile[id] : '';
  }

  function wireProfile(type, ids) {
    for (const id of ids) {
      element(id).addEventListener('input', () => {
        state.profiles ??= {};
        state.profiles[type] ??= {};
        state.profiles[type][element(type).value] = Object.fromEntries(ids.map(key => [key, element(key).value]));
        save();
        render();
      });
    }
    restoreProfile(type, ids);
  }

  function read(id, { allowZero = false, integer = false } = {}) {
    const field = element(id);
    const text = field.value.trim();
    const pattern = integer ? /^\d+$/ : /^(?:\d+[.,]?\d*|[.,]\d+)$/;
    const value = pattern.test(text) ? Number(text.replace(',', '.')) : NaN;
    const valid = Number.isFinite(value) && (allowZero ? value >= 0 : value > 0)
      && (!integer || Number.isSafeInteger(value));
    if (text && !valid) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
    return valid ? value : NaN;
  }

  function output(id, value, formatter, unit = '') {
    element(id).textContent = Number.isFinite(value) ? formatter.format(value) + unit : '—';
  }

  function status(id, message) {
    const target = element(id);
    target.hidden = !message;
    target.textContent = message;
  }

  function renderPlotter() {
    const width = read('plot-width') / 100;
    const length = read('plot-length') / 100;
    const paperWidth = read('paper-width') / 100;
    const paperLength = read('paper-length');
    const paperPrice = read('paper-price', { allowZero: true });
    const area = width * length;
    const rollArea = paperWidth * paperLength;
    const rate = paperPrice / rollArea;
    const tooWide = width > paperWidth;
    const tooLong = length > paperLength;
    output('plot-area', area, surfaceFormat, ' m²');
    output('paper-area', rollArea, surfaceFormat, ' m²');
    output('paper-rate', rate, priceFormat, ' / m²');
    output('plot-cost', tooWide || tooLong ? NaN : area * rate, priceFormat);
    output('plot-strip', tooWide || tooLong || !Number.isFinite(width) ? NaN : length * paperWidth * rate, priceFormat);
    status('plot-status', tooWide || tooLong ? 'Le format dépasse les dimensions du rouleau.' : '');
  }

  function wholeCount(value) {
    return Math.floor(value + Math.min(1e-9, Number.EPSILON * Math.abs(value) * 4));
  }

  function cutLayout(width, length, rollWidth, quantity, gap) {
    const across = wholeCount((rollWidth + gap) / (width + gap));
    if (across === 0) return { across, used: Infinity };
    const rows = Math.ceil(quantity / across);
    return { across, used: (rows * length + (rows - 1) * gap) / 100 };
  }

  function renderCut() {
    const width = read('cut-width');
    const length = read('cut-length');
    const quantity = read('cut-quantity', { integer: true });
    const gap = element('cut-gap').value.trim() ? read('cut-gap', { allowZero: true }) : 0;
    const rollWidth = read('roll-width');
    const rollLength = read('roll-length');
    const price = read('roll-price', { allowZero: true });
    const normal = cutLayout(width, length, rollWidth, quantity, gap);
    const rotated = element('cut-rotate').checked ? cutLayout(length, width, rollWidth, quantity, gap) : null;
    const layout = rotated && rotated.used < normal.used ? rotated : normal;
    const tooWide = layout.across === 0;
    const tooLong = layout.used > rollLength + 1e-9;
    const cost = tooWide || tooLong ? NaN : price * (layout.used / rollLength);
    output('cut-area', width * length * quantity / 10000, surfaceFormat, ' m²');
    output('cut-across', tooWide ? NaN : layout.across, countFormat);
    output('cut-used', tooWide ? NaN : layout.used, lengthFormat, ' m');
    output('cut-cost', cost, priceFormat);
    output('cut-each', cost / quantity, priceFormat);
    status('cut-status', tooWide ? 'Le motif dépasse la largeur utile du rouleau.' :
      tooLong ? 'La longueur nécessaire dépasse celle du rouleau.' : '');
  }

  function renderShapes() {
    const shape = element('shape-type').value;
    const width = read('shape-width') / 100;
    const rectangle = shape === 'rectangle';
    element('shape-dimension-label').textContent = { square: 'Côté', rectangle: 'Largeur', circle: 'Diamètre' }[shape];
    element('shape-length-field').hidden = !rectangle;
    const length = rectangle ? read('shape-length') / 100 : width;
    const area = shape === 'circle' ? Math.PI * (width / 2) ** 2 : width * length;
    const gapMeters = 0.005;
    const areaWithGap = (width + gapMeters) * (length + gapMeters);
    output('shape-area', area, surfaceFormat, ' m²');
    output('shape-area-with-gap', areaWithGap, surfaceFormat, ' m²');
    output('shape-count', wholeCount(read('shape-surface', { allowZero: true }) / areaWithGap), countFormat);
  }

  function render() {
    const currency = element('currency').value;
    priceFormat = new Intl.NumberFormat('fr-FR', { style: 'currency', currency, currencyDisplay: 'code' });
    for (const unit of document.querySelectorAll('[data-money-unit]')) unit.textContent = currency;
    renderPlotter();
    renderCut();
    renderShapes();
  }

  for (const id of types) {
    const field = element(id);
    const saved = state[id];
    if ([...field.options].some(option => option.value === saved)) field.value = saved;
    field.addEventListener('change', () => {
      state[id] = field.value;
      if (id === 'paper-type') restoreProfile(id, paperFields);
      if (id === 'cut-type') restoreProfile(id, cutFields);
      save();
      render();
    });
  }
  for (const id of fields) {
    const field = element(id);
    const checkbox = field.type === 'checkbox';
    if (checkbox) field.checked = state[id] === true;
    else field.value = typeof state[id] === 'string' ? state[id] : inputDefaults[id] ?? '';
    field.addEventListener('input', () => {
      state[id] = checkbox ? field.checked : field.value;
      save();
      render();
    });
  }
  wireProfile('paper-type', paperFields);
  wireProfile('cut-type', cutFields);
  element('currency').addEventListener('input', render);

  const links = [...document.querySelectorAll('.calculators a')];
  function show(id) {
    for (const link of links) {
      const target = link.hash.slice(1);
      const active = target === id;
      element(target).hidden = !active;
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }
  for (const link of links) {
    link.addEventListener('click', event => {
      event.preventDefault();
      show(link.hash.slice(1));
    });
  }
  show(links.find(link => link.hash === location.hash)?.hash.slice(1) || 'impression-3d');
  render();
})();
