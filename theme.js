// Light/dark mode and colour themes. Loaded before the page is drawn, so there is no colour flash.
// The choice is kept in localStorage on this phone. It is not part of the backup.
(() => {
  const KEY = 'my-budget-theme';
  const THEMES = {
    royal: { name: 'Royal blue', color: '#1f4796' }, // uses the colours in style.css
    emerald: { name: 'Emerald', color: '#12715b' },
    plum: { name: 'Plum', color: '#86306a' },
    rose: { name: 'Rose', color: '#b83a62' },
    copper: { name: 'Copper', color: '#a5502a' },
    slate: { name: 'Slate', color: '#4a5870' },
  };
  const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v);

  const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  function toHsl(hex) {
    const [r, g, b] = toRgb(hex).map((v) => v / 255);
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    const l = max - d / 2;
    let h = 0;
    if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
  }
  function hsl(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    return '#' + [0, 8, 4].map((n) => {
      const k = (n + h / 30) % 12;
      return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0');
    }).join('');
  }
  function contrast(a, b) {
    const light = (hex) => {
      const [r, g, bl] = toRgb(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  }
  // Moves the lightness until the colour is easy to read on `on`.
  function readable(h, s, l, on, ratio, step) {
    let c = hsl(h, s, l);
    while (contrast(c, on) < ratio && l > 0 && l < 1) c = hsl(h, s, l += step);
    return c;
  }

  // Builds the full set of colours from one chosen colour.
  function palette(color, dark) {
    const [h, sat] = toHsl(color);
    const s = Math.min(sat, 0.75);
    const c = (k, l) => hsl(h, s * k, l);
    const heroes = { '--hero': readable(h, s, 0.2, '#ffffff', 9, -0.01), '--hero-2': readable(h, s, 0.36, '#ffffff', 6, -0.01) };
    if (dark) {
      const card = c(0.55, 0.14);
      const soft = c(0.55, 0.23);
      return {
        ...heroes, '--bg': c(0.6, 0.07), '--card': card, '--field': c(0.55, 0.1), '--line': c(0.4, 0.24), '--soft': soft,
        '--text': c(0.5, 0.95), '--muted': readable(h, s * 0.35, 0.7, card, 6, 0.01),
        '--brand': readable(h, s, 0.72, soft, 5, 0.01), '--on-brand': c(0.7, 0.12),
        '--glow': hsl(h, s, 0.45) + '66', '--shadow': 'none', '--toast': c(0.4, 0.3),
      };
    }
    const bg = c(0.6, 0.95);
    const soft = c(0.7, 0.92);
    return {
      ...heroes, '--bg': bg, '--card': '#ffffff', '--field': c(0.5, 0.975), '--line': c(0.45, 0.9), '--soft': soft,
      '--text': c(0.6, 0.15), '--muted': readable(h, s * 0.25, 0.42, bg, 5, -0.01),
      '--brand': readable(h, s, 0.4, soft, 5, -0.01), '--on-brand': '#ffffff',
      '--glow': hsl(h, s, 0.6) + '55', '--shadow': `0 8px 24px ${hsl(h, s, 0.2)}14`, '--toast': c(0.7, 0.16),
    };
  }

  function read() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* use the defaults */ }
    return {
      mode: ['light', 'dark', 'auto'].includes(saved.mode) ? saved.mode : 'light',
      theme: THEMES[saved.theme] || (saved.theme === 'custom' && isHex(saved.custom)) ? saved.theme : 'royal',
      custom: isHex(saved.custom) ? saved.custom : '#7a5c1e',
    };
  }

  let current;
  let applied = [];
  function apply() {
    const root = document.documentElement;
    const dark = current.mode === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : current.mode === 'dark';
    root.dataset.mode = dark ? 'dark' : 'light';
    applied.forEach((name) => root.style.removeProperty(name));
    const colors = current.theme === 'royal' ? {}
      : palette(current.theme === 'custom' ? current.custom : THEMES[current.theme].color, dark);
    applied = Object.keys(colors);
    applied.forEach((name) => root.style.setProperty(name, colors[name]));
    document.querySelector('meta[name=theme-color]').content = colors['--bg'] ?? (dark ? '#091022' : '#edf2f9');
  }
  function set(change) {
    current = { ...current, ...change };
    apply();
    try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* still works until the app closes */ }
  }

  globalThis.budgetTheme = { THEMES, palette, contrast, set, get: () => current };
  if (globalThis.document) {
    current = read();
    apply();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
  }
})();
