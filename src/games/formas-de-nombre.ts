/**
 * La única función que acorta un nombre para dibujarlo.
 *
 * En el juego va el primer nombre y el primer apellido; cuando gana, el nombre completo. Lo que alguien escribió se sella tal
 * cual: acá solo se decide cómo se dibuja. `formasDeNombres` mira la lista entera una sola vez, antes del show, y devuelve las
 * cuatro formas de cada persona con los que se leerían igual ya separados. Sale solo de la lista: no sabe quién gana ni usa el
 * azar, así que la forma no delata a nadie. Sin dependencias, para probarla en Node y usarla desde cualquier parte.
 *
 * La regla entera, con sus ejemplos, está en docs/juegos.md, "Los nombres". La lista de nombres difíciles con la forma que
 * tiene que dar cada uno, en `nombres-dificiles.ts`.
 */

export interface FormasDeNombre {
  /** Como lo escribió la persona: la lista, el cartel de quien gana, la foto, el comprobante. */
  entero: string;
  /** "María Gutiérrez Villarroel": donde hay lugar y hay que encontrarse. */
  dosApellidos: string;
  /** "María Gutiérrez": la forma de siempre en los juegos y en el relator. */
  apellido: string;
  /** "María G.": cuando la de arriba no entra a la letra mínima. Los que chocan con otro quedan en la de arriba. */
  inicial: string;
  /** "María G." también para los que chocan, y "Familia Quispe": solo donde la de arriba no entra y a cada uno lo separa su emblema. */
  conEmblema: string;
}

/** Hasta cuántas letras va entero un grupo o una empresa: dos renglones de un juego. */
export const LARGO_GRUPO = 30;
/** Y lo que queda de uno donde eso no entra: «Familia Quispe». */
const LARGO_GRUPO_CORTO = 16;

const conjunto = (s: string): ReadonlySet<string> => new Set(s.split(/\s+/u).filter(Boolean));

/**
 * Nombres de pila que casi nunca son apellido, sin tildes: con tres palabras, si la del medio es una de estas, el apellido es
 * la última («Ana María Pérez»). Las dudosas (Cruz, Flores, Paz, Martín, Santos, Vicente, Victoria, Franco, Simón, Laura, Rosario) no
 * van: si la lista se equivoca, alguien sale con sus dos nombres y se reconoce igual. Con ellas acá, a «Juan Laura Mamani» se le perdía
 * el apellido de su padre. Donde hay lugar va también lo que sigue (`conSuApellido`, en `foto/nombres.ts`).
 */
const DE_PILA = conjunto(`
  maria ana lucia fernanda elena eugenia patricia isabel carmen luisa teresa alejandra andrea carolina camila daniela gabriela
  paola sofia valeria veronica claudia monica silvia sandra natalia adriana beatriz lorena cecilia marta martha julia juana rosa
  raquel ruth rut noemi miriam lourdes ines consuelo amparo mercedes dolores luz pilar rocio gladys nelly jazmin abigail ximena
  jimena mariela marisol yesenia wendy evelyn ingrid karen kelly nicole michelle stephanie estefania milagros belen catalina
  florencia agustina antonella valentina martina renata emilia isabella guadalupe maribel noelia roxana tatiana vanessa viviana
  zulema esther edith judith elizabeth lizeth jhoselin yovana susana silvana tania margarita cristina angela angelica erika diana
  fabiola liliana yolanda alicia amalia josefina magdalena graciela leticia lidia norma olga rita sonia virginia angeles araceli
  jose carlos luis alberto antonio fernando eduardo enrique javier alejandro manuel francisco miguel jorge pedro pablo juan mario
  roberto ricardo rodrigo sergio david daniel gustavo hugo ivan julio marco mauricio raul rene victor freddy jhonny
  edwin edgar alvaro boris cristian christian gonzalo gerardo hector ignacio joaquin kevin leonardo matias orlando rafael ramiro
  ruben samuel sebastian vladimir walter william willy adrian armando arturo benjamin bruno cesar emilio esteban felipe guillermo
  jesus jonathan josue marcelo omar patricio rolando isaac moises alex alexander angel dario efrain eloy ernesto fabian fidel
  grover jhon john nestor ronald rudy yerko limbert wilfredo alfredo augusto agustin andres diego gabriel oscar humberto german
  hernan joel adolfo rodolfo reynaldo ronaldo osvaldo oswaldo lizandro rogelio marcela
`);
/** Lo que se pega a la palabra que sigue: «de la Vega», «van der Berg» y «San Martín» son un solo apellido. */
const ENLACES = conjunto("de del da do das dos di du van von san santa la las los le");
const SIGUE_ENLACE = conjunto("la las los lo el der den ten san santa");
/** «de los Ángeles», «del Carmen»: parte del nombre de pila cuando después viene un apellido. «de la Cruz» y «de la Paz» no: son apellidos. */
const DEVOCIONES = conjunto("angeles carmen rosario pilar milagros cielo valle socorro consuelo rocio lourdes fatima guadalupe jesus dolores mercedes asuncion concepcion remedios soledad nieves mar");
/** Los tratamientos: se sacan si detrás quedan dos palabras o más. «Doña Zoila» queda como está. */
const TRATOS = conjunto("dr dra doctor doctora lic licda licenciado licenciada ing ingeniero ingeniera arq abg abog prof profe profesor profesora don dona sr sra srta senor senora senorita hno hna padre pbro fray sor mg msc mag phd cnel cap tte sgto gral mr mrs ms miss");
const PARENTESCOS = conjunto("mama papa abuela abuelo abuelita abuelito tia tio hijo hija hermana hermano esposa esposo novia novio mum mom dad grandma grandpa aunt uncle");
/** Cómo empieza el nombre de un grupo o una empresa, y cómo termina. No se acortan: «Familia M.» no es nadie. */
const GRUPOS = conjunto(`familia fam family fraternidad comparsa club panaderia grupo equipo empresa compania cia asociacion cooperativa colegio escuela
  unidad curso universidad instituto fundacion restaurante restaurant tienda farmacia ferreteria libreria sindicato junta iglesia hotel hostal
  cafeteria cafe pizzeria taller centro banda mesa team company group the los las`);
