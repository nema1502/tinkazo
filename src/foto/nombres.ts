import { comienzoDeGrupo, conPunto, deLaLista, dicePoco, esApodo, esSociedad, type FormasDeNombre, formasDeNombres, LARGO_GRUPO, primeraPalabraDe, sinAdornos, sinTramos } from "../games/formas-de-nombre";

/**
 * Los nombres de la foto cuando son varios y no entran completos: el primer nombre y el primer apellido de cada uno, con la misma regla
 * de los juegos (`games/formas-de-nombre.ts`), que es la única que acorta un nombre. Para una sola persona no se usa: ahí va siempre el
 * nombre como se anotó.
 */

const llano = (palabra: string): string => palabra.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");

/** Entre dos palabras, estas pueden ser el segundo nombre o el primer apellido (las dudosas de los juegos). Las primeras se usan más de nombre. */
const DE_NOMBRE = "martin vicente victoria simon laura rosario".split(" ");
const DUDOSOS = new Set([...DE_NOMBRE, ..."cruz flores paz santos franco".split(" ")]);

/** Nombres de pila que la lista de los juegos no tiene, porque algunos también son apellido: quien empieza con uno tiene su nombre adelante. */
const EMPIEZA_CON_SU_NOMBRE = new Set([...DE_NOMBRE, ...(
  "abraham agustina ariel aurora barbara beto bernardo betty blanca brenda brian bryan carla carmelo carola celia clara damian dante dario delia denise deysi diana " +
  "dina domingo dora doris edmundo eliana elias eliseo elmer elsa elvira emiliano emma erick estela eusebio eva ezequiel facundo fatima federico felix fermin flavia " +
  "flora gaston genaro gilberto giovanni gloria gregorio griselda heriberto hilaria hilda irene irma isidro ismael israel ivana ivonne jacinto jacqueline jaime " +
  "janeth jeremias jessica jhonatan joana johana johnny jonas justina justino karina karla katherine leandro leonel leonor lino lorenzo lucas luciana luciano lucio " +
  "macarena magali marcia marcos mariana mariano marianela marina maritza marlene mary mateo matilde maximiliano maximo melissa micaela mirtha nadia nancy nataly " +
  "nelson nora octavio olivia pamela pascual paula paulina percy porfirio ramon rebeca regina remigio renzo roger romina rosalia rosario rosemary " +
  "rosmery rufino sabrina salome salvador santiago sara saul severino sixto soledad tadeo teodoro teofilo thiago tito tomas tomasa trinidad valentin vania " +
  "vilma wilber wilma wilson yamil yasmin yolanda zenon zoila"
).split(" ")]);

/**
 * Si lo que quedó como apellido es una de las dudosas, venía justo después del nombre y detrás hay más, puede ser el segundo nombre: va
 * también lo que sigue, para no perder el apellido. `null` si no hay duda. Se mira lo que la regla dejó, sin tratamiento, emojis, apodo ni
 * paréntesis, y si no se encuentra va el nombre como se anotó.
 */
function conSuApellido(nombre: string): string | null {
  const f = formasDeNombres([nombre])[0], [primero = "", segundo = "", ...mas] = f?.apellido.split(" ") ?? [];
  if (!f || mas.length > 0 || !DUDOSOS.has(llano(segundo))) return null;
  const palabras = sinTramos(sinAdornos(nombre)).split(/\s+/u).filter((p, j) => /\p{L}/u.test(p) && (j === 0 || !esApodo(p))), i = palabras.indexOf(primero);
  if (i < 0 || !palabras.includes(segundo)) return nombre;
  if (palabras[i + 1] !== segundo || i + 2 >= palabras.length) return null;
  return f.dosApellidos === f.apellido ? nombre : f.dosApellidos;
}

/** Lo mismo con el apellido en su inicial, para donde no entra: «José Martín Q.». */
function conSuInicial(nombre: string): string | null {
  const ws = conSuApellido(nombre)?.split(" ");
  return ws ? [...ws.slice(0, 2), conPunto(ws[ws.length - 1] ?? "")].join(" ") : null;
}

