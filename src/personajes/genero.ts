/**
 * Qué lee la sala en un nombre de pila: de mujer, de varón o nada seguro. Sirve solo para no ponerle a alguien un pelo que
 * confunda, y nunca sale de esta carpeta: no se escribe, no se guarda, no se manda y no lo mira ninguna otra parte del sitio.
 *
 * Contesta con una lista corta de nombres y, fuera de ella, con la terminación. Sale solo del texto, en el aparato de quien
 * mira. Ante la menor duda no contesta, y entonces la persona lleva piezas que le quedan a cualquiera: mejor neutro que errado.
 *
 * Lo difícil es el orden. En la lista de un curso el apellido va primero (QUISPE MAMANI JUAN), y varios apellidos son también
 * nombres de pila. Por eso cada fila vota, solo con lo que es seguro, si va con el nombre primero o con el apellido primero, y
 * quien arma la lista entera (`lista.ts`) les pasa a las filas que no saben lo que dice la mayoría.
 *
 * Una vez que las figuras estén a la vista esto no se cambia: le cambiaría la figura a quien cambie de respuesta.
 */

export type Lectura = "f" | "m";
/** En mayúscula, si lo dijo la lista de nombres. En minúscula, si lo dijo la terminación. Vacío, si no es seguro. */
export type LecturaConFuente = "F" | "M" | Lectura | "";
/** Cómo está escrita una lista. Sin formato, el nombre se mira solo. Los dos últimos van tal cual al final de la clave. */
export const NOMBRE_PRIMERO = "nombre primero", APELLIDO_PRIMERO = "", EN_DUDA = "?";

/** Los de mujer, los de varón, los que pueden ser de los dos o no son de nadie, y los apellidos comunes que no terminan en -ez ni en -oz. El orden solo busca que comprima mejor. */
const PALABRAS = {
  neutra: "mattia transito isaia toto ibrahima toma grupo bautista familia elia equipo borja nina pato chelo loreto cielo miranda jesus rosario jona caro milagro mustapha paco coco curso misha sasha noa nicola socorro mesa ilya alex lucero",
  apellido: "mamani pinto calle callisaya arce castro mendoza silva espinoza apaza soto chura molina pena condori ajata flores medina copa quiroga quispe ticona carrasco cutipa cardozo coca villca villarroel zurita fuentes mejia coaquira alanoca vaca velasco torres machaca vargas rojas rocha pacheco torrico tarqui diaz aguilar contreras zambrana poma gonzales morales moreno choque choquehuanca huanca duran huallpa cabrera guzman herrera salazar yujra saavedra garcia colque camacho limachi orellana rivera soliz ramos montano chambi ortega ortiz romero",
  f: "majo charo chayo chio kantuta ana pao karina pilar consuelo miriam vero karen nicole carmen noemi rosio karla dolores marisol gladys ma abigail shirley beatriz rosmery belen nayeli soledad luz trinidad lourdes maria mercedes wendy mirian maribel jhoselin mabel jacqueline ines marlene isabel ivonne ingrid erika esther flo wara ester fio killa lizeth elena lizbeth judith janeth edith yaneth evelyn nancy nelly raquel rocio kiara guadalupe ruth elizabeth amparo",
  m: "matias ronald erick adrian felix lucas jonathan felipe ruben huayna richard yerko limbert omar atahualpa papa percy miguel juanca daniel juanpa david gabriel juanma tomas juan andres marco carlos marcos moises manuel joel joshua jose ollanta josue raul seba joaquin sebastian fco cristian fabian oscar christian brayan bryan german hernan henry benjamin elias martin edwin edgar chema tata jorge luis abel jhon edson efrain elvis abraham kevin samuel javier fidel jaime victor grover freddy nelson wilson wilber franz wilmer elmer israel ivan hector rafa gonza rafael jhonny nestor rene isaias ramon walter simon waldo roger isaac",
} as const;
type Clase = keyof typeof PALABRAS;

const CLASE: ReadonlyMap<string, Clase> = /* @__PURE__ */ (() => new Map((Object.keys(PALABRAS) as Clase[]).flatMap((clase) => PALABRAS[clase].split(" ").map((palabra) => [palabra, clase] as const))))();

/** Nombres de pila que también son apellidos comunes: solos no prueban en qué orden está escrita la fila. */
const PILA_O_APELLIDO = /^(?:martin|marcos|simon|elias|isaac|israel|felix|andres|ramon|luz|belen|mercedes|soledad|pilar|dolores)$/;
const TITULO = /^(?:lic|ing|dra?|sr(?:t?a)?|profa?|arq|abg|mgr|msc|univ|dona?|seno)$/;
/** Una mesa, una cuenta o una pareja: no es una persona. */
const NO_ES_UNA_PERSONA = /[\d@_&]| (?:y|and) /;
/** El número de orden de una planilla, y lo que sigue a de, del, de la o de los, que es apellido o devoción. */
const DE_MAS = /^\d+\W*| ?\b(?:del?(?: l[ao]s?)? [a-z]+|diez)\b/g;

/** Lo que dice la lista de una palabra. Las neutras y los apellidos no dicen nada. */
const porLista = (palabra = ""): Lectura | undefined => {
  const clase = CLASE.get(palabra);
  return clase === "f" || clase === "m" ? clase : undefined;
};
/** Lo que dice la terminación, sin las letras de los nombres andinos y con tres letras o más. */
const porTerminacion = (palabra: string): Lectura | undefined => {
  if (palabra.length < 3 || /[kw]|ua$|luc+a$/.test(palabra)) return undefined;
  return palabra.endsWith("a") ? "f" : palabra.endsWith("o") ? "m" : undefined;
};
const lee = (palabra = ""): Lectura | undefined => (CLASE.has(palabra) ? porLista(palabra) : porTerminacion(palabra));
/** Nunca es un nombre de pila: un apellido de la lista o uno que termina en -ez o en -oz. */
const esApellido = (palabra = ""): boolean => CLASE.get(palabra) === "apellido" || /[eo]z$/.test(palabra);
/** Es un nombre de pila y nada más. */
const esDePila = (palabra = ""): boolean => porLista(palabra) !== undefined && !PILA_O_APELLIDO.test(palabra);

