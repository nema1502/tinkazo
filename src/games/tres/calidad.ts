/**
 * La calidad del 3D, según lo que aguanta el equipo. Puro: se prueba en Node.
 *
 * Todo aparato con WebGL ve el 3D (`permite3d.ts`): lo que cambia es cuánto se gasta dibujándolo. Cuatro niveles:
 *
 * - `alta`: sombras de verdad en PC, mucho polvo y papel picado, `pixelRatio` hasta 2 en PC y 1,5 en celular.
 * - `media`: sombra de óvalo (sin mapa de sombras), la mitad de las partículas, `pixelRatio` hasta 1,5 y 1,25.
 * - `baja`: sin sombras, un cuarto de las partículas, `pixelRatio` 1 y sin suavizado de bordes.
 * - `minima`: para el navegador que dibuja sin placa de video, el equipo de 2 GB o dos núcleos y el que ya tropezó dos veces. Lo mismo
 *   que `baja`, con el dibujo a menos resolución y estirado (hasta la mitad de lado, `pixelRatioMinimo`), una de cada diez
 *   partículas y veinticuatro cuadros por segundo parejos (`cuadros-parejos.ts`), que se ven mejor que cuarenta a los saltos y
 *   le dejan lugar al sonido. Los nombres, el relator y el cartel van en otra capa, a resolución entera, y se leen igual.
 *
 * Nunca decide qué se ve ni qué pasa en el juego: el ganador, el orden y el segundo de cada momento son los mismos en los
 * cuatro. El `Gobernador3D` baja un nivel cada vez que los cuadros tardan, hasta el mínimo, y no vuelve a subir en el mismo
 * show. No hay nada debajo del mínimo: el show no cambia de motor.
 */
import { dibujaPorSoftware, RitmoDePantalla } from "../pixi/calidad";
import { CLAVE_SIN_3D, tropiezos } from "../permite3d";
import { compartiendo } from "./compartir";
import { recordarTropiezo } from "./salida-2d";

export type Nivel3D = "alta" | "media" | "baja" | "minima";

export interface Entorno3DCalidad {
  /** Pantalla táctil o angosta: se trata como celular. */
  celular: boolean;
  /** `window.devicePixelRatio`. */
  dpr: number;
  /** GB que dice tener el equipo (`navigator.deviceMemory`), si lo dice. */
  memoriaGB?: number | null;
  /** Núcleos de CPU (`navigator.hardwareConcurrency`), si lo dice. */
  nucleos?: number | null;
  /** El navegador dibuja por software (sin placa de video). */
  software?: boolean;
  /** Los píxeles de la pantalla, sin contar la densidad: de ahí sale cuánto se achica el dibujo en `minima`. */
  area?: number;
  /** El pedido a mano, `?calidad=alta|media|baja|minima`, que fija el nivel. */
  pedido?: string | null;
  /**
   * El modo para compartir pantalla (se transmite comprimida, y el equipo además la codifica): todos los juegos abren como
   * mucho en el nivel medio (sin mapa de sombras y con menos resolución) y con la mitad de las partículas. Se lee de la
   * pestaña, como el botón Para compartir (`compartir.ts`).
   */
  compartir?: boolean;
  /** Cuántos shows de este navegador bajaron hasta el mínimo en la última semana (`tropiezos`, `permite3d.ts`). */
  tropiezos?: number;
}

export interface Ajustes3D {
  nivel: Nivel3D;
  /** Cuántos píxeles del lienzo por píxel de la pantalla. */
  pixelRatio: number;
  /** `mapa`: sombras de verdad (shadow map); `ovalo`: un óvalo oscuro bajo cada figura; `no`. */
  sombras: "mapa" | "ovalo" | "no";
  /** Qué parte de las partículas del juego se dibuja (1, 0,5, 0,25 o 0,1). */
  particulas: number;
  /** Suavizado de bordes del lienzo (no se puede cambiar después de crearlo). */
  antialias: boolean;
}

const NIVELES: readonly Nivel3D[] = ["alta", "media", "baja", "minima"];
const esNivel = (s: string | null | undefined): s is Nivel3D => !!s && (NIVELES as readonly string[]).includes(s);

