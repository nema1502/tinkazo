import {
  BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Euler, Fog, Group, HemisphereLight, InstancedMesh, MathUtils, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace, Sprite,
  SpriteMaterial, Texture, Vector3, WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { guirnalda } from "../navidad";
import { armadoPorPartes, deUnaPasada } from "../tres/armado";
import { Gobernador3D, ajustes3D, arranqueCarrera3D, entornoDelEquipo3D, type Ajustes3D } from "../tres/calidad";
import type { ConFiesta, MundoDeFiesta } from "../tres/fiesta";
import { crearFiesta } from "../tres/fiesta/escena";
import { ALTO_DE_ALGUIEN, SEPARA } from "../tres/fiesta/pasos";
import { esconderSinPlaca, medirCuadros, vigilarContexto, type MotivoSalida } from "../tres/salida-2d";
import { crearNavidad3D } from "./carrera-navidad-3d";
import { Cajas, armarBanderines, armarCampo, armarCharcos, armarPirca, geoRoca, type Campo3D } from "./carrera-3d-altiplano";
import { COSTADO, DE_PIE, alCostadoDeLaMeta, alCostadoDelPorton, armarAndenes, fondoDe, ocupa } from "./carrera-3d-costado";
import { armarArco, armarIglesia, calDeLadoALado, crearCinta, hocicoDe, rayaDeCal, type ArcoDeFiesta } from "./carrera-3d-fiesta";
import { SE_ASOMA, crearJinetes, ladosDeFrente, type Jinetes3D, type PlanDeLaGente } from "./carrera-3d-jinetes";
import { aguantarMoldes, soltarLoAdelantado } from "./carrera-3d-antes";
import { crearTropilla, forma, type GorroLlama, type RigLlama } from "./carrera-3d-llama";
import { crearPolvo, type Corre } from "./carrera-3d-polvo";
import { crearTelon3D } from "./carrera-3d-telon";
import { cintaEn, type Hocico } from "./carrera-cinta";
import { LLAMA_ALTO, LLAMA_HOCICO } from "./carrera-forma";
import { nitidez } from "../../ui/show/ritmo";
import {
  ALTO_CON_OREJAS, TAM3D, ZC, altoPostePorton, camara3D, colocar, corrimientoLider, escala3D, escalaMarca, finishPostOpacity, MARCA_ALTO, PUNTOS_LLAMA,
  type CajaPantalla3D, type Corredora3D, type Entrada3D, type Fabrica3D, type Geometria3D, type OpcionesFabrica3D, type Pantalla3D, type Quienes3D, type SolidoDibujado, type Vista3D,
} from "./carrera-3d-mapa";
import { sinAzarDeTres } from "./carrera-3d-ids";
import { crearEfectos3D } from "./carrera-3d-obstaculos";
import { crearLider3D, modoLider } from "./carrera-3d-lider";
import { crearSale } from "./carrera-3d-sale";
import { ROSADO } from "./carrera-salida";
import { DE_LA_FILA, DE_LO_DE_ARRIBA, dondeVaLaSalida } from "./carrera-letrero-salida";
import { crearFoto3D, type Foto3D } from "./foto-de-llegada-3d";
import { SIN_REFLEJO, sinReflejo, type Horizonte, type LlamaEnElCuadro } from "./carrera-edicion";
import { luzDe } from "./carrera-luz";
import { motionReduced } from "../../state";
import type { Momento } from "./llama";
import { FESTEJA, GIRO_MAX, brincoEn, nuevaPostura, postura, type Postura } from "./llama-marcha";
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

/** Desde dónde y hasta dónde se va perdiendo lo lejano en la bruma, y cuánto abarca la sombra de verdad alrededor de lo que se mira. */
const NIEBLA = [110, 360] as const;
const ALCANCE = 30;
/** El ancho del letrero de la salida. */
const LETRERO = 6.8;
/** A qué altura va en una pantalla parada, en alturas del arco, si ahí queda debajo del contador y de la cinta del camino (`dondeVaLaSalida`). */
const ALTO_SALIDA = 0.5;
/** En la toma de frente, cuánto suben el travesaño y el letrero de la meta: abajo quedan los renglones con los nombres, que encima de los tejidos se leen mal. */
const SUBE_ARCO = { acostada: { viga: 0.8, letrero: 0 }, parada: { viga: 2.1, letrero: 1.3 } } as const;
/** En la foto, qué tan arriba empieza el letrero de la meta y cuánto mide como mucho, en fracción del alto de la pantalla: abajo empiezan las cabezas. Y hasta dónde llega a lo ancho. */
const LETRERO_FOTO = { arriba: 0.015, alto: 0.085, derecha: 0.98 } as const;
/** De frente, cuánto aire deja el letrero a cada lado, en fracción del ancho. */
const AIRE_LETRERO = 0.04;

/** Hasta dónde llega el hocico de una llama parada, en unidades de su dibujo. */
const HOCICO_PARADA = 37.8;
/** Desde cuándo y hasta cuándo se acomoda cada llama para que su hocico dibujado llegue justo adonde dice la cuenta, en segundos respecto del cruce. */
const SE_ACOMODA = [-1.2, -0.15] as const;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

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

/** Qué parte del pasto y las matas va, según el equipo. En los que dibujan sin placa, muy poco: ahí cada vértice cuesta. */
const poblado = (particulas: number): number => (particulas < 0.25 ? 1.6 * particulas : Math.min(1, 0.3 + particulas * 0.9));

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

/** Las articulaciones de una llama (`carrera-3d-llama.ts`), con su aviso y su postura. */
interface LlamaRig extends RigLlama {
  aviso: Sprite;
  avisoMat: SpriteMaterial;
  /** La de este cuadro: se reusa, para no crear nada en cada uno. */
  postura: Postura;
}

function formaDelGorro(b: Basura): ConeGeometry {
  const cono = b.add(new ConeGeometry(1, 1, 10, 5));
  const p = cono.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    const giro = Math.PI * t;
    const ancho = p.getX(i) * 10;
    p.setXYZ(i, 4 + ancho * Math.cos(giro) - 23 * t, 46 + (ancho + 10) * Math.sin(giro) - 3 * t, p.getZ(i) * 8);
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
  gorro: GorroLlama | null;
  tinta: MeshLambertMaterial;
  avisos: { "!": Texture | null; "?!": Texture | null };
}

function crearPiezas(b: Basura, navidad = false): Piezas {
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
      forma: formaDelGorro(b), lana: tejido(b), borde: bordeYPompon(b, b.add(new CylinderGeometry(1, 1, 1, 7, 1)), b.add(new SphereGeometry(1, 10, 8))),
      crema: b.add(new MeshLambertMaterial({ color: 0xfff6e9 })),
    } : null,
    tinta: b.add(new MeshLambertMaterial({ color: 0x16161f })),
    // Las marcas de los obstáculos van en crema con borde de tinta: el amarillo es de quien va adelante.
    avisos: { "!": aviso("!", MARCA_COLOR), "?!": aviso("?!", MARCA_COLOR) },
  };
}

/** El color de las marcas de los obstáculos ("!", "?!"): crema, con borde de tinta. */
const MARCA_COLOR = 0xf3ead8;
/** Dónde va la marca, en unidades del dibujo de la llama: delante de la cara, a la altura de los ojos, y no encima de la cabeza, donde se apoya la ficha. */
const MARCA_LUGAR = { x: 60, y: 92 };

/** El aviso de los sustos ("!", "?!"), siempre mirando a la cámara. */
function crearAviso(raiz: Group, map: Texture | null): { aviso: Sprite; avisoMat: SpriteMaterial } {
  const avisoMat = new SpriteMaterial({ map, transparent: true, depthTest: false, fog: false });
  const aviso = new Sprite(avisoMat);
  aviso.position.set(MARCA_LUGAR.x, MARCA_LUGAR.y, 0);
  aviso.scale.set(MARCA_ALTO, MARCA_ALTO, 1);
  aviso.renderOrder = 10;
  aviso.visible = false;
  raiz.add(aviso);
  return { aviso, avisoMat };
}

/** El aviso de la llama según lo que le pasa. */
const avisoDe = (m: Momento): "!" | "?!" | null => (m?.kind === "plantada" ? "!" : posturaObstaculo(m)?.aviso ?? null);

