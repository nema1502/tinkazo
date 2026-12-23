/**
 * Lo que la gente lleva en la mano o en la cabeza, moldeado en el mismo vinilo: la vela, la argolla, el palo, la venda y el regalo.
 * `crearCosa` sirve para hacer otra. Cada una tiene el cero por donde se agarra, así que se pone con `sala.sostener` sin acomodar nada.
 */
import { BufferAttribute, BufferGeometry, Color, Matrix4, type Mesh } from "three";
import { HUESOS } from "./cosas";
import { bulto, delLado, faja, girada, lamina, LADOS, parejo, silueta, TAU, Taller, torno, tubo, type Forma } from "./malla";
import { crearVinilo, LUZ, vestir } from "./vinilo";

export interface Cosa {
  /** Lo que se agrega a la escena, o se le da a alguien con `sostener`. */
  readonly malla: Mesh<BufferGeometry>;
  /** Cuánto le da su propia luz, de 0 a 1. Solo la vela tiene una. */
  alumbrar(fuerza: number): void;
  destruir(): void;
  /** Lo mismo, para la bolsa de basura del motor. */
  dispose(): void;
}

/**
 * Una cosa de vinilo. En `hace`, `t.tinta` es el lugar del color en la lista, y `luz`, el punto desde donde se alumbra a sí misma. Para
 * muchas iguales, `new InstancedMesh(c.malla.geometry, c.malla.material, n)`: ahí el rojo de `setColorAt` dice cuánta luz recibe cada una.
 */
export function crearCosa(colores: readonly number[], hace: (t: Taller) => void, luz: readonly [x: number, y: number, z: number] = [0, 0, 0]): Cosa {
  const t = new Taller(0);
  hace(t);
  const n = t.pos.length / 3, v = crearVinilo(1), norma = new Int8Array(n * 4), geo = new BufferGeometry(), c = new Color(), uno = new Matrix4().elements;
  for (let i = 0; i < n; i++) norma.set([t.nor[3 * i]! * 127, t.nor[3 * i + 1]! * 127, t.nor[3 * i + 2]! * 127, 127], 4 * i);
  geo.setAttribute("position", new BufferAttribute(new Float32Array(t.pos), 3));
  geo.setAttribute("norma", new BufferAttribute(norma, 4, true));
  geo.setAttribute("hueso", new BufferAttribute(new Uint8Array(t.dat), 4));
  geo.setAttribute("quien", new BufferAttribute(new Float32Array(n), 1));
  geo.setIndex(t.idx);
  // Tiene un solo hueso, y está quieto: la mueve su propia malla.
  for (let k = 0; k < 12; k++) v.datos[k] = uno[(k % 4) * 4 + ((k / 4) | 0)]!;
  colores.forEach((x, k) => {
    c.setHex(x);
    v.datos.set([c.r, c.g, c.b, 0], (HUESOS * 3 + k) * 4);
  });
  // La cera deja pasar la luz mucho más que el vinilo.
  v.datos.set([...luz, 0, 0, 0.03, 0.8], LUZ * 4);
  const { malla } = vestir(geo, v);
  malla.castShadow = malla.receiveShadow = true;
  const destruir = (): void => {
    malla.removeFromParent();
    for (const x of new Set([geo, v.textura, v.material, v.sombra, malla.material].flat())) x.dispose();
  };
  const alumbrar = (fuerza: number): void => {
    v.datos[LUZ * 4 + 3] = 1.5 * fuerza;
    v.textura.needsUpdate = true;
  };
  return { malla, alumbrar, destruir, dispose: destruir };
}

/** Dónde va el fuego de la vela, contado desde donde se la agarra. */
export const MECHA = 9;
/** Una vela en su platito, sin el fuego: ese lo pone quien la usa, porque a veces está apagada. Va entre las dos manos. */
export const crearVela = (plato = 0x4fd8c6, guarda = 0xe93d9c): Cosa => crearCosa([0xfff3e2, guarda, 0x2a1d33, plato], (t) => {
  t.tinta = 3;
  t.superficie(torno([[0.4, 0, 0], [0.4, 3.3, 3.3], [1, 4.3, 4.3], [1.7, 4.3, 4.3], [1.5, 3.1, 3.1], [1.2, 0, 0]]), 20, 7);
  t.tinta = 0;
  t.superficie(torno([[1.2, 2.1, 2.1], [7, 2.1, 2.1], [7.6, 1.8, 1.8], [7.4, 0, 0]]), 16, 7);
  t.superficie(faja(silueta([[2.8, 2.13, 2.13], [4.4, 2.13, 2.13]], 1), 2.8, 4.4), 16, 1, (i) => (i % 2 ? 1 : 0));
  t.tinta = 2;
  t.superficie(tubo([[0, 7.2, 0, 0.22], [0, MECHA, 0, 0.22]], 1, 0.1), 5, 2);
}, [0, MECHA + 1.5, 0]);

