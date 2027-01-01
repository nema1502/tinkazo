import {
  BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, DataTexture, DirectionalLight, DoubleSide, Float32BufferAttribute,
  Fog, FrontSide, Group, HemisphereLight, type InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, RingGeometry, SphereGeometry,
  Object3D, RepeatWrapping, Vector3, type Material,
} from "three";
import { hashDe } from "../pixi/kit/azar";
import { disposicion, ramitaDe, type Geo } from "../pixi/toborochi-arbol";
import { tarimaDeUno } from "../pixi/toborochi-bajada";
import { prepararPersonas } from "../pixi/toborochi-personas";
import { entornoDelEquipo3D, nivelInicial3D } from "./calidad";
import { CIELOS, SombrasDeContacto, esparcirPorHash } from "./escena";
import { Instancias } from "./figuras";
import { hash, sinAzarDeTres } from "./ids";
import { Basura, compilarYa, definir3D } from "./motor";
import type { Motor3D } from "./motor";
import { crearAve } from "./toborochi-3d-ave";
import type { ConFiesta, LugarDeFiesta, MundoDeFiesta } from "./fiesta";
import { crearFiesta } from "./toborochi-3d-fiesta";
import { DE_SOMBRERO, crearGenteDelArbol } from "./toborochi-3d-gente";
import { prepararGente, tomarMoldes, usarLoPreparado, type Moldes } from "./toborochi-3d-moldes";
import { aMundo, camaraParaMotor, distanciaDe, fiestaEn, perfilEn, porLaMirada, profMax, suave, type EntradaToborochi, type PantallaFlor, type FlorE } from "./toborochi-3d-mapa";
import { APLASTE, capasDeFlores, copaDe, fondoDelTronco, panzaDe } from "./toborochi-3d-copa";
import { geoCorazon, geoEspina, geoFlor, geoFlorChica, geoMata, geoPetalo, geoRacimo, geoRamas, geoTronco, radioDelTronco, type MedidasTronco, type RamaFija } from "./toborochi-3d-piezas";
import { escala3D } from "./camara";
import type { OpcionesVista, Fabrica3D, Lanzador, Vista3D } from "./tipos";
import type { Retratada } from "../vineta/camara-3d";

export type { EntradaToborochi, FlorE, PantallaFlor } from "./toborochi-3d-mapa";

/**
 * El Toborochi en 3D (src/games/tres/README.md; el 2D y el plan en `pixi/toborochi*.ts`).
 *
 * Un toborochi solo en un campo abierto, de verdad: el tronco de botella, alto y panzón, con sus vetas y sus espinas, la copa
 * ancha y siempre llena de flores (`toborochi-3d-copa.ts`), los frutos cerrados y los pétalos que caen de a poco sobre la alfombra
 * rosada. En cada flor, su persona (`toborochi-3d-gente.ts`). La luz de adentro del tronco sube con cada una que aterriza, y con el
 * golpe llega a la copa y empieza la fiesta (`toborochi-3d-fiesta.ts`). No decide nada: el 2D pone dónde está cada flor, cuánto se
 * dobla con el viento y por dónde vuela el colibrí (`toborochi-3d-ave.ts`); esto lo viste. La cámara es la del director del 2D (ver
 * `toborochi-3d-mapa.ts`), así que la flor de quien gana, el foco, la placa y los nombres caen donde el 2D los espera.
 *
 * Sin azar: todo es función de `t` y de un hash del lugar. Nada de esto sabe quién gana antes del golpe: el único dato es
 * `e.ganador`, que el 2D llena recién cuando cae el golpe.
 */

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const c01 = (v: number): number => Math.max(0, Math.min(1, v));

/* ------------------------------------------------------------- la paleta */
interface Paleta {
  /** Las cuatro franjas del cielo, de arriba al horizonte (cada una, de un color al otro). */
  bandas: readonly (readonly [number, number])[];
  suelo: number;
  matas: number;
  /** La alfombra de pétalos debajo del árbol, y la sombra que la copa le echa. */
  alfombra: number;
  sombraCopa: number;
  /** La copa, de abajo (en sombra) a arriba (al sol). */
  copa: readonly [number, number, number];
  cerroLejos: number;
  cerroCerca: number;
  piel: number;
  sombra: number;
  espina: number;
  rama: number;
  sol: number;
  nube: number;
  tinta: number;
  /** De dónde viene el sol: la elevación en grados. */
  elevacionSol: number;
  /** Los acentos de la luz (la hemisférica y el sol) y cuánto pesan. */
  rosaMezcla: number;
}

const PALETAS: Record<"claro" | "oscuro", Paleta> = {
  oscuro: {
    bandas: [[0x2d2352, 0x4a3470], [0x6b3b78, 0x9a4b80], [0xc2587a, 0xe07a72], [0xf2985c, 0xffc07a]],
    suelo: 0x59764a, matas: 0x7d9c5e, alfombra: 0xd987a8, sombraCopa: 0x6d5560, copa: [0xa8427c, 0xe06aa4, 0xff9cc8], cerroLejos: 0x4e3a6c, cerroCerca: 0x3b2c58,
    piel: 0x98a384, sombra: 0x646f55, espina: 0xcfc6a8, rama: 0x6f6a58, sol: 0xffe2a8, nube: 0x2b2542, tinta: 0x16161f, elevacionSol: 20, rosaMezcla: 0.12,
  },
  claro: {
    bandas: [[0x8fc7f0, 0xa9d6f5], [0xc2e2f5, 0xdcecf0], [0xf6e6dc, 0xfbe0d0], [0xfdd8c2, 0xfcd0b4]],
    suelo: 0x8dbb78, matas: 0x6aa257, alfombra: 0xf3b4cc, sombraCopa: 0xa7a08a, copa: [0xcf6899, 0xf488b8, 0xffb6d6], cerroLejos: 0xb2cfae, cerroCerca: 0x95bd92,
    piel: 0xa9b496, sombra: 0x7f8d6c, espina: 0xece4cb, rama: 0x7d6e58, sol: 0xfff6d6, nube: 0x6c7893, tinta: 0x191919, elevacionSol: 50, rosaMezcla: 0,
  },
};

/** De dónde viene la luz del sol: de adelante a la izquierda, a la altura que dice la paleta. */
function haciaElSolDe(P: Paleta): Vector3 {
  const E = (P.elevacionSol * Math.PI) / 180;
  return new Vector3(-0.5 * Math.cos(E), Math.sin(E), 0.87 * Math.cos(E)).normalize();
}

const ROSAS = [0xff8fc0, 0xffa2cc, 0xfa7fb6];
/** Cuántas personas entran juntas en el podio de la fiesta: a cada una, su flor de oro. */
const FLORES_DE_ORO = 24;
/** El contorno de las flores de la gente: con él se distinguen de las de adorno, que no llevan. */
const ROSA_BORDE = 0x9c1f5e;
const ORO = 0xffc629;
const ORO_NOCHE = 0xffd24d;
const BLANCO = 0xffffff;

const mezcla = (a: number, b: number, k: number): number => {
  const r = lerp((a >> 16) & 255, (b >> 16) & 255, k), g = lerp((a >> 8) & 255, (b >> 8) & 255, k), bl = lerp(a & 255, b & 255, k);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
};

/** Cuántos pétalos suben en el remolino del golpe, y cuántas rayas de viento y pétalos en el aire hay. */
const REMOLINO_MAX = 48;
const RAYAS = 12;
const AIRE = 40;
/** Cuántos pétalos caen de a poco todo el tiempo, con la calidad más alta y con la más baja. */
const CAEN: readonly [number, number] = [34, 12];
/** Cuántos pétalos hay tendidos en la alfombra. */
const TENDIDOS = 760;
/** Y cuántas flores enteras sueltas en el pasto. */
const SUELTAS = 110;
/** Cada raya de viento termina en un rulo. */
const TRAMOS_RAYA = 30;
/** Cuánto baja la luz de todo lo demás en el silencio, y cuánto enciende el golpe a la copa. */
const PENUMBRA = 0.62;
/** Lo que mide el hueco de quien se fue, contra su flor, lo que queda vacío adentro, y de qué color es. Es un aro: con la forma de la flor parecía una más. */
const HUECO = 0.7, VACIO = 0.7, HUECO_NOCHE = 0x7a2a5c, HUECO_DIA = 0x9a3f74;
/** Cuántos pétalos saltan cuando alguien se suelta. */
const ESTALLA = 9;
const LUZ_COPA = [1.14, 0.98, 0.8] as const;
/** Hasta cuántas flores llevan el contorno fino; con más, uno de menos caras. Todas lo llevan: es lo que las distingue de las de adorno. */
const CONTORNO_FINO = 60;

