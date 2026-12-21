/**
 * La calidad del dibujo, según lo que aguanta el equipo.
 *
 * El show se mira en lo que haya: la placa de video de quien organiza, el
 * proyector de una laptop sin placa o un celular de gama media. Lo que se ve
 * mejor y cuesta se prende solo donde el equipo aguanta, y se apaga solo si
 * los cuadros empiezan a tardar. Nunca al revés: un equipo lento nunca dibuja
 * más que antes, y uno que tropieza baja (21 de octubre de
 * 2026: mejorar la calidad gráfica y que siga siendo rápido).
 *
 * Tres niveles:
 * - `alta`: el desenfoque de la cámara a la resolución del lienzo y con el
 *   suavizado de bordes; papel picado abundante.
 * - `media`: el desenfoque a resolución 1 y sin suavizado, como fue siempre;
 *   menos papel picado.
 * - `baja`: sin desenfoque (es una pasada más sobre toda la pantalla) y el
 *   papel picado justo. Si lo que tarda es la placa, también baja a tres
 *   cuartos la resolución de una pantalla de alta densidad, nunca por debajo
 *   de 1; si lo que tarda es el código del juego (un celular con el procesador
 *   justo), menos píxeles no lo apurarían y la imagen queda nítida.
 *
 * El nivel no toca el sorteo ni el guion: el ganador, los tiempos y lo que
 * pasa en la escena son los mismos en los tres. Se decide con el reloj de los
 * cuadros, el mismo que mueve el juego: con el reloj cambiado del auditor
 * exigente cada cuadro dura lo mismo y la misma ronda se dibuja igual.
 */
export type Nivel = "alta" | "media" | "baja";

export interface Ajustes {
  /** Píxeles del lienzo por píxel de la pantalla. */
  resolucion: number;
  /** El desenfoque de los acercamientos rápidos de la cámara. */
  desenfoque: "pleno" | "simple" | "no";
  /** Las tiras de papel picado del cartel del ganador. */
  papeles: number;
}

/** El tope de densidad de siempre: más de 2 no se nota en un celular y cuesta el doble. */
export const densidad = (dpr: number): number => Math.min(dpr || 1, 2);

const PAPELES: Record<Nivel, number> = { alta: 240, media: 170, baja: 100 };

/**
 * Lo que dibuja cada nivel. Con el modo para compartir, cuatro de cada diez
 * tiras de papel picado: el ruido se pierde en Zoom. `porPlaca`: lo que tarda
 * es la placa (solo entonces baja achica la resolución).
 */
export function ajustesDe(nivel: Nivel, dpr: number, compartir: boolean, porPlaca = true): Ajustes {
  const base = densidad(dpr);
  const papeles = PAPELES[nivel];
  return {
    resolucion: nivel === "baja" && porPlaca && base > 1 ? Math.max(1, Math.round(base * 0.75 * 4) / 4) : base,
    desenfoque: nivel === "alta" ? "pleno" : nivel === "media" ? "simple" : "no",
    papeles: compartir ? Math.round(papeles * 0.4) : papeles,
  };
}

const NIVELES: readonly Nivel[] = ["alta", "media", "baja"];
const esNivel = (s: string | null): s is Nivel => !!s && (NIVELES as readonly string[]).includes(s);

/**
 * Lo que se aprendió en el show anterior de esta página: el siguiente arranca
 * ahí, sin volver a tropezar para darse cuenta.
 */
let aprendido: Nivel | null = null;

/**
 * Con qué nivel arranca un show. `?calidad=alta|media|baja` lo fija y nadie lo
 * mueve (para medir y para los auditores). Si no, lo aprendido en el show
 * anterior; si es el primero, `alta`, o `baja` si el navegador dibuja por
 * software (una laptop sin placa, o una placa que el navegador no usa).
 */