/** El nombre con duda en su forma más corta para la foto, con sus dos apellidos posibles: «Juan Flores M.», «Guadalupe V. Fernández». */
function conDudaCorto(nombre: string): string[] {
  const [uno = "", dos = "", ...resto] = conSuApellido(nombre)?.split(" ") ?? [];
  return resto.length === 0 ? [] : [DE_NOMBRE.includes(llano(dos)) ? [uno, conPunto(dos), ...resto].join(" ") : (conSuInicial(nombre) ?? "")];
}

/**
 * Con los apellidos adelante, como en una lista de asistencia (Quispe Mamani Juan Carlos, Quispe Mamani Juan): con la regla de siempre
 * quedaba sin su nombre. Con tres palabras, las tres tienen que ser de una sola persona: ni un grupo, ni «Beto y Juan», ni «Dr. Juan Carlos».
 */
function apellidosAdelante(nombre: string): boolean {
  const ws = sinAdornos(nombre).split(" "), [uno = "", dos = "", tres = ""] = ws;
  // «Asociación de Artesanas, Artesanos y Tejedoras» es una lista, no un apellido.
  if (comienzoDeGrupo(ws)) return false;
  if (/,\s/.test(nombre.trim())) return true;
  // «Gloria Mamani Rosa» termina en un nombre, pero empieza con el suyo.
  if (deLaLista(uno) || EMPIEZA_CON_SU_NOMBRE.has(llano(uno))) return false;
  if (ws.length > 3) return ws.slice(-2).every(deLaLista);
  return ws.length === 3 && deLaLista(tres) && !ws.some(dicePoco) && primeraPalabraDe(`${dos} ${tres}`) === dos && !formasDeNombres([nombre]).some(vaJunto);
}

/**
 * El primer nombre y el primer apellido. Uno de una o dos palabras queda como está, y uno con duda lleva lo que sigue (`conSuApellido`).
 *
 * Un grupo o una empresa no tiene primer nombre: su forma es la misma en todas partes, cortada a dos renglones de un juego. Acá se
 * perdía justo lo que lo distingue, que suele ir al final, así que uno largo va entero y la foto lo parte en renglones.
 */
export function nombreBreve(nombre: string): string {
  const f = formasDeNombres([nombre])[0];
  if (f && (esGrupoLargo(f) || apellidosAdelante(nombre))) return f.entero;
  return conSuApellido(nombre) ?? (f?.apellido || nombre);
}

/** La regla no le encontró un apellido: un grupo, una empresa, dos personas en un renglón. Solo vale mirando el nombre solo. */
const vaJunto = (f: FormasDeNombre): boolean => f.inicial === f.apellido;
const esGrupoLargo = (f: FormasDeNombre): boolean => vaJunto(f) && Array.from(f.entero).length > LARGO_GRUPO;

/**
 * Las formas más cortas de cada nombre para la foto, de más a menos: la breve y, a un grupo, las que dicen qué es y cómo se llama
 * («Asociación de Artesanas», «Asociación Virgen»). La foto usa la que se lee más grande, y el nombre entero si ya se lee bien. Cada nombre
 * se mira solo: en la lista, a dos personas que se leerían igual la regla les deja la misma forma en todas partes, como a un grupo.
 */
export function brevesDeLaFoto(nombres: readonly string[]): string[][] {
  const breves = nombresBreves(nombres), cortos = deLargoACorto(nombres, (x) => cortosDeLaFoto(x, nombres.length > 5));
  return nombres.map((nombre, i) => [breves[i] ?? nombre, ...(cortos[i] ?? []).slice(1)].filter((x, k, todas) => x !== nombre && todas.indexOf(x) === k));
}