/** Una argolla para tirar. Va en la mano hábil, que la agarra del borde. */
export const crearArgolla = (color = 0xff7a1a, raya = 0xfff3e2): Cosa => crearCosa([color, raya], (t) => {
  const R = 5.2, r = 0.95;
  t.superficie((u, v) => {
    const a = Math.PI * 2 * u, b = Math.PI * 2 * v, q = R + r * Math.cos(b);
    return [r * Math.sin(b), q * Math.cos(a) * -1, R + q * Math.sin(a) * -1];
  }, parejo(32), parejo(8), (i) => (i % 8 < 5 ? 0 : 1));
});

/** El palo de la piñata, con sus cintas. Va en la mano hábil, y con `pega` lo llevan las dos. */
export const crearPalo = (largo = 42): Cosa => crearCosa([0xb06a34, 0xe93d9c, 0x4fd8c6, 0xff7a1a], (t) => {
  const palo = (desde: number, hasta: number, r: number) => tubo([[0, desde, 0, r], [0, (desde + hasta) / 2, 0, r * 1.04], [0, hasta, 0, r * 1.08]], 1, 0.02);
  t.superficie(palo(-7, largo - 7, 1.05), 10, 10);
  [1, 2, 3, 1].forEach((tinta, k) => {
    t.tinta = tinta;
    t.superficie(palo(8 + 6 * k, 11 + 6 * k, 1.25), 12, 4);
  });
});

/** La venda de quien le pega a la piñata. Va en la cabeza, y entra debajo del pelo largo y de los auriculares. */
export const crearVenda = (color = 0xe93d9c, borde = 0xfff3e2): Cosa => crearCosa([color, borde], (t) => {
  const cinta = silueta([[-3.6, 14.8, 14.3, 0.4], [6, 14.8, 14.3, 0.4]], 0.9);
  t.superficie(faja(cinta, -3.6, 6.2, (_u, v) => 0.5 - 2.4 * Math.abs(2 * v - 1) ** 10), 34, [0, 0.03, 0.1, 0.5, 0.9, 0.97, 1]);
  t.tinta = 1;
  for (const y of [-2, 4.4]) t.superficie(faja(cinta, y, y + 0.7, 0.62), 34, 1);
  t.tinta = 0;
  t.superficie(bulto([0, 1.2, -14.6], [2.2, 2, 1.7]), 9, 6);
  for (const l of LADOS) t.superficie(delLado(l, tubo([[0.6, 1, -16, 0.8], [3, -2, -17.4, 1.6], [3.8, -8, -17, 1.8]], 0.3, 0.05)), 8, 6);
});

/** Un regalo con su moño, de `a` de medio ancho y `h` de alto. Con `gana` va en alto, entre las dos manos. */
export const crearRegalo = (a = 11.5, h = 14, caja = 0xe93d9c, cinta = 0x4fd8c6): Cosa => crearCosa([caja, cinta], (t) => {
  t.superficie(bulto([0, h * 0.42, 0], [a, h * 0.42, a * 0.86], 0.14, 0.16), 28, 12);
  t.superficie(bulto([0, h * 0.88, 0], [a * 1.07, h * 0.13, a * 0.93], 0.2, 0.16), 28, 8);
  t.tinta = 1;
  for (const g of [0, 90]) t.superficie(girada(bulto([0, h * 0.5, 0], [2, h * 0.515, g ? a * 1.08 + 0.35 : a * 0.93 + 0.35], 0.14, 0.16), 1, g), 20, 10);
  for (const l of LADOS) {
    t.superficie(delLado(l, tubo([[0.4, h + 0.6, 0, 0.8], [4.4, h + 4.6, 0.4, 2], [7, h + 3, 0.6, 2], [4, h + 0.8, 0.6, 1.4], [0.4, h + 0.6, 0.4, 0.7]], 0.6, 0.06)), 10, 16);
    t.superficie(delLado(l, tubo([[0.6, h + 0.8, 1, 0.9], [3.4, h + 0.9, 4, 1.4], [5.4, h + 0.4, 6.6, 1.3]], 0.35, 0.08)), 8, 8);
  }
  t.superficie(bulto([0, h + 1.1, 0.3], [1.7, 1.5, 1.7], 0.8), 12, 8);
});

