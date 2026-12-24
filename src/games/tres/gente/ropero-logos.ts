/**
 * El logo de Stellar en su ropa: su archivo oficial, tal como lo entregan, apoyado en un parche liso con aire alrededor. No se redibuja, no se
 * recorta ni se tiñe: se copia punto por punto sobre un fondo negro o blanco, y ese dibujo se pega plano en la prenda. Los muñecos no llevan
 * texturas, así que va en una malla aparte, una por persona que lo lleve, que sigue al mismo hueso que la prenda. Las reglas, en `docs/marca.md`.
 */
import { CanvasTexture, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace, type Object3D } from "three";
import type { Muneco } from "./a-medida";
import type { Forma, P3 } from "./malla";
import { PENUMBRA } from "./vinilo";

/** El logo mide 511 por 128. El parche deja libre más de medio alto de logo por arriba y por abajo, y lo mismo a los costados. */
export const LOGO = { ancho: 511, alto: 128 } as const, FONDO = { ancho: 640, alto: 256 } as const;
/** El archivo que va sobre cada fondo: el blanco sobre lo negro y el negro sobre lo blanco, como manda su guía. */
export const ARCHIVOS = { negro: ["/terceros/stellar/stellar-logo-blanco-511x128.webp", "#111113"], blanco: ["/terceros/stellar/stellar-logo-negro-511x128.webp", "#f7f7f5"] } as const;

/** Dónde va cosido un parche: el hueso, su centro sobre la tela, cuánto mira hacia arriba (en radianes), si va en la espalda y qué tan ancho es. */
export interface Sitio {
  readonly hueso: number;
  readonly c: P3;
  readonly sube: number;
  readonly atras: boolean;
  readonly ancho: number;
  /** Dónde está el cero de esa pieza: el piso, o el centro de la cabeza. */
  readonly cero: number;
}
/** Cuánto borde le queda al parche alrededor del dibujo, y hasta dónde sale su cara. */
export const BORDE = 0.5, CARA = 0.3;
/** Lleva algo del parche, con el cero en su centro y la cara hacia +z, a su lugar en la prenda. */
export const enSuSitio = ({ c, sube, atras }: Sitio, f: Forma): Forma => (u, v) => {
  const [x, y, z] = f(u, v), s = Math.sin(sube), k = Math.cos(sube), l = atras ? -1 : 1;
  return [c[0] + x * l, c[1] + y * k + z * s, c[2] + l * (z * k - y * s)];
};

const fondos = new Map<string, HTMLCanvasElement>();
export const hayLogos = (): boolean => fondos.size > 0;
/** Baja los dos dibujos. Si uno no llega, ninguno queda: la prenda sale con la que más se le parece, y nunca con un parche vacío. */
export async function traerLogos(): Promise<void> {
  if (hayLogos()) return;
  const listos = await Promise.all(Object.entries(ARCHIVOS).map(async ([color, [archivo, fondo]]) => {
    const logo = new Image();
    logo.src = archivo;
    await logo.decode();
    const c = document.createElement("canvas"), p = Object.assign(c, { width: FONDO.ancho, height: FONDO.alto }).getContext("2d")!;
    p.fillStyle = fondo;
    p.fillRect(0, 0, FONDO.ancho, FONDO.alto);
    // A su tamaño y en un punto entero: así cada punto del archivo es un punto del parche.
    p.drawImage(logo, (FONDO.ancho - LOGO.ancho - 1) / 2, (FONDO.alto - LOGO.alto) / 2);
    return [color, c] as const;
  }));
  for (const [color, c] of listos) fondos.set(color, c);
}

/** Los logos de una sala. */
export interface Logos {
  /** Los lleva a donde está cada quien. `hueso` da la matriz de un hueso en la sala, o nada si esa persona está muy lejos para leerlo. */
  mover(hueso: (i: number, h: number, m: Matrix4) => Matrix4 | null, penumbra: (i: number) => number): void;
  soltar(): void;
}
const M = new Matrix4();
/** Le cose su logo a cada quien que lo lleve. Si nadie lleva, nada. `sitios` dice dónde le va a cada uno. */
export function coser(quienes: readonly Muneco[], malla: Object3D, sitios: (p: Muneco) => readonly Sitio[]): Logos | undefined {
  const van = quienes.flatMap((p, i) => (p.stellar && fondos.has(p.stellar) ? sitios(p).map((sitio) => ({ i, sitio, color: p.stellar! })) : []));
  if (!van.length) return undefined;
  const texturas = new Map<string, CanvasTexture>(), cosidos = van.map(({ i, sitio, color }) => {
    let t = texturas.get(color);
    if (!t) {
      t = new CanvasTexture(fondos.get(color)!);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 4;
      texturas.set(color, t);
    }
    const ancho = sitio.ancho - BORDE, m = new Mesh(new PlaneGeometry(ancho, (ancho * FONDO.alto) / FONDO.ancho), new MeshLambertMaterial({ map: t }));
    const esquina = enSuSitio(sitio, (x, y) => [x, y, CARA + 0.05]), [o, dx, dy] = [esquina(0, 0), esquina(1, 0), esquina(0, 1)] as [P3, P3, P3];
    const [X, Y] = [dx, dy].map((d) => d.map((e, k) => e - o[k]!)) as [P3, P3], Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
    const lugar = new Matrix4().set(X[0], Y[0], Z[0]!, o[0], X[1], Y[1], Z[1]!, o[1] + sitio.cero, X[2], Y[2], Z[2]!, o[2], 0, 0, 0, 1);
    m.matrixAutoUpdate = false;
    m.receiveShadow = true;
    m.userData.logo = true;
    malla.add(m);
    return { i, hueso: sitio.hueso, lugar, m };
  });
  return {
    mover(hueso, penumbra) {
      for (const { i, hueso: h, lugar, m } of cosidos) {
        const donde = hueso(i, h, M);
        // Quien no se ve está en un punto: su logo tampoco se dibuja.
        m.visible = !!donde && Math.abs(donde.determinant()) > 1e-9;
        if (!m.visible) continue;
        m.matrix.multiplyMatrices(donde!, lugar);
        m.matrixWorldNeedsUpdate = true;
        m.renderOrder = malla.renderOrder;
        m.material.color.setScalar(1 - (1 - PENUMBRA) * penumbra(i));
      }
    },
    soltar() {
      for (const { m } of cosidos) {
        m.removeFromParent();
        m.geometry.dispose();
        m.material.dispose();
      }
      for (const t of texturas.values()) t.dispose();
    },
  };
}
