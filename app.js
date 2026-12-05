'use strict';

const defaults = {
  currency: 'TND', grams: '50', fprice: '60', hh: '4', mm: '0', watts: '150',
  kwh: '0,30', buffer: '1', tmin: '15', rate: '6', sale: '40', ship: '0',
  fpct: '0', ffix: '0', target: '50',
};
const storageKey = 'calcul3d-v1';
const currencies = { TND: 3, EUR: 2, USD: 2 };
const inputs = Object.fromEntries(Object.keys(defaults).map(id => [id, document.getElementById(id)]));
const costs = {
  filament: document.getElementById('filament-out'),
  power: document.getElementById('power-out'),
  wear: document.getElementById('wear-out'),
  work: document.getElementById('work-out'),
  shipping: document.getElementById('shipping-out'),
  fees: document.getElementById('fees-out'),
};
const total = document.getElementById('total');
const profit = document.getElementById('profit');
const margin = document.getElementById('margin');
const perHour = document.getElementById('per-hour');
const suggested = document.getElementById('suggested');
const pricingNote = document.getElementById('pricing-note');
const percent = new Intl.NumberFormat('fr-FR', {
  style: 'percent', maximumFractionDigits: 1,
});

function loadValues() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || {};
  } catch {
    return {};
  }
}

function setValues(values) {
  for (const [id, input] of Object.entries(inputs)) {
    const value = values[id];
    const valid = id === 'currency' ? Object.hasOwn(currencies, value) : typeof value === 'string';
    input.value = valid ? value : defaults[id];
  }
}

function saveValues() {
  try {
    const values = Object.fromEntries(Object.entries(inputs).map(([id, input]) => [id, input.value]));
    localStorage.setItem(storageKey, JSON.stringify(values));
  } catch {
    // Le calcul reste disponible si le navigateur bloque le stockage.
  }
}

function readNumber(id) {
  const raw = inputs[id].value.trim();
  if (!raw) return 0;
  const integer = id === 'hh' || id === 'mm';
  const pattern = integer ? /^\d+$/ : /^(?:\d+[.,]?\d*|[.,]\d+)$/;
  if (!pattern.test(raw)) return NaN;
  const value = Number(raw.replace(',', '.'));
  const max = id === 'mm' ? 59 : id === 'fpct' || id === 'target' ? 100 : Infinity;
  return Number.isFinite(value) && value <= max ? value : NaN;
}

function showFieldError(id, invalid) {
  const input = inputs[id];
  const errorId = id + '-error';
  const existing = document.getElementById(errorId);
  if (invalid && !existing) {
    const error = document.createElement('span');
    error.id = errorId;
    error.className = 'field-error';
    error.textContent = {
      hh: 'Saisissez un nombre entier positif ou nul.',
      mm: 'Saisissez des minutes de 0 à 59.',
      fpct: 'Saisissez un pourcentage de 0 à 100.',
      target: 'Saisissez un pourcentage de 0 à 100.',
    }[id] || 'Saisissez un nombre positif ou nul.';
    input.parentElement.after(error);
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', errorId);
  }
  if (!invalid && existing) {
    existing.remove();
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
}

function calculate(values) {
  const hours = values.hh + values.mm / 60;
  const baseCosts = {
    filament: values.grams / 1000 * values.fprice,
    power: values.watts / 1000 * hours * values.kwh,
    wear: values.buffer,
    work: values.tmin / 60 * values.rate,
    shipping: values.ship,
  };
  const base = Object.values(baseCosts).reduce((sum, cost) => sum + cost, 0);
  const hasSale = values.sale > 0;
  const fee = hasSale ? values.sale * (values.fpct / 100) + values.ffix : 0;
  const fullCost = base + fee;
  const earnings = hasSale ? values.sale - fullCost : NaN;
  const remaining = (100 - values.fpct - values.target) / 100;
  return {
    costs: { ...baseCosts, fees: fee },
    fullCost,
    earnings,
    hourly: earnings / hours,
    margin: earnings / values.sale,
    suggested: remaining > 0 ? (base + values.ffix) / remaining : NaN,
    impossible: remaining <= 0,
  };
}

function update() {
  const currency = inputs.currency.value;
  const precision = currencies[currency];
  const formatter = new Intl.NumberFormat('fr-FR', {
    style: 'currency', currency, currencyDisplay: 'code',
    minimumFractionDigits: precision, maximumFractionDigits: precision,
  });
  const money = value => Number.isFinite(value) ? formatter.format(value) : '—';
  const values = {};
  for (const id of Object.keys(inputs)) {
    if (id === 'currency') continue;
    values[id] = readNumber(id);
    showFieldError(id, !Number.isFinite(values[id]));
  }
  for (const label of document.querySelectorAll('[data-unit]')) {
    const unit = label.dataset.unit;
    label.textContent = unit ? currency + ' / ' + unit : currency;
  }

  const result = calculate(values);
  for (const name of Object.keys(costs)) costs[name].textContent = money(result.costs[name]);
  total.textContent = money(result.fullCost);
  profit.textContent = money(result.earnings);
  profit.classList.toggle('loss', result.earnings < 0);
  margin.textContent = Number.isFinite(result.margin) ? percent.format(result.margin) : '—';
  perHour.textContent = money(result.hourly);
  const scale = 10 ** precision;
  const scaled = result.suggested * scale;
  const roundedUp = Math.ceil(scaled - Math.abs(scaled) * Number.EPSILON) / scale;
  suggested.textContent = money(roundedUp);
  pricingNote.hidden = !result.impossible;
  pricingNote.textContent = result.impossible ? 'La marge et la commission doivent totaliser moins de 100 %.' : '';
}

setValues(loadValues());
for (const input of Object.values(inputs)) {
  input.addEventListener('input', () => {
    saveValues();
    update();
  });
}
document.getElementById('inputs').addEventListener('submit', event => event.preventDefault());
document.getElementById('reset').addEventListener('click', () => {
  setValues(defaults);
  saveValues();
  update();
});
update();

if ('serviceWorker' in navigator && ['https:', 'http:'].includes(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(error => {
    console.warn('Installation du cache hors ligne impossible.', error);
  });
}