const ARTICULOS = conjunto("la el los las the");
const SOCIEDADES = conjunto("srl sa ltda sas sac inc llc ltd cia corp");
const Y = conjunto("y e");
const UNE_GRUPO = conjunto("& + / and con with");
/** Con qué no puede terminar un nombre cortado. Los tres del final son del árabe: «siervo de», «padre de» y «madre de» no son nadie solos. */
const CUELGA = conjunto(`de del la las los el y e and of the & - da do dos das di van von der para con san santa santo ${"عبد أبو ابو أم".normalize("NFD")}`);

const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u{E0020}-\u{E007F}️⃣]|‍(?=\p{Extended_Pictographic})/gu;
/** El nombre escrito como lo lee la regla: con las tildes en su letra y sin emojis, que pueden venir pegados a una palabra. */
export const sinAdornos = (nombre: string): string => nombre.normalize("NFC").replace(EMOJI, " ").replace(/\s+/gu, " ").trim();
const LETRA_O_NUMERO = /[\p{L}\p{N}]/u;
/** Una letra que no es latina. Las modificadoras (el apóstrofo ʼ) no cuentan. */
const OTRO_ALFABETO = /(?!\p{Script=Latin})(?!\p{Lm})\p{L}/u;
const NUMERO = /^[#(]?(?:n[°º.]?)?\d/iu;

const juntar = (ws: readonly string[]): string => ws.join(" ");
/** Dos textos con la misma clave se leen igual: ni las mayúsculas ni los puntos los separan. */
const clave = (s: string): string => s.normalize("NFC").toLocaleLowerCase("es").replace(/\./gu, "").replace(/\s+/gu, " ").trim();
/** La palabra para buscarla en una lista: sin tildes, sin puntos y en minúscula. */
const llana = (w: string): string => w.normalize("NFD").replace(/[̀-ͯ]/gu, "").toLowerCase().replace(/[.,;:]/gu, "");
const largo = (s: string): number => Array.from(s).length;

/** La primera letra de una palabra, en mayúscula, con su tilde y con un punto. */
export function conPunto(palabra: string): string {
  const m = /[\p{L}\p{N}]\p{M}*/u.exec(palabra.normalize("NFC"));
  return m ? `${m[0].toLocaleUpperCase("es")}.` : palabra;
}

/** El apodo entre comillas, en el medio: Luis "Lucho" Rojas. */
export const esApodo = (palabra: string): boolean => /^["«“'‘].*["»”'’]$/u.test(palabra);

/** Lo que va entre paréntesis y el apodo de varias palabras, Juan "El Toro" Pérez: no es nombre. La comilla que abre va después de un espacio, así O'Higgins no se toca. */
export const sinTramos = (texto: string, sale: (tramo: string) => void = () => undefined): string =>
  texto.replace(/\([^()]*\)|\[[^[\]]*\]|(^|\s)["«“”'‘’][^"«»“”'‘’\s]+(?:\s+[^"«»“”'‘’\s]+)+["»“”'‘’](?=\s|$)/gu, (m) => {
    sale(m.trim());
    return " ";
  });

/** Un nombre separado en lo que hace falta para armar sus formas. */
interface Piezas {
  /** Todo menos los emojis y lo que va aparte: el último recurso para separar a dos. */
  limpio: string;
  /** Lo que no se acorta (una sola palabra, un grupo, otro alfabeto): la misma forma en todas partes. */
  fijo: string | null;
  pila: string;
  segundoNombre: string;
  apellido: string;
  /** La palabra del apellido que da la inicial: la V de «de la Vega». */
  nucleo: string;
  segundoApellido: string;
  inicialSegundo: string;
  /** Lo que se sacó del nombre (un número, lo que va entre paréntesis, un apodo de varias palabras): vuelve solo si hace falta para separar. */
  aparte: string;
}

/** Un nombre de pila o un apellido, que puede ser de varias palabras. */
interface Parte {
  texto: string;
  nucleo: string;
  /** Empieza con «de» y nada más: puede ser el apellido de casada o la cola de «Fernández de Córdova». */
  conDe: boolean;
  esDePila: boolean;
}

/** «S.R.L.», «Ltda.», «SA»: el final de una razón social. «Sá», con minúscula, es un apellido. */
export const esSociedad = (w: string): boolean => SOCIEDADES.has(llana(w)) && (llana(w).length > 2 || /^S\.?A\.?$/u.test(w));

/** Si es un nombre de pila que casi nunca es apellido. */
export const deLaLista = (w: string): boolean => {
  const ps = llana(w).split("-").filter(Boolean);
  return ps.length > 0 && ps.every((p) => DE_PILA.has(p) || /^\p{L}$/u.test(p));
};

/** Pega las palabras que van juntas. La primera nunca se pega: es el nombre de pila. */
function partesDe(ws: readonly string[]): Parte[] {
  const out: Parte[] = [];
  for (let i = 0; i < ws.length; i++) {
    const desde = i;
    if (i > 0 && ENLACES.has(llana(ws[i] as string))) {
      i++;
      while (i < ws.length - 1 && SIGUE_ENLACE.has(llana(ws[i] as string))) i++;
      i = Math.min(i, ws.length - 1);
    }
    const tramo = ws.slice(desde, i + 1);
    const nucleo = tramo[tramo.length - 1] as string;
    const primera = llana(tramo[0] as string);
    const esEnlace = tramo.length > 1;
    const devocion = esEnlace && (primera === "de" || primera === "del") && DEVOCIONES.has(llana(nucleo)) && i < ws.length - 1;
    out.push({ texto: juntar(tramo), nucleo, conDe: tramo.length === 2 && primera === "de" && !devocion, esDePila: devocion || (!esEnlace && deLaLista(nucleo)) });
  }
  return out;
}

/** Las primeras palabras enteras que entran, sin terminar en «de» ni en «y». */
function recortarGrupo(ws: readonly string[], largoMax = LARGO_GRUPO): string {
  const todo = juntar(ws);
  if (ws.length < 2 || largo(todo) <= largoMax) return todo;
  let n = 1;
  while (n < ws.length && largo(juntar(ws.slice(0, n + 1))) <= largoMax) n++;
  while (n > 1 && CUELGA.has(llana(ws[n - 1] as string))) n--;
  return juntar(ws.slice(0, n));
}

/** Con qué empieza el nombre de un grupo, con su artículo: «Familia», «La Fraternidad». Vacío si no es uno. «Los» solo no dice de qué es. */
export function comienzoDeGrupo(ws: readonly string[]): string {
  const n = ARTICULOS.has(llana(ws[0] ?? "")) ? 1 : 0;
  return GRUPOS.has(llana(ws[n] ?? "")) ? juntar(ws.slice(0, n + 1)) : "";
}

/** Saca del nombre lo que no es nombre: los números, lo que va entre paréntesis y el apodo de varias palabras. */
function apartar(texto: string): { ws: string[]; aparte: string } {
  const aparte: string[] = [];
  const sinParentesis = sinTramos(texto, (m) => aparte.push(m));
  const ws: string[] = [];
  let tras = false;
  for (const w of sinParentesis.split(/\s+/u)) {
    if (!w) continue;
    // «5to B»: lo corto que viene pegado a un número es parte de él.
    if (NUMERO.test(w) || (tras && largo(w) <= 2 && !Y.has(llana(w)))) {
      aparte.push(w);
      tras = true;
      continue;
    }
    tras = false;
    ws.push(w);
  }
  return { ws, aparte: juntar(aparte) };
}

function piezasDe(nombre: string, esGrupo: boolean): Piezas {
  const sinEmojis = nombre.replace(EMOJI, " ");
  const todas = (LETRA_O_NUMERO.test(sinEmojis) ? sinEmojis : nombre).split(/\s+/u).filter((w) => w !== "");
  const conLetras = todas.filter((w) => LETRA_O_NUMERO.test(w) || UNE_GRUPO.has(w));
  const palabras = conLetras.length ? conLetras : todas;
  const entera = juntar(palabras);
  const fija = (texto: string, aparte = "", limpio = entera): Piezas =>
    ({ limpio, fijo: texto, pila: texto, segundoNombre: "", apellido: "", nucleo: "", segundoApellido: "", inicialSegundo: "", aparte });

  if (esGrupo) return fija(entera);
  const primera = llana(palabras[0] ?? ""), comienzo = comienzoDeGrupo(palabras);
  if (
    palabras.length < 2 || OTRO_ALFABETO.test(entera) || palabras.some((w) => w.startsWith("@")) ||
    comienzo || GRUPOS.has(primera) || esSociedad(palabras[palabras.length - 1] ?? "") || palabras.some((w, i) => i > 0 && UNE_GRUPO.has(llana(w)))
  ) return fija(recortarGrupo(comienzo.includes(" ") && largo(entera) > LARGO_GRUPO ? palabras.slice(1) : palabras));

  const { ws: sinAparte, aparte } = apartar(entera);
  // Con una sola palabra de nombre, el número es parte de quién es: «Persona 17».
  if (sinAparte.length < 2) return fija(entera);
  const limpio = juntar(sinAparte);

  let ws = sinAparte;
  if (PARENTESCOS.has(primera)) {
    // «Mamá de Mateo» y «Tía Rosa» quedan como están; en «Tía Rosa Quispe» el parentesco se saca.
    if (ws.length < 3 || /^del?$/u.test(llana(ws[1] as string))) return fija(recortarGrupo(ws), aparte, limpio);
    ws = ws.slice(1);
  }
  while (TRATOS.has(llana(ws[0] as string))) {
    if (ws.length < 3) return fija(juntar(ws), aparte, limpio);
    ws = ws.slice(1);
  }
  // El apodo entre comillas no es nombre: Luis "Lucho" Rojas.
  const sinApodo = ws.filter((w, i) => i === 0 || !esApodo(w));
  if (sinApodo.length >= 2) ws = sinApodo;
  // «Flores Vda. de Salinas»: desde ahí no cuenta. Sin un apellido propio antes, vale el que viene.
  const viuda = ws.findIndex((w, i) => i > 0 && /^(?:vda|viuda|vd)$/u.test(llana(w)));
  if (viuda >= 2) ws = ws.slice(0, viuda);
  else if (viuda === 1 && ws.length > 2) ws = ws.filter((_, i) => i !== viuda);

  let segundoDeY = "";
  const iy = ws.findIndex((w, i) => i > 0 && i < ws.length - 1 && Y.has(llana(w)));
  if (iy > 0) {
    const despues = partesDe(ws.slice(iy + 1));
    // «Ana y Luis», «Ana Flores y Luis Rojas»: son dos personas en un renglón, y no se acortan.
    if (iy < 2 || despues.length !== 1) return fija(recortarGrupo(sinAparte), aparte, limpio);
    segundoDeY = juntar(ws.slice(iy));
    ws = ws.slice(0, iy);
  }

  let partes = partesDe(ws);
  const abreviada = llana(ws[0] as string);
  if (partes.length >= 3 && (abreviada === "ma" || abreviada === "mª" || /^\p{L}{1,3}\.$/u.test(ws[0] as string)) && ((partes[1] as Parte).esDePila || partes.length > 3)) {
    // «Ma. Fernanda» es un solo nombre.
    const [a, b, ...resto] = partes as [Parte, Parte, ...Parte[]];
    partes = [{ ...a, texto: `${a.texto} ${b.texto}` }, ...resto];
  }
  // «Fernández de Córdova» en el medio, o antes de una «y», es un solo apellido.
  for (let i = 2; i < partes.length - (segundoDeY ? 0 : 1); i++) {
    const cola = partes[i] as Parte, antes = partes[i - 1] as Parte;
    if (!cola.conDe || antes.esDePila) continue;
    partes.splice(i - 1, 2, { ...antes, texto: `${antes.texto} ${cola.texto}`, conDe: false });
    i--;
  }
  // «Rosa Quispe de Mamani»: el apellido de casada no cuenta.
  const final = partes[partes.length - 1] as Parte;
  if (!segundoDeY && partes.length >= 3 && final.conDe && !(partes[partes.length - 2] as Parte).esDePila) partes = partes.slice(0, -1);
  if (partes.length < 2) return fija(juntar(ws), aparte, limpio);

  const n = partes.length;
  let ia = segundoDeY || n === 2 ? n - 1 : n - 2;
  if (ia < n - 1 && (partes[ia] as Parte).esDePila) ia = n - 1;
  const ap = partes[ia] as Parte;
  const seg = ia < n - 1 ? (partes[ia + 1] as Parte) : null;
  const nucleoY = segundoDeY ? (segundoDeY.split(" ").pop() as string) : "";
  return {
    limpio, fijo: null, aparte,
    pila: (partes[0] as Parte).texto,
    segundoNombre: ia > 1 ? (partes[1] as Parte).texto : "",
    apellido: ap.texto,
    // «Fernández de Córdova» empieza en la F y «de la Vega» en la V: el núcleo ya salta los enlaces.
    nucleo: ap.nucleo,
    segundoApellido: segundoDeY || (seg?.texto ?? ""),
    inicialSegundo: nucleoY || seg ? conPunto(nucleoY || (seg as Parte).nucleo) : "",
  };
}

const con = (...xs: string[]): string => xs.filter(Boolean).join(" ");

/** Los grupos de índices con la misma clave, solo los que tienen dos o más. */
function repetidos(textos: readonly string[]): number[][] {
  const por = new Map<string, number[]>();
  textos.forEach((s, i) => {
    const k = clave(s);
    const g = por.get(k);
    if (g) g.push(i);
    else por.set(k, [i]);
  });
  return [...por.values()].filter((g) => g.length > 1);
}

/**
 * Cómo se separa a los que se leerían igual, en orden: la inicial del segundo apellido, el segundo apellido, el segundo nombre
 * (los hermanos) y el nombre entero. Todos los que chocan usan el primer paso que los separa a todos.
 */
const PASOS: readonly ((p: Piezas) => string)[] = [
  (p) => con(p.pila, p.apellido, p.inicialSegundo),
  (p) => con(p.pila, p.apellido, p.segundoApellido),
  (p) => con(p.pila, p.segundoNombre, p.apellido),
  (p) => p.limpio,
];

/**
 * Las cuatro formas de cada persona de la lista, en el mismo orden. `esGrupo` dice qué nombres son de un equipo y van enteros
 * siempre; los demás grupos y empresas se reconocen por cómo empiezan o terminan.
 */
export function formasDeNombres(lista: readonly string[], esGrupo: (nombre: string) => boolean = () => false): FormasDeNombre[] {
  const enteros = lista.map((nm) => nm.normalize("NFC").replace(/\s+/gu, " ").trim());
  const piezas = enteros.map((nm, i) => piezasDe(nm, esGrupo(lista[i] as string)));

  // Los que tienen el mismo nombre y solo cambian en lo que va aparte, o en nada: comparten forma y se separan con una marca.
  const casos: Piezas[] = [];
  const casoDe: number[] = [];
  const marcas = piezas.map(() => "");
  /** Los que solo cambian en un emoji: van como los escribieron. */
  const tal = piezas.map(() => false);
  const visto = new Map<string, number>();
  const miembros: number[][] = [];
  piezas.forEach((p, i) => {
    const k = clave(p.limpio);
    let c = visto.get(k);
    if (c === undefined) {
      c = casos.length;
      visto.set(k, c);
      casos.push(p);
      miembros.push([]);
    }
    casoDe.push(c);
    (miembros[c] as number[]).push(i);
  });
  for (const ms of miembros) {
    if (ms.length < 2) continue;
    for (const i of ms) marcas[i] = (piezas[i] as Piezas).aparte;
    const usadas = new Set(ms.map((i) => clave(marcas[i] as string)));
    for (const g of repetidos(ms.map((i) => marcas[i] as string))) {
      if (!repetidos(g.map((j) => enteros[ms[j] as number] as string)).length) {
        for (const j of g) tal[ms[j] as number] = true;
        continue;
      }
      // Iguales del todo: un número a cada uno, en el orden de la lista.
      let n = 1;
      for (const j of g) {
        const i = ms[j] as number;
        while (usadas.has(`(${n})`)) n++;
        marcas[i] = con(marcas[i] as string, `(${n})`);
        n++;
      }
    }
  }

  // Cada caso guarda cómo se arma su forma, y no el texto: así cada persona sale escrita como ella lo escribió.
  type Forma = (p: Piezas) => string;
  const alApellido: Forma = (p) => p.fijo ?? con(p.pila, p.apellido);
  const alLimpio: Forma = (p) => p.limpio;
  const textos = (formas: readonly Forma[]): string[] => formas.map((f, c) => f(casos[c] as Piezas));
  /** Cambia la forma de los que se leen igual hasta que no quede ninguno. El nombre limpio no se repite, así que termina. */
  const separar = (formas: Forma[], otra: (c: number) => Forma): void => {
    for (let v = 0; v < 4; v++) {
      const chocan = repetidos(textos(formas));
      if (!chocan.length) return;
      for (const g of chocan) for (const c of g) formas[c] = otra(c);
    }
  };

  const apellido: Forma[] = casos.map(() => alApellido);
  for (const g of repetidos(textos(apellido))) {
    const paso = PASOS.find((f) => !repetidos(g.map((c) => f(casos[c] as Piezas))).length) ?? alLimpio;
    for (const c of g) apellido[c] = paso;
  }
  // Un nombre separado puede caer en el de otra persona: esos van enteros.
  separar(apellido, () => alLimpio);

  const conInicial: Forma = (p) => p.fijo ?? con(p.pila, conPunto(p.nucleo));
  const inicial: Forma[] = casos.map(() => conInicial);
  separar(inicial, (c) => apellido[c] as Forma);

  const dosApellidos: Forma[] = casos.map(() => (p) => p.fijo ?? con(p.pila, p.apellido, p.segundoApellido));
  separar(dosApellidos, () => alLimpio);

  return enteros.map((entero, i) => {
    if (tal[i]) return { entero, dosApellidos: entero, apellido: entero, inicial: entero, conEmblema: entero };
    const p = piezas[i] as Piezas, c = casoDe[i] as number;
    // La lista junta las líneas idénticas antes de cerrarse: acá solo llegan así las de una demostración, y llevan su número.
    const escribir = (formas: readonly Forma[]): string => con((formas[c] as Forma)(p), marcas[i] as string);
    return { entero, dosApellidos: escribir(dosApellidos), apellido: escribir(apellido), inicial: escribir(inicial), conEmblema: p.fijo === null ? conInicial(p) : esGrupo(lista[i] as string) ? p.fijo : recortarGrupo(p.fijo.split(" "), LARGO_GRUPO_CORTO) };
  });
}

/**
 * La primera palabra que dice quién es, de una forma ya sin tratamiento ni emoji: «Nora» de «Nora Paz». Un artículo o cómo empieza un grupo
 * no dicen nada solos, y llevan la que sigue: «De la Cruz», «Los Kjarkas», «Familia Quispe», «عبد الرحمن».
 */
export function primeraPalabraDe(forma: string): string {
  const ws = forma.split(" ");
  let n = 1;
  while (n < ws.length && [ENLACES, CUELGA, GRUPOS].some((c) => c.has(llana(ws[n - 1] as string)))) n++;
  return juntar(ws.slice(0, n));
}

/** Un tratamiento, un parentesco o algo abreviado: «Dr.», «Tía», «J.», «Ma.». Solo, no dice quién es. */
export const dicePoco = (palabra: string): boolean => /^.$|\.$/u.test(palabra) || TRATOS.has(llana(palabra)) || PARENTESCOS.has(llana(palabra));

/** El primer nombre y el primer apellido de cada quien, separados de los que se leerían igual en esa lista. */
export function nombresCortosDe(lista: readonly string[], enteros: readonly string[]): (nombre: string) => string {
  const suyos = [...new Set(lista)], formas = formasDeNombres(suyos, (n) => enteros.includes(n));
  return (n) => formas[suyos.indexOf(n)]?.apellido || n;
}
