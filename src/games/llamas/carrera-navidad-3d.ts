import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, type Group, InstancedMesh,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, type PerspectiveCamera, Points, PointsMaterial, type Scene, Shape, SphereGeometry, SRGBColorSpace,
} from "three";
import { motionReduced } from "../../state";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ARBOL_3D, LUCES_CALIDAS, LUCES_TRIBUNA, NIEVE_3D, brilloDeLuz, colgado, copos, luzCalida } from "./carrera-navidad";

/**
 * La Navidad de la carrera en 3D (issue 30): el árbol con su estrella entre la pista y la tribuna, pasando la meta, una tira de luces
 * cálidas en el frente de la tribuna y nieve suave detrás de la pista. Lo común con el 2D está en `carrera-navidad.ts`.
 *
 * Nada tapa a nadie: todo queda detrás del borde de atrás de la pista, donde no corre ninguna llama, y la cámara siempre mira desde
 * adelante, así que la profundidad esconde lo de atrás donde hay una llama. Las fichas, el cartel y el relator van encima, en la
 * pantalla. Nada de esto es un sólido que mida el auditor de choques (ninguna malla lleva el tipo de sólido que él busca).
 *
 * Barato: el árbol es una malla y la estrella otra, todos los foquitos una más, y los halos y la nieve una nube de puntos cada uno
 * (cinco dibujos en total). Los copos los mueve la placa de video, y el color de los foquitos cambia diez veces por segundo.
 */
interface Guarda {
  add<T extends { dispose(): void }>(x: T): T;
}

/** La tribuna tal como la arma `carrera-3d.ts`: de dónde a dónde va, su frente y cuántos pisos tiene (cada uno 3,2 más atrás y 1,5 más alto, desde 1,6). */
export interface Tribuna3D {
  x0: number;
  x1: number;
  frente: number;
  pisos: number;
  /** El alto del primer piso y cuánto sube cada uno. Sin decirlo, 1,6 y 1,5. */
  alto?: number;
  sube?: number;
}

export interface Navidad3D {
  /**
   * Arma lo fijo dentro de `fijo` (lo que se tira al rearmar va en `guarda`): el árbol y las luces de la tribuna. `zPista` es el borde
   * de atrás de la pista y `xMeta`, la meta.
   */
  armar(fijo: Group, guarda: Guarda, o: { tribuna: Tribuna3D; zPista: number; xMeta: number }): void;
  /** El cuadro de la hora `t`: las luces respiran y la nieve baja, alrededor de lo que mira la cámara. */
  cuadro(t: number, camara: PerspectiveCamera): void;
}

const PINO = 0x0b9389;
const TRONCO = 0x6b4a2c;
const ESTRELLA = 0xffc629;
const PISO_FONDO = 3.2;
const altoPiso = (tr: Tribuna3D, k: number): number => (tr.alto ?? 1.6) + k * (tr.sube ?? 1.5);