function cortosDeLaFoto(nombre: string, sonMuchos: boolean): string[] {
  if (apellidosAdelante(nombre)) return masCortos(nombre);
  const duda = conDudaCorto(nombre);
  if (duda.length > 0) return duda;
  const limpio = sinAdornos(nombre), ws = limpio.split(" "), { suyo, sociedad } = sinCola(limpio), comienzo = comienzoDeGrupo(ws) || (sociedad ? (ws[0] ?? "") : "");
  // Más corta que la que dice cómo se llama ya no dice nada: «Cooperativa del Sur». Y con dos iniciales seguidas no se entiende.
  if (comienzo) {
    const partes = enPartes(suyo, comienzo), dicen = comoSeLlama(partes), minima = dicen[sociedad ? dicen.length - 1 : 0]?.length ?? 0;
    const van = masCortos(nombre).filter((x) => x.length >= minima && !/\p{L}\. \p{L}\./u.test(x)).sort((a, b) => b.length - a.length);
    // Entre muchos queda poco lugar: «La Asociación… del Mercado Central» es «Mercado Central», y «La Fraternidad de los Caporales de San Simón», «Los Caporales».
    const suyas = partes.slice(1).slice(-2), [, los = "", quienes = ""] = /^de (l[oa]s) (.+)/iu.exec(suyas[0] ?? "") ?? [];
    if (!sonMuchos || !comienzo.includes(" ") || Array.from(limpio).length <= LARGO_GRUPO || !/^del? /iu.test(suyas[0] ?? "")) return van;
    return [...van, ...(quienes ? [`L${los.slice(1)} ${quienes}`] : suyas.length > 1 ? [suyas.map(sinEnlace).join(" ")] : [])];
  }
  if (Array.from(limpio).length <= LARGO_GRUPO || deLaLista(ws[0] ?? "") && !formasDeNombres([nombre]).some(vaJunto)) return [];
  // «Ana Flores y Luis Rojas» son dos: quedan las dos. Y «Las Amigas de la Peña», las Amigas.
  const y = ws.findIndex((p, i) => i > 0 && i < ws.length - 1 && /^(?:y|e|&|and)$/iu.test(p)), primera = primeraPalabraDe(limpio);
  return primera.includes(" ") ? [primera] : y > 0 ? [`${primera} ${ws[y]} ${primeraPalabraDe(ws.slice(y + 1).join(" "))}`] : comoSeLlama(enPartes(sinCola(limpio, true).suyo, "")).slice(0, 1);
}

