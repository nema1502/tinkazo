import type { RitmoId } from "./elegidos";
import type { Ritmo } from "./partitura";

/**
 * Los ocho ritmos, escritos como datos. Cada fila es un instrumento y cada carácter un golpe con su fuerza (`Fila` en
 * `partitura.ts`). De dónde sale cada uno está en `docs/ritmos-fuentes.json`: las páginas se pueden abrir, y `suposiciones` es lo que
 * no dice ninguna y tiene que confirmar alguien que lo baile. Va con los documentos porque el sitio no lo usa.
 *
 * Todos van en la pentatónica de la menor, la escala de los efectos de los juegos, para que nada choque.
 */

const caporal: Ritmo = {
  id: "caporal",
  compas: "6/8",
  pulso: 96,
  trim: 2.01,
  filas: [
    // El bombo empuja al segundo tiempo: el golpe de antes cae pegado, y ahí salta quien baila.
    { voz: "bombo", compases: ["9.7*..", "9.7*..", "9.7*..", "9.7*.7"], cierre: "*.7*89" },
    // La caja a contratiempo, en la última corchea de cada tiempo. Con el rasgueo hace abajo, arriba y palma.
    { voz: "redoble", compases: ["..8..8"], cierre: "....7.556789" },
    // Los cascabeles de las botas: una pisada por tiempo, y el sacudón antes de la que sigue.
    { voz: "cascabel", compases: ["9..8.5", "9..8.5", "9..8.5", "9.58.7"], cierre: "9.7888" },
    { voz: "bajo", compases: ["9.78.7"], notas: ["r.qo.q"] },
    { voz: "rasgueo", desde: 0.18, compases: ["8..7.."] },
    { voz: "rasgueo-sube", desde: 0.18, compases: [".6..6."] },
    // Tres parejos sobre los dos del bombo: es lo que cuentan los que lo miden a 135 o a 144. Entra cuatro compases y sale otros cuatro.
    { voz: "aro", desde: 0.3, compases: ["......", "......", "......", "......", "7.6.6.", "7.6.6.", "7.6.6.", "7.6.6."] },
    { voz: "tuba", desde: 0.45, compases: ["8..7.."], notas: ["r..q.."], adorno: true },
    { voz: "platillo", desde: 0.45, compases: ["8.....", "......", "......", "......"], cierre: "...8.." },
    // Al final la caja rellena entre golpe y golpe, bajito.
    { voz: "redoble", desde: 0.62, compases: [".4..4.", ".4.34."], adorno: true },
  ],
  // Frases cortas y pegadas, con un hueco al final donde contestan la caja y las botas.
  melodia: {
    voz: "metal",
    desde: 0.2,
    empieza: ["xxxx--", "xx.x-x", "x.xxxx"],
    contesta: ["x.xx--", "x..x--", "xx.x--"],
    abre: "x..x--",
    cierra: "x.xx--",
    registro: [0, 5],
    segunda: { desde: 0.5, voz: "cana", grados: 5 },
  },
  vueltas: [
    ["AM", "AM", "C", "G", "AM", "AM", "EM", "AM"],
    ["AM", "C", "G", "AM", "AM", "C", "EM", "AM"],
    ["C", "G", "AM", "AM", "C", "G", "EM", "AM"],
  ],
};