function formaDeEstrella(r: number): Shape {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.48 : r;
    const x = Math.sin(a) * d, y = Math.cos(a) * d;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

/**
 * Un punto redondo y blando, en un lienzo chico: sin esto cada punto es un cuadrado. `lleno` es hasta dónde va pleno antes de
 * apagarse hacia el borde: el copo casi entero, el halo de una luz apenas en el centro.
 */
function texturaRedonda(g: Guarda, lleno: number): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const cx = c.getContext("2d");
  if (!cx) return null;
  const grad = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(lleno, "rgba(255,255,255,0.85)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  cx.fillStyle = grad;
  cx.fillRect(0, 0, 32, 32);
  const t = g.add(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  return t;
}

export function crearNavidad3D(escena: Scene, guarda: Guarda, claro: boolean): Navidad3D {
  const o = { quieto: motionReduced(), claro };
  // La nieve vive en la escena (no se rearma con el mundo): una nube de puntos que acompaña a la cámara. Cada copo guarda dónde nace
  // (de 0 a 1 en el ancho y el alto de su caja, y en el fondo), lo que tarda en caer, cuánto se mece y su fase. Dónde está a cada hora
  // lo calcula la placa de video con la misma cuenta que `copoEn`: en cada cuadro solo cambian la hora y dónde está la cámara.
  const lista = copos(NIEVE_3D.copos, 3);
  const geoNieve = guarda.add(new BufferGeometry());
  geoNieve.setAttribute("position", new Float32BufferAttribute(lista.flatMap((c) => [c.x, c.y, c.r]), 3));
  geoNieve.setAttribute("copo", new Float32BufferAttribute(lista.flatMap((c) => [c.caida, c.vaiven, c.fase]), 3));
  const mapa = texturaRedonda(guarda, 0.55);
  const mapaHalo = texturaRedonda(guarda, 0.12);
  const matNieve = guarda.add(new PointsMaterial({
    color: 0xffffff, size: 0.9, sizeAttenuation: true, transparent: true, opacity: o.claro ? 0.95 : 0.8, depthWrite: false, fog: true,
    ...(mapa ? { map: mapa, alphaTest: 0.05 } : {}),
  }));
  const uniformes = { uTiempo: { value: 0 }, uCamX: { value: 0 }, uZPista: { value: 0 } };
  matNieve.userData.uniformes = uniformes;
  matNieve.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniformes);
    const { ancho, alto, cerca, lejos } = NIEVE_3D;
    const f = (v: number): string => v.toFixed(3);
    // El programa de la placa de video va en dos bloques enteros: es código, y el control de escritura lo reconoce por `uTiempo`.
    const cabeza = /* glsl */ `attribute vec3 copo;
uniform float uTiempo;
uniform float uCamX;
uniform float uZPista;
void main() {`;
    const cuerpo = /* glsl */ `vec3 transformed = vec3(position);
float cpx = fract(position.x + copo.y * sin(uTiempo * 0.55 + copo.z));
float cpy = fract(position.y + uTiempo / copo.x);
transformed.x = uCamX - ${f(ancho / 2)} + mod(cpx * ${f(ancho)} - uCamX, ${f(ancho)});
transformed.y = ${f(alto)} * (1.0 - cpy);
transformed.z = uZPista - ${f(cerca)} - ${f(lejos - cerca)} * position.z;`;
    sh.vertexShader = sh.vertexShader.replace("void main() {", cabeza).replace("#include <begin_vertex>", cuerpo);
  };
  const nieve = new Points(geoNieve, matNieve);
  nieve.frustumCulled = false;
  nieve.visible = false;
  escena.add(nieve);
  let focos: InstancedMesh | null = null;
  /** El último paso de tiempo de las luces (diez por segundo): entre uno y otro no hace falta volver a pintarlas. */
  let ultimo = Number.NaN;
  /** Los tres tonos de luz, ya pasados a color de la escena. */
  const tonos = LUCES_CALIDAS.map((c) => new Color(c));
  /** El halo de cada foquito: una nube de puntos que suma luz a lo que tiene detrás, uno por foquito y en el mismo orden. */
  let halos: { colores: Float32Array; geo: BufferGeometry } | null = null;
  const color = new Color();

  return {
    armar(fijo, g, a) {
      const { tribuna: tr } = a;
      uniformes.uZPista.value = a.zPista;
      nieve.visible = true;

      // El árbol: pasando la meta, entre el borde de atrás de la pista y el frente de la tribuna. Ahí no corre nadie. El tronco y los tres
      // pisos son una sola pieza con su color en cada punta: un dibujo en vez de cuatro.
      const ax = a.xMeta + ARBOL_3D.lado, az = (a.zPista + tr.frente) / 2;
      const { alto, radio } = ARBOL_3D;
      const pisos = [
        { r: radio, y0: alto * 0.1, y1: alto * 0.55 },
        { r: radio * 0.78, y0: alto * 0.36, y1: alto * 0.76 },
        { r: radio * 0.55, y0: alto * 0.58, y1: alto * 0.94 },
      ];
      const pintada = (geo: BufferGeometry, c: number): BufferGeometry => {
        const n = geo.getAttribute("position").count;
        color.setHex(c);
        geo.setAttribute("color", new Float32BufferAttribute(Array.from({ length: n }, () => [color.r, color.g, color.b]).flat(), 3));
        return geo;
      };
      const partes = [
        pintada(new CylinderGeometry(0.28, 0.34, alto * 0.14, 8).translate(0, alto * 0.07, 0), TRONCO),
        ...pisos.map((p) => pintada(new ConeGeometry(1, 1, 9).scale(p.r, p.y1 - p.y0, p.r).translate(0, (p.y0 + p.y1) / 2, 0), PINO)),
      ];
      const geoArbol = g.add(mergeGeometries(partes));
      for (const parte of partes) parte.dispose();
      const arbol = new Mesh(geoArbol, g.add(new MeshLambertMaterial({ vertexColors: true, flatShading: true })));
      arbol.position.set(ax, 0, az);
      fijo.add(arbol);
      const estrella = new Mesh(
        g.add(new ExtrudeGeometry(formaDeEstrella(ARBOL_3D.estrella), { depth: 0.25, bevelEnabled: false })),
        g.add(new MeshBasicMaterial({ color: ESTRELLA })),
      );
      // Calzada en la punta del último piso, que termina antes que `alto`: más arriba flotaba.
      estrella.position.set(ax, alto * 0.94 + ARBOL_3D.estrella * 0.35, az - 0.12);
      fijo.add(estrella);

      // Los foquitos del árbol: sobre la cara que mira a la pista, salteados de abajo arriba (como una guirnalda que da la vuelta),
      // sobre la superficie del piso que más asoma a esa altura. Nunca en fila: una fila pareja se leía como un cinturón.
      const bolita = g.add(new SphereGeometry(1, 8, 6));
      const enArbol: { x: number; y: number; z: number }[] = [];
      const FOCOS_ARBOL = 11;
      for (let k = 0; k < FOCOS_ARBOL; k++) {
        const h = alto * (0.16 + (0.7 * (k + 0.5)) / FOCOS_ARBOL);
        const r = Math.max(...pisos.map((p) => (h >= p.y0 && h <= p.y1 ? (p.r * (p.y1 - h)) / (p.y1 - p.y0) : 0)));
        const ang = -1.05 + 2.1 * ((k * 0.618034) % 1);
        enArbol.push({ x: ax + Math.sin(ang) * r * 0.97, y: h, z: az + Math.cos(ang) * r * 0.97 });
      }
      const dummy = new Object3D();
      /** Todos los foquitos, del árbol y de la tribuna, con su tamaño: una sola malla. */
      const lugares: { x: number; y: number; z: number; r: number }[] = [];
      const instancias = (donde: { x: number; y: number; z: number }[], r: number): void => {
        for (const l of donde) lugares.push({ ...l, r });
      };
      instancias(enArbol, 0.2);

      // La tira de la tribuna: en el borde de arriba del frente del segundo piso, colgando de tramo en tramo con la panza de un cable de
      // verdad (en el 3D la y crece hacia arriba: la caída va en negativo). El cable no se dibuja: desde la pista no se veía y era un
      // dibujo más en cada cuadro.
      const { piso, porTramo: POR_TRAMO } = LUCES_TRIBUNA;
      const yCable = altoPiso(tr, piso) - 0.05, caida = LUCES_TRIBUNA.caida;
      const zt = tr.frente - piso * PISO_FONDO + 0.08;
      const tramos = Math.max(4, Math.round((tr.x1 - tr.x0) / LUCES_TRIBUNA.paso));
      const paso = (tr.x1 - tr.x0) / tramos;
      const enTribuna: { x: number; y: number; z: number }[] = [];
      for (let i = 0; i < tramos; i++) {
        const xa = tr.x0 + i * paso, xb = xa + paso;
        for (let k = 0; k < POR_TRAMO; k++) {
          const p = colgado(xa, xb, yCable, -caida, (k + 0.5) / POR_TRAMO);
          enTribuna.push({ x: p.x, y: p.y - 0.22, z: zt + 0.1 });
        }
      }
      instancias(enTribuna, 0.3);
      const bombitas = new InstancedMesh(bolita, g.add(new MeshBasicMaterial({ color: 0xffffff })), lugares.length);
      lugares.forEach((l, i) => {
        dummy.position.set(l.x, l.y, l.z);
        dummy.scale.setScalar(l.r);
        dummy.updateMatrix();
        bombitas.setMatrixAt(i, dummy.matrix);
        bombitas.setColorAt(i, color.setHex(luzCalida(i)));
      });
      bombitas.instanceMatrix.needsUpdate = true;
      fijo.add(bombitas);
      focos = bombitas;
      ultimo = Number.NaN;

      // Los halos: una luz blanda alrededor de cada foquito, que se suma a lo que tiene detrás (con la profundidad, nunca delante de nadie).
      const geoHalo = g.add(new BufferGeometry());
      geoHalo.setAttribute("position", new Float32BufferAttribute(lugares.flatMap((l) => [l.x, l.y, l.z + 0.05]), 3));
      const colores = new Float32Array(lugares.length * 3);
      geoHalo.setAttribute("color", new BufferAttribute(colores, 3));
      const halo = new Points(geoHalo, g.add(new PointsMaterial({
        size: 2, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: true,
        opacity: o.claro ? 0.5 : 0.75, ...(mapaHalo ? { map: mapaHalo } : {}),
      })));
      fijo.add(halo);
      halos = { colores, geo: geoHalo };
    },
    cuadro(t, camara) {
      // La nieve: la hora del juego y dónde está la cámara. Con movimiento reducido, la hora queda en cero y la nieve, quieta.
      uniformes.uTiempo.value = o.quieto ? 0 : t;
      uniformes.uCamX.value = camara.position.x;
      // Diez veces por segundo alcanza para una luz que respira en cinco segundos. Sale de la hora del juego: el mismo cuadro siempre
      // es igual.
      const paso = o.quieto ? 0 : Math.floor(t * 10);
      if (paso === ultimo) return;
      ultimo = paso;
      const h = paso / 10;
      // Las luces respiran con la hora: solo cambia el color de cada foquito y de su halo.
      if (focos) {
        for (let i = 0; i < focos.count; i++) {
          const b = brilloDeLuz(i, h, o.quieto);
          const tono = tonos[i % tonos.length] as Color;
          focos.setColorAt(i, color.copy(tono).multiplyScalar(0.78 + 0.22 * b));
          if (halos) {
            color.copy(tono).multiplyScalar(b * b);
            halos.colores[i * 3] = color.r;
            halos.colores[i * 3 + 1] = color.g;
            halos.colores[i * 3 + 2] = color.b;
          }
        }
        if (focos.instanceColor) focos.instanceColor.needsUpdate = true;
        if (halos) halos.geo.getAttribute("color").needsUpdate = true;
      }
    },
  };
}
