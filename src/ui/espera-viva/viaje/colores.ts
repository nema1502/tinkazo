/**
 * Los colores del viaje (#626), ya calculados en hex por tema. Sin mezclar en el navegador: hay navegadores que dibujan la espera
 * (saben `:has` y medidas de contenedor) y no saben mezclar, y las figuras saldrían negras.
 *
 * Las recetas mezclan en sRGB los acentos de cada tema con la tinta y el papel del tema claro (#191919 y #fff6e9), así
 * el tono no se da vuelta con el tema. Cada tono tiene cuatro columnas:
 * - `claro` y `oscuro`: lo de adelante (el protagonista, la viajera) y el piso del tema claro,
 * - `claroLejos`: el fondo y el medio del tema claro, con un 60 % del papel (lo lejano se aclara),
 * - `oscuroLejos`: el fondo y el medio de la tardecita, con un 35 % de la noche.
 * El piso del tema oscuro va siempre en un tono oscuro (`PISO_OSCURO`), para que se vea el trazo crema de lo que se
 * para encima.
 *
 * Esta misma tabla arma la hoja de estilos de los colores (`cssDeColores`) y alimenta la prueba de contraste
 * (`colores.test.ts`): lo que se ve es lo que se mide.
 */

import type { EscenaId } from "./ruta";

export const TONOS = [
  "monte",
  "monte-2",
  "tierra",
  "madera",
  "arena",
  "adobe",
  "paja",
  "roca",
  "roca-2",
  "agua",
  "nieve",
  "luz",
  "tronco",
  "pimpollo",
  "bractea",
  "gris",
  "fachada-a",
  "fachada-b",
  "fachada-c",
  "fachada-d",
] as const;
export type Tono = (typeof TONOS)[number];

type Columna = Readonly<Record<Tono, string>>;

/** Lo de adelante en el tema claro. */
const CLARO: Columna = {
  monte: "#09766a",
  "monte-2": "#0e5951",
  tierra: "#ba5d1a",
  madera: "#984e1a",
  arena: "#ffcba1",
  adobe: "#ffbe8c",
  paja: "#ffde89",
  roca: "#ccbbe6",
  "roca-2": "#b6a1e5",
  agua: "#00a896",
  nieve: "#ffffff",
  luz: "#f6efe2",
  tronco: "#467c70",
  pimpollo: "#bf3682",
  bractea: "#f45c5b",
  gris: "#817c77",
  // Las fachadas de la fiesta: magenta, turquesa, naranja y amarillo al 40 % con el papel.
  "fachada-a": "#f6acca",
  "fachada-b": "#99d7c8",
  "fachada-c": "#ffc496",
  "fachada-d": "#ffe39c",
};

/** Lo de adelante en el tema oscuro. */
const OSCURO: Columna = {
  monte: "#18887c",
  "monte-2": "#18665e",
  tierra: "#ba6932",
  madera: "#98582d",
  arena: "#ffd1ad",
  adobe: "#ffc69c",
  paja: "#ffe49b",
  roca: "#dccbf1",
  "roca-2": "#cdb9f4",
  agua: "#17c3b2",
  nieve: "#ffffff",
  luz: "#f6efe2",
  tronco: "#6aa2a6",
  pimpollo: "#d14f94",
  bractea: "#ff7478",
  gris: "#817c77",
  // De noche las fachadas van con la noche: los mismos acentos al 40 %.
  "fachada-a": "#742f5e",
  "fachada-b": "#17585e",
  "fachada-c": "#74422f",
  "fachada-d": "#745e36",
};

/** El fondo y el medio del tema claro: lo lejano, aclarado con el papel. */
const CLARO_LEJOS: Columna = {
  monte: "#6ba99d",
  "monte-2": "#6e988e",
  tierra: "#d69a6d",
  madera: "#c1916d",
  arena: "#ffdcbe",
  adobe: "#ffd5b1",
  paja: "#ffe8af",
  roca: "#e0d2e7",
  "roca-2": "#d3c3e6",
  agua: "#66c7b7",
  nieve: "#fffbf6",
  luz: "#f6efe2",
  tronco: "#90ada0",
  pimpollo: "#d983ab",
  bractea: "#f89994",
  gris: "#b3ada4",
  "fachada-a": "#f6acca",
  "fachada-b": "#99d7c8",
  "fachada-c": "#ffc496",
  "fachada-d": "#ffe39c",
};

