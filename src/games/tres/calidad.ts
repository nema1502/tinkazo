/**
 * La calidad del 3D, según lo que aguanta el equipo. Puro: se prueba en Node.
 *
 * Tres niveles, como el 2D (`pixi/calidad.ts`) pero propios, porque cuestan en otro lugar (la placa de video):
 *
 * - `alta`: sombras de verdad en PC, mucho polvo y papel picado, `pixelRatio` hasta 2 en PC y 1,5 en celular.
 * - `media`: sombra de óvalo (sin mapa de sombras), la mitad de las partículas, `pixelRatio` hasta 1,5 y 1,25.
 * - `baja`: sin sombras, un cuarto de las partículas, `pixelRatio` 1 y sin suavizado de bordes.
 *
 * Nunca decide qué se ve ni qué pasa en el juego: solo cuánto se gasta dibujando. Un equipo lento nunca dibuja
 * más que antes; el `Gobernador3D` baja de nivel si los cuadros tardan, y no vuelve a subir en el mismo show. Si ya
 * está en el nivel bajo y sigue lento de verdad, o el show se traba, avisa que el 3D no alcanza: el juego pasa al 2D
 * (`salida-2d.ts`).
 */
import { dibujaPorSoftware, RitmoDePantalla } from "../pixi/calidad";
import { CLAVE_SIN_3D, yaNoAlcanzo } from "../permite3d";
import { compartiendo } from "./compartir";

export type Nivel3D = "alta" | "media" | "baja";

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
  /** El pedido a mano, `?calidad=alta|media|baja`, que fija el nivel. */
  pedido?: string | null;
  /**
   * El modo para compartir pantalla (se transmite comprimida, y el equipo además la codifica): todos los juegos abren como
   * mucho en el nivel medio (sin mapa de sombras y con menos resolución) y con la mitad de las partículas. Se lee de la
   * pestaña, como el botón Para compartir y el 2D (`compartir.ts`).
   */
  compartir?: boolean;
  /**
   * En este navegador un show bajó solo al 2D en la última semana (`yaNoAlcanzo`, `permite3d.ts`). Pasado el día en que
   * no hay 3D, se vuelve a probar desde el nivel bajo. Pasada la semana, desde el nivel de siempre de este equipo.
   */
  yaNoAlcanzo?: boolean;
}

export interface Ajustes3D {
  nivel: Nivel3D;
  /** Cuántos píxeles del lienzo por píxel de la pantalla. */
  pixelRatio: number;
  /** `mapa`: sombras de verdad (shadow map); `ovalo`: un óvalo oscuro bajo cada figura; `no`. */
  sombras: "mapa" | "ovalo" | "no";
  /** Qué parte de las partículas del juego se dibuja (1, 0,5 o 0,25). */
  particulas: number;
  /** Suavizado de bordes del lienzo (no se puede cambiar después de crearlo). */
  antialias: boolean;
}

const NIVELES: readonly Nivel3D[] = ["alta", "media", "baja"];
const esNivel = (s: string | null | undefined): s is Nivel3D => !!s && (NIVELES as readonly string[]).includes(s);

/**
 * Con qué nivel arranca un show en este equipo. `altaEnCelular`: el celular que no es justo abre en `alta` y no en
 * `media` (la carrera, como antes del pedido 629); el gobernador baja si hace falta. Con el modo para compartir, como mucho
 * en `media`: el equipo además transmite la pantalla. El pedido a mano (`?calidad=`) manda igual.
 */
export function nivelInicial3D(e: Entorno3DCalidad, o: { altaEnCelular?: boolean } = {}): { nivel: Nivel3D; fijo: boolean } {
  if (esNivel(e.pedido)) return { nivel: e.pedido, fijo: true };
  if (e.software || e.yaNoAlcanzo) return { nivel: "baja", fijo: false };
  const justo = (e.memoriaGB ?? 99) <= 4 || (e.nucleos ?? 99) <= 4;
  const nivel: Nivel3D = e.celular ? (justo ? "baja" : o.altaEnCelular ? "alta" : "media") : justo ? "media" : "alta";
  return { nivel: e.compartir && nivel === "alta" ? "media" : nivel, fijo: false };
}

