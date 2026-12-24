import { cabezasEn, entradaVacia, type EnLaPantalla, type Noche } from "../tres/guajojo-3d-mapa";
import { llenarEntrada } from "./guajojo-entrada";
import { enPieEn, xDe, type Ciclo, type Datos } from "./guajojo-plan";
import { SE_LEE, callanTras, horaSinSalidas, salidaEn, sinSalidas } from "./guajojo-salida";

/**
 * Qué nombres se muestran mientras se juega, para que a cada persona se le lea el suyo y ninguno le tape la cara a otra. Puro: se
 * prueba en Node.
 *
 * Al llegar cada quien ya leyó el suyo, de a ocho. Durante la noche las fichas se turnan entre quienes siguen en vela, y una ficha es
 * más ancha que dos personas: con mucha gente en el agua, la de adelante taparía la cara de quien está atrás. Por eso en cada turno
 * salen los que tienen dónde ponerse, primero quien hace más que no ve el suyo. Y mientras a alguien no le haya tocado, uno de esos
 * sale igual, donde menos tape.
 *
 * Quién sigue en cada turno sale del plan y de la forma de la pantalla: el mismo sorteo muestra los mismos nombres en cualquier
 * aparato de esa forma, aunque un cuadro llegue tarde o se cambie el tamaño en el medio.
 */
