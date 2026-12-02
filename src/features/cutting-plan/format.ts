// Measurements: inches rounded to the nearest 1/8, with cm in brackets.

function fraction(eighths: number): string {
  const whole = Math.floor(eighths / 8);
  let n = eighths % 8;
  let d = 8;
  while (n > 0 && n % 2 === 0) {
    n /= 2;
    d /= 2;
  }
  if (n === 0) return String(whole);
  return whole > 0 ? `${whole} ${n}/${d}` : `${n}/${d}`;
}

/** "9 1/8 in (23.2 cm)" */
export function len(cm: number): string {
  const eighths = Math.round((Math.max(0, cm) / 2.54) * 8);
  return `${fraction(eighths)} in (${Math.max(0, cm).toFixed(1)} cm)`;
}

/** "9 1/8 in" */
export function sz(cm: number): string {
  return `${fraction(Math.round((Math.max(0, cm) / 2.54) * 8))} in`;
}

/** Whole or fractional inches with no unit, for ruler labels: "4", "8". */
export function inchNumber(cm: number): string {
  return fraction(Math.round((Math.max(0, cm) / 2.54) * 8));
}
