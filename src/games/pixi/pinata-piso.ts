/**
 * Dónde va cada nombre en el piso de una pantalla parada, con mucha gente (sin Pixi ni DOM). Son renglones de tres columnas que se llenan desde abajo. Cuando uno
 * se va, los de arriba bajan deslizándose a su lugar: nunca queda un hueco en el medio ni un nombre suelto arriba.
 *
 * Nadie se cruza con nadie: los que arrancan juntos van en la misma dirección y conservan su orden, y nadie entra a un lugar por donde otro todavía está pasando.
 * Primero bajan todos los que pueden. Si queda un hueco que nadie tiene justo encima, los de esos dos renglones se corren al costado lo justo para que alguno baje.
 */
import { suave } from "./pinata-ronda";

/** Cuánto tarda cada paso, en segundos. */
export const BAJA = 0.25;
/** Cuántas columnas tiene un renglón. */
const COLUMNAS = 3;

/** Un nombre en el piso: en qué renglón está (0 es el de más abajo), desde qué columna y cuántas ocupa. Y de dónde viene, si se está moviendo desde la hora `desde`. */
export interface EnElPiso { id: number; ancho: number; fila: number; columna: number; deFila: number; deColumna: number; desde: number }
/** Si un lugar del piso no sirve: lo tapa la ficha grande de alguien. */
export type Tapada = (fila: number, columna: number) => boolean;

const seMueve = (q: EnElPiso, t: number): boolean => t < q.desde + BAJA;
/** Por dónde va un nombre a la hora `t`, en renglones y columnas. */
export function porDondeVa(q: EnElPiso, t: number): { fila: number; columna: number } {
  const k = suave(t, q.desde, q.desde + BAJA);
  return { fila: q.deFila + (q.fila - q.deFila) * k, columna: q.deColumna + (q.columna - q.deColumna) * k };
}
/** Si alguien ocupa un lugar, o lo está dejando, o está por pasar por ahí. */
const ocupada = (piso: readonly EnElPiso[], t: number): Tapada => (fila, columna) => piso.some((q) => {
  const [f, c] = seMueve(q, t) ? [q.deFila, q.deColumna] : [q.fila, q.columna];
  return fila >= Math.min(f, q.fila) && fila <= Math.max(f, q.fila) && columna >= Math.min(c, q.columna) && columna < Math.max(c, q.columna) + q.ancho;
});
const libre = (fila: number, columna: number, ancho: number, ...no: Tapada[]): boolean => {
  for (let c = columna; c < columna + ancho; c++) if (no.some((x) => x(fila, c))) return false;
  return true;
};

/** Cuántos lugares del piso están libres y sirven. */
export function libresEnElPiso(piso: readonly EnElPiso[], filas: number, t: number, tapada: Tapada = () => false): number {
  const ya = ocupada(piso, t);
  return Array.from({ length: filas * COLUMNAS }, (_, l) => libre(Math.floor(l / COLUMNAS), l % COLUMNAS, 1, ya, tapada)).filter(Boolean).length;
}

/** Suma un nombre en el lugar libre de más abajo, al lado de otro si ya hay. Devuelve si entró. */
export function sumarAlPiso(piso: EnElPiso[], filas: number, id: number, ancho: number, t: number, tapada: Tapada = () => false): boolean {
  const ya = ocupada(piso, t);
  for (let fila = 0; fila < filas; fila++) {
    const van = [0, 1, 2].filter((c) => c + ancho <= COLUMNAS && libre(fila, c, ancho, ya, tapada));
    if (!van.length) continue;
    // Con uno solo en una punta, al lado, y no en la otra.
    const solo = [0, 1, 2].filter((c) => ya(fila, c)), columna = (solo.length === 1 && solo[0] !== 1 ? van.find((c) => c === 1) : undefined) ?? (van[0] as number);
    piso.push({ id, ancho, fila, columna, deFila: fila, deColumna: columna, desde: -1 });
    return true;
  }
  return false;
}

