import {
  BackSide, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide,
  Euler, Float32BufferAttribute, Fog, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, Material, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  Object3D, PerspectiveCamera, PlaneGeometry, Quaternion, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace, Sprite, SpriteMaterial, Texture, Vector3, WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { guirnalda } from "../navidad";
import { Gobernador3D, ajustes3D, arranqueCarrera3D, entornoDelEquipo3D } from "../tres/calidad";
import { medirCuadros, vigilarContexto, type MotivoSalida } from "../tres/salida-2d";
import { crearNavidad3D } from "./carrera-navidad-3d";
import { LLAMA_ALTO } from "./carrera-forma";
import {
  TAM3D, ZC, altoPostePorton, camara3D, colocar, corrimientoLider, escala3D, escalaMarca, finishPostOpacity, MARCA_ALTO, PUNTOS_LLAMA,
  type CajaPantalla3D, type Entrada3D, type Fabrica3D, type Geometria3D, type OpcionesFabrica3D, type Pantalla3D, type SolidoDibujado, type Vista3D,
} from "./carrera-3d-mapa";
import { sinAzarDeTres } from "./carrera-3d-ids";
import { crearEfectos3D } from "./carrera-3d-obstaculos";
import { crearLider3D, modoLider } from "./carrera-3d-lider";
import { crearFoto3D, type Foto3D } from "./foto-de-llegada-3d";
import { luzDe } from "./carrera-luz";
import { PIEDRITA_COLOR } from "./carrera-piedritas";
import type { Momento } from "./llama";
import { posturaObstaculo } from "./llama-obstaculos";

/**
 * La carrera de llamas en 3D, con three.js. Nació como prototipo detrás de
 * `?motor=3d` (docs/motores.md) y desde el pedido 629 se ve por defecto: la
 * carrera está en la lista de juegos con 3D (`JUEGOS_CON_3D`).
 *
 * No decide ni calcula nada de la carrera: dibuja lo que la escena 2D
 * (`carrera.ts`) ya puso, desde una cámara con perspectiva que mira lo mismo
 * que el director del 2D (`carrera-3d-mapa.ts`). El estadio de PixiJS queda
 * encima, transparente: el relator, la cinta, el cartel, el foco y los
 * nombres son los de siempre.
 *
 * Sin azar: lo que se mueve es función de la hora del juego (`t`) y lo que
 * parece azar (la tribuna, las piedras) sale de un hash de su lugar.
 */

const hash = (a: number, b = 0): number => {
  let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const GRIS = new Color(0x9d9aa8);

/** Lo que se tira al cerrar: geometrías, materiales y texturas creadas acá. */
class Basura {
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

function lienzo(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d");
}

function texturaDe(cx: CanvasRenderingContext2D, b: Basura): Texture {
  const t = b.add(new CanvasTexture(cx.canvas));
  t.colorSpace = SRGBColorSpace;
  return t;
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, "0")}`;

/* ================================================================= la llama */

interface PataRig {
  cadera: Group;
  rodilla: Group;
}

interface LlamaRig {
  raiz: Group;
  cuerpo: Group;
  cuello: Group;
  orejas: Mesh[];
  cola: Group;
  patas: PataRig[];
  pelaje: MeshLambertMaterial;
  pelajeLejos: MeshLambertMaterial;
  mantaMat: MeshLambertMaterial;
  mantaBase: Color;
  base: Color;
  baseLejos: Color;
  aviso: Sprite;
  avisoMat: SpriteMaterial;
  /** La altura de la cabeza, en unidades del dibujo. */
  cabeza: number;
}

function formaDelGorro(b: Basura): ConeGeometry {
  const cono = b.add(new ConeGeometry(1, 1, 10, 5));
  const p = cono.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    const giro = Math.PI * t;
    const ancho = p.getX(i) * 10;
    p.setXYZ(i, ancho * Math.cos(giro) - 23 * t, (ancho + 10) * Math.sin(giro) - 3 * t, p.getZ(i) * 8);
  }
  return cono;
}

/** El borde y el pompón del gorro, en una sola pieza: un dibujo menos por llama. */
function bordeYPompon(b: Basura, cilindro: CylinderGeometry, esfera: SphereGeometry): BufferGeometry {
  const borde = cilindro.clone().scale(11.6, 4.5, 9.2).rotateZ(0.14).translate(4, 46, 0);
  const pompon = esfera.clone().scale(4.5, 4.5, 4.5).translate(-19, 43, 0);
  const junto = b.add(mergeGeometries([borde, pompon]));
  borde.dispose();
  pompon.dispose();
  return junto;
}

function tejido(b: Basura): MeshBasicMaterial {
  const c = lienzo(256, 64);
  if (!c) return b.add(new MeshBasicMaterial({ color: 0xf3328f }));
  c.fillStyle = "#f3328f";
  c.fillRect(0, 0, 256, 64);
  c.lineWidth = 7;
  c.strokeStyle = "#ffd24d";
  c.beginPath();
  for (let i = 0; i <= 16; i++) c.lineTo(16 * i, i % 2 ? 48 : 29);
  c.stroke();
  return b.add(new MeshBasicMaterial({ map: texturaDe(c, b) }));
}

interface Piezas {
  gorro: { forma: ConeGeometry; lana: MeshBasicMaterial; borde: BufferGeometry; crema: MeshLambertMaterial } | null;
  esfera: SphereGeometry;
  cilindro: CylinderGeometry;
  caja: BoxGeometry;
  cono: ConeGeometry;
  sombra: CircleGeometry;
  tinta: MeshLambertMaterial;
  hocico: MeshLambertMaterial;
  sombraMat: MeshBasicMaterial;
  avisos: { "!": Texture | null; "?!": Texture | null; zZ: Texture | null };
}

function crearPiezas(b: Basura, navidad = false): Piezas {
  const sombra = b.add(new CircleGeometry(1, 18));
  sombra.rotateX(-Math.PI / 2);
  const cilindro = b.add(new CylinderGeometry(1, 1, 1, 7, 1));
  const esfera = b.add(new SphereGeometry(1, 10, 8));
  const cono = b.add(new ConeGeometry(1, 1, 5, 1));
  cono.translate(0, 0.5, 0);
  const aviso = (txt: string, fondo: number): Texture | null => {
    const cx = lienzo(128, 128);
    if (!cx) return null;
    cx.font = "900 88px system-ui, sans-serif";
    cx.textAlign = "center";
    cx.textBaseline = "middle";
    cx.lineJoin = "round";
    cx.lineWidth = 16;
    cx.strokeStyle = "#16161f";
    cx.strokeText(txt, 64, 70);
    cx.fillStyle = hex(fondo);
    cx.fillText(txt, 64, 70);
    return texturaDe(cx, b);
  };
  return {
    gorro: navidad ? {
      forma: formaDelGorro(b), lana: tejido(b), borde: bordeYPompon(b, cilindro, esfera), crema: b.add(new MeshLambertMaterial({ color: 0xfff6e9 })),
    } : null,
    esfera,
    cilindro,
    caja: b.add(new BoxGeometry(1, 1, 1)),
    cono,
    sombra,
    tinta: b.add(new MeshLambertMaterial({ color: 0x16161f })),
    hocico: b.add(new MeshLambertMaterial({ color: 0x3a2a22 })),
    sombraMat: b.add(new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })),
    // Las marcas de los obstáculos van en crema con borde de tinta: el amarillo es de quien va adelante.
    avisos: { "!": aviso("!", MARCA_COLOR), "?!": aviso("?!", MARCA_COLOR), zZ: aviso("zZ", 0xf3ead8) },
  };
}

/** El color de las marcas de los obstáculos ("!", "?!"): crema, con borde de tinta. */
const MARCA_COLOR = 0xf3ead8;
/** Dónde va la marca, en unidades del dibujo de la llama: delante de la cara, a la altura de los ojos, y no encima de la cabeza, donde se apoya la ficha. */
const MARCA_LUGAR = { x: 60, y: 92 };

const oscurecer = (c: number, f: number): number => {
  const r = Math.min(255, ((c >> 16) & 255) * f), g = Math.min(255, ((c >> 8) & 255) * f), b = Math.min(255, (c & 255) * f);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
};

/** Una llama de pocos polígonos, mirando a +x, con los pies en y = 0 y medida en unidades del dibujo (`LLAMA_ALTO` de alto). */
function crearLlama3D(P: Piezas, b: Basura, color: { pelaje: number; manta: number }): LlamaRig {
  const base = new Color(color.pelaje);
  const baseLejos = new Color(oscurecer(color.pelaje, 0.72));
  const pelaje = b.add(new MeshLambertMaterial({ color: base, flatShading: true }));
  const pelajeLejos = b.add(new MeshLambertMaterial({ color: baseLejos, flatShading: true }));
  const manta = b.add(new MeshLambertMaterial({ color: color.manta, flatShading: true }));
  const raya = b.add(new MeshLambertMaterial({ color: 0xffc629, flatShading: true }));
  const raiz = new Group();
  const sombra = new Mesh(P.sombra, P.sombraMat);
  sombra.scale.set(26, 1, 12);
  sombra.position.y = 0.4;
  raiz.add(sombra);
  const cuerpo = new Group();
  raiz.add(cuerpo);

  const pieza = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): Mesh => {
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    return m;
  };

  // El torso, la manta de colores y la cola.
  cuerpo.add(pieza(P.esfera, pelaje, 0, 36, 0, 25, 14, 12.5));
  cuerpo.add(pieza(P.caja, manta, 0, 47.5, 0, 30, 3, 21));
  cuerpo.add(pieza(P.caja, manta, 0, 40, 11.2, 30, 15, 2));
  cuerpo.add(pieza(P.caja, manta, 0, 40, -11.2, 30, 15, 2));
  cuerpo.add(pieza(P.caja, raya, 0, 43, 11.6, 30, 2.4, 1.4));
  cuerpo.add(pieza(P.caja, raya, 0, 43, -11.6, 30, 2.4, 1.4));
  const cola = new Group();
  cola.position.set(-24, 40, 0);
  cola.add(pieza(P.esfera, pelaje, -4, -1, 0, 7, 6, 6));
  cuerpo.add(cola);

  // Las patas: cadera y rodilla, en dos partes. Las de ese lado de la pista, más oscuras.
  const patas: PataRig[] = [];
  const pata = (x: number, z: number, lejos: boolean): void => {
    const mat = lejos ? pelajeLejos : pelaje;
    const cadera = new Group();
    cadera.position.set(x, 30, z);
    cadera.add(pieza(P.cilindro, mat, 0, -8.5, 0, 3.6, 17, 3.6));
    const rodilla = new Group();
    rodilla.position.set(0, -15, 0);
    rodilla.add(pieza(P.cilindro, mat, 0, -8, 0, 3, 16, 3));
    rodilla.add(pieza(P.caja, P.tinta, 0.8, -15.5, 0, 7, 3.4, 5));
    cadera.add(rodilla);
    cuerpo.add(cadera);
    patas.push({ cadera, rodilla });
  };
  pata(-12, -6.5, true);
  pata(15, -6.5, true);
  pata(-16, 6.5, false);
  pata(11, 6.5, false);

  // El cuello, la cabeza, el hocico y las orejas.
  const cuello = new Group();
  cuello.position.set(16, 42, 0);
  cuello.add(pieza(P.cilindro, pelaje, 0.5, 18, 0, 5.8, 36, 5.8));
  cuello.add(pieza(P.esfera, pelaje, 6, 38, 0, 11.5, 8.5, 7.5));
  cuello.add(pieza(P.esfera, P.hocico, 14.5, 36, 0, 6, 4.8, 4.8));
  cuello.add(pieza(P.esfera, P.tinta, 8, 41, 6.2, 1.9, 1.9, 1.9));
  cuello.add(pieza(P.esfera, P.tinta, 8, 41, -6.2, 1.9, 1.9, 1.9));
  const orejas: Mesh[] = [];
  for (const [x, z, f] of [[1, 3.2, 1], [5, -3.2, 0.92]] as const) {
    const o = pieza(P.cono, f === 1 ? pelaje : pelajeLejos, x, 43, z, 3.6, 12 * f, 3.4);
    cuello.add(o);
    orejas.push(o);
  }
  if (P.gorro) {
    const { forma, lana, borde, crema } = P.gorro;
    // Las orejas quedan adentro del gorro: no se dibujan, y así la llama con gorro cuesta lo mismo que sin él.
    for (const o of orejas) o.visible = false;
    cuello.add(pieza(forma, lana, 4, 46, 0, 1, 1, 1), pieza(borde, crema, 0, 0, 0, 1, 1, 1));
  }
  cuerpo.add(cuello);

  // El aviso de los sustos y del descanso ("!", "?!", "zZ"), siempre mirando a la cámara.
  const avisoMat = b.add(new SpriteMaterial({ map: null, transparent: true, depthTest: false, fog: false }));
  const aviso = new Sprite(avisoMat);
  aviso.position.set(MARCA_LUGAR.x, MARCA_LUGAR.y, 0);
  aviso.scale.set(MARCA_ALTO, MARCA_ALTO, 1);
  aviso.renderOrder = 10;
  aviso.visible = false;
  raiz.add(aviso);

  return { raiz, cuerpo, cuello, orejas, cola, patas, pelaje, pelajeLejos, mantaMat: manta, mantaBase: new Color(color.manta), base, baseLejos, aviso, avisoMat, cabeza: LLAMA_ALTO };
}

/** La postura: la de `llama.ts` (la misma cuenta, con los ángulos espejados porque acá y es para arriba). */
function poner(r: LlamaRig, P: Piezas, ph: number, speed: number, m: Momento): void {
  const sw = 0.55;
  let lean = speed > 1.25 ? 0.07 : 0;
  let plegada = 0;
  let legA = [Math.sin(ph) * sw, Math.sin(ph + 0.9) * sw, Math.sin(ph + Math.PI) * sw, Math.sin(ph + Math.PI + 0.9) * sw];
  let cuelloRot = Math.sin(ph * 2) * 0.05;
  let cuelloGiro = 0;
  let aviso: "!" | "?!" | "zZ" | null = null;
  if (m?.kind === "plantada") {
    legA = [0.25, -0.35, 0.25, -0.35];
    lean = -0.1;
    cuelloRot = -0.25;
    aviso = "!";
  } else if (m?.kind === "tropiezo") lean = 0.35 * Math.sin(Math.PI * Math.min(1, m.p * 1.4));
  else if (posturaObstaculo(m)) {
    const o = posturaObstaculo(m);
    // El 3D usa los ángulos del 2D de siempre (patas hacia atrás positivas): se invierten.
    if (o?.patas) legA = o.patas.map((a) => -a);
    lean = o?.lean ?? lean;
    cuelloRot = o?.cuelloRot ?? cuelloRot;
    cuelloGiro = o?.cuelloGiro ?? 0;
    if (o?.aviso) aviso = o.aviso;
  } else if (m?.kind === "escupida") cuelloRot = -0.35 * Math.sin(Math.PI * m.p);
  else if (m?.kind === "escupido") {
    lean = -0.12 * Math.sin(Math.PI * m.p * 3);
    aviso = "?!";
  } else if (m?.kind === "echada") {
    plegada = Math.min(1, m.p);
    cuelloRot = -0.1;
    if (m.p >= 1) aviso = "zZ";
  }
  const fases = [ph, ph + 0.9, ph + Math.PI, ph + Math.PI + 0.9];
  const rigida = m?.kind === "plantada" || posturaObstaculo(m)?.rigida === true || speed < 0.1;
  r.patas.forEach((l, i) => {
    const a = plegada ? lerp(legA[i] ?? 0, i % 2 ? 1.25 : -1.25, plegada) : (legA[i] ?? 0);
    const k = plegada ? plegada * (i % 2 ? -1.9 : 1.9) : rigida ? 0 : Math.max(0, -Math.cos(fases[i] ?? 0)) * (i % 2 === 0 ? 1.05 : 0.8);
    l.cadera.rotation.z = -a;
    l.rodilla.rotation.z = -k;
    l.cadera.scale.y = 1 - 0.3 * plegada;
  });
  r.cuerpo.rotation.z = -lean;
  r.cuerpo.position.y = plegada ? -15 * plegada : speed > 0.1 ? Math.abs(Math.sin(ph)) * 4 : 0;
  r.cuello.rotation.z = -cuelloRot;
  // Quien escupe mira a la vecina: el cuello gira de costado y vuelve a mirar al frente en cada cuadro sin giro.
  r.cuello.rotation.y = cuelloGiro;
  r.orejas[0]?.rotation.set(0, 0, Math.sin(ph * 2 + 1) * 0.25);
  r.orejas[1]?.rotation.set(0, 0, Math.sin(ph * 2 + 2) * 0.25);
  r.cola.rotation.z = Math.sin(ph * 2) * 0.4;
  r.pelaje.color.copy(r.base).lerp(GRIS, plegada);
  r.pelajeLejos.color.copy(r.baseLejos).lerp(GRIS, plegada);
  const tex = aviso ? P.avisos[aviso] : null;
  r.aviso.visible = !!tex;
  if (tex) {
    r.avisoMat.map = tex;
    r.avisoMat.needsUpdate = true;
    r.aviso.scale.set(aviso === "!" ? 30 : 44, MARCA_ALTO, 1);
  }
}

/* ================================================================= la vista */

interface Colocada {
  rig: LlamaRig;
  cabeza: Vector3;
  pie: Vector3;
  vista: boolean;
}

/**
 * Arma la vista. Si algo falla con el lienzo ya puesto, lo saca y suelta el contexto antes de avisar: el estadio mira ese lienzo
 * para saber si hay 3D (`stage.ts`), y con uno vacío la carrera corría en dos dimensiones sobre el negro.
 */
export const crearVista3D: Fabrica3D = (o: OpcionesFabrica3D): Vista3D => {
  const suelta: (() => void)[] = [];
  try {
    return sinAzarDeTres(() => armarVista3D(o, suelta));
  } catch (err) {
    for (const f of suelta) f();
    throw err;
  }
};

/** `suelta`: lo que hay que deshacer si no termina de armarse. */
function armarVista3D(o: OpcionesFabrica3D, suelta: (() => void)[]): Vista3D {
  // La calidad del equipo, la misma regla que los demás juegos (`tres/calidad.ts`, `arranqueCarrera3D`): un equipo mediano
  // abre la misma carrera con menos resolución y sin suavizado de bordes, en vez de caer al 2D; un celular fuerte, en alta.
  // La escena y el resultado no cambian.
  const equipo = entornoDelEquipo3D();
  const arranque = arranqueCarrera3D(equipo);
  const caja = o.caja;
  const renderer = caja ? caja.renderer : new WebGLRenderer({ antialias: arranque.ajustes.antialias, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: !!o.auditar });
  const canvas = renderer.domElement;
  // En una caja (`tres/caja.ts`), el lienzo y su resolución los pone quien la arma: `#tres-canvas` es solo del show.
  if (!caja) {
    document.getElementById("tres-canvas")?.remove();
    canvas.id = "tres-canvas";
    canvas.dataset.calidad = arranque.nivel;
    // Justo debajo del lienzo de PixiJS, que va transparente encima.
    o.lienzoPixi.before(canvas);
    suelta.push(() => {
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    });
    renderer.setPixelRatio(arranque.ajustes.pixelRatio);
  }
  let W = 0, H = 0;
  // El mismo gobernador que los demás juegos: baja la resolución si los cuadros tardan y, si en el nivel bajo sigue lento
  // o se pierde el contexto de WebGL y no vuelve, avisa que el 3D no alcanza (`tres/salida-2d.ts`): la carrera sigue en 2D.
  let noAlcanza = false;
  let avisado = false;
  const avisar = (motivo: MotivoSalida): void => {
    if (avisado || !o.alNoAlcanzar) return;
    avisado = true;
    o.alNoAlcanzar(motivo);
  };
  const soltarVigia = o.alNoAlcanzar ? vigilarContexto(canvas, () => avisar("contexto")) : (): void => {};
  const gobernador = new Gobernador3D(arranque.nivel, (n) => {
    const a = ajustes3D(n, equipo);
    canvas.dataset.calidad = n;
    renderer.setPixelRatio(a.pixelRatio);
    if (W && H) renderer.setSize(W, H, false);
  }, arranque.fijo || !!caja, o.alNoAlcanzar ? () => void (noAlcanza = true) : undefined);
  // Un tic por cuadro dibujado (la carrera salta los pasos de en medio), solo con la pestaña a la vista.
  const medidor = medirCuadros(gobernador);
  suelta.unshift(() => {
    soltarVigia();
    medidor.soltar();
  });

  const escena = new Scene();
  const camara = new PerspectiveCamera(36, 1, 0.5, 4000);
  const basura = new Basura();
  const piezas = crearPiezas(basura, o.navidad);
  // El árbol, las luces de la tribuna y la nieve (`carrera-navidad-3d.ts`): detrás de la pista, donde no corre nadie.
  const fiesta = o.navidad ? crearNavidad3D(escena, basura, o.tema === "claro") : null;
  // La luz del tema (`carrera-luz.ts`): el día en el claro, el atardecer de siempre en el oscuro.
  const luz = luzDe(o.tema);
  // El color del horizonte: donde el cielo y la niebla se juntan.
  const HORIZONTE = new Color(luz.horizonte);
  escena.fog = new Fog(HORIZONTE, 110, 650);
  const cieloLuz = new HemisphereLight(luz.hemi.cielo, luz.hemi.suelo, luz.hemi.fuerza);
  escena.add(cieloLuz);
  const sol = new DirectionalLight(luz.luzSol.color, luz.luzSol.fuerza);
  const solDesde = luz.luzSol.desde;
  sol.position.set(...solDesde);
  escena.add(sol);
  escena.add(sol.target);

  let fijo: Group | null = null;
  let fijoBasura = new Basura();
  /** La unidad de la pantalla con que se armó el mundo: para pasar lo dibujado al mundo 2D. */
  let uMundo = 1;
  /** Las cuatro esquinas de las letras de cada letrero (SALIDA y META), en el mundo: de ahí sale su caja en la pantalla (`letreros`). */
  let letrerosMundo: Vector3[][] = [];
  /** Los materiales de los postes de la meta: en el cruce se apagan un poco para no tapar el cuerpo que cruza. */
  let postesMeta: MeshLambertMaterial[] = [];
  /** Los postes del portón de la recta que quedan en el camino de alguna finalista, con su bola: bajan al piso antes de que se abra la recta. */
  let postesPorton: { poste: Mesh; bola: Mesh }[] = [];
  /** Cuándo se abre la recta en este mundo: de ahí sale el alto de los postes del portón. */
  let tAbrePorton = Infinity;
  let cielo: Mesh | null = null;
  let tribuna: { malla: InstancedMesh; base: { x: number; y: number; z: number; ph: number }[]; dummy: Object3D } | null = null;
  const llamas = new Map<number, Colocada>();
  const grupoLlamas = new Group();
  escena.add(grupoLlamas);
  // Los obstáculos de la recta que se mueven: piedras, polvo, rayas de viento y pasto (`carrera-3d-obstaculos.ts`).
  const efectos3D = crearEfectos3D(escena, basura);
  // La piedrita del tropiezo, que sale despedida: una pieza aparte que se pone en cada cuadro, apoyada en el piso como las fijas.
  const piedritaTropiezo = new Mesh(basura.add(new IcosahedronGeometry(1, 0)), basura.add(new MeshLambertMaterial({ color: PIEDRITA_COLOR, flatShading: true })));
  piedritaTropiezo.visible = false;
  escena.add(piedritaTropiezo);

  /* -------------------------------------------------------- lo fijo del mundo */
  function armarMundo(g: Geometria3D): void {
    if (fijo) {
      escena.remove(fijo);
      fijoBasura.vaciar();
    }
    fijoBasura = new Basura();
    const B = fijoBasura;
    letrerosMundo = [];
    postesMeta = [];
    postesPorton = [];
    tAbrePorton = g.tAbre;
    uMundo = g.u;
    fijo = new Group();
    escena.add(fijo);
    tribuna = null;
    const s = escala3D(g.u);
    const X = (px: number): number => px * s;
    const Z = (py: number): number => py * s * ZC;
    const mat = (c: number, extra: { flat?: boolean } = {}): MeshLambertMaterial => B.add(new MeshLambertMaterial({ color: c, flatShading: extra.flat ?? true }));
    const geoCaja = B.add(new BoxGeometry(1, 1, 1));
    const geoCil = B.add(new CylinderGeometry(1, 1, 1, 8, 1));
    const caja = (c: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Mesh => {
      const m = new Mesh(geoCaja, mat(c));
      m.scale.set(Math.max(0.01, x1 - x0), Math.max(0.01, y1 - y0), Math.max(0.01, z1 - z0));
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      fijo?.add(m);
      return m;
    };
    const u = g.u;
    const xMin = X(g.F0 - g.corral - 900 * u), xMax = X(g.metaX + 1500 * u);
    const zTop = Z(g.y0 - 24 * u), zBot = Z(g.y1 + 700 * u);

    // El cielo: una cúpula con degradé que acompaña a la cámara.
    {
      const geo = B.add(new SphereGeometry(2600, 24, 14));
      const pos = geo.getAttribute("position");
      const cols: number[] = [];
      const zen = new Color(luz.cenit), med = new Color(luz.medio), alto = new Color(luz.alto), hor = HORIZONTE;
      const c = new Color();
      for (let i = 0; i < pos.count; i++) {
        const k = Math.max(0, Math.min(1, pos.getY(i) / 2600));
        if (k < 0.2) c.copy(hor).lerp(alto, k / 0.2);
        else if (k < 0.5) c.copy(alto).lerp(med, (k - 0.2) / 0.3);
        else c.copy(med).lerp(zen, (k - 0.5) / 0.5);
        cols.push(c.r, c.g, c.b);
      }
      geo.setAttribute("color", new Float32BufferAttribute(cols, 3));
      const m = new Mesh(geo, B.add(new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false })));
      m.renderOrder = -10;
      cielo = m;
      fijo.add(m);
      // El sol: bajo y en el fondo al atardecer; de día, alto y a la izquierda.
      const sc = new Mesh(B.add(new SphereGeometry(60, 18, 12)), B.add(new MeshBasicMaterial({ color: luz.solDisco, fog: false })));
      sc.position.set(X(g.metaX) * 0.75, o.tema === "claro" ? 620 : 90, Z(g.y0) - 1500);
      fijo.add(sc);
    }

    // El suelo: la base oscura de todo el paisaje y, encima, una franja por terreno.
    const base = new Mesh(B.add(new PlaneGeometry(xMax - xMin + 4000, 5000)), mat(luz.base, { flat: false }));
    base.rotation.x = -Math.PI / 2;
    base.position.set((xMin + xMax) / 2, -0.05, zTop - 1500 + 2500);
    fijo.add(base);
    const zonaMedia = (zTop + zBot) / 2;
    for (const z of g.zonas) {
      const a = Math.max(xMin, X(z.desde)), b = Math.min(xMax, X(z.hasta));
      if (b <= a) continue;
      const m = new Mesh(B.add(new PlaneGeometry(b - a, zBot - zTop)), mat(z.color, { flat: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set((a + b) / 2, 0, zonaMedia);
      fijo.add(m);
      // Una franja oscura en el borde de atrás, como en el 2D.
      caja(0x14141f, a, b, 0, 0.12, zTop, zTop + 0.5);
    }

    // Lo que decora cada terreno: el lodo y las rayas de viento salen de un hash del lugar; las piedras y las matas vienen en la lista (`g.rocas`).
    {
      const lista: Record<string, { x: number; z: number; r: number; e: number }[]> = { barro: [], viento: [] };
      const T = 150 * u;
      g.zonas.forEach((z, zi) => {
        const a = Math.max(g.F0 - g.corral - 400 * u, z.desde), b = Math.min(g.metaX + 400 * u, z.hasta);
        for (let i = Math.floor(a / T); i * T < b; i++) {
          for (let m = 0; m < 4; m++) {
            const px = i * T + hash(i * 31 + m, zi * 7 + 1) * T;
            if (px < a || px > b) continue;
            const py = lerp(g.y0, g.y1 + 30 * u, hash(i * 17 + m, zi * 5 + 3));
            lista[z.tipo]?.push({ x: X(px), z: Z(py), r: hash(i * 13 + m, zi * 3 + 9), e: z.acento });
          }
        }
      });
      const instanciar = (geo: BufferGeometry, color: number, items: { x: number; z: number; r: number }[], f: (it: { x: number; z: number; r: number }, d: Object3D) => void, flat = true): void => {
        if (!items.length) return;
        const im = new InstancedMesh(geo, mat(color, { flat }), items.length);
        const d = new Object3D();
        items.forEach((it, j) => {
          d.rotation.set(0, 0, 0);
          d.scale.set(1, 1, 1);
          f(it, d);
          d.updateMatrix();
          im.setMatrixAt(j, d.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
        fijo?.add(im);
      };
      const ico = B.add(new IcosahedronGeometry(1, 0));
      const cono = B.add(new ConeGeometry(1, 1, 5));
      const disco = B.add(new CylinderGeometry(1, 1, 1, 10));
      // Una instancia por roca y por mata de la lista: el tamaño y el giro salen de la elipse y del alto de cada una. La roca (un icosaedro de
      // radio 1) va con el centro en el piso: asoma justo su alto y apoya en el piso su elipse entera, la misma que mide el auditor de sólidos.
      // Antes iba medio alto más arriba y se veía una vez y media más alta que lo que la lista decía (las del borde de atrás, más altas que una
      // llama). El cono de la mata mide 1 de alto y va con la base en el piso.
      const instanciarLista = (geo: BufferGeometry, color: number, tipo: "roca" | "mata"): void => {
        const items = g.rocas.filter((r) => r.tipo === tipo);
        if (!items.length) return;
        const im = new InstancedMesh(geo, mat(color, { flat: true }), items.length);
        im.userData.tipo = tipo;
        const dd = new Object3D();
        items.forEach((it, j) => {
          dd.rotation.set(0, it.giro, 0);
          dd.position.set(it.x * s, tipo === "roca" ? 0 : (it.alto * s) / 2, it.y * s * ZC);
          dd.scale.set(it.a * s, it.alto * s, it.b * s * ZC);
          dd.updateMatrix();
          im.setMatrixAt(j, dd.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
        fijo?.add(im);
      };
      instanciarLista(ico, luz.acento.piedras, "roca");
      instanciarLista(cono, luz.acento.cuesta, "mata");
      // Las piedritas que se saltan: apoyadas en el piso, con su huella entera abajo y su alto justo (la mitad de abajo queda enterrada).
      {
        const items = g.rocas.filter((r) => r.tipo === "piedrita");
        if (items.length) {
          const im = new InstancedMesh(ico, mat(PIEDRITA_COLOR, { flat: true }), items.length);
          im.userData.tipo = "piedrita";
          const dd = new Object3D();
          items.forEach((it, j) => {
            dd.rotation.set(0, it.giro, 0);
            dd.position.set(it.x * s, 0, it.y * s * ZC);
            dd.scale.set(it.a * s, it.alto * s, it.b * s * ZC);
            dd.updateMatrix();
            im.setMatrixAt(j, dd.matrix);
          });
          im.instanceMatrix.needsUpdate = true;
          fijo?.add(im);
        }
      }
      instanciar(disco, luz.charco, lista.barro ?? [], (it, d) => {
        d.position.set(it.x, 0.06, it.z);
        d.scale.set(1.4 + it.r * 1.6, 0.1, 0.8 + it.r * 0.9);
      });
      instanciar(geoCaja, 0xffffff, lista.viento ?? [], (it, d) => {
        d.position.set(it.x, 0.1 + it.r * 0.2, it.z);
        d.scale.set(1.8 + it.r * 2.6, 0.06, 0.1);
      });
    }

    // Los carriles de la recta: rayas blancas, desde un poco antes de los portones hasta la meta.
    {
      const aR = X(Math.max(g.Xs - 160 * u, g.F0)), bR = X(g.metaX);
      const alto = (g.carY1 - g.carY0) / Math.max(1, g.carN);
      for (let j = 0; j <= g.carN; j++) {
        const z = Z(g.carY0 + j * alto);
        caja(0xf4efe6, aR, bR, 0, 0.1, z - 0.13, z + 0.13);
      }
    }

    // Las vallas del salto: dos largueros de lado a lado de los carriles y un poste en cada raya. Más bajas que el salto de la llama.
    for (const v of g.vallas) {
      const x = X(v.x), z0 = Z(v.y0), z1 = Z(v.y1), h = v.alto * s;
      caja(0x8a6238, x - 0.13, x + 0.13, h * 0.42, h * 0.58, z0, z1);
      caja(0xe8e2d4, x - 0.13, x + 0.13, h * 0.84, h, z0, z1);
      const alto = (v.y1 - v.y0) / Math.max(1, g.carN);
      for (let j = 0; j <= g.carN; j++) {
        const z = Z(v.y0 + j * alto);
        caja(0x6b4a2c, x - 0.17, x + 0.17, 0, h * 1.15, z - 0.17, z + 0.17);
      }
    }

    // Postes con su banderita, uno cada 0,2 anchos de pantalla, en el borde de atrás de la pista.
    {
      const gap = g.pasoPostes;
      for (let i = Math.max(0, Math.floor((g.F0 - 400 * u) / gap)); g.F0 + i * gap < g.metaX - 40 * u; i++) {
        const px = g.F0 + i * gap + gap * 0.5;
        const zona = g.zonas.find((q) => px >= q.desde && px < q.hasta);
        const x = X(px);
        const poste = new Mesh(geoCil, mat(0x16161f));
        poste.scale.set(0.12, 2.6, 0.12);
        poste.position.set(x, 1.3, zTop + 0.6);
        fijo.add(poste);
        const bandera = new Mesh(B.add(triangulo(1.5, 0.9)), B.add(new MeshLambertMaterial({ color: zona?.acento ?? 0xffc629, side: DoubleSide, flatShading: true })));
        bandera.position.set(x + 0.06, 2.55, zTop + 0.6);
        fijo.add(bandera);
      }
    }

    // La salida: línea a cuadros y, atrás, el corral con su cerca.
    {
      const zA = Z(g.y0 - 14 * u), zB = Z(g.y1 + 8 * u);
      const filas = 14;
      const ancho = (zB - zA) / filas;
      for (let i = 0; i < filas; i++) caja(i % 2 ? 0x16161f : 0xffffff, -0.45, 0.45, 0, 0.12, zA + i * ancho, zA + (i + 1) * ancho);
      const x0 = X(-g.corral);
      for (const z of [zA, zB]) {
        caja(0x8a6238, x0, 0, 1.1, 1.4, z - 0.1, z + 0.1);
        caja(0x8a6238, x0, 0, 0.5, 0.8, z - 0.1, z + 0.1);
        for (let px = -g.corral; px <= 0; px += 70 * u) caja(0x6b4a2c, X(px) - 0.1, X(px) + 0.1, 0, 1.6, z - 0.12, z + 0.12);
      }
      if (g.conPorton) {
        const x = X(g.gateX);
        for (const z of [zA, zB]) caja(0x6b4a2c, x - 0.2, x + 0.2, 0, 2.2, z - 0.2, z + 0.2);
      }
      if (g.conPortonesRecta) {
        const x = X(g.Xs);
        const alto = (g.carY1 - g.carY0) / Math.max(1, g.carN);
        for (let j = 0; j <= g.carN; j++) {
          const z = Z(g.carY0 + j * alto);
          const poste = caja(0x16161f, x - 0.1, x + 0.1, 0, 1.3, z - 0.1, z + 0.1);
          const bola = new Mesh(B.add(new SphereGeometry(0.28, 8, 6)), mat(0xffc629));
          bola.position.set(x, 1.5, z);
          fijo.add(bola);
          // Bajan los que quedan en el camino de alguna finalista: todos menos el del borde de arriba, que ninguna cruza.
          if (j > 0) postesPorton.push({ poste, bola });
        }
      }
      rotulo(g.rotuloSalida, 0xf3ead8, X(26 * u) + 2.6, 2.2, (zA + zB) / 2 - 1, 5.2, 1.3);
    }

    // La meta: línea a cuadros, dos postes, una viga a cuadros y el cartel.
    {
      const xm = X(g.metaX);
      const zA = Z(g.y0 - 14 * u), zB = Z(g.y1 + 8 * u);
      const filas = 14;
      const ancho = (zB - zA) / filas;
      for (let i = 0; i < filas; i++) {
        caja(i % 2 ? 0x16161f : 0xffffff, xm - 0.5, xm, 0, 0.13, zA + i * ancho, zA + (i + 1) * ancho);
        caja(i % 2 ? 0xffffff : 0x16161f, xm, xm + 0.5, 0, 0.13, zA + i * ancho, zA + (i + 1) * ancho);
      }
      const alto = 190 * u * s;
      // Los postes van finos: en la llegada la cámara mira la línea de costado desde su mismo plano, y el poste de este lado, ancho, quedaba
      // justo sobre la línea en la pantalla y tapaba la nariz que la cruzaba. En el instante del cruce además se apagan un poco.
      for (const z of [zA - 0.5, zB + 0.5]) {
        const poste = caja(0x16161f, xm - 0.06, xm + 0.06, 0, alto, z - 0.18, z + 0.18);
        const materialPoste = B.add(new MeshLambertMaterial({ color: 0x16161f, transparent: true, opacity: 1 }));
        poste.material = materialPoste;
        postesMeta.push(materialPoste);
      }
      const viga = caja(0xffffff, xm - 0.15, xm + 0.15, alto - 1.1, alto, zA - 0.5, zB + 0.5);
      viga.material = B.add(new MeshLambertMaterial({ map: cuadros(Math.max(4, Math.round((zB - zA) / 0.7)), 2, B), flatShading: true }));
      rotulo(g.rotuloMeta, 0xffc629, xm, alto + 1.8, (zA + zB) / 2, Math.max(7, (zB - zA) * 0.5), 2.2);
    }

    // La tribuna del estadio, atrás de la meta, con la gente que salta con la hora del juego.
    {
      const xm = X(g.metaX);
      const x0 = xm - 70, x1 = xm + 38;
      const tiers = 4;
      const baseZ = zTop - 4;
      const dummy = new Object3D();
      const base: { x: number; y: number; z: number; ph: number }[] = [];
      for (let k = 0; k < tiers; k++) {
        const z0 = baseZ - k * 3.2 - 3.2, z1 = baseZ - k * 3.2;
        caja(luz.tribuna[k % 2] as number, x0, x1, 0, 1.6 + k * 1.5, z0, z1);
        const filas = Math.floor((x1 - x0) / 1.15);
        for (let i = 0; i < filas; i++) {
          if (hash(i * 5 + k, 77) < 0.12) continue;
          base.push({ x: x0 + 0.6 + i * 1.15 + (hash(i, k) - 0.5) * 0.3, y: 1.6 + k * 1.5 + 0.55, z: (z0 + z1) / 2, ph: hash(i, k * 9 + 3) * 6.28 });
        }
      }
      const colores = [0xff4d4d, 0xffc629, 0x2f9e44, 0x4d7cff, 0xf3ead8, 0xd96aa7, 0x7ad0e8];
      const malla = new InstancedMesh(geoCaja, B.add(new MeshLambertMaterial({ flatShading: true })), base.length);
      base.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.scale.set(0.7, 1.05, 0.7);
        dummy.updateMatrix();
        malla.setMatrixAt(i, dummy.matrix);
        malla.setColorAt(i, new Color(colores[Math.floor(hash(i, 5) * colores.length)] ?? 0xffffff));
      });
      malla.instanceMatrix.needsUpdate = true;
      if (malla.instanceColor) malla.instanceColor.needsUpdate = true;
      fijo.add(malla);
      tribuna = { malla, base, dummy };
      fiesta?.armar(fijo, B, { tribuna: { x0, x1, frente: baseZ, pisos: tiers }, zPista: zTop, xMeta: xm });
      if (o.navidad) {
        const c = lienzo(400, 160);
        if (c) {
          guirnalda(c);
          const mapa = texturaDe(c, B);
          mapa.wrapS = RepeatWrapping;
          // Sobre el frente de la primera grada, que mide 1,6 de alto: más grande tapaba a la gente y, en el primer plano del final,
          // ponía una estrella más grande que la cabeza de quien gana justo detrás de ella.
          const alto = 1.5;
          mapa.repeat.x = Math.round((x1 - x0) / (alto * 2.5));
          const ramas = new Mesh(B.add(new PlaneGeometry(x1 - x0, alto)), B.add(new MeshBasicMaterial({ map: mapa, alphaTest: 0.4 })));
          ramas.position.set((x0 + x1) / 2, 0.85, baseZ + 0.1);
          fijo.add(ramas);
        }
      }
    }

    // Los cerros del fondo.
    {
      const geo = B.add(new ConeGeometry(1, 1, 6));
      const m1 = mat(luz.cerros[0]), m2 = mat(luz.cerros[1]), nieve = mat(0xf4f7fb);
      for (let i = 0; i < 26; i++) {
        const r = hash(i, 11);
        const h = 50 + r * 120;
        const m = new Mesh(geo, i % 2 ? m1 : m2);
        const ancho = 80 + hash(i, 12) * 120, fondo = 70 + hash(i, 13) * 80;
        m.scale.set(ancho, h, fondo);
        m.position.set(lerp(xMin, xMax, (i + hash(i, 14) * 0.6) / 26), h / 2 - 2, zTop - 420 - hash(i, 15) * 380);
        fijo.add(m);
        // De día, las cumbres altas llevan nieve: un cerro chico encima, con la misma punta y un poco más ancho para que no se pise.
        if (luz.nieve && h > 110) {
          const c = new Mesh(geo, nieve);
          c.scale.set(ancho * 0.38, h * 0.3, fondo * 0.38);
          c.position.set(m.position.x, m.position.y + h / 2 - (h * 0.3) / 2, m.position.z);
          fijo.add(c);
        }
      }
    }

    // De día, matas de pasto detrás de la pista, sobre el suelo de más allá: sin ellas esa franja de arriba es un color liso. Sin azar:
    // el lugar y el tamaño de cada una salen de un hash de su número.
    if (luz.matas !== null) {
      const xm = X(g.metaX);
      const lugares: { x: number; z: number; r: number }[] = [];
      for (let i = 0; i < 1200; i++) {
        const x = lerp(xMin, xMax, hash(i, 41));
        // La tribuna ocupa el fondo de la meta.
        if (x > xm - 80 && x < xm + 48) continue;
        lugares.push({ x, z: zTop - 8 - hash(i, 43) * 110, r: hash(i, 47) });
      }
      const matas = new InstancedMesh(B.add(new ConeGeometry(1, 1, 5)), mat(luz.matas), lugares.length);
      const d = new Object3D();
      lugares.forEach((l, j) => {
        d.position.set(l.x, 0.6 + l.r * 0.5, l.z);
        d.scale.set(0.5 + l.r * 0.4, 1.2 + l.r * 1.1, 0.5 + l.r * 0.4);
        d.updateMatrix();
        matas.setMatrixAt(j, d.matrix);
      });
      matas.instanceMatrix.needsUpdate = true;
      matas.frustumCulled = false;
      fijo.add(matas);
    }

    /* -- ayudas de arriba -- */
    function triangulo(w: number, h: number): BufferGeometry {
      const geo = new BufferGeometry();
      geo.setAttribute("position", new Float32BufferAttribute([0, 0, 0, w, -h * 0.4, 0, 0, -h, 0], 3));
      geo.computeVertexNormals();
      return geo;
    }
    function cuadros(nx: number, ny: number, bs: Basura): Texture {
      const cx = lienzo(nx * 16, ny * 16);
      const t = cx ? texturaDe(cx, bs) : null;
      if (cx) {
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
          cx.fillStyle = (i + j) % 2 ? "#16161f" : "#ffffff";
          cx.fillRect(i * 16, j * 16, 16, 16);
        }
        if (t) t.needsUpdate = true;
      }
      return t ?? new Texture();
    }
    function rotulo(txt: string, color: number, x: number, y: number, z: number, ancho: number, alto: number): void {
      const cx = lienzo(512, Math.round(512 * (alto / ancho)));
      if (!cx || !fijo) return;
      cx.font = `900 ${Math.round(cx.canvas.height * 0.62)}px system-ui, sans-serif`;
      cx.textAlign = "center";
      cx.textBaseline = "middle";
      cx.lineJoin = "round";
      cx.lineWidth = cx.canvas.height * 0.2;
      cx.strokeStyle = "#16161f";
      cx.strokeText(txt, 256, cx.canvas.height * 0.54);
      cx.fillStyle = hex(color);
      cx.fillText(txt, 256, cx.canvas.height * 0.54);
      const t = texturaDe(cx, B);
      const m = new Mesh(B.add(new PlaneGeometry(ancho, alto)), B.add(new MeshBasicMaterial({ map: t, transparent: true, side: DoubleSide })));
      m.position.set(x, y, z);
      fijo.add(m);
      // Lo que ocupan las letras con su borde (el lienzo es más ancho y más alto que ellas): es lo que las fichas de nombre no pueden tapar.
      const med = cx.measureText(txt);
      const hc = cx.canvas.height, borde = cx.lineWidth / 2;
      const mx = (Math.min(256, med.width / 2 + borde) / 512) * ancho;
      const arriba = Math.max(0, hc * 0.54 - (med.actualBoundingBoxAscent || hc * 0.31) - borde);
      const abajo = Math.min(hc, hc * 0.54 + (med.actualBoundingBoxDescent || hc * 0.31) + borde);
      const ya = y + alto * (0.5 - arriba / hc), yb = y + alto * (0.5 - abajo / hc);
      letrerosMundo.push([new Vector3(x - mx, ya, z), new Vector3(x + mx, ya, z), new Vector3(x - mx, yb, z), new Vector3(x + mx, yb, z)]);
    }
  }
  armarMundo(o.geometria());
  const lider = crearLider3D(modoLider(), {
    escena, basura, tinta: piezas.tinta,
    duenia: (persona) => llamas.get(persona)?.rig,
  });

  /* ------------------------------------------------------------- el cuadro */
  const v = new Vector3();
  const auditoria = o.auditar ? { cuadros: 0, intervalos: [] as number[], cpu: [] as number[], ultima: 0, t: 0, horas: [] as number[], puestos: [] as { persona: number; x: number; z: number }[], lider: null as null | { persona: number; pie: { x: number; y: number }; aro: { x: number; y: number } | null; caja: { x0: number; x1: number; y0: number; y1: number }; w: number; h: number } } : null;
  if (auditoria) (window as unknown as { __tres: typeof auditoria }).__tres = auditoria;

  let desvio = 0;
  let tPrevio = 0;
  /** La foto de llegada: se arma la primera vez que hace falta. */
  let foto3D: Foto3D | null = null;

  function frame(e: Entrada3D): void {
    sinAzarDeTres(() => cuadro(e));
  }

  function cuadro(e: Entrada3D): void {
    const reloj = performance.now();
    medidor.tic(reloj);
    const t0 = auditoria ? reloj : 0;
    if (e.w !== W || e.h !== H) {
      W = e.w;
      H = e.h;
      renderer.setSize(W, H, false);
      camara.aspect = W / H;
    }
    const s = escala3D(e.u);

    if (fijo) {
      fijo.scale.z = e.angosta?.k ?? 1;
      fijo.position.z = e.angosta ? e.angosta.z * (1 - e.angosta.k) : 0;
    }

    // Las llamas: se crean cuando aparecen y se tiran cuando se van.
    const vistas = new Set<number>();
    let escSum = 0;
    for (const c of e.gente) {
      vistas.add(c.persona);
      let l = llamas.get(c.persona);
      if (!l) {
        const rig = crearLlama3D(piezas, basura, o.colores(c.persona));
        grupoLlamas.add(rig.raiz);
        l = { rig, cabeza: new Vector3(), pie: new Vector3(), vista: false };
        llamas.set(c.persona, l);
      }
      const p = colocar(c, e.u);
      if (e.angosta) p.z = e.angosta.z + (p.z - e.angosta.z) * e.angosta.k;
      l.rig.raiz.visible = true;
      l.rig.raiz.position.set(p.x, p.y, p.z);
      l.rig.raiz.scale.setScalar(p.escala);
      poner(l.rig, piezas, c.fase, c.velocidad, c.momento);
      // De frente el paso no se ve: se ve el vaivén del cuerpo y de la cabeza.
      l.rig.raiz.rotation.x = e.angosta ? Math.sin(c.fase) * 0.07 : 0;
      if (e.angosta) l.rig.cuello.rotation.x = Math.sin(c.fase + 0.8) * -0.12;
      else l.rig.cuello.rotation.x = 0;
      l.pie.set(p.x, p.y, p.z);
      l.cabeza.set(p.x + 6 * p.escala, p.y + l.rig.cabeza * p.escala, p.z);
      escSum += c.esc;
    }
    for (const [persona, l] of [...llamas]) {
      if (vistas.has(persona)) continue;
      grupoLlamas.remove(l.rig.raiz);
      l.rig.pelaje.dispose();
      l.rig.pelajeLejos.dispose();
      l.rig.avisoMat.dispose();
      llamas.delete(persona);
    }

    // Quien va adelante en este momento: la marca que se eligió con `?lider=` (por defecto, el aro dorado).
    lider.frame(e, s);

    // La tribuna salta con la hora: más cuando termina.
    if (tribuna) {
      const fiesta = e.corona >= 0 ? 1 : 0.35;
      const d = tribuna.dummy;
      tribuna.base.forEach((p, i) => {
        d.position.set(p.x, p.y + Math.max(0, Math.sin(e.t * 6 + p.ph)) * 0.4 * fiesta, p.z);
        d.scale.set(0.7, 1.05, 0.7);
        d.updateMatrix();
        tribuna?.malla.setMatrixAt(i, d.matrix);
      });
      tribuna.malla.instanceMatrix.needsUpdate = true;
    }

    efectos3D.frame(e.efectos, e.u);
    piedritaTropiezo.visible = !!e.piedrita;
    if (e.piedrita) {
      piedritaTropiezo.position.set(e.piedrita.x * s, 0, e.piedrita.y * s * ZC);
      piedritaTropiezo.scale.set(e.piedrita.a * s, e.piedrita.alto * s, e.piedrita.b * s * ZC);
      piedritaTropiezo.rotation.set(0, e.piedrita.giro, 0);
    }

    // Los postes de la meta se apagan un poco solo en el instante del cruce, para que no tapen el cuerpo que cruza.
    const opacidadPoste = finishPostOpacity(e.corona);
    for (const materialPoste of postesMeta) materialPoste.opacity = opacidadPoste;

    // Los postes de adentro del portón ya están en el piso cuando se abre la recta: es función de la hora y nada más.
    const altoPorton = altoPostePorton(e.t, tAbrePorton);
    for (const p of postesPorton) {
      p.poste.scale.y = Math.max(0.01, altoPorton);
      p.poste.position.y = altoPorton / 2;
      p.bola.position.y = altoPorton + 0.2;
      p.bola.visible = altoPorton > 0.05;
    }

    // La cámara: la del director del 2D, con perspectiva.
    const esc = e.gente.length ? escSum / e.gente.length : 0.5;
    const pose = e.pose ?? camara3D(e.cam, e.w, e.h, e.u, esc);
    camara.fov = (pose.fov * 180) / Math.PI;
    camara.position.set(...pose.pos);
    if (pose.corre) camara.setViewOffset(W, H, -pose.corre * W, 0, W, H);
    else if (camara.view?.enabled) camara.clearViewOffset();
    camara.up.set(Math.sin(pose.giro), Math.cos(pose.giro), 0);
    camara.lookAt(pose.mira[0], pose.mira[1], pose.mira[2]);
    camara.updateProjectionMatrix();
    camara.updateMatrixWorld();
    // En un celular parado la perspectiva empuja el carril de afuera fuera del encuadre del director: la cámara se corre de lado
    // lo justo para que la llama que va adelante quede entera, con aire hasta el borde. Función de la hora, sin azar.
    let objetivo = 0;
    const duenia = e.borla ? llamas.get(e.borla.duenia) : undefined;
    // Con la cámara del director 3D no hace falta: ella encuadra al grupo; el corrimiento que traía de antes se apaga despacio.
    if (!e.pose && W < H && duenia) {
      const r = duenia.rig.raiz, k = r.scale.x;
      const xs = PUNTOS_LLAMA.map(([dx, dy, dz]) => {
        v.set(r.position.x + dx * k, r.position.y + dy * k, r.position.z + dz * k).project(camara);
        return ((v.x + 1) / 2) * W;
      });
      const px = corrimientoLider(Math.min(...xs), Math.max(...xs), W, H);
      // Píxeles a unidades del mundo a la distancia de la llama.
      const dist = camara.position.distanceTo(r.position);
      objetivo = (px * 2 * dist * Math.tan((camara.fov * Math.PI) / 360)) / H;
    }
    const dt = Math.max(0, Math.min(0.25, e.t - tPrevio));
    tPrevio = e.t;
    // Si la llama se sale del aire, la cámara llega de una vez (nunca queda cortada); cuando sobra lugar, vuelve despacio.
    if (Math.abs(objetivo) > Math.abs(desvio) && Math.sign(objetivo) === Math.sign(desvio || objetivo)) desvio = objetivo;
    else desvio += (objetivo - desvio) * (1 - Math.exp(-dt * 4));
    if (Math.abs(desvio) > 1e-6) {
      v.set(camara.matrixWorld.elements[0] ?? 1, camara.matrixWorld.elements[1] ?? 0, camara.matrixWorld.elements[2] ?? 0).multiplyScalar(desvio);
      camara.position.add(v);
      camara.lookAt(pose.mira[0] + v.x, pose.mira[1] + v.y, pose.mira[2] + v.z);
      camara.updateMatrixWorld();
    }
    // Las marcas de los obstáculos ("!", "?!") nunca miden en la pantalla menos que un nombre (`escalaMarca`).
    if (e.marcaMin) {
      for (const l of llamas.values()) {
        const m = l.rig.avisoMat.map;
        if (!l.rig.aviso.visible || !m || (m !== piezas.avisos["!"] && m !== piezas.avisos["?!"])) continue;
        v.copy(l.cabeza).project(camara);
        const yCabeza = v.y;
        v.copy(l.pie).project(camara);
        const f = escalaMarca((Math.abs(v.y - yCabeza) / 2) * H, e.marcaMin);
        l.rig.aviso.scale.x *= f;
        l.rig.aviso.scale.y *= f;
      }
    }
    cielo?.position.copy(camara.position);
    sol.target.position.set(pose.mira[0], 0, pose.mira[2]);
    sol.position.set(pose.mira[0] + solDesde[0], solDesde[1], pose.mira[2] + solDesde[2]);

    fiesta?.cuadro(e.t, camara);
    if (e.foto) {
      foto3D ??= crearFoto3D(renderer, !!renderer.getContextAttributes()?.antialias);
      foto3D.pintar(escena, camara, e.foto, llamas.get(e.campeona)?.rig.raiz, [cieloLuz, sol]);
    } else {
      foto3D?.olvidar();
      renderer.render(escena, camara);
    }
    if (noAlcanza) avisar("lento");

    if (auditoria) {
      const ahora = performance.now();
      if (auditoria.ultima) auditoria.intervalos.push(ahora - auditoria.ultima);
      auditoria.ultima = ahora;
      auditoria.cpu.push(ahora - t0);
      auditoria.cuadros++;
      auditoria.horas = e.horas;
      auditoria.t = e.t;
      if (e.borla) {
        // Dónde caen en la pantalla los pies de la llama líder, el centro del aro y la llama entera (nariz, cola, cabeza y pies).
        const l = llamas.get(e.borla.duenia);
        const px = (p: Vector3): { x: number; y: number } => {
          const q = p.clone().project(camara);
          return { x: ((q.x + 1) / 2) * W, y: ((1 - q.y) / 2) * H };
        };
        if (l) {
          const r = l.rig.raiz, k = r.scale.x;
          const pts = PUNTOS_LLAMA.map(([dx, dy, dz]) => px(new Vector3(r.position.x + dx * k, r.position.y + dy * k, r.position.z + dz * k)));
          const c = lider.centro?.();
          auditoria.lider = { persona: e.borla.duenia, pie: px(r.position), aro: c ? px(c) : null, caja: { x0: Math.min(...pts.map((q) => q.x)), x1: Math.max(...pts.map((q) => q.x)), y0: Math.min(...pts.map((q) => q.y)), y1: Math.max(...pts.map((q) => q.y)) }, w: W, h: H };
        }
      }
      auditoria.puestos = e.gente.map((c) => ({ persona: c.persona, x: colocar(c, e.u).x, z: colocar(c, e.u).z }));
    }
  }

  function pantallaDe(persona: number): Pantalla3D | null {
    const l = llamas.get(persona);
    if (!l || W === 0) return null;
    v.copy(l.cabeza).project(camara);
    if (v.z > 1) return null;
    const x = ((v.x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
    v.copy(l.pie).project(camara);
    const yPie = ((1 - v.y) / 2) * H;
    return { x, y, alto: Math.abs(yPie - y) };
  }

  function letreros(): CajaPantalla3D[] {
    const cajas: CajaPantalla3D[] = [];
    if (W === 0) return cajas;
    for (const esquinas of letrerosMundo) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, detras = false;
      for (const p of esquinas) {
        v.copy(p).project(camara);
        if (v.z > 1) detras = true;
        const x = ((v.x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      if (detras || x1 <= 0 || x0 >= W || y1 <= 0 || y0 >= H) continue;
      cajas.push({ x0, y0, x1, y1 });
    }
    return cajas;
  }

  /** Lo que dibujó de verdad, leído de three.js y pasado al mundo 2D (`Vista3D.solidos`). */
  function solidos(): { fijos: SolidoDibujado[]; moviles: SolidoDibujado[] } {
    const s = escala3D(uMundo);
    const fijos: SolidoDibujado[] = [];
    const m = new Matrix4(), p = new Vector3(), q = new Quaternion(), e = new Vector3(), giro = new Euler();
    fijo?.traverse((o) => {
      const tipo = (o as InstancedMesh).userData?.tipo as SolidoDibujado["tipo"] | undefined;
      if (!tipo || !(o as InstancedMesh).isInstancedMesh) return;
      const im = o as InstancedMesh;
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        m.decompose(p, q, e);
        giro.setFromQuaternion(q, "YXZ");
        // El icosaedro va de -1 a 1 y el cono de -1/2 a 1/2: lo que asoma sobre el piso.
        const medio = tipo === "mata" ? e.y / 2 : e.y;
        fijos.push({ tipo, x: p.x / s, y: p.z / (s * ZC), a: e.x / s, b: e.z / (s * ZC), giro: giro.y, z0: Math.max(0, (p.y - medio) / s), z1: (p.y + medio) / s });
      }
    });
    const moviles: SolidoDibujado[] = efectos3D.piedrasVistas().map((v) => ({ tipo: "piedra", x: v.x / s, y: v.z / (s * ZC), a: v.r / s, b: v.r / (s * ZC), giro: 0, z0: (v.y - v.r) / s, z1: (v.y + v.r) / s }));
    if (piedritaTropiezo.visible) {
      const t = piedritaTropiezo;
      moviles.push({ tipo: "piedrita", x: t.position.x / s, y: t.position.z / (s * ZC), a: t.scale.x / s, b: t.scale.z / (s * ZC), giro: t.rotation.y, z0: 0, z1: (t.position.y + t.scale.y) / s, movil: true });
    }
    return { fijos, moviles };
  }

  return {
    frame,
    pantallaDe,
    letreros,
    solidos,
    reconstruir(g: Geometria3D) {
      sinAzarDeTres(() => armarMundo(g));
    },
    destruir() {
      // Antes de soltar el contexto a propósito, que también avisa la pérdida.
      soltarVigia();
      medidor.soltar();
      avisado = true;
      for (const l of llamas.values()) {
        l.rig.pelaje.dispose();
        l.rig.pelajeLejos.dispose();
        l.rig.avisoMat.dispose();
      }
      llamas.clear();
      lider.destruir();
      foto3D?.destruir();
      fijoBasura.vaciar();
      basura.vaciar();
      if (caja) {
        // El contexto queda para el juego que sigue en la caja.
        caja.limpiar(escena);
        return;
      }
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