/**
 * Con qué arranca la carrera (`llamas/carrera-3d.ts`): el nivel, si es fijo y lo que dibuja (resolución y suavizado del
 * lienzo). La misma regla que los demás juegos, salvo que el celular fuerte abre en `alta`. Con el modo para compartir,
 * como todos, abre como mucho en `media`: la carrera no tiene partículas que recortar, así que lo que se alivia es la
 * resolución.
 */
export function arranqueCarrera3D(e: Entorno3DCalidad): { nivel: Nivel3D; fijo: boolean; ajustes: Ajustes3D } {
  const a = nivelInicial3D(e, { altaEnCelular: true });
  return { nivel: a.nivel, fijo: a.fijo, ajustes: ajustes3D(a.nivel, e) };
}

/**
 * Lo que dice este equipo, para `nivelInicial3D` y `ajustes3D`. Lo usan el motor del kit (`motor.ts`) y la carrera
 * (`llamas/carrera-3d.ts`), así los equipos medianos abren el 3D más liviano en todos los juegos y no caen al 2D.
 */
export function entornoDelEquipo3D(software: () => boolean = dibujaPorSoftware): Entorno3DCalidad {
  const nav = navigator as Navigator & { deviceMemory?: number };
  let celular = false;
  let pedido: string | null = null;
  let antes = false;
  try {
    antes = yaNoAlcanzo(localStorage.getItem(CLAVE_SIN_3D), Date.now());
  } catch {
    antes = false;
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
    memoriaGB: nav.deviceMemory ?? null,
    nucleos: nav.hardwareConcurrency ?? null,
    software: software(),
    pedido,
    compartir: compartiendo(),
    yaNoAlcanzo: antes,
  };
}

/** Lo que dibuja cada nivel en este equipo. */
export function ajustes3D(nivel: Nivel3D, e: Pick<Entorno3DCalidad, "celular" | "dpr" | "compartir">): Ajustes3D {
  const tope = e.celular ? (nivel === "alta" ? 1.5 : nivel === "media" ? 1.25 : 1) : nivel === "alta" ? 2 : nivel === "media" ? 1.5 : 1;
  const dpr = Math.max(1, e.dpr || 1);
  const particulas = (nivel === "alta" ? 1 : nivel === "media" ? 0.5 : 0.25) * (e.compartir ? 0.5 : 1);
  return {
    nivel,
    pixelRatio: Math.min(dpr, tope),
    sombras: nivel === "alta" && !e.celular ? "mapa" : nivel === "baja" ? "no" : "ovalo",
    particulas,
    antialias: nivel !== "baja",
  };
}

/**
 * Un cuadro que tarda más que esto en una pantalla de 60 Hz se perdió: con la mediana arriba, se baja de nivel. En un
 * aparato limitado a 30 cuadros la vara es 38 ms desde `media` (`RitmoDePantalla`, `pixi/calidad.ts`): sus 33 ms parejos
 * no son cuadros perdidos, y no llega a `baja`. Desde `alta` paga un escalón igual, porque una pantalla de 60 Hz que no
 * llega puede verse igual. Un equipo de 60 Hz que va parejo a 36 ms o más no se confunde con ese: baja.
 */
const LENTO = 24;
/**
 * En el nivel bajo, lento de verdad: menos de 22 cuadros por segundo. Un aparato parejo a 30 (ahorro de batería,
 * pantallas de 30 Hz) da 33 ms y no sale del 3D: se ve fluido aunque no llegue a 60.
 */
