/**
 * Lleva el sonido del video a la sonoridad de las redes: lo que se mide es lo fuerte que se oye (LUFS, ITU-R BS.1770-4) y no el pico.
 * Puro: recibe los canales y los cambia.
 */

/** La sonoridad a la que llega el video, y el pico que nunca pasa. */
export const SONORIDAD = -14;
export const PICO = 0.84;

/** Un filtro de segundo orden, con sus coeficientes ya divididos por a0. */
type Filtro = readonly [b0: number, b1: number, b2: number, a1: number, a2: number];

/** Los dos filtros con que se pesa lo que oye una persona: menos grave y un poco más de agudo. */
function filtros(f: number): readonly [Filtro, Filtro] {
  const k1 = Math.tan((Math.PI * 1681.974450955533) / f), q1 = 0.7071752369554196, vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416, a = 1 + k1 / q1 + k1 * k1;
  const k2 = Math.tan((Math.PI * 38.13547087602444) / f), q2 = 0.5003270373238773, b = 1 + k2 / q2 + k2 * k2;
  return [
    [(vh + (vb * k1) / q1 + k1 * k1) / a, (2 * (k1 * k1 - vh)) / a, (vh - (vb * k1) / q1 + k1 * k1) / a, (2 * (k1 * k1 - 1)) / a, (1 - k1 / q1 + k1 * k1) / a],
    [1, -2, 1, (2 * (k2 * k2 - 1)) / b, (1 - k2 / q2 + k2 * k2) / b],
  ];
}

/** La fuerza de cada tramo de 400 milisegundos, uno cada 100. */
function tramos(canales: readonly Float32Array[], f: number): number[] {
  const paso = Math.round(f / 10), largo = canales[0]?.length ?? 0, cuantos = Math.floor(largo / paso), porPaso = new Float64Array(cuantos);
  for (const x of canales) {
    const [[a0, a1, a2, a3, a4], [b0, b1, b2, b3, b4]] = filtros(f);
    let u1 = 0, u2 = 0, v1 = 0, v2 = 0;
    for (let i = 0; i < cuantos * paso; i++) {
      const q = x[i] as number, u = a0 * q + u1, v = b0 * u + v1;
      u1 = a1 * q - a3 * u + u2;
      u2 = a2 * q - a4 * u;
      v1 = b1 * u - b3 * v + v2;
      v2 = b2 * u - b4 * v;
      porPaso[(i / paso) | 0] = (porPaso[(i / paso) | 0] as number) + v * v;
    }
  }
  return Array.from({ length: Math.max(0, cuantos - 3) }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + (porPaso[i + k] as number), 0) / (4 * paso));
}

const enLufs = (fuerza: number): number => -0.691 + 10 * Math.log10(Math.max(1e-12, fuerza));

/** La sonoridad de todo, sin contar el silencio. */
export function sonoridad(canales: readonly Float32Array[], f: number): number {
  const t = tramos(canales, f).filter((x) => enLufs(x) > -70), media = (x: readonly number[]): number => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
  if (!t.length) return -Infinity;
  const puerta = enLufs(media(t)) - 10;
  return enLufs(media(t.filter((x) => enLufs(x) > puerta)));
}

/** Baja lo que se pasa de `techo` antes de que llegue, y vuelve de a poco: sin recortar. */
export function limitar(canales: readonly Float32Array[], f: number, techo: number): void {
  const B = 64, largo = canales[0]?.length ?? 0, n = Math.ceil(largo / B), hace = new Float32Array(n + 1).fill(1), vuelve = Math.exp(-B / (0.09 * f));
  for (let k = 0; k < n; k++) {
    let pico = 0;
    for (const x of canales) for (let i = k * B; i < Math.min(largo, (k + 1) * B); i++) pico = Math.max(pico, Math.abs(x[i] as number));
    hace[k] = pico > techo ? techo / pico : 1;
  }
  // Mira tres milisegundos para adelante y suelta despacio.
  const mira = Math.max(1, Math.round((0.003 * f) / B)), baja = new Float32Array(n + 1);
  let va = 1;
  for (let k = 0; k <= n; k++) {
    let m = 1;
    for (let j = Math.max(0, k - 1); j <= Math.min(n, k + mira); j++) m = Math.min(m, hace[j] as number);
    va = Math.min(m, 1 - (1 - va) * vuelve);
    baja[k] = va;
  }
  for (const x of canales) for (let i = 0; i < largo; i++) {
    const k = (i / B) | 0, r = (i % B) / B;
    x[i] = Math.max(-techo, Math.min(techo, (x[i] as number) * ((baja[k] as number) * (1 - r) + (baja[k + 1] as number) * r)));
  }
}

/** Sube o baja todo hasta la sonoridad de las redes, sin que ningún pico pase del techo. */
export function nivelar(canales: readonly Float32Array[], f: number, objetivo = SONORIDAD, techo = PICO): void {
  // Al limitar se pierde un poco: se vuelve a medir y a subir.
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    const falta = objetivo - sonoridad(canales, f);
    if (!Number.isFinite(falta) || Math.abs(falta) < 0.2) return;
    const g = 10 ** (Math.min(24, falta) / 20);
    for (const x of canales) for (let i = 0; i < x.length; i++) x[i] = (x[i] as number) * g;
    limitar(canales, f, techo);
  }
}