/**
 * Con qué nivel arranca un show en este equipo. `altaEnCelular`: el celular que no es justo abre en `alta` y no en
 * `media` (la carrera, como antes del pedido 629); el gobernador baja si hace falta. Con el modo para compartir, como mucho
 * en `media`: el equipo además transmite la pantalla. El pedido a mano (`?calidad=`) manda igual.
 *
 * Con un solo tropiezo guardado abre un nivel más abajo, sin pasar de `baja`: ahí el gobernador lo sigue midiendo, y si de
 * verdad no alcanza llega al mínimo por segunda vez. Con dos, abre en el mínimo.
 *
 * `veniaDe`: el nivel en que iba el 3D que se perdió, si se arma otra vez en el mismo show (`enchufe.ts`). Abre un nivel más
 * abajo que ese: perder el contexto suele ser que a la placa no le alcanza la memoria, y pedirle lo mismo lo pierde otra vez.
 */
export function nivelInicial3D(e: Entorno3DCalidad, o: { altaEnCelular?: boolean; veniaDe?: Nivel3D } = {}): { nivel: Nivel3D; fijo: boolean } {
  if (esNivel(e.pedido)) return { nivel: e.pedido, fijo: true };
  if (e.software || (e.tropiezos ?? 0) >= 2 || (e.memoriaGB ?? 99) <= 2 || (e.nucleos ?? 99) <= 2) return { nivel: "minima", fijo: false };
  const justo = (e.memoriaGB ?? 99) <= 4 || (e.nucleos ?? 99) <= 4;
  const nivel: Nivel3D = e.celular ? (justo ? "baja" : o.altaEnCelular ? "alta" : "media") : justo ? "media" : "alta";
  let k = NIVELES.indexOf(e.compartir && nivel === "alta" ? "media" : nivel);
  if (e.tropiezos) k = Math.min(NIVELES.indexOf("baja"), k + 1);
  if (o.veniaDe) k = Math.max(k, Math.min(NIVELES.length - 1, NIVELES.indexOf(o.veniaDe) + 1));
  return { nivel: NIVELES[k] ?? "minima", fijo: false };
}

/**
 * Con qué arranca la carrera (`llamas/carrera-3d.ts`): el nivel, si es fijo y lo que dibuja (resolución y suavizado del
 * lienzo). La misma regla que los demás juegos, salvo que el celular fuerte abre en `alta`. Con el modo para compartir,
 * como todos, abre como mucho en `media`: la carrera no tiene partículas que recortar, así que lo que se alivia es la
 * resolución.
 */
export function arranqueCarrera3D(e: Entorno3DCalidad, veniaDe?: Nivel3D): { nivel: Nivel3D; fijo: boolean; ajustes: Ajustes3D } {
  const a = nivelInicial3D(e, { altaEnCelular: true, veniaDe });
  return { nivel: a.nivel, fijo: a.fijo, ajustes: ajustes3D(a.nivel, e) };
}

/**
 * El navegador del iPhone y del iPad. Contesta 4 núcleos en todo aparato que tenga menos de ocho, también en uno de este año, y con ese 4
 * todos los iPhone abrían en `baja`, con el 3D a cuadritos. Es un redondeo contra el rastreo y no dice que el aparato sea justo: cuenta
 * como que no lo dice, y si al final no le alcanza baja el `Gobernador3D`.
 */
const redondeaLosNucleos = (): boolean => typeof CSS !== "undefined" && !!CSS.supports?.("-webkit-touch-callout", "none");

/**
 * Lo que dice este equipo, para `nivelInicial3D` y `ajustes3D`. Lo usan el motor del kit (`motor.ts`) y la carrera
 * (`llamas/carrera-3d.ts`), así los equipos medianos abren el 3D más liviano en todos los juegos, con la misma escena.
 */
export function entornoDelEquipo3D(software: () => boolean = dibujaPorSoftware): Entorno3DCalidad {
  const nav = navigator as Navigator & { deviceMemory?: number };
  let celular = false;
  let pedido: string | null = null;
  let antes = 0;
  try {
    antes = tropiezos(localStorage.getItem(CLAVE_SIN_3D), Date.now()).length;
  } catch {
    antes = 0;
  }
  try {
    celular = matchMedia("(pointer: coarse)").matches || Math.min(innerWidth, innerHeight) <= 520;
  } catch {
    celular = false;
  }
  try {
    pedido = new URLSearchParams(location.search).get("calidad");
  } catch {
    pedido = null;
  }
  return {
    celular,
    dpr: window.devicePixelRatio || 1,
    area: (window.innerWidth || 0) * (window.innerHeight || 0),
    memoriaGB: nav.deviceMemory ?? null,
    nucleos: nav.hardwareConcurrency === 4 && redondeaLosNucleos() ? null : nav.hardwareConcurrency ?? null,
    software: software(),
    pedido,
    compartir: compartiendo(),
    tropiezos: antes,
  };
}

