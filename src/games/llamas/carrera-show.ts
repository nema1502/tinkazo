import { sembrar } from "../pixi/kit/azar";
import { planoSobre } from "../pixi/kit/director";
import { PRIORIDAD, PROTECCION, crearGuion } from "../pixi/kit/guion";
import type { Caja, Contexto, FocoPunto, Kit, LineaGuion, Momentos, Plan, Respuestas, TipoPaso, Toma, Vista, Zona } from "../pixi/kit/tipos";
import { crearOrden, type Orden } from "./carrera-orden";
import { nombresDelJuego } from "../nombres";
import { DUR_FINAL, FIJOS, FINALISTAS, PELOTON_MAX, RECTA, SENUELOS, TARJETA, T_NOMBRES, T_VUELO, alfabetico, barajar } from "./carrera-base";
import { CIERRE_TRAMO, ESP_MIN, armarTiempos, duracionGrupo, type Terreno, type Tiempos, type Tramo } from "./carrera-tiempos";
import { ENTRE_FINAL, LLEGADA_TARDE, MARCA_PORTON, armarTandas, grupoDeTandas, tandasPara, type Tanda } from "./carrera-tandas";
import { duracionNominal, grupoDe, normalDe, tSalidaDe } from "./carrera-duracion";

export { DUR_FINAL, FIJOS, FINALISTAS, PELOTON_MAX, RECTA, TARJETA, T_NOMBRES, T_VUELO, alfabetico, duracionNominal, grupoDe, normalDe, tSalidaDe };
import { planRace, type Plan as PlanFinal } from "./plan";
import { RITMO_DEL_GRUPO } from "./carrera-forma";
import { carrilesDe, planRecta } from "./carrera-recta";
import { conCierre } from "./carrera-cierre";
import { qDeSegundos, segundosDeQ } from "./carrera-ritmo";
import { conObstaculos, finDelEfecto, VUELO_ESCUPIDA } from "./carrera-obstaculos";
import { conTopeDeAceleracion } from "./carrera-tope";
import { conLlegadaPareja } from "./carrera-llegada-pareja";
import { horasDeLaFoto, type HorasDeLaFoto } from "./foto-de-llegada";
import { AVISO, CARRIL_ANTES, CARRIL_DURA, CUERPO, PUESTOS_AL_90, RASTRO, conMarcha, momentosCiegos, type Causa } from "./carrera-marcha";
import { programarFinal, sonarEchada, sonarObstaculo, sonarPaso } from "../../sonidos/carrera-ganchos";
import { decisivo as momentoDecisivo, primeraQueDejaSoloPremiados } from "../pixi/decisivo";

/**
 * El show de la carrera, puro: la salida, el grupo que se va echando, la recta
 * final y lo que dice el relator, todo en función de la hora.
 *
 * Es una sola carrera, de izquierda a derecha, hacia la meta:
 *
 * 1. **El vuelo** (3 s): la cámara va de la meta a la salida, y se ve el camino.
 * 2. **Los nombres** (3 s): todos, enteros y en orden alfabético, en el corral.
 * 3. **La salida**: el grupo corre, la punta cambia de dueña y de a una se van
 *    echando (`carrera-tiempos.ts`, `carrera-orden.ts`). Un terreno cada tramo.
 * 4. **La recta**: quedan las ocho de la final, que entran sin frenar en el
 *    orden de `planRace` y corren en carriles hasta la meta.
 *
 * Nada de esto decide quién gana: la final la sortea `planRace` (la historia
 * del director de emoción) y el grupo no mira a nadie (`carrera-orden.ts`).
 */

/** Cuánto se mueve el frente del grupo en cada terreno, en anchos de pantalla por segundo. */
export const VELOCIDAD: Record<Terreno, number> = { cuesta: 0.085, barro: 0.07, piedras: 0.095, viento: 0.105 };
/** Desde qué fracción de la cinta la meta entra entera en el plano. */
export const META_ENTERA = 0.8;
/** Desde qué fracción de la final se mira a las de adelante. */
const TENSION = 0.55;
/** Cuánto de la cinta ocupan las tandas, si las hay: el primer tramo. */
const CINTA_TANDAS = 0.14;

const suave = (v: number): number => {
  const x = Math.max(0, Math.min(1, v));
  return x * x * (3 - 2 * x);
};

/* ------------------------------------------------------------------ el plan */

export type FaseCarrera = "vuelo" | "nombres" | "tandas" | "grupo" | "recta" | "fin";

export interface Segmento {
  tipo: "tandas" | "tramo" | "recta";
  terreno?: Terreno;
  /** Dónde empieza y dónde termina en la cinta, de 0 a 1. */
  f0: number;
  f1: number;
}

export interface Suceso {
  desde: number;
  tipo: TipoPaso;
  quien?: number;
}

/** Lo que la escena le pide a la cámara: es lo único que el show no sabe de la pantalla. */
export interface EscenaCarrera {
  vistaPresentacion(t: number): Vista;
  vistaGrupo(t: number): Vista;
  cajaCarriles(t: number): Caja;
  cajasDelFrente(t: number): Caja[];
  caja(t: number): Caja | null;
  /** Donde se ve la carrera: debajo del marcador y de la cinta, encima del relator. */
  zona(): Zona;
  meta(): Caja;
  foco(): FocoPunto;
  protegida(): { caja: Caja; zona: Zona } | null;
  /** Dónde cae en la pantalla quien va adelante (para la prueba del niño; `null` si no se ve). */
  puntoDelFrente(t: number): { x: number; y: number } | null;
}

/** Desde cuántos segundos antes de la meta la cinta de arriba deja de señalar a quien va adelante. */
export const CINTA_SIN_SENALAR = 3;

/** Lo mínimo que se queda la marca de quien va adelante (el aro, la borla, la ficha amarilla y la cara de la cinta) en una misma llama, en segundos. */
export const MARCA_MIN = 1.5;
/**
 * Cuánto le tiene que sacar la nueva puntera a la que lleva la marca, en cuerpos, para que la marca pase: así el cambio ya se ve en la
 * pantalla (adelante en el cuadro, en 2D y en 3D) y no es una diferencia que solo sabe el plan.
 */
export const MARCA_VENTAJA = 0.5;

