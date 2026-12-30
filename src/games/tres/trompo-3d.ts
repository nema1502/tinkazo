import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, DirectionalLight, DoubleSide, DynamicDrawUsage, Euler, Float32BufferAttribute, Fog, Group,
  HemisphereLight, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, Quaternion,
  RingGeometry, SRGBColorSpace, Sprite, SpriteMaterial, Vector3, type InstancedBufferAttribute, type Material, type MeshLambertMaterialParameters,
} from "three";
import { aplicarPose, type Mapa, type Pose3D } from "./camara";
import { Rafagas, esparcirPorHash } from "./escena";
import { Instancias } from "./figuras";
import { hash } from "./ids";
import { type Basura, compilarYa, definir3D } from "./motor";
import type { ConFiesta } from "./fiesta";
import type { EntradaBase, Fabrica3D, Lanzador, Vista3D } from "./tipos";
import { ASOMAN, GRANDES, SUBE, VUELVE, cuandoLoEngancha, filasDe, filasDeMas, leFaltaSubir, radioEnMano, saleDe, tiro, vuelo, type Lugar, type Salida } from "../pixi/trompo-historia";
import { crearBarrio, haciaElSol, type Barrio } from "./trompo-3d-barrio";
import { geoFilas, geoGradas } from "./trompo-3d-gradas";
import { armarRonda, clavesDeLaRonda, colorDe, type Ronda, type TrompoDeAlguien } from "./trompo-3d-gente";
import { HEBRAS, crearGolpe, radioEnPalmas, subida, type Golpe, type Sube } from "./trompo-3d-golpe";
import { HORAS, horaDe } from "./trompo-3d-hora";
import { ALTO_TROMPO, APLASTADO_2D, CUERPO, ESTIRADO, LIM_RUEDO, horizonte, miradaTrompo, type MiradaTrompo } from "./trompo-3d-mira";
import { PINTAS, conLoDeCadaUno, geoTrompo, masBajo, materialContorno, materialTrompo, texturaDePintura } from "./trompo-3d-piezas";
import { crearPiolas, type Piolas } from "./trompo-3d-piola";
import { texturaLuz, texturaSombra, texturaTiza } from "./trompo-3d-texturas";

export { APLASTADO_2D, LIM_RUEDO, PERFIL_TROMPO } from "./trompo-3d-mira";

/**
 * El trompo en 3D, que se ve por defecto (`JUEGOS_CON_3D`). Dibuja lo que `pixi/trompo.ts` ya decidió: dónde está cada trompo, cuánto cabecea,
 * cuándo lo golpean, quién sale volando. No calcula nada del juego (src/games/tres/README.md).
 *
 * El lugar es la cancha de tierra de un barrio (`trompo-3d-barrio.ts`), donde cae la tarde mientras se juega (`trompo-3d-hora.ts`). Las
 * personas de la lista tiran su trompo y lo reciben (`trompo-3d-gente.ts`) con su piola (`trompo-3d-piola.ts`), y el final es de
 * `trompo-3d-golpe.ts`. Los trompos son de madera pintada (`trompo-3d-piezas.ts`). Todo el mundo fijo vive en un grupo a la escala del ruedo: medido en radios
 * del ruedo, igual que la física del 2D. Así no hay nada que rearmar cuando cambia el tamaño de la pantalla: el grupo se corre y
 * se agranda. Los trompos, en cambio, se ponen con el mapa de la casa (`mapa.a3D`), que es lo que comprueba la prueba de igualdad.
 *
 * Los 200 trompos son una malla instanciada, con el color, la pinta y el destello por instancia, y otra para su línea de tinta.
 */

/**
 * Los parámetros del material liso de una pieza del trompo. `side` va solo cuando la pieza se ve por las dos caras:
 * three.js avisa por la consola con cada propiedad que le llega con valor undefined, y con `side: undefined` eran
 * cinco avisos iguales por show.
 */
export function parametrosLambert(color: number, doble = false): MeshLambertMaterialParameters {
  return { color, flatShading: true, ...(doble ? { side: DoubleSide } : {}) };
}

/** Un trompo tal como el 2D lo dejó en este cuadro. */
export interface TrompoEntrada {
  id: number;
  /** Dónde pisa mientras baila, en píxeles del mundo 2D. */
  x: number;
  y: number;
  /** La inclinación de su eje en el plano de la pantalla, en radianes: el cabeceo y el que se cae. */
  inclinacion: number;
  /** El aplastón del golpe, respecto de su tamaño. */
  sx: number;
  sy: number;
  /** De 0 a 1: el destello blanco de un golpe. */
  destello: number;
  /** La fase del giro, en radianes. */
  giro: number;
  /** Cuánto falta para que caiga al ruedo, y dónde cae, en radios del ruedo desde su centro. */
  cae: { falta: number } & Lugar;
  /** De dónde y con qué velocidad salió, y hace cuánto. Null si sigue bailando. */
  sale: (Salida & { hace: number }) | null;
  /** Hace cuánto casi se cae. */
  susto: number;
  /** Hace cuánto le toca: la luz ya está sobre su dueño y todavía no pasó nada. Negativo o sin decirlo, no le toca. */
  toca?: number;
  /** Tiene premio y no llegó al final: vuelve a la mano sin pena, porque no pierde nada. */
  premio?: boolean;
}

/** Un golpe, para el polvo, las chispas, la onda y la estrella. `x` e `y`, en radios del ruedo desde su centro (la física del 2D). */
export interface ImpactoEntrada {
  x: number;
  y: number;
  /** Segundos desde el golpe (en la hora de los efectos, que no se frena). */
  edad: number;
  pow: number;
  /** 0 un roce, 1 un golpe, 2 un golpe con parada, 3 un choque del mano a mano. */
  tier: 0 | 1 | 2 | 3;
  seed: number;
  /** La dirección del golpe, en el disco del ruedo. */
  nx: number;
  ny: number;
}

/** Una nube de polvo; `x` e `y`, en radios del ruedo desde su centro. */
export interface PolvoEntrada {
  x: number;
  y: number;
  edad: number;
  pow: number;
  seed: number;
}