export function nivelInicial(pedido: string | null, software: boolean): { nivel: Nivel; fijo: boolean } {
  if (esNivel(pedido)) return { nivel: pedido, fijo: true };
  if (aprendido) return { nivel: aprendido, fijo: false };
  return { nivel: software ? "baja" : "alta", fijo: false };
}

/** Anota el nivel al que bajó un show, para el próximo. */
export function aprender(nivel: Nivel): void {
  aprendido = nivel;
}

/** Para las pruebas: olvida lo aprendido. */
export function olvidar(): void {
  aprendido = null;
}

/** Lo que puede costar de más el desenfoque pleno en un cuadro, en ms, antes de bajar a media. */
const DESENFOQUE_CARO = 6;
/** Un cuadro sin desenfoque que tarda esto ya no deja lugar para el juego: baja. */
const ESCENA_CARA = 20;

/**
 * El nivel con que arranca el show según lo que tardó la placa en dibujar la
 * escena armada, sin y con el desenfoque pleno, antes de mostrar el estadio
 * (mientras la sala lee la tarjeta de cómo se juega). Así un equipo que no da
 * abasto arranca abajo sin tropezar delante de nadie; el gobernador sigue
 * mirando después. Solo baja desde `alta`.
 */
export function nivelMedido(nivel: Nivel, sinDesenfoque: number, conDesenfoque: number): Nivel {
  if (nivel !== "alta") return nivel;
  if (sinDesenfoque > ESCENA_CARA) return "baja";
  if (conDesenfoque - sinDesenfoque > DESENFOQUE_CARO) return "media";
  return "alta";
}

/**
 * Si lo que tarda es la placa y no el código: de un cuadro de `total` ms, el
 * código del juego (armar la escena y mandarla a dibujar) se llevó `codigo`.
 * Con más de la mitad en la placa, menos píxeles sí apuran.
 */
export const esPorPlaca = (codigo: number, total: number): boolean => total - codigo > codigo;

/** Los primeros cuadros no cuentan: el arranque paga texturas, textos y sombreadores. */
const ARRANQUE = 30;
/** Cuántos cuadros mira antes de decidir. */
const VENTANA = 48;
/** Un cuadro que tarda más que esto se perdió en una pantalla de 60 Hz: menos de 45 por segundo. */
const LENTO = 22;
/** Un hueco así es la pestaña escondida o el depurador, no el dibujo. */
const HUECO = 250;

/**
 * Si el décimo más rápido de los cuadros de una ventana tarda más que esto, la pantalla no da cuadros más seguido que unos
 * 30 por segundo: un aparato limitado a 30 (ahorro de batería, pantalla de 30 Hz) da cuadros parejos cerca de 33 ms.
 */
const RITMO_DE_30 = 28;
/**
 * En un aparato limitado a 30 cuadros, la mediana arriba de esto (menos de 22 por segundo) es que de verdad no llega. Es
 * la misma vara con que el 3D sale al 2D desde el nivel bajo (`tres/calidad.ts`).
 */
export const LENTO_A_30 = 45;

/**
 * El ritmo de la pantalla, aprendido en el mismo show: lo usan los dos gobernadores, el de PixiJS y el del 3D. Un aparato
 * limitado a 30 cuadros da cuadros parejos cerca de 33 ms y no le falta nada: no se lo baja de calidad. Uno de 60 Hz que no
 * llega da cuadros desparejos, unos a tiempo (16,7 ms) y otros perdidos (33 ms o más): ese sí baja, como siempre. Se
 * guarda el décimo más rápido de cada ventana, el menor que se vio: una pantalla que alguna vez dio cuadros a 60 es de
 * 60, aunque después se atasque pareja en 33. Una de 60 Hz atada desde el primer cuadro a 33 ms parejos no se distingue
 * de una de 30, y se ve igual de fluida.
 */
export class RitmoDePantalla {
  private rapido = Number.POSITIVE_INFINITY;