export interface Datos {
  /** La carrera nueva (`?carrera=nueva`): distancia de verdad, carriles fijos y la recta intercambiable. */
  nueva: boolean;
  n: number;
  names: string[];
  cortos: string[];
  final: PlanFinal;
  /** Los índices de las ocho de la final, por carril. */
  lanes: number[];
  /** La semilla de la lista de rocas y matas (`carrera-rocas.ts`): un sorteo propio, que no mueve ningún otro. */
  semillaRocas: number;
  /** La semilla del reparto de las filas del grupo según el carril (`carrera-filas.ts`): un sorteo propio, que no mueve ningún otro. */
  semillaFilas: number;
  /** Las que salen del corral, en el orden de la fila de salida. */
  gente: number[];
  tiempos: Tiempos;
  orden: Orden;
  tVuelo: number;
  tNombres: number;
  tSalida: number;
  tAbre: number;
  /** Cuándo empiezan las finalistas a pasar de su fila del grupo a su carril (dura `CARRIL_DURA`). */
  tCarriles: number;
  tCrown: number;
  tramos: Tramo[];
  /** Avance del frente en anchos de pantalla desde la salida. */
  dist(t: number): number;
  distAbre: number;
  /** Lo que mide el camino de la salida a la meta, en anchos de pantalla. */
  total: number;
  /** La fracción de la recta final que se corrió en `t` (0 a 1), con la cámara lenta de la foto. */
  q(t: number): number;
  /** El momento de la recta en que pasa la fracción `q`. */
  tDeQ(q: number): number;
  /** La fracción de la cinta en que va el frente en `t`. */
  frac(t: number): number;
  cinta: Segmento[];
  /** Cuándo la meta entra entera en el plano. */
  t80: number;
  /** La primera en `t` (índice en la lista). */
  lider(t: number): number;
  /**
   * Quién lleva la ficha amarilla y la manta. En la de siempre, la marca (`marcas`): pasa a la nueva puntera cuando ya se la ve adelante
   * (`MARCA_VENTAJA`), no antes de `MARCA_MIN` segundos y nunca mientras se lee una línea que nombra a otra como puntera. En la carrera nueva,
   * la última que llevó la punta al menos 1,4 s seguidos: cuando dos se pasan y se repasan (el acordeón), la manta no parpadea. La raya sigue
   * al hocico más adelantado.
   */
  duena(t: number): number;
  /** En la de siempre, cuándo pasa la marca a cada una, desde la salida hasta tres segundos antes de la meta (la primera es la de la salida). Vacío en la nueva. */
  marcas: { t: number; quien: number }[];
  /** Las que siguen en el grupo en `t`, de la primera a la última. */
  vivas(t: number): number[];
  campeona: number;
  /** Quienes ganan, en el orden de los premios: la primera es `campeona`. Con un solo premio, ella sola. */
  premiadas: readonly number[];
  /** Las horas de la foto de llegada: a qué hora se enciende cada una de `premiadas` y cuándo cae el golpe. */
  horasFoto: HorasDeLaFoto;
  fase(t: number): FaseCarrera;
  sucesos: Suceso[];
  cambiosDePunta: { t: number; quien: number }[];
  /** Las tandas, si hay más de 30 (vacío si no). */
  tandas: Tanda[];
  /** La tanda que corre en `t` (-1 si no hay, o si todavía no empezó o ya terminaron). */
  tanda(t: number): number;
  /**
   * Cuánto señala la cinta de arriba a quien va adelante en `t` (de 1 a 0): hasta tres segundos antes de la meta lleva la cara de la primera; desde ahí no
   * señala a nadie (queda el aro amarillo con el avance), porque en los últimos tres segundos la primera no es la ganadora más veces de las que toca.
   */
  cursor(t: number): number;
  /** Los motivos a la vista de todo lo que pasa del tope de velocidad (`carrera-marcha.ts`): los piques de la punta, las echadas y los obstáculos. */
  causas: Causa[];
  /** Cuándo el relator dice quién va adelante (un cambio de punta o, si no entró ninguno en un tramo, quien va primero). */
  lineasAdelante: number[];
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Cuántos segundos antes del hecho dice el relator cada obstáculo: las piedras con la piedra en el aire, la valla si cabe, el remolino cuando entra. */
export const AVISO_PIEDRAS = 0.8;
export const AVISO_VALLA = 1.2;
export const AVISO_REMOLINO = 1.0;

/** Las posturas de los momentos de la historia (`plan.ts`): el tropiezo, la plantada, el pique y la escupida, de quien escupe y de quien la recibe. */
const POSTURAS_HISTORIA = new Set(["tropiezo", "plantada", "pique", "escupida", "escupido"]);
/**
 * La recta de siempre sin las posturas de la historia. Los momentos los escribe el director alrededor de la ganadora: la escupida, la plantada y
 * el pique nunca le tocan, y el tropiezo le toca el doble de lo parejo. Si se vieran, delatarían. Siguen actuando en la marcha (`conMarcha`), que
 * no cambia: se ven como cambios de ritmo de una carrera. Lo que se ve como incidente sale de los obstáculos, que son ciegos.
 */
function sinMomentos(plan: PlanFinal): PlanFinal {
  return {
    ...plan,
    beatOf: (k, q) => {
      const m = plan.beatOf(k, q);
      return m && POSTURAS_HISTORIA.has(m.kind) ? null : m;
    },
  };
}

/**
 * Con los señuelos (`SENUELOS`): las posturas que se ven son las de los momentos que actúan en la marcha pareja (`InfoMarcha.momentos`), que
 * le tocan a cualquiera. Las de la historia del director siguen ocultas. Cuánto dura cada postura, lo mismo que en `planRace`.
 */
function conMomentosCiegos(plan: PlanFinal): PlanFinal {
  const ms = plan.marcha?.momentos ?? [];
  return {
    ...plan,
    beatOf: (k, q) => {
      for (const b of ms) {
        const dura = b.kind === "plantada" ? 0.075 : b.kind === "pique" ? 0.09 : b.kind === "escupida" ? 0.05 : 0.035;
        if ((b.actor === k || b.target === k) && q >= b.at && q < b.at + dura) return { kind: b.target === k && b.actor !== k ? "escupido" : b.kind, p: (q - b.at) / dura };
      }
      const m = plan.beatOf(k, q);
      return m && POSTURAS_HISTORIA.has(m.kind) ? null : m;
    },
  };
}

/** La recta de la carrera nueva: los carriles con el azar de la ronda y el camino con el suyo, aparte del grupo y de la ganadora. */
function rectaNueva(ctx: Contexto, campeona: number): PlanFinal {
  const lanes = carrilesDe(ctx.nombres, campeona, ctx.rng, ctx.ganadores.slice(1));
  return planRecta(lanes, lanes.indexOf(campeona), sembrar(Math.floor(ctx.azar("carrera:recta") * 4294967296)));
}

export interface OpcionesCarrera {
  /** La carrera nueva, detrás de `?carrera=nueva`. Sin ella, la de siempre. */
  nueva?: boolean;
  /** La marcha pareja en la carrera de siempre (`SENUELOS`, que es lo que vale si no se dice). Las pruebas la piden apagada para comparar con la de antes. */
  senuelos?: boolean;
}

/**
 * La recta de la final, por capas: el plan base (`sinObstaculos`), la marcha (`marchada`), los obstáculos sobre la marcha (`conObs`) y el plan final,
 * con el tope de aceleración sobre la suma (`final`). Usa `ctx.rng` (el plan base de la de siempre), así que va primero. Las pruebas comparan `final`
 * contra la marcha con el mismo tope y sin obstáculos para medir dónde termina de verdad cada efecto.
 */
/**
 * Si con `n` personas las finalistas pasan a sus carriles tarde: con tandas y nadie más en el grupo, la recta se abre en la salida y las finalistas
 * pasan a sus carriles hasta pasada la mitad de la recta (`t0Carriles` en `planCarrera`). Varias van por la misma fila, así que antes de C3 no
 * caen piedras (`PIEDRAS_TARDE_DESDE` en `carrera-obstaculos.ts`). Depende solo de cuántas son.
 */
export function carrilesTardePara(n: number): boolean {
  return tandasPara(n) > 0 && grupoDeTandas(n) <= FINALISTAS;
}

export function capasDeLaRecta(ctx: Contexto, op: OpcionesCarrera = {}): { sinObstaculos: PlanFinal; entradaLanes: number[]; marchada: PlanFinal; conObs: PlanFinal; final: PlanFinal } {
  const nueva = !!op.nueva;
  const names = ctx.nombres;
  const n = names.length;
  const campeona = ctx.ganadores[0] ?? 0;
  // La final. La de siempre: la historia del director de emoción, con el azar de la ronda. La nueva: la recta intercambiable,
  // que se decide en los últimos metros (`carrera-recta.ts`) y tiene su azar aparte.
  // La de siempre lleva además el cierre (`carrera-cierre.ts`): cómo se decide el último tramo, con su azar aparte.
  // Y, en las dos, los obstáculos (`carrera-obstaculos.ts`): piedras, valla y ráfaga, con su azar aparte.
  // Los señuelos: la marcha pareja (`SENUELOS`). Con ellos la ganadora entra a la recta en cualquier puesto, una vez de cada L (`entradaPareja`),
  // y con 2 a 7 personas corre en el carril que le tocó al barajar, en cualquier historia (`carrilParejo`).
  const senuelos = (op.senuelos ?? SENUELOS) && !nueva;
  const sinObstaculos = nueva
    ? rectaNueva(ctx, campeona)
    : conCierre(planRace(names, campeona, ctx.rng, { sceneryDraws: Math.min(8, n) + 24 * 2 + 18 * 2 + 6 * 4 + 60 * 3, co: ctx.ganadores.slice(1), entradaPareja: senuelos, carrilParejo: senuelos }), sembrar(Math.floor(ctx.azar("carrera:cierre") * 4294967296)));
  // La marcha (`carrera-marcha.ts`): el orden en que entran a la recta es el de la final al 7 % (la carrera nueva, al 0 %), y la recta pasa a
  // ser una curva con la velocidad y la aceleración acotadas; después los obstáculos se suman sobre esa curva.
  const qEntrada = nueva ? 0 : 0.067;
  const entradaLanes = sinObstaculos.lanes.map((_, k) => k).sort((a, b) => sinObstaculos.pos(b, qEntrada) - sinObstaculos.pos(a, qEntrada) || a - b);
  // Las capas (la marcha y los obstáculos) se suman sin mirarse: el tope de aceleración se pone sobre la suma (`carrera-tope.ts`).
  const carrilesTarde = carrilesTardePara(n);
  // Los señuelos: la marcha pareja con su azar aparte (el mismo en cada reintento) y los momentos ciegos. Sus sorteos salen de etiquetas propias
  // (`carrera:momentos`, `carrera:senuelos`): pedirlas no mueve ningún otro sorteo, así que con el interruptor apagado la carrera es la de antes.
  const momentos = senuelos ? momentosCiegos(sinObstaculos.lanes.length, sembrar(Math.floor(ctx.azar("carrera:momentos") * 4294967296))) : undefined;
  const semillaSenuelos = Math.floor(ctx.azar("carrera:senuelos") * 4294967296);
  // Con varios premios, los carriles premiados en el orden de los premios: así cruzan y así los dice la foto. Con uno, nada de esto actúa.
  const premiados = senuelos ? ctx.ganadores.map((g) => sinObstaculos.lanes.indexOf(g)).filter((k) => k >= 0) : [], varios = premiados.length > 1;
  const capas = (intento: number): { marchada: PlanFinal; conObs: PlanFinal; final: PlanFinal } => {
    const marchada = conMarcha(sinObstaculos, { entrada: entradaLanes, rng: sembrar(Math.floor(ctx.azar(intento ? `carrera:marcha:${intento}` : "carrera:marcha") * 4294967296)), ...(senuelos ? { momentos, senuelos: sembrar(semillaSenuelos), premiados } : {}) });
    const conObs = conObstaculos(nueva ? marchada : senuelos ? conMomentosCiegos(marchada) : sinMomentos(marchada), sembrar(Math.floor(ctx.azar("carrera:obstaculos") * 4294967296)), { carrilesTarde });
    // Los últimos tres segundos (`carrera-llegada-pareja.ts`): las cuatro de adelante, juntas hasta el último medio segundo. Con su azar aparte.
    const pareja = senuelos ? conLlegadaPareja(conObs, sembrar(Math.floor(ctx.azar("carrera:llegada") * 4294967296)), premiados) : conObs;
    return { marchada, conObs, final: conTopeDeAceleracion(pareja) };
  };
  // A tres segundos de la meta la ganadora es una de las cuatro de adelante (`PUESTOS_AL_90`). La marcha lo cumple, pero los obstáculos se suman
  // después y, si la deja apenas delante de la quinta, una valla mal saltada o una escupida le pueden quitar ese poco (la ronda 2890 del auditor de
  // delatores con 60 personas). Se mira sobre el plan final y, si queda afuera, se arma otra marcha con el azar siguiente: los obstáculos salen del
  // mismo sorteo, sin mirar a nadie. Es la misma regla de la marcha (descartar el arreglo que la deja afuera), puesta después de todas las capas.
  const primera = capas(0);
  // Con varios premios corre junta la final entera: no hay cuatro que tengan que ir adelante.
  if (varios) return { sinObstaculos, entradaLanes, ...primera };
  // Con los señuelos se busca primero una que deje a las cuatro del grupo adelante. Si ninguna, la primera que deje a la ganadora (lo de siempre).
  let deRepuesto: typeof primera | null = fueraAlT3(primera.final, true) ? null : primera;
  for (let intento = 1; intento <= REINTENTOS_T3 && fueraAlT3(primera.final); intento++) {
    const otra = capas(intento);
    if (!fueraAlT3(otra.final)) return { sinObstaculos, entradaLanes, ...otra };
    if (!deRepuesto && !fueraAlT3(otra.final, true)) deRepuesto = otra;
  }
  return { sinObstaculos, entradaLanes, ...(deRepuesto ?? primera) };
}

/** Cuántas marchas más se prueban si los obstáculos dejan a la ganadora fuera de las cuatro de adelante a tres segundos de la meta. */
const REINTENTOS_T3 = 8;

/**
 * Si en el plan `p` la ganadora (`story.winner`) queda fuera de las cuatro de adelante a tres segundos de la meta, en el reloj de la recta. Con la
 * marcha pareja, si queda afuera cualquiera del grupo de punta (`marcha.grupoT3`): la regla es la misma para las cuatro, y `soloLaGanadora` mira
 * solo a ella (el repuesto, si ningún reintento deja a las cuatro).
 */
function fueraAlT3(p: PlanFinal, soloLaGanadora = false): boolean {
  const L = p.lanes.length;
  if (L < 2) return false;
  const foto = Math.min(1, p.foto);
  const qT = qDeSegundos(segundosDeQ(1, foto) - 3, foto);
  const afuera = (k: number): boolean => p.lanes.filter((_, j) => j !== k && p.pos(j, qT) > p.pos(k, qT)).length + 1 > Math.min(PUESTOS_AL_90, L);
  // Con los señuelos, la regla es para las cuatro del grupo de punta, no solo para la ganadora.
  const grupo = p.marcha?.grupoT3;
  return grupo && !soloLaGanadora ? grupo.some(afuera) : afuera(p.story.winner);
}

/** Desde cuántos segundos antes de la meta la ganadora deja de ser una más: una de las cuatro de adelante. */
export const ANTES_DEL_CRUCE = 3;
/** Y cuándo ya se ve quién la cruza: un momento antes de tocar la cinta. */
const ANTES_DE_TOCARLA = 0.3;

/**
 * Las salidas de la carrera, en orden, con quiénes siguen después de cada una: cada tanda desde que empieza (las que pasan
 * el portón se ven de a una) y cada echada medio segundo antes (se anuncia). Para el momento decisivo (`decisivo.ts`).
 */
export function salidasDeLaCarrera(n: number, tandas: readonly Pick<Tanda, "t0" | "noPasan">[], echadas: readonly { t: number; quien: number }[]): { desde: number; siguen: number[] }[] {
  const fuera = new Set<number>();
  const eventos = [
    ...tandas.map((h) => ({ desde: h.t0, salen: h.noPasan })),
    ...echadas.map((e) => ({ desde: e.t - 0.8, salen: [e.quien] })),
  ].sort((a, b) => a.desde - b.desde);
  return eventos.map((e) => {
    for (const q of e.salen) fuera.add(q);
    return { desde: e.desde, siguen: Array.from({ length: n }, (_, i) => i).filter((i) => !fuera.has(i)) };
  });
}

/** `Plan.siguen` de la carrera: quiénes no salieron todavía. Con las mismas salidas, siempre la misma lista: se pregunta en cada cuadro. */
export function siguenEnLaCarrera(n: number, salidas: readonly { desde: number; siguen: number[] }[]): (t: number) => readonly number[] {
  const todos = Array.from({ length: n }, (_, i) => i);
  return (t) => {
    let siguen = todos;
    for (const s of salidas) {
      if (s.desde > t) break;
      siguen = s.siguen;
    }
    return siguen;
  };
}

export function planCarrera(ctx: Contexto, op: OpcionesCarrera = {}): Plan<Datos> {
  const nueva = !!op.nueva;
  const names = ctx.nombres;
  const n = names.length;
  const campeona = ctx.ganadores[0] ?? 0;
  const { entradaLanes, final } = capasDeLaRecta(ctx, op);
  const lanes = final.lanes;
  const arco = final.story.arc;
  const cortos = nombresDelJuego(names);
  const rngGrupo = sembrar(Math.floor(ctx.azar("carrera:grupo") * 4294967296));

  /* ------------------------------------------------------- quién corre el grupo */
  const esFinal = new Set(lanes);
  const conTandas = n > PELOTON_MAX;
  // Las ocho entran a la recta en el orden de `entradaLanes`; el grupo las deja en ese orden (`carrera-orden.ts`) y salen por el portón en ese orden.
  const entrada = entradaLanes.map((k) => lanes[k] as number);
  const tand = conTandas ? armarTandas({ n, nombres: names, finalistas: lanes, t0: T_VUELO, rng: sembrar(Math.floor(ctx.azar("carrera:tandas") * 4294967296)), entrada }) : null;
  const tandas = tand?.tandas ?? [];
  let gente: number[];
  let fila: number[];
  if (tand) {
    gente = tand.gente;
    fila = barajar(tand.gente.filter((i) => !esFinal.has(i)), rngGrupo);
  } else {
    const otras = barajar(names.map((_, i) => i).filter((i) => !esFinal.has(i)), rngGrupo);
    const cuantas = grupoDe(n);
    fila = otras.slice(0, Math.max(0, cuantas - lanes.length));
    gente = cuantas > 0 ? barajar([...lanes, ...fila], rngGrupo) : [...lanes];
  }

  /* -------------------------------------------------------------- los tiempos */
  const tVuelo = T_VUELO;
  const tSalida = tand ? tand.tFin + ENTRE_FINAL : tSalidaDe(n);
  const tNombres = tSalida;
  const tiempos = armarTiempos({ t0: tSalida, fila, total: gente.length, rng: rngGrupo });
  const tAbre = tiempos.abre;
  const tConv = tiempos.echadas.length ? tiempos.ultima + 0.3 : tSalida;

  // La recta: nominalmente DUR_FINAL; en el duelo, la llegada en cámara lenta desde la foto.
  const foto = Math.min(1, final.foto);
  // El reloj de la recta (`carrera-ritmo.ts`): pareja y, desde el 78 %, cada vez más lenta, así el final se ve más tiempo.
  const tDeQ = (q: number): number => tAbre + segundosDeQ(q, foto);
  const q = (t: number): number => qDeSegundos(t - tAbre, foto);
  const tCrown = tDeQ(1);

  /* --------------------------------------------------------------- el orden */
  // (`entrada` está arriba.) Con tandas, cada una ocupa en el corral el lugar de su turno en el portón, y el paseo y los piques arrancan cuando las
  // últimas terminaron de entrar (`LLEGADA_TARDE`): el grupo sale en bloque y las que llegan al final lo alcanzan sin que nadie más se mueva.
  const orden = crearOrden({
    gente, cae: (i) => tiempos.cae.get(i) ?? Infinity, finalistas: lanes, entrada, t0: tand ? tSalida + LLEGADA_TARDE : tSalida, tConv, tAbre,
    rng: sembrar(Math.floor(ctx.azar("carrera:orden") * 4294967296)),
    porSalida: !!tand, rampa: tand ? 3 : undefined,
    empalme: (g, tt) => (final.marcha && lanes.includes(g) ? final.marcha.enExtendido(lanes.indexOf(g), tt - tAbre) : null),
  });

  /* ---------------------------------------------------------------- distancia */
  const PASO = 0.05;
  const tramos = tiempos.tramos;
  const velEn = (t: number): number => {
    if (t <= tSalida) return 0;
    let v = tramos.length ? VELOCIDAD[(tramos[tramos.length - 1] as Tramo).terreno] : 0.1;
    for (let i = 0; i < tramos.length; i++) {
      const tr = tramos[i] as Tramo;
      if (t < tr.t1) {
        v = VELOCIDAD[tr.terreno];
        // Entre un terreno y el siguiente la velocidad cambia despacio, no de golpe.
        const sig = tramos[i + 1];
        if (sig) v += (VELOCIDAD[sig.terreno] - v) * suave((t - (tr.t1 - 0.5)) / 1);
        break;
      }
    }
    return v * suave((t - tSalida) / 1.4);
  };
  const pasos = Math.ceil(tAbre / PASO) + 1;
  const acum: number[] = new Array<number>(pasos + 1).fill(0);
  for (let i = 1; i <= pasos; i++) acum[i] = (acum[i - 1] as number) + 0.5 * (velEn((i - 1) * PASO) + velEn(i * PASO)) * PASO;
  const distGrupo = (t: number): number => {
    const x = Math.max(0, Math.min(t, tAbre)) / PASO;
    const i = Math.min(pasos - 1, Math.floor(x));
    return (acum[i] as number) + ((acum[i + 1] as number) - (acum[i] as number)) * (x - i);
  };
  const dAbre = distGrupo(tAbre);
  const total = dAbre + RECTA;
  const dist = (t: number): number => (t <= tAbre ? distGrupo(t) : dAbre + RECTA * q(t));
  // La cinta: con tandas, las tandas son el primer tramo y el cursor avanza de tanda en tanda.
  const S0 = conTandas ? CINTA_TANDAS : 0;
  const enCinta = (d: number): number => S0 + (1 - S0) * (d / total);
  const fracTandas = (t: number): number => {
    if (!tandas.length || t <= T_VUELO) return 0;
    const h = tandas.findIndex((x) => t < x.tFin);
    if (h < 0) return 1;
    const x = tandas[h] as Tanda;
    return (h + clamp01((t - x.t0) / (x.tFin - x.t0))) / tandas.length;
  };
  const frac = (t: number): number => clamp01(t < tSalida && conTandas ? S0 * fracTandas(t) : enCinta(dist(t)));
  const cinta: Segmento[] = [
    ...(conTandas ? [{ tipo: "tandas" as const, f0: 0, f1: S0 }] : []),
    ...tramos.map((tr): Segmento => ({ tipo: "tramo", terreno: tr.terreno, f0: enCinta(distGrupo(tr.t0)), f1: enCinta(distGrupo(tr.t1)) })),
    { tipo: "recta", f0: enCinta(dAbre), f1: 1 },
  ];
  // Cuándo la meta entra entera en el plano.
  let t80 = tCrown;
  for (let t = 0; t <= tCrown; t += 0.05) if (frac(t) >= META_ENTERA) { t80 = t; break; }

  /* ----------------------------------------------------------- líder y vivas */
  const ranking = (t: number): number[] => {
    const qq = q(t);
    return lanes.map((_, k) => k).sort((a, b) => final.pos(b, qq) - final.pos(a, qq) || entrada.indexOf(lanes[a] as number) - entrada.indexOf(lanes[b] as number)).map((k) => lanes[k] as number);
  };
  // Con tandas, "adelante" es el corral: la última que pasó por el portón (o, antes de la primera, la primera de la tanda).
  const delCorral = (t: number): number => {
    let ult = -1;
    for (const h of tandas) h.pasan.forEach((p, j) => { if ((h.salidas[j] as number) <= t) ult = p; });
    if (ult >= 0) return ult;
    const h = tandas.find((x) => t < x.tFin) ?? tandas[0];
    return (h?.miembros[0] ?? lanes[0]) as number;
  };
  // Sin grupo (hasta ocho personas) no hay carrera antes de la recta: el que va primero en el corral es el primero de la recta.
  const sinGrupo = nueva && tAbre - tSalida < 0.01;
  const lider = (t: number): number => (t >= tAbre || sinGrupo ? (ranking(Math.max(t, tAbre))[0] as number) : t < tSalida && conTandas ? delCorral(t) : (orden.lider(Math.max(t, tSalida)) >= 0 ? orden.lider(Math.max(t, tSalida)) : (lanes[0] as number)));
  // La ficha pasa a quien toma la punta cuando esa punta se sostiene (un segundo, como las que anuncia el relator): mira un poco hacia adelante
  // en el plan, que es puro, así la manta cambia justo cuando el relator lo dice y no parpadea entre dos casi empatadas.
  const HISTERESIS = 1;
  const duenaMemo = new Map<number, number>();
  // La marca de la de siempre: se arma con el guion, más abajo (`marcas`). Antes de la salida y desde tres segundos antes de la meta no hay
  // marca a la vista, y quien va adelante es la primera.
  const marcas: { t: number; quien: number }[] = [];
  const marcaEn = (t: number, real: number): number => {
    if (t < tSalida || t >= tCrown - CINTA_SIN_SENALAR || !marcas.length) return real;
    let v = real;
    for (const m of marcas) {
      if (m.t > t + 1e-9) break;
      v = m.quien;
    }
    return v;
  };
  const duena = (t: number): number => {
    const real = lider(t);
    if (!nueva) return marcaEn(t, real);
    if (t < tSalida + 0.5 || t >= tDeQ(0.97)) return real;
    // Sobre una grilla de una décima: así el largo de cada tramo de punta se mide siempre igual y la dueña no se pelea con el borde de un tramo.
    const celda = Math.floor(t * 10 + 1e-9);
    const dado = duenaMemo.get(celda);
    if (dado !== undefined) return dado;
    const tq = celda / 10;
    let quien = -2, desde = 0, ultima = -1;
    const cierra = (hasta: number): void => {
      if (quien >= 0 && desde <= tq + 1e-9 && hasta - desde >= HISTERESIS - 1e-9) ultima = quien;
    };
    const tope = tq + HISTERESIS;
    for (let c = Math.max(Math.ceil(tSalida * 10), celda - 90); c <= Math.round(tope * 10); c++) {
      const tt = c / 10;
      const l = lider(tt);
      if (l !== quien) {
        cierra(tt);
        quien = l;
        desde = tt;
      }
    }
    cierra(tope + 0.1);
    const v = ultima >= 0 && (tiempos.cae.get(ultima) ?? Infinity) > t ? ultima : real;
    if (duenaMemo.size > 4000) duenaMemo.clear();
    duenaMemo.set(celda, v);
    return v;
  };
  /** Dónde va `g` en `t`, en cuerpos (la misma cuenta que pone a cada una en la pantalla, `posicion` en `carrera.ts`): en el grupo su puntaje, en la recta su lugar. */
  const enCuerpos = (g: number, t: number): number => {
    if (t < tAbre) return orden.puntaje(g, Math.max(t, tSalida));
    const k = lanes.indexOf(g), qq = q(t);
    return k < 0 ? -Infinity : (final.pos(k, qq) - qq) / CUERPO;
  };
  const tanda = (t: number): number => (conTandas && t >= T_VUELO - 0.3 ? tandas.findIndex((x) => t < x.tFin) : -1);
  const vivas = (t: number): number[] => (t >= tAbre ? ranking(t) : t < tSalida ? orden.en(tSalida) : orden.en(t));
  const fase = (t: number): FaseCarrera => (t < tVuelo ? "vuelo" : t < tNombres ? (conTandas ? "tandas" : "nombres") : t < tAbre ? "grupo" : t < tCrown ? "recta" : "fin");

  /* ------------------------------------------------------------------ sucesos */
  const sucesos: Suceso[] = [{ desde: 0, tipo: "empezo" }, { desde: tSalida, tipo: "empezo" }];
  for (const e of tiempos.echadas) sucesos.push({ desde: e.t, tipo: "salio", quien: e.quien });
  for (const h of tandas) {
    h.pasan.forEach((p, j) => sucesos.push({ desde: h.salidas[j] as number, tipo: "adelante", quien: p }));
    if (h.noPasan.length) sucesos.push({ desde: h.tCierra, tipo: "salio", quien: h.noPasan[0] });
  }
  // Un cambio de punta no se pisa con una echada: dos hechos a menos de un instante y ninguno se ve.
  const pisaEchada = (t: number): boolean => tiempos.echadas.some((e) => t > e.t - 0.5 && t < e.t + 0.8);
  // En la de siempre, los cambios que se dicen son los de la marca, y se arman con el guion (más abajo).
  const cambios = nueva ? orden.cambios.filter((c) => !pisaEchada(c.t) && c.t < tAbre - 0.6) : [];
  for (const c of cambios) sucesos.push({ desde: c.t, tipo: "adelante", quien: c.quien });
  // En la de siempre los momentos de la historia no se ven (`sinMomentos`): no son sucesos ni líneas del relator.
  // Con los señuelos, los momentos que actúan le tocan a cualquiera: se ven (`conMomentosCiegos`) y se dicen, sin nombre, como en la nueva.
  const senuelos = (op.senuelos ?? SENUELOS) && !nueva;
  const bt = (nueva ? final.story.beats : senuelos ? (final.marcha?.momentos ?? []) : []).map((b) => ({ b, t: tDeQ(b.at) })).sort((a, b) => a.t - b.t);
  for (const { b, t } of bt) {
    if (b.kind === "pique") sucesos.push({ desde: t, tipo: "adelante", quien: lanes[b.actor] });
    else if (b.kind === "tropiezo" || b.kind === "plantada") sucesos.push({ desde: t, tipo: "freno", quien: lanes[b.actor] });
    else if (b.kind === "escupida" && b.target !== undefined) sucesos.push({ desde: t, tipo: "freno", quien: lanes[b.target] });
  }
  // Los obstáculos (`carrera-obstaculos.ts`): a quien le cae la piedra y a quien tumba la valla, también frenan. El viento es de un grupo: no anota a nadie.
  // El freno de las piedras se anota un instante antes de que la llama empieza a frenar (medio segundo antes de que caiga la piedra): así, a los 0,3 s
  // de que el relator la nombra, el cuerpo ya lo está mostrando.
  const obstaculos = final.obstaculos ?? [];
  for (const o of obstaculos) {
    if (o.tipo === "piedras") sucesos.push({ desde: tDeQ(o.q) - AVISO_PIEDRAS + 0.25, tipo: "freno", quien: lanes[o.carriles[0] as number] });
    else if (o.tipo === "escupida") sucesos.push({ desde: tDeQ(o.q) + VUELO_ESCUPIDA, tipo: "freno", quien: lanes[o.carriles[0] as number] });
    else if (o.tipo === "salto") for (const m of o.malas) sucesos.push({ desde: tDeQ(o.llegan[m] as number), tipo: "freno", quien: lanes[m] });
  }
  sucesos.push({ desde: tCrown, tipo: "gano", quien: campeona });
  sucesos.sort((a, b) => a.desde - b.desde);
  const ultimoSuceso = (t: number): Suceso => {
    let s = sucesos[0] as Suceso;
    for (const x of sucesos) if (x.desde <= t) s = x;
    return s;
  };

  /* ------------------------------------------------------------------- guion */
  type Cand = { prio: number; linea: LineaGuion; tipo?: "adelante" };
  const cand: Cand[] = [];
  const decir = (prio: number, t: number, l: Omit<LineaGuion, "t">, tipo?: "adelante"): void => void cand.push({ prio, linea: { t, ...l }, tipo });
  const sonar = (t: number, hacer: LineaGuion["hacer"]): void => void cand.push({ prio: 0, linea: { t, hacer } });
  const variante = (etiqueta: string): number => Math.floor(ctx.azar(etiqueta) * 3);
  const nom = (i: number): string => cortos[i] ?? "";
  // "Busquen su nombre" cae en el cartel de los nombres, a los 3 s: con hasta 30 el cartel termina en la salida y la
  // línea de la salida (más importante) la tapaba si se decía justo ahí.
  const noImportan = T_VUELO + 0.2;

  decir(4, 0.4, { texto: () => ctx.txt("carMeta", ctx.ganadores.length), calor: 0.15 });
  decir(4, noImportan, { texto: () => ctx.txt("carBusquen"), calor: 0.2, hacer: (k) => k.sonido.escalera([7, 8, 9], 80) });
  // Las tandas: cada una pasa a su gente por el portón, de a una, y las demás se echan juntas cuando se cierra.
  tandas.forEach((h, i) => {
    if (i > 0) decir(4, h.t0 + 0.8, { texto: () => ctx.txt("carTanda"), calor: 0.25 });
    h.pasan.forEach((p, j) => decir(5, h.salidas[j] as number, { texto: () => ctx.txt("carPasa", nom(p)), calor: 0.3, hecho: { tipo: "adelante", quien: p }, hacer: (k) => k.sonido.tono(9, "evento", { dur: 0.1, vol: 0.045 }) }));
    if (h.noPasan.length) decir(5, h.tCierra, { texto: () => ctx.txt(i < tandas.length - 1 ? "carCierraGrupo" : "carCierraTanda"), calor: 0.3, hecho: { tipo: "salio", quien: h.noPasan[0] as number }, hacer: (k) => k.sonido.salida() });
    // Los aguayos de todos, que se tienden en una ola cuando se cierra el portón (`carrera-picnic.ts`).
    if (h.noPasan.length) sonar(h.tCierra + 0.45, (k) => k.sonido.viento(0.9, 0.3, i));
  });
  decir(5, tSalida + 0.05, { texto: () => ctx.txt("carSalida"), calor: 0.35, grito: true, prioridad: PRIORIDAD.importante, hacer: (k) => k.sonido.escalera([7, 9, 12], 70) });
  const claveTerreno: Record<Terreno, string> = { cuesta: "carCuesta", barro: "carBarro", piedras: "carPiedras", viento: "carViento" };
  tramos.forEach((tr, k) => {
    if (k === 0) return;
    // El terreno nuevo se dice apenas cambia, pero nunca a menos de 1,2 s de la última echada del tramo anterior (con su desorden).
    const ultima = Math.max(tr.t0 - CIERRE_TRAMO, ...tiempos.echadas.filter((e) => e.tramo === k - 1).map((e) => e.t));
    decir(3, Math.max(tr.t0 + 0.1, ultima + ESP_MIN + 0.05), { texto: () => ctx.txt("carTramo", ctx.txt(claveTerreno[tr.terreno])), calor: 0.3 + 0.4 * (k / Math.max(1, tramos.length)), hacer: (kk) => kk.sonido.escalera([4, 5, 7], 70) });
  });
  if (tramos.length) decir(3, (tramos[0] as Tramo).t0 + 1.4, { texto: () => ctx.txt("carTramo", ctx.txt(claveTerreno[(tramos[0] as Tramo).terreno])), calor: 0.3 });
  const calorEn = (t: number): number => 0.3 + 0.45 * clamp01((t - tSalida) / Math.max(1, tAbre - tSalida));
  for (const e of tiempos.echadas) {
    decir(5, e.t, {
      texto: () => ctx.txt("carEcha", nom(e.quien), variante(`eco:${e.quien}`)),
      calor: calorEn(e.t),
      hecho: { tipo: "salio", quien: e.quien },
      hacer: (k) => {
        // El sonido de echarse se elige escuchando (`src/sonidos/carrera.ts`); sin elección, el de siempre.
        if (!sonarEchada()) k.sonido.salida();
        k.cam.punch(0.025);
      },
    });
  }
  const anunciar = (c: { t: number; quien: number }): void => {
    decir(2, c.t, {
      texto: () => ctx.txt("carAdelante", nom(c.quien), variante(`adl:${c.quien}:${Math.round(c.t)}`)),
      calor: calorEn(c.t),
      hecho: { tipo: "adelante", quien: c.quien },
      hacer: (k) => k.sonido.tono(9, "evento", { dur: 0.1, vol: 0.04 }),
    }, "adelante");
  };
  for (const c of cambios) anunciar(c);
  if (tAbre > tSalida) decir(4, tAbre - 0.4, { texto: () => ctx.txt("carRecta"), calor: 0.7, prioridad: PRIORIDAD.importante, hacer: (k) => k.sonido.escalera([5, 7, 10], 60) });
  decir(3, Math.max(t80, tAbre + 3), { texto: () => ctx.txt("carCasi"), calor: 0.75 });

  // La historia de la final, una línea por momento y sin nombres: quién se planta, tropieza o viene de atrás se ve en
  // la pista, y nombrarlo delataba: los momentos chicos nunca eran de la ganadora, y su momento del arco, siempre.
  // Los nombres de la final son los de la tribuna, más abajo. Solo en la carrera nueva: en la de siempre los momentos se callan.
  for (const { b, t } of bt) {
    const quien = lanes[b.actor] as number;
    const calor = Math.min(0.9, 0.5 + 0.35 * clamp01((t - tAbre) / DUR_FINAL));
    const solo = !sucesos.some((s) => s.desde > t + 0.001 && s.desde < t + 0.35);
    if (b.kind === "plantada") decir(4, t, { texto: () => ctx.txt("carPlantada"), calor, ...(solo ? { hecho: { tipo: "freno" as const, quien } } : {}) });
    else if (b.kind === "tropiezo") decir(4, t, { texto: () => ctx.txt("carTropiezo"), calor, ...(solo ? { hecho: { tipo: "freno" as const, quien } } : {}), hacer: (k) => k.sonido.tono(1, "evento", { dur: 0.09, vol: 0.05 }) });
    else if (b.kind === "pique") decir(3, t, { texto: () => ctx.txt("carPique"), calor, ...(solo ? { hecho: { tipo: "adelante" as const, quien } } : {}) });
    else if (b.kind === "escupida" && b.target !== undefined) decir(3, t, { texto: () => ctx.txt("carEscupida"), calor });
  }
  // Los obstáculos: el relator nombra a quien le pasa (le toca a cualquiera, también a la ganadora, así que nombrarla no dice quién gana), con su ficha
  // marcada (`carrera-obstaculos-vista.ts`). Las piedras, mientras caen; la valla, en el golpe; el viento es de un grupo y no lleva nombre.
  const semillaObst = Math.floor(ctx.azar("carrera:obstaculos:sonido") * 4294967296);
  const hastaNombrar = tCrown - CINTA_SIN_SENALAR - 0.5;
  // El hecho de una línea solo se anota si ningún otro suceso lo pisa en los 0,35 s siguientes (la misma regla que las líneas de la historia):
  // si a la víctima le pasa otra cosa enseguida, a los 0,3 s el cuerpo ya muestra eso otro y la línea no puede decir que muestra lo suyo.
  const hechoSiSolo = (t: number, quien: number): { hecho?: { tipo: "freno"; quien: number } } =>
    sucesos.some((s) => s.desde > t + 0.001 && s.desde < t + 0.35 && !(s.tipo === "freno" && s.quien === quien)) ? {} : { hecho: { tipo: "freno" as const, quien } };
  for (const o of obstaculos) {
    const calor = 0.5 + 0.3 * o.q;
    if (o.tipo === "piedras") {
      const quien = lanes[o.carriles[0] as number] as number;
      decir(5, tDeQ(o.q) - AVISO_PIEDRAS, { texto: () => ctx.txt("carCuidadoPiedras", nom(quien)), calor, ...hechoSiSolo(tDeQ(o.q) - AVISO_PIEDRAS, quien) });
      sonar(tDeQ(o.q + 0.004), (k) => {
        if (!sonarObstaculo("piedras")) k.sonido.tono(0, "climax", { dur: 0.5, timbre: "sine", vol: 0.085 });
      });
    } else if (o.tipo === "salto") {
      // El aviso de la valla, solo si cabe entre las demás líneas: la valla ya se ve, y el golpe importa más.
      decir(3, tDeQ(o.q) - AVISO_VALLA, { texto: () => ctx.txt("carValla"), calor });
      const golpes = o.malas.map((m) => ({ m, t: tDeQ(o.llegan[m] as number) })).filter((g) => g.t < hastaNombrar).sort((a, b) => a.t - b.t);
      const juntas = golpes.length > 1 && (golpes[1] as { t: number }).t - (golpes[0] as { t: number }).t < ESP_MIN;
      if (juntas) decir(5, (golpes[0] as { t: number }).t, { texto: () => ctx.txt("carTumbanValla"), calor: calor + 0.05 });
      else for (const g of golpes) {
        const quien = lanes[g.m] as number;
        decir(5, g.t, { texto: () => ctx.txt("carTumbaValla", nom(quien)), calor: calor + 0.05, ...hechoSiSolo(g.t, quien) });
      }
      for (const m of o.malas) {
        sonar(tDeQ(o.llegan[m] as number), (k) => {
          if (!sonarObstaculo("valla")) k.sonido.tono(1, "evento", { dur: 0.12, vol: 0.05 });
        });
      }
      sonar(tDeQ(o.q), (k) => {
        if (!sonarObstaculo("valla")) k.sonido.tono(9, "evento", { dur: 0.08, vol: 0.05 });
      });
    } else if (o.tipo === "escupida") {
      // Se dice cuando la gota ya va en el aire, nombrando a quien la recibe: le toca a cualquiera, así que nombrarla no dice quién gana.
      const quien = lanes[o.carriles[0] as number] as number;
      decir(5, tDeQ(o.q) + 0.1, { texto: () => ctx.txt("carEscupen", nom(quien)), calor: calor + 0.05, ...hechoSiSolo(tDeQ(o.q) + 0.1, quien) });
      sonar(tDeQ(o.q) + 0.1, (k) => k.sonido.tono(7, "evento", { dur: 0.09, vol: 0.04 }));
    } else {
      decir(5, tDeQ(o.q) - AVISO_REMOLINO, { texto: () => ctx.txt("carRemolino"), calor });
      sonar(tDeQ(o.q - 0.01), (k) => {
        if (!sonarObstaculo("viento")) k.sonido.viento(1.6, 0.8, semillaObst);
      });
    }
  }
  // En la carrera nueva el arco se nombra por cómo termina y la recta se decide al 88 %: las líneas del arco caen después.
  if (senuelos) {
    // Con los señuelos el arco de la ganadora no se dice antes del final: decirlo dice en qué franja iba ella (la sala recuerda quién iba adelante
    // al 75 %). Queda la foto del duelo, que cae en la cámara lenta, después del corte de la cámara de la meta.
    if (arco === "duelo") decir(5, tDeQ(final.foto), { texto: () => ctx.txt("carFoto"), calor: 0.95, grito: true, prioridad: PRIORIDAD.importante });
  } else if (arco === "remontada") decir(4, tDeQ(nueva ? 0.93 : 0.74), { texto: () => ctx.txt("carRemonta"), calor: 0.8 });
  else if (arco === "duelo") {
    decir(4, tDeQ(nueva ? 0.9 : 0.52), { texto: () => ctx.txt("carDuelo"), calor: 0.7 });
    if (!nueva) decir(3, tDeQ(0.52) + 1.4, { texto: () => ctx.txt("carAprieta"), calor: 0.72 });
    decir(5, tDeQ(final.foto), { texto: () => ctx.txt("carFoto"), calor: 0.95, grito: true, prioridad: PRIORIDAD.importante });
  } else if (arco === "tapada") decir(4, tDeQ(nueva ? 0.93 : 0.88), { texto: () => ctx.txt("carCuela"), calor: 0.9 });
  // Desde que la cinta deja de señalar (`CINTA_SIN_SENALAR` antes de la meta) el relator no nombra a nadie: «¡Cabeza a cabeza!» sale cuando la cinta
  // empieza a apagarse y reemplaza al último «¡Vamos, Ana!» de la tribuna, que si no quedaba en pantalla hasta el golpe. Si una línea del arco cae a
  // menos de 1,2 s, queda esa, que tampoco nombra a nadie.
  decir(3, tCrown - CINTA_SIN_SENALAR - 0.3, { texto: () => ctx.txt("carCabeza"), calor: 0.85 });
  // Antes de la largada, mientras se lee la lista: un pulso suave de la sala que espera, cada 0,8 s, sin melodía. Sin esto
  // la carrera quedaba cuatro segundos en silencio entre el cartel de la meta y la salida.
  for (let t = 1.2, j = 0; t < tSalida; t += 0.8, j++) sonar(t, (k) => k.sonido.tono(j % 2 ? 5 : 3, "fondo", { dur: 0.06, vol: 0.022 }));
  // Las patas: un golpe de casco cada medio segundo, parejo.
  for (let t = tSalida + 0.5, j = 0; t < tCrown - 0.4; t += 0.5, j++) {
    sonar(t, (k) => {
      if (!sonarPaso(j)) k.sonido.tono(j % 2 ? 3 : 0, "fondo", { dur: 0.05, vol: 0.022 });
    });
  }
  // El final: el bombo que crece, el clic de la foto y el silencio, si se eligió uno escuchando. Sin elección, no hace nada.
  programarFinal(sonar, tCrown);

  // Se acepta primero lo que importa; lo que queda a menos de 1,2 s de una línea aceptada se tira.
  const aceptar = (todas: readonly Cand[]): Cand[] => {
    const out: Cand[] = [];
    for (const c of [...todas].sort((a, b) => b.prio - a.prio || a.linea.t - b.linea.t)) {
      if (c.linea.texto === undefined) {
        out.push(c);
        continue;
      }
      // Quién va adelante puede caer a 0,9 s de otra línea; todo lo demás, a 1,2 s (o 1 s entre dos importantes).
      const sep = c.tipo === "adelante" ? 0.9 : ESP_MIN - 0.001 - (c.prio >= 4 ? 0.2 : 0);
      if (out.every((a) => a.linea.texto === undefined || Math.abs(a.linea.t - c.linea.t) >= (a.prio >= 4 || c.tipo === "adelante" ? sep : ESP_MIN - 0.001))) out.push(c);
    }
    return out;
  };
  let aceptadas = aceptar(cand);
  /** Cuándo sale de verdad cada línea con texto, con la cola del guion (`crearGuion`) a 60 cuadros por segundo: lo que se lee en pantalla. `NaN` si no sale. */
  const salenEn = (lineas: readonly LineaGuion[]): number[] => {
    const g = crearGuion(lineas.map((l, i) => ({ t: l.t, prioridad: l.prioridad, vence: l.vence, texto: l.texto === undefined ? undefined : String(i) })));
    const nada = { decir: (): void => undefined, hacer: (): void => undefined };
    for (let i = 0; i / 60 <= tCrown + 1; i++) g.avanzar(i / 60, nada);
    const out = lineas.map(() => NaN);
    for (const x of g.dichas()) out[Number(x.texto)] = x.t;
    return out;
  };
  /** Las líneas que nombran a la puntera («¡Ahora va Ana!», «¡Va adelante Ana!») y a quién nombran; y la marca que pasa con cada anuncio. */
  const nombraA = new Map<LineaGuion, number>();
  const anuncioDe = new Map<LineaGuion, { t: number; quien: number }>();
  // Lo que se lee en pantalla (la de siempre): cuándo sale cada línea y si nombra a la puntera.
  type Leida = { t: number; plan: number; importante: boolean; nombra: number };
  const leidas: Leida[] = [];
  const leyendo = (t: number): Leida | undefined => {
    let r: Leida | undefined;
    for (const l of leidas) {
      if (l.t > t + 1e-9) break;
      r = l;
    }
    return r;
  };
  // La marca de quien va adelante (la de siempre): pasa a la nueva puntera cuando ya se la ve adelante (le saca `MARCA_VENTAJA` cuerpos, o la que
  // la llevaba se echó), no antes de `MARCA_MIN` segundos de la anterior, y nunca mientras en pantalla se lee una línea que nombra a otra como
  // puntera. En el grupo, si hay lugar en el guion, el relator lo dice en el mismo instante en que pasa la marca («¡Ahora va Ana!»); si no, pasa
  // callada. No mira quién gana ni lo que viene: solo el orden de ese momento.
  if (!nueva) {
    const fijas = aceptadas.filter((c) => c.linea.texto !== undefined).map((c) => c.linea).sort((a, b) => a.t - b.t);
    const salen = salenEn(fijas);
    fijas.forEach((l, i) => {
      const s = salen[i] as number;
      if (Number.isFinite(s)) leidas.push({ t: s, plan: l.t, importante: (l.prioridad ?? PRIORIDAD.normal) >= PRIORIDAD.importante, nombra: -1 });
    });
    leidas.sort((a, b) => a.t - b.t);
    // Una línea de quién va adelante cabe a 0,9 s de cualquier otra (como en `aceptar`) y fuera de la protección de una importante: sale a su hora.
    const cabe = (ts: number): boolean => leidas.every((l) => Math.abs(l.t - ts) >= 0.9 && Math.abs(l.plan - ts) >= 0.9 && !(l.importante && l.t < ts && ts - l.t < PROTECCION));
    const PASO_M = 0.05;
    const hasta = tCrown - CINTA_SIN_SENALAR;
    let quien = lider(tSalida), desde = tSalida;
    marcas.push({ t: tSalida, quien });
    for (let i = Math.round(tSalida / PASO_M) + 1; i * PASO_M < hasta; i++) {
      const t = i * PASO_M;
      const z = lider(t);
      if (z < 0 || z === quien || t - desde < MARCA_MIN - 1e-9) continue;
      const de = quien;
      const seVe = (tt: number): boolean => lider(tt) === z && ((tiempos.cae.get(de) ?? Infinity) <= tt || enCuerpos(z, tt) - enCuerpos(de, tt) >= MARCA_VENTAJA);
      if (!seVe(t)) continue;
      // En el grupo, el relator lo dice con el cambio si hay lugar en el guion: hasta 0,8 s después, mientras se siga viendo.
      let ts = -1;
      for (let j = 0; j <= 16; j++) {
        const tt = t + j * PASO_M;
        if (tt >= tAbre - 0.6) break;
        if (!pisaEchada(tt) && cabe(tt) && seVe(tt)) {
          ts = tt;
          break;
        }
      }
      if (ts < 0) {
        // Sin anuncio, la marca no pasa mientras se lee que va adelante otra.
        const l = leyendo(t);
        if (l && l.nombra >= 0 && l.nombra !== z) continue;
        quien = z;
        desde = t;
        marcas.push({ t, quien });
        continue;
      }
      const c = { t: ts, quien: z };
      cambios.push(c);
      sucesos.push({ desde: ts, tipo: "adelante", quien: z });
      anunciar(c);
      const linea = (cand[cand.length - 1] as Cand).linea;
      const m = { t: ts, quien: z };
      nombraA.set(linea, z);
      anuncioDe.set(linea, m);
      leidas.push({ t: ts, plan: ts, importante: false, nombra: z });
      leidas.sort((a, b) => a.t - b.t);
      quien = z;
      desde = ts;
      marcas.push(m);
      i = Math.round(ts / PASO_M);
    }
    sucesos.sort((a, b) => a.desde - b.desde);
    aceptadas = aceptar(cand);
  }
  /** Si el cambio de marca `m` puede esperar hasta `hasta`: la nueva sigue adelante y se ve, y el cambio siguiente queda a `MARCA_MIN` o más. */
  const puedeEsperar = (m: { t: number; quien: number }, hasta: number): boolean => {
    const j = marcas.indexOf(m);
    const antes = marcas[j - 1], despues = marcas[j + 1];
    if (!antes || hasta >= tCrown - CINTA_SIN_SENALAR || lider(hasta) !== m.quien) return false;
    if (despues && despues.t - hasta < MARCA_MIN) return false;
    return (tiempos.cae.get(antes.quien) ?? Infinity) <= hasta || enCuerpos(m.quien, hasta) - enCuerpos(antes.quien, hasta) >= MARCA_VENTAJA;
  };
  // Tres tiempos por tramo: qué pasó (la echada), qué pasa (quién va adelante) y qué sigue (el terreno). Si en un tramo
  // ningún cambio de punta alcanzó a decirse, se dice quién va adelante en el hueco más largo entre dos líneas.
  for (const tr of tramos) {
    const hay = aceptadas.some((a) => a.tipo === "adelante" && a.linea.t >= tr.t0 && a.linea.t < tr.t1);
    if (hay) continue;
    const textos = aceptadas.filter((a) => a.linea.texto !== undefined && a.linea.t > tr.t0 - 1 && a.linea.t < tr.t1 + 1).map((a) => a.linea.t).sort((x, y) => x - y);
    let mejor: { t: number; hueco: number; espera?: { t: number; quien: number }; hasta?: number } = { t: -1, hueco: 0 };
    for (let i = 0; i + 1 < textos.length; i++) {
      const a = Math.max(textos[i] as number, tr.t0), b = Math.min(textos[i + 1] as number, tr.t1 - 0.3);
      if (b - a <= mejor.hueco) continue;
      let tf = (a + b) / 2;
      let espera: { t: number; quien: number } | undefined;
      const sig = textos[i + 1] as number;
      if (!nueva) {
        // La línea queda en pantalla hasta la siguiente: si la marca pasa en ese rato, la línea sale con el cambio y nombra a la nueva. Si el cambio cae
        // tan cerca de la siguiente que la línea no entra, el cambio espera a que la línea se vaya (si para entonces se sigue viendo).
        const pasa = marcas.filter((m) => m.t > tf && m.t < sig);
        const tm = Math.max(...pasa.map((m) => m.t));
        if (pasa.length && tm - (textos[i] as number) >= 0.9 && sig - tm >= 0.9 && tm <= tr.t1 - 0.3) tf = tm;
        else if (pasa.length === 1 && puedeEsperar(pasa[0] as { t: number; quien: number }, sig)) espera = pasa[0];
        else if (pasa.length) continue;
        const previa = leyendo(tf - 1e-6);
        if (tf - (textos[i] as number) < 0.9 || sig - tf < 0.9 || tf > tr.t1 - 0.3 || (previa?.importante && tf - previa.t < PROTECCION)) continue;
      }
      mejor = { t: tf, hueco: b - a, espera, hasta: sig };
    }
    if (mejor.hueco < 1.85) continue;
    if (mejor.espera && mejor.hasta !== undefined) mejor.espera.t = mejor.hasta;
    const quien = nueva ? lider(mejor.t) : duena(mejor.t);
    decir(2, mejor.t, { texto: () => ctx.txt("carVa", nom(quien)), calor: calorEn(mejor.t) }, "adelante");
    if (!nueva) {
      nombraA.set((cand[cand.length - 1] as Cand).linea, quien);
      leidas.push({ t: mejor.t, plan: mejor.t, importante: false, nombra: quien });
      leidas.sort((a, b) => a.t - b.t);
    }
    aceptadas = aceptar(cand);
  }
  // La tribuna: en la final, el relator solo nombra a las que grita la tribuna ("¡Vamos, Ana!"), hasta cuatro de las
  // ocho, sorteadas aparte sin mirar quién gana ni quién va adelante, y en los huecos de lo que ya se dice. Así lo que
  // se nombra en la final (a quién, en qué orden, quién primero y quién último) es el mismo para cualquiera: el
  // auditor de delatores midió que nombrar a la ganadora por su momento (la que viene de atrás, la del tropiezo, la
  // del mano a mano) la nombraba más que a las otras y la ponía última en la remontada.
  const gritan = barajar([...lanes], sembrar(Math.floor(ctx.azar("carrera:tribuna") * 4294967296)));
  const hinchadas: number[] = [];
  const desdeFinal = tAbre + 1.2, hastaFinal = tCrown - 2;
  for (let k = 0; k < Math.min(4, gritan.length); k++) {
    const puestas = [desdeFinal, hastaFinal, ...hinchadas, ...aceptadas.filter((a) => a.linea.texto !== undefined && a.linea.t > desdeFinal && a.linea.t < hastaFinal).map((a) => a.linea.t)].sort((x, y) => x - y);
    let mejor = { t: -1, hueco: 0 };
    for (let i = 0; i + 1 < puestas.length; i++) {
      const hueco = (puestas[i + 1] as number) - (puestas[i] as number);
      if (hueco > mejor.hueco) mejor = { t: ((puestas[i] as number) + (puestas[i + 1] as number)) / 2, hueco };
    }
    if (mejor.hueco < 2.5) break;
    hinchadas.push(mejor.t);
  }
  hinchadas.sort((x, y) => x - y).forEach((t, k) => {
    // En la carrera nueva, antes del 88 % ir adelante no dice nada de quién gana (el acordeón lo reparte): la tribuna grita por quien lleva la raya. En la de siempre grita por las que
    // sortea aparte, sin mirar quién va adelante: nombrar a quien lleva la ficha amarilla la hacía perder (`nombra-primero` 9,3 % contra el 12,5 % que toca, p de 5e-8, con 8 personas y
    // 2.901 rondas). Mientras la marca del portón está en una finalista (los `MARCA_PORTON` segundos desde que pasa) no se grita el nombre de otra: «¡Vamos, Ana!» con la ficha amarilla en
    // Beto se oiría como «Ana va adelante». Esa ventana cae en las tandas y la final empieza `ENTRE_FINAL` segundos después de la última, así que hoy la tribuna nunca la pisa;
    // si algún día la pisa, grita sin nombrar a nadie.
    const quien = nueva ? duena(t) : (gritan[k] as number);
    const marcaEnOtra = !nueva && tandas.some((tn) => tn.salidas.some((s) => t >= s && t < s + MARCA_PORTON));
    decir(2, t, { texto: () => (marcaEnOtra ? ctx.txt("carHinchadaTodas") : ctx.txt("carHinchada", nom(quien))), calor: Math.min(0.9, 0.5 + 0.35 * clamp01((t - tAbre) / DUR_FINAL)) });
  });
  aceptadas = aceptar(cand);
  // Ninguna frase se repite más de dos veces seguidas: la tercera igual se tira.
  const ordenadas = aceptadas.slice().sort((a, b) => a.linea.t - b.linea.t);
  let ultimo = "", seguidas = 0;
  const sinRepetir = ordenadas.filter((c) => {
    if (c.linea.texto === undefined) return true;
    const x = typeof c.linea.texto === "function" ? c.linea.texto() : c.linea.texto;
    seguidas = x === ultimo ? seguidas + 1 : 1;
    ultimo = x;
    if (seguidas > 2) {
      seguidas = 2;
      return false;
    }
    return true;
  });
  aceptadas = sinRepetir;
  const guion = aceptadas.map((c) => c.linea).sort((a, b) => a.t - b.t);
  const lineasAdelante = aceptadas.filter((a) => a.tipo === "adelante").map((a) => a.linea.t).sort((x, y) => x - y);
  if (!nueva) {
    // Con el guion entero, lo que se lee de verdad (la cola puede correr una línea unos cuadros): la marca pasa cuando sale la línea que la
    // anuncia y no cambia mientras se lee una que nombra a otra como puntera; si cae ahí, espera a que esa línea se vaya.
    const salen = salenEn(guion);
    const leidasFinal = guion.map((l, i) => ({ l, t: salen[i] as number })).filter((x) => x.l.texto !== undefined && Number.isFinite(x.t)).sort((a, b) => a.t - b.t);
    for (const x of leidasFinal) {
      const m = anuncioDe.get(x.l);
      if (m) m.t = x.t;
    }
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      let movio = false;
      leidasFinal.forEach((x, j) => {
        const y = nombraA.get(x.l);
        if (y === undefined) return;
        const fin = leidasFinal[j + 1]?.t ?? tCrown;
        for (const m of marcas) {
          if (m.t > x.t + 1e-9 && m.t < fin - 1e-9 && m.quien !== y) {
            m.t = fin;
            movio = true;
          }
        }
      });
      marcas.sort((a, b) => a.t - b.t);
      if (!movio) break;
    }
    // En la recta, cada vez que la ficha amarilla pasa a otra se ve un cambio de punta: es un hecho («adelante»), aunque el relator no lo diga. Hasta
    // que la cinta deja de señalar, y nunca a menos de 0,35 s de otro suceso o de una línea con su hecho, para que a los 0,3 s el cuerpo muestre este.
    const conHecho = guion.filter((l) => l.hecho).map((l) => l.t);
    for (const m of marcas) {
      if (m.t < tAbre || m.t >= tCrown - CINTA_SIN_SENALAR) continue;
      if (conHecho.some((x) => Math.abs(m.t - x) < 0.35) || sucesos.some((x) => Math.abs(x.desde - m.t) < 0.35)) continue;
      sucesos.push({ desde: m.t, tipo: "adelante", quien: m.quien });
    }
    sucesos.sort((a, b) => a.desde - b.desde);
  }

