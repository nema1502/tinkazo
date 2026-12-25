import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshLambertMaterial, Points, Quaternion, ShaderMaterial, Vector3,
} from "three";
import { anuncioDeDiana, coloresCanica, RADIO_MANO, RADIO_VIDRIO, vidrioDePersona } from "../pixi/bolillas-arte";
import { MANO_LARGA, RODADO_CASI, RODAR_ENTRA, TIZA_DE, andarCasi, type Datos, type Mapeo, type Pun } from "../pixi/bolillas-plan";
import { golpesDePremios } from "../pixi/kit/golpes";
import { armarGente, clavesDelSalar, detalleDeLaRonda, gradasQueSeVen, type GenteDelSalar } from "./bolillas-3d-gente";
import { alCostado, POCOS } from "./fiesta/costados";
import { A_TODAS, crearMira, SALTO, dondeQueda, esParada, horaDelSol, luzDe, puestoDeGanar, suave, vitralesDe, type Hora, type Mancha, type P3, type Pant, type Puesto, type Toma } from "./bolillas-3d-mira";
import { K, armarSalar, esFina, type Salar } from "./bolillas-3d-salar";
import { armarVidrios, type Tres, type Vidrios } from "./bolillas-3d-vidrio";
import { CABEZA_DE, PIES_DE, VUELVE, altoDelBloque, armarCoreografia, porElCostado, type Coreografia, type Vuelo } from "./bolillas-3d-vuelos";
import { perfil } from "./camara";
import { hash } from "./ids";
import type { ConFiesta } from "./fiesta";
import type { Distancia } from "./gente/gente";
import { compilarYa, definir3D } from "./motor";
import type { EntradaBase, Fabrica3D, Lanzador, Montaje3D, Vista3D } from "./tipos";

/**
 * Bolillas en 3D: el último sol, en el Salar de Uyuni.
 *
 * Cada canica guarda un color. Por turnos, una saca a otra del círculo de tiza: la que sale rebota y vuelve a la mano de su dueño, que la
 * levanta, y su color se abre en la sal como un vitral, que queda hasta el final. El sol baja. La última atrapa el último rayo y pinta
 * el Salar entero.
 *
 * El plan (`pixi/bolillas-plan.ts`) decide todo y esta vista lo dibuja: cada cuadro es función de la hora. Dónde están la cámara y la
 * gente lo dice `bolillas-3d-mira.ts`; por dónde vuela cada canica, `bolillas-3d-vuelos.ts`; qué hace cada persona,
 * `bolillas-3d-gente.ts`; el lugar, `bolillas-3d-salar.ts`, y el vidrio, `bolillas-3d-vidrio.ts`.
 *
 * Se registra solo (`registro.ts` busca todo `*-3d.ts` que exporte `lanzador3D`) y se enchufa por `bolillasPixi3D`.
 */

/** Lo que el juego le pasa en cada cuadro. */
export interface EntradaBolillas extends EntradaBase {
  /** El plan de la ronda, o null mientras no esté. */
  plan: Datos | null;
  /** Cómo cae el círculo en la escena de PixiJS. Esta vista tiene su propia cámara y no lo usa: queda para quien la mida. */
  mapeo: Mapeo;
  /** La lista, en su orden: de cada nombre sale su personaje. */
  nombres: readonly string[];
  /** Los segundos reales desde el golpe del último lugar, y 0 antes. */
  tr: number;
  /** Lo que queda libre entre la barra de arriba y el relator. */
  top: number;
  bottom: number;
  /** Hasta dónde baja el cartel de quien gana (`Pant.cartel`). */
  cartel?: number;
  /** La cámara de la largada, que está quieta. En el show no va. */
  toma?: Toma;
}

/** Los colores de uno de los doce vidrios, y los de la canica de alguien. */
const vidrio = (cual: number): Tres => {
  const c = coloresCanica(cual);
  return [c.base, c.llama, c.llama2];
};
const vidrioDe = (d: Datos, persona: number): Tres => vidrio(vidrioDePersona(d, persona));

