import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, ShaderMaterial, Vector3, type Group, type PerspectiveCamera, type Texture,
} from "three";
import { ciudad, OLA, tinc, type HorasDelFinal } from "../pixi/wheel-historia";
import { T_LOCK } from "../pixi/wheel-beats";
import { PAREJA_DESDE, cuantoSeJunta, luzDeCadaUna, luzDeFlecha } from "../pixi/wheel-luz";
import { ALTO, crearGente as crearSala, posar, type Distancia, type Gente as Sala, type Pose } from "./gente/gente";
import { hash } from "./ids";
import { Basura } from "./motor";
import type { Nivel3D } from "./calidad";
import { prendido } from "./wheel-3d-ola";
import type { Lugar, Tribuna } from "./wheel-3d-plano";
import type { Punto } from "./wheel-3d-taller";
import { clavesDeLasLineas } from "../../quien-es-quien";

/**
 * La gente de la lista en las gradas de la ruleta, y la luz que la visita. Cada una es su muñeco de vinilo, con un foquito en la baranda
 * del color de su gajo. La luz sale del farol de la flecha y cae sobre quien tiene la flecha encima: alza el puño, y cuando la luz sigue
 * de largo aplaude a quien viene. Todos la siguen con la cabeza.
 *
 * Quién tiene la luz sale solo de por dónde va la rueda (`wheel-luz.ts`). Quién gana llega recién con la rueda trabada: esa persona agarra
 * su foquito, le da un tinkazo y se le prende en las manos.
 */

/** Alguien con premio, desde que la rueda se trabó: quién es y cuándo es su tinkazo. */
export interface ConPremio {
  persona: number;
  tinkazo: number;
}

export interface CuadroDeGente {
  t: number;
  /** Por dónde va la rueda, en gajos, cuánto anduvo desde que arrancó y a cuántos gajos por segundo real. */
  s: number;
  recorrido: number;
  real: number;
  /** Todavía no frenó: la luz es pareja, aunque arranque despacio. */
  pareja: boolean;
  segs: number;
  /** Dónde está el farol de cada flecha y a cuántos gajos de la primera señala. */
  flechas: readonly { farol: Punto; corre: number }[];
  /** Cuántos gajos tiene que andar la rueda para visitar a cada unidad. */
  visita: readonly number[];
  horas: HorasDelFinal;
  /** Cuánta ciudad está prendida, y cuánto dura el apagón de la traba. */
  prendida: number;
  apagon: number;
  ganan: readonly ConPremio[] | null;
  /** Quienes ya ganaron antes de este show: van de dorado, y la luz les pasa a media fuerza. */
  yaGanaron: ReadonlySet<number>;
  /** El color del gajo de cada unidad. */
  color(unidad: number): number;
  /** La escena en reposo de la herramienta: todo prendido y nadie espera nada. */
  enPaz?: boolean;
  /** Dónde están los ojos de la cámara, en radios. */
  ojo: Punto;
  /** Cuánto mide un radio de la rueda en la escena. */
  k: number;
  camara: PerspectiveCamera;
  altoDelLienzo: number;
}

export interface Gente {
  readonly lugares: readonly Lugar[];
  /** Dónde está la cabeza de la persona, en radios, y la altura de sus pies. Null si no se la ve. */
  cabeza(persona: number): { x: number; y: number; z: number; pie: number; alto: number } | null;
  /** Deja de dibujar a quien ganó, con su foquito: desde el golpe lo lleva la fiesta (`fiesta.ts`). */
  sacar(persona: number): void;
  mover(c: CuadroDeGente): void;
  soltar(): void;
}

const liso = (p: number): number => {
  const q = Math.max(0, Math.min(1, p));
  return q * q * (3 - 2 * q);
};
const mod = (a: number, m: number): number => ((a % m) + m) % m;

const BLANCO = new Color(0xfff2d8);

/** Lo menos que se ve de cada una con la feria apagada: a oscuras, pero con la cara a la vista. */
const SE_LE_VE_LA_CARA = 0.55;