  /* ---------------------------------------------------------------- momentos */
  const escenaDe = (k: Kit): EscenaCarrera => k.escena as EscenaCarrera;
  const tomaVuelo: Toma = (k, t) => ({ vista: escenaDe(k).vistaPresentacion(t), ritmo: 10 });
  const tomaGrupo: Toma = (k, t) => ({ vista: escenaDe(k).vistaGrupo(t), ritmo: RITMO_DEL_GRUPO });
  const tomaRecta: Toma = (k, t) => ({ caja: escenaDe(k).cajaCarriles(t), zona: escenaDe(k).zona(), respira: 0.01, ritmo: 4 });
  const sobreLasDeAdelante = planoSobre((k, t) => escenaDe(k).cajasDelFrente(t), { margen: 40, ritmo: 3, respira: 0.01 });
  // La cámara no mete la carrera debajo de la cinta: la zona empieza donde termina el marcador.
  const tomaFinal: Toma = (k, t) => {
    const p = sobreLasDeAdelante(k, t);
    return "caja" in p ? { ...p, zona: escenaDe(k).zona() } : p;
  };
  const tTension = tAbre + TENSION * (tCrown - tAbre);
  const momentos: Momentos = {
    presentacion: { hasta: tSalida, toma: tomaVuelo },
    tomas: [{ desde: tSalida, toma: tomaGrupo }, { desde: tAbre, toma: tomaRecta }],
    // El acercamiento de la tensión es del 15 %: con el golpe del 20 % el plano llega a 1,6 veces el general (`audit-emocion`).
    tension: { desde: tTension, toma: tomaFinal, empuje: 0.15 },
    meta: (k, t) => (t >= t80 ? escenaDe(k).meta() : null),
    foco: (k) => escenaDe(k).foco(),
    protegido: (k) => escenaDe(k).protegida(),
  };