export interface Recuadro {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
/**
 * Si los nombres se apartan de la cara del ave. Mientras está en su rama, sí. Desde que amanece va volando y pasa por toda la pantalla: el
 * nombre de quien quedó en vela se queda sobre su cabeza, o sobre su pluma, y nada lo empuja lejos.
 */
export const elAveSeTapa = (fase: string, coronado: boolean): boolean => !coronado && fase !== "amanecer";
/** El nombre de una persona, y cuánto va corrido desde arriba de su cabeza, en píxeles: hacia un costado, y hacia abajo. */
export interface Puesta {
  readonly i: number;
  readonly corre: number;
  readonly baja: number;
}
/** Cómo está la escena cuando empieza un turno. Las caras, en el orden de las personas: null si no se ve. */
export interface Turno {
  readonly vivos: readonly number[];
  readonly caras: readonly (Recuadro | null)[];
  /** La ficha de alguien justo arriba de su cabeza. */
  readonly ficha: (i: number) => Recuadro | null;
  /** Cuánto hay que bajarla para que quede a sus pies. */
  readonly alPie: (i: number) => number;
  /** Lo que ningún nombre tapa: el ave y el contador. */
  readonly vedas: readonly Recuadro[];
  readonly ancho: number;
  /** Hasta dónde se puede bajar. */
  readonly piso: number;
}

/** Lo que dura un turno, en segundos. */
export const DURA_TURNO = 0.9;
/** Con mucha gente, un poco menos: así, con los ratos en que se callan, a tantas personas como antes les toca ver el suyo. */
const CON_MUCHOS = 0.75;
/** Cuánto de una cara puede rozar una ficha. */
const ROCE = 0.15;
/** Cuánto se puede correr una ficha hacia un costado, en lo que mide de ancho: siempre queda pegada a su dueño. */
const CORRE = [0, -0.2, 0.2, -0.38, 0.38] as const;

const encima = (a: Recuadro, b: Recuadro): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * De `orden`, hasta `tope` nombres. De quienes todavía no vieron el suyo (`faltan`), uno sale siempre: el que menos tapa. Los demás
 * salen si no tapan a nadie.
 */
export function nombresDelTurno(orden: readonly number[], faltan: readonly number[], tope: number, { caras, ficha, alPie, vedas, ancho, piso }: Omit<Turno, "vivos">): Puesta[] {
  const puestas: { i: number; r: Recuadro; f: Recuadro }[] = [];
  const lugar = (i: number, f: Recuadro): { r: Recuadro; tapa: number } => {
    let mejor = { r: f, tapa: Infinity };
    // Primero arriba de la cabeza. Si ahí tapa a quien está atrás, a los pies: adelante suele haber agua.
    for (const baja of [0, alPie(i)]) for (const c of CORRE) {
      if (mejor.tapa === 0 || (baja && f.y + baja + f.h > piso)) break;
      const r = { ...f, x: Math.max(0, Math.min(ancho - f.w, f.x + c * f.w)), y: f.y + baja };
      let tapa = 0;
      caras.forEach((o, j) => {
        const roce = o && j !== i ? encima(r, o) / (o.w * o.h) : 0;
        if (roce > ROCE) tapa += roce;
      });
      for (const v of vedas) tapa += 9 * (encima(r, v) / (r.w * r.h));
      for (const p of puestas) if (encima(r, p.r) > 0) tapa += 99;
      if (tapa < mejor.tapa - 1e-9) mejor = { r, tapa };
    }
    return mejor;
  };
  let fija: { i: number; f: Recuadro; r: Recuadro; tapa: number } | null = null;
  for (const i of faltan) {
    const f = ficha(i), l = f && lugar(i, f);
    if (f && l && (!fija || l.tapa < fija.tapa - 1e-9)) fija = { i, f, ...l };
  }
  if (fija) puestas.push(fija);
  for (const i of orden) {
    if (puestas.length >= tope) break;
    const f = i === fija?.i ? null : ficha(i), l = f && lugar(i, f);
    if (f && l?.tapa === 0) puestas.push({ i, f, r: l.r });
  }
  return puestas.map(({ i, r, f }) => ({ i, corre: r.x - f.x, baja: r.y - f.y }));
}

/** Los turnos de una noche, desde el primero: cada uno depende solo de los anteriores, y no de cuáles se llegaron a dibujar. */
export class TurnosDeNombres {
  private readonly hechos: Puesta[][] = [];
  private readonly ultimaVez = new Map<number, number>();
  constructor(private readonly primero: number, private readonly tope: number, private readonly ver: (turno: number) => Turno) {}
  en(turno: number): readonly Puesta[] {
    for (let k = this.hechos.length; k <= turno - this.primero; k++) {
      const v = this.ver(this.primero + k), hace = (i: number): number => this.ultimaVez.get(i) ?? -1, orden = [...v.vivos].sort((a, b) => hace(a) - hace(b) || a - b);
      const van = nombresDelTurno(orden, orden.filter((i) => hace(i) < 0), this.tope, v);
      for (const p of van) this.ultimaVez.set(p.i, k);
      this.hechos.push(van);
    }
    return this.hechos[Math.max(0, turno - this.primero)] ?? [];
  }
}

/**
 * Los nombres de la noche cuando no se mira a quién tapa cada uno: con mucha gente, o en el dibujo de respaldo. Hasta `tope` por turno,
 * primero quien hace más que no ve el suyo. El turno corre solo mientras se leen: si alguien sale en el medio, sigue después. Con el turno
 * por el lugar en la fila, que cambia con cada salida, a muchos les tocaba dos veces y a otros ninguna.
 */
export function turnosDeMuchos(d: Datos, tope: number): (t: number) => readonly number[] {
  const empieza = (d.ciclos[0] as Ciclo).t0, lee = callanTras(d.n), dura = lee < SE_LEE ? CON_MUCHOS : DURA_TURNO, hechos: number[][] = [], ultimaVez = new Map<number, number>();
  return (t) => {
    const cual = Math.max(0, Math.floor((sinSalidas(d, t, lee) - empieza) / dura + 1e-9));
    for (let k = hechos.length; k <= cual; k++) {
      const hace = (i: number): number => ultimaVez.get(i) ?? -1;
      const van = enPieEn(d, horaSinSalidas(d, empieza + k * dura, lee)).sort((a, b) => hace(a) - hace(b) || a - b).slice(0, tope);
      for (const i of van) ultimaVez.set(i, k);
      hechos.push(van);
    }
    return hechos[cual]!;
  };
}

/** La pantalla donde van: su tamaño, la unidad de las letras, y el lugar del contador. */
export interface PantallaDeNombres {
  readonly w: number;
  readonly h: number;
  readonly u: number;
  readonly tope: number;
  /** Hasta dónde llega lo que no tapa la barra de abajo. */
  readonly piso: number;
  readonly contador: Recuadro;
}
/** La cabeza del ave en la pantalla: ahí no va ningún nombre ni ninguna palabra. */
export const cajaDeCabezaDelAve = (q: EnLaPantalla): Recuadro => ({ x: q.x - q.alto * 0.78, y: q.y, w: q.alto * 1.56, h: q.alto });
/** Dónde cae la cara de una persona: arriba si está parada, y más abajo si duerme. */
export const cajaDeCara = (q: EnLaPantalla, enVela: boolean): Recuadro =>
  enVela ? { x: q.x - 0.2 * q.alto, y: q.y + 0.2 * q.alto, w: 0.4 * q.alto, h: 0.34 * q.alto } : { x: q.x - 0.3 * q.alto, y: q.y + 0.35 * q.alto, w: 0.6 * q.alto, h: 0.5 * q.alto };

/** Los turnos de esta noche en esta pantalla, con cada quien en la hoja donde lo puso el 3D. */
export function turnosDeLaNoche(d: Datos, noche: Noche, cortos: readonly string[], p: PantallaDeNombres): TurnosDeNombres {
  const e = entradaVacia(d.n, [], [], d.ciclos.length);
  return new TurnosDeNombres(Math.floor((d.ciclos[0] as Ciclo).t0 / DURA_TURNO), p.tope, (turno) => {
    const t = turno * DURA_TURNO, siguen = new Set(enPieEn(d, t));
    // Mientras alguien se duerme se lee su nombre y ninguno más: ese turno no le toca a nadie, si no se llegaría a leer medio segundo.
    const seLee = [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85].filter((u) => !salidaEn(d, t + u)).length / 10, vivos = seLee >= 0.5 ? [...siguen] : [];
    llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
    const { gente, ave } = cabezasEn(e, noche, p.w, p.h);
    return {
      vivos, ancho: p.w, piso: p.piso, alPie: (i) => (gente[i]?.alto ?? 0) + 44 * p.u, caras: gente.map((q, i) => q && cajaDeCara(q, siguen.has(i))), vedas: ave ? [cajaDeCabezaDelAve(ave), p.contador] : [p.contador],
      ficha: (i) => {
        // La letra del estadio, con la carita al lado.
        const q = gente[i], w = (11 * (cortos[i]?.length ?? 0) + 66) * p.u, h = 42 * p.u;
        return q ? { x: q.x - w / 2, y: q.y - h, w, h } : null;
      },
    };
  });
}
