import { Box3, DirectionalLight, Fog, Group, HemisphereLight, Matrix4, Object3D, PerspectiveCamera, Quaternion, Vector3, type Light, type Mesh, type Scene } from "three";
import { clave, type Clave } from "../../../personajes/clave";
import type { Dibujo } from "../../../premios-vivos/dibujos";
import type { Ajustes3D } from "../calidad";
import { aplicarPose, type Pose3D } from "../camara";
import { DE_FIESTA, type ConFiesta, type MundoDeFiesta, type ObsequioDeFiesta } from "../fiesta";
import { elegirMuneco } from "../gente/a-medida";
import { ALTO, crearGente, guardarMoldes, piezasQueFaltan, posar, yaMoldeada, type Distancia, type Gente } from "../gente/gente";
import { CENTRO } from "../gente/cabeza";
import type { Cosa } from "../gente/utileria";
import type { Postura } from "../gente/poses";
import { PERSONA_DE_ANTES } from "../figuras";
import { hash, sinAzarDeTres } from "../ids";
import { crearPremio } from "../premios/premios";
import { crearBrillos, crearFocos, crearGradas, crearHaces, crearPapeles, crearPisadas, crearSol, crearTarima, gemela } from "./cosas";
import { lugarPorDefecto, type MedioDelMundo } from "./lugares";
import { buscarAltura, HASTA_CUANTOS } from "./mirada";
import { ADELANTE, alcanza, aLasGradas, aparece, BAJO, brazosCerrados, dejaLoSuyo, escalonesDe, gestoDe, llegada, llegaQuienGana, luzDe, PASOS, pasoDeQuienGana, podiosDe, porFilaDe, SE_PLANTA, SEPARA, separaDe, suave, subeLaTarima, subenLasGradas, tardaEnSubir, tomaDe, viaje, type Lugar, type Podio } from "./pasos";
import { pancartaAnotada, type Encuadre, type EnPantalla, type QuienFesteja } from "./puente";
import type { Atras, CajaVista } from "./pancarta-lugar";
import { pancartaASalvo, type Pancarta } from "./puesto-de-la-pancarta";
import { tribunaDe, type Limite, type Tribuna } from "./tribuna";

/**
 * La fiesta de quien ganó, en el mundo del juego (#773). Se mete en el cuadro del motor después de que el juego acomodó lo suyo: pone
 * a la gente, mueve la cámara y sube la luz. No arma otro lienzo ni otro contexto, y no guarda nada de un cuadro al otro: la misma
 * hora pinta lo mismo.
 */

/** Lo que la fiesta usa del motor de un juego. */
export interface Mesa {
  readonly escena: Scene;
  readonly camara: PerspectiveCamera;
  readonly ajustes: Pick<Ajustes3D, "nivel" | "particulas" | "sombras">;
}

export interface FiestaDelMundo {
  /**
   * Lo que es igual para todos, antes de que se juegue. `premios`, uno por cada quien que gana en este show, aunque sean iguales, y
   * `null` si no tiene nombre. Acá solo se anota: se arma de a poco en los cuadros del juego, para no trabar ninguno. Los premios van
   * primero, con el título todavía en pantalla, porque son lo que más tarda de una sola vez. `juego`, el que se juega.
   */
  preparar(gente: readonly (Clave | null)[], premios: readonly (Dibujo | null)[], juego?: string): void;
  /** El golpe: desde acá la cámara y la luz son de la fiesta. */
  empezar(ganan: readonly QuienFesteja[], juego: string): void;
  /** Los de toda la noche. */
  reunir(ganan: readonly QuienFesteja[]): void;
  /** La hora y el lugar del próximo cuadro. */
  hora(tau: number, en: Encuadre): void;
  /**
   * Con el mundo ya acomodado: pone todo y la cámara. Devuelve lo que hay que deshacer después de dibujar. `medio`, el del mundo del
   * juego en su piso, que no se mueve con la cámara: de ahí sale dónde va la tarima si el juego no lo dice.
   */
  cuadro(pose: Pose3D, medio?: MedioDelMundo): (() => void) | null;
  podios(alLlegar?: boolean): EnPantalla[];
  /** Cuánto mide la pantalla, si la fiesta ya empezó. */
  medida(): { readonly w: number; readonly h: number } | null;
  /** Ya pasó lo mejor: desde acá va con menos cuadros por segundo, y medirlos no dice nada del aparato. */
  tranquila(): boolean;
  /** En el último cuadro se armó algo de la fiesta, o la placa lo vio por primera vez: lo que tardó no dice nada del aparato. */
  armando(): boolean;
  soltar(): void;
}

/**
 * Cuánta gente alrededor, y cuántas luces y papeles, según lo que aguanta el aparato. **Hasta sesenta están todos, siempre**: en uno
 * justo se simplifica el muñeco y cambia de postura menos veces por segundo, pero no se saca a nadie.
 */
const CUANTO = {
  alta: { gente: 100, porSegundo: 60, haces: 5, papeles: 420 },
  media: { gente: 72, porSegundo: 30, haces: 4, papeles: 240 },
  baja: { gente: 60, porSegundo: 12, haces: 2, papeles: 110 },
  minima: { gente: 60, porSegundo: 8, haces: 0, papeles: 40 },
} as const;
const HUECO = clave("Tinkazo") as Clave;
const TOPE_DE_PODIO = 24;
/** Hasta cuántos en el podio van con todo el detalle: con más se los ve más chicos. */
const DE_CERCA = 8;
/** Cuántos milisegundos de un cuadro del juego se usan para ir armando la fiesta. */
const POR_CUADRO = 4;
/** Cuántas piezas se moldean de antemano como mucho: con una lista larguísima, las que falten se hacen después del golpe. */
const TOPE_DE_PIEZAS = 240;
/** Si una pieza de cerca tarda más que esto, en milisegundos, en este aparato no hay ratos libres donde entre. */
const PIEZA_CARA = 12;
/** Si la fiesta arranca con esta hora o más, el movimiento está apagado: se dibuja una sola vez y no hay cuadros para ir armando. */
const DE_UNA_S = 1.3;
/** Cuánto tarda la cámara en pasar a la altura que eligió: llega casi junto con el viaje desde el juego (`viaje`). */
const SE_ACOMODA_S = 0.9;
/** Cuánto más tarde baja la pancarta si a esa hora se supo desde qué altura mira la cámara. `sube`, si va a otra: la tela llega cuando la cámara ya casi está. */
const loQueEspera = (hallada: number, sube: boolean): number => Math.max(0, hallada - SE_PLANTA.sale, sube ? hallada + 0.75 * SE_ACOMODA_S - SE_PLANTA.llega : 0);
/** Cuánto se suben los colores del premio: es lo primero que se tiene que entender, también en un patio de noche. */
const BRILLA = 1.7;
/** De qué tamaño es el premio en la mano: quien gana solo tiene lugar para uno bien grande, y en una fila apretada no toca al de al lado. */
const enLaMano = (cuantos: number, separa: number): number => (cuantos === 1 ? 0.86 : separa > SEPARA ? 0.76 : 0.7);
/** De qué lado lo levantan todos: hacia el mismo, así nadie se lo mete al de al lado. */
const DE_UN_LADO = 1;
/** Hasta dónde puede llegar un premio ancho hacia la cabeza, desde el medio de la mano. */
const HACIA_ADENTRO = 7.7;
/** Cuánto baja como mucho uno que tiene un hueco justo donde apoya. */
const HUECO_DE_LA_MANO = 4;
const DERECHO = new Quaternion();
/** Cuánto gira como mucho la cámara con varias personas en el podio. */
const CASI_QUIETA = 0.07;
/** Hasta dónde llega desde los pies el premio más alto de todos, sin el saltito: lo mide `pancarta.test.ts`. */
export const techoDelPremio = (cuantos: number): number => (cuantos > 1 ? 75 : 78);
/** Lo mismo sin el premio, y a qué distancia de su medio empieza el premio: hasta ahí, del otro lado, no hay nada más alto que su gorro. */
export const TECHO_DEL_GORRO = 67, DONDE_EMPIEZA_EL_PREMIO = 12;
/** Y a su costado, dónde termina su gorro y desde qué alto no hay nadie: por encima de los gorros de quienes miran desde la fila de adelante. */
export const AL_COSTADO_DEL_GORRO = -18, SOBRE_QUIENES_MIRAN = 53;
/** Hasta dónde llega un gorro, desde los pies, y el aire que le queda arriba en la pantalla, en partes de su alto. */
const GORRO = ALTO + 9, AIRE = 0.02;