  /* --------------------------------------------------- marcador y respuestas */
  const marcador = (t: number): number => (t >= tCrown ? 1 : Math.max(1, n - eliminadasHasta(t)));
  function eliminadasHasta(t: number): number {
    return tiempos.echadas.filter((e) => e.t <= t).length + tandas.filter((h) => h.tCierra <= t).reduce((acc, h) => acc + h.noPasan.length, 0);
  }
  const respuestas = (t: number): Respuestas => {
    const s = ultimoSuceso(t);
    return {
      adelante: { quienes: [t >= tCrown ? campeona : duena(t)], lugar: "derecha" },
      hacia: "derecha",
      progreso: frac(Math.min(t, tCrown)),
      paso: { tipo: s.tipo, quien: s.quien, desde: s.desde },
    };
  };

  /* ------------------------------------------------------------------ causas */
  // Todo lo que se mueve más que el tope general tiene un motivo a la vista, anotado acá: se anuncia (AVISO) y deja rastro (RASTRO).
  const causas: Causa[] = [];
  for (const r of orden.relevos) {
    causas.push({ tipo: "pique", quienes: [r.quien], aviso: r.desde - AVISO, desde: r.desde, hasta: r.t + RASTRO });
    causas.push({ tipo: "relevo", quienes: [r.quien], aviso: r.cae - AVISO, desde: r.cae, hasta: r.hasta + RASTRO });
  }
  for (const c of final.marcha?.causas ?? []) causas.push({ tipo: c.tipo, quienes: c.carriles.map((k) => lanes[k] as number), aviso: tAbre + c.aviso, desde: tAbre + c.desde, hasta: tAbre + c.hasta });
  // Las finalistas pasan de su fila del grupo a su carril (a la vista: se abre la pista de ocho carriles). Con tandas, no antes de que terminen de
  // entrar al corral las últimas en pasar por el portón (`LLEGADA_TARDE`): de 76 a 100 y de 126 a 200 nadie se echa y la recta se abre en la salida,
  // y el paso al carril se sumaría al trote de las que todavía caminan.
  const t0Carriles = Math.max(tand ? tSalida + LLEGADA_TARDE : tSalida, tAbre - CARRIL_ANTES);
  causas.push({ tipo: "carriles", quienes: [...lanes], aviso: t0Carriles - AVISO - 1, desde: t0Carriles - AVISO, hasta: t0Carriles + CARRIL_DURA + RASTRO });
  // Las que pasan por el portón entran al corral trotando (`carrera-caminata.ts`): a un cuerpo y medio por segundo, desde que el relator dice que pasan
  // hasta que llegan (a más tardar `LLEGADA_TARDE` después de la salida).
  for (const h of tandas) for (const [j, p] of h.pasan.entries()) causas.push({ tipo: "trote", quienes: [p], aviso: h.salidas[j] as number, desde: (h.salidas[j] as number) + AVISO, hasta: tSalida + LLEGADA_TARDE + RASTRO });
  for (const e of tiempos.echadas) causas.push({ tipo: "echada", quienes: [...gente], aviso: e.t - AVISO, desde: e.t, hasta: e.t + 3.2 });
  for (const o of obstaculos) {
    // Las piedras y la ráfaga se ven antes de tocar (1,5 s) y la llama reacciona medio segundo antes; el efecto dura unos seis segundos.
    if (o.tipo === "salto") {
      o.carriles.forEach((k, j) => {
        const ta = tDeQ(o.llegan[j] as number);
        causas.push({ tipo: "valla", quienes: [lanes[k] as number], aviso: ta - 1.5, desde: ta - AVISO, hasta: ta + 4.5 });
      });
    } else {
      const t0 = tDeQ(o.q);
      // Las tardías (pulso corto) terminan antes de los tres segundos finales: su motivo a la vista dura lo que el pulso, no siete segundos, más el
      // rastro, porque el tope de aceleración puede correr el fin de verdad hasta un cuarto de segundo (`carrera-drama.test.ts`).
      const hasta = o.corta && o.tipo !== "viento" ? t0 + finDelEfecto({ tipo: o.tipo, corta: true }) + RASTRO : t0 + 7;
      causas.push({ tipo: o.tipo === "piedras" ? "piedra" : o.tipo === "escupida" ? "escupida" : "viento", quienes: (o.tipo === "escupida" ? [o.carriles[0] as number, o.escupe] : o.carriles).map((k) => lanes[k] as number), aviso: t0 - 1.5, desde: t0 - AVISO, hasta });
    }
  }