/** Arranca lo que haga falta para que los renglones queden llenos desde abajo. `quieto`: a quién no se lo mueve ahora. */
export function acomodarElPiso(piso: readonly EnElPiso[], filas: number, t: number, quieto: (id: number) => boolean, tapada: Tapada = () => false): void {
  const andan = piso.filter((q) => seMueve(q, t)), porDondeVan = ocupada(andan, t), paran = piso.filter((q) => !seMueve(q, t));
  const mover = (q: EnElPiso, fila: number, columna: number): void => void Object.assign(q, { deFila: q.fila, deColumna: q.columna, fila, columna, desde: t });
  // Bajan todos los que tienen lugar debajo. Cada uno hasta donde quedó el de abajo.
  const van: EnElPiso[] = [], puesta = (fila: number, columna: number): boolean => van.some((q) => q.fila === fila && columna >= q.columna && columna < q.columna + q.ancho);
  let bajo = false;
  for (const q of [...paran].sort((a, b) => a.fila - b.fila)) {
    let fila = q.fila;
    if (!quieto(q.id)) while (fila > 0 && libre(fila - 1, q.columna, q.ancho, puesta, porDondeVan, tapada)) fila--;
    if (fila < q.fila) {
      mover(q, fila, q.columna);
      bajo = true;
    }
    van.push(q);
  }
  if (bajo) return;
  // Nadie tiene un hueco justo debajo. En cada par de renglones, lo que menos hay que correr para que alguno baje en el paso que viene.
  const renglones = Array.from({ length: filas }, (_, f) => paran.filter((q) => q.fila === f).sort((a, b) => a.columna - b.columna));
  /** Todas las formas de repartir un renglón sin cambiar el orden ni mover a quien se queda quieto. */
  const formas = (fila: number, de: readonly EnElPiso[], desde = 0): number[][] => {
    const [q, ...resto] = de, out: number[][] = [];
    if (!q) return [[]];
    for (let c = desde; c + q.ancho <= COLUMNAS; c++) if (c === q.columna || (!quieto(q.id) && libre(fila, c, q.ancho, tapada))) for (const r of formas(fila, resto, c + q.ancho)) out.push([c, ...r]);
    return out;
  };
  // Donde alguien se está moviendo se espera a que llegue.
  const listos = new Set(renglones.flatMap((_, f) => (libre(f, 0, COLUMNAS, porDondeVan) ? [] : [f])));
  for (let f = 1; f < filas; f++) {
    const abajo = renglones[f - 1] as EnElPiso[], arriba = renglones[f] as EnElPiso[];
    if (listos.has(f - 1) || listos.has(f) || !arriba.length || abajo.reduce((s, q) => s + q.ancho, 0) >= COLUMNAS) continue;
    let mejor: [number[], number[]] | null = null, costo = Infinity;
    for (const a of formas(f - 1, abajo)) for (const b of formas(f, arriba)) {
      // Mejor mover a pocos y, si da lo mismo, a los de arriba.
      const corridos = (de: readonly EnElPiso[], a: readonly number[], uno: number): number => de.reduce((s, q, i) => s + (q.columna === a[i] ? 0 : uno + 0.1 * Math.abs(q.columna - (a[i] as number))), 0), c = corridos(abajo, a, 1.05) + corridos(arriba, b, 1);
      if (c <= 0 || c >= costo) continue;
      const enEse: Tapada = (_, columna) => abajo.some((q, i) => columna >= (a[i] as number) && columna < (a[i] as number) + q.ancho);
      if (arriba.some((q, i) => !quieto(q.id) && libre(f - 1, b[i] as number, q.ancho, enEse, tapada))) [mejor, costo] = [[a, b], c];
    }
    const [a, b] = mejor ?? [];
    if (!a || !b) continue;
    for (const [de, van] of [[abajo, a], [arriba, b]] as const) de.forEach((q, i) => { if (q.columna !== van[i]) mover(q, q.fila, van[i] as number); });
    listos.add(f - 1).add(f);
  }
  // Y el que quedó a medias, sin hueco en el medio.
  for (const [f, de] of renglones.entries()) {
    const [a, b] = de;
    if (listos.has(f) || de.length !== 2 || !a || !b || a.columna + a.ancho >= b.columna || tapada(f, 1)) continue;
    const q = [b, a].find((x) => !quieto(x.id));
    if (q) mover(q, f, 1);
  }
}