/** El fondo y el medio de la tardecita: un 35 % de la noche. Las luces (`luz`) quedan encendidas. */
const OSCURO_LEJOS: Columna = {
  monte: "#175e5e",
  "monte-2": "#18484a",
  tierra: "#814a2e",
  madera: "#6b3f2a",
  arena: "#ae8e7e",
  adobe: "#ae8772",
  paja: "#ae9a72",
  roca: "#978aaa",
  // Con un 32 % de la noche y no un 35 %: así el halo de la viajera se separa de los picos también lavado (3,08).
  "roca-2": "#9182b0",
  agua: "#178581",
  nieve: "#aeacb3",
  luz: "#f6efe2",
  tronco: "#4d6f79",
  pimpollo: "#90396e",
  bractea: "#ae515b",
  gris: "#5c575a",
  "fachada-a": "#742f5e",
  "fachada-b": "#17585e",
  "fachada-c": "#74422f",
  "fachada-d": "#745e36",
};

/** El piso del tema oscuro: los tonos claros se oscurecen hasta que el trazo crema se vea encima. */
const PISO_OSCURO: Partial<Columna> = {
  arena: "#814a2e",
  adobe: "#6b3f2a",
  roca: "#665b77",
  "roca-2": "#605478",
  paja: "#6b3f2a",
};

export const COLUMNAS = { claro: CLARO, oscuro: OSCURO, claroLejos: CLARO_LEJOS, oscuroLejos: OSCURO_LEJOS } as const;

/** Lo que no es un tono del viaje sino de la marca, por tema: la tinta (el trazo), el papel (el halo) y los acentos. */
export const MARCA = {
  claro: { ink: "#191919", paper: "#fff6e9", magenta: "#e93d9c", orange: "#ff7a1a", teal: "#00a896", yellow: "#ffc629", purple: "#6c4ce0" },
  oscuro: { ink: "#f6efe2", paper: "#171126", magenta: "#ff5cb3", orange: "#ff8b3d", teal: "#17c3b2", yellow: "#ffd24d", purple: "#9b7bff" },
} as const;

export type Tema = "claro" | "oscuro";

/** El color de un tono en el piso de cada tema. */
export function enElPiso(tema: Tema, tono: Tono): string {
  if (tema === "claro") return CLARO[tono];
  return PISO_OSCURO[tono] ?? OSCURO_LEJOS[tono];
}

/** Lo que va adelante y que tiene que separarse de lo de atrás: un tono del viaje o un color de la marca. */
export type Relleno = Tono | "magenta" | "orange" | "teal" | "yellow" | "purple" | "ink" | "condor";

/** El color de un relleno de adelante en cada tema. El cóndor va en #191919 en los dos temas. */
export function deAdelante(tema: Tema, relleno: Relleno): string {
  if (relleno === "condor") return "#191919";
  if (relleno in MARCA[tema]) return MARCA[tema][relleno as keyof (typeof MARCA)["claro"]];
  return COLUMNAS[tema][relleno as Tono];
}

/** Una banda del cielo: su color por tema y la fila donde empieza (la franja mide 24 filas). */
export interface Cielo {
  claro: readonly (readonly [string, number])[];
  oscuro: readonly (readonly [string, number])[];
}

/**
 * Lo que necesita la prueba de contraste de cada escena: su cielo, los tonos lejanos que quedan detrás del protagonista
 * y de la viajera, los del piso y los rellenos de adelante.
 */
export interface ColorDeEscena {
  cielo: Cielo;
  detras: readonly Tono[];
  piso: readonly Tono[];
  frente: readonly Relleno[];
}