/** Lo que va al final de un grupo y no dice cómo se llama: un número suelto, o lo que queda colgado al sacar la razón social. */
const COLA = /^(?:(?:#|n[°º.]+)?\d[\d.-]*|n[°º.]+|y|e|&|and|de|-)$/iu;
/**
 * Un grupo o una empresa sin su razón social, sin los números del final y sin lo que va entre paréntesis, que al acortar pasaban por su
 * nombre: «Empresa S.R.L.». Si no queda más que cómo empieza («Restaurante S.A.», «Pérez y Cía.»), va `entero`: no hay qué acortar.
 */
function sinCola(nombre: string, esGrupo = false): { suyo: string; sociedad: boolean; entero: boolean } {
  // «S. R. L.» con espacios es «S.R.L.».
  const ws = sinTramos(nombre).replace(/(\p{L}\.) (?=\p{L}\.(?: |$))/gu, "$1").trim().split(/\s+/u), comienzo = comienzoDeGrupo(ws), minimo = comienzo.split(" ").length + 1;
  let sociedad = false;
  if (ws.length < minimo) return { suyo: nombre, sociedad, entero: !!comienzo };
  for (let w = ws[ws.length - 1] ?? ""; ws.length > minimo && (esSociedad(w) || COLA.test(w)); w = ws[ws.length - 1] ?? "") {
    sociedad ||= esSociedad(w);
    ws.pop();
  }
  const ultima = ws[ws.length - 1] ?? "", entero = esSociedad(ultima) || (sociedad && COLA.test(ultima) && !/\d/.test(ultima));
  return !entero && (comienzo || sociedad || esGrupo) ? { suyo: ws.join(" "), sociedad, entero } : { suyo: nombre, sociedad, entero };
}

/** Una parte sin el artículo ni el «de» que la une: «de los Caporales» es «Caporales». */
const sinEnlace = (parte: string): string => parte.replace(/^(?:(?:del?|la|las|los|el|y|e|of|the|and) )+/iu, "");

/** Un grupo con la parte que dice cómo se llama, sin artículos ni «de»: «Asociación Virgen» y «Asociación Copacabana». La última puede ser «del Sur», así que la anteúltima va primero. */
function comoSeLlama(partes: readonly string[]): string[] {
  const [que, ...suyas] = [partes[0] ?? "", ...partes.slice(1).slice(-2)].map(sinEnlace);
  return suyas.map((p) => `${que} ${p}`);
}

/**
 * La forma breve de cada nombre de la lista. Si dos personas distintas quedarían escritas igual, las dos van completas: con la
 * foto nadie puede dudar de cuál de las dos ganó.
 */
export function nombresBreves(nombres: readonly string[]): string[] {
  const breves = nombres.map(nombreBreve);
  const de = new Map<string, Set<string>>();
  breves.forEach((b, i) => de.set(llano(b), (de.get(llano(b)) ?? new Set()).add(llano(nombres[i] ?? ""))));
  return breves.map((b, i) => ((de.get(llano(b))?.size ?? 0) > 1 ? (nombres[i] ?? "") : b));
}

/**
 * Los nombres de quienes se sumaron, en la pantalla grande de un stand: como en los juegos, con su primer apellido o con la inicial. Ahí hay
 * más lugar que en un juego: si lo que quedó como apellido puede ser un segundo nombre (Ana Victoria Condori), va también lo que sigue.
 * Dos que así se leerían igual van enteros.
 */
function nombresEnPantalla(nombres: readonly string[], conInicial: boolean): string[] {
  const conDuda = nombres.map(conInicial ? conSuInicial : conSuApellido);
  // «De la Cruz» sin nombre no tiene inicial que poner: «De C.» no es nadie. Y «J. Pérez» ya trae la suya: «J. P.» tampoco.
  const salen = formasDeNombres(nombres).map((f, i) => conDuda[i] || (conInicial && primeraPalabraDe(f.apellido) !== f.apellido && !dicePoco(primeraPalabraDe(f.apellido)) ? f.inicial : f.apellido) || (nombres[i] ?? ""));
  // Con los apellidos adelante va entero: cortado como los demás quedaba sin su nombre.
  return salen.map((x, i) => (apellidosAdelante(nombres[i] ?? "") ? sinAdornos(nombres[i] ?? "") : conDuda[i] && salen.indexOf(x) !== salen.lastIndexOf(x) ? (nombres[i] ?? "") : x));
}

/** Con menos ancho que estos un nombre y su apellido no se leen enteros: va el nombre con la inicial, y con menos el nombre solo. */
const ENTRA_ENTERO = 150, ENTRA_LA_INICIAL = 70;
/**
 * Cada nombre de esa pantalla según el ancho de su figura: como en los juegos, el primero con su primer apellido, o con su inicial. Con las
 * figuras más chicas va el nombre solo, y quienes así se leerían igual llevan también la inicial: si no, nadie sabe cuál de las dos es.
 * «Dr.», «Tía» o «J.» solos tampoco dicen quién es: llevan lo que sigue.
 */
export function abreviados(nombres: readonly string[], lado: number): string[] {
  const conMas = nombresEnPantalla(nombres, lado < ENTRA_ENTERO);
  if (lado >= ENTRA_LA_INICIAL) return conMas;
  const solos = formasDeNombres(nombres).map((f, i) => primeraPalabraDe(f.apellido) || (nombres[i] ?? "")), dichos = solos.map(llano);
  return solos.map((x, i) => (!dicePoco(x) && !apellidosAdelante(nombres[i] ?? "") && dichos.indexOf(dichos[i] ?? "") === dichos.lastIndexOf(dichos[i] ?? "") ? x : (conMas[i] ?? x)));
}

/**
 * Cómo se acorta en esa pantalla el que no entra ni en dos renglones, de más a menos. Nunca se va la última palabra sola: es el apellido, o
 * justo lo que lo separa de otra persona. Primero va la del medio con su inicial, después sin ella, y recién ahí el apellido o el nombre
 * con la suya, nunca los dos: «G. M.» no es nadie. Con los apellidos adelante quedan el nombre y el primero. Un grupo se corta del final, porque lo que lo nombra va adelante, y si así se confunde con otro conserva su última palabra.
 */
export function masCortos(escrito: string): string[] {
  // «La Fraternidad…» se acorta sin su artículo: lo que la nombra es lo que sigue.
  const { suyo: limpio, sociedad, entero } = sinCola(sinAdornos(escrito) || escrito), nombre = /^\S+ \S+ /.test(limpio) && comienzoDeGrupo(limpio.split(" ")).includes(" ") ? limpio.slice(limpio.indexOf(" ") + 1) : limpio, salen: string[] = [nombre];
  // En un alfabeto sin mayúsculas (el árabe) una letra con punto no es la inicial de nadie, y lo que va junto es un nombre, no un grupo.
  const conIniciales = nombre.toLowerCase() !== nombre.toUpperCase(), grupo = conIniciales && (sociedad || primeraPalabraDe(nombre).includes(" "));
  const ws = nombre.split(" "), comienzo = comienzoDeGrupo(ws), partes = enPartes(nombre, grupo ? comienzo || (ws[0] ?? "") : "");
  const primera = partes[0] ?? "", ultima = partes[partes.length - 1] ?? "", medio = partes.slice(1, -1), solo = partes.length < 2;
  if (apellidosAdelante(nombre)) return [`${(nombre.split(", ")[1] ?? (deLaLista(ws[1] ?? "") && !dicePoco(ws[1] ?? "") ? (ws[1] ?? "") : ws.slice(ws.length > 3 ? -2 : -1).join(" "))).split(" ")[0]} ${primeraPalabraDe(nombre).replace(/,$/, "")}`];
  if (entero) return [];
  const inicial = (p: string): string => conPunto(p.split(" ").pop() ?? "");
  if (grupo) for (let n = partes.length - 1; n > 1; n--) salen.push(partes.slice(0, n).join(" "));
  if (medio.length > 0) salen.push(...(conIniciales ? [[primera, ...medio.map(inicial), ultima].join(" ")] : []), `${primera} ${ultima}`);
  const guion = nombre.lastIndexOf("-");
  if (guion > 0 && ultima.includes("-")) salen.push(solo ? nombre.slice(0, guion) : `${primera} ${ultima.slice(0, ultima.lastIndexOf("-"))}`);
  if (!solo && conIniciales && !grupo) salen.push(...(/^\p{L}/u.test(ultima) ? [`${primera} ${inicial(ultima)}`] : []), ...(/^\p{L}\.$/u.test(ultima) ? [] : [`${inicial(primera)} ${ultima}`]));
  if (comienzo || sociedad) salen.push(...comoSeLlama(partes));
  // Una empresa se llama como termina: «Empresa Constructora» sola no es ninguna.
  return salen.filter((x, i) => x !== escrito && salen.indexOf(x) === i && (!sociedad || x.endsWith(ws[ws.length - 1] ?? "")));
}

/** Las partes de un nombre: «de la Vega» va junto. De un grupo la primera es solo cómo empieza (Familia): lo que sigue se cuenta aparte. */
function enPartes(nombre: string, comienzo: string): string[] {
  const partes = comienzo ? [comienzo] : [];
  for (let resto = nombre.slice(comienzo ? comienzo.length + 1 : 0); resto; resto = resto.slice((partes[partes.length - 1] ?? "").length + 1)) partes.push(primeraPalabraDe(resto));
  return partes;
}

/** Cada nombre de la lista seguido de sus formas más cortas, sin las que también podrían ser de otra persona: dos con la misma no se distinguen. */
export function deLargoACorto(nombres: readonly string[], cortar = masCortos): string[][] {
  const suyas = nombres.map(cortar), dichas = [...nombres, ...suyas.flat()].map(llano);
  return suyas.map((van, i) => [nombres[i] ?? "", ...van.filter((x) => dichas.indexOf(llano(x)) === dichas.lastIndexOf(llano(x)))]);
}

/** Lo que se prueba debajo de cada figura de la tele, de más largo a más corto. Si nada entra, el nombre solo, y si no dice quién es o es el de dos, entero. */
export function paraLaTele(nombres: readonly string[]): string[][] {
  const solos = nombres.map(primeraPalabraDe);
  return deLargoACorto(nombres).map((formas, i) => [...formas, dicePoco(solos[i] ?? "") || solos.indexOf(solos[i] ?? "") !== solos.lastIndexOf(solos[i] ?? "") ? (nombres[i] ?? "") : (solos[i] ?? "")]);
}
