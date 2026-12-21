// 数值格式化小工具

/** 去掉多余的尾随零：10.00 → "10"，2.50 → "2.5" */
export function fmtNum(v, digits = 2) {
  if (!Number.isFinite(v)) return '—';
  return String(Number(v.toFixed(digits)));
}

const PREFIX = [
  [1e9, 'G'],
  [1e6, 'M'],
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, 'μ'],
  [1e-9, 'n'],
];

/** 带 SI 词头的数值：0.0003 A → "0.30 mA" */
export function fmtSI(v, unit = '', digits = 2) {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a === 0) return `0 ${unit}`.trim();
  for (const [f, p] of PREFIX) {
    if (a >= f) return `${fmtNum(v / f, digits)} ${p}${unit}`.trim();
  }
  return `${fmtNum(v / 1e-12, digits)} p${unit}`;
}