/** Los cielos y lo que se cruza en cada escena hecha. Cada cielo son bandas planas: parece un degradado y no lo es. */
export const COLOR_DE_ESCENA: Readonly<Partial<Record<EscenaId, ColorDeEscena>>> = {
  carreton: {
    // De día una mañana de arenal. De tarde el atardecer morado, con tres curucusís quietos.
    cielo: {
      claro: [["#fff6e9", 0], ["#ffe5cc", 7], ["#ffcba1", 11]],
      oscuro: [["#171126", 0], ["#453672", 6], ["#5d2850", 11]],
    },
    detras: ["monte", "monte-2", "madera", "paja", "adobe", "arena"],
    piso: ["arena", "adobe"],
    frente: ["madera", "arena", "paja", "luz", "magenta", "ink"],
  },
  toborochi: {
    // Mañana de mayo. De tarde, el atardecer del juego en cuatro bandas, con medio sol crema.
    cielo: {
      claro: [["#fff6e9", 0], ["#fde4e1", 12]],
      oscuro: [["#171126", 0], ["#4c3b7d", 5], ["#5d2850", 10], ["#5d362d", 14]],
    },
    detras: ["monte-2", "nieve"],
    piso: ["monte", "adobe"],
    frente: ["tronco", "pimpollo", "magenta", "luz"],
  },
  comparsa: {
    cielo: {
      claro: [["#fff6e9", 0], ["#fce0e0", 10]],
      oscuro: [["#171126", 0], ["#3f3167", 9]],
    },
    detras: ["adobe", "madera", "tierra"],
    piso: ["adobe", "madera"],
    frente: ["madera", "luz", "teal", "nieve", "paja"],
  },
  cordillera: {
    // Día alto, o el atardecer de la carrera. Los picos no pasan de la fila 7: el cóndor vuela por encima, en el cielo.
    cielo: {
      claro: [["#e6eee1", 0], ["#fff6e9", 6]],
      oscuro: [["#4c3b7d", 0], ["#5d2850", 8], ["#5d362d", 13]],
    },
    detras: ["arena", "paja", "roca-2"],
    piso: ["roca-2"],
    frente: ["condor", "nieve", "magenta"],
  },
  patio: {
    cielo: {
      claro: [["#fff6e9", 0], ["#ffe3ca", 9]],
      oscuro: [["#171126", 0], ["#3f3167", 10]],
    },
    detras: ["adobe", "tierra", "madera"],
    piso: ["roca-2"],
    frente: ["madera", "luz", "magenta", "orange", "yellow", "teal", "purple"],
  },
  fiesta: {
    // De noche, con cuatro estrellitas de cuatro puntas.
    cielo: {
      claro: [["#fff6e9", 0], ["#ffe3ca", 10]],
      oscuro: [["#171126", 0], ["#3f3167", 12]],
    },
    detras: ["fachada-a", "fachada-b", "fachada-c", "fachada-d", "madera"],
    piso: ["adobe", "madera"],
    frente: ["magenta", "luz", "orange", "teal", "yellow", "purple"],
  },
};

const ESPERA = `.espera-viva[data-version="viaje"]`;
const declarar = (col: Partial<Columna>): string =>
  Object.entries(col)
    .map(([k, v]) => `--v-${k}:${v}`)
    .join(";");
const bandas = (b: Cielo["claro"]): string => {
  // Bandas planas: cada color termina donde empieza el siguiente.
  const pasos = b.map(([c, fila], i) => `${c} ${((fila / 24) * 100).toFixed(2)}% ${(((b[i + 1]?.[1] ?? 24) / 24) * 100).toFixed(2)}%`);
  return `--v-cielo:linear-gradient(${pasos.join(",")})`;
};

/** Las reglas de un tema, con el selector de adelante (`antes`) que lo prende. */
function reglas(tema: Tema, antes: string): string {
  const [cerca, lejos] = tema === "claro" ? [CLARO, CLARO_LEJOS] : [OSCURO, OSCURO_LEJOS];
  const piso = tema === "claro" ? CLARO : { ...OSCURO_LEJOS, ...PISO_OSCURO };
  // Lo que solo se ve de día (la nieve de los picos) o de noche (los curucusís, el medio sol, las estrellas).
  const diaNoche = tema === "claro" ? "--v-dia:inline;--v-noche:none" : "--v-dia:none;--v-noche:inline";
  let css = `${antes}${ESPERA}{${declarar(cerca)};${diaNoche}}`;
  css += `${antes}${ESPERA} .v-lejos{${declarar(lejos)}}`;
  css += `${antes}${ESPERA} .v-piso{${declarar(piso)}}`;
  for (const [id, c] of Object.entries(COLOR_DE_ESCENA)) {
    if (c) css += `${antes}${ESPERA} .v-postal[data-escena="${id}"]{${bandas(c.cielo[tema])}}`;
  }
  return css;
}

/**
 * La hoja de estilos de los colores, por tema: el claro de base, y el oscuro con el tema elegido o con el del aparato
 * si nadie eligió el claro (como `styles.css`).
 */
export function cssDeColores(): string {
  const oscuro = `:root[data-theme="dark"] `;
  const delAparato = `:root:not([data-theme="light"]) `;
  return reglas("claro", "") + reglas("oscuro", oscuro) + `@media (prefers-color-scheme: dark){${reglas("oscuro", delAparato)}}`;
}