export interface EntradaTrompo extends EntradaBase {
  /** El ruedo: dónde está su centro y cuánto mide su radio, en píxeles del mundo 2D. */
  ruedo: { cx: number; cy: number; r: number };
  /** El radio con el que chocan los trompos, en píxeles. */
  radio: number;
  trompos: TrompoEntrada[];
  impactos: ImpactoEntrada[];
  polvos: PolvoEntrada[];
  /** La lista entera, en su orden: de cada nombre salen su persona y su color. Sin decirla, juega gente del barrio. */
  nombres?: readonly string[];
  /** Quiénes se paran alrededor del ruedo, en el orden de la lista. */
  quienes: readonly number[];
  /** Cuántos de esos están desde el principio. Los demás entran recién para el final, cuando ya se sabe quiénes llegaron. Sin decirlo, todos. */
  enLaRonda?: number;
  /** Quiénes llegan al final, gane quien gane, y hace cuánto empezó. Negativo si falta. */
  finalistas: readonly number[];
  duelo: number;
  /** Hace cuánto empezaron a cabecear todos los que quedan. */
  cabecean: number;
  /** Quiénes ganan y hace cuánto sube su trompo a la palma. Vacío hasta que se ve. */
  suben: readonly Sube[];
  /** Hace cuánto cayó el golpe. Negativo si falta. */
  golpe: number;
  /** Cuánto bajó la cámara para el golpe, de 0 a 1: ahí mira desde el pecho de quien gana, con el cielo atrás. De 1 a 2, le deja lugar al cartel de arriba. */
  baja?: number;
  /** Cuánto va del juego, de 0 a 1: la tarde cae con él. */
  tarde: number;
  /** A quiénes les toca ahora, en orden, y cuánto los miran los demás, de 0 a 1. */
  miran?: readonly { id: number; cuanto: number }[];
  /** Cuántos segundos de verdad dura uno del juego: la gente se mueve a su paso con cualquier duración. */
  ritmo: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const outCubic = (p: number): number => 1 - Math.pow(1 - p, 3);
const outBack = (p: number): number => 1 + 2.70158 * Math.pow(p - 1, 3) + 1.70158 * Math.pow(p - 1, 2);

/** Lo que tarda la piola en traer a quien queda sin premio en el final: tiene que estar quieto antes del golpe. */
const VUELVE_AL_FINAL = 0.45;
/** Lo que mide quien ganó en su fiesta, en radios del ruedo. */
const ALTO_EN_LA_FIESTA = 0.62;
/** Dónde va su tarima: adentro del ruedo y adelante de donde quedó parado, para que suba de un salto y no aparezca adentro. */
const TARIMA_Z = 0.5;
/** Con varios premios las tarimas son altas y suben donde está la cámara del golpe: esperan a que se aleje, o taparían a todos. */
const ESPERA_LA_TARIMA = 0.3;
/** El filo del muro del fondo, donde van los trompos de quienes no entran en la ronda cuando son muchos. */
const MURO = { y: 0.304, z: -4.12, largo: 10.4 };
/** Hasta cuántos trompos van con todo su detalle y su línea de tinta. */
const FINOS = 60;
/** Cuántos trompos levantan polvo con la púa, y cuántas motas cada uno. */
const CON_POLVO = 40, MOTAS = 4;
/** Las motas doradas que cruzan el aire. */
const EN_EL_AIRE = 70;

/** Puntos sueltos que se mueven en cada cuadro: el polvo de las púas y las motas del aire. */
interface Motas {
  objeto: Points;
  pos: BufferAttribute;
  material: PointsMaterial;
}

/** Corre la imagen de una cámara para abajo, en partes del alto, sin inclinarla. */
const correr = (c: PerspectiveCamera, w: number, h: number, corre: number): void => c.setViewOffset(w, h, 0, -corre * h, w, h);

/** Las sombras largas de la tarde: una mancha con forma, que sale de los pies y se estira para el lado contrario del sol. */
class SombrasLargas {
  readonly malla: InstancedMesh;
  private readonly pleno: number;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly p = new Vector3();
  private readonly e = new Vector3();

  constructor(b: Basura, readonly max: number, trompo: boolean, hacia: Vector3, opacidad: number) {
    // El pie queda en el origen y la mancha sale hacia +z.
    const geo = b.add(new PlaneGeometry(1, 1).rotateX(Math.PI / 2).translate(0, 0, 0.38));
    const mat = b.add(new MeshBasicMaterial({ map: b.add(texturaSombra(trompo)), color: 0x140a10, transparent: true, opacity: opacidad, depthWrite: false, side: DoubleSide }));
    this.pleno = opacidad;
    this.malla = new InstancedMesh(geo, mat, Math.max(1, max));
    this.malla.frustumCulled = false;
    this.malla.renderOrder = 1;
    this.malla.count = 0;
    this.q.setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-hacia.x, -hacia.z));
    b.add({ dispose: () => void this.malla.dispose() });
  }
  /** La sombra `i`: dónde pisa, su ancho y su largo. Con ancho 0 no se ve. */
  poner(i: number, x: number, y: number, z: number, ancho: number, largo: number): void {
    this.malla.setMatrixAt(i, this.m.compose(this.p.set(x, y, z), this.q, this.e.set(ancho, 1, largo)));
  }
  /** Dibuja las primeras `n`, tan marcadas como la luz de la hora. */
  usar(n: number, marcadas: number): void {
    this.malla.count = Math.min(this.max, n);
    (this.malla.material as MeshBasicMaterial).opacity = this.pleno * marcadas;
    this.malla.instanceMatrix.needsUpdate = true;
  }
}

