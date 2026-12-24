/**
 * Qué lee la sala en un nombre: de mujer, de varón o nada seguro. Sirve solo para no ponerle a alguien un pelo que confunda, y
 * nunca sale de esta carpeta: no se escribe, no se guarda, no se manda y no lo mira ninguna otra parte del sitio.
 *
 * Sale solo del texto, en el aparato de quien mira, con el final de cada palabra (`nombres.ts`). Primero mira si la fila empieza con
 * un nombre o con un apellido (QUISPE MAMANI JUAN), y después de quién es ese nombre. Ante la duda no contesta, y entonces la persona
 * lleva piezas que le quedan a cualquiera: mejor neutro que errado. Cada fila se lee sola: lo que se lee en alguien no depende de los
 * demás de la lista, y es lo mismo en su celular. Las vueltas para que no haya dos iguales las da `lista.ts`.
 *
 * Cambiar algo de acá, o la tabla, le cambia la figura a quien cambie de lectura. Se hizo el 24 de diciembre de 2026, a las pocas horas
 * de salir, porque dudaba con la mitad de la gente y a muchos varones les tocaba el pelo suelto. Medido contra los registros, ahora lee
 * bien a 95 de cada 100, duda con 5 y se equivoca con dos de cada mil. Con el apellido adelante lee bien a 93, duda con 6 y se equivoca
 * con menos de uno. De acá en más, solo con un motivo así de grande.
 */
import { DE_QUIEN, QUE_ES } from "./nombres";

export type Lectura = "f" | "m" | "";

const tabla = (finales: Readonly<Record<string, string>>): ReadonlyMap<string, string> => new Map(Object.keys(finales).flatMap((clase) => (finales[clase] as string).split(" ").map((final) => [final, clase] as const)));
const QUIEN = /* @__PURE__ */ tabla(DE_QUIEN), QUE = /* @__PURE__ */ tabla(QUE_ES);
/** Lo que dice el final más largo que esté en la tabla. Ninguno tiene más de veinte letras. */
const busca = (en: ReadonlyMap<string, string>, palabra = ""): string => {
  for (let resto = `^${palabra.slice(-20)}`; resto; resto = resto.slice(1)) {
    const clase = en.get(resto);
    if (clase !== undefined) return clase;
  }
  return "";
};
/** De quién es un nombre de pila. */
const deQuien = (palabra?: string): Lectura => busca(QUIEN, palabra) as Lectura;
/** "a" si es un apellido, "p" si es un nombre de pila, o vacío si puede ser las dos cosas. */
const queEs = (palabra?: string): string => busca(QUE, palabra);

/** Los que van adelante. Sra. y Doña ya dicen de quién es, y Sr. y Don también. Los demás no: tampoco si sigue un nombre o un apellido. */
const TITULO = /* @__PURE__ */ tabla({ f: "sra srta dra profa dona seno", m: "sr don", "": "lic ing dr prof arq abg mgr msc sc phd ph univ" });
/** Una mesa, una cuenta, una pareja o Los del fondo: no es una persona. */
const NO_ES_UNA_PERSONA = /[\d@_&]| (?:y|and) |^(?:el|l[ao]s?|equipo|grupo|mesa|curso|familia|pareja|club|colegio)\b/;
/** El número de orden de una planilla, el (2) de dos que se llaman igual, y lo que sigue a de, del, de la o de los, que es apellido o devoción. */
const DE_MAS = /^\d+\W*| \(\d+\)$| ?\b(?:del?(?: l[ao]s?)? [a-z]+|diez)\b/g;

/** Qué lee la sala en este nombre, ya normalizado, sin tildes y en minúsculas. */
export function leerNombre(nombre: string): Lectura {
  // Una letra suelta es una inicial, y no dice nada.
  const texto = nombre.replace(DE_MAS, ""), todas = NO_ES_UNA_PERSONA.test(texto) ? [] : (texto.match(/[a-z]+/g) ?? []), enteras = todas.filter((p) => p[1]);
  let desde = 0, titulo: string | undefined;
  while ((titulo = TITULO.get(enteras[desde] ?? "-")) !== undefined) {
    if (titulo) return titulo as Lectura;
    desde++;
  }
  const palabras = enteras.slice(desde), [primera] = palabras, ultima = palabras[palabras.length - 1], suya = deQuien(primera), una = queEs(primera), otra = queEs(ultima);
  // Una sola palabra, si es un apellido, no dice de quién es, y después de un título o de una inicial casi siempre lo es (Dr. Paz, C. Laura).
  // Con la inicial detrás es el nombre: Laura M. es como se ve a la gente en una campaña.
  if (palabras.length < 2) return una === "a" || (todas[0] !== primera && una !== "p") ? "" : suya;
  // Va con el apellido adelante si empieza con uno, o si termina con un nombre y no se sabe qué es la primera palabra.
  if (una === "a" || (!una && otra === "p")) {
    const pila = palabras.find((p, i) => i && queEs(p) === "p") ?? palabras[palabras.length > 2 ? 2 : 1];
    return queEs(pila) === "a" ? "" : deQuien(pila);
  }
  // Empieza con un nombre. Si la última palabra también puede ser uno, y de lo contrario, no se sabe cuál es el suyo. María y José van con cualquiera.
  const contraria = otra === "a" || (una && !otra) || /^(?:maria|jose)$/.test(ultima as string) ? "" : deQuien(ultima);
  return contraria && contraria !== suya ? "" : suya;
}
