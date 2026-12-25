/**
 * La gente de muestra de las páginas y del blog: sus muñecos ya hechos imagen, en `public/gente/`. No son personas: cada nombre es la
 * semilla de un dibujo. `node scripts/retratos-del-sitio.mjs` las vuelve a hacer con lo que dice este archivo, y una prueba mira que
 * estén todas y que pesen poco.
 *
 * Van sin fondo, así que cada una sirve para los dos temas.
 */

/** El público de las páginas: todos juntos en una sola imagen, uno al lado del otro. Es lo primero que baja una portada: son pocos y se repiten, y así pesa poco. */
export const GRUPO: readonly string[] = "Ana Flores,Beto Rojas,Diego Cruz,Omar Ortiz,Luis Calle,Elena Condori,Jorge Rocha,Yolanda Tarqui,Rosa Poma,Carla Vargas".split(",");
export const LADO_DEL_GRUPO = 160;

/** Quienes levantan algo, de cuerpo entero. En dorado, solo quien ganó. */
export const LEVANTAN: Readonly<Record<string, { readonly oro: boolean }>> = {
  "Nora Flores": { oro: true }, "Rosa Poma": { oro: false }, "Paola Torrez": { oro: false }, "Lucía Paredes": { oro: false }, "Hugo Choque": { oro: false }, "Carla Vargas": { oro: false }, "Nora Salazar": { oro: false }, "Elena Condori": { oro: false }, "Omar Ortiz": { oro: false }, "Beto Rojas": { oro: false }, "Diego Cruz": { oro: false },
};
export const LADO_DE_QUIEN_LEVANTA = 480;

/** La gente del blog, por su nombre: la cara, la misma saludando y, si ganó, de cuerpo entero y en dorado. */
export const DEL_BLOG: Readonly<Record<string, readonly ("saluda" | "gana")[]>> = { Ana: [], Hugo: [], "Inés": [], Maya: [], Omar: ["saluda"], Paula: ["saluda"], Rosa: ["gana"], Sara: [], Yola: ["saluda"] };
export const LADO_DEL_BLOG = 288;

const enArchivo = (nombre: string): string => nombre.normalize("NFD").replace(/[^A-Za-z ]/g, "").toLowerCase().replaceAll(" ", "-");
export const EL_GRUPO = "/gente/grupo.webp";
/** Los mismos al doble, para un celular de tres puntos por píxel: ahí, detrás de quien se anota, la otra se estiraba y se veía blanda. */
export const EL_GRUPO_FINO = "/gente/grupo-fino.webp";
export const archivoDeQuienLevanta = (nombre: string): string => `/gente/${enArchivo(nombre)}-levanta.webp`;
export const archivoDelBlog = (nombre: string, gesto = ""): string => `/gente/blog-${enArchivo(nombre)}${gesto ? `-${gesto}` : ""}.webp`;

/** El cuadrado de quien levanta algo, en los cuadritos de `personajes/poses.ts`. Dónde va ahí cada cosa lo dice `EN_ALTO`. */
export const CUADRADO = 94;
