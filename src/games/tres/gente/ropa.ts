/**
 * Las ocho ropas de la lista y lo que alguien lleva encima: la cámara, la credencial y la mochila. Van sobre el cuerpo de `cuerpo.ts`,
 * con las mismas medidas, y cada una con su detalle tejido.
 */
import { suyas } from "./a-medida";
import { HUESO, TINTA } from "./cosas";
import { dibujoDeLaLista } from "./dibujo";
import { cintura, moldearBrazos, moldearPiernas, parche, TRONCO } from "./cuerpo";
import { alFrente, bulto, delLado, faja, girada, guarda, LADOS, parejo, silueta, suave, TAU, torno, tramo, tubo, type Forma, type P3, type Reparto, type Silueta, type Taller } from "./malla";

/** Un anillo gordo alrededor del cuello, más bajo adelante. */
const rosca = (y: number, a: number, b: number, r: number, cae: number): Forma => (u, v) => {
  const g = TAU * v, s = Math.sin(TAU * u), c = Math.cos(TAU * u), sale = r * Math.cos(g);
  return [(a + sale) * s, y + r * Math.sin(g) - cae * c, (b + sale) * c];
};
const cuello = (t: Taller, tinta: number, y: number, a: number, r: number, cae = 0.4): void => {
  t.tinta = tinta;
  t.superficie(rosca(y, a, a * 0.91, r, cae), 22, t.nivel < 2 ? 6 : parejo(3));
};
/** El borde de abajo, acanalado como un elástico. */
const elastico = (t: Taller, tinta: number): void => {
  t.tinta = tinta;
  t.superficie(faja(TRONCO, 9.6, 12, (u, v) => 0.62 * (1 - (2 * v - 1) ** 4) + 0.1 * Math.cos(TAU * 20 * u)), t.fino ? 40 : 22, 3);
};
const lisa = (t: Taller, desde: number, hasta: number, infla = 0): void => {
  t.tinta = TINTA.ropa;
  t.superficie(faja(TRONCO, desde, hasta, infla), 24, 9);
};

const CORTES = [0, 0.07, 0.5, 0.93, 1];
/** Un parche con su bisel. De lejos es un solo cuadro, y ese cuadro es la parte que sobresale. */
const pega = (t: Taller, tinta: number, f: Forma): void => {
  t.tinta = tinta;
  if (t.fino) t.superficie(f, CORTES, CORTES);
  else t.superficie(tramo(f, 0.1, 0.9, 0.1, 0.9), 1, 1);
};
/** Una tira derecha en el medio del pecho. */
const tira = (t: Taller, tinta: number, ancho: number, desde: number, hasta: number, sale: number): void => pega(t, tinta, parche(TRONCO, [[-ancho, desde], [ancho, desde]], [[-ancho, hasta], [ancho, hasta]], sale));
/** El tronco sin que se angoste arriba de `y`: ahí se apoyan los cuellos y las solapas. */
const hastaElCuello = (y: number): Silueta => ({ ...TRONCO, en: (h) => TRONCO.en(Math.min(h, y)) });
const boton = (t: Taller, tinta: number, x: number, y: number, r: number, sale = 0.1): void => {
  t.tinta = tinta;
  t.superficie(bulto([x, y, alFrente(TRONCO, x, y) + sale], [r, r, 0.45], 0.6, 0.8), 8, 4);
};
/** Los cuadros de una camisa: columnas y filas finas de otro color. */
const cuadros = (t: Taller, f: Forma, columnas: number, filas: number): void => {
  const cortes = (n: number): number[] => [...Array.from({ length: n }, (_, i) => [i / n, (i + 0.4) / n, (i + 0.76) / n]).flat(), 1];
  t.tinta = TINTA.ropa;
  if (t.fino) t.superficie(f, cortes(columnas), cortes(filas), (i, j) => (i % 3 < 2 && j % 3 < 2 ? TINTA.ropa : i % 3 === j % 3 ? TINTA.ropa3 : TINTA.ropa2));
  else t.superficie(f, 22, t.nivel < 2 ? [0, 0.1, 0.35, 0.8, 1] : [0, 0.14, 0.82, 1]);
};

