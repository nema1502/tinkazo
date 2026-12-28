/**
 * Lo que mide y exige `scripts/audit-ritmos.mjs`, sin navegador: el pulso que se oye en una señal, la huella de una partitura y
 * de un audio, y si un ritmo cumple.
 */
import { createHash } from "node:crypto";
import { aDb, energiaEnBanda, pasoAlto } from "./senal.mjs";

/**
 * La sonoridad que se pide para la música y su margen, la que lleva dentro de un juego, el pico máximo, cuánto se puede correr el pulso, en golpes por minuto, y
 * cuánto más bajo que la música tiene que estar lo que cambia entre dos corridas, en decibeles. Casi siempre cambia cien decibeles
 * por debajo, y en el peor caso medido, 62. A 50 por debajo ya no se oye. La del juego es la de la música de hoy: el cuerpo de las pistas de
 * la carrera, la ruleta, el sapo y el Toborochi suena entre -28 y -31 con su ganancia (25 de diciembre de 2026).
 */
export const METAS = { lufs: -18, margen: 2, enElJuego: -29.5, picoDb: -1, pulso: 1, igual: -50, baja: [1.8, 3.2], vuelve: 0.4, calculo: 3000 };

export const huella = (x) => createHash("sha256").update(x).digest("hex").slice(0, 16);
const rms = (x, a = 0, b = x.length) => {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
};

/**
 * La huella de un audio: cuánto suena cada pulso en cada canal, entero y sin los graves, de a medio decibel. No es la de las
 * muestras una por una: Chrome suma los instrumentos en un orden que cambia de una corrida a otra, y el último decimal cambia con
 * él. Lo que cambia ahí no se oye, y esta huella no lo mira. Cuánto cambia lo mide `loQueCambia`.
 */
export function huellaDelAudio(L, R, sr, duraPulso, empieza = 0.05) {
  const de = [L, R, pasoAlto(L, sr, 800), pasoAlto(R, sr, 800)], niveles = [];
  for (let p = 0; Math.round((empieza + (p + 1) * duraPulso) * sr) <= L.length; p++) {
    const a = Math.round((empieza + p * duraPulso) * sr), b = Math.round((empieza + (p + 1) * duraPulso) * sr);
    niveles.push(de.map((x) => Math.round(aDb(rms(x, a, b)) * 2)).join(","));
  }
  return huella(niveles.join(";"));
}

/** Cuánto más bajo que la música está lo que cambia entre dos corridas, en decibeles. Iguales muestra por muestra da -240. */
export function loQueCambia([La, Ra], [Lb, Rb]) {
  const resta = (a, b) => a.map((v, i) => v - b[i]), cambia = Math.hypot(rms(resta(La, Lb)), rms(resta(Ra, Rb)));
  if (!cambia && La.length === Lb.length) return -240;
  return La.length !== Lb.length ? 0 : Math.max(-240, aDb(cambia) - aDb(Math.hypot(rms(La), rms(Ra))));
}

/** Cuánto entra de golpe en cada centésima de segundo: el dibujo de los ataques. */
export function ataques(L, R, sr, cada = 0.01) {
  const n = Math.floor(L.length / (sr * cada)), nivel = new Float64Array(n), sale = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let s = 0;
    const a = Math.round(k * sr * cada), b = Math.min(L.length, Math.round((k + 1) * sr * cada));
    for (let i = a + 1; i < b; i++) {
      // La diferencia entre muestras seguidas deja los ataques y saca los graves que se quedan sonando.
      const d = L[i] - L[i - 1] + R[i] - R[i - 1];
      s += d * d;
    }
    nivel[k] = Math.log10(1e-7 + s / Math.max(1, b - a));
  }
  // Cada ataque se reparte un poco a los costados: así dos que caen a media centésima de distancia todavía se reconocen.
  for (let k = 1; k < n; k++) for (const [d, parte] of [[-2, 0.3], [-1, 0.7], [0, 1], [1, 0.7], [2, 0.3]]) {
    if (k + d >= 0 && k + d < n) sale[k + d] += parte * Math.max(0, nivel[k] - nivel[k - 1]);
  }
  return sale;
}

/**
 * El pulso que se oye, en golpes por minuto: cada cuánto se parece la señal a sí misma, buscado alrededor del pulso de la tabla.
 * Mira a la vez a dos, cuatro y ocho compases: un pulso equivocado puede parecerse a uno solo, nunca a los tres.
 */
export function pulsoQueSeOye(L, R, sr, { pulso, pulsosPorCompas }, cada = 0.01) {
  const x = ataques(L, R, sr, cada), media = x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
  const parecido = (lag) => {
    let s = 0;
    for (let i = 0; i + lag < x.length; i++) s += (x[i] - media) * (x[i + lag] - media);
    return s / (x.length - lag);
  };
  const guardado = new Map(), en = (lag) => {
    const entero = Math.floor(lag), resto = lag - entero, de = (k) => guardado.get(k) ?? guardado.set(k, parecido(k)).get(k);
    return de(entero) * (1 - resto) + de(entero + 1) * resto;
  };
  let mejor = 0, cual = 0;
  for (let p = pulso * 0.9; p <= pulso * 1.1; p += 0.05) {
    const s = [2, 4, 8].reduce((a, c) => a + en((c * pulsosPorCompas * 60) / p / cada), 0);
    if (s > mejor) [mejor, cual] = [s, p];
  }
  return cual;
}

/* ------------------------------------------------------- cómo suena un tambor */

