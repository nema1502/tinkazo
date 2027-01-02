import { conPunto, deLaLista, dicePoco, esApodo, type FormasDeNombre, formasDeNombres, LARGO_GRUPO, primeraPalabraDe, sinAdornos, sinTramos } from "../games/formas-de-nombre";

/**
 * Los nombres de la foto cuando son varios y no entran completos: el primer nombre y el primer apellido de cada uno, con la misma regla
 * de los juegos (`games/formas-de-nombre.ts`), que es la única que acorta un nombre. Para una sola persona no se usa: ahí va siempre el
 * nombre como se anotó.
 */

const llano = (palabra: string): string => palabra.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");

/** Entre dos palabras, estas pueden ser el segundo nombre o el primer apellido (las dudosas de los juegos). */
const DUDOSOS = new Set("cruz flores paz martin santos vicente victoria franco simon laura rosario".split(" "));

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

/** Con los apellidos adelante, como en una lista de asistencia (Quispe Mamani Juan Carlos): con la regla de siempre quedaba sin su nombre. */
function apellidosAdelante(nombre: string): boolean {
  const ws = sinAdornos(nombre).split(" ");
  return /,\s/.test(nombre.trim()) || (ws.length > 3 && !deLaLista(ws[0] ?? "") && ws.slice(-2).every(deLaLista));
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

const esGrupoLargo = (f: FormasDeNombre): boolean => f.inicial === f.apellido && Array.from(f.entero).length > LARGO_GRUPO;

/**
 * Cómo se acorta cada grupo largo, de más a menos, si con los nombres enteros no se ven todos: nombrar a uno solo y «1 más» es peor que
 * cortarlos. Las demás personas ya tienen su forma breve, y van sin nada. Cada nombre se mira solo: en la lista, a dos personas que se
 * leerían igual la regla les deja la misma forma en todas partes, como a un grupo, y se les iba el apellido.
 */
export function gruposDeApuro(nombres: readonly string[]): string[][] {
  const cortos = deLargoACorto(nombres);
  return nombres.map((nombre, i) => (formasDeNombres([nombre]).some(esGrupoLargo) ? (cortos[i] ?? []).slice(1) : []));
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
 * con la suya, nunca los dos: «G. M.» no es nadie. Con los apellidos adelante quedan el primero y el nombre. Un grupo se corta del final, porque lo que lo nombra va adelante, y si así se confunde con otro conserva su última palabra.
 */
export function masCortos(nombre: string): string[] {
  const partes: string[] = [], salen: string[] = [];
  // En un alfabeto sin mayúsculas (el árabe) una letra con punto no es la inicial de nadie, y lo que va junto es un nombre, no un grupo.
  const conIniciales = nombre.toLowerCase() !== nombre.toUpperCase(), grupo = conIniciales && primeraPalabraDe(nombre).includes(" ");
  // «de la Vega» va junto. De un grupo la primera es solo Familia: lo que sigue se cuenta aparte.
  for (let resto = nombre; resto; resto = resto.slice((partes[partes.length - 1] ?? "").length + 1)) partes.push(grupo && resto === nombre ? (nombre.split(" ")[0] ?? "") : primeraPalabraDe(resto));
  const primera = partes[0] ?? "", ultima = partes[partes.length - 1] ?? "", medio = partes.slice(1, -1), solo = partes.length < 2;
  if (apellidosAdelante(nombre)) return [`${primeraPalabraDe(nombre)} ${(nombre.split(", ")[1] ?? nombre.split(" ").slice(-2).join(" ")).split(" ")[0]}`];
  const inicial = (p: string): string => conPunto(p.split(" ").pop() ?? "");
  if (grupo) for (let n = partes.length - 1; n > 1; n--) salen.push(partes.slice(0, n).join(" "));
  if (medio.length > 0) salen.push(...(conIniciales ? [[primera, ...medio.map(inicial), ultima].join(" ")] : []), `${primera} ${ultima}`);
  const guion = nombre.lastIndexOf("-");
  if (guion > 0 && ultima.includes("-")) salen.push(solo ? nombre.slice(0, guion) : `${primera} ${ultima.slice(0, ultima.lastIndexOf("-"))}`);
  if (!solo && conIniciales && !grupo) salen.push(...(/^\p{L}/u.test(ultima) ? [`${primera} ${inicial(ultima)}`] : []), ...(/^\p{L}\.$/u.test(ultima) ? [] : [`${inicial(primera)} ${ultima}`]));
  return salen.filter((x, i) => x !== nombre && salen.indexOf(x) === i);
}

/** Cada nombre de la lista seguido de sus formas más cortas, sin las que también podrían ser de otra persona: dos con la misma no se distinguen. */
export function deLargoACorto(nombres: readonly string[]): string[][] {
  const suyas = nombres.map(masCortos), dichas = [...nombres, ...suyas.flat()].map(llano);
  return suyas.map((van, i) => [nombres[i] ?? "", ...van.filter((x) => dichas.indexOf(llano(x)) === dichas.lastIndexOf(llano(x)))]);
}
