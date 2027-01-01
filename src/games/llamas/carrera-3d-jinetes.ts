import { MathUtils, Matrix4, Vector3, type Camera, type CanvasTexture, type Object3D, type Scene } from "three";
import type { Clave } from "../../personajes/clave";
import { clavesDeLasLineas } from "../../quien-es-quien";
import { ALTO, ASIENTO, crearGente, moldear, posar, type Distancia, type Gente, type Pose } from "../tres/gente/gente";
import type { LugarDeFiesta } from "../tres/fiesta";
import type { Postura } from "../tres/gente/poses";
import type { Vestuario } from "../tres/gente/a-medida";
import { hash } from "../tres/ids";
import type { PiezaSuya } from "../vineta/camara-3d";
import { conSuRopa } from "../vineta/con-su-ropa";
import { SIN_REFLEJO } from "./carrera-edicion";
import { DE_PIE, type LugarAlCostado } from "./carrera-3d-costado";
import type { RigLlama } from "./carrera-3d-llama";
import { TAM3D, ZC, type Corredora3D, type Quienes3D } from "./carrera-3d-mapa";
import { crearTendal, sentadoEnElPiso, type Tendal3D } from "./carrera-3d-picnic";
import { haciendo, type Haciendo, type Manta, type Picnic, type Turno } from "./carrera-picnic";
import { FESTEJA } from "./llama-marcha";

/**
 * La gente de la carrera: cada quien monta su llama, y quien se queda en el camino baja, tiende su aguayo y se queda de picnic. No hay nadie de relleno
 * ni nadie que desaparezca: cada muñeco es alguien de la lista, con la cara que tiene ahí, y a cada hora está en un solo lugar.
 *
 * Al arrancar se arma solo el grupo. Cada tanda se arma mientras la cámara todavía no la ve, y sus piezas se van moldeando antes, de a una cada dos
 * cuadros: así ni una lista de miles frena el arranque.
 *
 * No decide nada: quién corre, quién se queda y cuándo sale del plan (`carrera-picnic.ts`). Todos van con el mismo detalle a la misma distancia, y el
 * dorado es de quien ganó, recién con el golpe. La postura es función de la hora. En un equipo justo cambia menos veces por segundo, y nada más cambia.
 */

/** Lo que le pasa a una llama y le hace levantar el cuello hacia quien la monta, y cuánto se echa para atrás quien la monta, en radianes. */
const LEVANTAN: Readonly<Record<string, number>> = { escupe: 0.28, escupido: 0.26, escupida: 0.28, plantada: 0.18, piedra: 0.18 };
/** Cuánto mide quien monta, contra el muñeco entero, y dónde se sienta en el lomo, en unidades de la llama. */
export const TALLA = 0.74;
const LOMO = { x: -3, y: 51.5 };
/**
 * De frente, cuánto llega quien monta hacia un costado desde los pies de su llama, inclinado y con los brazos abiertos, en unidades de la llama: con esto
 * se abren los postes de la meta. Lo comprueba `carrera-nada-toca.test.ts`.
 */
export const SE_ASOMA = 36;
/** Lo que tarda en ponerse de pie, con el golpe, quien estaba sentado. */
const SE_PARA = 0.3;
/**
 * Cuánto le falta a cada uno para dejar su llama o su aguayo e irse a la tarima, de 1 a 0, a los `tau` segundos de la fiesta. Se van de un brinco
 * mientras la cámara viaja, cada uno a su tiempo, y a los 0,36 s ya no queda nadie acá: recién ahí empiezan a aparecer alrededor de quien ganó
 * (`tres/fiesta.ts`). Así nadie está en dos lugares.
 */
export const seQuedaAca = (persona: number, tau: number): number => 1 - MathUtils.smoothstep(tau, 0.04 + 0.14 * hash(persona, 241), 0.22 + 0.14 * hash(persona, 241));
/** Cuánto sube ese brinco, contra lo que mide quien brinca. */
const BRINCO = 0.6;