const fabrica: Fabrica3D<EntradaTrompo> = (motor, o) => {
  const B = motor.basura;
  const hora = HORAS[o.tema], sol3 = haciaElSol(hora);
  /** Lo que se alarga una sombra por cada unidad de alto. */
  const estira = Math.hypot(sol3.x, sol3.z) / sol3.y;

  // Lo que depende del equipo y de cuántos son se arma en el primer cuadro.
  let mundo: Group | null = null;
  let barrio: Barrio | null = null;
  let ronda: Ronda | null = null;
  let cuerpo: Instancias | null = null;
  let contorno: InstancedMesh | null = null;
  let deCada: InstancedBufferAttribute | null = null;
  let sombras: SombrasLargas | null = null;
  let sombrasRonda: SombrasLargas | null = null;
  let polvo: Rafagas | null = null;
  let chispas: Rafagas | null = null;
  let puas: Motas | null = null;
  let aire: Motas | null = null;
  let sol: DirectionalLight | null = null;
  let cielo: HemisphereLight | null = null;
  let piolas: Piolas | null = null;
  let golpe: Golpe | null = null;
  /** El color de cada persona, y su lugar en la ronda. */
  let colores: number[] = [];
  let puesto = new Map<number, number>();
  /** La fiesta de quien ganó, en esta misma cancha: hace cuánto cayó el golpe, en segundos de verdad, y a quiénes ya los lleva ella. Negativo si no empezó. */
  let fiesta = -1;
  /** Con más de una fila en el podio, las cintas que suben de la primera pasaban por delante de las caras de atrás. */
  let sinCintas = false;
  const enLaFiesta = new Set<number>(), centroDelMundo = { x: 0, z: 0, r: 1 };
  /** Las gradas, si son muchos: unas para la pantalla ancha y otras para la parada. */
  const gradas = new Map<boolean, Mesh>();
  const ponerGradas = (n: number, parada: boolean): void => {
    if (!gradas.has(parada) && mundo) {
      const geo = geoGradas(n, parada);
      if (!geo) return;
      const m = new Mesh(B.add(geo), B.add(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })));
      m.receiveShadow = m.castShadow = true;
      mundo.add(m);
      gradas.set(parada, m);
    }
    gradas.forEach((m, cual) => (m.visible = cual === parada));
  };
  /** Las gradas de quienes entran con el cartel (`filasDeMas`): armadas desde el primer cuadro y bajo tierra, para que nada se trabe al subir. */
  const deSorpresa = new Map<boolean, Mesh>();
  const ponerLasDeMas = (cuantos: number, enLaRonda: number, parada: boolean, golpe: number): void => {
    const geo = deSorpresa.has(parada) || !mundo ? null : geoFilas(filasDeMas(cuantos, enLaRonda, parada), parada, filasDe(enLaRonda, parada).at(-1)?.y);
    if (geo && mundo) {
      const m = new Mesh(B.add(geo), B.add(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })));
      m.receiveShadow = m.castShadow = true;
      mundo.add(m);
      deSorpresa.set(parada, m);
    }
    deSorpresa.forEach((m, cual) => {
      m.visible = cual === parada && golpe >= 0;
      m.position.y = golpe < ASOMAN ? -leFaltaSubir(golpe, saleDe(cuantos, enLaRonda, parada)) : 0;
    });
  };
  let horaPuesta = -1, luz = horaDe(o.tema, 0);
  const vistos = new Set<string>();
  const ondas: Mesh[] = [];
  const estrellas: Sprite[] = [];
  const cabezas = new Map<number, { cabeza: [number, number, number]; pie: [number, number, number] }>(), caras = new Map<number, { cabeza: [number, number, number]; pie: [number, number, number] }>();

  const crearMotas = (G: Group, n: number, color: number, opacity: number, sumada: boolean): Motas => {
    const geo = B.add(new BufferGeometry()), pos = new BufferAttribute(new Float32Array(n * 3).fill(-50), 3).setUsage(DynamicDrawUsage);
    geo.setAttribute("position", pos);
    const material = B.add(new PointsMaterial({ color, map: B.add(texturaLuz()), transparent: true, opacity, depthWrite: false, fog: false, ...(sumada ? { blending: AdditiveBlending } : {}) }));
    const objeto = new Points(geo, material);
    objeto.frustumCulled = false;
    objeto.renderOrder = 14;
    G.add(objeto);
    return { objeto, pos, material };
  };

  /* ------------------------------------------------------------ los trompos */
  const pintura = B.add(texturaDePintura());
  const crearTrompos = (n: number, rico: boolean): void => {
    const fino = rico && n <= FINOS, geo = B.add(geoTrompo(!fino));
    deCada = conLoDeCadaUno(geo, n);
    cuerpo = new Instancias(geo, B.add(materialTrompo(pintura, rico)), Math.max(1, n), B);
    cuerpo.malla.castShadow = true;
    cuerpo.malla.userData.figura = "trompo";
    motor.escena.add(cuerpo.malla);
    if (!fino) return;
    const linea = new InstancedMesh(B.add(geoTrompo(false, 0.045)), B.add(materialContorno(0x1d1026)), Math.max(1, n));
    // Va donde va el trompo: son los mismos lugares.
    linea.instanceMatrix = cuerpo.malla.instanceMatrix;
    linea.frustumCulled = false;
    B.add({ dispose: () => void linea.dispose() });
    motor.escena.add(linea);
    contorno = linea;
  };

  /* ------------------------------------------------------------ lo que hay en el piso, en radios del ruedo */
  const armarPiso = (G: Group, rico: boolean): void => {
    const poner = (geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, giro = 0): Mesh => {
      const m = new Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = giro;
      G.add(m);
      return m;
    };
    // La tiza: una tira apenas temblada, con el polvo que se corrió alrededor, y la cruz del medio.
    const texTiza = rico ? B.add(texturaTiza()) : null;
    const tiza = (opacity: number): MeshBasicMaterial => B.add(new MeshBasicMaterial({
      color: hora.tiza, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...(texTiza ? { map: texTiza, transparent: true, opacity, depthWrite: false } : {}),
    }));
    poner(B.add(anillo(LIM_RUEDO, rico ? 0.017 : 0.008, 72)), tiza(1), 0, 0.004);
    if (texTiza) {
      poner(B.add(anillo(LIM_RUEDO + 0.012, 0.05, 72)), tiza(0.2), 0, 0.003);
      // La cancha: la línea del fondo y las de los costados, medio borradas de tanto jugar.
      const raya = B.add(rayaDeTiza()), gastada = tiza(0.34);
      for (const [x, z, largo, giro] of [[0, -2.35, 7.4, 0], [-3.6, -0.4, 4.4, 1.32], [3.7, -0.4, 4.4, -1.32]] as const) poner(raya, gastada, x, 0.003, z, giro).scale.set(largo, 1, 0.06);
    }
    const cruz = B.add(new PlaneGeometry(0.08, 0.011).rotateX(-Math.PI / 2)), deCruz = B.add(new MeshBasicMaterial({ color: hora.tiza, side: DoubleSide, transparent: true, opacity: 0.28, depthWrite: false }));
    for (const ang of [Math.PI / 6, -Math.PI / 6]) poner(cruz, deCruz, 0, 0.005, 0, ang);
    // La rayuela que alguien dejó dibujada a un costado.
    const cx = lienzo(256, 512);
    if (cx) {
      cx.strokeStyle = cx.fillStyle = "rgba(255,255,255,0.7)";
      cx.lineWidth = 7;
      cx.font = "bold 44px monospace";
      cx.textAlign = "center";
      cx.textBaseline = "middle";
      ([[1, 7], [1, 6], [0, 5], [2, 5], [1, 4], [0, 3], [2, 3], [1, 2]] as const).forEach(([c, f], i) => {
        const x0 = 8 + c * 86, y0 = 504 - (f + 1) * 58;
        cx.strokeRect(x0, y0, 84, 56);
        cx.fillText(String(i + 1), x0 + 42, y0 + 28);
      });
      const t = B.add(new CanvasTexture(cx.canvas));
      t.colorSpace = SRGBColorSpace;
      poner(B.add(new PlaneGeometry(0.42, 0.84).rotateX(-Math.PI / 2)), B.add(new MeshBasicMaterial({ map: t, transparent: true, opacity: 0.75, depthWrite: false })), -1.62, 0.004, 0.32, 0.5);
    }
    // Las piedritas, y la paja seca donde nadie pisa: contra el muro y en los bordes.
    const piedras = esparcirPorHash(motor, {
      geo: B.add(new IcosahedronGeometry(1, 0)), material: B.add(new MeshLambertMaterial(parametrosLambert(hora.lejos))), x0: -6, x1: 6, z0: -3.9, z1: 1.6, cantidad: rico ? 170 : 90, semilla: 3,
      evitar: (x, z) => Math.hypot(x, z) < LIM_RUEDO * 1.12,
      ubicar: (r, d, x, z) => {
        d.position.set(x, 0.002, z);
        d.scale.set(0.01 + r * 0.02, 0.006 + r * 0.012, 0.01 + r * 0.018);
        d.rotation.set(0, r * 7, 0);
      },
    });
    const paja = esparcirPorHash(motor, {
      geo: B.add(mata()), material: B.add(new MeshLambertMaterial({ color: hora.prendida ? 0xb89a4e : 0xb9ab58, side: DoubleSide })), x0: -7, x1: 7, z0: -4.05, z1: 1.4, cantidad: rico ? 150 : 70, semilla: 9,
      evitar: (x, z) => Math.hypot(x, z) < 1.75 || hash(Math.round(x * 90), Math.round(z * 90)) > 0.25 + 0.75 * clamp(-z / 3.6, 0, 1),
      ubicar: (r, d, x, z) => {
        d.position.set(x, 0, z);
        d.scale.setScalar(0.07 + r * 0.09);
        d.rotation.y = r * 9;
      },
    });
    G.add(piedras, paja);
  };

  /** Una onda en el piso y la estrella del golpe: piezas que se reciclan. */
  const armarFx = (G: Group): void => {
    const anilloG = B.add(new RingGeometry(0.86, 1, 44).rotateX(-Math.PI / 2));
    for (let i = 0; i < 8; i++) {
      const m = new Mesh(anilloG, B.add(new MeshBasicMaterial({ color: hora.tiza, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide })));
      m.visible = false;
      G.add(m);
      ondas.push(m);
    }
    const cx = lienzo(128, 128);
    let tex: CanvasTexture | null = null;
    if (cx) {
      cx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, r = i % 2 ? 26 : 56;
        cx.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
      }
      cx.closePath();
      cx.lineJoin = "round";
      cx.lineWidth = 9;
      cx.strokeStyle = "#0a0816";
      cx.stroke();
      cx.fillStyle = "#ffc629";
      cx.fill();
      cx.beginPath();
      cx.arc(64, 64, 14, 0, Math.PI * 2);
      cx.fillStyle = "#ffffff";
      cx.fill();
      tex = B.add(new CanvasTexture(cx.canvas));
      tex.colorSpace = SRGBColorSpace;
    }
    for (let i = 0; i < 4; i++) {
      const sp = new Sprite(B.add(new SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false })));
      sp.visible = false;
      sp.renderOrder = 15;
      // El video del sorteo se acerca mucho más que el show: ahí la estrella taparía la pantalla (`src/video/camara.ts`).
      sp.userData.fueraDelVideo = true;
      G.add(sp);
      estrellas.push(sp);
    }
  };

  /** Las sombras de verdad, solo con la calidad más alta. Se vuelve a llamar si la calidad baja. */
  const ponerSombras = (): void => {
    if (!sol) return;
    sol.castShadow = motor.ajustes.sombras === "mapa";
    if (sol.castShadow) {
      sol.shadow.mapSize.set(2048, 2048);
      sol.shadow.bias = -0.0006;
      sol.shadow.normalBias = 0.02;
    } else sol.shadow.map?.dispose();
  };
  motor.alCambiarNivel(ponerSombras);

  const inicio = (e: EntradaTrompo): void => {
    motor.camara.near = 0.3;
    motor.camara.far = 3000;
    const nivel = motor.ajustes.nivel, rico = nivel === "alta" || nivel === "media";
    motor.escena.fog = new Fog(hora.bruma, 1, 2);
    sol = new DirectionalLight(hora.luzSol, hora.fuerzaSol);
    cielo = new HemisphereLight(hora.luzCielo, hora.luzSuelo, hora.fuerzaCielo);
    motor.escena.add(cielo, sol, sol.target);
    ponerSombras();
    mundo = new Group();
    motor.escena.add(mundo);
    barrio = crearBarrio(motor, hora, rico);
    mundo.add(barrio.cerca);
    motor.escena.add(barrio.lejos);
    armarPiso(mundo, rico);
    const claves = clavesDeLaRonda(e.nombres, e.trompos.length);
    colores = claves.map(colorDe);
    puesto = new Map(e.quienes.map((id, i) => [id, i]));
    const detalle = !rico ? "muylejos" : nivel === "alta" && !o.caja && e.quienes.length <= GRANDES ? "cerca" : "lejos", llegan = new Set(e.finalistas), desde = e.enLaRonda ?? e.quienes.length;
    // Quienes entran con el cartel están atrás de todos, y pueden ser muchos.
    ronda = armarRonda(B, claves, e.quienes, (i) => (i < desde || llegan.has(e.quienes[i] as number) ? detalle : "muylejos"), e.enLaRonda);
    mundo.add(ronda.gente.malla);
    // `?gente=0`: el lugar solo, para la imagen del mundo sin WebGL, donde las personas se paran después (`scripts/capturas-mundo.mjs`).
    const sola = typeof location !== "undefined" && new URLSearchParams(location.search).get("gente") === "0";
    ronda.gente.malla.visible = !sola;
    sombrasRonda = new SombrasLargas(B, e.quienes.length, false, sol3, 0.42);
    mundo.add(sombrasRonda.malla);
    sombrasRonda.malla.visible = !sola;
    piolas = crearPiolas(B, e.quienes.length + HEBRAS, rico ? 72 : 16);
    mundo.add(piolas.malla);
    piolas.malla.visible = !sola;
    e.quienes.forEach((id, i) => piolas?.color(i, colores[id] ?? 0xe93d9c));
    // El remolino lleva los colores de la ronda, de a uno por vez. Si son pocos, con la piola cruda.
    const suyos = [...new Set(e.quienes.map((id) => colores[id] ?? 0xe93d9c)), 0xfff2d8].slice(0, HEBRAS);
    for (let j = 0; j < HEBRAS; j++) piolas.color(e.quienes.length + j, suyos[j % suyos.length] ?? 0xe93d9c);
    golpe = crearGolpe(B, mundo, ronda, piolas, e.quienes);
    if (!o.caja) armarDeOro();
    armarFx(mundo);
    crearTrompos(e.trompos.length, rico);
    sombras = new SombrasLargas(B, e.trompos.length, true, sol3, 0.5);
    motor.escena.add(sombras.malla);
    puas = crearMotas(mundo, Math.min(CON_POLVO, e.trompos.length) * MOTAS, hora.polvo, 0.5, false);
    aire = crearMotas(mundo, EN_EL_AIRE, hora.prendida ? 0xffd08a : 0xfff2d0, hora.prendida ? 0.75 : 0.55, true);
    // El polvo y las chispas viven en el grupo del ruedo: sus posiciones son radios del ruedo.
    polvo = new Rafagas(motor, { max: 20, porRafaga: 14, color: hora.polvo, tam: 0.06, vida: 0.8, gravedad: 2, velocidad: 0.55, empujeArriba: 0.14 });
    chispas = new Rafagas(motor, { max: 24, porRafaga: 18, color: 0xffdc6a, tam: 0.028, vida: 0.36, gravedad: 12, velocidad: 2.3, empujeArriba: 0.55 });
    (chispas.objeto.material as PointsMaterial).blending = AdditiveBlending;
    for (const r of [polvo, chispas]) {
      motor.escena.remove(r.objeto);
      mundo.add(r.objeto);
      r.objeto.renderOrder = 14;
    }
  };

  /** En la carta de la vitrina, que va recortada y con la cámara quieta, quién se ve entero: el que quedaría cortado no se dibuja. */
  const mirada = new PerspectiveCamera(), punto = new Vector3();
  const entra = (i: number, cx: number, cz: number, R3: number): boolean => {
    const l = (ronda as Ronda).lugares[i] as Ronda["lugares"][number], alto = (ronda as Ronda).alto;
    return [-0.36, 0.36].every((lado) => [0, alto * 1.12].every((y) => {
      punto.set(cx + (l.x + lado * alto) * R3, y * R3, cz + l.z * R3).project(mirada);
      return Math.abs(punto.x) < 0.995 && Math.abs(punto.y) < 0.995;
    }));
  };

  const Q = new Quaternion(), E = new Euler(0, 0, 0, "XZY"), ESC = new Vector3(), POS = new Vector3();
  const M = new Matrix4(), GIRO = new Matrix4(), NADA = new Matrix4().makeScale(0, 0, 0), MANO = new Vector3(), OTRA = new Vector3(), HASTA = new Vector3(), NACE = new Vector3();

  /**
   * La piola de alguien: enrollada en el trompo antes del tiro, atrás de él mientras vuela, entre las manos mientras baila, tirante
   * cuando lo pesca y, cuando ya lo tiene, una cinta que gira arriba del puño hasta el final.
   */
  const piola = (i: number, t: TrompoEntrada, e: EntradaTrompo, x: number, y: number, z: number, tira: boolean, sube: number, palma: number): void => {
    if (!piolas || !ronda) return;
    const g = ronda.gente, a = ronda.alto * ronda.tam(i);
    if (t.cae.falta > 0.5) return piolas.guardar(i);
    if (t.sale && !tira) {
      const lista = t.sale.hace - cuandoLoEngancha(t.sale) - VUELVE;
      // Cada una a su paso, entre dos tercios de vuelta y una vuelta por segundo.
      return piolas.cinta(i, ronda.puno(i, MANO), clamp((lista + 0.05) / 0.3, 0, 1), 6.28 * (hash(t.id, 95) - e.t * e.ritmo * (0.66 + 0.3 * hash(t.id, 96))), e.quienes.length <= GRANDES ? 0.3 : 0.15 * ronda.tam(i));
    }
    MANO.setFromMatrixPosition(g.agarre(i, "habil", M));
    HASTA.setFromMatrixPosition(g.agarre(i, "otra", M));
    // Se desenrolla del trompo y vuelve a la mano.
    if (t.cae.falta > -0.16 && !t.sale) {
      const vuelve = clamp(-t.cae.falta / 0.16, 0, 1);
      return piolas.tender(i, MANO, OTRA.set(x, y + 0.05, z).lerp(HASTA, vuelve), 0.09 * (1 - vuelve) - 0.3 * a * vuelve);
    }
    if (t.sale) {
      const engancha = clamp(t.sale.hace / Math.max(0.02, cuandoLoEngancha(t.sale)), 0, 1);
      return piolas.tender(i, MANO, HASTA.lerp(OTRA.set(x, y + 0.05, z), engancha), 0.05 * engancha - 0.3 * a * (1 - engancha));
    }
    if (sube > -0.12 && palma < 1) return piolas.tender(i, MANO, HASTA.lerp(OTRA.set(x, y + 0.05, z), clamp((sube + 0.12) / 0.1, 0, 1)), 0.05);
    if (palma >= 1) return piolas.guardar(i);
    piolas.tender(i, MANO, HASTA, -0.3 * a);
  };

  /** Los programas de la placa se arman en el primer cuadro, que sale con la tarjeta puesta. */
  let preparado = false;
  const cuadro = (dado: EntradaTrompo, mira: MiradaTrompo, mapa: Mapa, pose: Pose3D): void => {
    // En la fiesta el juego ya cerró y llega siempre su última entrada: el golpe sigue contando con la hora de la fiesta.
    const e = fiesta < 0 ? dado : { ...dado, golpe: Math.max(dado.golpe, fiesta / Math.max(0.1, dado.ritmo)) };
    if (!mundo) inicio(e);
    if (!mundo || !barrio || !ronda || !cuerpo || !deCada || !sombras || !sombrasRonda || !polvo || !chispas || !sol || !cielo || !puas || !aire || !piolas || !golpe) return;
    const s = mapa.s, R3 = e.ruedo.r * s, tanV = Math.tan(mira.perfil.fov / 2);
    const [cx3, , cz3] = mapa.a3D(e.ruedo.cx, e.ruedo.cy);
    Object.assign(centroDelMundo, { x: cx3, z: cz3, r: R3 });
    correr(motor.camara, e.w, e.h, mira.corre);
    mundo.position.set(cx3, 0, cz3);
    mundo.scale.setScalar(R3);

    // El lugar: lo de lejos se acomoda a cómo se mira sin acercamiento. En la carta la cámara está quieta: a donde está.
    const dist = (e.h * s * mira.perfil.acerca) / (2 * tanV) / R3;
    const atras = o.caja ? (pose.pos[2] - cz3) / R3 : dist * Math.cos(mira.perfil.elevacion), alto = o.caja ? pose.pos[1] / R3 : dist * Math.sin(mira.perfil.elevacion);
    // Con la mirada de siempre, también cuando la cámara baja: el barrio no se mueve.
    const quieta = miradaTrompo(e.w, e.h).perfil.elevacion;
    barrio.acomodar({ atras: o.caja ? atras : dist * Math.cos(quieta), alto: o.caja ? alto : dist * Math.sin(quieta), tanV, tanH: (tanV * e.w) / Math.max(1, e.h), cielo: 2 * horizonte(o.caja ? mira : miradaTrompo(e.w, e.h)), radio: R3 });
    barrio.lejos.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    barrio.cuadro(e.t);
    const fog = motor.escena.fog as Fog;
    fog.near = R3 * (atras + 3.4);
    fog.far = R3 * (atras + 36);
    // La tarde cae con el juego. Se vuelve a pintar cuando cambió lo que se nota.
    const va = clamp(e.tarde, 0, 1);
    if (Math.abs(va - horaPuesta) > 0.006 || (va === 1 && horaPuesta !== 1)) {
      horaPuesta = va;
      const x = horaDe(o.tema, va * va * (3 - 2 * va));
      barrio.alumbrar(x);
      fog.color.setHex(x.bruma);
      sol.color.setHex(x.luzSol);
      sol.intensity = x.fuerzaSol;
      cielo.color.setHex(x.luzCielo);
      cielo.groundColor.setHex(x.luzSuelo);
      cielo.intensity = x.fuerzaCielo;
      luz = x;
    }
    sol.target.position.set(cx3, 0, cz3);
    sol.position.copy(sol.target.position).addScaledVector(sol3, R3 * 6);
    const conMapa = motor.ajustes.sombras === "mapa", c = sol.shadow.camera;
    if (conMapa && c.right !== R3 * 2.7) {
      Object.assign(c, { left: -R3 * 2.7, right: R3 * 2.7, top: R3 * 2.7, bottom: -R3 * 2.7, near: R3 * 2, far: R3 * 11 });
      c.updateProjectionMatrix();
    }
    (polvo.objeto.material as PointsMaterial).size = 0.1 * R3;
    (chispas.objeto.material as PointsMaterial).size = 0.034 * R3;
    puas.material.size = clamp(e.radio * s * 0.8, 0.03 * R3, 0.1 * R3);
    aire.material.size = 0.026 * R3;

    /* ------------------------------------------------------------ la gente */
    const parada = e.w < e.h, gente = ronda.gente, cx = e.ruedo.cx, cy = e.ruedo.cy, r = e.ruedo.r, enElRuedo = (t: TrompoEntrada): Lugar => ({ x: (t.x - cx) / r, z: (t.y - cy) / (r * APLASTADO_2D) });
    const enLaRonda = e.enLaRonda ?? e.quienes.length;
    ponerGradas(enLaRonda, parada);
    const suman = e.quienes.filter((id, i) => i >= enLaRonda && !e.finalistas.includes(id)).length;
    if (suman) ponerLasDeMas(suman, enLaRonda, parada, e.golpe);
    const porId = new Map(e.trompos.map((t) => [t.id, t])), base = (e.radio / r) * CUERPO, enMano = radioEnMano(e.quienes.length), enPalmas = radioEnPalmas(e.quienes.length);
    const tarda = (id: number): number | undefined => (e.finalistas.includes(id) && e.cabecean >= 0 ? VUELVE_AL_FINAL : undefined), suben = new Map(e.suben.map((x) => [x.id, x.hace]));
    ronda.cuadro({ t: e.t, ritmo: e.ritmo, parada, finalistas: e.finalistas, duelo: e.duelo, cabecean: e.cabecean, golpe: e.golpe, miran: e.miran ?? [] }, (i): TrompoDeAlguien => {
      const t = porId.get(e.quienes[i] as number) as TrompoEntrada, l = ronda?.lugares[i] as Ronda["lugares"][number];
      const p = t.sale ? vuelo(t.sale, t.sale.hace, { x: l.x, y: l.y + 0.7 * (ronda as Ronda).alto * (ronda as Ronda).tam(i), z: l.z }, tarda(t.id)) : { ...enElRuedo(t), y: 0 };
      return { cae: t.cae, sale: t.sale, susto: t.susto, toca: t.toca ?? -1, premio: t.premio ?? false, x: p.x, y: p.y, z: p.z };
    });
    golpe.gente({ suben: e.suben, finalistas: e.finalistas, parada, golpe: e.golpe, tau: e.t * e.ritmo, escalaDelMundo: R3, enFiesta: enLaFiesta.size > 0 });
    if (o.caja) {
      correr(mirada, e.w, e.h, mira.corre);
      aplicarPose(mirada, pose, e.w / Math.max(1, e.h));
    }
    /** Cuántos trompos no tienen a su persona en la ronda: hacen una guirnalda en el muro. Los de quienes entran para el final, igual que los demás. */
    const sinLugar = Math.max(1, e.trompos.length - enLaRonda);

    /* ------------------------------------------------------------ cada trompo */
    let n = 0, mota = 0, deMas = 0, nace: Vector3 | null = null;
    cabezas.clear();
    for (const t of e.trompos) {
      const i = n++, yo = puesto.get(t.id), suColor = colores[t.id] ?? 0xe93d9c, sube = suben.get(t.id), hace = t.sale?.hace ?? -1;
      const cuelga = yo === undefined || yo >= enLaRonda ? deMas++ : -1;
      if (yo === undefined || !ronda.seVe(yo)) MANO.set(((cuelga + 0.5) / sinLugar - 0.5) * MURO.largo, MURO.y, MURO.z);
      else if (t.cae.falta > 0) ronda.puno(yo, MANO);
      else {
        ronda.pecho(yo, MANO);
        // El de quien entra con el cartel viene del muro a su mano mientras su dueño sube.
        if (cuelga >= 0 && !e.finalistas.includes(t.id) && e.golpe < ASOMAN) MANO.lerp(OTRA.set(((cuelga + 0.5) / sinLugar - 0.5) * MURO.largo, MURO.y, MURO.z), 1 - e.golpe / ASOMAN);
      }
      const seVe = enLaFiesta.has(t.id) ? false : !o.caja || yo === undefined || !ronda.seVe(yo) || entra(yo, cx3, cz3, R3);
      /** Dónde pisa la púa, en radios del ruedo; de 1, del tamaño del ruedo, a 0, del de la mano; y cuánto alumbra. */
      let x: number, y: number, z: number, tam = 1, inclina = t.inclinacion, guardado = 0, gira = t.giro, palma = 0, tira = false;
      if (t.cae.falta > 0) {
        const v = tiro(t.cae.falta, MANO, t.cae);
        [x, y, z, tam] = [v.x, v.y, v.z, v.tam];
        inclina = 0.3 * Math.sin(6 * v.piola) * (1 - v.piola);
        if (v.piola <= 0) gira = 0;
      } else if (t.sale) {
        const v = vuelo(t.sale, hace, MANO, tarda(t.id));
        [x, y, z, tam] = [v.x, v.y, v.z, v.tam];
        const k = clamp(v.piola * 2.2, 0, 1);
        // Con la piola se endereza, y deja de girar de a poco.
        inclina = Math.atan2(Math.sin(t.inclinacion), Math.cos(t.inclinacion)) * (1 - k);
        guardado = clamp((v.piola - 0.55) / 0.45, 0, 1);
        tira = v.piola < 1;
        if (v.piola >= 1) gira = hash(t.id, 91) * 6;
      } else {
        const l = enElRuedo(t);
        [x, y, z] = [l.x, 0, l.z];
        if (sube !== undefined && sube > 0 && yo !== undefined) {
          const v = subida(sube, l, ronda.palmas(yo, OTRA));
          [x, y, z, palma] = [v.x, v.y, v.z, v.e];
          inclina *= 1 - palma;
        }
      }
      const final = e.finalistas.includes(t.id) && !t.sale && e.cabecean > 0.45, anillo = final ? clamp((e.cabecean - 0.45) / 0.12, 0, 1) : 0, oro = golpe.esDeOro(t.id) ? 1 : 0;
      if (final) gira += (e.cabecean - 0.45) * 26;
      const alumbra = palma * 0.2 + oro * 0.5;
      deCada.setXYZW(i, (t.id % PINTAS) + 0.9 * anillo, clamp(t.destello, 0, 1) * 0.85, alumbra, oro);
      if (!seVe) {
        cuerpo.ponerMatriz(i, NADA, suColor);
        sombras.poner(i, 0, 0, 0, 0, 0);
        for (let j = 0; j < MOTAS && i < CON_POLVO; j++) puas.pos.setXYZ(mota++, 0, -50, 0);
        continue;
      }
      const pleno = Math.abs(inclina), acostado = clamp((pleno - 0.5) / 0.95, 0, 1);
      // Acostado descansa sobre la púa y el hombro, como queda un trompo de verdad.
      const inc = inclina - Math.sign(inclina) * 0.36 * acostado;
      // El eje cabecea de costado (lo que decide el 2D) y, un poco, hacia la cámara y de vuelta: se ve en profundidad.
      const prec = 0.5 * pleno * Math.cos(e.t * 7 + t.id * 2.1) * (1 - clamp((pleno - 0.4) / 0.4, 0, 1));
      Q.setFromEuler(E.set(prec, 0, -inc));
      const chico = (palma > 0 ? enPalmas : enMano) * (yo === undefined ? 1 : ronda.tam(yo)), k = (chico + (base - chico) * (palma > 0 ? 1 - palma : tam)) * R3, plano = t.sale || final, sx = plano ? 1 : t.sx, sy = plano ? 1 : t.sy;
      ESC.set(k * sx, k * sy * ESTIRADO, k * sx);
      // Nada se mete en la tierra: si al darse vuelta el cuerpo queda más abajo que la púa, sube lo que haga falta.
      const X = cx3 + x * R3, Z = cz3 + z * R3, Y = Math.max(y * R3, -masBajo(inc, k * sx, k * sy * ESTIRADO));
      M.compose(POS.set(X, Y, Z), Q, ESC).multiply(GIRO.makeRotationY(gira));
      cuerpo.ponerMatriz(i, M, suColor);
      // La sombra se corre y se achica con la altura. En la mano no lleva: la de su persona alcanza.
      const alto = Y / R3, lejos = alto * estira * 0.6, chica = 1 / (1 + alto * 3), largo = ALTO_TROMPO * ESTIRADO * k * estira * 1.12 * (1 - 0.62 * acostado), pisa = guardado >= 1 || palma >= 1 ? 0 : 1;
      sombras.poner(i, X - sol3.x * lejos * R3 + acostado * Math.sin(inc) * k * 1.4, 0.002 * R3, Z - sol3.z * lejos * R3, ((k * 2) / 0.84) * (1 + 0.5 * acostado) * chica * pisa, largo * chica * pisa);
      const mide = ALTO_TROMPO * ESTIRADO * k * Math.cos(inc);
      cabezas.set(t.id, { cabeza: [X, Y + mide + 0.05 * k, Z], pie: [X, palma >= 1 ? 0 : Y, Z] });
      if (yo !== undefined && ronda.seVe(yo)) piola(yo, t, e, x, y, z, tira, sube ?? -1, palma);
      if (t.id === e.suben[0]?.id && palma > 0) nace = NACE.set(x, y + (mide / R3) * 0.94, z);
      // El polvo que levanta la púa: se abre en ronda y se pierde.
      if (i >= CON_POLVO) continue;
      const kR = k / R3, baila = alto < 0.01 && !t.sale && t.cae.falta <= 0;
      for (let j = 0; j < MOTAS; j++) {
        const pasa = e.t * (1.1 + 0.5 * hash(i, 200 + j)) + hash(i, 210 + j), v = pasa % 1, a = 6.28 * hash(i * 31 + Math.floor(pasa), 220 + j) + v, lejosDe = kR * (0.15 + 1.1 * v);
        puas.pos.setXYZ(mota++, x + Math.cos(a) * lejosDe, baila ? 0.004 + kR * 0.32 * v * (1.4 - v) : -50, z + Math.sin(a) * lejosDe);
      }
    }
    golpe.remolino(e.golpe, e.t * e.ritmo, fiesta < 0 ? nace : sinCintas ? null : NACE.set(0, 1.5 * ALTO_EN_LA_FIESTA, TARIMA_Z));
    // Las caras, para que ningún nombre las tape; y quien ya tiene su trompo en la palma se cuenta entero, de los pies a lo que lleva.
    e.quienes.forEach((id, i) => {
      const l = ronda?.lugares[i] as Ronda["lugares"][number], a = (ronda as Ronda).alto * (ronda as Ronda).tam(i), X = cx3 + l.x * R3, Z = cz3 + l.z * R3, se = !enLaFiesta.has(id) && !!ronda?.seVe(i) && (!o.caja || entra(i, cx3, cz3, R3));
      if (se) caras.set(id, { cabeza: [X, (l.y + a * 1.08) * R3, Z], pie: [X, (l.y + a * 0.46) * R3, Z] });
      else {
        caras.delete(id);
        gente.poner(i, l.x, -9, l.z, 0, 1e-5);
        piolas?.guardar(i);
      }
      const c = cabezas.get(id);
      if (c && (suben.get(id) ?? 0) >= SUBE) cabezas.set(id, { cabeza: [X, Math.max(c.cabeza[1], (l.y + a * 1.1) * R3), Z], pie: [X, 0, Z] });
      sombrasRonda?.poner(i, l.x, l.piso + 0.002, l.z, se ? a * 0.62 : 0, se ? a * estira * 0.95 : 0);
    });
    gente.fin();
    piolas.fin((0.8 * 2 * tanV) / Math.max(1, e.h * motor.ajustes.pixelRatio), Math.max(2, (Math.min(e.w, e.h) * motor.ajustes.pixelRatio * 0.0062) / 0.8), 0.75 + 0.25 * (luz.fuerzaSol / 3));
    cuerpo.usar(n);
    cuerpo.fin();
    deCada.needsUpdate = true;
    const justo = motor.ajustes.nivel === "baja" || motor.ajustes.nivel === "minima";
    if (contorno) {
      contorno.count = n;
      contorno.visible = !justo;
    }
    sombras.usar(conMapa ? 0 : n, luz.sombra);
    sombrasRonda.usar(conMapa ? 0 : e.quienes.length, luz.sombra);
    puas.pos.needsUpdate = true;
    puas.objeto.visible = motor.ajustes.nivel !== "minima";

    // Los golpes: polvo, chispas, la onda en el piso y la estrella.
    for (const p of e.polvos) {
      const clave = `p${p.seed}:${Math.round((e.t - p.edad) * 100)}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      polvo.emitir(e.t - p.edad, p.x, 0.02, p.y, 0.6 + 0.8 * p.pow);
    }
    let onda = 0, estrella = 0;
    const rr = e.radio / e.ruedo.r;
    for (const im of e.impactos) {
      const clave = `i${im.seed}:${Math.round((e.t - im.edad) * 100)}`;
      if (!vistos.has(clave)) {
        vistos.add(clave);
        chispas.emitir(e.t - im.edad, im.x, rr * 0.9, im.y, (im.tier === 0 ? 0.5 : 0.8) + 0.5 * im.pow + (im.tier === 3 ? 0.6 : 0));
      }
      if (im.tier >= 1 && im.edad < 0.4 && onda < ondas.length) {
        const p = im.edad / 0.4, rx = rr * (0.4 + (im.tier === 3 ? 3.2 : im.tier === 2 ? 2.4 : 1.6) * outCubic(p)), m = ondas[onda++] as Mesh;
        m.visible = true;
        m.position.set(im.x, 0.007, im.y);
        m.scale.set(rx, 1, rx);
        (m.material as MeshBasicMaterial).opacity = 0.8 * (1 - p);
      }
      if (im.tier >= 1 && im.edad < 0.22 && estrella < estrellas.length) {
        const sp = estrellas[estrella++] as Sprite, q = clamp((im.edad - 0.05) / 0.17, 0, 1);
        const crece = im.edad < 0.05 ? outBack(im.edad / 0.05) : 1 - (q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2);
        const R0 = rr * (0.9 + 0.7 * im.pow) * (im.tier === 3 ? 1.7 : im.tier === 2 ? 1.3 : 1) * Math.max(0, crece) * 1.6;
        sp.visible = R0 > 0.001;
        sp.position.set(im.x, rr * 1.5, im.y);
        sp.scale.set(R0, R0, 1);
      }
    }
    for (let i = onda; i < ondas.length; i++) (ondas[i] as Mesh).visible = false;
    for (let i = estrella; i < estrellas.length; i++) (estrellas[i] as Sprite).visible = false;
    polvo.actualizar(e.t);
    chispas.actualizar(e.t);
    if (vistos.size > 400) vistos.clear();

    // Las motas que cruzan el aire, despacio, con el sol de costado.
    const cuantas = Math.round(EN_EL_AIRE * Math.max(0.3, motor.ajustes.particulas));
    for (let i = 0; i < EN_EL_AIRE; i++) {
      const v = (e.t * (0.025 + 0.03 * hash(i, 231)) + hash(i, 232)) % 1;
      aire.pos.setXYZ(i, 2.6 - 5.2 * v, i < cuantas ? 0.08 + 0.75 * hash(i, 233) + 0.06 * Math.sin(e.t * 0.9 + i) : -50, -2.4 + 3 * hash(i, 234) + 0.1 * Math.sin(e.t * 0.6 + i * 2));
    }
    aire.pos.needsUpdate = true;

    if (!preparado) {
      preparado = true;
      golpe.preparar(R3);
      compilarYa(motor, o.caja);
    }
  };

  /** El trompo de oro que le sigue bailando en la mano a quien ganó, en la fiesta. Está armado desde el principio, igual para todos. */
  const deOro = Array.from({ length: 10 }, () => new Group());
  const armarDeOro = (): void => {
    const geo = B.add(geoTrompo(false)), n = geo.getAttribute("position").count, suyo = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) suyo.set([0.9, 0, 0.45, 1], i * 4);
    geo.setAttribute("aTrompo", new BufferAttribute(suyo, 4));
    geo.setAttribute("color", new BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    const mat = B.add(materialTrompo(pintura, true));
    (mat as MeshLambertMaterial).vertexColors = true;
    deOro.forEach((g, i) => {
      const m = new Mesh(geo, mat), donde = new Vector3(), dedos = new Vector3(), tam = new Vector3(), derecho = new Quaternion();
      // Su lugar se calcula al dibujarlo, así que en el mapa de sombras caería en otro lado. La sombra larga, a sus pies, es la de siempre.
      m.castShadow = false;
      m.frustumCulled = false;
      // La mano va y viene, y el trompo no se tumba: baila derecho sobre la punta de los dedos, que apuntan a +z.
      m.onBeforeRender = () => {
        const k = tam.setFromMatrixScale(g.matrixWorld).x, tau = Math.max(0, fiesta);
        dedos.setFromMatrixColumn(g.matrixWorld, 2).multiplyScalar(1);
        donde.setFromMatrixPosition(g.matrixWorld).add(dedos);
        derecho.setFromEuler(E.set(0.05 * Math.sin(tau * 5 + i), 0, 0.05 * Math.cos(tau * 4.3 + i)));
        m.matrixWorld.compose(donde, derecho, tam.set(4.6 * k, 4.6 * ESTIRADO * k, 4.6 * k)).multiply(GIRO.makeRotationY(tau * 22));
      };
      g.add(m);
    });
  };

  const vista: Vista3D<EntradaTrompo> & ConFiesta = {
    conSuGente: true,
    gradasConVarios: true,
    fiesta({ ganadores, retrato, pancarta }) {
      fiesta = 0;
      // Con la pantalla parada la gente de las gradas queda justo atrás de las cintas: les cruzaban la cara.
      // Y con la pancarta de una marca atrás de quien ganó, pasaban por delante de su logo.
      let conTela = !!pancarta, cuantos = ganadores.length;
      const lasCintas = (parada: boolean): void => void (sinCintas = conTela || cuantos > (parada ? 1 : 8)), estaParada = (): boolean => {
        const { w, h } = motor.tamano();
        return h > w * 1.05;
      };
      lasCintas(retrato);
      const { x, z, r } = centroDelMundo, alto = ALTO_EN_LA_FIESTA * r;
      piolas?.talla(ALTO_EN_LA_FIESTA / 0.4);
      return {
        // Adentro del ruedo, de cara a quien mira: atrás quedan la ronda de luces, el barrio prendido y el Illimani.
        lugar: { x, y: 0, z: z + TARIMA_Z * r, giro: 0, alto },
        // Con varias personas en el podio, la ronda deja su lugar y hay más ancho.
        ancho: (ganadores.length > 1 ? 5.4 : 3.4) * r,
        buscaLaAltura: true,
        esperaLaTarima: ganadores.length > 1 ? ESPERA_LA_TARIMA : 0,
        // Al juntar a los de todos los premios, o al girar el celular, el podio se arma otra vez: se vuelve a decidir si van las cintas.
        alArmarPodio(podios) {
          cuantos = podios.length;
          lasCintas(estaParada());
        },
        // Si la marca no entra, no hay nada que tapar.
        conPancarta(si) {
          conTela = si;
          lasCintas(estaParada());
        },
        obsequio: (k) => (deOro[k] ? { cosa: deOro[k], donde: "habil", yaLoTiene: true } : null),
        gente: {
          donde(persona) {
            const i = puesto.get(persona) ?? -1, l = ronda?.lugares[i];
            return l && ronda ? { x: x + l.x * r, y: l.y * r, z: z + l.z * r, giro: 0.55 * Math.atan2(-l.x, -l.z), alto: ronda.alto * ronda.tam(i) * r } : null;
          },
          sacar(persona) {
            enLaFiesta.add(persona);
            const i = puesto.get(persona);
            if (i !== undefined) ronda?.sacar(i);
          },
        },
        pintar(tau) {
          fiesta = Math.max(0, tau);
        },
      };
    },
    frame(e) {
      const mira = miradaTrompo(e.w, e.h, e.baja);
      // El horizonte va siempre derecho: del director se toma todo menos la inclinación.
      motor.cuadro({ ...e, cam: { ...e.cam, rot: 0 } }, mira.perfil, (mapa, pose) => cuadro(e, mira, mapa, pose));
    },
    pantallaDe(id) {
      // Con el número dado vuelta (`-1 - id`), la cara de su persona.
      const c = id < 0 ? caras.get(-1 - id) : cabezas.get(id);
      return c ? motor.pantalla(c.cabeza, c.pie) : null;
    },
    destruir() {
      cabezas.clear();
      vistos.clear();
    },
  };
  return vista;
};

/** Una tira de tiza: un anillo de radio `R` con el ancho de la línea y un tembleque sembrado, en `n` tramos. */
function anillo(R: number, medio: number, n: number): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, j = 1 + (hash(i % n, 5) - 0.5) * 0.014;
    for (const [d, v] of [[-medio, 0], [medio, 1]] as const) {
      pos.push(Math.cos(a) * (R * j + d), 0, Math.sin(a) * (R * j + d));
      uv.push((i / n) * 9, v);
    }
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** Una raya de tiza acostada, de 1 por 1: la tiza se repite a lo largo. */
function rayaDeTiza(): BufferGeometry {
  const g = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 7);
  return g;
}

/** Una mata de paja: cinco hojas que se abren desde el pie, de alto 1. */
function mata(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), alto = 0.7 + 0.3 * hash(i, 17);
    pos.push(-z * 0.09, 0, x * 0.09, z * 0.09, 0, -x * 0.09, x * 0.42, alto, z * 0.42);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  return g;
}

function lienzo(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d");
}

/** La vista sin el motor de WebGL: para las pruebas, con un motor de mentira. */
export const fabricaTrompo = fabrica;

/** La vista que `pixi/trompo.ts` recibe como quinto parámetro. */
export const montaje = definir3D(fabrica);

/** Lo que busca `registro.ts`: el trompo en 3D aparece solo, sin editar ningún archivo compartido. */
export const lanzador3D = async (): Promise<Lanzador> => {
  const m = await import("../pixi/trompo");
  return (names, winners, beacon, done) => m.trompoPixi(names, winners, beacon, done, montaje);
};