/** El radio de la cúpula del cielo, en unidades 3D. */
const RC = 2600;

/* --------------------------------------------------------------- lo que arma */
interface Armado {
  /** Con qué tamaño de pantalla se armó. */
  w: number;
  h: number;
  n: number;
  actualizar(e: EntradaToborochi, s: number): void;
  pantallaDe(id: number): PantallaFlor | null;
  /** Alguien de cerca, con su flor, para la viñeta. Y lo que puede ir ahí adentro. */
  retratar(i: number): Retratada | null;
  todas(): readonly Object3D[];
  /** Lo que el mundo le presta a la fiesta de quien ganó. */
  fiesta(): MundoDeFiesta;
  /** Deja de dibujar a esa persona, que desde el golpe la lleva la fiesta. */
  sacar(i: number): void;
  soltar(): void;
}

/** Arma la vista sobre un motor. */
export const fabrica: Fabrica3D<EntradaToborochi> = (motor, o) => {
  const P = PALETAS[o.tema];
  const noche = o.tema === "oscuro";
  const B = motor.basura;
  const escena = motor.escena;

  /* ---------------------------------------------------------- luces y niebla */
  const C = CIELOS[o.tema];
  const horizonte = new Color(mezcla((P.bandas[3] as readonly [number, number])[0], (P.bandas[3] as readonly [number, number])[1], 0.5));
  const niebla = new Fog(horizonte.getHex(), 1, 2);
  escena.fog = niebla;
  const hemi = new HemisphereLight(C.hemiCielo, C.hemiSuelo, C.hemiFuerza);
  const sol = new DirectionalLight(C.luzSol, C.luzSolFuerza);
  escena.add(hemi, sol, sol.target);
  const haciaElSol = haciaElSolDe(P);

  /* ---------------------------------------------------------------- el cielo */
  const cenit = new Color(mezcla((P.bandas[0] as readonly [number, number])[0], 0x000000, noche ? 0.25 : 0));
  const franjas = P.bandas.map(([a, b]) => new Color(mezcla(a, b, 0.5)));
  const domoGeo = B.add(new SphereGeometry(RC, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const pos = domoGeo.getAttribute("position");
  const colores: number[] = [];
  const cT = new Color();
  for (let i = 0; i < pos.count; i++) {
    // Cuatro franjas entre el horizonte y unos 20 grados; después, hacia el cenit.
    const k = c01(pos.getY(i) / RC / 0.36) * 3;
    const j = Math.min(2, Math.floor(k));
    cT.copy(franjas[3 - j] as Color).lerp(franjas[2 - j] as Color, k - j);
    if (k >= 3) cT.copy(franjas[0] as Color).lerp(cenit, c01((pos.getY(i) / RC - 0.36) / 0.5));
    colores.push(cT.r, cT.g, cT.b);
  }
  domoGeo.setAttribute("color", new Float32BufferAttribute(colores, 3));
  const matDisco = B.add(new MeshBasicMaterial({ color: P.sol, fog: false }));
  const matCielo = B.add(new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
  const domo = new Mesh(domoGeo, matCielo);
  // El cielo va al final de lo que no es transparente: lo que tapa el árbol no se pinta dos veces.
  domo.renderOrder = 9;
  domo.frustumCulled = false;
  escena.add(domo);
  // El sol (de mañana, alto a la izquierda; al atardecer, bajo a la derecha), plano. En una pantalla parada quedaba partido por el
  // borde: ahí sale del cuadro.
  const disco = new Mesh(B.add(new CircleGeometry(RC * 0.045, 24)), matDisco);
  disco.renderOrder = 8;
  disco.frustumCulled = false;
  domo.add(disco);
  const ponerSol = (aspecto: number): void => {
    const az = (noche ? 1 : -1) * (aspecto < 1.05 ? 0.7 : noche ? 0.3 : 0.32), el = noche ? 0.09 : 0.2;
    const dir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    disco.position.copy(dir).multiplyScalar(RC * 0.92);
    disco.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), dir.negate());
  };
  const blanco = new Color(0xffffff);
  const velo = new Color(P.nube).lerp(new Color(0xffffff), 0.35);
  const tinte = new Color(), solDe = new Color(P.sol);

  let armado: Armado | null = null;
  /** Los moldes de la gente duran lo que la vista: rearmar el mundo al dar vuelta el celular no los hace otra vez. */
  let moldes: Moldes | null = null;
  /** Si abrió con la gente ya en sus flores. Se sabe en el primer cuadro. */
  let deUna: boolean | null = null;
  // En la vitrina también se dibuja, y lo preparado es para el sorteo.
  const soltarLoPreparado = o.caja ? null : usarLoPreparado();
  /** El juego avisó que la pantalla cambió: el mundo se arma otra vez en el cuadro que sigue. */
  let vencido = false;
  let ultimaCalidad = motor.ajustes.nivel;
  motor.alCambiarNivel((a) => {
    ultimaCalidad = a.nivel;
  });

  /** El juego en 2D ya cerró y la fiesta sigue: la entrada es siempre la última y solo avanza su hora. De ahí sale la del golpe. */
  let cierre: { t: number; tau: number } | null = null, antes: EntradaToborochi | null = null, horas = { t: 0, tau: -1 };
  const conSuHora = (e: EntradaToborochi): EntradaToborochi => {
    if (e.tau >= 0 && e !== antes && e.tau === horas.tau && e.t > horas.t) cierre ??= { ...horas };
    if (!cierre) horas = { t: e.t, tau: e.tau };
    antes = e;
    return cierre ? { ...e, tau: cierre.tau + (e.t - cierre.t), apaga: 0, luz: 1 } : e;
  };

  // Quien queda colgando de un hilo se ve de cerca (`src/games/vineta/`).
  motor.conVineta({
    juego: "toborochi", luces: [hemi, sol],
    fondo: () => ({ cielo: P.bandas[1]![0], horizonte: P.bandas[3]![0], piso: P.suelo }),
    todas: () => armado?.todas() ?? [],
    retratar: (i) => armado?.retratar(i) ?? null,
  });

  /** A quiénes ya los dibuja la fiesta. Al girar el celular se arma otro árbol, y ahí tampoco van. */
  const enLaFiesta = new Set<number>();
  const vista: Vista3D<EntradaToborochi> & ConFiesta = {
    conSuGente: true,
    gradasConVarios: true,
    fiesta: () => {
      const m = vencido ? null : armado?.fiesta() ?? null;
      return m?.gente ? { ...m, gente: { ...m.gente, sacar: (i) => {
        enLaFiesta.add(i);
        armado?.sacar(i);
      } } } : m;
    },
    frame(entrada) {
      const e = conSuHora(entrada);
      const claveH = `${e.w}x${e.h}`;
      if (!armado || vencido || `${armado.w}x${armado.h}` !== claveH || armado.n !== e.n) {
        // El nuevo antes de soltar el viejo: así los moldes de la gente no se hacen otra vez en el medio del show.
        const viejo = armado;
        // three.js le pone a cada objeto un identificador al azar: el auditor cuenta cada tirada, y el motor ya presta un contador al armar la vista y en cada cuadro, pero este armado cae entre los dos.
        // Una vista que abre con la gente ya en sus flores (una foto, una repetición por la mitad) la arma entera en el primer cuadro.
        // Y si se arma otra vez, igual: así nadie se moldea de nuevo.
        const primera = !moldes;
        deUna ??= e.flores.some((f) => f.escala > 0.3);
        moldes ??= tomarMoldes();
        if (deUna && primera) moldes.hacer(e.claves.slice(0, 1), "muylejos");
        armado = sinAzarDeTres(() => armar(motor, o, P, e, deUna ? null : moldes));
        vencido = false;
        for (const i of enLaFiesta) armado.sacar(i);
        viejo?.soltar();
        ponerSol(e.w / Math.max(1, e.h));
      }
      const a = armado;
      const perfil = perfilEn(e);
      const ent = { ...e, cam: camaraParaMotor(e.cam) };
      motor.cuadro(ent, perfil, (mapa, pose) => {
        // El cielo sigue a la cámara; el velo del surazo solo lo oscurece a él (a las flores no las toca).
        domo.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
        tinte.copy(blanco).lerp(velo, c01(e.nube) * 0.7);
        const queda = 1 - PENUMBRA * e.apaga;
        matCielo.color.copy(tinte.multiplyScalar(queda));
        matDisco.color.copy(solDe).multiplyScalar(queda);
        niebla.color.copy(horizonte).multiplyScalar(queda);
        sol.target.position.set(pose.mira[0], pose.mira[1], pose.mira[2]);
        sol.position.set(pose.mira[0] + haciaElSol.x * 200, pose.mira[1] + haciaElSol.y * 200, pose.mira[2] + haciaElSol.z * 200);
        // La niebla separa los planos: desde 1,5 veces la distancia a la escena y cierra a 5.
        const dist = distanciaDe(e.h) * mapa.s;
        niebla.near = dist * 1.5;
        niebla.far = dist * 5;
        a.actualizar(e, mapa.s);
      });
      const au = motor.auditoria as unknown as Record<string, number> | null;
      if (au) {
        const info = motor.renderer.info;
        au.llamadas = info.render.calls;
        au.triangulos = info.render.triangles;
        au.maxLlamadas = Math.max(au.maxLlamadas ?? 0, info.render.calls);
        au.nivel3d = ultimaCalidad === "alta" ? 2 : ultimaCalidad === "media" ? 1 : 0;
        // Para el medidor de encuadre (scripts/medir-toborochi-3d.mjs): dónde cae cada flor en la pantalla en este cuadro.
        au.tQuedan0 = e.tQuedan0;
        au.tPico = e.tPico;
        au.tau = e.tau;
        const lista: unknown[] = [];
        for (let i = 0; i < e.n; i++) {
          const f = e.flores[i];
          const p = f && f.escala > 0.015 ? armado?.pantallaDe(i) : null;
          if (p && f) lista.push([i, p.x, p.y, p.alto, f.cae > 0 || f.suelo ? 0 : 1]);
        }
        (au as unknown as { pantallas: unknown[] }).pantallas = lista;
      }
    },
    pantallaDe: (id) => (vencido ? null : armado?.pantallaDe(id) ?? null),
    reconstruir() {
      vencido = true;
    },
    destruir() {
      armado?.soltar();
      armado = null;
      moldes?.soltar();
      moldes = null;
      soltarLoPreparado?.();
    },
  };
  return vista;
};

/* ----------------------------------------------------------- el armado del mundo */

function armar(delShow: Motor3D, o: Pick<OpcionesVista, "tema" | "caja">, P: Paleta, e0: EntradaToborochi, moldes: Moldes | null): Armado {
  // Todo lo que se arma acá se anota en una bolsa propia, también lo que arman la gente, el colibrí y la fiesta: al cambiar el tamaño
  // de la pantalla el mundo se arma otra vez, y el de antes se tiene que ir entero. Lo demás del motor es el de siempre.
  const basura = new Basura(), motor = Object.create(delShow, { basura: { value: basura } }) as Motor3D;
  const noche = o.tema === "oscuro";
  const g: Geo = e0.geo;
  const n = e0.n;
  const h = e0.h;
  const D = distanciaDe(h);
  const DZ = profMax(h);
  const mundo = new Group();
  motor.escena.add(mundo);
  const reg = <T extends { dispose(): void }>(x: T): T => basura.add(x);
  const lambert = (color: number, extra: object = {}): MeshLambertMaterial => reg(new MeshLambertMaterial({ color, flatShading: true, ...extra }));
  const basico = (color: number, extra: object = {}): MeshBasicMaterial => reg(new MeshBasicMaterial({ color, ...extra }));
  // Lo que mira para arriba (el campo, la alfombra, el pasto) recibe siempre la misma luz: se la calcula una vez y se pinta con
  // un material sin luces. El campo es media pantalla, y así cuesta mucho menos en un equipo justo.
  const C = CIELOS[o.tema];
  const cieloL = new Color(C.hemiCielo), sueloL = new Color(C.hemiSuelo), solL = new Color(C.luzSol), alSol = haciaElSolDe(P);
  /** La luz que recibe una cara que mira hacia `(x, y, z)`: la misma cuenta que hace la placa con la luz del cielo y la del sol. */
  const luzEn = (x: number, y: number, z: number): Color => new Color().copy(sueloL).lerp(cieloL, 0.5 * y + 0.5).multiplyScalar(C.hemiFuerza)
    .add(new Color().copy(solL).multiplyScalar(C.luzSolFuerza * Math.max(0, x * alSol.x + y * alSol.y + z * alSol.z))).multiplyScalar(1 / Math.PI);
  const deArriba = luzEn(0, 1, 0);
  /** Lo que se apaga en el silencio, con su color de siempre: el campo, el pasto, los pétalos y los cerros. */
  const seApagan: [MeshBasicMaterial, Color][] = [];
  const iluminado = (color: number, extra: object = {}): MeshBasicMaterial => {
    const m = reg(new MeshBasicMaterial({ color, ...extra }));
    m.color.multiply(deArriba);
    seApagan.push([m, m.color.clone()]);
    return m;
  };
  const agregar = (m: Object3D): void => void mundo.add(m);
  const mesh = (geo: BufferGeometry, mat: Material): Mesh => new Mesh(reg(geo), mat);
  const copa = copaDe(g);
  /** El pasto y los pétalos del piso: en un equipo justo se dibujan menos. Están esparcidos en cualquier orden. */
  const deFondo: [InstancedMesh, number][] = [];

  /* ------------------------------------------------------------ el piso y los cerros */
  const GRANDE = Math.max(g.w, h) * 40;
  const piso = mesh(new PlaneGeometry(GRANDE, GRANDE), iluminado(P.suelo));
  piso.renderOrder = 2;
  piso.rotation.x = -Math.PI / 2;
  piso.position.set(g.cx, -0.5, 0);
  agregar(piso);
  // El pasto no es un color liso: manchas grandes de verde, más tierno al sol y más hondo a la sombra, que se pierden a lo lejos.
  {
    const NX = 30, NZ = 16, x0 = g.w * 1.05, z0 = -D * 1.5, z1 = D * 0.72, pos: number[] = [], col: number[] = [], idx: number[] = [];
    const base = new Color(P.suelo), tierno = new Color(P.matas), hondo = new Color(P.suelo).multiplyScalar(0.72), c = new Color();
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const u = i / NX, v = j / NZ, x = lerp(-x0, x0, u) + (hash(i, 75) - 0.5) * 30 * g.k, z = lerp(z0, z1, v), an = x / (g.w * 0.16), bn = z / (D * 0.13);
      const m = 0.5 + 0.28 * Math.sin(an + 1.7 * Math.sin(bn * 0.8)) + 0.22 * Math.sin(bn * 1.3 + an * 0.6 + 2) + 0.24 * (hash(i, 76 + j) - 0.5);
      const borde = c01(4 * Math.min(u, 1 - u)) * c01(3 * v) * c01(3.5 * (1 - v));
      c.copy(hondo).lerp(tierno, c01(m)).lerp(base, 1 - 0.62 * borde);
      pos.push(x, 0, z);
      col.push(c.r, c.g, c.b);
      if (i < NX && j < NZ) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const manchas = mesh(geo, iluminado(BLANCO, { vertexColors: true }));
    manchas.renderOrder = 1;
    manchas.position.set(g.cx, -0.2, 0);
    agregar(manchas);
  }
  /** Hasta dónde llega la alfombra a los costados y hacia adelante cuando ya bajaron todos: más allá de la ronda. Crece con cada uno. */
  const RX = Math.max(g.copa.ancho * 0.74, g.w * 0.42), RZ = D * 0.46, zAlfombra = fondoDelTronco(g) * 0.4 + D * 0.08;
  let alfombra: Mesh;
  // La alfombra: el pasto teñido de rosa debajo de la copa, con la sombra del árbol en el medio, que se pierde hacia los bordes.
  {
    const rx = RX, rz = RZ, N = 36;
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const cSuelo = new Color(P.suelo), cRosa = new Color(P.alfombra).lerp(cSuelo, 0.4), cSombra = new Color(P.sombraCopa).lerp(cRosa, 0.3);
    const anillos: readonly (readonly [number, Color, number])[] = [[0, cSombra, 1], [0.2, cSombra, 1], [0.44, cRosa, 1], [0.7, cRosa, 0.72], [1, cSuelo, 0]];
    anillos.forEach(([k, c, opaca], a) => {
      for (let i = 0; i < N; i++) {
        const an = (i / N) * Math.PI * 2, r = k * (a > 1 ? 0.86 + 0.28 * hash(i, 80 + a) : 1);
        pos.push(Math.cos(an) * rx * r, 0, Math.sin(an) * rz * r);
        col.push(c.r, c.g, c.b, opaca);
        const j = (i + 1) % N;
        if (a) idx.push((a - 1) * N + i, a * N + j, a * N + i, (a - 1) * N + i, (a - 1) * N + j, a * N + j);
      }
    });
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new Float32BufferAttribute(col, 4));
    geo.setIndex(idx);
    alfombra = mesh(geo, iluminado(BLANCO, { vertexColors: true, side: DoubleSide, transparent: true, depthWrite: false }));
    alfombra.renderOrder = 1;
    alfombra.position.set(g.cx, 0.3, zAlfombra);
    agregar(alfombra);
  }
  // Los pétalos tendidos: más juntos cerca del tronco. Se suman con cada persona que baja.
  let petalosTendidos: InstancedMesh;
  {
    const im = new Instancias(reg(geoPetalo()), iluminado(BLANCO, { side: DoubleSide }), TENDIDOS, basura);
    const d = new Object3D();
    for (let i = 0; i < TENDIDOS; i++) {
      const an = 6.28 * hash(i, 83), r = Math.pow(hash(i, 84), 0.7);
      const t = Math.max(3 * g.k, g.copa.ancho * 0.0085) * (0.7 + 0.6 * hash(i, 85));
      d.position.set(g.cx + Math.cos(an) * r * RX * 1.1, 0.8, zAlfombra + Math.sin(an) * r * RZ * 1.08);
      d.rotation.set(0, 6.28 * hash(i, 86), 0);
      d.scale.setScalar(t);
      d.updateMatrix();
      im.ponerMatriz(i, d.matrix, hash(i, 87) > 0.6 ? 0xffd9e8 : hash(i, 88) > 0.5 ? 0xff9ccb : 0xf57ab4);
    }
    im.usar(TENDIDOS);
    im.fin();
    agregar(im.malla);
    petalosTendidos = im.malla;
    // Flores enteras sueltas en el pasto, también más allá de la alfombra: chicas y sin contorno, como las de adorno.
    const flores = new Instancias(reg(geoFlorChica()), iluminado(BLANCO, { vertexColors: true, side: DoubleSide }), SUELTAS, basura), q = new Quaternion(), giro = new Quaternion(), eje = new Vector3(0, 0, 1), hacia = new Vector3();
    for (let i = 0; i < SUELTAS; i++) {
      const an = 6.28 * hash(i, 141), r = 0.3 + 0.95 * Math.sqrt(hash(i, 142)), t = Math.max(7 * g.k, g.copa.ancho * 0.017) * (0.75 + 0.6 * hash(i, 143));
      d.position.set(g.cx + Math.cos(an) * r * RX * 1.25, t * 0.16, zAlfombra + Math.sin(an) * r * RZ * 1.15);
      hacia.set((hash(i, 144) - 0.5) * 0.7, 1, 0.45 * hash(i, 145)).normalize();
      d.quaternion.copy(q.setFromUnitVectors(eje, hacia)).multiply(giro.setFromAxisAngle(eje, 6.28 * hash(i, 146)));
      d.scale.setScalar(t);
      d.updateMatrix();
      flores.ponerMatriz(i, d.matrix, hash(i, 147) > 0.5 ? 0xffffff : 0xffd3e6);
    }
    flores.usar(SUELTAS);
    flores.fin();
    agregar(flores.malla);
    deFondo.push([flores.malla, SUELTAS]);
  }
  // Las matas, esparcidas por hash.
  {
    const im = esparcirPorHash(motor, {
      geo: reg(geoMata()), material: iluminado(P.matas, { side: DoubleSide }), x0: g.cx - g.w * 0.75, x1: g.cx + g.w * 0.75, z0: -D * 0.9, z1: D * 0.5, cantidad: 420, semilla: 3,
      evitar: (x, z) => Math.hypot(x - g.cx, z - fondoDelTronco(g)) < panzaDe(g) * 0.75,
      ubicar: (r, d, x, z) => {
        d.position.set(x, 0, z);
        const alto = (6 + 9 * r) * g.k;
        d.scale.set(alto * 0.8, alto, alto * 0.8);
        d.rotation.y = (r - 0.5) * 1.6;
      },
    });
    mundo.add(im);
    deFondo.push([im, im.count]);
  }
  // Los cerros, en dos capas, apoyados en el piso donde ya es pura bruma: nunca flotan sobre el campo.
  {
    const Hc = Math.max(1, g.suelo - (g.top + g.bottom) / 2);
    const cBruma = new Color(mezcla((P.bandas[3] as readonly [number, number])[0], (P.bandas[3] as readonly [number, number])[1], 0.5));
    const cerros = (lejos: number, alto: number, color: number, fase: number): void => {
      const z = -D * lejos, escala = 1 + lejos;
      const ancho = Math.max(g.w, h) * escala * 1.1;
      const N = 38;
      const pos: number[] = [], col: number[] = [], idx: number[] = [];
      const c = new Color(color), pie = new Color(color).lerp(cBruma, 0.7);
      for (let i = 0; i <= N; i++) {
        const x = g.cx - ancho + (i / N) * 2 * ancho;
        const forma = (0.5 + 0.5 * Math.sin(i * 0.9 + fase)) * (0.65 + 0.35 * hashDe(i, fase * 10));
        // La cresta queda por encima del horizonte (la altura de la vista) lo que dice `alto`, en partes del alto de la pantalla.
        const cresta = Hc + (0.012 + alto * forma) * h * escala;
        pos.push(x, 0, z, x, Hc * 0.9, z, x, cresta, z);
        col.push(cBruma.r, cBruma.g, cBruma.b, pie.r, pie.g, pie.b, c.r, c.g, c.b);
        if (i < N) for (const f of [0, 1]) idx.push(3 * i + f, 3 * i + f + 1, 3 * i + f + 3, 3 * i + f + 1, 3 * i + f + 4, 3 * i + f + 3);
      }
      const geo = new BufferGeometry();
      geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
      geo.setAttribute("color", new Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      const mat = reg(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }));
      seApagan.push([mat, mat.color.clone()]);
      agregar(mesh(geo, mat));
    };
    cerros(4.6, 0.062, P.cerroLejos, 1);
    cerros(3.9, 0.036, P.cerroCerca, 3);
  }

  /* --------------------------------------------------------------------- el tronco */
  // El tronco de botella, plantado atrás del plano de las flores: ninguna que cae girando lo toca.
  const zT = fondoDelTronco(g);
  const W3 = panzaDe(g);
  const pieCopa = g.suelo - g.copa.base;
  const medidas: MedidasTronco = { y0: -2 * g.k, y1: pieCopa * 0.9, ancho: W3 };
  const alturaTronco = medidas.y1 - medidas.y0;
  const troncoG = new Group();
  troncoG.matrixAutoUpdate = false;
  let bordeTronco: Mesh;
  troncoG.userData.figura = "tronco";
  // La luz de adentro: un dibujo que se corre a lo alto. Es más viva arriba, donde va subiendo, se corta con un borde suave y se cuela
  // por las vetas de la corteza, unas más que otras.
  const AN = 32, AL = 64, tira = new Uint8Array(AN * AL * 4);
  for (let i = 0; i < AL; i++) for (let j = 0; j < AN; j++) {
    const veta = 0.5 + 0.32 * Math.sin(j * 1.9 + 1.4 * Math.sin(i * 0.16 + j)) + 0.18 * hash(j, 73), v = (i + 0.5) / AL - 0.5 + 0.035 * (veta - 0.5);
    const luz = Math.min(1, (v > 0 ? Math.max(0, 1 - v / 0.13) ** 2 : 0.34 + 0.66 * Math.exp(v / 0.2)) * (0.62 + 0.6 * veta));
    tira.set([255 * luz, 255 * luz, 255 * luz, 255], (i * AN + j) * 4);
  }
  const subida = reg(new DataTexture(tira, AN, AL));
  subida.wrapS = RepeatWrapping;
  subida.minFilter = subida.magFilter = LinearFilter;
  subida.needsUpdate = true;
  const matTronco = reg(new MeshLambertMaterial({ color: BLANCO, vertexColors: true, emissive: noche ? 0xff8a24 : 0xff9128, emissiveMap: subida, emissiveIntensity: 0 }));
  const ramita = ramitaDe(g), zRamita = zT + W3 * 0.42;
  {
    const geoT = reg(geoTronco(medidas, P.piel, P.sombra));
    const tronco = new Mesh(geoT, matTronco);
    troncoG.add(tronco);
    // El contorno de tinta: la misma forma por dentro, un poco más ancha.
    bordeTronco = new Mesh(geoT, basico(P.tinta, { side: BackSide }));
    bordeTronco.scale.set(1.045, 1.0, 1.045);
    troncoG.add(bordeTronco);
    // Las espinas: conos chicos repartidos por todo el frente y los costados, cada uno hacia afuera y un poco arriba.
    const ESPINAS = 84;
    const espinas = new Instancias(reg(geoEspina()), lambert(P.espina), ESPINAS, basura);
    const m = new Matrix4(), q = new Quaternion(), vS = new Vector3(), vP = new Vector3(), arriba = new Vector3(0, 1, 0), dir = new Vector3();
    for (let i = 0; i < ESPINAS; i++) {
      // Repartidas como las semillas de un girasol sobre el cilindro: parejas, sin hileras.
      const s = 0.07 + 0.6 * ((i + 0.5) / ESPINAS);
      const y = medidas.y0 + alturaTronco * s;
      const ang = (((i * 0.6180339887) % 1) - 0.5) * 3.7;
      const radio = radioDelTronco(medidas, y);
      const l = W3 * (0.026 + 0.014 * hash(i, 5));
      dir.set(Math.sin(ang), 0.35, Math.cos(ang)).normalize();
      q.setFromUnitVectors(arriba, dir);
      vP.set(Math.sin(ang) * radio * 0.97, y, Math.cos(ang) * radio * 0.97);
      vS.set(l, l * 2.1, l);
      m.compose(vP, q, vS);
      espinas.ponerMatriz(i, m);
    }
    espinas.usar(ESPINAS);
    espinas.fin();
    troncoG.add(espinas.malla);
    // La rama seca donde espera el colibrí: sale del tronco a la derecha y termina en una horqueta.
    {
      const yR = g.suelo - ramita.y - 0.62 * ramita.s, xR = ramita.x - g.cx, zR = zRamita - zT, y0 = yR - W3 * 0.12, x0 = radioDelTronco(medidas, y0) * 0.72;
      const seca = new Mesh(reg(geoRamas([
        { de: [x0, y0, W3 * 0.12], a: [xR + 1.5 * ramita.s, yR + 0.12 * ramita.s, zR], r0: W3 * 0.05, r1: W3 * 0.018 },
        { de: [xR - 0.9 * ramita.s, yR - 0.05 * ramita.s, zR], a: [xR + 0.5 * ramita.s, yR + 1.1 * ramita.s, zR - 0.5 * ramita.s], r0: W3 * 0.02, r1: W3 * 0.007 },
      ])), lambert(mezcla(P.rama, 0xffffff, 0.12), { side: DoubleSide }));
      troncoG.add(seca);
    }
    agregar(troncoG);
    // La sombra del tronco, justo debajo de su pie.
    const sombra = new SombrasDeContacto(motor, 1, 0.34);
    sombra.usar(1);
    sombra.poner(0, g.cx + W3 * 0.12, zT + W3 * 0.05, W3 * 0.78, W3 * 0.5, 0.9);
    sombra.fin();
    mundo.add(sombra.malla);
  }

  /* --------------------------------------------------------------------- la copa */
  // Las ramas, los racimos y las flores de adorno: quietas en su grupo, que se dobla entero con el viento sin rehacer nada.
  const copaG = new Group();
  copaG.matrixAutoUpdate = false;
  const tonoCopa = new Color();
  const cRama = mezcla(P.piel, noche ? 0x3f3626 : 0x5a4a34, 0.35);
  const matRamas = lambert(cRama, { side: DoubleSide, emissive: 0xff9a3a, emissiveIntensity: 0 });
  {
    // Salen de la boca del tronco, en ronda, y se abren hasta meterse en los racimos: se ven por debajo de la copa.
    const ancho = g.copa.ancho / 2, cuello = radioDelTronco(medidas, medidas.y1), medio = Math.sqrt(ancho * g.copa.alto);
    const ramas: RamaFija[] = [-0.92, -0.66, -0.42, -0.16, 0.1, 0.36, 0.62, 0.88].map((u, i) => ({
      de: [u * cuello * 0.62, medidas.y1 - cuello * 1.3, zT + (i % 2 ? -0.4 : 0.42) * cuello],
      a: [u * ancho * 0.8, pieCopa + g.copa.alto * (0.24 + 0.3 * (1 - u * u)), copa.frente - medio * (i % 2 ? 0.75 : 0.42)],
      r0: cuello * 0.5, r1: W3 * 0.028,
    }));
    copaG.add(new Mesh(reg(geoRamas(ramas)), matRamas));
  }
  // La copa no gira nunca: la luz de cada racimo y de cada flor de adorno se calcula una vez, al armarla. Son cientos.
  const matRacimo = basico(BLANCO, { vertexColors: true });
  const matAdorno = basico(BLANCO, { vertexColors: true, side: DoubleSide });
  const racimos = new Instancias(reg(geoRacimo(luzEn, APLASTE)), matRacimo, copa.racimos.length, basura);
  const adornos = new Instancias(reg(geoFlorChica()), matAdorno, copa.adornos.length, basura);
  {
    const d = new Object3D(), q = new Quaternion(), frente = new Vector3(0, 0, 1), hacia = new Vector3(), giro = new Quaternion();
    const [baja, media, alta] = P.copa.map((c) => new Color(c)) as [Color, Color, Color];
    const deLuz = (l: number): number => (l < 0.5 ? tonoCopa.copy(baja).lerp(media, l * 2) : tonoCopa.copy(media).lerp(alta, l * 2 - 1)).getHex();
    copa.racimos.forEach((r, i) => racimos.poner(i, r.x - g.cx, r.y, r.z, r.r, r.r * APLASTE, r.r, 0, deLuz(r.luz)));
    racimos.usar(copa.racimos.length);
    racimos.fin();
    const claro = new Color(0xffffff), tinte = new Color();
    copa.adornos.forEach((a, i) => {
      hacia.set(a.nx, a.ny, a.nz);
      q.setFromUnitVectors(frente, hacia).multiply(giro.setFromAxisAngle(frente, a.giro));
      d.position.set(a.x - g.cx, a.y, a.z);
      d.quaternion.copy(q);
      d.scale.setScalar(a.r);
      d.updateMatrix();
      // Del rosa claro al encendido, y más apagadas las de abajo.
      const alto = c01((a.y - pieCopa) / g.copa.alto);
      tinte.setHex(a.tono < 0.4 ? 0xffe3f0 : a.tono < 0.75 ? 0xffbcdc : 0xf98fc4).lerp(claro, 0.1).multiplyScalar(0.78 + 0.3 * alto);
      adornos.ponerMatriz(i, d.matrix);
      adornos.malla.setColorAt(i, tinte.multiply(luzEn(a.nx, a.ny, a.nz)));
    });
    adornos.fin();
    for (const x of [racimos, adornos]) x.malla.userData = { figura: "copa", de: () => 0 };
    copaG.add(racimos.malla, adornos.malla);
    // De adelante hacia atrás: lo de atrás que queda tapado no se pinta.
    adornos.malla.renderOrder = -5;
    racimos.malla.renderOrder = -4;
    agregar(copaG);
  }
  /** Cuántas flores de adorno se dibujan: en un equipo justo, la mitad: los racimos ya son del mismo rosa. Están en un orden repartido, así la copa sigue pareja. */
  const cuantosAdornos = (): number => Math.round(copa.adornos.length * (motor.ajustes.nivel === "baja" || motor.ajustes.nivel === "minima" ? 0.5 : 1));

  /* ----------------------------------------------------------------- las flores */
  // Una malla por flor de cinco pétalos (ver `geoFlor`). El contorno es la misma flor crecida para todos lados y apenas atrás.
  // De atrás no se dibuja: en el aire se ven flores de espaldas, y ahí tapaba los pétalos con una placa lisa.
  const florGeo = reg(geoFlor(0, n <= CONTORNO_FINO ? 5 : 3));
  // Un poco de luz propia: del revés, cuando vuelan, siguen siendo rosadas.
  const matPetalo = lambert(BLANCO, { vertexColors: true, side: DoubleSide, emissive: 0x7a2c50, emissiveIntensity: noche ? 0.5 : 0.28 });
  const petalos = new Instancias(florGeo, matPetalo, n, basura);
  const matBorde = basico(BLANCO, { side: FrontSide });
  const contornos = new Instancias(reg(n <= CONTORNO_FINO ? geoFlor(0.065) : geoFlor(0.13, 3)), matBorde, n, basura);
  // Donde alguien se soltó queda su lugar vacío: un aro.
  const huecos = new Instancias(reg(new RingGeometry(VACIO, 1, n <= CONTORNO_FINO ? 28 : 14)), basico(BLANCO, { side: FrontSide }), n, basura);
  huecos.malla.userData.figura = "hueco";
  huecos.malla.renderOrder = -6;
  agregar(huecos.malla);
  const estambres = new Instancias(reg(geoCorazon()), basico(BLANCO, { vertexColors: true, side: DoubleSide }), n, basura);
  for (const x of [contornos, petalos, estambres]) {
    x.malla.userData.figura = "flor";
    x.malla.renderOrder = x === contornos ? -6 : -7;
    agregar(x.malla);
  }
  const oro = noche ? ORO_NOCHE : ORO;

  // Lo de cada pieza, en la flor de radio 1.
  const O = new Object3D();
  const locBorde = new Matrix4().compose(new Vector3(0, 0, -0.05), new Quaternion(), new Vector3(1, 1, 1));
  const locBordeOro = new Matrix4().compose(new Vector3(0, 0, -0.06), new Quaternion(), new Vector3(1.09, 1.09, 1));

  // El color de cada flor, como en el 2D.
  const rosaDe = (i: number): number => mezcla(ROSAS[Math.floor(hashDe(i, 5) * 3)] as number, 0xffffff, P.rosaMezcla);
  const clave = new Int16Array(n).fill(-1);
  const colorTmp = new Color();
  const HUECO_DE = noche ? HUECO_NOCHE : HUECO_DIA;
  const ponerHueco = (en: number, f: FlorE, plano: number): void => {
    const q = mundoAD(f.ox, f.oy, (capas.get(`${f.u}|${f.v}`) ?? 0) * plano), r = g.r * HUECO * suave(f.solto / 0.18);
    huecos.poner(en, q.X, q.Y - 0.1 * g.r, q.Z - 0.06 * g.r, r, r, r, 0);
  };

  // La profundidad de cada flor sale de su lugar en la copa: dos que se pisan en la pantalla van en capas distintas.
  const capas = new Map<string, number>();
  {
    const lugares = disposicion(n).lugares, z = capasDeFlores(lugares, g);
    lugares.forEach((l, i) => capas.set(`${l.u}|${l.v}`, z[i] ?? 0));
  }

  const mP = new Matrix4(), cero = new Matrix4().makeScale(0, 0, 0);

  /* --------------------------------------------------- la gente, el colibrí y la fiesta */
  const gente = crearGenteDelArbol(motor, mundo, g, D, n, e0.claves, { x: g.cx, y: pieCopa + g.copa.alto * 0.5 }, e0.quedan, moldes);
  const ave = crearAve(motor);
  ave.grupo.visible = false;
  agregar(ave.grupo);
  const fiesta = crearFiesta(motor, mundo, g, { x: g.cx, z: zT + W3 * 0.3, ancho: W3 }, escala3D(e0.u));

  /* ---------------------------------------------------- el viento y los pétalos que sube */
  const rayasGeo = new BufferGeometry();
  const yPos = new Float32Array(RAYAS * (TRAMOS_RAYA + 1) * 2 * 3);
  rayasGeo.setAttribute("position", new BufferAttribute(yPos, 3));
  {
    const idx: number[] = [];
    for (let r = 0; r < RAYAS; r++) {
      for (let j = 0; j < TRAMOS_RAYA; j++) {
        const a = (r * (TRAMOS_RAYA + 1) + j) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    rayasGeo.setIndex(idx);
  }
  const matRaya = reg(new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, side: DoubleSide, depthWrite: false, fog: false }));
  const rayas = new Mesh(reg(rayasGeo), matRaya);
  rayas.frustumCulled = false;
  rayas.renderOrder = 3;
  agregar(rayas);
  const petaloMenor = new Instancias(reg(geoPetalo()), basico(BLANCO, { fog: false, side: DoubleSide }), CAEN[0] + AIRE + REMOLINO_MAX, basura);
  petaloMenor.malla.renderOrder = 3;
  petaloMenor.malla.userData.petalos = true;
  agregar(petaloMenor.malla);

  /* --------------------------------------------------------------- cada cuadro */
  const mundoAD = (x: number, y: number, dz: number): { X: number; Y: number; Z: number; k: number } => aMundo(g, D, x, y, dz);

  const actualizar = (e: EntradaToborochi, s: number): void => {
    mundo.scale.setScalar(s);
    const { tau, t } = e;
    // Desde «quedan dos» las que siguen en el árbol se alinean con el plano del árbol: la profundidad de cada una sale de su lugar.
    // Nunca del todo: si las dos últimas son vecinas, una sigue delante de la otra.
    const plano = 1 - 0.5 * suave((t - e.tQuedan0) / 1.2);

    /* ------------------------------------------------- el viento en la copa */
    {
      // Todo lo de la copa se corre con la altura, igual que las flores de la gente en el 2D: alcanza con inclinar el grupo.
      const abajo = e.viento * g.copa.ancho * 0.048 * 0.3, porAlto = (e.viento * g.copa.ancho * 0.048 * 0.7) / g.copa.alto;
      copaG.matrix.set(1, porAlto, 0, g.cx + abajo - porAlto * pieCopa, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      troncoG.matrix.set(1, abajo / pieCopa, 0, g.cx, 0, 1, 0, 0, 0, 0, 1, zT, 0, 0, 0, 1);
      copaG.matrixWorldNeedsUpdate = troncoG.matrixWorldNeedsUpdate = true;
      // Cuando quedan dos, la copa baja de tono, entera y para las dos por igual: así se las encuentra.
      // En el silencio se apaga con todo lo demás, y con el golpe la luz del tronco la enciende por dentro.
      const apaga = (1 - 0.3 * suave((t - e.tQuedan0) / 1.4)) * (1 - PENUMBRA * e.apaga), prende = fiestaEn(tau).copa;
      matRacimo.color.setRGB(lerp(apaga, LUZ_COPA[0], prende), lerp(apaga, LUZ_COPA[1], prende), lerp(apaga, LUZ_COPA[2], prende));
      matAdorno.color.copy(matRacimo.color);
      for (const [m, c] of seApagan) m.color.copy(c).multiplyScalar(1 - PENUMBRA * e.apaga);
      // La luz de adentro del tronco: late despacio, y más viva cuanto más arriba llegó.
      subida.offset.y = 0.5 - lerp(-0.1, 1.08, e.luz);
      matTronco.emissiveIntensity = e.luz > 0.002 ? (0.95 + 0.55 * e.luz + 0.35 * e.apaga) * (1 + 0.06 * Math.sin(t * 2.2)) : 0;
      matRamas.emissiveIntensity = 0.75 * prende;
      adornos.usar(cuantosAdornos());
      const justo = motor.ajustes.nivel === "baja" || motor.ajustes.nivel === "minima";
      for (const [malla, todas] of deFondo) malla.count = Math.round(todas * (justo ? 0.28 : 1));
      // La alfombra crece con la gente que baja, a la par de la luz del tronco.
      const lleno = c01(e.luz / 0.44), abre = 0.72 + 0.28 * lleno;
      alfombra.scale.set(abre, 1, abre);
      petalosTendidos.count = Math.round(TENDIDOS * (justo ? 0.2 : 1) * (0.45 + 0.55 * lleno));
      bordeTronco.visible = !justo;
    }

    /* ------------------------------------------------------------- las flores */
    petalos.usar(n);
    estambres.usar(n);
    contornos.usar(n);
    gente.cuadro(e, (i) => (capas.get(`${(e.flores[i] as { u: number }).u}|${(e.flores[i] as { v: number }).v}`) ?? 0) * plano, (i, flor) => {
      const f = e.flores[i];
      if (!f || !flor) {
        for (const x of [petalos, estambres, contornos]) x.ponerMatriz(i, cero);
        return;
      }
      const brilla = f.brillo > 0.02, sombra = i === e.elige || brilla ? 0 : e.apaga;
      const k10 = Math.round(f.brillo * 10) * 32 + Math.round(sombra * 24);
      if (clave[i] !== k10) {
        clave[i] = k10;
        const queda = 1 - PENUMBRA * sombra;
        petalos.malla.setColorAt(i, colorTmp.setHex(mezcla(rosaDe(i), 0xffdf7a, 0.75 * c01(f.brillo))).multiplyScalar(1.1 * queda));
        estambres.malla.setColorAt(i, colorTmp.setScalar(queda));
        contornos.malla.setColorAt(i, colorTmp.setHex(brilla ? oro : ROSA_BORDE).multiplyScalar(queda));
        for (const x of [petalos, estambres, contornos]) if (x.malla.instanceColor) x.malla.instanceColor.needsUpdate = true;
      }
      petalos.ponerMatriz(i, flor);
      estambres.ponerMatriz(i, flor);
      // La flor de sombrero va sin contorno.
      contornos.ponerMatriz(i, f.solto >= 0 && f.suelo ? cero : mP.multiplyMatrices(flor, brilla ? locBordeOro : locBorde));
    });
    // Cuando alguien se suelta su lugar no se cierra: queda su aro vacío, que de lejos dice cuántos faltan. Todos son del mismo color.
    let hay = 0;
    for (const f of e.flores) if (f && f.solto >= 0) ponerHueco(hay++, f, plano);
    (huecos.malla.material as MeshBasicMaterial).color.setHex(HUECO_DE).multiplyScalar(1 - PENUMBRA * e.apaga);
    huecos.usar(hay);
    for (const x of [petalos, estambres, contornos, huecos]) x.fin();

    /* ----------------------------------------------------------------- el colibrí */
    const cb = e.colibri;
    if (cb.visible) {
      const M = mundoAD(cb.x, cb.y, 0);
      // Vuela siempre delante de la copa, y su rama está al lado del tronco.
      const z = lerp(Math.max(cb.prof, -0.45) * g.r, zRamita, cb.posado), ojo = motor.camara.position;
      // En su rama, quien baja en paracaídas le pasaba por delante y lo tapaba. Se lo trae más cerca por la línea de la mirada, y más
      // chico en la misma medida: se ve en el mismo lugar y del mismo tamaño, delante de quien baja.
      const q = porLaMirada([ojo.x / s, ojo.y / s, ojo.z / s], [M.X, M.Y, z], gente.adelante());
      ave.poner(cb, t, q.X, q.Y, q.Z, q.mide);
    } else ave.grupo.visible = false;

    /* ------------------------------------------------------------------ la fiesta */
    const meceX = (y: number): number => e.viento * g.copa.ancho * 0.048 * (0.3 + (0.7 * (y - pieCopa)) / g.copa.alto);
    fiesta.cuadro(e, { luz: e.luz, meceX, quien: (i) => gente.caja(i) });

    /* ------------------------------------------------- el viento y el remolino */
    {
      const w = e.viento;
      matRaya.opacity = 0.4 * w;
      // Una brisa no deja rayas en el cielo: solo una ráfaga. Los pétalos se los lleva igual.
      const sopla = w > 0.04 && e.frente > -1;
      rayas.visible = sopla && w > 0.2 && motor.ajustes.nivel !== "baja" && motor.ajustes.nivel !== "minima";
      yPos.fill(0);
      if (rayas.visible) {
        const fr = e.frente;
        const j = e.olaJ;
        for (let m = 0; m < RAYAS; m++) {
          const y = g.top + (g.suelo - g.top) * (0.05 + 0.85 * hash(m, 31 + j));
          const ini = hash(m, 32 + j) * 0.6;
          const u = c01((fr + 0.2 - ini) / 0.9);
          if (u <= 0 || u >= 1) continue;
          // Una curva suave que termina en un rulo, como en un dibujo: se afina en las dos puntas.
          const x0 = lerp(-g.w * 0.12, g.w * 1.08, u), largo = g.w * (0.13 + 0.1 * hash(m, 33)), R = (11 + 9 * hash(m, 35)) * g.k, vuelta = m % 3 ? 1 : -1;
          const zr = 3 * DZ + hash(m, 34) * DZ, ancho = Math.max(1.5, 2 * g.k) * 1.25, y0 = y + Math.sin(u * 6 + m) * 6 * g.k;
          const en = (sq: number): [number, number] => {
            const c = sq / 0.56;
            if (c <= 1) return [x0 - largo * (1 - c), y0 - Math.sin(c * Math.PI * 1.5) * 5 * g.k * (1 - c)];
            const v = (sq - 0.56) / 0.44, an = v * Math.PI * 2 * 1.2, rr = R * (1 - 0.72 * v);
            return [x0 + Math.sin(an) * rr, y0 - vuelta * (R - Math.cos(an) * rr)];
          };
          for (let q = 0; q <= TRAMOS_RAYA; q++) {
            const sq = q / TRAMOS_RAYA, [x, yy] = en(sq), [xa, ya] = en(Math.min(1, sq + 0.01)), [xb, yb] = en(Math.max(0, sq - 0.01));
            const tx = xa - xb, ty = ya - yb, l = Math.hypot(tx, ty) || 1, fino = ancho * Math.min(1, sq * 6, (1 - sq) * 5 + 0.12), k = (m * (TRAMOS_RAYA + 1) + q) * 6;
            yPos[k] = x - (ty / l) * fino;
            yPos[k + 1] = g.suelo - yy - (tx / l) * fino;
            yPos[k + 2] = zr;
            yPos[k + 3] = x + (ty / l) * fino;
            yPos[k + 4] = g.suelo - yy + (tx / l) * fino;
            yPos[k + 5] = zr;
          }
        }
      }
      rayasGeo.attributes.position!.needsUpdate = true;
      // Los pétalos: los que caen de a poco todo el tiempo, los que se lleva el viento y los que suben con el golpe.
      let np = 0;
      const caen = Math.round(lerp(CAEN[1], CAEN[0], c01((motor.ajustes.particulas - 0.25) / 0.75)));
      const altoCopa = pieCopa + g.copa.alto * 0.8, tPet = Math.max(3.4 * g.k, g.copa.ancho * 0.0095);
      for (let m = 0; m < caen; m++) {
        const dura = 7 + 5 * hash(m, 91), vuelta = t / dura + hash(m, 92), u = vuelta % 1, cual = Math.floor(vuelta);
        const sale = (hash(m, 93 + (cual % 97)) - 0.5) * g.copa.ancho * 0.94;
        const y = altoCopa * (1 - u) * (0.5 + 0.5 * hash(m, 94)) + 1;
        const x = g.cx + sale + Math.sin(u * 11 + m) * 9 * g.k + u * 16 * g.k;
        // Delante del tronco y de las flores de la gente, o bien atrás de todo: nunca en el medio de una.
        const z = Math.abs(sale) < W3 * 1.3 || m % 3 ? DZ + g.r * (0.6 + 1.2 * hash(m, 95)) : zT - W3 * (1.2 + hash(m, 96));
        const crece = Math.min(1, u * 8, (1 - u) * 14);
        petalo(np++, x, y, z, tPet * crece, tPet * crece, u * 9 + m * 1.7, m % 3 === 1 ? 0xffc4dc : 0xff93c1);
      }
      if (sopla) {
        const fr = e.frente;
        // Un remolino que cruza la copa con el frente: cada pétalo va dando vueltas alrededor de él.
        const van = Math.round(AIRE * (motor.ajustes.nivel === "baja" || motor.ajustes.nivel === "minima" ? 0.2 : 1));
        for (let m = 0; m < van; m++) {
          const u = c01((fr + 0.2 - hash(m, 41) * 0.55) / 0.95);
          if (u <= 0 || u >= 1) continue;
          const an = u * 11 + 6.28 * hash(m, 44), rr = g.copa.alto * (0.1 + 0.3 * hash(m, 45)) * (0.5 + 0.5 * u);
          const x = lerp(g.w * 0.06, g.w * 1.06, u) + Math.cos(an) * rr;
          const y = g.copa.base - g.copa.alto * (0.1 + 0.75 * hash(m, 42)) + Math.sin(an) * rr * 0.6 + u * g.copa.alto * 0.2;
          petalo(np++, x, Math.max(2, g.suelo - y), DZ + g.r * (1.4 + 1.6 * hash(m, 43)) + Math.sin(an) * g.r, tPet * 1.15, tPet * 1.15, u * 10 + m, m % 4 ? 0xff97c6 : 0xffc9de);
        }
      }
      // Al soltarse, un estallido de pétalos donde estaba su flor, y otro más chico donde pisa. En un equipo justo, con la mitad.
      const cadaUna = motor.ajustes.nivel === "baja" || motor.ajustes.nivel === "minima" ? 5 : ESTALLA;
      if (tau < 0) for (let i = 0; i < n; i++) {
        const f = e.flores[i];
        if (!f || f.solto < 0) continue;
        const pisa = f.suelo && f.hace < 0.5, u = pisa ? f.hace / 0.5 : f.solto / 0.6;
        if (u >= 1) continue;
        const Q = mundoAD(pisa ? f.px : f.ox, pisa ? f.py : f.oy, 0), cuantos = pisa ? Math.ceil(cadaUna / 2) : cadaUna;
        for (let m = 0; m < cuantos && np < CAEN[0] + AIRE + REMOLINO_MAX; m++) {
          const an = 6.28 * (m + hash(i * 13 + m, 56)) / cuantos, lejos = g.r * (0.5 + 1.7 * Math.sqrt(u)) * (0.7 + 0.5 * hash(i * 13 + m, 57)), mide = g.r * 0.26 * (1 - 0.7 * u * u);
          petalo(np++, Q.X + Math.cos(an) * lejos + e.viento * g.r * u, Math.max(2, Q.Y + Math.sin(an) * lejos * (pisa ? 0.35 : 0.9) + (pisa ? 0.3 : 0.2 - 1.1 * u * u) * g.r), 4 * g.r + 0.3 * lejos, mide, mide, an + u * 5, m % 3 ? 0xff6fb0 : 0xffffff);
        }
      }
      if (tau >= 0 && tau < 3.2 && e.ganador >= 0) {
        const q = e.flores[e.ganador];
        if (q) {
          let m = 0;
          for (let i = 0; i < n && m < REMOLINO_MAX; i++) {
            const f = e.flores[i];
            if (!f || !f.suelo) continue;
            const u = suave((tau - 0.1 - 0.5 * hashDe(i, 51)) / 2.2);
            const idx = m++;
            if (u <= 0 || u >= 1) continue;
            const an = hashDe(i, 52) * 6.28 + u * (5 + 3 * hashDe(i, 53));
            const rd = (1 - u) * g.w * 0.12 * hashDe(i, 54) + g.r * 1.2 * u;
            const x = lerp(f.x, q.x, u) + Math.cos(an) * rd;
            const y = lerp(f.y, q.y, u) - Math.sin(u * Math.PI) * g.copa.alto * 0.25 + Math.sin(an) * rd * 0.5;
            if (Math.hypot(x - q.x, y - q.y) < g.r * 1.5) continue;
            const Mf = mundoAD(f.x, f.y, 0);
            const Z = lerp(Mf.Z, 0, u) + Math.sin(an) * rd * 0.6;
            if (np >= CAEN[0] + AIRE + REMOLINO_MAX) break;
            petalo(np++, x, Math.max(2, g.suelo - y), Z, Math.max(2, g.r * 0.22), Math.max(1.4, g.r * 0.15), an * 2, idx % 3 ? 0xff97c6 : 0xffd36a);
          }
        }
      }
      petaloMenor.usar(np);
      petaloMenor.fin();
    }
  };

  // Quien gana sube a la tarima con su flor de sombrero, de oro. Hay una para cada quien que puede subir, y se arman con el mundo, iguales
  // para cualquiera: todas son la misma forma con la misma pintura.
  const oroPuro = reg(new MeshLambertMaterial({ color: 0xffd76a, vertexColors: true, side: DoubleSide, emissive: 0x7a4a00, emissiveIntensity: 0.35 })), delContorno = basico(oro, { side: FrontSide });
  const sombreros = Array.from({ length: Math.min(n, FLORES_DE_ORO) }, () => {
    const flor = new Group();
    for (const [geo, mat] of [[florGeo, oroPuro], [estambres.malla.geometry, estambres.malla.material], [contornos.malla.geometry, delContorno]] as [BufferGeometry, Material][]) flor.add(new Mesh(geo, mat));
    flor.position.set(0, DE_SOMBRERO.y, DE_SOMBRERO.z);
    flor.rotation.x = DE_SOMBRERO.giro;
    flor.scale.setScalar(DE_SOMBRERO.radio);
    (flor.children[2] as Mesh).position.z = -0.05;
    const cosa = new Group();
    cosa.add(flor);
    return cosa;
  });
  const guardados = new Group();
  guardados.visible = false;
  guardados.add(...sombreros);
  agregar(guardados);
  /** La fiesta es al frente de la ronda, con el árbol encendido atrás. */
  const deFiesta = (): MundoDeFiesta => {
    const s = mundo.scale.x, { alto, z } = tarimaDeUno(g, n);
    const enEscena = (i: number): LugarDeFiesta | null => {
      const q = gente.donde(i);
      return q && { x: q.x * s, y: q.y * s, z: q.z * s, giro: q.giro, alto: q.alto * s };
    };
    return {
      lugar: { x: g.cx * s, y: 0, z: z * s, giro: 0, alto: alto * s },
      obsequio: (k) => (sombreros[k] ? { cosa: sombreros[k] as Group, donde: "cabeza" } : null),
      gente: { donde: enEscena, sacar: (i) => gente.sacar(i), yaDeOro: (i) => gente.deOro(i) },
    };
  };

  // Un pétalo suelto (el que se lleva el viento, el que sube en el remolino): chato, a (x, altura, z).
  const petalo = (i: number, x: number, y: number, z: number, rx: number, ry: number, giro: number, color: number): void => {
    const d = O;
    d.position.set(x, y, z);
    d.rotation.set(giro * 0.4, giro, giro * 0.7);
    d.scale.set(rx, Math.min(rx, ry), ry);
    d.updateMatrix();
    petaloMenor.ponerMatriz(i, d.matrix, color);
  };

  /* ----------------------------------------------------------- lo que ve la pantalla */
  const pantallaDe = (id: number): PantallaFlor | null => {
    const c = gente.caja(id), s = mundo.scale.x;
    return c && motor.pantalla([c.x * s, c.arriba * s, c.z * s], [c.x * s, c.abajo * s, c.z * s]);
  };

  // Los programas de la placa se compilan ahora, con todo prendido (el colibrí y el viento recién salen a mitad del show y compilarlos ahí se ve como un tirón).
  {
    const viaAve = ave.grupo.visible, viaRayas = rayas.visible;
    ave.grupo.visible = true;
    rayas.visible = true;
    compilarYa(motor, o.caja);
    ave.grupo.visible = viaAve;
    rayas.visible = viaRayas;
  }

  return {
    w: e0.w,
    h: e0.h,
    n,
    actualizar,
    pantallaDe,
    fiesta: deFiesta,
    todas: () => [petalos.malla, estambres.malla, contornos.malla, ...gente.mallas()],
    retratar(i) {
      const c = gente.caja(i), suyo = gente.piezaDe(i), s = mundo.scale.x;
      // Con mucha gente no todos llevan muñeco. La flor sola no dice de quién es: ahí va su retrato quieto.
      if (!c || !suyo) return null;
      const x = c.x * s, z = c.z * s, medio = ((c.arriba + c.abajo) / 2) * s, { cara } = suyo;
      return {
        piezas: [...[contornos, petalos, estambres].map((q) => ({ de: q.malla, desde: i, cuantas: 1 })), ...suyo.piezas],
        mira: [x, medio, z], cara: [cara.x, cara.y, cara.z], alto: Math.max(2.9 * g.r, 1.08 * (c.arriba - c.abajo)) * s, lado: -0.22, sube: 0.04,
      };
    },
    sacar: (i) => gente.sacar(i),
    soltar() {
      motor.escena.remove(mundo);
      basura.vaciar();
    },
  };
}

export const montaje = definir3D(fabrica);

/** Con la lista cerrada y antes del sorteo: va armando a la gente de a poco, para que el juego no arranque trabado. */
export const preparar3D = (nombres: readonly string[]): void => prepararPersonas(nombres, (claves) => prepararGente(claves, nivelInicial3D(entornoDelEquipo3D()).nivel));

/** Lo que `registro.ts` busca: el Toborochi con el 3D debajo. */
export const lanzador3D = async (): Promise<Lanzador> => {
  const m = await import("../pixi/toborochi");
  return m.toborochiPixi3D(montaje);
};