/** Un ramo de flores tejidas envuelto en papel blanco, con un perrito de lana. Se lleva con las dos manos, y le llega al mentón. */
export const crearRamo = (): Cosa => crearCosa([0xf7f4f0, 0xffc81e, 0xb9793f, 0xffffff, 0xffe04a, 0x2a1d33, 0x4f9d5b, 0x8a5a34], (t) => {
  // El papel: un cono abierto y arrugado, más alto atrás, con la hoja de adelante doblada.
  const papel = (k: number, giro: number): Forma => (u, v) => {
    const a = TAU * u, atras = 0.5 - 0.5 * Math.cos(a), r = (3.1 + 7 * v ** 0.8) * k * (1 + 0.06 * v * Math.sin(9 * a + giro)), y = -10.6 + 10.8 * v + v * (4.2 * atras + 0.8 * Math.sin(6 * a + giro));
    return [r * Math.sin(a), y, r * Math.cos(a) * 0.84];
  };
  t.tinta = 0;
  t.superficie(lamina(papel(1, 0), papel(0.95, 0)), 44, 14);
  t.tinta = 3;
  t.superficie(torno([[-8.6, 3.9, 3.3], [-8.2, 4.9, 4.1], [-7.1, 5.1, 4.3], [-6.7, 4.6, 3.8]]), 18, 4);
  const flor = (x: number, y: number, z: number, lado: number, sube: number, o: { petalos: number; radio: number; ancho: number; largo: number; centro: number; tinta: number; otro: number }): void => {
    const en = (f: Forma): Forma => { const g = girada(girada(f, 0, -sube), 1, lado); return (u, v) => { const p = g(u, v); return [p[0] + x, p[1] + y, p[2] + z]; }; };
    t.tinta = o.tinta;
    for (let i = 0; i < o.petalos; i++) t.superficie(en(girada(bulto([0, o.radio, 0], [o.ancho, o.largo, 0.95]), 2, (360 * i) / o.petalos)), 9, 5);
    t.tinta = o.otro;
    t.superficie(en(bulto([0, 0, 0.6], [o.centro, o.centro, 1.7])), 18, 8);
  };
  t.tinta = 6;
  t.superficie(bulto([0, 0.2, 0], [7.6, 2.4, 6.2]), 16, 6);
  flor(1.4, 2.4, 8.2, 4, 26, { petalos: 11, radio: 4, ancho: 1.45, largo: 2, centro: 3.1, tinta: 1, otro: 2 });
  flor(-6.6, 0.8, 6.6, -30, 22, { petalos: 9, radio: 2.7, ancho: 1.25, largo: 1.6, centro: 1.8, tinta: 3, otro: 1 });
  flor(8, 5.4, 4.6, 32, 16, { petalos: 9, radio: 2.6, ancho: 1.2, largo: 1.5, centro: 1.7, tinta: 3, otro: 1 });
  // Un tulipán amarillo, cerrado.
  t.tinta = 1;
  for (const [dx, giro] of [[-1, 14], [1, -14], [0, 0]] as const) t.superficie(girada(bulto([3.6 + dx, 7.6, 2.2 + (dx ? 0 : 0.9)], [1.35, 2.5, 1.3]), 2, giro, [3.6, 5.6, 2.2]), 10, 7);
  // El perrito de lana, amarillo y redondo, con su boina, sus orejas caídas y su sonrisa.
  t.tinta = 4;
  t.superficie(bulto([-4.6, 7.6, 2.4], [4.9, 5.2, 4.2]), 22, 12);
  for (const l of LADOS) t.superficie(girada(bulto([-4.6 + 4.9 * l, 9.2, 2.4], [1.3, 3, 1.4]), 2, 26 * l, [-4.6 + 4.2 * l, 11, 2.4]), 10, 7);
  t.tinta = 5;
  for (const l of LADOS) t.superficie(bulto([-4.6 + 1.7 * l, 9.6, 6], [0.5, 0.62, 0.4]), 9, 6);
  t.superficie(bulto([-4.6, 8.6, 6.45], [0.55, 0.38, 0.35]), 8, 5);
  t.superficie(tubo([[-5.7, 7.9, 6.35, 0.17], [-5.1, 7.4, 6.5, 0.18], [-4.6, 7.9, 6.55, 0.18], [-4.1, 7.4, 6.5, 0.18], [-3.5, 7.9, 6.35, 0.17]], 1, 0.05), 5, 12);
  t.tinta = 7;
  t.superficie(girada(bulto([-4.3, 12.5, 2.2], [3.4, 1.15, 3], 0.85), 2, -7, [-4.6, 12.4, 2.2]), 18, 6);
  t.superficie(bulto([-4.1, 13.8, 2.2], [0.38, 0.75, 0.38]), 7, 4);
});