const apoyos = new WeakMap<object, readonly [number, number, number, number]>();
/**
 * Cómo apoya un premio en la palma: cuánto se corre hacia afuera (uno ancho, para no tocar la cabeza, y uno parado en su punta, para que
 * la punta quede en la mano), cuánto baja si justo ahí tiene un hueco, y cuánto va hacia atrás si lo que apoya está adelante. Los
 * iguales comparten su forma: se mide una sola vez. `mide`, su tamaño en la mano.
 */
function apoyo({ malla: { geometry } }: Cosa, mide: number): readonly [corre: number, baja: number, atras: number, mide: number] {
  const hecho = apoyos.get(geometry);
  if (hecho?.[3] === mide) return hecho;
  const p = geometry.getAttribute("position"), puntos = Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)] as const);
  let medio = 0, punta = -Infinity, abajo = HUECO_DE_LA_MANO, cerca = Infinity, lejos = -Infinity;
  for (const [x, y] of puntos) {
    medio = Math.max(medio, Math.abs(x));
    if (y < 2) punta = Math.max(punta, x);
  }
  const corre = Math.max(0, medio - HACIA_ADENTRO / mide, 1.5 - punta), enLaPalma = puntos.filter(([x]) => Math.abs(x + corre) <= 3);
  for (const [, y] of enLaPalma) abajo = Math.min(abajo, y);
  for (const [, y, z] of enLaPalma) if (y <= abajo + 1.5) [cerca, lejos] = [Math.min(cerca, z), Math.max(lejos, z)];
  const hecha = [corre * mide, abajo * mide, (cerca > 0 && cerca < 99 ? cerca : lejos < 0 && lejos > -99 ? lejos : 0) * mide, mide] as const;
  apoyos.set(geometry, hecha);
  return hecha;
}
/**
 * El peso del premio al recibirlo: la mano cede, las rodillas acompañan, y lo sube de un envión. En una fila apretada el puño de la otra
 * mano festeja más cerca de su cara: a la altura del premio de al lado se tocaban.
 */
const alRecibirlo = (peso: number, juntos: boolean) => (s: Postura): void => {
  const corre = (b: Postura["brazos"][number], x: number, y: number): Postura["brazos"][number] => ({ ...b, mano: [b.mano[0] + x, b.mano[1] + y, b.mano[2]] }), [a, b] = s.brazos, x = juntos ? -3 : 0, y = juntos ? -7 : 0;
  s.brazos = s.alza > 0 ? [corre(a, 0, -5 * peso), corre(b, x, y)] : [corre(a, x, y), corre(b, 0, -5 * peso)];
  s.estira -= 0.07 * peso;
};

/** Lo que se arma una vez y se repite (`gemela`). */
type Pieza = Cosa & { alDia?(): void };

interface Festeja {
  readonly quien: QuienFesteja;
  readonly podio: Podio;
  readonly de: Lugar & { readonly giro: number; readonly tam: number; readonly salta?: number | undefined };
  /** Ya estaba de oro en el juego: así corre a su podio. */
  readonly deOro: boolean;
  /** No estaba en la escena del juego: aparece creciendo. */
  readonly nuevo: boolean;
  readonly premio: Pieza | null;
  readonly obsequio: ObsequioDeFiesta | null;
  /** Lo de su historia, si lo tenía en la mano y llega un premio: lo deja a sus pies, de ese lado y a esa altura, y levanta el premio. */
  readonly alPiso: { readonly lado: number; readonly alto: number } | null;
  /** De qué lado de la pantalla tiene en alto el premio o, si no hay, lo suyo. */
  readonly lado: number;
  readonly tarima: Pieza | null;
  /** Hasta dónde llega lo que lleva en la cabeza, desde sus pies. Cero si no lleva nada. */
  readonly corona: number;
}
/**
 * Algo que falta armar. Si el golpe llega antes, las `luces` se hacen ahí, del `podio previo` se hace solo lo que toca, y la `gente`
 * sigue en los cuadros que vienen: el del golpe no carga con todo.
 */
interface Tarea {
  readonly de: "luces" | "podio previo" | "gente" | "piezas" | "podio";
  readonly hace: () => void;
}