/** Cuántas veces por segundo cambia de postura cada una: en los equipos justos, menos. */
const POSTURAS: Readonly<Record<Nivel3D, number>> = { alta: Infinity, media: 30, baja: 12, minima: 6 };

/** El haz: un cuadro largo que siempre muestra la cara, angosto en el farol y ancho en la persona, con los bordes blandos. Pasa por delante de todo, así se sigue entero. Diez son una llamada. */
function armarHaces(B: Basura, max: number): { malla: Mesh; poner(i: number, de: Punto, a: Punto, w0: number, w1: number, luz: number): void; fin(n: number): void } {
  const g = B.add(new InstancedBufferGeometry());
  g.setAttribute("position", new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const de = new InstancedBufferAttribute(new Float32Array(max * 3), 3), a = new InstancedBufferAttribute(new Float32Array(max * 3), 3), que = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
  g.setAttribute("aDe", de);
  g.setAttribute("aA", a);
  g.setAttribute("aQue", que);
  g.instanceCount = 0;
  const m = B.add(new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: `attribute vec3 aDe, aA, aQue;
varying vec2 vP;
varying float vLuz;
varying vec3 vDonde;
void main() {
  vDonde = mix( aDe, aA, position.y ) + normalize( vec3( aA.y - aDe.y, aDe.x - aA.x, 0. ) ) * position.x * mix( aQue.x, aQue.y, position.y );
  vP = vec2( position.x * 2., position.y );
  vLuz = aQue.z;
  vec3 p0 = ( modelViewMatrix * vec4( aDe, 1. ) ).xyz, p1 = ( modelViewMatrix * vec4( aA, 1. ) ).xyz, p = mix( p0, p1, position.y );
  float e = length( modelViewMatrix[ 0 ].xyz );
  p += normalize( cross( p1 - p0, p ) ) * position.x * mix( aQue.x, aQue.y, position.y ) * e;
  gl_Position = projectionMatrix * vec4( p, 1. );
}`,
    fragmentShader: `varying vec2 vP;
varying float vLuz;
varying vec3 vDonde;
void main() {
  float borde = 1. - abs( vP.x ), nucleo = smoothstep( 0., 1., borde );
  float largo = mix( .3, .15, smoothstep( 0., .45, vP.y ) ) * smoothstep( 1., .8, vP.y ) * smoothstep( 0., .06, vP.y );
  // Sobre la rueda apenas se insinúa: los nombres se leen igual.
  largo *= mix( vDonde.z < .1 ? .34 : .7, 1., smoothstep( .97, 1.06, length( vDonde.xy ) ) );
  gl_FragColor = vec4( vec3( 1., .86, .5 ) * nucleo * largo * vLuz, 1. );
  #include <colorspace_fragment>
}`,
  }));
  const malla = new Mesh(g, m);
  malla.frustumCulled = false;
  malla.renderOrder = 6;
  return {
    malla,
    poner(i, p, q, w0, w1, luz) {
      de.setXYZ(i, ...p);
      a.setXYZ(i, ...q);
      que.setXYZ(i, w0, w1, luz);
    },
    fin(n) {
      g.instanceCount = n;
      de.needsUpdate = a.needsUpdate = que.needsUpdate = true;
    },
  };
}

/** Un foquito de feria: la ampolla y su rosca, con la rosca más oscura en el vértice. Mide uno de radio y apoya en `y = -1,5`. */
export function geoFoquito(detalle = 2): BufferGeometry {
  const bola = new IcosahedronGeometry(1, detalle), p = bola.getAttribute("position"), pos: number[] = [], col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), brillo = 0.8 + 0.32 * Math.pow(Math.max(0, -0.4 * x + 0.6 * y + 0.7 * z), 6);
    pos.push(x, y * 1.12, z);
    col.push(brillo, brillo, brillo);
  }
  bola.dispose();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.2832, b = ((i + 1) / 6) * 6.2832, r = 0.55, q = (ang: number, y: number): number[] => [Math.cos(ang) * r, y, Math.sin(ang) * r];
    pos.push(...q(b, -0.8), ...q(a, -0.8), ...q(a, -1.55), ...q(b, -0.8), ...q(a, -1.55), ...q(b, -1.55));
    for (let k = 0; k < 6; k++) col.push(0.3, 0.26, 0.26);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  return g;
}