  /** Mira una ventana de cuadros ya ordenada de menor a mayor. */
  ver(orden: readonly number[]): void {
    const p = orden[Math.floor(orden.length * 0.1)];
    if (p !== undefined && p > 0) this.rapido = Math.min(this.rapido, p);
  }

  /** `true` si la pantalla no dio nunca cuadros más seguido que 30 por segundo. */
  get a30(): boolean {
    return Number.isFinite(this.rapido) && this.rapido > RITMO_DE_30;
  }

  /** Desde cuántos ms un cuadro se perdió en esta pantalla: `a60` en una de 60 Hz, `LENTO_A_30` en una limitada a 30. */
  lento(a60: number): number {
    return this.a30 ? LENTO_A_30 : a60;
  }
}

/**
 * Mira cuánto tarda cada cuadro y baja de nivel si el equipo no da abasto.
 * Nunca sube: subir y bajar en el mismo show se vería como un parpadeo.
 *
 * - De `alta` a `media`: si el diez por ciento más lento de 48 cuadros pasa
 *   de 22 ms. El desenfoque pleno cuesta solo en los acercamientos rápidos, que
 *   no son todos los cuadros, y la mediana no lo vería.
 * - A `baja`: si la mediana pasa de 22 ms, desde cualquier nivel.
 *
 * En un aparato limitado a 30 cuadros (`RitmoDePantalla`) la vara es 45 ms en
 * vez de 22: sus 33 ms parejos no son cuadros perdidos.
 */
export class Gobernador {
  private vistos = 0;
  private readonly ventana: number[] = [];
  private readonly codigo: number[] = [];
  private readonly ritmo = new RitmoDePantalla();

  constructor(
    public nivel: Nivel,
    private readonly bajar: (n: Nivel, porPlaca: boolean) => void,
    private readonly fijo = false,
  ) {}

  /**
   * Cuánto tardó el último cuadro, en milisegundos, y cuánto de eso se llevó el
   * código del juego: si es casi todo, el que no da abasto es el procesador, y
   * bajar la resolución no apuraría nada (`esPorPlaca`).
   */
  cuadro(ms: number, codigo = 0): void {
    if (this.fijo || this.nivel === "baja") return;
    if (++this.vistos <= ARRANQUE) return;
    if (!(ms > 0) || ms > HUECO) return;
    this.ventana.push(ms);
    this.codigo.push(codigo);
    if (this.ventana.length < VENTANA) return;
    const s = [...this.ventana].sort((a, b) => a - b);
    const c = [...this.codigo].sort((a, b) => a - b);
    this.ventana.length = 0;
    this.codigo.length = 0;
    const q = (v: number[], p: number): number => v[Math.min(v.length - 1, Math.floor(v.length * p))] ?? 0;
    this.ritmo.ver(s);
    const lento = this.ritmo.lento(LENTO);
    const sig: Nivel | null = q(s, 0.5) > lento ? "baja" : this.nivel === "alta" && q(s, 0.9) > lento ? "media" : null;
    if (!sig) return;
    this.nivel = sig;
    this.bajar(sig, esPorPlaca(q(c, 0.5), q(s, 0.5)));
  }
}

let porSoftware: boolean | null = null;

/**
 * Si el navegador dibuja WebGL por software: sin placa, o con una que no usa.
 * Un contexto de prueba con `failIfMajorPerformanceCaveat` no nace en ese caso.
 * Se pregunta una vez por página y el contexto se suelta enseguida: los
 * navegadores aguantan pocos a la vez.
 */
export function dibujaPorSoftware(): boolean {
  if (porSoftware !== null) return porSoftware;
  try {
    const c = document.createElement("canvas");
    const o: WebGLContextAttributes = { failIfMajorPerformanceCaveat: true };
    const gl = c.getContext("webgl2", o) ?? c.getContext("webgl", o);
    porSoftware = !gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    porSoftware = false;
  }
  return porSoftware;
}