const LENTO_PARA_SALIR = 45;
/** Los primeros cuadros no cuentan: el arranque paga sombreadores y texturas. */
const ARRANQUE = 30;
const VENTANA = 48;
/** Cuántas ventanas lentas seguidas en el nivel bajo hacen falta para decir que no alcanza: unos cien cuadros. */
const LENTAS_EN_BAJA = 2;
/** Un cuadro así, con la pestaña a la vista, es un show que se ve a los saltos. */
const TRABADO = 250;
/** Cuántos cuadros trabados seguidos hacen falta para decir que no alcanza, en cualquier nivel. */
const TRABADOS_SEGUIDOS = 5;

/**
 * Mira cuánto tarda cada cuadro y baja de nivel si la mediana de 48 pasa de `LENTO` en una pantalla de 60 Hz, o de 38 ms
 * desde `media` en un aparato limitado a 30 cuadros (`RitmoDePantalla`: ahí 33 ms parejos son lo normal). Nunca sube. Como el del 2D, usa el
 * intervalo entre cuadros (el reloj real), no la hora del juego. Cuenta todos los cuadros que le pasan: la pestaña
 * escondida la cuida quien lo llama (`medirCuadros`, `salida-2d.ts`), que no le pasa esos cuadros y le avisa con
 * `pausa`.
 *
 * Con `noAlcanza`, avisa una sola vez que el 3D no alcanza (el juego pasa al 2D) en dos casos: en el nivel bajo, la
 * mediana sigue arriba de 45 ms dos ventanas seguidas, o hay cinco cuadros seguidos de más de 250 ms en cualquier nivel
 * (el show trabado no espera a bajar de a un nivel). Un nivel fijo (`?calidad=`) no baja ni avisa. El contexto de WebGL
 * perdido no pasa por acá (`vigilarContexto`, `salida-2d.ts`): sin contexto no hay 3D que dibujar, así que esa salida
 * corre también con el nivel fijo.
 */
export class Gobernador3D {
  private vistos = 0;
  private readonly ventana: number[] = [];
  private lentasEnBaja = 0;
  private trabados = 0;
  private avisado = false;
  private readonly ritmo = new RitmoDePantalla();

  constructor(
    public nivel: Nivel3D,
    private readonly bajar: (n: Nivel3D) => void,
    private readonly fijo = false,
    private readonly noAlcanza?: () => void,
  ) {}

  cuadro(ms: number): void {
    this.vistos++;
    if (this.fijo || this.avisado || this.vistos <= ARRANQUE) return;
    if (this.nivel === "baja" && !this.noAlcanza) return;
    this.trabados = ms > TRABADO ? this.trabados + 1 : 0;
    if (this.noAlcanza && this.trabados >= TRABADOS_SEGUIDOS) {
      this.avisar();
      return;
    }
    this.ventana.push(ms);
    if (this.ventana.length < VENTANA) return;
    const orden = [...this.ventana].sort((a, b) => a - b);
    this.ventana.length = 0;
    const mediana = orden[orden.length >> 1] ?? 0;
    this.ritmo.ver(orden);
    if (this.nivel !== "baja") {
      // Desde alta, la vara de 60 Hz aunque parezca limitado a 30: una pantalla de 60 que no llega da los mismos 33 ms
      // parejos, y un escalón la puede llevar a 60. Si en media sigue parejo a 33, es el tope del aparato y no baja más.
      if (mediana > (this.nivel === "alta" ? LENTO : this.ritmo.lento(LENTO))) {
        this.nivel = this.nivel === "alta" ? "media" : "baja";
        this.bajar(this.nivel);
      }
      return;
    }
    this.lentasEnBaja = mediana > LENTO_PARA_SALIR ? this.lentasEnBaja + 1 : 0;
    if (this.lentasEnBaja >= LENTAS_EN_BAJA) this.avisar();
  }

  /** La pestaña se escondió o volvió a verse: lo que se venía contando no sigue del otro lado. */
  pausa(): void {
    this.ventana.length = 0;
    this.lentasEnBaja = 0;
    this.trabados = 0;
  }

  private avisar(): void {
    this.avisado = true;
    this.noAlcanza?.();
  }
}