const ROPAS: Readonly<Record<string, (t: Taller) => void>> = {
  remera: (t) => {
    lisa(t, 9.8, 29.6);
    t.tinta = TINTA.ropa2;
    t.superficie(faja(TRONCO, 9.7, 11.3, (_u, v) => 0.3 * (1 - (2 * v - 1) ** 4)), 24, 3);
    cuello(t, TINTA.ropa2, 28.7, 5, 1.05);
    // La llama de la remera de la lista, celda por celda.
    const llama = [...dibujoDeLaLista("cuerpos", "remera")].filter(([i, tono]) => tono === 3 && i % 48 > 13 && i % 48 < 29 && i > 48 * 41);
    t.relieve(new Map(llama.map(([i]) => [i, TINTA.ropa2])), (x, y) => { const X = (x - 21.4) * 0.86, Y = 26.4 - (y - 42) * 0.92; return [X, Y, alFrente(TRONCO, X, Y)]; }, 0.35);
    moldearBrazos(t, "corta");
  },
  campera: (t) => {
    t.tinta = TINTA.ropa;
    t.superficie(faja(TRONCO, 9.8, 28.6, (_u, v) => 0.3 + 1.15 * Math.abs(Math.sin(v * Math.PI * 4)) ** 0.65), 24, 20);
    cuello(t, TINTA.ropa2, 28.9, 5.6, 1.7);
    for (let k = 0; k < 4; k++) tira(t, TINTA.ropaSombra, 0.5, 10.4 + k * 4.65, 14.4 + k * 4.65, 1.75);
    boton(t, TINTA.ropa2, 0, 26.2, 1.05, 1.7);
    moldearBrazos(t, "inflada");
  },
  buzo: (t) => {
    lisa(t, 10.4, 29.6, 0.25);
    elastico(t, TINTA.ropa2);
    // El bolsillo, y la capucha: el borde alrededor del cuello y la bolsa que cae atrás.
    pega(t, TINTA.ropaSombra, parche(TRONCO, [[-5.6, 12.6], [5.6, 12.6]], [[-3.7, 18.6], [3.7, 18.6]], 0.45));
    pega(t, TINTA.ropa, parche(TRONCO, [[-5.1, 12.8], [5.1, 12.8]], [[-3.4, 18.1], [3.4, 18.1]], 0.8));
    cuello(t, TINTA.ropa, 28.4, 6.3, 2, 1.1);
    t.superficie(bulto([0, 26.4, -6.4], [6.8, 4.8, 3.4], 0.8), 14, 7);
    cuello(t, TINTA.ropa2, 29.4, 5.4, 1.25, 1);
    if (t.fino) for (const l of LADOS) {
      t.tinta = TINTA.blanco;
      t.superficie(tubo([[2 * l, 27.4, 6.9, 0.42], [2.3 * l, 25, 7.2, 0.42], [2.2 * l, 22.6, 7.6, 0.42]], 1, 0.05), 5, 3);
      t.tinta = TINTA.ropa3;
      t.superficie(bulto([2.2 * l, 22, 7.75], [0.6, 0.95, 0.6], 0.6), 6, 4);
    }
    moldearBrazos(t, "lisa", TINTA.ropa2);
  },
  camisa: (t) => {
    cuadros(t, faja(TRONCO, 9.8, 29.2), 10, 5);
    tira(t, TINTA.ropa, 0.95, 10.4, 27.6, 0.3);
    if (t.fino) for (const y of [13, 16.8, 20.6, 24.2]) boton(t, TINTA.ropa2, 0, y, 0.55);
    cuello(t, TINTA.ropa2, 28.9, 4.9, 1.2);
    for (const l of LADOS) pega(t, TINTA.ropa2, delLado(l, parche(hastaElCuello(26.4), [[3.4, 23.8], [4.8, 24.8]], [[0.5, 28.6], [5.4, 28.2]], 0.8)));
    moldearBrazos(t, "lisa", TINTA.ropa2, (f) => cuadros(t, f, 5, 5));
  },
  saco: (t) => {
    lisa(t, 9.8, 29.4, 0.25);
    // La remera a rayas se ve en el escote, y las solapas lo enmarcan.
    const escote = parche(TRONCO, [[-0.7, 17.2], [0.7, 17.2]], [[-4, 29], [4, 29]], 0.45);
    if (t.fino) t.superficie(tramo(escote, 0.06, 0.94, 0.02, 0.98), 3, parejo(9), (_i, j) => (j % 2 ? TINTA.ropa3 : TINTA.blanco));
    else pega(t, TINTA.blanco, escote);
    for (const l of LADOS) {
      pega(t, TINTA.ropa2, delLado(l, parche(TRONCO, [[0.3, 16.4], [1.1, 16.2]], [[3, 24.8], [5.6, 24.4]], 0.95)));
      pega(t, TINTA.ropa2, delLado(l, parche(hastaElCuello(27), [[2.8, 24.2], [5, 25.2]], [[3.4, 29], [5.4, 28.6]], 0.95)));
    }
    cuello(t, TINTA.ropa2, 28.8, 5, 1.15, 0.3);
    boton(t, TINTA.ropa2, 0, 14.6, 0.8);
    pega(t, TINTA.ropa2, parche(TRONCO, [[3.6, 21.2], [6.2, 21.2]], [[3.6, 22.6], [6.2, 22.6]], 0.55));
    moldearBrazos(t, "lisa");
  },
  poncho: (t) => {
    t.tinta = TINTA.ropaSombra;
    t.superficie(faja(TRONCO, 9.8, 28.5), 18, 5);
    moldearBrazos(t, "lisa");
    // Cae en punta adelante y atrás, y se abre a los costados. Los costados acompañan a los brazos hasta la mitad: cuando suben, la tela se junta en los hombros.
    const caida = silueta([[13, 15.4, 11.6], [16, 15, 11.2], [20, 14, 10], [24.4, 13.2, 8.5], [27.2, 11.9, 7], [29.2, 7.6, 5.4], [30, 4.6, 4.4]], 0.92);
    const tela = (desde: number, hasta: number, sale: Parameters<typeof faja>[3] = 0): Forma => (u, v) => {
      const [x, y, z] = faja(caida, desde, hasta, sale)(u, v), k = suave(27, 14, y);
      return [x, y - k * (2.6 * Math.abs(Math.cos(TAU * u)) ** 1.6 - 1.6 * Math.sin(TAU * u) ** 2), z];
    };
    t.huesos = (p) => [HUESO.torso, HUESO.brazo + (p[0] > 0 ? 0 : 3), 0.46 * suave(4, 12.5, Math.abs(p[0])) * suave(29, 22, p[1])];
    const banda = (desde: number, hasta: number, tinta: number): void => {
      t.tinta = tinta;
      t.superficie(tela(desde, hasta), 30, Math.max(1, Math.round((hasta - desde) / 1.4)));
    };
    banda(12.9, 14, TINTA.ropa);
    banda(14, 14.8, TINTA.ropa2);
    banda(14.8, 15.6, TINTA.ropa3);
    banda(15.6, 16.4, TINTA.ropa2);
    t.tinta = TINTA.ropaSombra;
    guarda(t, tela(16.4, 21), ["......", "#....#", "##..##", "+#..#+", ".####.", "..##.."], 11, { "#": TINTA.blanco, "+": TINTA.ropa3 });
    banda(21, 21.8, TINTA.ropa2);
    banda(21.8, 30, TINTA.ropa);
    // Los flecos y el revés, que se ve cuando el poncho se levanta.
    const flecos = tela(11.7, 13), reves = tela(12.9, 29, (_u, v) => [-0.35, -1.1, -1.6][t.nivel]! * suave(0, 0.1, v)), alReves = (f: Forma): Forma => (u, v) => f(1 - u, v);
    if (t.fino) for (const [f, cual] of [[flecos, 1], [alReves(flecos), 0]] as const) t.superficie(f, 60, 1, (i) => (i % 2 === cual ? TINTA.ropa2 : -1));
    t.tinta = TINTA.ropaSombra;
    if (t.nivel < 2) t.superficie(alReves(reves), 30, t.fino ? 8 : [0, 0.12, 0.3, 0.55, 0.8, 1]);
    t.huesos = HUESO.torso;
    cuello(t, TINTA.ropa2, 29.2, 5, 1.2);
  },
  tejido: (t) => {
    // De abajo a arriba: hasta dónde llega cada banda, su color y, si tiene, su guarda.
    const bandas: readonly (readonly [number, number, (readonly string[])?, number?])[] = [
      [13, TINTA.ropa], [13.8, TINTA.ropa2], [15.4, TINTA.ropa, ["....", ".++.", "...."], 11], [16.2, TINTA.ropa2], [17.6, TINTA.ropa],
      [22.4, TINTA.ropa, ["..##..", ".####.", "##..##", "##..##", ".####.", "..##.."], 8], [23.6, TINTA.ropa], [24.4, TINTA.ropa3], [29.4, TINTA.ropa],
    ];
    let desde = 11.4;
    for (const [hasta, tinta, dibujo, veces = 1] of bandas) {
      const f = faja(TRONCO, desde, hasta, 0.2);
      t.tinta = tinta;
      if (dibujo) guarda(t, f, dibujo, veces, { "#": TINTA.ropa2, "+": TINTA.ropa3 });
      else t.superficie(f, 22, Math.max(1, Math.round((hasta - desde) / 2.6)));
      desde = hasta;
    }
    elastico(t, TINTA.ropa2);
    cuello(t, TINTA.ropa2, 28.9, 5.1, 1.75);
    moldearBrazos(t, "lisa", TINTA.ropa2);
  },
  chalina: (t) => {
    lisa(t, 9.3, 29.2, 0.35);
    tira(t, TINTA.ropaSombra, 0.35, 9.8, 26, 0.8);
    for (const y of [13.4, 17.6]) boton(t, TINTA.ropaSombra, 2.6, y, 0.95, 0.4);
    // Dos vueltas alrededor del cuello y la punta que cuelga, a rayas y con flecos.
    cuello(t, TINTA.ropa2, 28, 6.3, 2, 0.9);
    if (t.nivel < 2) t.superficie(girada(rosca(29.8, 5.7, 5.2, 1.7, 0.9), 2, 5, [0, 29, 0]), 24, 7);
    const punta = tubo([[-3, 28.4, 5.6, 1.9], [-4.2, 25.4, 7.8, 2.2], [-4.9, 21, 8.7, 2.3], [-5.2, 16.4, 8.8, 2.4], [-5.2, 15.6, 8.8, 2.4]], 0.42, 0.04);
    if (t.fino) {
      t.superficie(punta, 9, parejo(12), (_i, j) => ([4, 6, 9].includes(j) ? TINTA.ropa3 : TINTA.ropa2));
      for (let k = -2; k <= 2; k++) t.superficie(tubo([[-5.16 + k * 0.92, 15.8, 8.6 - Math.abs(k) * 0.1, 0.42], [-5.17 + k * 0.94, 13.6, 8.7 - Math.abs(k) * 0.1, 0.36]], 1, 0.15), 5, 3);
    } else t.superficie(punta, 10, 5);
    moldearBrazos(t, "lisa");
  },
};

