import test from 'node:test';
import assert from 'node:assert/strict';
import '../theme.js';

const { palette, contrast, THEMES } = globalThis.budgetTheme;

test('text stays readable for any chosen colour, light and dark', () => {
  const colors = Object.values(THEMES).map((t) => t.color).concat('#000000', '#ffffff', '#808080');
  for (const r of ['00', '80', 'ff']) for (const g of ['00', '80', 'ff']) for (const b of ['00', '80', 'ff']) colors.push(`#${r}${g}${b}`);
  for (const color of colors) {
    for (const dark of [false, true]) {
      const p = palette(color, dark);
      for (const [front, back] of [
        ['--text', '--bg'], ['--text', '--card'], ['--text', '--soft'], ['--muted', '--bg'], ['--muted', '--card'],
        ['--brand', '--soft'], ['--brand', '--card'], ['--on-brand', '--brand'],
      ]) {
        const ratio = contrast(p[front], p[back]);
        assert.ok(ratio >= 4.5, `${color} dark=${dark} ${front} on ${back}: ${ratio.toFixed(2)}`);
      }
      for (const back of ['--hero', '--hero-2', '--toast']) assert.ok(contrast('#ffffff', p[back]) >= 4.5, `${color} ${back}`);
    }
  }
});