/** Con cuánto detalle va alguien que mide `px` en la pantalla. */
const detalle = (px: number): Distancia => (px > 150 ? "cerca" : px > 60 ? "lejos" : "muylejos");

export interface OpcionesDeGente {
  tribuna: Tribuna;
  lugares: readonly Lugar[];
  /** Cuántas unidades tiene la rueda: las personas, o los gajos si cada uno es de un grupo. */
  unidades: number;
  nombres: readonly string[];
  brillo: Texture | null;
  nivel: () => Nivel3D;
  /** Cuántos píxeles mide la gente en la pantalla. */
  pixeles: number;
}

export function crearGente(grupo: Group, o: OpcionesDeGente): Gente {
  const B = new Basura(), { paradas, vallas } = o.tribuna, n = Math.min(paradas.length, o.lugares.length), claves = clavesDeLasLineas(o.nombres);
  const alto = paradas[0]?.alto ?? 1, escala = alto / ALTO, unidades = Math.max(1, o.unidades);
  const suya = (persona: number) => claves[persona] ?? claves.find((k) => k !== null) ?? "";
  const nivel0 = o.nivel(), justo = nivel0 === "baja" || nivel0 === "minima";
  const nueva = (cuales: readonly number[], distancia: Distancia, cambia: boolean): Sala => {
    const s = B.add(crearSala(cuales.map((p) => suya(p) as never), { distancia, cambia }));
    s.malla.castShadow = false;
    grupo.add(s.malla);
    return s;
  };
  const sala = nueva(o.lugares.slice(0, n).map((l) => l.persona), justo ? "muylejos" : detalle(o.pixeles), !justo);
  /** Quien gana y no entraba en las gradas: su muñeco se arma recién con la rueda trabada, en el lugar de su gajo. */
  const suplentes = new Map<number, { sala: Sala; lugar: number }>();
  const lugarDe = new Map(o.lugares.slice(0, n).map((l, i) => [l.persona, i] as const));
  const primeroDe = new Map<number, number>();
  o.lugares.slice(0, n).forEach((l, i) => void (primeroDe.has(l.unidad) || primeroDe.set(l.unidad, i)));
  const deLaUnidad: number[][] = Array.from({ length: unidades }, () => []);
  o.lugares.slice(0, n).forEach((l, i) => deLaUnidad[l.unidad]?.push(i));

  /** Dónde apoya el foquito de cada una: en su baranda, corrido a un costado para no taparle nada. */
  const rFoco = 0.05 * alto, baranda = paradas.slice(0, n).map((p) => {
    const v = vallas.find((q) => q.z > p.z && q.z - p.z < 0.3 * alto && p.x >= q.x0 && p.x <= q.x1);
    return { y: v ? v.y + v.alto : p.y + 0.3 * alto, z: v ? v.z : p.z + 0.2 * alto };
  });
  const enLaBaranda = paradas.slice(0, n).map((p, i): Punto => [p.x + 0.13 * alto * (p.x < 0 ? 1 : -1), baranda[i]!.y + rFoco * 1.6, baranda[i]!.z]);
  const instancias = (g: BufferGeometry, m: MeshBasicMaterial, max: number, orden = 0): InstancedMesh => {
    const im = new InstancedMesh(B.add(g), B.add(m), Math.max(1, max));
    im.count = max;
    im.frustumCulled = false;
    im.renderOrder = orden;
    B.add({ dispose: () => im.dispose() });
    grupo.add(im);
    return im;
  };
  const focos = instancias(geoFoquito(justo ? 1 : 2), new MeshBasicMaterial({ vertexColors: true, fog: false }), n);
  // El resplandor de cada foquito y la mancha de luz en el piso de quien la tiene, en una sola llamada.
  const luces = instancias(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: o.brillo, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, side: DoubleSide }), 2 * n, 5);
  const redonda = new PlaneGeometry(1, 1);
  redonda.rotateX(-Math.PI / 2);
  const sombras = instancias(redonda, new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, fog: false, map: o.brillo }), n, 1);
  const d = new Object3D(), c = new Color(), m = new Matrix4(), q = new Vector3();
  paradas.slice(0, n).forEach((p, i) => {
    d.position.set(p.x, p.y + 0.008, p.z);
    d.scale.set(0.95 * alto, 1, 0.6 * alto);
    d.updateMatrix();
    sombras.setMatrixAt(i, d.matrix);
  });
  const haces = armarHaces(B, 12);
  grupo.add(haces.malla);
  /** Dónde está parada cada una ahora: quien gana se sube a su baranda. */
  const ahi = paradas.slice(0, n).map((p): Punto => [p.x, p.y, p.z]);
  const tick = new Int32Array(n).fill(-1);
  /** Los lugares de quienes ya se fueron a la fiesta. */
  const sacados = new Set<number>();

  /** El medio de quienes se ven de una unidad, y cuánto ocupan: a donde apunta el haz. */
  const blanco = (unidad: number): { p: Punto; ancho: number } | null => {
    const suyos = deLaUnidad[unidad];
    if (!suyos?.length) return null;
    let x = 0, y = 0, z = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of suyos) {
      const p = paradas[i]!;
      x += p.x; y += p.y; z += p.z;
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    const k = suyos.length;
    return { p: [x / k, y / k + 0.3 * alto, z / k], ancho: alto * 1.05 + Math.max(x1 - x0, y1 - y0) };
  };

  const mover = (f: CuadroDeGente): void => {
    const { t } = f, j = f.enPaz || f.pareja ? 0 : cuantoSeJunta(f.real);
    const unidadDe = (g: number): number => mod(g, unidades);
    const luz = f.enPaz ? [] : luzDeCadaUna({ flechas: f.flechas.map((x) => f.s + x.corre), segs: f.segs, unidades, unidadDe, real: f.pareja ? PAREJA_DESDE : f.real });
    const trabada = t >= T_LOCK && !f.enPaz, ganan = trabada ? (f.ganan ?? []) : [];
    // En un equipo que da, cambia en cada cuadro.
    const hz = POSTURAS[o.nivel()], ahora = Number.isFinite(hz) ? Math.floor(t * hz) : null;
    // Antes de girar esperan. A toda velocidad alientan. Cuando frena, contienen el aliento y siguen la luz.
    const euforia = f.enPaz ? 0 : liso((f.real - 5) / 7);
    const encendida = (i: number): number => (f.enPaz ? 1 : prendido(f.prendida, 0.03 + 0.05 * hash(i, 641)));

    // A dónde miran todos: al farol, y con la luz junta, a quien la tiene.
    const flecha = f.flechas[0], farol: Punto = flecha?.farol ?? [0, 1.2, 0.2];
    let mira: Punto = [0, 0.9, 0.3];
    const l0 = luzDeFlecha(f.s, f.segs), aca = blanco(unidadDe(l0.gajo)), otro = l0.alOtro > 0 ? blanco(unidadDe(l0.otro)) : null;
    if (aca && !f.enPaz) {
      const k = liso(j * 1.4), con = otro ? l0.alOtro : 0;
      const en = (e: 0 | 1 | 2): number => (aca.p[e] * (1 - con) + (otro ? otro.p[e] * con : 0));
      mira = [mira[0] * (1 - k) + en(0) * k, mira[1] * (1 - k) + (en(1) + 0.45 * alto) * k, mira[2] * (1 - k) + (en(2) + 0.35 * alto) * k];
    }

    // Quién gana, desde que la rueda se trabó. Si no entraba en las gradas, toma el lugar de su gajo.
    const premioDe = new Map<number, ConPremio>();
    for (const g of ganan) {
      let i = lugarDe.get(g.persona);
      if (i === undefined) {
        let sup = suplentes.get(g.persona);
        if (!sup) {
          const lugar = primeroDe.get(unidadDeLaPersona(g.persona)) ?? 0;
          sup = { sala: nueva([g.persona], justo ? "lejos" : "cerca", false), lugar };
          suplentes.set(g.persona, sup);
        }
        i = sup.lugar;
      }
      premioDe.set(i, g);
    }
    for (const [persona, s] of suplentes) s.sala.malla.visible = ganan.some((g) => g.persona === persona);

    for (let i = 0; i < n; i++) {
      const p = paradas[i]!, { persona, unidad } = o.lugares[i]!, premio = premioDe.get(i), dorada = f.yaGanaron.has(persona);
      const sup = premio && lugarDe.get(premio.persona) === undefined ? suplentes.get(premio.persona)?.sala : undefined;
      const quien = sup ?? sala, k = sup ? 0 : i;
      const suLuz = (luz[unidad] ?? 0) * (dorada ? 0.5 : 1), visita = f.enPaz ? 1 : liso((f.recorrido - (f.visita[unidad] ?? 0)) / 0.5 + (f.recorrido > 0 ? 0.5 : 0));
      const enOla = encendida(i), golpe = premio ? premio.tinkazo + OLA : Infinity;
      // Lo que falta para que la luz le llegue o lo que hace que se fue, en gajos: menos de uno es que la tiene.
      const hace = mod(f.s - unidad, unidades), falta = unidades - hace;
      const cambia = ahora === null || ahora !== tick[i] || !!premio;
      const sube = !trabada && j > 0.5 && falta < 0.3 ? 0.045 * liso((0.3 - falta) / 0.3) * j : 0;
      if (sup) sala.poner(i, 0, -90, 0, 0, escala);
      // Quien gana se sube a su baranda: que se la vea entera, por encima de la fila de adelante.
      const trepa = premio ? liso((t - T_LOCK) / 0.26) : 0, enBaranda = baranda[i]!;
      // Al adelantarse no se corre en la pantalla: si estaba en la punta, no se sale.
      const px = p.x * (1 - ((enBaranda.z - p.z) / Math.max(1, f.ojo[2] - p.z)) * trepa), py = p.y + (enBaranda.y - p.y) * trepa + 0.1 * alto * Math.sin(Math.PI * trepa), pz = p.z + (enBaranda.z - p.z) * trepa;
      ahi[i] = [px, py, pz];
      quien.poner(k, px, py, pz, p.mira * (1 - trepa), escala * (1 + sube));
      if (cambia) {
        tick[i] = ahora ?? -1;
        const tp = t + 0.37 * hash(i, 642);
        let pose: Pose = "quieto", desde: Pose | undefined, avanza = 1, aQuien: Punto = mira, atento = 0.5;
        if (premio) {
          // Agarra su foquito con las dos manos, y con el golpe lo levanta.
          if (t >= golpe) [pose, desde, avanza] = ["gana", "sostiene", (t - golpe) / 0.24];
          else [pose, desde, avanza] = ["sostiene", "alienta", (t - T_LOCK) / 0.24];
          aQuien = f.ojo;
          atento = t >= golpe ? 0.5 : 0.15;
        } else if (trabada) {
          const primero = Math.min(...ganan.map((g) => g.tinkazo + OLA), f.horas.corona) + 0.16 * hash(i, 643);
          if (t >= primero) [pose, desde, avanza] = ["festeja", "aplaude", (t - primero) / 0.3];
          else [pose, desde, avanza] = ["aplaude", "quieto", (t - (primero - OLA) - 0.1) / 0.35];
        } else if (j > 0.35 && hace < 1) {
          // Le toca: alza el puño, y mira el farol.
          [pose, desde, avanza] = ["alienta", "quieto", liso(hace / 0.16) * (dorada ? 0.4 : 1) * liso((j - 0.35) * 2.2)];
          aQuien = farol;
          atento = 0.4;
        } else if (j > 0.6 && hace < 1.3) [pose, desde, avanza] = ["aplaude", "alienta", (hace - 1) / 0.3];
        else if (j > 0.6 && hace < 2.6) [pose, desde, avanza] = ["quieto", "aplaude", (hace - 1.3) / 1.3];
        else if (euforia > 0) [pose, desde, avanza] = ["alienta", "quieto", liso(euforia * 1.7 - 0.7 * hash(i, 644))];
        else if (f.enPaz && hash(Math.floor(t / 3.2 + 3 * hash(i, 645)) * 97 + i, 646) < 0.22) [pose, desde, avanza] = ["saluda", "quieto", Math.sin(Math.PI * ((t / 3.2 + 3 * hash(i, 645)) % 1)) * 2.4];
        posar(quien, pose, tp, k, { ...(desde ? { desde, k: Math.max(0, Math.min(1, avanza)) } : {}), mira: aQuien, atento });
        // El haz le da de arriba y de adelante. Con el tinkazo, la luz sale de sus manos.
        const enManos = premio ? tinc(t, premio.tinkazo) : 0, junta = j * Math.max(0, (suLuz - 0.2) / 0.8);
        if (premio && t >= premio.tinkazo) quien.alumbrar(k, 1.15 * enManos * (1 - 0.55 * enOla));
        else quien.alumbrar(k, (premio ? 0.85 : Math.max(1.25 * junta, 1.15 * (1 - j) * suLuz * visita * (1 - f.apagon))) * (1 - enOla), [px + (farol[0] - px) * 0.12, py + 1.35 * alto, pz + 0.62 * alto]);
        const claridad = premio ? Math.max(0.68, enOla) : SE_LE_VE_LA_CARA + (1 - SE_LE_VE_LA_CARA) * Math.max(enOla, suLuz * visita * (1 - f.apagon));
        quien.oscurecer(k, 1 - claridad);
        if (dorada) quien.ganar(k);
        if (premio) quien.ganar(k, t >= golpe);
      }

      // Su foquito: se le prende con la primera visita y queda prendido. Con la rueda trabada se apagan todos hasta la ola.
      const visible = premio ? tinc(t, premio.tinkazo) : Math.max(enOla, visita * (1 - f.apagon));
      const lugar = enLaBaranda[i]!, sostenido = premio ? liso((t - T_LOCK) / 0.24) : 0;
      let fx = lugar[0], fy = lugar[1], fz = lugar[2], r = rFoco * (1 + 0.5 * j * Math.max(0, suLuz - 0.4) * (1 - f.apagon));
      if (premio && sostenido > 0) {
        quien.fin();
        q.setFromMatrixPosition(quien.agarre(k, "manos", m));
        fx += (q.x - fx) * sostenido; fy += (q.y + rFoco * 2.6 * sostenido - fy) * sostenido; fz += (q.z - fz) * sostenido;
        r *= 1 + 0.55 * sostenido;
      }
      d.rotation.set(0, 0, 0);
      d.position.set(fx, fy, fz);
      d.scale.setScalar(r);
      d.updateMatrix();
      focos.setMatrixAt(i, d.matrix);
      const tinte = f.color(unidad);
      c.setHex(premio ? 0xffb63e : tinte).lerp(BLANCO, (premio ? 0.1 : 0.22) * visible).multiplyScalar(0.16 + 0.96 * visible);
      focos.setColorAt(i, c);
      d.scale.setScalar(r * (premio && t >= premio.tinkazo ? 11 : 8));
      d.position.z += r;
      d.updateMatrix();
      luces.setMatrixAt(i, d.matrix);
      luces.setColorAt(i, c.setHex(premio ? 0xffb347 : tinte).multiplyScalar((premio ? 0.62 : 0.5) * visible));
      // La mancha de luz a sus pies.
      const mancha = justo || f.enPaz ? 0 : j * Math.max(0, suLuz - 0.1) * (premio ? 1 : 1 - f.apagon) * (1 - 0.7 * enOla);
      d.rotation.set(-Math.PI / 2, 0, 0);
      d.position.set(p.x, p.y + 0.014, p.z + 0.04 * alto);
      d.scale.set(1.5 * alto, 1.05 * alto, 1);
      d.updateMatrix();
      luces.setMatrixAt(n + i, d.matrix);
      luces.setColorAt(n + i, c.setHex(0xffd98a).multiplyScalar(0.6 * mancha));
    }

    for (const i of sacados) {
      const s = premioDe.get(i), sup = s && lugarDe.get(s.persona) === undefined ? suplentes.get(s.persona)?.sala : undefined;
      if (sup) sup.poner(0, 0, -90, 0, 0, escala);
      else sala.poner(i, 0, -90, 0, 0, escala);
      m.makeScale(0, 0, 0);
      for (const [im, k] of [[focos, i], [luces, i], [luces, n + i], [sombras, i]] as const) im.setMatrixAt(k, m);
    }

    // Los haces, uno por flecha: apuntan a quien tiene la luz, y cerca del borde del gajo se van corriendo hacia quien sigue.
    let h = 0;
    // Con muchas flechas los haces se suman donde se cruzan: cada uno da menos, así no queda una mancha blanca.
    const deMuchos = Math.min(1, (2.5 / Math.max(1, f.flechas.length)) ** 2);
    const deLaTraba = trabada ? 1 - Math.min(1, ciudad(t, f.horas) * 1.3) : 1;
    for (const x of f.flechas) {
      if (f.enPaz || h >= 12) break;
      const l = luzDeFlecha(f.s + x.corre, f.segs), a = blanco(unidadDe(l.gajo)), b = l.alOtro > 0 ? blanco(unidadDe(l.otro)) : null;
      if (!a) continue;
      const w = b ? l.alOtro : 0, en = (e: 0 | 1 | 2): number => a.p[e] * (1 - w) + (b ? b.p[e] * w : 0);
      // Trabada la rueda, sigue a quien gana, que se subió a su baranda.
      const gana = deLaUnidad[unidadDe(l.gajo)]?.find((i) => premioDe.has(i)), g = gana === undefined ? undefined : ahi[gana], trepa = g ? liso((t - T_LOCK) / 0.26) : 0;
      const hacia = (e: 0 | 1 | 2, corre: number): number => en(e) + corre + (g ? (g[e] + (e === 1 ? 0.12 * alto : 0) - en(e) - corre) * trepa : 0);
      haces.poner(h++, x.farol, [hacia(0, 0), hacia(1, -0.32 * alto), hacia(2, 0)], 0.09, a.ancho + (1 - j) * 1.6, 0.95 * liso(j * 1.2) * deLaTraba * deMuchos);
    }
    haces.fin(h);
    // Con todo el detalle a quien se ve de cerca, si son pocas y el equipo da. `segun` mide en la escena, y la gente está en radios.
    if (!justo) sala.segun(f.camara, f.altoDelLienzo * f.k * (o.nivel() === "alta" ? 1 : 0.6) * (n > 16 ? 0.7 : 1));
    sala.fin();
    for (const s of suplentes.values()) if (s.sala.malla.visible) s.sala.fin();
    for (const im of [focos, luces, ...(sacados.size ? [sombras] : [])]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  };
  /** El gajo de alguien que no se ve: el de quien está más cerca antes en la lista. */
  const unidadDeLaPersona = (persona: number): number => {
    let u = 0;
    for (const l of o.lugares) if (l.persona <= persona) u = l.unidad;
    return u;
  };
  return {
    lugares: o.lugares,
    cabeza(persona) {
      const i = lugarDe.get(persona) ?? suplentes.get(persona)?.lugar, p = i === undefined ? undefined : ahi[i];
      return p ? { x: p[0], y: p[1] + alto * 1.02, z: p[2], pie: p[1], alto } : null;
    },
    sacar(persona) {
      const i = lugarDe.get(persona) ?? suplentes.get(persona)?.lugar;
      if (i !== undefined) sacados.add(i);
    },
    mover,
    soltar() {
      sala.malla.removeFromParent();
      for (const x of [focos, luces, sombras, haces.malla, ...[...suplentes.values()].map((s) => s.sala.malla)]) x.removeFromParent();
      B.vaciar();
    },
  };
}