const taquirari: Ritmo = {
  id: "taquirari",
  compas: "2/4",
  pulso: 87,
  trim: 2.76,
  filas: [
    { voz: "bombo", compases: ["*..56..."], cierre: "*..56.7." },
    // Una corchea y dos semicorcheas por tiempo: el galope que lo hace saltarín.
    { voz: "redoble", compases: ["6.346.34"], cierre: "6.346789" },
    { voz: "bajo", compases: ["9...7..."], notas: ["r...q..."] },
    // Abajo, abajo, arriba y la palma, que acá es el rasgueo más fuerte.
    { voz: "rasgueo", compases: ["6.6.9.6."] },
    { voz: "rasgueo-sube", desde: 0.18, compases: ["...5...5"] },
    { voz: "aro", desde: 0.4, compases: ["....7..."] },
    { voz: "palmas", desde: 0.55, compases: ["....8...", "....8.6."], adorno: true },
    { voz: "platillo", desde: 0.72, compases: ["7.......", "........", "........", "........"] },
  ],
  melodia: {
    voz: "cana",
    desde: 0.24,
    empieza: ["x.x.x.x.", "xxxxxxxx", "xx.xx.x.", "x..xxxxx"],
    contesta: ["x...x.x.", "xxxxx...", "xx.xx.x."],
    abre: "x.....--",
    cierra: "x.....--",
    registro: [2, 9],
    segunda: { desde: 0.5, voz: "punteo", grados: -5 },
  },
  vueltas: [
    ["C", "G", "G", "C", "C", "G", "EM", "AM"],
    ["C", "C", "G", "AM", "C", "G", "EM", "AM"],
    ["AM", "C", "G", "C", "AM", "G", "EM", "AM"],
  ],
};

const morenada: Ritmo = {
  id: "morenada",
  compas: "2/4",
  pulso: 88,
  trim: 2.33,
  filas: [
    // La matraca manda el paso: una por tiempo, y cada cuatro compases el redoble que lo vuelve a juntar.
    { voz: "matraca", compases: ["9...8...", "9...8...", "9...8...", "9...8.67"], cierre: "9.7.8.89" },
    // El peso va entero en el uno. El segundo tiempo queda libre para el platillo.
    { voz: "bombo", compases: ["*.......", "*.....6.", "*.......", "*.....6."], cierre: "*...8.9." },
    { voz: "tuba", compases: ["9...7...", "9...7.6."], notas: ["r...q...", "r...q.o."] },
    { voz: "bajo", compases: ["9...5..."], notas: ["r...q..."] },
    { voz: "platillo", desde: 0.2, compases: ["....7...", "....7...", "....7...", "....8..."], cierre: "7...9..." },
    // La caja marcha sobre el tiempo, al revés que en el caporal.
    { voz: "redoble", desde: 0.3, compases: ["5...5.44", "5...5...", "5...5.44", "5...5..."], cierre: "4.4.5.5.66778899" },
    // Cuatro compases sin el relleno y cuatro con él.
    { voz: "redoble", desde: 0.5, compases: ["........", "........", "........", "........", "..4...3.", "..4.4.33", "..4...3.", "..4.4.33"], adorno: true },
    // En la recta la matraca llena las corcheas, como cuando la comparsa entera la hace girar.
    { voz: "matraca", desde: 0.62, compases: ["..5...5."], adorno: true },
  ],
  // Una frase larga: dos compases que caminan y una nota que se queda.
  melodia: {
    voz: "metal",
    desde: 0.16,
    empieza: ["x.x...x.", "x...x.x.", "x.x.x.x."],
    contesta: ["x.....--", "x...x...", "x.....x."],
    abre: "x.....--",
    cierra: "x.....--",
    registro: [0, 6],
    segunda: { desde: 0.36, voz: "metal", grados: -2 },
  },
  vueltas: [
    ["AM", "AM", "G", "G", "C", "C", "EM", "AM"],
    ["AM", "G", "C", "AM", "AM", "G", "EM", "AM"],
    ["C", "C", "G", "AM", "C", "C", "EM", "AM"],
  ],
};