/** Dónde se queda cada uno, en este mundo: su picnic en el camino y sus lugares al costado (`carrera-3d-costado.ts`). `s` son las unidades por píxel. */
export interface PlanDeLaGente {
  picnic: Picnic;
  s: number;
  porton: readonly LugarAlCostado[];
  meta: readonly LugarAlCostado[];
}

export interface Jinetes3D {
  /** Dónde se queda cada uno. */
  acomodar(plan: PlanDeLaGente | null): void;
  /**
   * Un cuadro. `t` es la hora de las posturas, quieta si se pidió menos movimiento, y `hora` la del juego, que dice qué hace cada uno. `golpe`: si ya se sabe
   * quién ganó, y `desdeElGolpe`, hace cuánto. `angosta`: la pista de la vista de frente, que se angosta alrededor de `z`.
   */
  cuadro(e: { t: number; hora?: number; corren: readonly Corredora3D[]; rig(persona: number): RigLlama | undefined; ganan: readonly number[]; golpe: boolean; desdeElGolpe?: number; /** A quiénes se les acaba de echar la llama: se agarran la cabeza y se ríen. */ rien?: readonly number[] | undefined; /** A quiénes se está viendo de cerca en la viñeta: giran la cara hacia ahí. `desde`: de qué lado se los mira, en radianes. */ deCerca?: { readonly quienes: readonly number[]; readonly desde: number } | undefined; /** A quién se señala porque se queda: hacia ahí giran la cabeza los demás. */ miran?: { persona: number; x: number; y: number; z: number; k: number } | null; /** Los segundos de la fiesta de quien ganó, si ya empezó: los demás se van a la tarima. */ fiesta?: number; angosta?: { z: number; k: number } | null; camara: Camera; alto: number }): void;
  /** Si esa persona ya bajó el aguayo del lomo de su llama. */
  tendio(persona: number, hora: number): boolean;
  /** Dónde está quien monta, para la fiesta de quien ganó, o null si no se lo ve. */
  donde(persona: number, r: RigLlama | undefined): LugarDeFiesta | null;
  /** Deja de dibujarlo: desde acá lo lleva la fiesta. */
  sacar(persona: number): void;
  /** Mientras dura `pintar` se ve solo a esa persona. */
  sola(personas: readonly number[], pintar: () => void): void;
  /** Su parte de lo que se dibuja, y dónde tiene la cara: para verlo de cerca en la viñeta. Null si no se lo ve. */
  piezaDe(persona: number): { piezas: readonly PiezaSuya[]; cara: { x: number; y: number; z: number } } | null;
  /** Lo que se dibuja, para la foto de llegada. */
  readonly mallas: readonly Object3D[];
  liviana(on: boolean): void;
  destruir(): void;
}

/** `gente` es null mientras no hace falta: la de una tanda se arma antes de que la cámara llegue a verla. */
interface Sala { gente: Gente | null; quienes: readonly number[]; lugar: Map<number, number>; visto: number[]; hay: boolean[]; cambio: boolean }

/** Lo que hace con los brazos quien monta, en orden: así cada gesto tiene su número. */
const ARRIBA: readonly Pose[] = ["gana", "aplaude", "saluda", "lamenta"];
/** Cuánto tarda en repetirse lo que hace quien come, y cuánto dura cada bocado, en segundos. */
const RONDA_DE_COMER = 5.2, BOCADO = 1.15;
/** Con las manos en la cabeza, pero de risa. */
const seRie = (p: Postura): void => void (p.boca = 2);
/** Con un grupo de más gente que esto, todos empiezan con el muñeco más simple: se los ve chicos. */
const MUCHOS = 30;

/** Con qué clave se ve a cada línea: la misma que en la lista y en el cartel de quien gana. Las listas ya vistas las recuerda `quien-es-quien.ts`. */
export const clavesDe = (nombres: readonly string[]): readonly Clave[] => clavesDeLasLineas(nombres).map((c, i) => c ?? (`${i + 1}` as Clave));