/** Lo que giró una canica hasta este segundo: cada empuje suma lo suyo y ninguna vuelve de golpe a como estaba. */
export function giroDe(d: Datos, slot: number, t: number, sale: Quaternion): Quaternion {
  const eje = new Vector3(), q = new Quaternion();
  const gira = (x: number, y: number, z: number, cuanto: number): void => void sale.premultiply(q.setFromAxisAngle(eje.set(x, y, z).normalize(), cuanto));
  sale.setFromAxisAngle(eje.set(hash(slot, 91) - 0.5, hash(slot, 92) - 0.5, hash(slot, 93) - 0.5).normalize(), 6.28 * hash(slot, 94));
  const rueda = (a: Pun, b: Pun, f: number): void => {
    const dx = b.x - a.x, dz = b.y - a.y, l = Math.hypot(dx, dz);
    if (l > 1e-6 && f > 0) gira(dz, 0, -dx, (l * Math.min(1, f)) / RADIO_VIDRIO);
  };
  const en = d.entradas[slot];
  // En el aire da una vuelta entera, así llega como salió.
  if (en && t > en.t && t < en.t + RODAR_ENTRA) gira(1, 0.3, 0, (6.2832 * (t - en.t)) / RODAR_ENTRA);
  for (const x of d.tiros) {
    if (x.mio === slot && t >= x.tMano) rueda(x.choque, x.empuje.hasta, x.t > x.tMano ? suave((t - x.tMano) / (x.t - x.tMano)) : 1);
    if (x.slot === slot && t >= x.t) {
      rueda(x.empuje.donde, x.salida.tiza, (t - x.t) / Math.max(1e-6, x.salida.vuelo));
      gira(1, 0.4, 0.2, 6.2832 * Math.min(1, Math.max(0, (t - x.t - x.salida.vuelo) / VUELVE)));
    }
  }
  if (slot === d.casi.slot && t >= d.casi.t) {
    const { desde, titila } = d.casi, llega = d.casi.t + RODADO_CASI;
    rueda(desde, titila, andarCasi((t - d.casi.t) / RODADO_CASI));
    // El titileo sobre la tiza: un vaivén que muere en cero justo con el golpe.
    const u = (t - llega) / Math.max(0.1, d.duracion - llega);
    if (u > 0 && u < 1) gira(titila.y, 0, -titila.x, 0.3 * Math.sin(Math.PI * u) * Math.sin(u * 17));
  }
  return sale;
}

/** Dónde queda en la sal la canica de alguien que gana, hasta que la levanta. */
const dondeEspera = (d: Datos, persona: number): Pun => {
  const s = d.canicas.indexOf(persona);
  return s === d.casi.slot ? d.casi.titila : dondeQueda(d, s);
};

/**
 * El último sol. Cuando se mete, la penumbra entra por los costados y se cierra (`pozo`) hasta dejar un solo rayo, quieto, encima de la
 * canica que queda. Con varios premios se cierra sobre el círculo entero, que no dice cuál es cuál, y el rayo cae en cada una con su golpe.
 */
export function ultimoSol(d: Datos, { t, tr }: Hora): { rayo: { x: number; z: number; fuerza: number; ancho: number }; pozo: { x: number; z: number; r: number; fuerza: number } } {
  const desde = horaDelSol(d), m = d.ganadores.length, golpes = golpesDePremios(m, d.n).en, u = suave((t - desde) / Math.max(0.2, (d.duracion - desde) * 0.86));
  const nada = { rayo: { x: 0, z: 0, fuerza: 0, ancho: 0.2 }, pozo: { x: 0, z: 0, r: 60, fuerza: 0 } };
  if (!(t > desde) || !m) return nada;
  const primero = golpes[0] as number, abre = suave((tr - primero) / 0.5);
  if (m === 1) {
    const q = dondeEspera(d, d.ganadores[0] as number);
    return { rayo: { x: q.x, z: q.y, fuerza: suave((u - 0.45) / 0.5) * (1 - suave((tr - 0.3) / 0.8)), ancho: 0.2 }, pozo: { x: q.x, z: q.y, r: 4.5 * (1 - u) ** 2 + 0.24, fuerza: suave(u * 3) * (1 - abre) } };
  }
  // A quién le toca: el último lugar cuyo golpe ya cae. El rayo llega un instante antes, cuando ya no queda nada que adivinar.
  let rayo = nada.rayo;
  for (let lugar = Math.min(3, m) - 1; lugar >= 0; lugar--) {
    const g = golpes[lugar] as number, sigue = lugar > 0 ? (golpes[lugar - 1] as number) : g + 0.5;
    if (t < d.duracion || tr < g) break;
    const q = dondeEspera(d, d.ganadores[lugar] as number);
    rayo = { x: q.x, z: q.y, fuerza: suave((tr - g) / 0.12) * (1 - suave((tr - sigue + 0.2) / 0.3)), ancho: 0.2 };
  }
  return { rayo, pozo: { x: 0, z: 0, r: 4.5 * (1 - u) ** 2 + 1.12, fuerza: suave(u * 3) * (1 - abre) } };
}

const ARRIBA = new Vector3(0, 1, 0);
const mezcla = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** Cuántas canicas de tirar puede haber a la vista: las de todos los que quedan en el último turno. */
const DE_TIRAR = 12;

interface Escena {
  d: Datos;
  c: Coreografia;
  /** Dónde pinta su vitral cada quien de la ronda. */
  manchas: readonly Mancha[];
  g: GenteDelSalar;
  v: Vidrios;
  mira: (h: Hora) => Toma;
  /** Con qué pantalla se hizo la cámara. */
  pantalla: string;
  parada: boolean;
  /** Lo que se toca y levanta sal: cuándo, dónde y con cuánta fuerza. `real`, en segundos desde el golpe. */
  polvos: readonly { t: number; x: number; z: number; f: number; real?: boolean }[];
  /** Los bloques a esa hora: los que se hunden, los que salen y los que se corren, y el color de cada uno cuando le toca. */
  gradas(t: number, tr: number): void;
  /** La pantalla se giró: la misma gente, los mismos bloques y las mismas canicas, a sus otros lugares. */
  girar(parada: boolean): void;
  soltar(): void;
}