/** Las bandas de un golpe: qué parte de su energía hay entre 45 y 110 Hz, que es el peso, y entre 110 y 300, que es lo que sale de un celular. */
export function cuerpoDelGolpe(x, sr) {
  // Con silencio adelante, así la primera ventana no se come el ataque.
  const largo = new Float32Array(Math.max(16384, 4096 + x.length));
  largo.set(x, 2048);
  const de = (a, b) => energiaEnBanda(largo, largo, sr, a, b).enBanda;
  return { grave: de(45, 110), cuerpo: de(110, 300) };
}

/** Cuánto tarda un golpe en llegar a ocho décimos de su punto más alto, en milisegundos. */
export function ataqueMs(x, sr) {
  let pico = 0;
  for (const v of x) pico = Math.max(pico, Math.abs(v));
  return (x.findIndex((v) => Math.abs(v) >= 0.8 * pico) / sr) * 1000;
}

/** Cuánto siguen sonando las bordonas de una caja (lo que hay por encima de 1,5 kHz) hasta quedar 30 dB abajo, en milisegundos. */
export function colaDeBordonasMs(x, sr, caida = -30) {
  const y = pasoAlto(x, sr, 1500), w = Math.round(sr * 0.005), nivel = [];
  for (let i = 0; i + w <= y.length; i += w) nivel.push(rms(y, i, i + w));
  const tope = Math.max(...nivel) * 10 ** (caida / 20);
  return (nivel.findLastIndex((v) => v > tope) + 1) * 5;
}

/** Cuánto se distinguen dos golpes con el mismo volumen, en decibeles: lo que queda al restarlos, contra el golpe. Iguales da -240. */
export function loQueDistingue(a, b) {
  const n = Math.min(a.length, b.length);
  let ab = 0, bb = 0, aa = 0;
  for (let i = 0; i < n; i++) {
    ab += a[i] * b[i];
    bb += b[i] * b[i];
    aa += a[i] * a[i];
  }
  const g = ab / Math.max(1e-12, bb);
  let queda = 0;
  for (let i = 0; i < n; i++) queda += (a[i] - g * b[i]) ** 2;
  return Math.max(-240, 10 * Math.log10(queda / Math.max(1e-12, aa) + 1e-24));
}

/**
 * Cuánto le hace lugar al bombo lo que sostiene: la misma música con el hueco y sin él. `baja` es lo que cae en los 30 ms que siguen al
 * golpe y `vuelve`, lo que todavía le falta a los 150 ms, en decibeles y en la mitad de los golpes. Donde no sonaba nada no cuenta.
 */
export function huecoDelBombo(con, sin, sr, horas) {
  const medio = (v) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0, baja = [], vuelve = [];
  horas.forEach((t, i) => {
    const mide = (desde, hasta) => {
      const a = Math.round((t + desde) * sr), b = Math.round((t + hasta) * sr), s = rms(sin, a, b);
      return s > 1e-4 ? aDb(s) - aDb(rms(con, a, b)) : null;
    };
    const x = mide(0.012, 0.04), y = (horas[i + 1] ?? Infinity) > t + 0.18 ? mide(0.15, 0.175) : null;
    if (x !== null) baja.push(x);
    if (y !== null) vuelve.push(y);
  });
  return { baja: medio(baja), vuelve: medio(vuelve), golpes: baja.length };
}

/** Por qué un ritmo no pasa: una lista vacía es que pasa. `m`: lo medido en una frecuencia. */
export function problemasDelRitmo(m, metas = METAS) {
  const p = [];
  if (!(Math.abs(m.lufs - metas.lufs) <= metas.margen)) p.push(`suena a ${m.lufs.toFixed(1)} LUFS y tiene que estar en ${metas.lufs} con ${metas.margen} de margen`);
  if (m.enElJuego !== undefined && !(Math.abs(m.enElJuego - metas.enElJuego) <= metas.margen)) p.push(`dentro de un juego suena a ${m.enElJuego.toFixed(1)} LUFS y la música de hoy a ${metas.enElJuego}, con ${metas.margen} de margen`);
  if (!(m.picoDb <= metas.picoDb)) p.push(`el pico llega a ${m.picoDb.toFixed(1)} dBTP y el tope es ${metas.picoDb}`);
  if (m.recortes) p.push(`${m.recortes} muestras recortadas`);
  if (!(Math.abs(m.pulsoOido - m.pulso) <= metas.pulso)) p.push(`se oye a ${m.pulsoOido.toFixed(1)} y la tabla dice ${m.pulso}`);
  if (m.audio[0] !== m.audio[1] || !(m.cambia <= metas.igual)) p.push(`dos corridas no dan igual (${m.audio.join(" y ")}, y lo que cambia está ${m.cambia.toFixed(0)} dB bajo la música)`);
  if (m.hueco?.golpes && !(m.hueco.baja >= metas.baja[0] && m.hueco.baja <= metas.baja[1])) p.push(`cuando cae el bombo lo demás baja ${m.hueco.baja.toFixed(1)} dB y tiene que bajar entre ${metas.baja.join(" y ")}`);
  if (m.hueco?.golpes && !(Math.abs(m.hueco.vuelve) <= metas.vuelve)) p.push(`a los 150 ms del bombo lo demás sigue ${m.hueco.vuelve.toFixed(1)} dB abajo`);
  if (!m.fuentes) p.push("no dice de dónde sale");
  return p;
}

/** Los archivos de audio que hay en una lista de rutas. El motor no usa ninguno. */
export const archivosDeAudio = (rutas) => rutas.filter((r) => /\.(mp3|ogg|oga|wav|webm|weba|m4a|aac|flac|mid|midi)$/i.test(r));