/** Una fila leída: sus palabras y qué dice, con lo que es seguro, del orden en que está escrita. */
export interface Fila {
  readonly palabras: readonly string[];
  readonly conTitulo: boolean;
  /** -1 nombre primero, 1 apellido primero, 0,5 si solo lo sugiere un nombre desde la tercera palabra y 0 si no dice nada. */
  readonly voto: number;
  /** El nombre primero no lo confirma nadie más: puede ser un apellido que también es nombre (Samuel Apaza Mayerli). */
  readonly sinConfirmar: boolean;
}

/** Lee un nombre ya normalizado, sin tildes y en minúsculas. */
export function leerFila(nombre: string): Fila {
  const texto = nombre.replace(DE_MAS, "");
  const palabras: string[] = NO_ES_UNA_PERSONA.test(texto) ? [] : [...(texto.match(/[a-z]+/g) ?? [])];
  let conTitulo = false;
  while (TITULO.test(palabras[0] ?? "")) {
    palabras.shift();
    conTitulo = true;
  }
  const primera = palabras[0], dePila = esDePila(primera);
  return {
    palabras, conTitulo,
    voto: dePila ? -1 : esApellido(primera) ? 1
      : palabras.some((p, i) => i > 1 && esDePila(p)) ? 0.5
      : palabras.some((p, i) => i > (palabras.length > 2 ? 1 : 0) && esApellido(p)) ? -1 : 0,
    sinConfirmar: dePila && !esApellido(palabras[palabras.length - 1]) && !(palabras.length > 3 && esDePila(palabras[1])),
  };
}

const conFuente = (palabra: string | undefined, lectura: Lectura): LecturaConFuente => (CLASE.has(palabra ?? "") ? (lectura.toUpperCase() as "F" | "M") : lectura);

/** Si una palabra se lee al revés que la lectura. Lo que no se lee de nada no contradice. */
const contradice = (palabra: string | undefined, lectura: Lectura, como: typeof lee): boolean => (como(palabra) ?? lectura) !== lectura;

/** La lectura con el nombre primero: la primera palabra, si ninguna de las que siguen la contradice. */
function nombrePrimero({ palabras }: Fila): LecturaConFuente {
  const [primera] = palabras, lectura = lee(primera);
  if (!lectura) return "";
  const enLista = porLista(primera);
  return palabras.some((p, i) => i > (enLista ? 1 : 0) && contradice(p, lectura, enLista ? porLista : lee)) ? "" : conFuente(primera, lectura);
}

/** La lectura con el apellido primero: la tercera palabra, o la segunda si son dos. */
function apellidoPrimero({ palabras, conTitulo }: Fila, seguro: boolean): LecturaConFuente {
  const [primera, segunda] = palabras, resto = palabras.slice(palabras.length > 2 ? 2 : 1), pila = resto[0];
  const lectura = lee(pila), deLaPrimera = lee(primera), enLista = CLASE.has(pila ?? "");
  if (!lectura) return "";
  // Si la primera ya decía algo, tiene que decir lo mismo, salvo que solo hablara su terminación y la lista conozca a la otra.
  const pasa = deLaPrimera
    ? (deLaPrimera === lectura && !conTitulo) || (seguro && enLista && !porLista(primera))
    : seguro && (enLista || esApellido(primera));
  if (!pasa || contradice(segunda, lectura, porLista)) return "";
  if (enLista) return resto.some((p, i) => i > 1 && contradice(p, lectura, porLista)) ? "" : conFuente(pila, lectura);
  return resto.every((p) => lee(p) === lectura) ? lectura : "";
}

/** Qué lee la sala en este nombre, ya normalizado. `formato` es el de su lista, o nada si está solo. */
export function leerNombre(nombre: string, formato?: string): LecturaConFuente {
  const fila = leerFila(nombre), { palabras, voto, sinConfirmar, conTitulo } = fila;
  const [primera, segunda] = palabras, ultima = palabras[palabras.length - 1], dePrimera = lee(primera), deUltima = lee(ultima);
  // Una palabra sola es siempre un nombre. El medio voto no le da orden a su fila: ahí decide la lista.
  const orden = segunda === undefined ? -1 : Math.trunc(voto) || (formato === APELLIDO_PRIMERO ? 1 : 0);
  if (orden > 0) return apellidoPrimero(fila, true);
  if (orden < 0) {
    // Fuera de una lista con el nombre primero, la última palabra puede ser el nombre de verdad (Gabriel Mamani Roxana).
    if (formato !== NOMBRE_PRIMERO && deUltima !== dePrimera) {
      const confirmaSola = !CLASE.has(ultima ?? "") && !((ultima ?? "").endsWith("s") && (porLista(segunda) || lee(segunda) === dePrimera));
      if (deUltima || (sinConfirmar && !conTitulo && (formato !== undefined || confirmaSola))) return "";
    }
    return nombrePrimero(fila);
  }
  // En duda contesta solo lo que las dos lecturas no contradicen.
  return apellidoPrimero(fila, false) || (dePrimera !== undefined && lee(palabras[palabras.length > 2 ? 2 : 1]) === dePrimera && !conTitulo ? nombrePrimero(fila) : "");
}