/** Los píxeles que dibuja el nivel mínimo, más o menos: una pantalla de 730 por 410. Medido sin placa de video y con la CPU frenada cuatro veces. */
const PIXELES_MINIMO = 300_000;

/**
 * Cuántos píxeles dibuja el nivel mínimo por cada uno de la pantalla, de lado. En una pantalla grande llega a la mitad. En un
 * celular, que ya tiene pocos, no baja de tres cuartos: con menos, las figuras dejan de reconocerse.
 */
export function pixelRatioMinimo(area: number | undefined, celular: boolean): number {
  const hasta = celular ? 0.75 : 0.5;
  return area && area > 0 ? Math.min(celular ? 0.85 : 0.8, Math.max(hasta, Math.sqrt(PIXELES_MINIMO / area))) : hasta;
}

/** Lo que dibuja cada nivel en este equipo. */
export function ajustes3D(nivel: Nivel3D, e: Pick<Entorno3DCalidad, "celular" | "dpr" | "compartir" | "area">): Ajustes3D {
  const tope = e.celular ? (nivel === "alta" ? 1.5 : nivel === "media" ? 1.25 : 1) : nivel === "alta" ? 2 : nivel === "media" ? 1.5 : 1;
  const dpr = Math.max(1, e.dpr || 1);
  const particulas = (nivel === "alta" ? 1 : nivel === "media" ? 0.5 : nivel === "baja" ? 0.25 : 0.1) * (e.compartir ? 0.5 : 1);
  const enLoJusto = nivel === "baja" || nivel === "minima";
  return {
    nivel,
    pixelRatio: nivel === "minima" ? pixelRatioMinimo(e.area, e.celular) : Math.min(dpr, tope),
    sombras: nivel === "alta" && !e.celular ? "mapa" : enLoJusto ? "no" : "ovalo",
    particulas,
    antialias: !enLoJusto,
  };
}

/**
 * Un cuadro que tarda más que esto en una pantalla de 60 Hz se perdió: con la mediana arriba, se baja de nivel. En un
 * aparato limitado a 30 cuadros la vara es 38 ms desde `media` (`RitmoDePantalla`, `pixi/calidad.ts`): sus 33 ms parejos
 * no son cuadros perdidos, y no llega a `baja`. Desde `alta` paga un escalón igual, porque una pantalla de 60 Hz que no
 * llega puede verse igual. Un equipo de 60 Hz que va parejo a 36 ms o más no se confunde con ese: baja.
 */
const LENTO = 24;
/** Los primeros cuadros no cuentan: el arranque paga sombreadores y texturas. */
const ARRANQUE = 30;
const VENTANA = 48;
/** Ni el arranque ni una ventana duran más que esto, en ms: a ocho cuadros por segundo, contar 48 eran seis segundos a los saltos. */
const VENTANA_MS = 2500;
/** Dos ventanas seguidas con una mediana así (menos de doce cuadros por segundo) no bajan de a un nivel: van derecho al mínimo. */
const MUY_LENTO = 80;
/** Un cuadro así, con la pestaña a la vista, es un show que se ve a los saltos. */
const TRABADO = 250;
/** Con estos cuadros trabados seguidos se baja un nivel, sin llegar al mínimo: puede ser un tropiezo suelto de un equipo bueno. */
const TRABADOS_SEGUIDOS = 3;
/** Con estos, un segundo y medio o más a los saltos, derecho al mínimo desde cualquier nivel. */
const TRABADOS_SIN_VUELTA = 6;
/** Lo que no se mide después de que la pestaña vuelve a verse, en ms: el navegador paga de golpe lo que dejó de hacer. */
const AL_VOLVER_MS = 1000;