/** Lleva a la llama a su postura de este cuadro (`llama-marcha.ts`). */
function poner(r: LlamaRig, P: Piezas, c: Corredora3D, t: number): void {
  const p = postura(c.andar, c.momento, t, c.semilla, r.postura, { frena: c.frena });
  r.patas.forEach((l, i) => {
    l.cadera.rotation.z = p.cadera[i] as number;
    l.rodilla.rotation.z = p.rodilla[i] as number;
  });
  r.cuerpo.position.set(p.cuerpoX, p.cuerpoY, 0);
  r.cuerpo.rotation.z = p.cuerpoRot;
  r.cuello.rotation.set(0, p.cuelloGiro * 0.6, p.cuello);
  r.cabeza.rotation.set(0, p.cuelloGiro * 0.6, p.cabeza);
  r.orejas[0].rotation.set(0.2, 0, p.orejas[0]);
  r.orejas[1].rotation.set(-0.2, 0, p.orejas[1]);
  r.cola.rotation.z = p.cola;
  const aviso = avisoDe(c.momento), tex = aviso ? P.avisos[aviso] : null;
  r.aviso.visible = !!tex;
  if (tex) {
    // Cambiar de dibujo no cambia el programa. Pedirlo en cada cuadro lo volvía a buscar por cada llama con su marca puesta.
    r.avisoMat.map = tex;
    r.aviso.scale.set(aviso === "!" ? 30 : 44, MARCA_ALTO, 1);
  }
}

/* ================================================================= la vista */