/** Lo que cuelga del cuello se mueve un poco por su cuenta. */
const cuelga = (p: P3): Reparto => [HUESO.torso, HUESO.cuelga, suave(27, 22, p[1])];
/** Una correa, del costado del cuello hasta `[x, y, z]`, y su reflejo. */
const correa = (t: Taller, x: number, y: number, z: number, r: number): void => {
  t.tinta = TINTA.cosa2;
  for (const l of LADOS) t.superficie(tubo([[x * l, y, z, r], [(x * 0.35 + 3.6) * l, y + 3.5, z - 1.3, r * 1.1], [4.8 * l, 27.8, 4.5, r * 1.1], [4.6 * l, 29.2, 1, r * 1.1]], 0.58, 0.03), 6, 6);
};

const DETALLES: Readonly<Record<string, (t: Taller) => void>> = {
  camara: (t) => {
    t.huesos = cuelga;
    correa(t, 4.6, 20.4, 8.7, 0.63);
    t.tinta = TINTA.cosa;
    t.superficie(bulto([0, 18, 9.8], [5.7, 3.5, 2], 0.3, 0.32), 16, 8);
    t.superficie(bulto([0, 21.3, 9.6], [2.5, 1.3, 1.5], 0.35, 0.4), 10, 4);
    t.tinta = TINTA.cosa2;
    t.superficie(torno([[17, 5.5, 1.8, 9.8], [17, 5.85, 2.14, 9.8], [19, 5.85, 2.14, 9.8], [19, 5.5, 1.8, 9.8]], 0.32), 16, parejo(3));
    t.superficie(bulto([-3.9, 21.7, 9.6], [0.9, 0.7, 0.9], 0.6), 7, 4);
    // El lente mira hacia adelante, con su brillo de cuadritos.
    const lente = (r: number, desde: number, hasta: number): Forma => {
      const f = girada(torno([[desde, r, r], [hasta - 0.3, r, r], [hasta, r - 0.35, r - 0.35], [hasta - 0.1, 0.02, 0.02]]), 0, 90);
      return (u, v) => { const [x, y, z] = f(u, v); return [x, y + 18, z + 9.8]; };
    };
    t.tinta = TINTA.blanco;
    t.superficie(lente(2.7, 1.4, 3), 16, parejo(3));
    t.tinta = TINTA.tinta;
    t.superficie(lente(2.05, 2.6, 3.25), 14, parejo(3));
    if (t.fino) t.relieve(new Map([[0, TINTA.blanco], [48, TINTA.blanco], [1, TINTA.blanco], [98, TINTA.destello]]), (x, y) => [-1.2 + x * 0.62, 19.2 - y * 0.62, 13], 0.12);
  },
  credencial: (t) => {
    t.huesos = cuelga;
    correa(t, 0.8, 21.6, 8.3, 0.58);
    t.superficie(bulto([0, 21.6, 8.5], [1.1, 0.8, 0.5], 0.5, 0.5), 8, 5);
    t.tinta = TINTA.blanco;
    t.superficie(bulto([0, 17.4, 8.7], [3.2, 4, 0.42], 0.22, 0.25), 14, 6);
    // La foto y el renglón, como en la lista.
    const adentro = [...dibujoDeLaLista("detalles", "credencial")].filter(([i, tono]) => i > 48 * 46 && i < 48 * 53 && i % 48 > 19 && i % 48 < 27 && tono !== 4);
    t.relieve(new Map(adentro.map(([i, tono]) => [i, tono === 3 ? TINTA.cosa : TINTA.tinta])), (x, y) => [(x - 23.5) * 0.62, 20.6 - (y - 46.5) * 0.92, 9.1], 0.2);
  },
  mochila: (t) => {
    t.huesos = HUESO.torso;
    t.tinta = TINTA.cosa;
    t.superficie(bulto([0, 20, -10.3], [7, 7.8, 3.9], 0.45, 0.5), 20, 10);
    t.tinta = TINTA.cosa2;
    t.superficie(bulto([0, 16.4, -13.6], [4.9, 3.3, 1.5], 0.45, 0.45), 14, 6);
    t.superficie(tubo([[-1.8, 27, -10, 0.6], [-1.5, 29, -10, 0.6], [1.5, 29, -10, 0.6], [1.8, 27, -10, 0.6]], 1, 0.03), 6, 8);
    guarda(t, faja(silueta([[19, 7.1, 3.95, -10.3], [24, 7.1, 3.95, -10.3]], 0.5), 21, 23.4), ["....", "#..#", ".##.", "...."], 9, { "#": TINTA.cosa });
    for (const l of LADOS) {
      t.tinta = TINTA.cosa;
      t.superficie(tubo([[5.2 * l, 12.6, 7.6, 1.4], [5.3 * l, 17, 8.6, 1.45], [5.2 * l, 22, 8.1, 1.5], [4.9 * l, 26.6, 6.5, 1.5], [4.8 * l, 29.6, 1, 1.5], [4.8 * l, 27.4, -5, 1.5]], 0.45, 0.03), 8, 11);
      t.tinta = TINTA.cosa2;
      t.superficie(bulto([5.2 * l, 20.4, 8.8], [1.75, 0.85, 0.8], 0.4, 0.4), 8, 4);
    }
  },
};

/** El cuerpo entero, vestido y con lo que lleve encima. */
export function moldearCuerpo(t: Taller, cuerpo: string, detalle: string, suma = ""): void {
  moldearPiernas(t, cuerpo.endsWith("vestido"));
  t.huesos = HUESO.torso;
  t.tinta = TINTA.piel;
  t.superficie(torno([[26, 3.2, 3], [31.5, 3.2, 3]]), 14, 1);
  t.huesos = cintura;
  // El ruedo, visto desde abajo.
  t.tinta = TINTA.ropaSombra;
  t.superficie(torno([[10.2, 5, 4.4], [9.9, 8, 6.6]], TRONCO.vuelta), 18, 1);
  (ROPAS[cuerpo] ?? suyas()?.ropas[cuerpo] ?? ROPAS.remera!)(t);
  DETALLES[detalle]?.(t);
  if (suma.includes("cadenita")) suyas()?.cadenita(t);
}