  /* ------------------------------------------------------- el momento decisivo */
  // A tres segundos de la meta la ganadora es una de las cuatro de adelante, y antes una más (la marcha pareja,
  // `docs/juegos/carrera.md`): el celular de quien mira no pasa de ahí sin saber que la sala ya pasó. Con tantos premios
  // como finalistas, quienes llegan a la recta son quienes ganan: la salida que deja solo a ellas ya los nombra.
  const quedanSolas = primeraQueDejaSoloPremiados(salidasDeLaCarrera(n, tandas, tiempos.echadas), new Set(ctx.ganadores), n);
  const decisivo = momentoDecisivo(tCrown - ANTES_DEL_CRUCE, quedanSolas);

  const premiadas = ctx.ganadores.filter((g) => lanes.includes(g)), horasFoto = horasDeLaFoto(premiadas.length, n);
  const datos: Datos = {
    nueva, n, names, cortos, final, lanes, gente, tiempos, orden, tVuelo, tNombres, tSalida, tAbre, tCarriles: t0Carriles, tCrown, tramos,
    dist, distAbre: dAbre, total, q, tDeQ, frac, cinta, t80, lider, duena, marcas, vivas, campeona, premiadas, horasFoto, fase, sucesos, cursor: (t: number): number => 1 - suave((t - (tCrown - CINTA_SIN_SENALAR - 0.3)) / 0.3), cambiosDePunta: cambios, lineasAdelante, tandas, tanda, causas,
    semillaRocas: Math.floor(ctx.azar("carrera:rocas") * 4294967296),
    semillaFilas: Math.floor(ctx.azar("carrera:filas") * 4294967296),
  };
  return {
    duracion: tCrown,
    decisivo,
    // Con el hocico a un paso de la cinta ya se sabe: la foto de llegada, que la enciende, viene después.
    seVe: Math.min(tCrown - ANTES_DE_TOCARLA, quedanSolas),
    arco,
    sentido: "derecha",
    normal: normalDe(n),
    // El cartel dice quién gana: desde la meta la caja del relator queda vacía, en las dos carreras. Entre la meta y el golpe no suena nada, ni los latidos del
    // foco: la dirección pide 0,4 s de silencio antes del golpe y los latidos terminaban pegados a él. Y el cartel cae con el golpe,
    // a menos de 100 ms de la luz, el acercamiento y la fanfarria (antes llegaba 0,33 s después).
    // Entre la meta y el golpe va la foto de llegada (`foto-de-llegada.ts`), que dura lo mismo con cualquier historia. Con el golpe se corta la cinta y el
    // color vuelve de una: sin penumbra, sin destello y sin papel picado, que es de la piñata.
    alCoronar: nueva ? { sinAnuncio: true, sinLatidos: true, cartelConGolpe: true } : { sinAnuncio: true, sinLatidos: true, cartelConGolpe: true, golpeEn: horasFoto.golpe, sinPenumbra: true, destello: 0, sinPapelitos: true, ...(premiadas.length > 1 ? { renglonesJuntos: true } : {}) },
    marcador,
    marcadorSalta: true,
    ...(premiadas.length > 1 && !nueva ? { quedanAlFinal: premiadas.length } : {}),
    // Las ocho corren hasta la meta: el contador no pasa de 8 a 1 de golpe. Se apaga desde T-3, cuando las fichas quedan iguales, y ya no vuelve.
    marcadorApagado: tCrown - CINTA_SIN_SENALAR,
    respuestas,
    siguen: siguenEnLaCarrera(n, salidasDeLaCarrera(n, tandas, tiempos.echadas)),
    momentos,
    guion,
    // `mitad` es el puesto (1 es la primera) de la ganadora a la mitad de la recta: lo lee `audit-emocion`, nadie más.
    marcas: { peloton: String(tiempos.echadas.length), clasificatoria: `${gente.length}/${n}`, mitad: String(vivas(tDeQ(0.5)).indexOf(campeona) + 1) },
    datos,
  };
}