/** De frente, cuánto ladea el cuello hacia adentro cada llama. En una pantalla parada los carriles van más juntos, y con más tocaba a quien monta al lado. */
const LADEA = 0.18;
const LADEA_PARADA = 0.09;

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
  const arranque = arranqueCarrera3D(equipo, o.veniaDe);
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
  // El mismo gobernador que los demás juegos: baja la resolución si los cuadros tardan. Si se pierde el contexto de WebGL y no
  // vuelve, avisa, y la carrera arma otra vista en un lienzo nuevo (`tres/rearmar.ts`).
  let noAlcanza = false;
  let avisado = false;
  const avisar = (motivo: MotivoSalida): void => {
    if (avisado || !o.alNoAlcanzar) return;
    avisado = true;
    o.alNoAlcanzar(motivo, gobernador.nivel);
  };
  const soltarVigia = o.alNoAlcanzar ? vigilarContexto(canvas, () => avisar("contexto")) : (): void => {};
  // El lienzo de una caja lo mira quien la arma.
  const velo = caja ? null : esconderSinPlaca(canvas);
  /** Lo que se dibuja en este equipo: la sombra de verdad, cuántas matas y cuánto polvo. Cambia si el gobernador baja de nivel. */
  let ajustes: Ajustes3D = caja ? caja.ajustes : arranque.ajustes;
  let aplicarAjustes = (): void => {};
  const gobernador = new Gobernador3D(arranque.nivel, (n) => {
    const a = ajustes3D(n, equipo);
    ajustes = a;
    aplicarAjustes();
    canvas.dataset.calidad = n;
    renderer.setPixelRatio(a.pixelRatio);
    if (W && H) renderer.setSize(W, H, false);
  }, arranque.fijo || !!caja, o.alNoAlcanzar ? () => void (noAlcanza = true) : undefined);
  // Un tic por cuadro dibujado (la carrera salta los pasos de en medio), solo con la pestaña a la vista.
  const medidor = medirCuadros(gobernador);
  suelta.unshift(() => {
    soltarVigia();
    velo?.soltar();
    medidor.soltar();
  });

  const escena = new Scene();
  const camara = new PerspectiveCamera(36, 1, 0.5, 4000);
  // El telón cuelga de la cámara: por eso ella también va en la escena.
  escena.add(camara);
  const basura = new Basura();
  const piezas = crearPiezas(basura, o.navidad);
  // El árbol, las luces de la tribuna y la nieve (`carrera-navidad-3d.ts`): detrás de la pista, donde no corre nadie.
  const fiesta = o.navidad ? crearNavidad3D(escena, basura, o.tema === "claro") : null;
  // La luz del tema (`carrera-luz.ts`): el día en el claro, el atardecer de siempre en el oscuro.
  const luz = o.edicion?.luz ?? luzDe(o.tema);
  // El color del horizonte: donde el cielo y la niebla se juntan.
  const HORIZONTE = new Color(luz.horizonte);
  escena.fog = new Fog(HORIZONTE, NIEBLA[0], NIEBLA[1]);
  const cieloLuz = new HemisphereLight(luz.hemi.cielo, luz.hemi.suelo, luz.hemi.fuerza);
  escena.add(cieloLuz);
  const sol = new DirectionalLight(luz.luzSol.color, luz.luzSol.fuerza);
  const solDesde = luz.luzSol.desde;
  sol.position.set(...solDesde);
  escena.add(sol);
  escena.add(sol.target);
  /** La hora del juego, para lo que se mece con el viento. Con movimiento reducido, nada se mece. */
  const viento = { value: 0 }, quieto = motionReduced();
  // Otro lugar y otra hora (`carrera-edicion.ts`): pone su cielo, su piso y lo que hay alrededor. La carrera es la misma.
  const lugar = o.edicion?.mundo3D({ escena, camara, renderer, guarda: basura, ajustes: () => ajustes, quieto, color: (p) => o.colores(p).manta }) ?? null;
  const telon = lugar ? null : crearTelon3D(basura, o.tema);
  if (telon) camara.add(telon.grupo);
  const polvo = crearPolvo(basura, o.tema, lugar ? { polvo: 0xa9bdf2, brillos: 0xffd9a0 } : undefined);
  escena.add(...polvo.puntos);
  if (lugar) for (const x of polvo.puntos) x.layers.set(SIN_REFLEJO);

  let fijo: Group | null = null;
  let fijoBasura = new Basura();
  /** La unidad de la pantalla con que se armó el mundo: para pasar lo dibujado al mundo 2D. */
  let uMundo = 1;
  /** Dónde está la meta en el mundo 3D: cuánto va de la carrera, para que la montaña se corra de a poco. */
  let metaMundo = 0;
  /** Cada letrero (SALIDA y META) y las cuatro esquinas de sus letras en su propio plano: de ahí sale su caja en la pantalla (`letreros`), también cuando se da vuelta. */
  let letrerosMundo: { malla: Mesh; esquinas: Vector3[] }[] = [];
  /** Los materiales de los postes de la meta: en el cruce se apagan un poco para no tapar el cuerpo que cruza. */
  let postesMeta: MeshLambertMaterial[] = [];
  /** Los postes del portón de la recta que quedan en el camino de alguna finalista, con su bola: bajan al piso antes de que se abra la recta. */
  let postesPorton: { poste: Mesh; bola: Mesh }[] = [];
  /** Cuándo se abre la recta en este mundo: de ahí sale el alto de los postes del portón. */
  let tAbrePorton = Infinity;
  let campo: Campo3D | null = null;
  /** De dónde a dónde van los andenes de la meta, y dónde quedan las cabezas de la última fila. */
  let andenesMundo = { x0: 0, x1: 0, z: 0, y: 0 };
  /** Dónde se queda cada uno en este mundo. */
  let lugares: PlanDeLaGente | null = null;
  const llamas = new Map<number, Colocada>();
  const grupoLlamas = new Group();
  // Sus matrices se calculan una sola vez por cuadro, antes de pasarlas a la placa.
  grupoLlamas.matrixWorldAutoUpdate = false;
  escena.add(grupoLlamas);
  const [solX, solY, solZ] = solDesde, alRas = Math.hypot(solX, solZ);
  const tropilla = crearTropilla(basura, { dx: -solX / alRas, dz: -solZ / alRas, largo: Math.min(1.5, alRas / solY), fuerza: lugar ? 0.3 : o.tema === "claro" ? 0.3 : 0.36 }, piezas.gorro, ajustes.particulas <= 0.25);
  escena.add(tropilla.grupo);
  const conGente = (quienes: Quienes3D): Jinetes3D => crearJinetes(escena, quienes, ajustes.particulas <= 0.25, { tela: tropilla.tela, manta: (p) => o.colores(p).manta }, !!o.chica, { vestuario: o.edicion?.vestuario, farol: lugar?.farol });
  let jinetes = o.quienes ? conGente(o.quienes) : null;
  aplicarAjustes = () => {
    // En una edición con agua, el lugar de la sombra de verdad es del reflejo.
    const mapa = !caja && !lugar && ajustes.sombras === "mapa";
    renderer.shadowMap.enabled = mapa;
    renderer.shadowMap.type = PCFShadowMap;
    sol.castShadow = mapa;
    if (mapa) {
      sol.shadow.mapSize.set(2048, 2048);
      Object.assign(sol.shadow.camera, { left: -ALCANCE, right: ALCANCE, top: ALCANCE, bottom: -ALCANCE, near: 1, far: 260 });
      sol.shadow.camera.updateProjectionMatrix();
      sol.shadow.bias = -0.0006;
      sol.shadow.intensity = o.tema === "claro" ? 0.62 : 0.72;
    } else sol.shadow.map?.dispose();
    tropilla.sombraDeVerdad(mapa || !!lugar);
    tropilla.liviana(ajustes.particulas <= 0.25);
    jinetes?.liviana(ajustes.particulas <= 0.25);
    campo?.densidad(poblado(ajustes.particulas));
    lugar?.alCambiarNivel();
  };
  aplicarAjustes();
  // Los obstáculos de la recta que se mueven: piedras, polvo, rayas de viento y pasto (`carrera-3d-obstaculos.ts`).
  const efectos3D = crearEfectos3D(escena, basura, lugar?.colores.efectos);
  // La piedrita del tropiezo, que sale despedida: una pieza aparte que se pone en cada cuadro, apoyada en el piso como las fijas.
  const piedritaTropiezo = new Mesh(basura.add(geoRoca()), basura.add(new MeshLambertMaterial({ color: 0xc9b2a6, vertexColors: true })));
  piedritaTropiezo.visible = false;
  escena.add(piedritaTropiezo);

  /* -------------------------------------------------------- lo fijo del mundo */
  let geometriaDeAhora: Geometria3D;
  /**
   * El arco de la meta, que cambia con la toma (`ponerArco`): los postes, la viga y el letrero, y dónde van en la toma de costado. `ancho` es lo que hay
   * de una llama de la orilla al poste para que quepa quien la monta, inclinado hacia afuera.
   */
  let arco: (ArcoDeFiesta & { letrero: Mesh | null; x: number; alto: number; zA: number; zB: number; orillaA: number; orillaB: number; ancho: number; mundoA: number; mundoB: number }) | null = null;
  /** Cuánto baja, se achica y se adelanta el letrero en la foto, para que entre entero y ni la viga lo tape. */
  let letreroFoto = { baja: 0, k: 1, adelanta: 0 };
  /**
   * El letrero de la largada en una pantalla parada: sus letras, su tabla con los postes, y las dos puntas de arriba de la tabla. Se apaga todo junto
   * antes de pasar por detrás de lo que va escrito (`apagarLaSalida`).
   */
  let salida: { letras: Mesh | null; tabla: Mesh; puntas: readonly [Vector3, Vector3]; arribaHay: number } | null = null;
  /** Cuánto queda del letrero de la meta: con el golpe se va de una, que ahí va el título de quien ganó, y mientras está la tarjeta del juego, que se lee encima, no sale. */
  let quedaLetrero = 1;
  /**
   * Pone el arco como lo pide la toma. De frente la pista se angosta y las llamas no: los postes se abren lo que hace falta para que no queden encima de nadie,
   * el letrero se da vuelta para que se lea y la viga sube para dejarles el lugar a los nombres.
   */
  function ponerArco(a: Entrada3D["angosta"], corona: number): void {
    if (!arco) return;
    const { postes, viga, letrero, x, alto, ancho } = arco, k = a?.k ?? 1, sube = a ? SUBE_ARCO[H > W ? "parada" : "acostada"] : { viga: 0, letrero: 0 }, en = (z: number): number => (a ? a.z + (z - a.z) * k : z);
    // Del mundo al grupo angostado, que se achica alrededor de `a.z`.
    const local = (z: number): number => (a ? a.z + (z - a.z) / k : z);
    const zA = local(a ? Math.min(en(arco.zA), en(arco.orillaA) - ancho) : arco.zA), zB = local(a ? Math.max(en(arco.zB), en(arco.orillaB) + ancho) : arco.zB);
    for (const [i, p] of postes.entries()) {
      p.scale.set(0.07, alto + sube.viga, 0.18);
      p.position.set(x, (alto + sube.viga) / 2, i ? zB : zA);
    }
    viga.scale.z = (zB - zA) / (arco.zB - arco.zA);
    viga.position.set(x, alto - 0.55 + sube.viga, (zA + zB) / 2);
    arco.adornar(zA, zB, alto - 0.55 + sube.viga, k);
    [arco.mundoA, arco.mundoB] = [en(zA), en(zB)];
    if (!letrero) return;
    // Después del golpe vuelve de a poco a su lugar: quien saltó el show termina viendo lo mismo.
    const foto = corona < 0 ? 0 : 1 - MathUtils.smoothstep(corona, 0, 0.8), achica = lerp(1, letreroFoto.k, foto);
    letrero.rotation.y = a ? Math.PI / 2 : 0;
    letrero.scale.set((achica * quedaLetrero) / k, achica * quedaLetrero, 1);
    letrero.position.set(x, alto + 1.8 + sube.letrero - letreroFoto.baja * foto, (arco.zA + arco.zB) / 2 + letreroFoto.adelanta * foto);
  }
  /** En la foto la cámara se acerca a las narices y el letrero quedaba cortado por arriba: baja y se achica lo justo para entrar entero encima de las cabezas, delante de la viga. */
  function encuadrarLetrero(): void {
    const l = letrerosMundo.find((q) => q.malla === arco?.letrero);
    if (!arco?.letrero || !l) return;
    const mide = (): { arriba: number; abajo: number; izquierda: number; derecha: number } => {
      ponerArco(null, 0);
      l.malla.updateWorldMatrix(true, false);
      const xs: number[] = [], ys: number[] = [];
      for (const q of l.esquinas) {
        v.copy(q).applyMatrix4(l.malla.matrixWorld).project(camara);
        xs.push((v.x + 1) / 2);
        ys.push((1 - v.y) / 2);
      }
      return { arriba: Math.min(...ys), abajo: Math.max(...ys), izquierda: Math.min(...xs), derecha: Math.max(...xs) };
    };
    letreroFoto = { baja: 0, k: 1, adelanta: 0 };
    const antes = mide(), medio = (antes.izquierda + antes.derecha) / 2, corto = antes.arriba < LETRERO_FOTO.arriba;
    letreroFoto.k = Math.min(1, (LETRERO_FOTO.derecha - medio) / (antes.derecha - medio), corto ? LETRERO_FOTO.alto / (antes.abajo - antes.arriba) : 1);
    if (!corto) return;
    letreroFoto.adelanta = (arco.zB - arco.zA) / 2 + 0.45;
    const adelante = mide();
    letreroFoto.k *= Math.min(1, LETRERO_FOTO.alto / (adelante.abajo - adelante.arriba));
    // Lo que falta, en varias vueltas: con la cámara inclinada, bajar en el mundo no es exacto en la pantalla.
    const porAlto = 2 * Math.tan((camara.fov * Math.PI) / 360) * camara.position.distanceTo(l.malla.position);
    for (let i = 0; i < 4; i++) letreroFoto.baja += (LETRERO_FOTO.arriba - mide().arriba) * porAlto;
  }
  /** En una pantalla parada la largada se va hacia la izquierda y hacia arriba: antes de quedar detrás de lo escrito se apaga entera, y nunca queda la tabla sin letras. */
  function apagarLaSalida(u: number): void {
    if (!salida) return;
    let x = Infinity, y = Infinity;
    for (const p of salida.puntas) {
      v.copy(p).project(camara);
      x = Math.min(x, ((v.x + 1) / 2) * W);
      y = Math.min(y, ((1 - v.y) / 2) * H);
    }
    const queda = Math.min(MathUtils.smoothstep(x / u, ...DE_LA_FILA), MathUtils.smoothstep((y - salida.arribaHay) / u, ...DE_LO_DE_ARRIBA));
    for (const m of [salida.letras, salida.tabla]) if (m) {
      m.visible = queda > 0.02;
      (m.material as MeshBasicMaterial | MeshLambertMaterial).opacity = queda;
    }
  }
  /** De frente, el letrero entra entero a lo ancho: con pocas llamas la cámara está cerca y en un celular parado se cortaba. */
  function letreroDeFrente(): void {
    const l = letrerosMundo.find((q) => q.malla === arco?.letrero);
    if (!l) return;
    const lados = (): [number, number] => {
      l.malla.updateWorldMatrix(true, false);
      const xs = l.esquinas.map((q) => (v.copy(q).applyMatrix4(l.malla.matrixWorld).project(camara).x + 1) / 2);
      return [Math.min(...xs), Math.max(...xs)];
    };
    let [a, b] = lados();
    const cabe = Math.min(1, (1 - 2 * AIRE_LETRERO) / Math.max(1e-6, b - a));
    l.malla.scale.x *= cabe;
    l.malla.scale.y *= cabe;
    [a, b] = lados();
    const corre = a < AIRE_LETRERO ? AIRE_LETRERO - a : b > 1 - AIRE_LETRERO ? 1 - AIRE_LETRERO - b : 0;
    if (!corre) return;
    l.malla.position.z += 1;
    const porUno = lados()[0] - a;
    l.malla.position.z += (Math.abs(porUno) > 1e-6 ? corre / porUno : 0) - 1;
  }
  function armarMundo(g: Geometria3D): void {
    geometriaDeAhora = g;
    if (fijo) {
      escena.remove(fijo);
      fijoBasura.vaciar();
    }
    fijoBasura = new Basura();
    const B = fijoBasura;
    letrerosMundo = [];
    salida = null;
    postesMeta = [];
    postesPorton = [];
    tAbrePorton = g.tAbre;
    uMundo = g.u;
    metaMundo = g.metaX * escala3D(g.u);
    fijo = new Group();
    escena.add(fijo);
    const s = escala3D(g.u);
    const X = (px: number): number => px * s;
    const Z = (py: number): number => py * s * ZC;
    const mat = (c: number, extra: { flat?: boolean } = {}): MeshLambertMaterial => B.add(new MeshLambertMaterial({ color: c, flatShading: extra.flat ?? true }));
    const cajas = new Cajas(), rayas = lugar ? new Cajas() : cajas;
    /** Una caja que va junto con las demás, en un solo dibujo. */
    const caja = (c: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => cajas.caja(c, x0, x1, y0, y1, z0, z1);
    const geoPalo = B.add(new CylinderGeometry(1, 1, 1, 8, 1));
    /** Un palo que después se mueve o se apaga: va suelto. */
    const palo = (c: number, x: number, z: number, radio: number, alto: number): Mesh => {
      const m = new Mesh(geoPalo, mat(c));
      m.scale.set(radio, alto, radio);
      m.position.set(x, alto / 2, z);
      fijo?.add(m);
      return m;
    };
    const u = g.u;
    // El borde de la pista, detrás de todos los cuerpos: ahí van las piedras blancas, la soga y, más atrás, la gente en sus andenes.
    const zTop = Math.min(Z(g.y0 - 24 * u), Z(g.bordePista.arriba)), zBot = Z(g.y1 + 700 * u);
    // Donde se sientan quienes ya no corren: al lado del portón y al lado de la meta (`carrera-3d-costado.ts`).
    const picnic = g.picnic, porton = alCostadoDelPorton(g, zTop, Math.min(COSTADO, picnic?.turnos.length ?? 0)), meta = alCostadoDeLaMeta(g, zTop, Math.min(COSTADO, picnic?.mantas.length ?? 0), o.navidad ? 40 : 12), andenes = [porton, meta].filter((a) => a !== null);
    lugares = picnic ? { picnic, s, porton: porton?.lugares.slice(0, COSTADO) ?? [], meta: meta?.lugares.slice(0, COSTADO) ?? [] } : null;
    jinetes?.acomodar(lugares);
    // La iglesia del pueblo, al lado de donde se junta la gente y sin taparla.
    const xIglesia = meta ? meta.x0 - 6 : X(g.metaX) - 5;
    /** El arco de la meta pasa por encima de la llama más alta, también cuando la que gana salta debajo. */
    const alturaDelArco = Math.max(153 * u, g.altoLlama + 30 * u) * s;
    // El letrero de la largada. En la pantalla acostada va bajo y pasando la raya, donde todavía no hay nadie: en alto lo tapaba la cinta de arriba.
    // Parada, justo debajo de la cinta. La soga de atrás, con sus banderines o sus luces, no pasa por ahí: colgaba delante de sus letras.
    const parada = g.h > g.w, zSalida = Z(g.bordeCorral.arriba) - 0.8;
    const largada = parada ? dondeVaLaSalida(g, { z: zSalida, y: alturaDelArco * ALTO_SALIDA, mitad: LETRERO / 2 + 0.3, tope: 1.71 }) : { y: 1.75, medio: LETRERO / 2 + 0.6, k: 1 };
    const mitadSalida = (largada.k * LETRERO) / 2 + 0.3 * largada.k + 0.15;
    const huecoDeLaSoga = !g.rotuloSalida ? null : parada ? { de: largada.medio - mitadSalida, a: largada.medio + mitadSalida, pegado: true } : { de: -Infinity, a: largada.medio + LETRERO / 2 + 0.8 };
    const comoCampo = { tema: o.tema, zTop, zBot, andenes: andenes.filter((a) => a.pisos).map((a) => ({ x0: a.x0, x1: a.x1, fondo: fondoDe(a, zTop) })), ocupado: (x: number, z: number) => Math.abs(x - xIglesia) < 5.4 || andenes.some((a) => !a.pisos && ocupa(a, x, z)), reloj: viento, chico: !!o.chica, huecoDeLaSoga };
    campo = lugar ? lugar.armar(fijo, B, g, comoCampo) : armarCampo(fijo, B, g, comoCampo);
    campo.densidad(poblado(ajustes.particulas));

    // Lo que decora el lodo y el viento sale de un hash del lugar; las rocas y las matas vienen en la lista (`g.rocas`).
    if (!lugar) {
      const lista: Record<string, { x: number; z: number; r: number }[]> = { barro: [], viento: [] };
      const T = 150 * u;
      g.zonas.forEach((z, zi) => {
        const a = Math.max(g.F0 - g.corral - 400 * u, z.desde), b = Math.min(g.metaX + 400 * u, z.hasta);
        for (let i = Math.floor(a / T); i * T < b; i++) {
          for (let m = 0; m < 4; m++) {
            const px = i * T + hash(i * 31 + m, zi * 7 + 1) * T;
            if (px < a || px > b) continue;
            lista[z.tipo]?.push({ x: X(px), z: Z(lerp(g.y0, g.y1 + 30 * u, hash(i * 17 + m, zi * 5 + 3))), r: hash(i * 13 + m, zi * 3 + 9) });
          }
        }
      });
      armarCharcos(fijo, B, lista.barro ?? [], o.tema === "claro" ? 0x7c5a3c : 0x5a342b, luz.agua);
      for (const it of lista.viento ?? []) caja(0xffffff, it.x - 0.9 - it.r * 1.3, it.x + 0.9 + it.r * 1.3, 0.07 + it.r * 0.2, 0.13 + it.r * 0.2, it.z - 0.05, it.z + 0.05);
    }

    if (!lugar) armarIglesia(fijo, B, o.tema, xIglesia, campo.altura(xIglesia, campo.borde(xIglesia) + 2.6), campo.borde(xIglesia) + 2.6);

    // Los carriles de la recta: el camino de tierra marcado con cal, desde un poco antes de los portones hasta la meta.
    const cal = lugar?.colores.cal ?? (o.tema === "claro" ? 0xfffaf0 : 0xf4e4d6);
    {
      const aR = X(Math.max(g.Xs - 160 * u, g.F0)), bR = X(g.metaX);
      const alto = (g.carY1 - g.carY0) / Math.max(1, g.carN);
      for (let j = 0; j <= g.carN; j++) {
        rayaDeCal(rayas, cal, aR, bR, Z(g.carY0 + j * alto), j * 7);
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

    // Los postes del borde de atrás, uno cada 0,2 anchos de pantalla, con la soga y sus banderines.
    if (!lugar) armarBanderines(fijo, B, g, zTop - 0.05, viento, huecoDeLaSoga);

    // La salida: una raya de cal y, atrás, el corral con su cerca.
    {
      const zA = Z(g.bordeCorral.arriba), zB = Z(g.bordeCorral.abajo);
      calDeLadoALado(rayas, lugar?.colores.meta ?? cal, -0.2, 0.4, zA, zB, 1);
      const x0 = X(-g.corral);
      // Atrás, un muro de pirca. Adelante, apenas una hilera de piedras: algo más alto se vería cruzado delante de las llamas de esa fila,
      // aunque no las toque.
      armarPirca(fijo, B, o.tema, x0, 0, zA, 1.45, 0.3, !!o.chica, lugar?.colores.piedra);
      armarPirca(fijo, B, o.tema, x0, 0, zB, 0.42, 0.3, !!o.chica, lugar?.colores.piedra);
      if (g.conPorton) {
        const x = X(g.gateX);
        for (const [z, alto] of [[zA, 2.2], [zB, 0.8]] as const) caja(0x6b4a2c, x - 0.2, x + 0.2, 0, alto, z - 0.2, z + 0.2);
      }
      if (g.conPortonesRecta) {
        const x = X(g.Xs);
        const alto = (g.carY1 - g.carY0) / Math.max(1, g.carN);
        for (let j = 0; j <= g.carN; j++) {
          const z = Z(g.carY0 + j * alto);
          const poste = palo(0x4a3224, x, z, 0.1, 1.3);
          const bola = new Mesh(B.add(new SphereGeometry(0.28, 8, 6)), mat(0xf0388f));
          bola.position.set(x, 1.5, z);
          fijo.add(bola);
          // Bajan los que quedan en el camino de alguna finalista: todos menos el del borde de arriba, que ninguna cruza.
          if (j > 0) {
            poste.userData.aparte = bola.userData.aparte = true;
            postesPorton.push({ poste, bola });
          }
        }
      }
      // El letrero de la largada, en alto y detrás de la pista, con sus dos postes: antes flotaba en el medio y las llamas lo atravesaban, y un poste
      // de este lado se vería cruzado delante de ellas.
      if (g.rotuloSalida) {
        const { y, medio, k } = largada, z = zSalida, ancho = k * LETRERO, x0 = medio - ancho / 2, x1 = medio + ancho / 2;
        // Parada va aparte de las demás cajas, para apagarse con sus letras.
        const suyas = parada ? new Cajas() : cajas;
        for (const x of [x0, x1]) suyas.caja(0x6b4a2c, x - 0.13, x + 0.13, 0, y + 1.7 * k, z - 0.13, z + 0.13);
        for (const yy of [y, y + 1.55 * k]) suyas.caja(0x8a6238, x0 - 0.3 * k, x1 + 0.3 * k, yy, yy + 0.16 * k, z - 0.1, z + 0.1);
        suyas.caja(0x3b2438, x0, x1, y + 0.16 * k, y + 1.55 * k, z - 0.05, z + 0.05);
        const letras = rotulo(g.rotuloSalida, 0xf3ead8, medio, y + 0.86 * k, z + 0.09, ancho - 0.6 * k, 1.5 * k);
        const tabla = parada ? suyas.armar(fijo, B, B.add(new MeshLambertMaterial({ color: 0xffffff, transparent: true }))) : null;
        if (tabla) {
          tabla.userData.que = "tabla de la largada";
          // Las letras van pintadas sobre la tabla.
          if (letras) letras.renderOrder = 1;
          salida = { letras, tabla, puntas: [new Vector3(x0 - 0.3 * k, y + 1.71 * k, z), new Vector3(x1 + 0.3 * k, y + 1.71 * k, z)], arribaHay: g.arribaHay ?? 0 };
        }
      }
    }

    // La meta: el arco de la fiesta, forrado en aguayos, con su cartel, y la raya de cal que tocan los hocicos.
    {
      const xm = X(g.metaX);
      const zA = Z(g.bordeMeta.arriba), zB = Z(g.bordeMeta.abajo);
      calDeLadoALado(rayas, lugar?.colores.meta ?? cal, xm, 0.42, zA, zB, 2);
      const alto = alturaDelArco + 1.1;
      // Los postes van finos: en la llegada la cámara mira la línea de costado desde su mismo plano, y el poste de este lado, ancho, quedaba
      // justo sobre la línea en la pantalla y tapaba la nariz que la cruzaba. En el instante del cruce además se apagan un poco.
      const antes = fijo.children.length, suyo = lugar ? lugar.arco(fijo, B, xm, zB - zA + 1) : armarArco(fijo, B, xm, zB - zA + 1, !!o.chica);
      postesMeta = suyo.materiales;
      // En crema: el amarillo es de quien gana.
      const letrero = rotulo(g.rotuloMeta, 0xfff3df, xm, alto + 1.8, (zA + zB) / 2, Math.max(7, (zB - zA) * 0.5), 2.2);
      // El video del sorteo mira al ras del piso y de cerca: ahí el arco taparía a las que corren (`src/video/camara.ts`).
      for (const x of fijo.children.slice(antes)) x.userData.fueraDelVideo = true;
      arco = { ...suyo, mundoA: zA - 0.5, mundoB: zB + 0.5, letrero, x: xm, alto, zA: zA - 0.5, zB: zB + 0.5, orillaA: Z(g.carY0 + (0.9 * (g.carY1 - g.carY0)) / Math.max(1, g.carN)), orillaB: Z(g.carY1), ancho: (g.altoLlama / ALTO_CON_OREJAS) * s * SE_ASOMA + 0.4 };
      letreroFoto = { baja: 0, k: 1, adelanta: 0 };
      ponerArco(null, -1);
    }

    // Los andenes de tierra y piedra: ahí se sientan, en su aguayo, quienes ya no corren.
    for (const a of andenes) armarAndenes(cajas, a, { tierra: lugar?.colores.tierra ?? luz.tribuna, piedra: lugar?.colores.piedra ?? (o.tema === "claro" ? 0xa79f97 : 0x9a8189) });
    andenesMundo = { x0: 0, x1: 0, z: 0, y: 0 };
    if (meta) {
      const xm = X(g.metaX), { x0, x1, pisos, frente: baseZ, alto, sube, hondo } = meta;
      andenesMundo = { x0, x1, z: baseZ - (pisos - 0.5) * hondo, y: alto + (pisos - 1) * sube + 0.7 * DE_PIE };
      fiesta?.armar(fijo, B, { tribuna: { x0, x1, frente: baseZ, pisos, alto, sube }, zPista: zTop, xMeta: xm });
      if (o.navidad) {
        const c = lienzo(400, 160);
        if (c) {
          guirnalda(c);
          const mapa = texturaDe(c, B);
          mapa.wrapS = RepeatWrapping;
          // Sobre el frente de la primera grada, que mide 1 de alto: más grande tapaba a la gente y, en el primer plano del final,
          // ponía una estrella más grande que la cabeza de quien gana justo detrás de ella.
          const alto = 1;
          mapa.repeat.x = Math.round((x1 - x0) / (alto * 2.5));
          const ramas = new Mesh(B.add(new PlaneGeometry(x1 - x0, alto)), B.add(new MeshBasicMaterial({ map: mapa, alphaTest: 0.4 })));
          ramas.position.set((x0 + x1) / 2, 0.52, baseZ + 0.1);
          fijo.add(ramas);
        }
      }
    }

    cajas.armar(fijo, B);
    lugar?.pintarCal(rayas, fijo, B);

    /* -- ayudas de arriba -- */
    function rotulo(txt: string, color: number, x: number, y: number, z: number, ancho: number, alto: number): Mesh | null {
      const cx = lienzo(512, Math.round(512 * (alto / ancho)));
      if (!cx || !fijo) return null;
      const letra = (alto: number): string => `900 ${Math.round(alto)}px system-ui, sans-serif`;
      cx.font = letra(cx.canvas.height * 0.62);
      // Un cartel largo se achica hasta entrar en su tabla.
      cx.font = letra(cx.canvas.height * 0.62 * Math.min(1, 460 / Math.max(1, cx.measureText(txt).width)));
      cx.textAlign = "center";
      cx.textBaseline = "middle";
      cx.lineJoin = "round";
      cx.lineWidth = cx.canvas.height * 0.2;
      cx.strokeStyle = "#16161f";
      cx.strokeText(txt, 256, cx.canvas.height * 0.54);
      cx.fillStyle = hex(color);
      cx.fillText(txt, 256, cx.canvas.height * 0.54);
      const t = texturaDe(cx, B);
      const m = new Mesh(B.add(new PlaneGeometry(ancho, alto)), B.add(new MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.1, side: DoubleSide })));
      m.position.set(x, y, z);
      m.userData.que = "letrero";
      fijo.add(m);
      // Lo que ocupan las letras con su borde (el lienzo es más ancho y más alto que ellas): es lo que las fichas de nombre no pueden tapar.
      const med = cx.measureText(txt);
      const hc = cx.canvas.height, borde = cx.lineWidth / 2;
      const mx = (Math.min(256, med.width / 2 + borde) / 512) * ancho;
      const arriba = Math.max(0, hc * 0.54 - (med.actualBoundingBoxAscent || hc * 0.31) - borde);
      const abajo = Math.min(hc, hc * 0.54 + (med.actualBoundingBoxDescent || hc * 0.31) + borde);
      const ya = alto * (0.5 - arriba / hc), yb = alto * (0.5 - abajo / hc);
      letrerosMundo.push({ malla: m, esquinas: [new Vector3(-mx, ya, 0), new Vector3(mx, ya, 0), new Vector3(-mx, yb, 0), new Vector3(mx, yb, 0)] });
      return m;
    }
  }
  armarMundo(o.geometria());
  /** La cinta del arco, que cambia de forma: va suelta en la escena. */
  const cinta = crearCinta(escena, basura, !!o.chica);
  // En el video el arco no se ve, y la cinta quedaría atada a nada.
  for (const x of cinta.mallas) x.userData.fueraDelVideo = true;
  const sinLasMarcas = escena.children.length, lider = crearLider3D(modoLider(), {
    escena, basura, tinta: piezas.tinta,
    duenia: (persona) => llamas.get(persona)?.rig,
  });
  const sale = o.chica ? null : crearSale(escena, basura, ROSADO); // en la portada nadie se queda
  // Las marcas de quien va adelante y de quien se queda están en el piso: en el agua se veían dos veces.
  if (lugar) for (const x of escena.children.slice(sinLasMarcas)) sinReflejo(x);

  /** La fiesta de quien ganó, en este mundo (`tres/fiesta.ts`): si ya empezó y a qué hora. */
  let enFiesta = false, desdeFiesta: number | null = null;
  /** Cuánto se aleja de la meta el medio del podio, en altos de persona. */
  let pasandoLaMeta = 3.6;
  // Sin `conSuGente`: la fiesta pone a todos alrededor de quien ganó, con la cara a la vista, y acá cada uno deja su llama o su aguayo (`seQuedaAca`).
  const suFiesta: ConFiesta = {
    vestuario: o.edicion?.vestuario,
    fiesta() {
      enFiesta = true;
      const alto = 3, enLaMeta: MundoDeFiesta = {
        // Pasando la meta, en el medio de la pista: atrás quedan los andenes, el arco y la montaña. La meta cambia de lugar si se gira el
        // celular con el estadio abierto: la tarima va con ella.
        get lugar() {
          const g = geometriaDeAhora, s = escala3D(g.u);
          return { x: g.metaX * s + pasandoLaMeta * alto, y: 0, z: ((g.bordeMeta.arriba + g.bordeMeta.abajo) / 2) * s * ZC, giro: 0, alto };
        },
        // Lo que entra sin llegar a las llamas, que quedan en la meta.
        get ancho() { return 2 * (pasandoLaMeta * alto - 1); },
        // Con siete u ocho que ganan el podio es más ancho que esa distancia, y una llama quedaba delante de la primera persona: se aleja lo justo.
        alArmarPodio(podios) {
          pasandoLaMeta = Math.max(3.6, (Math.max(...podios.map((p) => Math.abs(p.x))) + 0.8 * SEPARA) / ALTO_DE_ALGUIEN);
        },
        // Quien gana no lleva nada en la cabeza: la cinta de la meta, atada como vincha, quedaba debajo del sombrero o del pelo y se veía como una
        // mancha. Del cielo no cae nada: el papel picado es de la piñata.
        cae: "nada",
        ...lugar?.fiesta(() => enLaMeta.lugar),
        ...(jinetes ? { gente: { donde: (persona) => jinetes?.donde(persona, llamas.get(persona)?.rig) ?? null, sacar: (persona) => jinetes?.sacar(persona) } } : {}),
      };
      return enLaMeta;
    },
  };
  // La arma la misma pieza que en los demás juegos (`tres/fiesta/`). En una caja de la página nadie gana.
  const festejo = caja ? null : crearFiesta({ escena, camara, get ajustes() { return ajustes3D(gobernador.nivel, equipo); } }, suFiesta);

  /* ------------------------------------------------------------- el cuadro */
  const v = new Vector3();
  const auditoria = o.auditar ? { cuadros: 0, intervalos: [] as number[], cpu: [] as number[], ultima: 0, t: 0, horas: [] as number[], puestos: [] as { persona: number; x: number; z: number }[], lider: null as null | { persona: number; pie: { x: number; y: number }; aro: { x: number; y: number } | null; caja: { x0: number; x1: number; y0: number; y1: number }; w: number; h: number } } : null;
  if (auditoria) (window as unknown as { __tres: typeof auditoria }).__tres = auditoria;

  const borde3 = new Vector3();
  let desvio = 0;
  let tPrevio = 0;
  /** La foto de llegada: se arma la primera vez que hace falta. */
  let foto3D: Foto3D | null = null;
  let cuadrosTranquilos = 0;
  // Sin suavizado en un equipo justo: la foto sale con grano, y son cuatro veces menos memoria.
  const nuevaFoto = (): Foto3D => crearFoto3D(renderer, !!renderer.getContextAttributes()?.antialias && ajustes.particulas > 0.25);
  let enCalma = false;
  const armada = armadoPorPartes(renderer, escena, camara, undefined, o.caja, lugar?.aparte);
  /** El mundo se arma otra vez cuando cambia la pantalla. */
  let mirado: Group | null = null;

  function frame(e: Entrada3D): void {
    sinAzarDeTres(() => cuadro(e));
  }

  function cuadro(e: Entrada3D): void {
    const reloj = performance.now();
    if (festejo?.tranquila()) medidor.pausa();
    else medidor.tic(reloj);
    const t0 = auditoria ? reloj : 0;
    const { w, h } = festejo?.medida() ?? e;
    if (w !== W || h !== H) {
      W = w;
      H = h;
      renderer.setSize(W, H, false);
      camara.aspect = W / H;
    }
    // La fiesta queda abierta varios minutos: pasado lo mejor, los píxeles que se pintan tienen un tope.
    enCalma ||= festejo?.tranquila() === true;
    if (enCalma) {
      const pr = nitidez(W, H, ajustes3D(gobernador.nivel, equipo).pixelRatio);
      if (pr !== renderer.getPixelRatio()) renderer.setPixelRatio(pr);
    }
    const s = escala3D(e.u);
    if (enFiesta && desdeFiesta === null) desdeFiesta = e.t;
    const tauDeFiesta = desdeFiesta === null ? -1 : Math.max(0, e.t - desdeFiesta);
    // La hora del juego recién corre cuando la tarjeta se va: hasta ahí es cero.
    quedaLetrero = tauDeFiesta >= 0 ? 0 : o.chica ? 1 : MathUtils.smoothstep(e.t, 0, quieto ? 0.01 : 0.4);

    if (fijo) {
      fijo.scale.z = e.angosta?.k ?? 1;
      fijo.position.z = e.angosta ? e.angosta.z * (1 - e.angosta.k) : 0;
      ponerArco(e.angosta, e.corona);
    }

    // Las llamas: se crean cuando aparecen y se tiran cuando se van.
    const vistas = new Set<number>();
    let escSum = 0;
    const corren: Corre[] = [], enCuadro: LlamaEnElCuadro[] = [], hocicos: Hocico[] = [], lados = e.angosta ? ladosDeFrente(e.gente.filter((c) => c.momento?.kind !== "echada")) : null;
    // En la foto la primera es la que se ve primera: el hocico dibujado, que sube y baja con el paso, llega justo adonde dice la cuenta.
    const acomoda = MathUtils.smoothstep(e.corona, ...SE_ACOMODA), delPaso = acomoda * (1 - MathUtils.smoothstep(e.corona, 0, 0.5));
    // Quienes ya se encendieron en la foto llevan su walqa. Hasta ese momento nadie la tiene a la vista.
    const encendidas = e.encendidas ?? (e.corona > 0 || (e.foto?.gana ?? 0) > 0 ? [e.campeona] : []);
    for (const c of e.gente) {
      vistas.add(c.persona);
      let l = llamas.get(c.persona);
      if (!l) {
        const huesos = tropilla.crear(o.colores(c.persona));
        const rig: LlamaRig = { ...huesos, ...crearAviso(huesos.raiz, piezas.avisos["!"]), postura: nuevaPostura() };
        if (lugar) rig.aviso.layers.set(SIN_REFLEJO);
        grupoLlamas.add(rig.raiz);
        l = { rig, cabeza: new Vector3(), pie: new Vector3(), vista: false };
        llamas.set(c.persona, l);
      }
      const p = colocar(c, e.u), suya = tauDeFiesta >= 0 && encendidas.includes(c.persona);
      // En la fiesta la llama de quien ganó sigue saltando, sola: quien la montaba ya corre a la tarima.
      if (suya) p.y = brincoEn(tauDeFiesta).sube * Math.max(0, 1 - tauDeFiesta / FESTEJA) * 20 * e.u * s;
      if (e.angosta) p.z = e.angosta.z + (p.z - e.angosta.z) * e.angosta.k;
      l.rig.raiz.visible = true;
      l.rig.raiz.position.set(p.x, p.y, p.z);
      l.rig.raiz.scale.setScalar(p.escala);
      poner(l.rig, piezas, suya ? { ...c, momento: { kind: "festejo", p: tauDeFiesta } } : c, quieto ? 0 : e.t);
      // De frente el paso no se ve: se ve el vaivén del cuerpo y de la cabeza.
      const vaiven = e.angosta ? c.andar.fase * Math.PI * 2 : 0;
      l.rig.raiz.rotation.x = Math.sin(vaiven) * 0.055;
      l.rig.raiz.rotation.y = -Math.max(-GIRO_MAX, Math.min(GIRO_MAX, c.andar.vira));
      // La llama lleva la cabeza para el costado de adentro y quien la monta se asoma por el de afuera (`ladosDeFrente`): si no, el cuello le tapaba media cara.
      const adentro = -(e.h > e.w ? LADEA_PARADA : LADEA) * (lados?.get(c.persona) ?? 0);
      l.rig.cuello.rotation.x = e.angosta ? Math.sin(vaiven + 0.8) * -0.06 + adentro : 0;
      l.rig.cabeza.rotation.x = -0.6 * adentro;
      if (e.angosta) {
        // Corriendo a fondo, con el cuello estirado hacia la meta: así se ve la cara de quien la monta.
        l.rig.cuello.rotation.z -= 0.3;
        l.rig.cabeza.rotation.z += 0.26;
      }
      l.rig.walqa.rotation.z = 0.12 - 0.72 * (l.rig.cuello.rotation.z + l.rig.cuerpo.rotation.z) + (quieto ? 0 : 0.05 * Math.sin(e.t * 9 + c.semilla * 9));
      l.rig.conWalqa = encendidas.includes(c.persona);
      if (acomoda > 0 && c.momento?.kind !== "echada") {
        l.rig.raiz.updateMatrixWorld(true);
        const h = hocicoDe(l.rig, v), parada = p.x + HOCICO_PARADA * p.escala, corre = acomoda * ((c.x + LLAMA_HOCICO * c.esc) * s - parada) + delPaso * (parada - h.x);
        p.x += corre;
        l.rig.raiz.position.x = p.x;
        if (e.corona <= 0) hocicos.push({ x: h.x + corre, y: h.y, z: h.z });
        else if (c.persona === e.campeona) hocicos.push({ x: geometriaDeAhora.metaX * s, y: 78 * p.escala, z: p.z });
      }
      l.pie.set(p.x, p.y, p.z);
      l.cabeza.set(p.x + 6 * p.escala, p.y + LLAMA_ALTO * p.escala, p.z);
      escSum += c.esc;
      corren.push({ persona: c.persona, x: p.x, y: p.y, z: p.z, escala: p.escala, velocidad: c.momento?.kind === "echada" ? 0 : c.velocidad });
      if (lugar) enCuadro.push({ persona: c.persona, rig: l.rig, andar: c.andar, velocidad: c.momento?.kind === "echada" ? 0 : c.velocidad, escala: p.escala, pisa: c.andar.zancada * c.esc * s, echada: c.momento?.kind === "echada" });
    }
    for (const [persona, l] of [...llamas]) {
      if (vistas.has(persona)) continue;
      grupoLlamas.remove(l.rig.raiz);
      l.rig.avisoMat.dispose();
      llamas.delete(persona);
    }

    // Quien va adelante en este momento: la marca que se eligió con `?lider=` (por defecto, el aro dorado).
    lider.frame(e, s);
    const seQueda = e.sale ? llamas.get(e.sale.persona) : undefined;
    sale?.cuadro(e.t, seQueda?.rig.raiz, e.sale?.k ?? 0);

    efectos3D.frame(e.efectos, e.u);
    piedritaTropiezo.visible = !!e.piedrita;
    if (e.piedrita) {
      piedritaTropiezo.position.set(e.piedrita.x * s, 0, e.piedrita.y * s * ZC);
      piedritaTropiezo.scale.set(e.piedrita.a * s, e.piedrita.alto * s, e.piedrita.b * s * ZC);
      piedritaTropiezo.rotation.set(0, e.piedrita.giro, 0);
    }

    if (arco) cinta.cuadro({ zA: arco.mundoA, zB: arco.mundoB, alto: LLAMA_ALTO * TAM3D * (geometriaDeAhora.escRecta ?? 0.8) * s, hocicos, desde: e.corona, t: quieto ? 0 : e.t }, cintaEn(geometriaDeAhora));
    // Los postes de la meta se apagan un poco solo en el instante del cruce, para que no tapen el cuerpo que cruza.
    const opacidadPoste = finishPostOpacity(e.corona);
    for (const materialPoste of postesMeta) materialPoste.opacity = opacidadPoste;
    for (const deArriba of arco?.deArriba ?? []) deArriba.opacity = W >= H && !e.angosta ? opacidadPoste : 1;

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
    // Siempre derecha: la inclinación del director del 2D acá torcía el horizonte.
    camara.up.set(0, 1, 0);
    camara.lookAt(pose.mira[0], pose.mira[1], pose.mira[2]);
    camara.updateProjectionMatrix();
    camara.updateMatrixWorld();
    // En un celular parado la perspectiva empuja el carril de afuera fuera del encuadre del director: la cámara se corre de lado
    // lo justo para que la llama que va adelante quede entera, con aire hasta el borde. Función de la hora, sin azar.
    let objetivo = 0;
    const duenia = e.borla ? llamas.get(e.borla.duenia) : undefined;
    // Con la cámara del director 3D no hace falta: ella encuadra al grupo; el corrimiento que traía de antes se apaga despacio.
    const sigue = e.sigue ?? 1;
    if (!e.pose && W < H && duenia && sigue > 0) {
      const r = duenia.rig.raiz, k = r.scale.x;
      const xs = PUNTOS_LLAMA.map(([dx, dy, dz]) => {
        v.set(r.position.x + dx * k, r.position.y + dy * k, r.position.z + dz * k).project(camara);
        return ((v.x + 1) / 2) * W;
      });
      const px = corrimientoLider(Math.min(...xs), Math.max(...xs), W, H);
      // Píxeles a unidades del mundo a la distancia de la llama.
      const dist = camara.position.distanceTo(r.position);
      objetivo = (sigue * px * 2 * dist * Math.tan((camara.fov * Math.PI) / 360)) / H;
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
    // La cámara de la foto es la única que corre el encuadre: con ella quieta, el letrero se acomoda a lo que se ve.
    if (pose.corre && e.corona === 0) {
      encuadrarLetrero();
      ponerArco(null, e.corona);
    }
    if (e.angosta) letreroDeFrente();
    apagarLaSalida(e.u);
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
    const giro = Math.atan2(camara.position.x - pose.mira[0] , camara.position.z - pose.mira[2]);
    const t3 = quieto ? 0 : e.t;
    viento.value = t3;
    tropilla.hora(t3);
    telon?.cuadro(t3, camara, dondeTerminaElCampo(giro), giro, avanceDe());
    // El polvo de los que llegan cubre el cambio de un grupo por otro.
    const relevo = geometriaDeAhora.relevos?.find((r) => e.t > r.t - 1 && e.t < r.entran + 1) ?? null;
    polvo.cuadro(t3, (H * renderer.getPixelRatio()) / (2 * Math.tan((camara.fov * Math.PI) / 360)), pose.mira, lugar ? [] : corren, ajustes.particulas, relevo && { tau: e.t < relevo.t ? e.t - relevo.t : Math.max(0, e.t - relevo.entran), x0: relevo.x0 * s, x1: relevo.x1 * s, z0: relevo.y0 * s * ZC, z1: relevo.y1 * s * ZC });
    grupoLlamas.updateMatrixWorld(true);
    for (const [persona, l] of llamas) l.rig.sinAguayo = jinetes?.tendio(persona, e.t) ?? false;
    tropilla.volcar([...llamas.values()].map((l) => l.rig));
    jinetes?.cuadro({
      t: t3, hora: e.t, corren: e.gente, rig: (persona) => llamas.get(persona)?.rig, ganan: encendidas, golpe: e.corona > 0 || tauDeFiesta >= 0, desdeElGolpe: tauDeFiesta >= 0 ? Infinity : e.corona, ...(tauDeFiesta >= 0 ? { fiesta: tauDeFiesta } : {}), miran: e.sale && seQueda ? { persona: e.sale.persona, x: seQueda.cabeza.x, y: seQueda.cabeza.y, z: seQueda.cabeza.z, k: e.sale.k } : null, angosta: e.angosta ?? null, camara, alto: H * renderer.getPixelRatio(),
    });
    sol.target.position.set(pose.mira[0], 0, pose.mira[2]);
    sol.position.set(pose.mira[0] + solDesde[0], solDesde[1], pose.mira[2] + solDesde[2]);

    fiesta?.cuadro(e.t, camara);
    // La fiesta pone lo suyo antes de elegir cómo se pinta: acá se entera el juego de que ya empezó.
    const deshacer = festejo?.cuadro(pose);
    if (lugar) {
      // Con la cámara ya en su lugar, también en la fiesta.
      camara.updateMatrixWorld();
      lugar.cuadro({
        tropilla: tropilla.grupo, t: t3, hora: e.t, llamas: enCuadro, horizonte: elHorizonte, foto: !!e.foto && !enFiesta,
        boca: (persona) => {
          const q = jinetes?.donde(persona, llamas.get(persona)?.rig);
          return q ? { x: q.x + 0.24 * q.alto, y: q.y + 0.68 * q.alto, z: q.z, alto: q.alto } : null;
        },
      });
    }
    // La fiesta es a todo color: la foto termina con el golpe.
    if (e.foto && !enFiesta) {
      foto3D ??= nuevaFoto();
      lugar?.reflejar();
      const ganan = encendidas.flatMap((persona) => llamas.get(persona)?.rig ?? []);
      foto3D.pintar(escena, camara, e.foto, ganan.length ? {
        piezas: [tropilla.grupo, ...(jinetes?.mallas ?? [])],
        dibujar: (pintar) => tropilla.sola(ganan, () => (jinetes ? jinetes.sola(encendidas, pintar) : pintar())),
      } : undefined, [cieloLuz, sol]);
    } else {
      // Lo que la foto necesita se prepara apenas la cámara corta a la vista de frente, tres segundos antes: en el cruce no se arma nada.
      if (e.angosta) (foto3D ??= nuevaFoto()).preparar(escena, camara);
      else {
        foto3D?.olvidar();
        // Con la final ya largada y lejos de la recta, los programas de la foto se arman de a uno, cuadro por medio.
        if (e.t >= (e.horas[0] ?? Infinity) && ++cuadrosTranquilos % 2 === 0) (foto3D ??= nuevaFoto()).adelantar(escena, camara);
      }
      if (mirado !== fijo) {
        mirado = fijo;
        deUnaPasada(escena);
      }
      if (armada()) {
        lugar?.reflejar();
        renderer.render(escena, camara);
      }
    }
    velo?.pintado();
    deshacer?.();
    if (festejo?.armando()) medidor.saltar();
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

  /** Cuánto va de la carrera, por dónde está la cámara. */
  const avanceDe = (): number => (metaMundo > 0 ? Math.max(0, Math.min(1, camara.position.x / metaMundo)) : 0);

  /** Lo que una edición necesita saber de la cámara, como está en este momento. */
  function elHorizonte(): Horizonte {
    camara.getWorldDirection(v);
    const giro = Math.atan2(-v.x, -v.z);
    return { base: dondeTerminaElCampo(giro), giro, avance: avanceDe() };
  }

  /** A qué altura de la pantalla (de -1 a 1) se termina el campo delante de la cámara: ahí se apoya el telón. */
  function dondeTerminaElCampo(giro: number): number {
    if (!campo) return 0;
    const c = camara.position, dx = -Math.sin(giro), dz = -Math.cos(giro);
    // Hasta el borde de atrás o el de un costado, el que quede antes en la dirección en que mira.
    let hasta = dz < -0.05 ? (campo.borde(c.x) - c.z) / dz : Infinity;
    if (dx < -0.05) hasta = Math.min(hasta, (campo.xMin - c.x) / dx);
    else if (dx > 0.05) hasta = Math.min(hasta, (campo.xMax - c.x) / dx);
    if (!Number.isFinite(hasta)) hasta = 200;
    borde3.set(c.x + dx * hasta, 0.2, c.z + dz * hasta).project(camara);
    const campoY = borde3.y;
    // Detrás de los andenes, el telón se apoya en las cabezas de la gente: si no, tapaban la montaña.
    const { x0, x1, z, y } = andenesMundo, x = c.x + (dx * (z - c.z)) / Math.min(-0.05, dz), k = Math.max(0, Math.min(1, (x - x0) / 12 + 0.5)) * Math.max(0, Math.min(1, (x1 - x) / 12 + 0.5));
    borde3.set(x, y, z).project(camara);
    return Math.max(-0.4, Math.min(0.78, campoY + Math.max(0, borde3.y - 0.07 - campoY) * k * k * (3 - 2 * k)));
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
    for (const { malla, esquinas } of letrerosMundo) {
      if (!malla.visible) continue;
      malla.updateWorldMatrix(true, false);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, detras = false;
      for (const p of esquinas) {
        v.copy(p).applyMatrix4(malla.matrixWorld).project(camara);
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
    ...(festejo ? { festejo } : {}),
    frame,
    pantallaDe,
    letreros,
    solidos,
    reconstruir(g: Geometria3D) {
      sinAzarDeTres(() => armarMundo(g));
    },
    ...suFiesta,
    montar(quienes) {
      // Primero la gente nueva y después se suelta la de antes: con una sala viva, lo ya moldeado (cuerpos, caras y pelos) se vuelve a usar. Al revés se
      // modelaba todo de cero con cada letra que cambiaba en la lista, y la página se trababa un cuarto de segundo.
      const antes = jinetes;
      jinetes = sinAzarDeTres(() => conGente(quienes));
      jinetes.acomodar(lugares);
      antes?.destruir();
    },
    destruir() {
      // Los moldes aguantan un rato: el show que sigue, o la largada que se vuelve a armar con otra lista, son de la misma gente.
      aguantarMoldes();
      if (!caja) soltarLoAdelantado();
      // Antes de soltar el contexto a propósito, que también avisa la pérdida.
      soltarVigia();
      velo?.soltar();
      medidor.soltar();
      avisado = true;
      festejo?.soltar();
      for (const l of llamas.values()) l.rig.avisoMat.dispose();
      tropilla.destruir();
      jinetes?.destruir();
      llamas.clear();
      lider.destruir();
      sale?.destruir();
      foto3D?.destruir();
      lugar?.soltar();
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