/** Moldea a esta gente por partes: una pieza por vuelta, y como mucho ocho personas ya moldeadas. */
export function* porPartes(claves: readonly Clave[], distancia: Distancia, vestuario?: Vestuario): Generator<void> {
  for (let i = 0; i < claves.length; i += 8) {
    yield* moldear(claves.slice(i, i + 8), distancia, vestuario);
    yield;
  }
}

/**
 * De frente, para qué costado se asoma cada uno: los de una mitad de la pista para un lado y los de la otra para el otro, siempre hacia afuera. Así dos
 * vecinos nunca se inclinan uno contra el otro. Sale del carril y de nada más.
 */
export function ladosDeFrente(corren: readonly Pick<Corredora3D, "persona" | "y">[]): Map<number, -1 | 1> {
  const orden = [...corren].sort((a, b) => a.y - b.y || a.persona - b.persona);
  return new Map(orden.map((c, i) => [c.persona, 2 * i < orden.length - 1 ? -1 : 1]));
}

const NADIE = new Matrix4().makeScale(0, 0, 0);
const QUE: readonly Haciendo["que"][] = ["corre", "saluda", "baja", "desenrolla", "se sienta", "come", "mira", "costado", "fiesta"];

/** Lo que hace quien está sentado a la hora `t`: cuánto se lleva la mano a la boca, y si está saludando. Cada uno a su ritmo. */
export function comiendo(t: number, persona: number): { come: number; saluda: boolean } {
  const q = ((t + 5.2 * hash(persona, 231)) % RONDA_DE_COMER + RONDA_DE_COMER) % RONDA_DE_COMER;
  for (const desde of [0.3, 1.7]) if (q >= desde && q < desde + BOCADO) return { come: MathUtils.smoothstep(Math.min(q - desde, desde + BOCADO - q), 0, 0.4), saluda: false };
  return { come: 0, saluda: q > 3.2 };
}

/** Lo que una edición de la carrera le cambia a la gente: su ropa, y la luz del farol de su llama (`carrera-edicion.ts`). */
export interface DeEdicion { readonly vestuario?: Vestuario | undefined; readonly farol?: { readonly fuerza: number; readonly x: number; readonly y: number; readonly sentado: number } | undefined }

