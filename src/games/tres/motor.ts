import { PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { enLaPrevia } from "../previa";
import { armadoPorPartes, deUnaPasada } from "./armado";
import type { Caja3D } from "./caja";
import { Gobernador3D, ajustes3D, entornoDelEquipo3D, nivelInicial3D, type Ajustes3D, type Nivel3D } from "./calidad";
import { aplicarPose, crearMapa, poseCamara, type Mapa, type PerfilMapa } from "./camara";
import type { ConFiesta } from "./fiesta";
import { crearFiesta, type FiestaDelMundo } from "./fiesta/escena";
import { sinAzarDeTres } from "./ids";
import { esconderSinPlaca, medirCuadros, vigilarContexto, type MotivoSalida } from "./salida-2d";
import type { EntradaBase, Fabrica3D, Montaje3D, Pantalla3D } from "./tipos";
import { nitidez } from "../../ui/show/ritmo";
import type { Game } from "../../state";
import { engancharVineta, type OpcionesDeCamara, type VinetaEnchufada } from "../vineta/camara-3d";

/**
 * El motor común del 3D: three.js cargado una sola vez para todos los juegos, la escena debajo del lienzo de PixiJS
 * (que queda transparente encima con el relator, el cartel, el foco y los nombres), el tamaño que sigue a la
 * pantalla, la calidad por equipo y todo lo que hay que soltar al cerrar.
 *
 * Este archivo importa three.js a las claras: por eso solo se carga con `import()` desde `registro.ts`, y nunca desde el
 * archivo de un juego en 2D (que habla con el 3D por los tipos de `tipos.ts` y por `enchufar3D`, que no pesan nada).
 * `vite.config.ts` junta three.js en un trozo con nombre propio (`three`) que todos los juegos comparten.
 *
 * El motor no decide nada del juego. Cada cuadro, `cuadro` acomoda la cámara a la del director del 2D, deja que el
 * juego acomode su escena y renderiza.
 */

/** Lo que se tira al cerrar: geometrías, materiales y texturas creadas por el 3D de un juego. */
export class Basura {
  private readonly cosas: { dispose(): void }[] = [];
  add<T extends { dispose(): void }>(x: T): T {
    this.cosas.push(x);
    return x;
  }
  vaciar(): void {
    for (const c of this.cosas) c.dispose();
    this.cosas.length = 0;
  }
}

/** Lo que `?auditar=3d` deja en `window.__tres` (lo leen `capturas-3d.mjs` y los auditores). */
export interface Auditoria3D {
  cuadros: number;
  /** Ms entre un cuadro y el siguiente. */
  intervalos: number[];
  /** Ms de CPU que tarda cada cuadro del 3D. */
  cpu: number[];
  ultima: number;
  t: number;
  /** La hora de juego de cada momento que el auditor quiere fotografiar (el juego la llena). */
  horas: number[];
  /** Dónde puso cada figura en el 3D, para comparar con el plan 2D (el juego la llena). */
  puestos: { persona: number; x: number; z: number }[];
}

const SIN_VINETAS: ReadonlySet<string> = new Set();

export interface Motor3D {
  readonly renderer: WebGLRenderer;
  readonly escena: Scene;
  readonly camara: PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
  /** Todo lo que la vista cree (geometrías, materiales, texturas) va acá para que `destruir` lo suelte. */
  readonly basura: Basura;
  /** La calidad de ahora: mirala en cada cuadro, puede bajar en el medio del show. */
  readonly ajustes: Ajustes3D;
  readonly tema: "claro" | "oscuro";
  /** Con `?auditar=3d`, el objeto de `window.__tres`; si no, null. */
  readonly auditoria: Auditoria3D | null;
  /** Pide que te avisen cuando la calidad baja (para apagar sombras, partículas). */
  alCambiarNivel(fn: (a: Ajustes3D) => void): void;
  /**
   * Un cuadro: acomoda el lienzo al tamaño de la pantalla, pone la cámara donde la tiene el director del 2D, llama a
   * `dibujar` (acá el juego acomoda su escena; sin azar de three.js) y renderiza. `perfil` dice cómo se mira (ver
   * `PerfilMapa`); `dibujar` recibe el `Mapa` de este cuadro.
   */
  cuadro(e: EntradaBase, perfil: PerfilMapa, dibujar: (mapa: Mapa, pose: ReturnType<typeof poseCamara>) => void): void;
  /** El `Mapa` para esta pantalla, para armar lo fijo del mundo (sin esperar un cuadro). */
  mapa(u: number, perfil: PerfilMapa): Mapa;
  /** Dónde cae en la pantalla una figura con la cabeza en `cabeza` y los pies en `pie` (puntos 3D), con la cámara del último cuadro. Null si está detrás de la cámara. */
  pantalla(cabeza: readonly [number, number, number], pie: readonly [number, number, number]): Pantalla3D | null;
  /** Un punto 3D en la pantalla, en píxeles (x, y) y profundidad (z, menor es más cerca). Null si está detrás de la cámara. */
  proyectar(x: number, y: number, z: number): { x: number; y: number; z: number } | null;
  /** La fiesta de quien ganó (`fiesta/`) pone lo suyo antes de dibujar cada cuadro, con la cámara ya puesta. */
  festejar(fiesta: Pick<FiestaDelMundo, "cuadro" | "medida" | "tranquila" | "armando">): void;
  /** Cómo se ve de cerca a alguien de este juego: con esto, `EntradaBase.vineta` se dibuja viva (`src/games/vineta/`). */
  conVineta(o: { readonly juego: Game } & Pick<OpcionesDeCamara, "luces" | "fondo" | "todas" | "retratar">): void;
  /** Qué marcos quedaron pintados en el último cuadro. */
  readonly vinetas: ReadonlySet<string>;
  /** Cuánto mide la pantalla del 3D ahora. */
  tamano(): { w: number; h: number };
  /** Suelta la basura, el renderer y el contexto. Lo llama `definir3D` al destruir la vista. */
  destruir(): void;
}

/** Lo que `crearMotor` necesita del sitio. */
export interface OpcionesMotor {
  /** El lienzo de PixiJS: el 3D va justo debajo. */
  lienzoPixi: HTMLCanvasElement;
  tema: "claro" | "oscuro";
  auditar: boolean;
  /**
   * Se perdió el contexto de WebGL con la pestaña a la vista y el navegador no lo devolvió. Se llama una sola vez. Si lo
   * devuelve no se llama nada: three.js se rearma solo y el cuadro siguiente sigue donde iba.
   */
  alNoAlcanzar?: (motivo?: MotivoSalida, nivel?: Nivel3D) => void;
  /** El nivel en que iba el 3D que se perdió, si este lo reemplaza. */
  veniaDe?: Nivel3D | undefined;
  /**
   * Dibujar en una caja de la página (la vitrina de juegos, `caja.ts`), con su lienzo, su contexto y su calidad fija, en
   * vez de en la pantalla del show. Sin decirlo, lo de siempre: `#tres-canvas` debajo del lienzo de PixiJS.
   */
  caja?: Caja3D | undefined;
}

/**
 * Crea el motor, o devuelve null si no arranca (sin memoria): el estadio pone el mundo sin WebGL (`mundo/relevo.ts`).
 * Todo el motor se arma sin tocar `Math.random`.
 */
export function crearMotor(o: OpcionesMotor): Motor3D | null {
  try {
    return sinAzarDeTres(() => armarMotor(o));
  } catch (err) {
    console.warn("[3d] no arrancó", err);
    return null;
  }
}

function armarMotor(o: OpcionesMotor): Motor3D {
  const entorno = entornoDelEquipo3D();
  const arranque = nivelInicial3D(entorno, o.veniaDe ? { veniaDe: o.veniaDe } : {});
  const caja = o.caja;
  let ajustes = caja ? caja.ajustes : ajustes3D(arranque.nivel, entorno);
  const renderer = caja ? caja.renderer : new WebGLRenderer({
    antialias: ajustes.antialias,
    alpha: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: o.auditar,
  });
  const canvas = renderer.domElement;
  // En una caja, el lienzo lo pone quien la arma: `#tres-canvas` es solo del show.
  if (!caja) {
    document.getElementById("tres-canvas")?.remove();
    canvas.id = "tres-canvas";
    canvas.dataset.calidad = ajustes.nivel;
    // Justo debajo del lienzo de PixiJS, que va transparente encima.
    o.lienzoPixi.before(canvas);
  }
  renderer.setPixelRatio(ajustes.pixelRatio);
  renderer.shadowMap.enabled = ajustes.sombras === "mapa";
  renderer.shadowMap.type = PCFShadowMap;

  let perdido = false;
  // El lienzo de una caja pasa de un juego a otro y quien la arma ya mira si se corta: acá no se le suma nada.
  if (!caja) {
    canvas.addEventListener("webglcontextlost", (ev) => {
      ev.preventDefault();
      perdido = true;
    });
    canvas.addEventListener("webglcontextrestored", () => {
      perdido = false;
    });
  }
  const velo = caja ? null : esconderSinPlaca(canvas);
  const soltarVigia = o.alNoAlcanzar ? vigilarContexto(canvas, () => o.alNoAlcanzar?.("contexto", ajustes.nivel)) : (): void => {};

  const escena = new Scene();
  const camara = new PerspectiveCamera(36, 1, 0.5, 4000);
  const basura = new Basura();
  const oyentes: ((a: Ajustes3D) => void)[] = [];
  const bajar = (n: Nivel3D): void => {
    ajustes = ajustes3D(n, entorno);
    canvas.dataset.calidad = n;
    renderer.setPixelRatio(ajustes.pixelRatio);
    renderer.shadowMap.enabled = ajustes.sombras === "mapa";
    renderer.setSize(W, H, false);
    for (const fn of oyentes) fn(ajustes);
  };
  const gobernador = new Gobernador3D(arranque.nivel, bajar, arranque.fijo || !!caja);
  // Un tic por cuadro dibujado (el enchufe ya salta los pasos de en medio), solo con la pestaña a la vista.
  const medidor = medirCuadros(gobernador);
  // El objeto `ajustes` se reemplaza al bajar: se expone con un getter para que quien lo guardó vea siempre el de ahora.
  const auditoria: Auditoria3D | null = o.auditar ? { cuadros: 0, intervalos: [], cpu: [], ultima: 0, t: 0, horas: [], puestos: [] } : null;
  if (auditoria) (window as unknown as { __tres: Auditoria3D }).__tres = auditoria;

  let W = 0, H = 0;
  let fiesta: Parameters<Motor3D["festejar"]>[0] | null = null;
  let vineta: VinetaEnchufada | null = null;
  /** Ya pasó lo mejor de la fiesta, que queda abierta varios minutos: desde acá, los píxeles que se pintan tienen el tope de `nitidez`. */
  let enCalma = false;
  const armada = armadoPorPartes(renderer, escena, camara, undefined, caja);
  let mirada = false;
  const v = new Vector3();
  const mapas = new Map<string, Mapa>();
  const mapa = (u: number, p: PerfilMapa): Mapa => {
    const k = `${u}|${p.zc}|${p.tam}`;
    let m = mapas.get(k);
    if (!m) {
      m = crearMapa(p, u);
      if (mapas.size > 8) mapas.clear();
      mapas.set(k, m);
    }
    return m;
  };
  return {
    renderer,
    escena,
    camara,
    canvas,
    basura,
    get ajustes() {
      return ajustes;
    },
    tema: o.tema,
    auditoria,
    alCambiarNivel: (fn) => void oyentes.push(fn),
    mapa,
    tamano: () => ({ w: W, h: H }),
    cuadro(e, perfil, dibujar) {
      const t0 = performance.now();
      // La fiesta larga va a propósito con menos cuadros: no es que el aparato no llegue.
      if (fiesta?.tranquila()) medidor.pausa();
      else medidor.tic(t0);
      // En la fiesta el juego ya no se entera de que la pantalla cambió: la medida la dice ella.
      const { w, h } = fiesta?.medida() ?? e;
      if (w !== W || h !== H) {
        W = w;
        H = h;
        renderer.setSize(W, H, false);
      }
      enCalma ||= fiesta?.tranquila() === true;
      if (enCalma) {
        const pr = nitidez(W, H, ajustes.pixelRatio);
        if (pr !== renderer.getPixelRatio()) renderer.setPixelRatio(pr);
      }
      const pose = poseCamara(e.cam, e.h, e.u, perfil);
      sinAzarDeTres(() => {
        dibujar(mapa(e.u, perfil), pose);
        aplicarPose(camara, pose, W / Math.max(1, H));
        const [x, , z] = poseCamara({ x: e.w / 2, y: e.h / 2, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, e.h, e.u, perfil).mira;
        const deshacer = fiesta?.cuadro(pose, { x, z });
        if (!mirada) {
          mirada = true;
          deUnaPasada(escena);
        }
        if (!perdido && armada()) {
          renderer.render(escena, camara);
          vineta?.cuadro(e.vineta, { w: W, h: H });
          velo?.pintado();
        } else vineta?.cuadro(null, { w: W, h: H });
        deshacer?.();
      });
      if (fiesta?.armando()) medidor.saltar();
      if (auditoria) {
        const ahora = performance.now();
        if (auditoria.ultima) auditoria.intervalos.push(ahora - auditoria.ultima);
        auditoria.ultima = ahora;
        auditoria.cpu.push(ahora - t0);
        auditoria.cuadros++;
        auditoria.t = e.t;
      }
    },
    festejar: (f) => void (fiesta = f),
    conVineta({ juego, ...suyo }) {
      vineta?.destruir();
      vineta = caja ? null : engancharVineta({ juego, nivel: () => ajustes.nivel, camara: () => ({ ...suyo, renderer, escena, suave: ajustes.antialias }) });
    },
    get vinetas() {
      return vineta?.vivas ?? SIN_VINETAS;
    },
    proyectar(x, y, z) {
      v.set(x, y, z).project(camara);
      if (v.z > 1) return null;
      return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, z: v.z };
    },
    pantalla(cabeza, pie) {
      if (W === 0) return null;
      v.set(cabeza[0], cabeza[1], cabeza[2]).project(camara);
      if (v.z > 1) return null;
      const x = ((v.x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
      v.set(pie[0], pie[1], pie[2]).project(camara);
      const yPie = ((1 - v.y) / 2) * H;
      return { x, y, alto: Math.abs(yPie - y) };
    },
    destruir() {
      // Antes de soltar el contexto a propósito: también avisa la pérdida.
      soltarVigia();
      velo?.soltar();
      medidor.soltar();
      vineta?.destruir();
      basura.vaciar();
      if (caja) {
        // El contexto queda para el juego que sigue en la caja.
        caja.limpiar(escena);
        return;
      }
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      if (auditoria && (window as unknown as { __tres?: Auditoria3D }).__tres === auditoria) delete (window as unknown as { __tres?: Auditoria3D }).__tres;
    },
  };
}

/**
 * Arma ya los programas de la placa de todo lo que hay en la escena, también de lo que todavía no se ve. Armarlos cuando
 * aparecen se ve como un tirón, y lo que aparece tarde es justo el golpe. `caja`: la de la vitrina, si se dibuja ahí.
 */
export function compilarYa(motor: Pick<Motor3D, "escena" | "camara" | "renderer">, caja?: Pick<Caja3D, "quieta">): void {
  // Con el título arriba, y en la escena quieta de un celular, se arman por partes, y si el título se salta siguen de a poco (`armado.ts`).
  if (enLaPrevia() || caja?.quieta) return;
  deUnaPasada(motor.escena);
  try {
    motor.renderer.compile(motor.escena, motor.camara);
  } catch {
    // Si no puede, se arman al dibujar.
  }
}

/**
 * Lo que el archivo de un juego en 3D exporta: del `Fabrica3D` que escribe quien porta, un montaje que sabe crear el
 * motor, armar la vista y soltar todo junto. Devuelve null si el 3D no arranca.
 */
export function definir3D<E extends EntradaBase>(fabrica: Fabrica3D<E>): Montaje3D<E> {
  return (lienzoPixi, o) => {
    const motor = crearMotor({ lienzoPixi, tema: o.tema, auditar: o.auditar, alNoAlcanzar: o.alNoAlcanzar, veniaDe: o.veniaDe, caja: o.caja });
    if (!motor) return null;
    try {
      const vista = sinAzarDeTres(() => fabrica(motor, o));
      // En una caja de la página nadie gana.
      const festejo = o.caja ? null : crearFiesta(motor, vista as ConFiesta);
      if (festejo) motor.festejar(festejo);
      return {
        ...(festejo ? { festejo } : {}),
        frame: (e) => vista.frame(e),
        pantallaDe: (id) => vista.pantallaDe(id),
        vinetas: () => motor.vinetas,
        reconstruir: () => sinAzarDeTres(() => vista.reconstruir?.()),
        destruir() {
          try {
            festejo?.soltar();
            vista.destruir();
          } finally {
            motor.destruir();
          }
        },
      };
    } catch (err) {
      console.warn("[3d] la vista no arrancó", err);
      motor.destruir();
      return null;
    }
  };
}