/** La vista, sobre un motor. `montaje` es lo que usa el juego: esta suelta la arman las pruebas, con un motor sin placa. */
export const fabrica: Fabrica3D<EntradaBolillas> = (motor, o) => {
  const B = motor.basura, mundo = new Group();
  mundo.scale.setScalar(K);
  motor.escena.add(mundo);
  let salar: Salar | null = null;
  let esc: Escena | null = null;
  /** Los programas de la placa se arman en el primer cuadro, que sale con la tarjeta puesta: el último rayo también. */
  let preparado = false;

  // Los bloques de sal: uno por asiento de la ronda y uno por lugar de las gradas.
  const bloque = B.add(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), deSal = B.add(new MeshLambertMaterial({ color: 0xffffff }));
  // El polvo de sal de cada golpe y los cristales que flotan.
  const GRANOS = 340, polvo = B.add(new BufferGeometry());
  const deGranos = new BufferAttribute(new Float32Array(GRANOS * 3), 3).setUsage(DynamicDrawUsage), tonos = new BufferAttribute(new Float32Array(GRANOS * 4), 4).setUsage(DynamicDrawUsage), uPantalla = { value: 1000 };
  polvo.setAttribute("position", deGranos);
  polvo.setAttribute("tono", tonos);
  const granos = new Points(polvo, B.add(new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uPantalla },
    vertexShader: "attribute vec4 tono; uniform float uPantalla; varying vec4 vT; void main() { vT = tono; vec4 p = modelViewMatrix * vec4( position, 1. ); gl_Position = projectionMatrix * p; gl_PointSize = max( 1.5, .11 * uPantalla * projectionMatrix[ 1 ][ 1 ] / - p.z ); }",
    fragmentShader: "varying vec4 vT; void main() { float a = vT.a * smoothstep( 1., .3, length( gl_PointCoord - .5 ) * 2. ); if ( a < .01 ) discard; gl_FragColor = vec4( vT.rgb, a );\n#include <colorspace_fragment>\n}",
  })));
  granos.frustumCulled = false;
  granos.renderOrder = 7;
  mundo.add(granos);

  const armarBloques = (d: Datos, c: Coreografia, seVe: (persona: number) => boolean): { malla: InstancedMesh; pintar(t: number, tr: number): void; mudar(c: Coreografia): void } => {
    const cuantos = c.ronda.length + c.gradas.length, malla = new InstancedMesh(bloque, deSal, Math.max(1, cuantos)), m = new Matrix4(), giro = new Quaternion(), tono = new Color(), pos = new Vector3(), escala = new Vector3();
    malla.count = cuantos;
    for (let i = 0; i < cuantos; i++) malla.setColorAt(i, tono.setHex(0xf6edf0).multiplyScalar(0.86 + 0.14 * hash(i, 402)));
    const caja = (i: number, q: Puesto, mira: number, ancho: number, alto: number, fondo: number): void =>
      malla.setMatrixAt(i, m.compose(pos.set(q.x, 0, q.z), giro.setFromAxisAngle(ARRIBA, mira), alto > 0.001 ? escala.set(ancho * (0.97 + 0.06 * hash(i, 401)), alto, fondo) : escala.setScalar(0)));
    let bajaron = -1, abierta = 0;
    /** Los bloques de la ronda salen de la sal cuando bajan las doce, los que ellas dejan se hunden, y los de quienes miran van con ellos. */
    const acomodar = (t: number, tr = 0): void => {
      const k = c.bajaron(t), abre = c.seAbrio(tr);
      if (k === bajaron && abre === abierta) return;
      [bajaron, abierta] = [k, abre];
      c.ronda.map((_, i) => c.enRondaAbierta(i, tr)).forEach((q, i) => caja(i, q, q.giro, 0.46 * q.alto, (q.y + altoDelBloque(q)) * k, 0.36 * q.alto));
      c.gradas.forEach((_, i) => {
        const q = c.enGradas(i, t, 0, tr), junta = d.n <= A_TODAS ? k : 0;
        caja(c.ronda.length + i, q, Math.atan2(-q.x, -q.z), 0.64 * q.alto, !seVe(i) ? 0 : c.enLaRonda.includes(i) ? q.y * (1 - k) : q.y, 0.42 + (0.7 * q.alto - 0.42) * junta);
      });
      malla.instanceMatrix.needsUpdate = true;
    };
    acomodar(0);
    malla.castShadow = malla.receiveShadow = true;
    malla.frustumCulled = false;
    mundo.add(malla);
    // Cada uno pinta su bloque cuando levanta su canica: la sal toma el color de su vidrio, y ahí queda.
    const pinta = d.oleadas.flatMap((x) => x.gente.map((i) => ({ i, t: x.t + 0.35 + 0.18 * (1 + Math.sin((c.gradas[i] as Puesto).x * 1.3)) }))), suyo = new Color(), sal = new Color();
    let antes = -1;
    return {
      malla,
      mudar(otra) {
        c = otra;
        bajaron = -1;
      },
      pintar(t, tr) {
        acomodar(t, tr);
        const hechos = pinta.reduce((a, x) => a + Math.round(20 * suave((t - x.t) / 0.45)), 0);
        if (hechos === antes) return;
        antes = hechos;
        for (const x of pinta) {
          const de = c.ronda.length + x.i;
          sal.setHex(0xf6edf0).multiplyScalar(0.86 + 0.14 * hash(de, 402));
          malla.setColorAt(de, sal.lerp(suyo.setHex(vidrioDe(d, x.i)[0]), 0.82 * suave((t - x.t) / 0.45)));
        }
        if (malla.instanceColor) malla.instanceColor.needsUpdate = true;
      },
    };
  };

  const sacadas = new Set<number>();
  /** Con cuánto detalle va la ronda en esta pantalla y con lo que aguanta el aparato ahora. */
  const detalle = (d: Datos, mira: Escena["mira"], p: Pant): Distancia => detalleDeLaRonda(motor.ajustes.nivel, p, mira({ t: Number.isFinite(d.duracion) ? d.duracion : 0, tr: 9 }));
  const deLaPantalla = (p: Pant): string => [p.w, p.h, p.k, p.top, p.bottom, p.cartel].join(" ");

  const armar = (d: Datos, nombres: readonly string[], p: Pant): Escena => {
    // Las dos coreografías, la de la pantalla parada y la de la acostada, antes de que corra el reloj: si alguien gira el celular en el
    // medio del juego, la gente se acomoda en el lugar y no hay nada que armar otra vez.
    const parada = esParada(p), van = [armarCoreografia(d, false), armarCoreografia(d, true)] as const, c = van[parada ? 1 : 0], mira = crearMira(d, p), nivel = motor.ajustes.nivel, fina = esFina(nivel);
    const S = (salar ??= armarSalar(motor, o.tema, mundo));
    S.orientar(parada);
    const g = armarGente(d, c, clavesDelSalar(nombres, d.n), parada, { ronda: detalle(d, mira, p), gradas: d.n > 40 || !fina ? "muylejos" : "lejos", cambia: fina, cuantas: gradasQueSeVen(nivel) });
    mundo.add(...g.mallas);
    for (const quien of sacadas) g.sacar(quien);
    // Lugar para todo lo que puede haber en la sal a la vez, también para la sombra de cada quien si el aparato deja las de verdad en el medio.
    const v = armarVidrios(B, mundo, S, d.n + DE_TIRAR, 44 + c.ronda.length, fina);
    for (let i = 0; i < d.n; i++) v.pintar(i, vidrioDe(d, i));
    const claro = coloresCanica(-1);
    for (let i = 0; i < DE_TIRAR; i++) v.pintar(d.n + i, [claro.base, claro.llama, claro.llama2]);
    d.ganadores.slice(0, 3).forEach((quien, i) => S.pintar(i, vidrioDe(d, quien)));
    const { malla: bloques, pintar: gradas, mudar } = armarBloques(d, c, (i) => g.seVe(i) || c.enLaRonda.includes(i)), golpes = golpesDePremios(d.ganadores.length, d.n).en;
    const polvos = (girada: boolean): Escena["polvos"] => [
      ...d.entradas.map((e, s) => ({ t: e.t + RODAR_ENTRA, x: d.posiciones[s]?.x ?? 0, z: d.posiciones[s]?.y ?? 0, f: 0.4 })),
      ...d.tiros.flatMap((x) => [
        { t: x.tMano - 0.12, x: x.choque.x, z: x.choque.y, f: 0.5 },
        { t: x.t, x: x.impacto.x, z: x.impacto.y, f: 1 },
        { t: x.t + x.salida.vuelo, x: x.salida.tiza.x, z: x.salida.tiza.y, f: 0.8 },
      ]),
      ...d.ganadores.map((_, i) => {
        const q = puestoDeGanar(i, d.ganadores.length, girada);
        return { t: (golpes[i] as number) + SALTO - 0.03, x: q.x, z: q.z, f: 1.7, real: true };
      }),
    ];
    return {
      d, c, manchas: vitralesDe(c.ronda, parada), g, v, mira, polvos: polvos(parada), gradas, parada, pantalla: deLaPantalla(p),
      girar(girada) {
        const otra = van[girada ? 1 : 0];
        Object.assign(this, { c: otra, manchas: vitralesDe(otra.ronda, girada), polvos: polvos(girada), parada: girada });
        S.orientar(girada);
        g.mudar(otra, girada);
        mudar(otra);
      },
      soltar() {
        g.destruir();
        v.soltar();
        bloques.removeFromParent();
        bloques.dispose();
      },
    };
  };

  const m = new Matrix4(), q1 = new Quaternion(), punto = new Vector3(), color = new Color();
  /** Dónde quedó cada canica en el último cuadro, para los nombres. */
  const puestas = new Map<number, { p: P3; r: number }>();
  let vista: Hora = { t: 0, tr: 0 };
  /** Desde que empieza la fiesta, la última hora que contó el juego: cuando su escena en 2D cierra, el Salar sigue desde ahí. */
  let enFiesta: Hora | null = null;

  // Si el aparato baja de nivel en el medio del juego, se simplifica lo que ya está: no se vuelve a armar nada, y no se saca a nadie.
  motor.alCambiarNivel((a) => {
    if (esFina(a.nivel)) return;
    esc?.g.aliviar();
    esc?.v.aliviar();
  });

  /** Las canicas, lo que dejan en la sal y lo que cada persona tiene en la mano. */
  const ponerCanicas = (e: Escena, h: Hora, S: Salar, luz: ReturnType<typeof luzDe>, pasado: (lugar: number) => number, vuelos: readonly Vuelo[], prende: (i: number) => number, parada: boolean): void => {
    const { d, c, g, v } = e, giroSol = Math.atan2(-S.haciaElSol.x, -S.haciaElSol.z), dx = Math.sin(giroSol), dz = Math.cos(giroSol);
    const enMano = (quien: number, cual: "manos" | "habil" | "otra" | "cabeza", sube = 0): P3 => {
      punto.setFromMatrixPosition(g.mano(quien, cual, m));
      return [punto.x, punto.y + sube, punto.z];
    };
    /** Donde la tiene quien la levanta: en el puño en alto, y al bajarla, entre las dos manos. */
    const enPuno = (quien: number, r: number, recupera: boolean): P3 => {
      const juntas = enMano(quien, "manos", r * 0.55);
      if (!recupera) return juntas;
      const puno = enMano(quien, "habil"), dos = enMano(quien, "otra"), alza = suave((puno[1] - dos[1]) / 0.1);
      return mezcla(juntas, [puno[0], puno[1] + r * 0.95, puno[2]], alza);
    };
    /** La sombra de color de una canica: en la sal, corrida del lado contrario al sol, más larga cuanto más baja. */
    const manchita = (p3: P3, r: number, colores: Tres): void => {
      const sube = Math.max(0, p3[1] - r), largo = r * (2.5 + 2 * luz.baja), lejos = largo * 0.36 + sube * 0.9;
      v.enLaSal(0, p3[0] + dx * lejos, p3[2] + dz * lejos, r * 2.3, largo, giroSol, (1 - suave(sube / 0.5)) * 0.95, colores);
    };
    puestas.clear();
    d.canicas.forEach((quien, s) => {
      const vuelo = vuelos[s] as Vuelo, lugar = d.ganadores.indexOf(quien), pasa = pasado(lugar), en = d.entradas[s], sale = d.tiros.find((x) => x.slot === s);
      const grande = lugar >= 0 && pasa > 0 ? 1 + 0.6 * suave(pasa / 0.5) * puestoDeGanar(lugar, d.ganadores.length, parada).alto : 1, r = RADIO_VIDRIO * grande;
      const recupera = (sale !== undefined && h.t >= sale.t) || pasa > 0;
      // En el puño, arriba de los dedos. Contra el pecho, entre las dos manos.
      const manos = (): P3 => enPuno(quien, r, recupera);
      // De la mano al aire y del aire a la mano, sin saltos: la mano es donde la dejó la postura de este cuadro.
      let donde = vuelo.p;
      if (vuelo.donde === "mano") {
        donde = manos();
        if (en && h.t < en.t && h.t > en.t - 0.5) donde = mezcla(donde, enMano(quien, "habil"), suave((h.t - en.t + 0.5) / 0.25));
      } else if (vuelo.donde === "aire") {
        if (en && h.t < en.t + RODAR_ENTRA) donde = mezcla(enMano(quien, "habil"), vuelo.p, suave((h.t - en.t) / 0.14));
        else if (sale && h.t >= sale.t) donde = mezcla(vuelo.p, manos(), suave(((h.t - sale.t - sale.salida.vuelo) / VUELVE - 0.55) / 0.45));
        else if (pasa > 0) donde = mezcla(vuelo.p, manos(), suave((pasa / SALTO - 0.45) / 0.55));
      }
      if (sacadas.has(quien)) return v.sacar(quien);
      if (pasa > 0) donde = porElCostado(donde, enMano(quien, "cabeza"), enMano(quien, "habil"), g.donde(quien, h).alto, r);
      v.poner(quien, donde, r, giroDe(d, s, h.t, q1), prende(quien), lugar >= 0 ? suave(pasa / 0.3) : 0);
      puestas.set(s, { p: donde, r });
      if (donde[1] < 0.7) manchita(donde, r, vidrioDe(d, quien));
    });
    // Quienes no llegan al círculo tienen la suya en la mano todo el juego.
    if (c.gradas.length) for (let i = 0; i < d.n; i++) if (sacadas.has(i)) v.sacar(i);
    else if (g.seVe(i) && !d.canicas.includes(i)) v.poner(i, enPuno(i, 0.062, true), 0.062, giroDe(d, i % 12, 0, q1), prende(i));
    const manos = c.deMano(h.t), tiro = d.tiros.find((y) => h.t < y.tMano + 0.8);
    for (let i = 0; i < DE_TIRAR; i++) {
      const x = manos[i];
      if (!x) {
        v.sacar(d.n + i);
        continue;
      }
      const suya = enMano(x.quien, "habil"), larga = tiro ? tiro.tMano - MANO_LARGA : 0;
      const donde = !x.vuela || !tiro ? suya : mezcla(x.p, suya, Math.max(1 - suave((h.t - larga) / 0.12), suave((h.t - tiro.tMano - 0.32) / 0.18)));
      v.poner(d.n + i, donde, RADIO_MANO * x.crece, q1.setFromAxisAngle(ARRIBA, h.t * 3), 0.2);
      if (donde[1] < 0.6) manchita(donde, RADIO_MANO * x.crece, [0xe7d9c4, 0xffffff, 0xc9d6e4]);
    }
    // El vitral de cada una que volvió, delante de su dueño: queda hasta el final.
    for (const x of d.tiros) {
      const u = Math.min(1, (h.t - x.t - x.salida.vuelo - VUELVE + 0.08) / 0.4);
      if (u <= 0) continue;
      // Con el golpe crecen y brillan todos a la vez, encima del grande: son los colores de quienes jugaron.
      const { x: ax, z: az, r: mide } = e.manchas[c.enLaRonda.indexOf(x.diana)] as Mancha, r = mide * (1 + 0.5 * Math.sin(Math.PI * u) * (1 - u)) * (1 - (1 - u) ** 3) * (1 + 0.3 * suave((luz.golpe - 0.2) / 0.8));
      v.enLaSal(1, ax, az, 2 * r, 2 * r, 0.3, 1, vidrioDe(d, x.diana));
    }
    // A cuál le van a pegar: un aro de tiza que late, menos en el último tiro.
    const digo = anuncioDeDiana(d, h.t);
    if (digo) {
      const mide = 4.6 * RADIO_VIDRIO * (1 + 0.16 * digo.pulso);
      v.enLaSal(3, digo.tiro.impacto.x, digo.tiro.impacto.y, mide, mide, 0, 0.45 + 0.55 * digo.pulso, [0xe0338f, 0, 0]);
    }
    // Sin mapa de sombras, un óvalo debajo de cada uno de la ronda. También en lo más justo: cuesta nada, y sin él la gente flota.
    // Quien ya se fue a la tarima o a las gradas se lleva el suyo.
    if (motor.ajustes.sombras !== "mapa") for (const q of c.ronda.flatMap((_, i) => (sacadas.has(c.enLaRonda[i] as number) ? [] : [c.enRondaAbierta(i, h.tr)]))) if (q.y < 0.1) v.enLaSal(2, q.x + dx * q.alto * 0.4, q.z + dz * q.alto * 0.4, q.alto * 0.6, q.alto * (1 + luz.baja), giroSol, 0.8);
  };

  const ponerGranos = (e: Escena, h: Hora, hayGolpe: boolean): void => {
    let n = 0;
    const grano = (x: number, y: number, z: number, luce: number, tinte: number): void => {
      if (n >= GRANOS) return;
      deGranos.setXYZ(n, x, y, z);
      color.setHex(tinte);
      tonos.setXYZW(n++, color.r, color.g, color.b, luce);
    };
    for (const [i, x] of e.polvos.entries()) {
      const edad = (x.real ? (hayGolpe ? h.tr : -1) : h.t) - x.t;
      if (edad < 0 || edad > 0.55) continue;
      for (let j = 0; j < 12; j++) {
        const a = 6.283 * hash(i * 31 + j, 411), va = (0.25 + 0.5 * hash(i * 31 + j, 412)) * x.f, sube = (0.4 + 0.64 * hash(i * 31 + j, 413)) * x.f;
        grano(x.x + Math.cos(a) * va * edad, Math.max(0.004, 0.02 + sube * edad - 2.4 * edad * edad), x.z + Math.sin(a) * va * edad * 0.8, 1, 0xffffff);
      }
    }
    // Del golpe en adelante sube polvo de sal, del color que acaba de pintar cada quien que ganó.
    const desde = golpesDePremios(e.d.ganadores.length, e.d.n).en;
    if (hayGolpe) e.d.ganadores.slice(0, 3).forEach((quien, lugar) => {
      const pasa = h.tr - (desde[lugar] as number), de = dondeEspera(e.d, quien), tonosSuyos = vidrioDe(e.d, quien);
      if (pasa < 0) return;
      for (let j = 0; j < Math.round((lugar ? 24 : 64) * Math.max(0.3, motor.ajustes.particulas)); j++) {
        const a = 6.283 * hash(j, 431 + lugar), lejos = (lugar ? 0.2 + hash(j, 434) : 0.4 + 3.4 * hash(j, 434)), sale = 0.05 + 0.16 * lejos + 0.5 * hash(j, 435), vida = pasa - sale;
        if (vida < 0) continue;
        const u = (vida * (0.12 + 0.1 * hash(j, 436)) + 0.3 * (1 - Math.exp(-3 * vida))) % 1.5, x = de.x + Math.cos(a) * lejos + 0.06 * Math.sin(vida * 1.3 + j), z = de.y + Math.sin(a) * lejos;
        grano(x, 0.02 + u, z, 0.95 * suave(vida * 4) * (1 - suave((u - 1) / 0.5)), tonosSuyos[j % 3] as number);
      }
    });
    // Cristales de sal que flotan y se prenden al pasar por la luz.
    const flotan = Math.round(110 * motor.ajustes.particulas);
    for (let i = 0; i < flotan; i++) {
      const x = ((hash(i, 421) + h.t * 0.006 * (0.5 + hash(i, 424))) % 1) * 6 - 3, y = 0.08 + 1.4 * hash(i, 423) + 0.05 * Math.sin(h.t * 0.6 + i);
      grano(x, y, 1.6 - 5 * hash(i, 422), 0.12 + 0.75 * Math.max(0, Math.sin(h.t * (0.7 + hash(i, 425)) + i * 1.7)) ** 3, i % 3 ? 0xffe9c4 : 0xffd0e4);
    }
    uPantalla.value = motor.tamano().h * motor.ajustes.pixelRatio;
    polvo.setDrawRange(0, n);
    deGranos.needsUpdate = tonos.needsUpdate = true;
  };

  const laVista: Vista3D<EntradaBolillas> & ConFiesta = {
    conSuGente: true,
    gradasConVarios: true,
    /**
     * La fiesta, sin cambiar de lugar: quien ganó, adelante del círculo y con su canica en la mano, y atrás el Salar pintado hasta el
     * horizonte y la gente con las suyas en alto.
     */
    fiesta({ ganadores, retrato }) {
      if (!esc) return null;
      const { d, g, v, parada } = esc, alto = 1.05 * K, ahora = vista, adelante = puestoDeGanar(0, d.ganadores.length, parada).z + 0.33;
      enFiesta = { ...vista };
      const { w, h } = motor.tamano(), otros = d.n > POCOS ? [] : Array.from({ length: d.n }, (_, i) => i).filter((i) => !ganadores.includes(i) && g.seVe(i));
      g.apartar(alCostado(otros.map((persona) => ({ persona, x: g.donde(persona, ahora).x, z: g.donde(persona, ahora).z })), ganadores.length, { delante: adelante, alto: 1.05, aspecto: w / Math.max(1, h) }), ahora.tr);
      return {
        lugar: { x: 0, y: 0, z: adelante * K, giro: 0, alto },
        // Con tan pocos atrás, si la cámara girara los volvería a tapar. Y en una pantalla parada entran justos: girando, los de un costado se iban.
        ...(otros.length || retrato ? { vuelta: 0.04 } : {}),
        // La suya, aunque haya ganado otro premio. De quien ya no está en la lista no se sabe cuál era: va una por puesto.
        obsequio: (k, persona = -1) => ({ cosa: v.suelta(persona < 0 ? vidrio(k) : vidrioDe(d, persona), 6.4), donde: "habil", yaLoTiene: true }),
        gente: {
          donde(persona) {
            if (!g.seVe(persona)) return null;
            const q = g.donde(persona, ahora);
            return { x: q.x * K, y: q.y * K, z: q.z * K, giro: q.giro, alto: q.alto * K };
          },
          sacar(persona) {
            sacadas.add(persona);
            g.sacar(persona);
          },
        },
      };
    },

    frame(e) {
      motor.cuadro(e, perfil(), (_mapa, pose) => {
        const d = e.plan;
        if (!d) return;
        const p: Pant = { w: e.w, h: e.h, k: e.u, top: e.top, bottom: e.bottom, cartel: e.cartel }, h: Hora = { t: e.t, tr: e.tr }, parada = esParada(p);
        if (enFiesta) {
          if (h.tr > enFiesta.tr) enFiesta = { ...h };
          else h.tr = enFiesta.tr + Math.max(0, h.t - enFiesta.t);
        }
        vista = h;
        // Dónde va cada quien depende de si la pantalla está parada: si se gira, se mudan. Si solo cambió de tamaño, se acomoda la cámara y nada más.
        if (!esc || esc.d !== d) {
          // La nueva antes de soltar la vieja: así los moldes de la gente no se hacen otra vez.
          const vieja = esc;
          esc = armar(d, e.nombres, p);
          vieja?.soltar();
        } else if (esc.pantalla !== deLaPantalla(p)) {
          if (esc.parada !== parada) esc.girar(parada);
          esc.mira = crearMira(d, p);
          esc.pantalla = deLaPantalla(p);
          esc.g.detallar(detalle(d, esc.mira, p));
        }
        const { c, g, v } = esc, S = salar as Salar;

        // La cámara es la suya, con el horizonte siempre derecho.
        const toma = e.toma ?? esc.mira(h);
        Object.assign(pose, { pos: toma.pos.map((x) => x * K), mira: toma.mira.map((x) => x * K), fov: toma.fov, giro: 0 });
        motor.camara.setViewOffset(p.w, p.h, -toma.cx, -toma.cy, p.w, p.h);

        const luz = luzDe(d, h), golpes = golpesDePremios(d.ganadores.length, d.n).en, hayGolpe = h.t >= d.duracion && d.ganadores.length > 0;
        const pasado = (lugar: number): number => (hayGolpe && lugar >= 0 && lugar < d.ganadores.length ? h.tr - (golpes[lugar] as number) : -1);
        S.cuadro({
          hora: h.t, baja: luz.baja, sombra: luz.sombra, golpe: luz.golpe, ...ultimoSol(d, h),
          vitrales: [0, 1, 2].map((lugar) => {
            const pasa = pasado(lugar);
            if (pasa < 0) return { x: 0, z: 0, r: 0, fuerza: 0 };
            const q = dondeEspera(d, d.ganadores[lugar] as number), u = Math.min(1, pasa / 0.6);
            // El del primero corre hasta el horizonte. Los otros, un círculo cada uno.
            return { x: q.x, z: q.y, r: lugar === 0 ? 0.2 * Math.exp(6.6 * u) : (lugar === 1 ? 1.3 : 0.9) * (1 - (1 - u) ** 3), fuerza: suave(pasa / 0.08) };
          }),
        }, pose);

        // Todos miran la canica que se mueve, y si no hay ninguna, el medio del círculo.
        const vuelos = d.canicas.map((_, s) => c.canica(s, h)), choca = d.tiros.find((x) => h.t > x.tMano && h.t < x.t + 0.3);
        const mira: P3 = c.deMano(h.t).find((x) => x.vuela)?.p ?? vuelos.find((x) => x.donde === "aire")?.p ?? (choca ? [choca.empuje.donde.x, 0.1, choca.empuje.donde.y] : [0, 0.12, 0.2]);
        /** Cuánto sol atraviesa la canica que alguien tiene en la mano: la de quien ya la recuperó, entera. */
        const prende = (persona: number): number => {
          const s = d.canicas.indexOf(persona);
          if (s < 0) return 0.25 + 0.75 * suave((h.t - (d.oleadas.find((x) => x.gente.includes(persona))?.t ?? 1e9) - 0.2) / 0.5);
          const suyo = vuelos[s] as Vuelo, gana = d.ganadores.indexOf(persona);
          if (gana >= 0) return suave(pasado(gana) / 0.2);
          return suyo.donde === "mano" && h.t > (d.entradas[s]?.t ?? 0) + 1 ? suave(suyo.hace / 0.25) : 0;
        };
        g.cuadro(h, mira);
        ponerCanicas(esc, h, S, luz, pasado, vuelos, prende, parada);
        v.fin();

        esc.gradas(h.t, hayGolpe ? h.tr : 0);
        ponerGranos(esc, h, hayGolpe);
        if (!preparado) {
          preparado = true;
          compilarYa(motor, o.caja);
        }
      });
    },

    pantallaDe(id) {
      if (!esc) return null;
      const { d, c, g } = esc, { w, h } = motor.tamano();
      if (id >= CABEZA_DE) {
        const q = g.donde(id - CABEZA_DE, vista);
        return motor.pantalla([q.x * K, (q.y + q.alto) * K, q.z * K], [q.x * K, q.y * K, q.z * K]);
      }
      if (id >= PIES_DE) {
        const lugar = d.ganadores.indexOf(d.canicas[id - PIES_DE] as number), sube = lugar >= 0 && vista.t >= d.duracion && vista.tr >= (golpesDePremios(d.ganadores.length, d.n).en[lugar] as number);
        const q = sube ? puestoDeGanar(lugar, d.ganadores.length, w < h) : c.puestoDe(id - PIES_DE), s = motor.proyectar(q.x * K, q.y * K, (q.z + 0.12) * K);
        return s && { x: s.x, y: s.y, alto: 0 };
      }
      // Desde `TIZA_DE`, la canica que salió: su nombre va con ella hasta la mano de su dueño.
      const a = puestas.get(id >= TIZA_DE ? id - TIZA_DE : id), s = a && motor.proyectar(a.p[0] * K, a.p[1] * K, a.p[2] * K);
      if (!a || !s) return null;
      const de = motor.camara.position, lejos = Math.hypot(de.x - a.p[0] * K, de.y - a.p[1] * K, de.z - a.p[2] * K);
      const r = (a.r * K * h) / 2 / Math.tan((motor.camara.fov * Math.PI) / 360) / Math.max(0.1, lejos);
      return { x: s.x, y: s.y - r, alto: 2 * r };
    },

    destruir() {
      esc?.soltar();
      esc = null;
      motor.camara.clearViewOffset();
      motor.escena.remove(mundo);
    },
  };
  return laVista;
};

export const montaje = definir3D(fabrica);

/** Lo que `registro.ts` busca: el módulo se registra solo por llamarse `bolillas-3d.ts` y exportar esto. */
export const lanzador3D = async (): Promise<Lanzador> => {
  const m = await import("../pixi/bolillas");
  return m.bolillasPixi3D(montaje as Montaje3D<EntradaBolillas>);
};