const kullawada: Ritmo = {
  id: "kullawada",
  compas: "2/4",
  pulso: 84,
  trim: 2.63,
  filas: [
    { voz: "bombo", compases: ["*...7.5."], cierre: "*..57.7." },
    // El galope con puntillo del huayño, el del paso saltado.
    { voz: "rasgueo", compases: ["9...7..."] },
    { voz: "rasgueo-sube", compases: ["...6..6."] },
    { voz: "bajo", compases: ["9...7.6."], notas: ["r...r.q."] },
    { voz: "cascabel", desde: 0.12, compases: ["......7."] },
    { voz: "aro", desde: 0.3, compases: ["...5..6."] },
    { voz: "platillo", desde: 0.45, compases: ["....7...", "....7.5."] },
    { voz: "redoble", desde: 0.55, compases: ["...45.5."], cierre: "4.456789", adorno: true },
    { voz: "tuba", desde: 0.62, compases: ["8...7..."], notas: ["r...q..."], adorno: true },
  ],
  melodia: {
    voz: "cana",
    desde: 0.16,
    empieza: ["xxxxxx.x", "xx.xxx.x", "x..xx.x."],
    contesta: ["xx.xxx.x", "x...--xx", "x..xx.x."],
    abre: "x.....--",
    cierra: "x.x.x...",
    registro: [2, 9],
    segunda: { desde: 0.4, voz: "metal", grados: -5 },
  },
  vueltas: [
    ["AM", "AM", "C", "G", "C", "G", "EM", "AM"],
    ["C", "C", "G", "AM", "C", "G", "EM", "AM"],
    ["AM", "C", "C", "G", "AM", "C", "EM", "AM"],
  ],
};

const cueca: Ritmo = {
  id: "cueca",
  compas: "6/8",
  pulso: 80,
  trim: 2.77,
  filas: [
    // El parche va en tres por cuatro y el aro en seis por ocho: ese cruce es la cueca.
    { voz: "bombo", compases: ["5.9.8."], cierre: "5.9.89" },
    { voz: "aro", compases: ["7..7.."] },
    { voz: "rasgueo", compases: ["8.7..."] },
    { voz: "rasgueo-sube", compases: ["...57."] },
    { voz: "bajo", compases: ["7.8.6."], notas: ["r.q.o."] },
    { voz: "palmas", desde: 0.45, compases: ["7..7.."], cierre: "7..777", adorno: true },
    { voz: "redoble", desde: 0.55, compases: ["..5.5.", "..5.55"] },
    { voz: "platillo", desde: 0.72, compases: ["6.....", "......"], adorno: true },
  ],
  melodia: {
    voz: "punteo",
    desde: 0.12,
    empieza: ["x..xx.x...x.", "x.x.x.x...x.", "x.x...x...x."],
    contesta: ["x.......----", "x..xx.x.x.x.", "x...x.x.x.x."],
    abre: "x.......----",
    cierra: "x.......----",
    registro: [0, 8],
    segunda: { desde: 0.34, voz: "cana", grados: 0 },
  },
  vueltas: [
    ["AM", "G", "C", "C", "G", "G", "EM", "AM"],
    ["AM", "AM", "G", "C", "C", "G", "EM", "AM"],
    ["C", "G", "C", "AM", "C", "G", "EM", "AM"],
  ],
};

const saya: Ritmo = {
  id: "saya",
  compas: "2/4",
  pulso: 120,
  trim: 2.3,
  filas: [
    // El tambor mayor va en dos y pesa en el segundo tiempo: dos negras, y cada tanto una negra con dos corcheas y dos corcheas con una negra.
    { voz: "bombo", compases: ["7...*...", "7...*...", "7...7.7.", "7.7.*..."] },
    // El menor contesta en los huecos que deja.
    { voz: "tambor", compases: ["......88", "......88", "..88....", "......88"], cierre: "..88..88" },
    // La cuancha va y viene en corcheas. Raspa en los coros y calla en la copla: cuatro compases sí y cuatro no.
    { voz: "guira-larga", compases: ["8...8...", "8...8...", "8...8...", "8...8...", "........", "........", "........", "........"] },
    { voz: "guira", compases: ["..6...6.", "..6...6.", "..6...6.", "..6...6.", "........", "........", "........", "........"] },
    { voz: "cascabel", compases: ["7.......", "7.......", "7.......", "7...5..."] },
    { voz: "tambor", desde: 0.5, compases: ["..4..4..", "..4..4..", ".....4..", "..4..4.."] },
  ],
  // La saya se canta: ni zampoña ni bronces. El coro va en tresillos sobre los tambores en dos.
  melodia: {
    voz: "canto",
    desde: 0.2,
    empieza: ["xx..x."],
    contesta: ["xx..x.", "x..x.."],
    abre: "x...--",
    cierra: "x..x..",
    registro: [-2, 3],
    segunda: { desde: 0.42, voz: "canto", grados: -2 },
  },
  vueltas: [
    ["AM", "AM", "G", "AM", "AM", "AM", "G", "AM"],
    ["AM", "AM", "C", "G", "AM", "AM", "G", "AM"],
    ["AM", "G", "AM", "G", "AM", "G", "G", "AM"],
  ],
};