export function crearFiesta(mesa: Mesa, vista: ConFiesta): FiestaDelMundo {
  const grupo = new Group(), sueltan = new Set<{ dispose(): void }>();
  /** Lo que aguanta el aparato ahora: baja en el medio del juego si no llega. */
  const n = (): (typeof CUANTO)[keyof typeof CUANTO] => CUANTO[mesa.ajustes.nivel];
  const guardar = <T extends { dispose(): void }>(x: T): T => {
    sueltan.add(x);
    return x;
  };
  grupo.visible = false;
  mesa.escena.add(grupo);
  let gente: Gente | null = null, todas: Clave[] = [], claves: Clave[] = [], personas: number[] = [], sonDe: number[] = [], deNivel = mesa.ajustes.nivel, preparada = false, calentar = 0, tareas: Tarea[] = [];
  /** Lo que se hace solo si al aparato le sobra tiempo. */
  let sobran: (() => void)[] = [], rato = 0, armo = false;
  /** Si la gente se terminó de armar después del golpe, cuánto más tarde llega. */
  let demora = 0;
  const premios = new Map<Dibujo, Pieza[]>();
  let haces: ReturnType<typeof crearHaces> | null = null, papeles: ReturnType<typeof crearPapeles> | null = null, sol: ReturnType<typeof crearSol> | null = null, focos: ReturnType<typeof crearFocos> | null = null, brillos: ReturnType<typeof crearBrillos> | null = null, pisadas: ReturnType<typeof crearPisadas> | null = null, gradas: ReturnType<typeof crearGradas> | null = null;
  const tarimas: Pieza[] = [];
  /** La pancarta de quien pone los premios, si el sorteo lleva su marca. Baja aparte: se toma apenas está, y nunca después del golpe. */
  let pancarta: Pancarta | null = null;
  const traerLaPancarta = (): void => {
    const hace = pancarta ? null : pancartaAnotada(), suya = hace && pancartaASalvo(hace);
    if (!suya) return;
    pancarta = guardar(suya);
    grupo.add(pancarta.grupo);
    adelante();
    calienta();
  };

  let mundo: MundoDeFiesta | null = null, quienes: Gente | null = null, festejan: Festeja[] = [], juegoEs = "", pendiente: readonly QuienFesteja[] | null = null, ganaron: readonly QuienFesteja[] = [], recien = false;
  /** El juego dijo su lugar, y dónde quedó la tarima. */
  let loDijo = false, plantada = "";
  /** Si la pantalla está parada, como un celular, y cómo estaba cuando se armó el podio. */
  const esParada = (): boolean => !!en && en.H > en.W * 1.05;
  let parado = false;
  /** A quiénes ya no dibuja el juego. */
  const sacados = new Set<number>();
  /** Ganan varias personas a la vez. En un juego con su gente y `gradasConVarios`, los demás salen de donde estaban y van a las gradas: `salen`, desde dónde. */
  let varios = false, salen: Map<number, Lugar & { readonly giro: number; readonly tam: number }> | null = null;
  /** Cuánto lugar tiene cada quien en el podio. */
  let separa: number = SEPARA;
  let tau = 0, en: Encuadre | null = null, desdeLaFiesta = false, viejos: Object3D[] = [];
  let pantalla: EnPantalla[] = [];
  /** Hasta dónde llega el gorro de cada quien que ganó en este cuadro. */
  let cabezas: Vector3[] = [];
  const m = new Matrix4(), v = new Vector3(), luces: { luz: Light; era: number }[] = [];

  /** Un premio para alguien: el que ya está armado si nadie lo tiene, u otro igual. */
  const unPremio = (cual: Dibujo, usados: Set<Cosa>): Pieza => {
    const hay = premios.get(cual) ?? [];
    let suyo = hay.find((c) => !usados.has(c));
    if (!suyo) {
      // Los iguales comparten su forma: se moldea una sola vez.
      suyo = guardar(hay[0] ? gemela(hay[0]) : crearPremio(cual, BRILLA));
      premios.set(cual, [...hay, suyo]);
      grupo.add(suyo.malla);
    }
    usados.add(suyo);
    return suyo;
  };
  /** Lo que ya está armado del podio. Si se saltó el juego puede faltar alguna tarima del medio. */
  const cosasDelPodio = (): Pieza[] => [...tarimas.filter(Boolean), ...[...premios.values()].flat()];
  const unaTarima = (i: number): Pieza => {
    // La primera es la grande, para quien gana solo. Las demás, del podio de varios.
    const hay = tarimas[i];
    if (hay) return hay;
    const nueva = guardar(i > 1 ? gemela(unaTarima(1)) : crearTarima(i ? 20.5 : 31, i ? 20 : 11));
    tarimas[i] = nueva;
    grupo.add(nueva.malla);
    return nueva;
  };

  const anotar = (de: Tarea["de"], ...hacen: (() => void)[]): void => {
    // Las piezas de los demás esperan a todo lo otro.
    const espera = de === "piezas" ? -1 : tareas.findIndex((t) => t.de === "piezas");
    tareas.splice(espera < 0 ? tareas.length : espera, 0, ...hacen.map((hace) => ({ de, hace })));
  };
  /** Se dibuja una vez donde nadie lo ve: los sombreadores y las mallas ya están en la placa cuando llega el golpe. */
  const calienta = (): void => void (mundo || (calentar = 1));
  /** La luz de atrás va sobre el mundo, y todos los de la fiesta, sobre ella. */
  const adelante = (): void => grupo.traverse((o) => void (o.renderOrder || (o.renderOrder = ADELANTE)));
  /** La gente que mira, según lo que aguanta el aparato. Si bajó en el medio del juego se arma otra, más liviana, y mientras tanto queda la de antes. */
  const laGente = (): void => {
    const { nivel } = mesa.ajustes, tope = n().gente, van = todas.length <= tope ? todas : Array.from({ length: tope }, (_, i) => todas[Math.floor((i * todas.length) / tope)] as Clave);
    const distancia: Distancia = nivel === "alta" || (nivel === "media" && van.length <= 40) ? "lejos" : "muylejos", vieja = gente;
    deNivel = nivel;
    tareas = tareas.filter((t) => t.de !== "gente");
    if ((vista.conSuGente && !(vista.gradasConVarios && varios)) || !van.length) return;
    const suyas = todas.length <= tope ? personas : van.map((_, i) => personas[Math.floor((i * todas.length) / tope)] as number);
    // Desde ya se sabe quiénes van: la cámara y las gradas les guardan el lugar aunque lleguen después del golpe.
    if (!vieja) [claves, sonDe] = [van, suyas];
    anotar("gente", ...piezasQueFaltan(van, distancia, vista.vestuario), () => {
      if (vieja) {
        vieja.destruir();
        sueltan.delete(vieja);
      }
      [claves, sonDe] = [van, suyas];
      gente = guardar(crearGente(van, { distancia, vestuario: vista.vestuario }));
      grupo.add(gente.malla);
      if (!mundo) return;
      // Si se la vio faltar, entra ahora. A quien abre la fiesta ya empezada, o con el movimiento apagado, se la muestra en su lugar.
      demora = recien ? 0 : Math.max(0, tau - 0.3);
      tribuna = null;
      adelante();
    }, calienta);
  };

  /** El papel picado, escondido hasta su hora: si se armara en el golpe, la placa tendría que conocerlo en ese cuadro. */
  const losPapeles = (): void => {
    papeles = guardar(crearPapeles(n().papeles));
    papeles.pintar(-1, 1);
    grupo.add(papeles.malla);
  };

  const preparar: FiestaDelMundo["preparar"] = (todos, cuales, juego = "") => {
    if (preparada) return;
    preparada = true;
    personas = todos.flatMap((c, i) => (c ? [i] : []));
    todas = personas.map((i) => todos[i] as Clave);
    varios = cuales.length > 1;
    guardar({ dispose: guardarMoldes() });
    anotar("luces", () => {
      haces = guardar(crearHaces(n().haces));
      sol = guardar(crearSol(118));
      focos = guardar(crearFocos(TOPE_DE_PODIO));
      brillos = guardar(crearBrillos(TOPE_DE_PODIO));
      pisadas = guardar(crearPisadas(CUANTO.alta.gente + TOPE_DE_PODIO));
      gradas = guardar(crearGradas(40));
      grupo.add(gradas.malla, haces.grupo, sol.malla, focos.malla, brillos.malla, pisadas.malla);
      if (lugarPorDefecto(juego, { x: 0, z: 0 }).cae === "mistura") losPapeles();
    });
    // Todo lo del podio, uno por cada quien que gana: cuántos son se sabe desde antes, y no dice quién es cada uno.
    const usados = new Set<Cosa>(), suben = Math.min(cuales.length, TOPE_DE_PODIO);
    anotar("podio previo", ...cuales.slice(0, suben).map((cual) => () => void (cual && unPremio(cual, usados))), ...Array.from({ length: suben > 1 ? suben + 1 : 1 }, (_, i) => () => void unaTarima(i)));
    laGente();
    if (!todas.length || vista.conSuGente) anotar("podio previo", calienta);
    // Y las piezas con que cualquiera de la lista subiría al podio. Son las mismas gane quien gane. Las de cerca cuestan cuatro veces
    // más y casi ninguna se usa: solo en un aparato que va sobrado, y en sus ratos libres. En los demás, después del golpe.
    anotar("piezas", ...piezasQueFaltan(todas, "lejos", vista.vestuario).slice(0, TOPE_DE_PIEZAS));
    if (mesa.ajustes.nivel === "alta" && suben <= DE_CERCA) sobran = piezasQueFaltan(todas, "cerca", vista.vestuario).slice(0, TOPE_DE_PIEZAS);
    enRatosLibres();
  };
  const sinRatosLibres = (): void => {
    if (rato) cancelIdleCallback(rato);
    rato = 0;
    sobran = [];
  };
  const enRatosLibres = (): void => {
    if (!sobran.length || typeof requestIdleCallback !== "function") return;
    let caras = 0;
    rato = requestIdleCallback(function sigue(queda) {
      rato = 0;
      if (mesa.ajustes.nivel !== "alta") sobran = [];
      while (!tareas.length && sobran.length && queda.timeRemaining() > PIEZA_CARA / 2) {
        const antes = performance.now();
        sinAzarDeTres(sobran.shift() as () => void);
        // La primera paga lo suyo. Con otra así, no hay lugar.
        if (performance.now() - antes > PIEZA_CARA && ++caras > 1) sobran = [];
      }
      if (sobran.length) rato = requestIdleCallback(sigue);
    });
  };
  /** Un poco de lo que falta: al menos una cosa, y las que entren en un pedacito del cuadro. */
  const armarUnPoco = (): void => {
    armo = true;
    const hasta = performance.now() + POR_CUADRO;
    do tareas.shift()?.hace();
    while (tareas.length && performance.now() < hasta);
  };

  /** De un lugar del mundo a uno de la tarima. */
  const alPie = (x: number, y: number, z: number): Vector3 => v.set(x, y, z).applyMatrix4(m.copy(grupo.matrixWorld).invert());

  /** Cuánto baja cada cosa desde su cero. Se mide una sola vez, recién hecha: el podio se arma otra vez con la cosa ya apoyada en él. */
  const bajan = new WeakMap<Object3D, number>();
  const cuantoBaja = (cosa: Object3D): number => {
    const baja = bajan.get(cosa) ?? -new Box3().setFromObject(cosa).min.y;
    bajan.set(cosa, baja);
    return baja;
  };
  /** Hasta dónde llega lo de la cabeza desde donde se agarra. Un juego lo puede prestar adentro de su mundo, que va a otra escala: se mide contra la cosa misma. */
  const alturaDe = (cosa: Object3D): number => {
    const caja = new Box3(), suya = new Box3();
    cosa.updateWorldMatrix(true, true);
    const deVuelta = cosa.matrixWorld.clone().invert();
    cosa.traverse((o) => {
      const { geometry } = o as Mesh;
      if (!geometry) return;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      caja.union(suya.copy(geometry.boundingBox as Box3).applyMatrix4(m.multiplyMatrices(deVuelta, o.matrixWorld)));
    });
    return caja.isEmpty() ? 0 : caja.max.y;
  };
  /** Los muñecos del podio, con lo que lleva cada uno. */
  const vestirElPodio = (distancia: Distancia): void => {
    if (quienes) {
      quienes.destruir();
      sueltan.delete(quienes);
    }
    const suyos = quienes = guardar(crearGente(festejan.map((f) => f.quien.clave ?? HUECO), { distancia, vestuario: vista.vestuario }));
    grupo.add(suyos.malla);
    festejan.forEach(({ obsequio, alPiso }, i) => {
      // Lo que deja a sus pies lo mueve la fiesta. Lo demás sigue a quien lo lleva.
      if (obsequio && alPiso) {
        // Un juego puede prestar otra vez lo mismo, y si antes fue en una mano quedaba clavado donde estaba esa mano.
        obsequio.cosa.matrixAutoUpdate = true;
        suyos.malla.add(obsequio.cosa);
      } else if (obsequio) suyos.sostener(i, obsequio.cosa, obsequio.donde);
    });
    adelante();
  };
  /**
   * Pone la tarima donde dice el mundo. Si se gira el celular con el estadio abierto, el juego arma otra vez el suyo y su medio cambia
   * de lugar: la tarima va con él.
   */
  const plantar = (): void => {
    if (!mundo) return;
    const { x, y, z, giro, alto } = mundo.lugar, donde = [x, y, z, giro, alto].join();
    if (donde === plantada) return;
    plantada = donde;
    grupo.position.set(x, y, z);
    grupo.rotation.y = giro;
    grupo.scale.setScalar(alto / ALTO);
    grupo.updateMatrixWorld(true);
    tribuna = null;
  };

  const acomodar = (ganan: readonly QuienFesteja[]): void => {
    if (!mundo) return;
    // Con todos juntos al final de la noche, el podio es de varios aunque en este juego haya ganado una sola persona.
    if (ganan.length > 1 && !varios) {
      varios = true;
      if (vista.conSuGente) laGente();
    }
    const { lugar, sinTarima } = mundo, van = ganan.slice(0, TOPE_DE_PODIO), solo = van.length === 1, esc = lugar.alto / ALTO, usados = new Set<Cosa>();
    for (const c of cosasDelPodio()) c.malla.visible = false;
    for (const f of festejan) if (f.obsequio) f.obsequio.cosa.visible = false;
    // Si solo giró la pantalla, cada quien sigue viniendo de donde venía.
    const antes = new Map(festejan.map((f) => [f.quien, f]));
    parado = esParada();
    const podios = podiosDe(van.length, porFilaDe(van.length, parado), (separa = separaDe(van.length, parado)), sinTarima);
    mundo.alArmarPodio?.(podios);
    // El juego puede haber corrido el lugar para que entren: de dónde sale cada quien se mide desde ahí, y nadie salta lejos de donde estaba.
    plantar();
    festejan = van.map((quien, i): Festeja => {
      const era = antes.get(quien), podio = podios[i] as Podio, suyo = era || desdeLaFiesta || quien.persona < 0 ? null : (mundo?.gente?.donde(quien.persona) ?? null), cual = quien.persona < 0 ? 500 + i : quien.persona, lado = hash(cual, 77) < 0.5 ? -1 : 1;
      let de: Festeja["de"];
      if (era) de = era.de;
      else if (suyo) {
        const p = alPie(suyo.x, suyo.y, suyo.z);
        de = { x: p.x, y: p.y, z: p.z, giro: suyo.giro - lugar.giro, tam: suyo.alto / ALTO / esc, salta: suyo.salta && suyo.salta / esc };
      } else if (desdeLaFiesta) de = { ...podio, giro: 0, tam: 1 };
      // Aparece al lado de su podio y no entre la cámara y la tarima, que al principio está cerca: taparía todo de espaldas.
      else de = solo ? { x: lado * (46 + 6 * hash(cual, 78)), y: 0, z: 6, giro: -lado * 0.5, tam: 1 } : { x: podio.x + separa / 2, y: 0, z: podio.z + 17, giro: -0.5, tam: 1 };
      const deOro = era ? era.deOro : !!suyo && mundo?.gente?.yaDeOro?.(quien.persona) === true;
      // Desde acá lo dibuja la fiesta, y nadie está dos veces: tampoco los de los premios de antes, que miraban con la gente.
      if (quien.persona >= 0 && !sacados.has(quien.persona)) {
        sacados.add(quien.persona);
        mundo?.gente?.sacar(quien.persona);
      }
      const premio = quien.premio ? unPremio(quien.premio, usados) : null, tarima = sinTarima && solo ? null : unaTarima(solo ? 0 : i + 1), obsequio = era ? era.obsequio : (mundo?.obsequio?.(i, quien.persona) ?? null);
      if (tarima) {
        tarima.malla.visible = true;
        tarima.malla.position.set(podio.x, podio.y - (solo ? 11 : 20), podio.z);
      }
      // Se mide apenas llega, vaya o no al piso: si el juego lo presta otra vez ya cuelga de una mano, y daba lo alto de esa mano.
      const enLaHabil = obsequio?.donde === "habil" ? { lado: elegirMuneco(quien.clave ?? HUECO).lado === "derecha" ? -1 : 1, alto: cuantoBaja(obsequio.cosa) } : null, alPiso = premio || obsequio?.seVa ? enLaHabil : null;
      // Una pluma larga llega más arriba que el premio, y la pancarta empieza después.
      const corona = era ? era.corona : pancarta && obsequio?.donde === "cabeza" ? CENTRO + alturaDe(obsequio.cosa) + 2 : 0;
      if (obsequio) obsequio.cosa.visible = false;
      return { quien, podio, de, deOro, nuevo: era ? era.nuevo : !suyo && !desdeLaFiesta, premio, obsequio, alPiso, lado: premio ? DE_UN_LADO : (enLaHabil?.lado ?? DE_UN_LADO), tarima, corona };
    });
    // Con todo el detalle si sus piezas ya están. Si no, entran con menos y se cambian en los cuadros que siguen: el del golpe no espera.
    const suyas = festejan.map((f) => f.quien.clave ?? HUECO), detalle = mesa.ajustes.nivel !== "baja" && van.length <= DE_CERCA, ya = yaMoldeada(suyas, "cerca", vista.vestuario), otras = tareas.filter((t) => t.de !== "podio");
    vestirElPodio(detalle && ya ? "cerca" : "lejos");
    tareas = [];
    if (detalle && !ya) anotar("podio", ...piezasQueFaltan(suyas, "cerca", vista.vestuario), () => vestirElPodio("cerca"));
    tareas.push(...otras);
    // Otro podio es otra pantalla, con otro título: la pancarta se acomoda de nuevo.
    tribuna = acomodada = null;
    focos?.poner(festejan.flatMap((f) => (f.tarima ? [{ ...f.podio, radio: solo ? 31 : 20.5 }] : [])));
  };

  /** El podio con el premio arriba: lo que la cámara muestra entero aunque no haya nadie más. */
  const delPodio = (): { alto: number; ancho: number } => {
    const medio = Math.max(...festejan.map((f) => Math.abs(f.podio.x)));
    return { alto: Math.max(...festejan.map((f) => f.podio.y)) + BAJO + ALTO + (festejan.some((f) => f.premio) ? 24 : 19), ancho: festejan.length === 1 ? 79 : 2 * medio + separa + 13 };
  };
  /** Dónde se para cada quien en esta pantalla. Se vuelve a pensar solo si cambió la pantalla o el podio. */
  let tribuna: Tribuna | null = null, para = "", quedan: number[] = [];
  /** Si en esta pantalla la pancarta entró. Y lo último que acomodó: cuando llega la gente, o el juego corre lo suyo, el lugar es el mismo y no se busca otra vez. */
  let conTela = false, acomodada: { readonly cual: string; readonly tribuna: Tribuna } | null = null;
  const ultimas: number[] = [];
  const laTribuna = (e: Encuadre): Tribuna => {
    const { W, H, libre } = e, tapas = e.tapas ?? [], clave = [W, H, libre.w, libre.h, ...tapas.flatMap((x) => [x.w, x.h])].map(Math.round).join();
    if (tribuna && para === clave) return tribuna;
    const ganaron = new Set(festejan.map((f) => f.quien.clave)), esc = mundo ? mundo.lugar.alto / ALTO : 1, { alto: solo, ancho } = delPodio(), ventana = H / (libre.h * 0.97), aspecto = (ventana * libre.w * 0.97) / H, conPremio = festejan.some((f) => f.premio);
    quedan = claves.map((_, i) => i).filter((i) => !ganaron.has(claves[i] ?? null));
    const podio = festejan.map((f) => f.podio), pedir = (base: number, cajas?: (alto: number) => readonly CajaVista[], limite?: Limite): Tribuna => tribunaDe(quedan.length, {
      base, minimo: ancho, ventana, aspecto, pancarta: cajas, limite, tope: mundo?.ancho ? mundo.ancho / esc : Infinity,
      elevacion: mundo?.elevacion ?? DE_FIESTA.elevacion, podio, conPremio,
      esquinas: tapas.map((x) => ({ ancho: (x.w - libre.x) / libre.w, alto: (x.h - libre.y) / libre.h })),
    });
    if (pancarta) {
      const [una] = festejan, o = { base: Math.max(solo, ancho / aspecto), podio, techo: Math.max(...festejan.map((f) => f.podio.y + Math.max(conPremio ? techoDelPremio(festejan.length) : TECHO_DEL_GORRO, f.corona))), ...(una?.premio && festejan.length === 1 ? { alLado: { lado: una.lado, hasta: DONDE_EMPIEZA_EL_PREMIO, techo: una.podio.y + Math.max(TECHO_DEL_GORRO, una.corona), ...(una.corona ? {} : { costado: { hasta: AL_COSTADO_DEL_GORRO, techo: una.podio.y + SOBRE_QUIENES_MIRAN } }) } } : {}), elevacion: (alturaDeLaTela = seBusca() && alturaPara === clave ? altura.a : laDelMundo()), vuelta: suVuelta(), gente: vista.conSuGente && !(vista.gradasConVarios && varios) ? losDelJuego() : null };
      // De la gente alcanza con cuánta es y dónde está en total: con miles, escribir el lugar de cada quien era lo que más tardaba.
      const { gente: suya, ...resto } = o, cual = JSON.stringify([clave, libre.x, libre.y, quedan.length, conPremio, (mundo?.ancho ?? 0) / esc, resto, suya && [suya.length, suya.reduce((q, p, i) => q + (p.x + 3 * p.y + 7 * p.z + 11 * p.tam) * (1 + (i % 17)), 0)]]);
      if (acomodada?.cual !== cual) acomodada = { cual, tribuna: pancarta.acomodar(e, o, pedir) };
      tribuna = acomodada.tribuna;
      conTela = pancarta.enPantalla(tribuna.alto) !== null;
      mundo?.conPancarta?.(conTela);
    } else tribuna = pedir(solo);
    if (salen?.size) {
      const deX = (i: number): number => salen?.get(sonDe[i] as number)?.x ?? 0, enX = tribuna.lugares.map((l, j) => ({ j, x: l.x })).sort((a, b) => a.x - b.x || a.j - b.j), filas = [...quedan].sort((a, b) => deX(a) - deX(b) || a - b);
      enX.forEach(({ j }, m) => void (quedan[j] = filas[m] as number));
    }
    para = clave;
    ultimas.length = 0;
    gradas?.poner([...escalonesDe(festejan.map((f) => f.podio)), ...tribuna.gradas]);
    for (let i = 0; i < (gente?.cuantos ?? 0); i++) gente?.poner(i, 0, 0, 0, 0, 0);
    return tribuna;
  };

  /** Quienes no ganaron y siguen donde los tenía el juego, en las unidades del muñeco y desde la tarima. */
  const losDelJuego = (): Atras[] => {
    const esc = mundo ? mundo.lugar.alto / ALTO : 1;
    return personas.flatMap((i) => {
      const q = sacados.has(i) ? null : mundo?.gente?.donde(i), p = q && alPie(q.x, q.y, q.z);
      return q && p ? [{ x: p.x, y: p.y, z: p.z, tam: q.alto / ALTO / esc }] : [];
    });
  };
  /** Los del juego pasan a la fiesta: cada quien sale de donde estaba, y el juego deja de dibujarlo. Una sola vez, cuando sus muñecos ya están. */
  const pasarALasGradas = (): void => {
    if (salen || !gente || !vista.conSuGente || !mundo) return;
    salen = new Map();
    const { lugar } = mundo, esc = lugar.alto / ALTO;
    for (const persona of personas) {
      if (sacados.has(persona)) continue;
      const suyo = mundo.gente?.donde(persona);
      if (suyo && !desdeLaFiesta) {
        const p = alPie(suyo.x, suyo.y, suyo.z);
        salen.set(persona, { x: p.x, y: p.y, z: p.z, giro: suyo.giro - lugar.giro, tam: suyo.alto / ALTO / esc });
      }
      sacados.add(persona);
      mundo.gente?.sacar(persona);
    }
    // Cada quien va a un lugar de su lado: así casi nadie se cruza con nadie.
    tribuna = null;
  };

  const ponerLaGente = (e: Encuadre): number => {
    pasarALasGradas();
    const { lugares } = laTribuna(e), { porSegundo } = n(), sube = desdeLaFiesta ? 1 : subenLasGradas(tau);
    if (gradas) gradas.malla.scale.y = Math.max(0.001, sube);
    if (!gente) return 0;
    lugares.forEach((l, j) => {
      const i = quedan[j];
      if (i === undefined || !gente) return;
      // Cada quien cambia de postura en su momento, y en un aparato justo, menos veces: la hora de cada uno va de a saltos chicos.
      const suya = tau < 1.4 + demora ? tau : Math.floor(tau * porSegundo + hash(i, 87)) / porSegundo;
      if (ultimas[i] === suya) return;
      ultimas[i] = suya;
      const sale = desdeLaFiesta ? undefined : salen?.get(sonDe[i] as number), va = sale && aLasGradas(i, sale, { ...l, y: l.y * sube }, suya - demora);
      const llega = va ?? (desdeLaFiesta || l.fila ? { x: l.x, z: l.z, giro: l.giro, corre: 0 } : llegada(i, l, suya - demora)), g = gestoDe(i, suya - 1), tam = va ? va.tam / l.talla : desdeLaFiesta ? 1 : aparece(suya - demora, i), y = va ? va.y : l.y * sube;
      gente.poner(i, llega.x, y, llega.z, llega.giro, l.talla * tam);
      if (llega.corre > 0.5) posar(gente, "corre", suya, i, va ? { desde: "festeja", k: va.arranca } : undefined);
      else posar(gente, g.pose, suya, i, { desde: g.desde, k: g.k, arregla: l.pegado ? brazosCerrados : undefined });
      pisadas?.poner(j, llega.x, y, llega.z, 13 * l.talla * tam);
    });
    gente.fin();
    return lugares.length;
  };

  const ponerAQuienGana = (sombras: number): void => {
    if (!quienes) return;
    // Sube entera desde abajo del piso, también las filas de atrás, que están más altas. Al llegar se pasa un poco, siempre lo mismo.
    const alta = festejan.length === 1 ? 11 : 20, subio = desdeLaFiesta ? 1 : subeLaTarima(tau - (mundo?.esperaLaTarima ?? 0));
    const falta = (3 + (subio < 1 ? Math.max(alta, ...festejan.map((f) => f.podio.y)) : alta)) * (1 - subio);
    for (const f of festejan) if (f.tarima) f.tarima.malla.position.y = f.podio.y - alta - falta;
    if (focos) focos.malla.position.y = -falta;
    cabezas = [];
    const mide = enLaMano(festejan.length, separa), juntos = festejan.length > 1 && separa <= SEPARA;
    festejan.forEach((f, i) => {
      const tarde = desdeLaFiesta ? 0 : tardaEnSubir(i, festejan.length), t = desdeLaFiesta ? tau + PASOS.baila + 0.2 : tau, p = pasoDeQuienGana(t, f.de, f.podio, tarde, f.lado), k = suave(Math.max(0, Math.min(1, (t - tarde) / PASOS.cae))), tam = (f.de.tam + (1 - f.de.tam) * k) * (f.nuevo ? llegaQuienGana(t - tarde) : 1);
      quienes?.poner(i, p.x, p.y, p.z, p.giro, tam);
      cabezas[i] = new Vector3(p.x, p.y + GORRO * tam, p.z);
      if (quienes) posar(quienes, p.pose, t, i, { ...(p.desde ? { desde: p.desde } : {}), ...(p.k === undefined ? {} : { k: p.k }), lado: DE_UN_LADO, arregla: f.premio && p.pose === "gana" ? alRecibirlo(p.peso, juntos) : undefined });
      quienes?.ganar(i, p.oro || f.deOro);
      if (f.obsequio) f.obsequio.cosa.visible = f.obsequio.yaLoTiene === true || t - tarde >= PASOS.cae;
      if (f.alPiso && f.obsequio) {
        const { cosa } = f.obsequio, { lado, alto: alza } = f.alPiso, solo = festejan.length === 1, k = f.premio ? dejaLoSuyo(t - tarde) : 0, s = suave(k);
        quienes!.agarre(i, "habil", m).decompose(cosa.position, cosa.quaternion, v);
        if (f.obsequio.seVa) {
          // Derecho en la palma. Se le va para arriba achicándose, y cuando llega el premio ya no está.
          cosa.quaternion.copy(DERECHO);
          cosa.position.y += 14 * s;
          cosa.scale.setScalar(Math.max(0.001, 1 - s));
          cosa.visible &&= k < 1;
        } else {
          cosa.position.lerp(v.set(f.podio.x + lado * (solo ? 17 : 12.5), f.podio.y + alza, f.podio.z + (solo ? 11 : 9)), s);
          cosa.position.y += 26 * k * (1 - k);
          cosa.quaternion.slerp(DERECHO, s);
        }
      }
      pisadas?.poner(sombras + i, p.x, t - tarde > PASOS.cae ? f.podio.y : f.de.salta ? 0 : f.de.y, p.z, 14);
      if (!f.premio) return;
      const malla = f.premio.malla, manos = v.setFromMatrixPosition(quienes!.agarre(i, "manos", m));
      malla.visible = t - tarde > PASOS.oro - 0.24;
      // En el aire gira. En la mano se hamaca con quien lo levanta. Cada uno, apoyado en la palma.
      const alto = Math.max(0, p.premio), caer = 190 * alto * alto + 190 * 0.25 * alto, [corre, baja, atras] = apoyo(f.premio, mide), afuera = DE_UN_LADO * corre;
      malla.position.set(manos.x + afuera * Math.cos(p.giro), manos.y - baja + caer, manos.z + 1.5 - atras - afuera * Math.sin(p.giro));
      malla.rotation.set(0, p.giro + p.vuelta + (p.premio > 0 ? 0 : 0.1 * Math.sin(t * 2.3 + i)), (p.premio > 0 ? 0.5 * alto : -DE_UN_LADO * (0.08 + 0.04 * Math.sin(t * 3 + 1 + i))));
      const golpe = Math.max(0, 1 - Math.abs(t - tarde - PASOS.ataja) / 0.16);
      malla.scale.set(1 + 0.16 * golpe, 1 - 0.2 * golpe, 1 + 0.16 * golpe).multiplyScalar(mide);
    });
    // El premio brilla desde que cae, y de golpe cuando llega a la mano.
    brillos?.poner(festejan.flatMap((f, i) => {
      if (!f.premio?.malla.visible) return [];
      const { x, y, z } = f.premio.malla.position, t = desdeLaFiesta ? 9 : tau - tardaEnSubir(i, festejan.length) - PASOS.ataja;
      return [{ x, y: y + 17 * mide, z, mide: 34 * mide * (1 + 0.5 * Math.max(0, 1 - Math.abs(t - 0.08) / 0.3)), fuerza: suave(Math.max(0, Math.min(1, (t + 0.3) / 0.3))) }];
    }), tau);
    quienes.fin();
    pisadas?.fin(sombras + festejan.length);
  };

  /** Dónde cae cada podio en la pantalla. `lugar`, de la tarima al mundo de esa cámara. */
  const proyectar = (cam: PerspectiveCamera, lugar: Matrix4): EnPantalla[] => {
    const { W, H } = en ?? { W: 1, H: 1 }, cae = (x: number, p: Podio): Vector3 => v.set(x, p.y, p.z).applyMatrix4(lugar).project(cam);
    return festejan.map(({ podio: p }) => {
      const x = ((cae(p.x, p).x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
      return { x, y, ancho: Math.abs(((cae(p.x + separa / 2, p).x + 1) / 2) * W - x) * 2 };
    });
  };
  const suVuelta = (): number => Math.min(mundo?.vuelta ?? DE_FIESTA.vuelta, festejan.length > 1 ? CASI_QUIETA : Infinity);
  /** Desde qué altura mira la cámara: de `de` a `a`, desde esa hora. Se elige una vez por pantalla, con la gente donde la tenía el juego. */
  let altura = { de: 0, a: 0, desde: 0 }, alturaPara = "", busca: ReturnType<typeof buscarAltura> | null = null;
  /** Para qué altura está puesta la pancarta, y cuánto espera para bajar: se acomoda ella a la cámara, y no al revés. */
  let alturaDeLaTela = 0, esperaLaTela = 0;
  const laDelMundo = (): number => mundo?.elevacion ?? DE_FIESTA.elevacion, seBusca = (): boolean => !!mundo?.buscaLaAltura && !!mundo.gente && festejan.length === 1;
  const alturaEn = (t: number): number => (seBusca() ? altura.de + (altura.a - altura.de) * suave(Math.max(0, Math.min(1, (t - altura.desde) / SE_ACOMODA_S))) : laDelMundo());
  /**
   * Un paso de esa búsqueda por cuadro. El primero, que es el del golpe y ya arma el podio, solo anota dónde está cada quien. Cuando la halla,
   * la cámara todavía viene del juego y se va acomodando. Si la fiesta ya estaba empezada, o con el movimiento apagado, va todo en este cuadro.
   */
  const buscarla = (t: number, e: Encuadre): void => {
    if (!seBusca()) return;
    const cosa = laTribuna(e), nueva = alturaPara !== para, yaMismo = t >= DE_UNA_S;
    if (nueva) {
      const ahora = alturaPara ? alturaEn(t) : laDelMundo(), gente = personas.length > HASTA_CUANTOS ? [] : losDelJuego();
      alturaPara = para;
      altura = { de: ahora, a: ahora, desde: t };
      busca = buscarAltura(laDelMundo(), gente, e, cosa, suVuelta(), festejan[0]?.premio != null);
      esperaLaTela = 0;
      if (!yaMismo) return;
    }
    while (busca) {
      const halla = busca();
      if (halla !== null) {
        altura = { de: nueva ? halla : altura.de, a: halla, desde: t };
        busca = null;
        // La cámara es la de siempre. La tela busca un lugar donde desde ahí no tape a nadie, y si no lo hay, no baja.
        if (pancarta && halla !== alturaDeLaTela) tribuna = null;
        if (!nueva) esperaLaTela = loQueEspera(t, altura.de !== halla);
      } else if (!yaMismo) return;
    }
  };
  const camaraDe = (t: number, e: Encuadre, elevacion = alturaEn(t)): ReturnType<typeof tomaDe> =>
    // En un podio de varios la cámara casi no gira: cada nombre se queda al pie del suyo.
    tomaDe(t, e, laTribuna(e), { elevacion, vuelta: suVuelta() });

  return {
    preparar,
    empezar(ganan, juego) {
      if (!preparada) preparar([], ganan.map((g) => g.premio));
      // Si se saltó el juego, faltan cosas. Ahora van solo las luces: el premio y la tarima de quien ganó se arman con él, y la gente,
      // en los cuadros que siguen. La más liviana que se estaba armando ya no: queda la que hay.
      const faltan = tareas;
      tareas = faltan.filter((t) => t.de === "piezas" || (t.de === "gente" && !gente));
      sinAzarDeTres(() => {
        faltan.forEach((t) => void (t.de === "luces" && t.hace()));
        traerLaPancarta();
      });
      sinRatosLibres();
      calentar = 0;
      recien = true;
      juegoEs = juego;
      pendiente = ganan;
      desdeLaFiesta = false;
    },
    reunir(ganan) {
      pendiente = ganan;
      desdeLaFiesta = recien = true;
    },
    hora(t, e) {
      tau = t;
      en = e;
    },
    cuadro(pose, medio = { x: pose.mira[0], z: pose.mira[2] }) {
      armo = false;
      if (!mundo && !pendiente && preparada) {
        if (deNivel !== mesa.ajustes.nivel) laGente();
        sinAzarDeTres(traerLaPancarta);
        if (tareas.length) armarUnPoco();
      }
      if (calentar) {
        calentar--;
        armo = true;
        grupo.visible = true;
        grupo.position.set(0, -5000, 0);
        return () => void (grupo.visible = false);
      }
      // Giró el celular: los que entran en una fila son otros.
      if (!pendiente && festejan.length > 1 && parado !== esParada()) pendiente = ganaron;
      if (pendiente && en) sinAzarDeTres(() => {
        const ganan = (ganaron = pendiente as readonly QuienFesteja[]);
        armo = true;
        if (!mundo) {
          const suyo = vista.fiesta?.({ ganadores: ganan.map((g) => g.persona), retrato: esParada(), ...(pancarta ? { pancarta: true } : {}) }) ?? null;
          loDijo = suyo !== null;
          mundo = suyo ?? lugarPorDefecto(juegoEs, medio);
          plantar();
          grupo.visible = true;
          // La gente de antes, la que era toda igual, no está en la fiesta de nadie.
          mesa.escena.traverse((o) => void (o.name === PERSONA_DE_ANTES && viejos.push(o)));
          // Los que festejan atrás, si son los del juego, también van sobre la luz de atrás: si no, el brillo les lavaba la cara.
          if (vista.conSuGente) mesa.escena.traverse((o) => void ((o as Mesh).geometry?.getAttribute?.("quien") && !o.renderOrder && (o.renderOrder = ADELANTE)));
          mesa.escena.traverse((o) => void ((o instanceof HemisphereLight || o instanceof DirectionalLight) && luces.push({ luz: o, era: 0 })));
        }
        if (mundo.cae === "mistura" && !papeles) losPapeles();
        acomodar(ganan);
        pendiente = null;
        if (recien && tau >= DE_UNA_S) while (tareas[0] && tareas[0].de !== "piezas") tareas.shift()?.hace();
        recien = false;
      });
      // Lo del podio y la gente que falte, de a poco. Las piezas de los demás, cuando la cámara ya llegó: sirven para cuando estén todos
      // juntos.
      else if (mundo && tareas.length && (tareas[0]?.de !== "piezas" || tau > 3)) sinAzarDeTres(armarUnPoco);
      if (!mundo || !en) return null;
      if (!loDijo) mundo = lugarPorDefecto(juegoEs, medio);
      plantar();
      for (const o of viejos) o.visible = false;
      for (const c of cosasDelPodio()) c.alDia?.();
      mundo.pintar?.(tau);
      const { lugar } = mundo, t = desdeLaFiesta ? tau + 3 : tau;
      buscarla(t, en);
      const toma = camaraDe(t, en);
      ponerAQuienGana(ponerLaGente(en));
      const alta = festejan.length > 1 ? 20 : 11, radio = festejan.length > 1 ? 20.5 : 31;
      pancarta?.pintar(busca ? Math.min(t, 0) : t - esperaLaTela, {
        alto: laTribuna(en).alto, elevacion: seBusca() ? altura.a : laDelMundo(), quieta: mesa.ajustes.nivel === "minima",
        // La placa va en el frente de quien está al medio, o de los dos del medio.
        tarimas: festejan.flatMap(({ podio: p, tarima }) => (tarima && !p.z && Math.abs(p.x) < separa * 0.75 ? [{ x: p.x, y: tarima.malla.position.y + alta, z: p.z, radio, alto: alta }] : [])),
      });
      const entra = suave(Math.min(1, Math.max(0, (t - 0.1) / 0.9)));
      haces?.pintar(t, mundo.sinHaces ? 0 : entra, mundo.sinHaces ? 0 : n().haces);
      if (mundo.cae === "mistura") papeles?.pintar(t, Math.min(560, laTribuna(en).ancho * 1.25), n().papeles);
      if (typeof mundo.cae === "function") mundo.cae(tau);
      const primero = festejan[0];
      if (primero) sol?.malla.position.set(primero.podio.x, primero.podio.y + 44, primero.podio.z - 26);
      sol?.pintar(t, entra * (festejan.length > 1 ? 0.4 : 0.22));
      focos?.pintar(t, entra);
      // La cámara viaja desde donde la tenía el juego, sin ningún corte.
      const k = viaje(t), a = (p: Lugar): readonly [number, number, number] => {
        v.set(p.x, p.y, p.z).applyMatrix4(grupo.matrixWorld);
        return [v.x, v.y, v.z];
      }, mezcla = (x: readonly [number, number, number], y: readonly [number, number, number]): [number, number, number] => [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k];
      const suya: Pose3D = { pos: mezcla(pose.pos, a(toma.pos)), mira: mezcla(pose.mira, a(toma.mira)), fov: pose.fov + (toma.fov - pose.fov) * k, giro: pose.giro * (1 - k) }, cam = mesa.camara;
      // Un juego puede tener el lente corrido o cerrado sobre una parte: de ahí sale, y al terminar el cuadro queda como estaba.
      const suLente = cam.view?.enabled ? { ...cam.view } : null, f = suLente ? en.W / Math.max(1, suLente.width) : 1, d = (de: number, a: number): number => de + (a - de) * k;
      aplicarPose(cam, suya, en.W / Math.max(1, en.H));
      const lente = [d((suLente?.fullWidth ?? en.W) * f, en.W), d((suLente?.fullHeight ?? en.H) * f, en.H), d((suLente?.offsetX ?? 0) * f, -toma.corre[0])] as const, baja = d((suLente?.offsetY ?? 0) * f, -toma.corre[1]);
      cam.setViewOffset(...lente, baja, en.W, en.H);
      // Quien salta al podio, o baja de un árbol, no se va de la pantalla: la imagen baja lo que haga falta para que se le vea la cabeza.
      const seVa = Math.max(0, ...cabezas.map((c) => en!.H * AIRE - ((1 - v.copy(c).applyMatrix4(grupo.matrixWorld).project(cam).y) / 2) * en!.H)) * alcanza(t);
      if (seVa > 0) cam.setViewOffset(...lente, baja - seVa, en.W, en.H);
      // Con mucha gente la cámara mira de más lejos que en el juego, y la niebla de ese mundo apagaba a todos. Empieza detrás de ellos.
      const niebla = mesa.escena.fog instanceof Fog ? mesa.escena.fog : null, era = niebla && { cerca: niebla.near, lejos: niebla.far };
      if (niebla) {
        const corre = Math.max(0, cam.position.distanceTo(grupo.position) + 140 * grupo.scale.x - niebla.near) * k;
        niebla.near += corre;
        niebla.far += corre;
      }
      const fuerza = luzDe(t);
      for (const l of luces) {
        l.era = l.luz.intensity;
        l.luz.intensity *= fuerza;
        // La sombra cae donde está la fiesta.
        if (l.luz instanceof DirectionalLight && l.luz.castShadow) {
          v.copy(l.luz.position).sub(l.luz.target.position);
          l.luz.target.position.set(lugar.x, lugar.y, lugar.z);
          l.luz.position.copy(l.luz.target.position).add(v);
          l.luz.target.updateMatrixWorld();
        }
      }
      cam.updateMatrixWorld();
      pantalla = proyectar(cam, grupo.matrixWorld);
      return () => {
        for (const l of luces) l.luz.intensity = l.era;
        if (niebla && era) {
          niebla.near = era.cerca;
          niebla.far = era.lejos;
        }
        if (suLente) cam.setViewOffset(suLente.fullWidth, suLente.fullHeight, suLente.offsetX, suLente.offsetY, suLente.width, suLente.height);
        else cam.clearViewOffset();
      };
    },
    medida: () => (mundo && en ? { w: en.W, h: en.H } : null),
    tranquila: () => mundo !== null && tau > 4.8,
    armando: () => armo,
    podios(alLlegar = false) {
      if (!alLlegar || !en || !mundo) return [...pantalla];
      const { fov, pos, mira, corre } = camaraDe(1.2, en, seBusca() ? altura.a : laDelMundo()), cam = new PerspectiveCamera();
      aplicarPose(cam, { fov, pos: [pos.x, pos.y, pos.z], mira: [mira.x, mira.y, mira.z], giro: 0 }, en.W / Math.max(1, en.H));
      cam.setViewOffset(en.W, en.H, -corre[0], -corre[1], en.W, en.H);
      return proyectar(cam, new Matrix4());
    },
    soltar() {
      mundo = en = pendiente = null;
      calentar = 0;
      tareas = [];
      sinRatosLibres();
      grupo.removeFromParent();
      for (const x of sueltan) x.dispose();
      sueltan.clear();
      if (mesa.camara.view) mesa.camara.clearViewOffset();
    },
  };
}