/** `fijos`: nadie cambia de detalle con la distancia ni se moldea nada de más. Es para la largada de la portada, con su cámara quieta. */
export function crearJinetes(escena: Scene, q: Quienes3D, liviano: boolean, tejido: { tela: CanvasTexture | null; manta(persona: number): number } = { tela: null, manta: () => 0xf0388f }, fijos = false, { vestuario, farol }: DeEdicion = {}): Jinetes3D {
  const claves = clavesDe(q.nombres);
  const salas: Sala[] = [], de = new Map<number, Sala>();
  let justo = liviano, doradas: readonly number[] = [];
  for (const [k, grupo] of q.grupos.entries()) {
    const quienes = grupo.filter((p) => !de.has(p));
    if (!quienes.length) continue;
    const sala: Sala = { gente: null, quienes, lugar: new Map(quienes.map((p, i) => [p, i])), visto: [], hay: quienes.map(() => false), cambio: true };
    for (const p of quienes) de.set(p, sala);
    salas.push(sala);
    if (!k) armar(sala);
  }
  /** De cada persona, su picnic, su turno y sus lugares al costado. */
  interface Suyo { manta?: Manta; turno?: Turno; porton?: LugarAlCostado | undefined; meta?: LugarAlCostado | undefined }
  let plan: PlanDeLaGente | null = null, tendal: Tendal3D | null = null, tendidos: number[] = [];
  const suyos = new Map<number, Suyo>();
  const m = new Matrix4(), giro = new Matrix4(), cabeza = new Matrix4(), sacados = new Set<number>(), p3 = new Vector3();

  /** Las del grupo se ven de lejos y de cerca, hasta el primer plano de quien gana. Las de las tandas, siempre de lejos. */
  function armar(s: Sala): Gente {
    const suyas = s.quienes.map((p) => claves[p] as Clave), gente = crearGente(suyas, s === salas[0] ? { distancia: suyas.length > MUCHOS ? "muylejos" : "lejos", cambia: !fijos, vestuario } : { distancia: "muylejos", vestuario });
    s.visto = s.quienes.map(() => NaN);
    s.hay = s.quienes.map(() => true);
    s.cambio = true;
    escena.add(gente.malla);
    return (s.gente = gente);
  }
  /** Lo que todavía va a hacer falta moldear, en el orden en que se lo va a ver. */
  const falta = (function* () {
    const de = (quienes: readonly number[]): Clave[] => quienes.map((p) => claves[p] as Clave);
    for (const s of salas.slice(1)) {
      yield* porPartes(de(s.quienes), "muylejos", vestuario);
      if (!s.gente) armar(s);
      yield;
    }
    // En un equipo justo nadie llega a verse tan grande.
    for (const d of ["lejos", "muylejos", "cerca"] as const) if (!justo) yield* porPartes(de(salas[0]?.quienes ?? []), d, vestuario);
  })();
  let turno = 0;

  /** La hora de la postura: cada persona cambia la suya en otro cuadro, y en un equipo justo, menos veces. */
  const compas = (t: number, i: number, veces: number): number => (Math.floor(t * veces + i * 0.618) - i * 0.618) / veces;

  const montar = (s: Sala, gente: Gente, c: Corredora3D, r: RigLlama, e: Pick<Parameters<Jinetes3D["cuadro"]>[0], "t" | "ganan" | "golpe" | "miran" | "rien" | "deCerca">, haciaDonde: number, queda: number): void => {
    const i = s.lugar.get(c.persona) as number, kind = c.momento?.kind, p = c.momento?.p ?? 0;
    // Acompaña a medias el cabeceo de la llama, se echa adelante al subir y atrás al caer, y se inclina hacia donde dobla.
    const salta = kind === "salto" || kind === "malsalto" ? 0.1 * Math.cos(Math.PI * MathUtils.clamp(p, 0, 1)) : 0;
    const frena = kind === "piedra" || kind === "plantada" ? 0.35 * Math.sin(Math.PI * MathUtils.clamp(p * 2, 0, 1)) : 0;
    // Cuando su llama se arrodilla queda derecho, y cuando ella levanta el cuello (festeja, escupe, se frena) le hace lugar.
    const cabecea = r.cuerpo.rotation.z, sigue = kind === "echada" ? 0.5 + 0.5 * MathUtils.smoothstep(p, 0, 0.4) : 0.5;
    const levanta = kind === "festejo" ? 0.18 * MathUtils.smoothstep(p, 0, 0.15) * (1 - MathUtils.smoothstep(p, FESTEJA, FESTEJA + 0.4)) : (LEVANTAN[kind ?? ""] ?? 0) * MathUtils.smoothstep(Math.min(p, 1 - p), 0, 0.15);
    // De frente, el cuello de su llama le tapaba la cara a todos: cada uno se asoma para afuera (`ladosDeFrente`).
    const asoma = haciaDonde * (0.4 + 0.02 * Math.sin(c.andar.fase * Math.PI * 2));
    m.copy(r.cuerpo.matrixWorld).multiply(giro.makeTranslation(LOMO.x, LOMO.y + BRINCO * ALTO * TALLA * (1 - queda), 0));
    m.multiply(giro.makeRotationZ(-sigue * cabecea - salta + frena + levanta)).multiply(giro.makeRotationX(MathUtils.clamp(c.andar.vira * 1.4, -0.3, 0.3) + asoma));
    m.multiply(giro.makeRotationY(Math.PI / 2)).multiply(giro.makeScale(TALLA * queda, TALLA * queda, TALLA * queda));
    gente.montar(i, m);
    if (farol) {
      p3.set(farol.x, farol.y, 0).applyMatrix4(r.cuerpo.matrixWorld);
      gente.alumbrar(i, farol.fuerza, [p3.x, p3.y, p3.z]);
    }
    s.hay[i] = s.cambio = true;
    const tq = compas(e.t, i, justo ? 15 : 60);
    const gana = e.golpe && e.ganan.includes(c.persona), rie = !e.golpe && !!e.rien?.includes(c.persona), arriba: Pose | undefined = gana ? "gana" : e.golpe ? "aplaude" : rie ? "lamenta" : kind === "echada" && p > 0.5 ? "saluda" : undefined;
    const cerca = !e.golpe && e.deCerca?.quienes.includes(c.persona) ? e.deCerca : null, lejos = 40;
    const mira = cerca ? { persona: s.quienes.length, x: r.raiz.position.x + lejos * Math.sin(cerca.desde), y: p3.setFromMatrixPosition(m).y + 0.6 * ALTO * TALLA * r.raiz.scale.x, z: r.raiz.position.z + lejos * Math.cos(cerca.desde), k: 1 } : e.miran && e.miran.persona !== c.persona && !e.golpe ? e.miran : null, clave = tq * 8 + (arriba ? (1 + ARRIBA.indexOf(arriba)) / 100 : 0) + (mira ? 1e5 * (mira.persona + 1) + Math.round(4 * mira.k) / 1000 : 0);
    // A quién se mira cuenta aparte de la hora: con menos movimiento la hora está quieta, y nadie giraba la cabeza.
    if (s.visto[i] === clave) return;
    s.visto[i] = clave;
    posar(gente, "monta", tq, i, { ...(arriba ? { arriba } : {}), ...(rie ? { arregla: seRie } : {}), ...(mira ? { mira: [mira.x, mira.y, mira.z] as const, atento: 0.85 * mira.k } : {}) });
  };

  /** ¿La cámara llega a ver a alguien de esta sala? Con aire de sobra: se arma un poco antes de que entre. */
  const laVen = (s: Sala, corren: ReadonlyMap<number, Corredora3D>, hora: number, e: { camara: Camera; angosta?: { z: number; k: number } | null }): boolean => {
    e.camara.updateMatrixWorld();
    return s.quienes.some((persona) => {
      if (sacados.has(persona)) return false;
      const a = haceEn(persona, hora), suyo = suyos.get(persona);
      if (a.que === "corre" || a.que === "saluda") return corren.has(persona);
      const alCostado = a.que === "fiesta" || a.que === "mira" || a.que === "costado", l = a.que === "fiesta" ? suyo?.meta : suyo?.porton, q = suyo?.manta;
      if (alCostado && l) p3.set(l.x, l.y, l.z);
      // Con miles de personas, quien no tiene lugar al costado no se dibuja: su grupo no hace falta por él.
      else if (!alCostado && q && plan) p3.set(q.x * plan.s, 0, q.y * plan.s * ZC);
      else return false;
      if (e.angosta) p3.z = e.angosta.z + (p3.z - e.angosta.z) * e.angosta.k;
      p3.applyMatrix4(e.camara.matrixWorldInverse);
      const delante = p3.z < 0;
      p3.applyMatrix4(e.camara.projectionMatrix);
      return delante && Math.abs(p3.x) < 1.5 && Math.abs(p3.y) < 1.8;
    });
  };

  /** A la altura del asiento de quien se sienta en el piso, sus pies quedan más abajo: se lo pone así de hundido. */
  const enElPiso = (gente: Gente, i: number, x: number, y: number, z: number, giro: number, escala: number, k: number): void => gente.poner(i, x, y - ASIENTO * escala * k, z, giro, escala);

  /** Quien ya no corre, o espera su turno: dónde está y qué hace. Devuelve si se lo ve. */
  const quedarse = (gente: Gente, i: number, persona: number, suyo: Suyo, a: Haciendo, e: Parameters<Jinetes3D["cuadro"]>[0], tq: number, queda: number): boolean => {
    const pl = plan as PlanDeLaGente, zDe = (z: number): number => (e.angosta ? e.angosta.z + (z - e.angosta.z) * e.angosta.k : z), gira = 0.22 * Math.sin(persona * 2.4);
    if (a.que === "mira" || a.que === "costado" || a.que === "fiesta") {
      const l = a.que === "fiesta" ? suyo.meta : suyo.porton;
      if (!l) return false;
      const escala = (DE_PIE / ALTO) * queda, z = zDe(l.z);
      if (a.que === "mira") {
        gente.poner(i, l.x, l.y, z, gira, escala);
        posar(gente, persona % 3 === 1 ? "saluda" : persona % 3 ? "quieto" : "alienta", tq, i);
        return true;
      }
      // Con el golpe todos se paran y aplauden.
      const sentado = e.golpe ? 1 - MathUtils.clamp((e.desdeElGolpe ?? Infinity) / SE_PARA, 0, 1) : 1, c = comiendo(tq, persona), anima = a.que === "fiesta" && persona % 3 === 0;
      enElPiso(gente, i, l.x, l.y + BRINCO * DE_PIE * (1 - queda), z - 0.15 * l.hondo * (e.angosta?.k ?? 1), gira, escala, sentado);
      if (e.golpe) posar(gente, "aplaude", tq, i, { desde: "sentado", k: 1 - sentado, arregla: (p) => sentadoEnElPiso(p, 0, sentado) });
      else posar(gente, "sentado", tq, i, { ...(anima ? { arriba: "alienta" as const } : c.saluda ? { arriba: "saluda" as const } : {}), arregla: (p) => sentadoEnElPiso(p, anima ? 0 : c.come) });
      return true;
    }
    const manta = suyo.manta as Manta, L = manta.esc * TAM3D * pl.s, escala = L * TALLA, x = manta.x * pl.s, z0 = (manta.y - manta.hondo / 2) * pl.s * ZC, hondo = manta.hondo * pl.s * ZC, lado = 0.2 * manta.ancho * pl.s, k = "k" in a ? a.k : 1;
    // De pie en el borde de la tela, y sentado del lado de la cabeza de su llama.
    const dePie = { x, z: z0 + 0.12 * hondo }, suSitio = { x: x - lado, z: z0 + 0.42 * hondo };
    if (a.que === "baja") {
      const r = e.rig(persona), va = MathUtils.smoothstep(k, 0, 1);
      if (r) p3.set(LOMO.x, LOMO.y, 0).applyMatrix4(r.cuerpo.matrixWorld);
      else p3.set(dePie.x, 0, dePie.z);
      gente.poner(i, MathUtils.lerp(p3.x, dePie.x, va), Math.max(0, (p3.y - ASIENTO * escala) * (1 - va * va) + 0.28 * Math.sin(Math.PI * k)), MathUtils.lerp(p3.z, dePie.z, va), (Math.PI / 2) * (1 - va), escala);
      posar(gente, "quieto", tq, i, { desde: "monta", k: va, arriba: "saluda" });
    } else if (a.que === "desenrolla") {
      gente.poner(i, dePie.x, 0, dePie.z, 0, escala);
      posar(gente, "junta", tq, i, { desde: "quieto", k: Math.min(1, 4 * k) });
    } else {
      const c = a.que === "come" ? comiendo(tq, persona) : { come: 0, saluda: false }, va = MathUtils.smoothstep(k, 0, 1);
      enElPiso(gente, i, MathUtils.lerp(dePie.x, suSitio.x, va), 0, MathUtils.lerp(dePie.z, suSitio.z, va), gira * va, escala, va);
      posar(gente, "sentado", tq, i, { ...(k < 1 ? { desde: "junta" as const, k: va } : {}), ...(c.saluda ? { arriba: "saluda" as const } : {}), arregla: (p) => sentadoEnElPiso(p, c.come, va) });
    }
    return true;
  };

  /** El aguayo de quien ya lo tendió. */
  const tender = (persona: number, suyo: Suyo, a: Haciendo): void => {
    const t = tendal as Tendal3D, pl = plan as PlanDeLaGente, l = a.que === "costado" ? suyo.porton : a.que === "fiesta" ? suyo.meta : undefined;
    // La comida aparece cuando la tela ya está en el piso. Quieta, se la deja de tocar.
    const abre = a.que === "desenrolla" ? a.k : a.que === "se sienta" || a.que === "come" || l ? 1 : 0, comida = a.que === "se sienta" ? MathUtils.smoothstep(a.k, 0, 1) : a.que === "come" || l ? 1 : 0;
    const visto = abre + 2 * comida + (l ? (a.que === "fiesta" ? 20 : 10) : 0);
    if (tendidos[persona] === visto) return;
    tendidos[persona] = visto;
    if (l) t.poner(persona, { x: l.x, y: l.y + 0.03, z: l.z - 0.5 * l.hondo, ancho: l.ancho, hondo: l.hondo, abre: 1, comida: 1, tamano: 0.4 * l.ancho * (DE_PIE / ALTO), corre: 0.1, adelante: 0.8 });
    else if (abre > 0 && suyo.manta) {
      const q = suyo.manta, hondo = q.hondo * pl.s * ZC;
      t.poner(persona, { x: q.x * pl.s, y: 0.05, z: q.y * pl.s * ZC - hondo / 2, ancho: q.ancho * pl.s, hondo, abre, comida, tamano: 0.95 * q.esc * TAM3D * pl.s * TALLA, corre: 0.22 * q.ancho * pl.s, adelante: 0.56 });
    } else t.sacar(persona);
  };

  const haceEn = (persona: number, hora: number): Haciendo => {
    const suyo = suyos.get(persona);
    return suyo && plan ? haciendo({ manta: suyo.manta, turno: suyo.turno, tFiesta: plan.picnic.tFiesta }, hora) : { que: "corre" };
  };

  return {
    get mallas() {
      return salas.flatMap((s) => s.gente?.malla ?? []);
    },
    liviana(on) {
      justo = on;
      tendal?.liviana(on);
    },
    acomodar(nuevo) {
      plan = nuevo;
      suyos.clear();
      tendidos = [];
      tendal?.destruir();
      tendal = null;
      for (const s of salas) s.visto.fill(NaN);
      if (!nuevo) return;
      // Al costado del portón, adelante los que todavía esperan su turno: los que ya salieron van a los lugares que siguen.
      const { mantas, turnos } = nuevo.picnic, enPorton = [...turnos.filter((x) => x.entra > -Infinity), ...turnos.filter((x) => x.entra === -Infinity)];
      enPorton.forEach((turno, i) => void suyos.set(turno.persona, { turno, porton: nuevo.porton[i] }));
      mantas.forEach((manta, i) => void suyos.set(manta.persona, { ...suyos.get(manta.persona), manta, meta: nuevo.meta[i] }));
      if (mantas.length) tendal = crearTendal(escena, tejido.tela, mantas.length, tejido.manta, justo);
    },
    tendio: (persona, hora) => !["corre", "mira", "saluda", "baja"].includes(haceEn(persona, hora).que),
    cuadro(e) {
      const { t, golpe } = e, hora = e.hora ?? t, corren = new Map(e.corren.map((c) => [c.persona, c])), lados = e.angosta && !golpe ? ladosDeFrente(e.corren.filter((c) => c.momento?.kind !== "echada")) : null;
      if (!fijos && turno++ % 2) falta.next();
      const oro = golpe ? e.ganan : [];
      if (oro.join() !== doradas.join()) {
        for (const p of new Set([...doradas, ...oro])) de.get(p)?.gente?.ganar(de.get(p)?.lugar.get(p) as number, oro.includes(p));
        doradas = [...oro];
      }
      for (const [k, s] of salas.entries()) {
        // Quienes están al costado cambian todos en el mismo cuadro, y menos veces: así su sala se sube a la placa de a ratos.
        const tq = compas(t, k, justo ? 6 : 15);
        const gente = s.gente ?? (k && !laVen(s, corren, hora, e) ? null : armar(s));
        s.quienes.forEach((persona, i) => {
          if (!gente) return void (tendal && suyos.has(persona) && tender(persona, suyos.get(persona) as Suyo, haceEn(persona, hora)));
          const c = corren.get(persona), suyo = suyos.get(persona), a = haceEn(persona, hora);
          let hay = false;
          const queda = e.fiesta === undefined ? 1 : seQuedaAca(persona, e.fiesta);
          if (sacados.has(persona) || queda <= 0) hay = false;
          else if (suyo && a.que !== "corre" && a.que !== "saluda") {
            // Mientras baja y desenrolla se mueve en cada cuadro. Después, a su ritmo.
            const seguido = a.que === "baja" || a.que === "desenrolla" || a.que === "se sienta" || queda < 1 || (golpe && (e.desdeElGolpe ?? Infinity) <= SE_PARA + 0.1);
            const hp = seguido ? t : tq, clave = hp * 8 + QUE.indexOf(a.que) / 100 + (golpe ? 0.005 : 0) + (e.angosta ? 0.002 : 0) + (seguido ? hora * 1e-4 : 0);
            if (s.visto[i] === clave && s.hay[i] !== undefined) hay = s.hay[i] as boolean;
            else {
              s.visto[i] = clave;
              hay = quedarse(gente, i, persona, suyo, a, e, hp, queda);
              // Sentado, la luz de su merienda le llega de abajo.
              if (farol) gente.alumbrar(i, farol.sentado);
              s.cambio = true;
            }
          } else if (c) {
            const r = e.rig(persona);
            if (r) {
              montar(s, gente, c, r, e, lados?.get(persona) ?? 0, queda);
              hay = true;
            }
          }
          if (!hay && s.hay[i]) {
            gente.montar(i, NADIE);
            s.visto[i] = NaN;
            s.cambio = true;
          }
          s.hay[i] = hay;
          if (tendal && suyo) tender(persona, suyo, a);
        });
        if (!gente) continue;
        // Los de una tanda que la cámara no ve no se mandan a la placa, y solo quien monta hace sombra de verdad.
        gente.malla.visible = s.hay.some(Boolean) && (!k || laVen(s, corren, hora, e));
        gente.malla.castShadow = !k || s.quienes.some((p) => corren.has(p));
        // Donde el piso es un espejo, igual: quienes miran desde los andenes no se reflejan, que con doscientas personas costaba otro tanto.
        if (farol) gente.malla.layers.set(gente.malla.castShadow ? 0 : SIN_REFLEJO);
        if (!gente.malla.visible) continue;
        if (!k && !fijos) gente.segun(e.camara, e.alto);
        if (s.cambio || !k) gente.fin();
        s.cambio = false;
      }
      tendal?.angostar(e.angosta ?? null);
      tendal?.fin();
    },
    donde(persona, r) {
      if (!r || !de.has(persona)) return null;
      const escala = r.raiz.scale.x * TALLA;
      p3.set(LOMO.x, LOMO.y, 0).applyMatrix4(r.cuerpo.matrixWorld);
      return { x: p3.x, y: p3.y - ASIENTO * escala, z: p3.z, giro: Math.PI / 2, alto: ALTO * escala };
    },
    piezaDe(persona) {
      const s = de.get(persona), i = s?.lugar.get(persona), gente = s?.gente;
      if (!s || !gente || i === undefined || !s.hay[i]) return null;
      const m = gente.agarre(i, "cabeza", cabeza);
      return { piezas: conSuRopa(gente, i), cara: { x: m.elements[12]!, y: m.elements[13]!, z: m.elements[14]! } };
    },
    sacar: (persona) => void sacados.add(persona),
    sola(personas, pintar) {
      const armadas = salas.flatMap((s) => (s.gente ? [{ s, gente: s.gente, visible: s.gente.malla.visible }] : []));
      const guardados = armadas.map(({ s, gente }) => {
        const suyos = personas.flatMap((p) => (de.get(p) === s ? (s.lugar.get(p) ?? []) : []));
        gente.malla.visible = suyos.length > 0;
        return suyos.length ? gente.soloA(suyos) : null;
      });
      try {
        pintar();
      } finally {
        for (const g of guardados) g?.();
        for (const a of armadas) a.gente.malla.visible = a.visible;
      }
    },
    destruir() {
      for (const s of salas) s.gente?.destruir();
      tendal?.destruir();
      tendal = null;
    },
  };
}