const cumbia: Ritmo = {
  id: "cumbia",
  compas: "2/4",
  pulso: 94,
  trim: 2.47,
  filas: [
    { voz: "bombo", compases: ["*......."], cierre: "*....78." },
    // El llamador en cada contratiempo: el pulso que se baila.
    { voz: "tambor", compases: ["..8...8."] },
    // La guacharaca, larga y dos cortas en cada tiempo.
    { voz: "guira", compases: ["8.568.56"] },
    { voz: "bajo", compases: ["9.......", "9.....7."], notas: ["r", "q.....r."] },
    { voz: "rasgueo-sube", desde: 0.18, compases: ["..7...7."] },
    { voz: "aro", desde: 0.4, compases: ["7...5.5."] },
    { voz: "palmas", desde: 0.55, compases: ["....8..."], adorno: true },
    { voz: "platillo", desde: 0.72, compases: ["7.......", "........", "........", "........"] },
  ],
  melodia: {
    voz: "punteo",
    desde: 0.14,
    empieza: ["x.x..x.x", "x..x..x.", "x.xxx.x."],
    contesta: ["..x.x.x.", "x..x..x.", "x.x..x.."],
    abre: "x..x....",
    cierra: "x.x.x...",
    registro: [0, 8],
    segunda: { desde: 0.4, voz: "cana", grados: 0 },
  },
  vueltas: [
    ["AM", "AM", "G", "G", "C", "C", "EM", "AM"],
    ["AM", "AM", "C", "C", "G", "G", "EM", "AM"],
    ["AM", "C", "G", "AM", "AM", "C", "EM", "AM"],
  ],
};

const marinera: Ritmo = {
  id: "marinera",
  compas: "6/8",
  pulso: 88,
  trim: 2.28,
  filas: [
    // El cajón en tres por cuatro: el agudo en el uno, y grave y agudo en el dos y en el tres.
    { voz: "cajon-agudo", compases: ["9..6.6"], cierre: "9.6767" },
    { voz: "cajon-grave", compases: ["..*.9."] },
    // Las palmas en los dos pulsos del seis por ocho.
    { voz: "palmas", desde: 0.18, compases: ["7..7.."] },
    { voz: "rasgueo", compases: ["8..7.."] },
    { voz: "rasgueo-sube", desde: 0.16, compases: ["..5..6"] },
    { voz: "bajo", compases: ["6.8.7."], notas: ["r.r.q."] },
    { voz: "redoble", desde: 0.42, compases: ["5.445.", "5.4454"], cierre: "444455667789" },
    { voz: "bombo", desde: 0.55, compases: ["..9.7."] },
    { voz: "platillo", desde: 0.62, compases: ["7.....", "......"] },
  ],
  melodia: {
    voz: "punteo",
    desde: 0.12,
    empieza: ["xxxx.x", "x.xx.x", "xxxxx."],
    contesta: ["x.x.x.", "x.xx.x", "xxxx.."],
    abre: "x.xx..",
    cierra: "xxxx..",
    registro: [0, 7],
    segunda: { desde: 0.36, voz: "metal", grados: 0 },
  },
  vueltas: [
    ["AM", "EM", "AM", "G", "C", "G", "EM", "AM"],
    ["AM", "AM", "G", "G", "C", "C", "EM", "AM"],
    ["C", "C", "G", "G", "AM", "EM", "EM", "AM"],
  ],
};

export const TABLAS: Readonly<Record<RitmoId, Ritmo>> = { caporal, taquirari, morenada, kullawada, cueca, saya, cumbia, marinera };