/**
 * Mira cuánto tarda cada cuadro y baja un nivel si la mediana de 48 pasa de `LENTO` en una pantalla de 60 Hz, o de 38 ms
 * desde `media` en un aparato limitado a 30 cuadros (`RitmoDePantalla`: ahí 33 ms parejos son lo normal). Nunca sube. Usa el
 * intervalo entre cuadros (el reloj real), no la hora del juego. Cuenta todos los cuadros que le pasan: la pestaña escondida la
 * cuida quien lo llama (`medirCuadros`, `salida-2d.ts`), que no le pasa esos cuadros y le avisa con `pausa`.
 *
 * Tres cuadros seguidos de más de 250 ms bajan un nivel sin esperar a la ventana, y un tropiezo así de corto no llega solo al
 * mínimo. Seis seguidos, o dos ventanas seguidas con la mediana en más de 80 ms, van derecho al mínimo. Ahí no hace nada más,
 * porque un show no cambia de motor. Llegar al mínimo queda anotado en el navegador (`recordarTropiezo`). Un nivel fijo (`?calidad=`) no baja. `_noAlcanza` ya no se llama: lo pasa el dibujo anterior de la carrera.
 */
export class Gobernador3D {
  private vistos = 0;
  /** El reloj de lo que se está contando (el arranque, y después cada ventana), en ms. */
  private suma = 0;
  private readonly ventana: number[] = [];
  private trabados = 0;
  /** La ventana anterior ya tuvo la mediana en más de `MUY_LENTO`. */
  private muyLenta = false;
  /** Cuántos ms faltan para volver a medir (`AL_VOLVER_MS`). */
  private sinMedir = 0;
  private readonly ritmo = new RitmoDePantalla();

  constructor(
    public nivel: Nivel3D,
    private readonly bajar: (n: Nivel3D) => void,
    private readonly fijo = false,
    _noAlcanza?: () => void,
    private readonly alTropezar: () => void = recordarTropiezo,
  ) {}

  cuadro(ms: number): void {
    if (this.fijo || this.nivel === "minima") return;
    if (this.sinMedir > 0) {
      this.sinMedir -= ms;
      return;
    }
    this.suma += ms;
    if (this.vistos < ARRANQUE) {
      this.vistos = this.suma >= VENTANA_MS ? ARRANQUE : this.vistos + 1;
      if (this.vistos === ARRANQUE) this.suma = 0;
      return;
    }
    this.trabados = ms > TRABADO ? this.trabados + 1 : 0;
    if (this.trabados >= TRABADOS_SIN_VUELTA) {
      this.pasarA("minima");
      return;
    }
    if (this.trabados === TRABADOS_SEGUIDOS && this.nivel !== "baja") {
      this.pasarA(this.siguiente());
      return;
    }
    this.ventana.push(ms);
    if (this.ventana.length < VENTANA && this.suma < VENTANA_MS) return;
    const orden = [...this.ventana].sort((a, b) => a - b);
    this.ventana.length = 0;
    this.suma = 0;
    const mediana = orden[orden.length >> 1] ?? 0;
    this.ritmo.ver(orden);
    const otraVez = this.muyLenta;
    this.muyLenta = mediana > MUY_LENTO;
    if (this.muyLenta) {
      this.pasarA(otraVez ? "minima" : this.siguiente());
      return;
    }
    // Desde alta, la vara de 60 Hz aunque parezca limitado a 30: una pantalla de 60 que no llega da los mismos 33 ms
    // parejos, y un escalón la puede llevar a 60. Si en media sigue parejo a 33, es el tope del aparato y no baja más.
    if (mediana > (this.nivel === "alta" ? LENTO : this.ritmo.lento(LENTO))) this.pasarA(this.siguiente());
  }

  /** La pestaña se escondió o volvió a verse: lo que se venía contando no sigue del otro lado. */
  pausa(): void {
    this.empezarVentana();
    this.trabados = 0;
    this.muyLenta = false;
    this.sinMedir = AL_VOLVER_MS;
  }

  private empezarVentana(): void {
    this.ventana.length = 0;
    if (this.vistos >= ARRANQUE) this.suma = 0;
  }

  private siguiente(): Nivel3D {
    return NIVELES[NIVELES.indexOf(this.nivel) + 1] ?? "minima";
  }

  private pasarA(n: Nivel3D): void {
    this.nivel = n;
    this.empezarVentana();
    this.bajar(n);
    if (n === "minima") this.alTropezar();
  }
}
