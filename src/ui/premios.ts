import { esc } from "../dom";
import { getLang, onLangChange, t, T } from "../i18n";
import { CAMBIO_MOSTRADO, fijoPorCampana, ganadoresMostrados, ganadoresPedidos } from "./ganadores";
import { CLAVE_ENTEROS, enteros, entreComas, ES_NUMERO, leerListaCorta, lugaresDeMeta, pareceRotulo } from "./lugares-de-meta";
import { refrescarAvisoDePlata } from "./premio-plata";
import { seCuentaComoSalen } from "./orden-de-premios";
import { lineaDelCampo, mirarPremioPronto } from "./premio-publico";

/**
 * "¿Qué sorteás?", con opciones.
 *
 * Quien organiza un evento rara vez sortea algo raro: una polera, un libro, una
 * entrada. Escribirlo cada vez, con el teclado del celular y frente a la sala,
 * era lo que más se repetía. Al tocar el campo vacío salen botones con lo que
 * más se sortea, y primero los últimos premios que esta persona usó; tocar uno
 * lo pone en el cuadro y se van. El cuadro sigue ahí para escribir el que sea.
 *
 * El cuadro (`#prize`) sigue siendo la única fuente de verdad: el sello, la
 * imagen y las bases lo leen de ahí, como siempre. Los botones solo lo escriben
 * y reflejan lo que dice.
 *
 * La lógica que decide qué se muestra y qué se marca está aparte y sin DOM
 * (las funciones de arriba), para probarla.
 */

/** Cuántos de los últimos premios se recuerdan y se ofrecen. */
export const MAX_RECIENTES = 4;

/** Un premio como texto de comparación: sin mayúsculas, sin espacios de más. */
const clave = (s: string): string => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();

/** Un premio como se guarda: sin espacios de más. */
const limpio = (s: string): string => s.normalize("NFKC").trim().replace(/\s+/g, " ");

/**
 * Un reciente como se guarda y se muestra. El armado por lugares queda con sus signos («2.º premio», «Nº 5»): NFKC cambia
 * la «º» por una «o», y con eso el 2.º lugar deja de leerse como lugar y su premio se pega al del 1.º.
 */
const limpioDeReciente = (s: string): string => {
  const suelto = s.trim().replace(/\s+/g, " ");
  return lugaresDeMeta(suelto) ? suelto : limpio(s);
};

/**
 * Un reciente que se guardó antes con la «º» de sus lugares cambiada por una «o» («2.o premio»): vuelve con su marca si
 * así se lee como lo armó `armarMeta`, con los lugares en orden. Cualquier otro queda tal cual.
 */
function conSusMarcas(r: string): string {
  if (!/\d\.o\s+premio\s*:/.test(r)) return r;
  const marcado = r.replace(/(\d{1,3})\.o(\s+premio\s*:)/g, "$1.º$2");
  const lugares = lugaresDeMeta(marcado);
  // Con la marca de vuelta se leen más lugares que antes, y en orden, como los arma `armarMeta`.
  const enOrden = lugares !== null && lugares.every((l, i) => i === 0 || l.lugar > (lugares[i - 1]?.lugar ?? 0));
  return enOrden && lugares.length > (lugaresDeMeta(r)?.length ?? 1) ? marcado : r;
}

/**
 * Suma un premio a los recientes: primero, sin repetir (aunque cambie la
 * mayúscula) y sin pasar del máximo. Uno vacío no cambia nada.
 */
export function agregarReciente(lista: readonly string[], nuevo: string, max = MAX_RECIENTES): string[] {
  const premio = limpioDeReciente(nuevo);
  if (!premio) return lista.slice(0, max);
  return [premio, ...lista.filter((p) => clave(p) !== clave(premio))].slice(0, max);
}

export interface Opcion {
  texto: string;
  /** Lo usó esta persona antes (va primero, marcado). */
  reciente: boolean;
}

/**
 * Lo que se ofrece: primero los recientes, después los sugeridos, sin repetir
 * ninguno. Si un reciente coincide con un sugerido queda una sola vez, como
 * reciente: lo que más se usa sube.
 */
export function opciones(sugeridos: readonly string[], recientes: readonly string[]): Opcion[] {
  const vistos = new Set<string>();
  const out: Opcion[] = [];
  for (const [lista, reciente] of [[recientes, true], [sugeridos, false]] as const) {
    for (const crudo of lista) {
      const texto = limpioDeReciente(crudo);
      const k = clave(texto);
      if (!k || vistos.has(k)) continue;
      vistos.add(k);
      out.push({ texto, reciente });
    }
  }
  return out;
}

/** El cuadro dice exactamente este premio (sin importar mayúsculas ni espacios de más). */
export const esElegido = (valor: string, texto: string): boolean => clave(valor) !== "" && clave(valor) === clave(texto);

/** Tocar un premio lo pone en el cuadro; tocarlo otra vez lo saca. */
export const alternar = (valor: string, texto: string): string => (esElegido(valor, texto) ? "" : texto);

/** Lo que el cuadro tiene que decir al elegir: el premio, tal cual, cortado al largo que admite. */
export const recortar = (texto: string, largoMax = 60): string => Array.from(texto).slice(0, largoMax).join("");

/* --------------------------------------------------------- un premio por lugar */

/**
 * Con más de un ganador hay un campo por lugar: el cuadro `#prize` es el del 1.er premio y los demás se arman acá
 * (`actualizarLugares`). Al sellar, los campos se arman en un solo texto para `meta` (`armarMeta`), con un formato
 * que el sitio sabe leer de vuelta (`lugaresDeMeta`): un `meta` que no lo siga se muestra tal cual, así los sorteos
 * de antes se ven igual. Todo el texto es el que ya lee el resultado, la pantalla grande, el comprobante y la
 * verificación: cada lugar va con su rótulo adentro.
 */

/** Lo que admite el texto del sello (`meta`): 160 bytes de UTF-8, el `MAX_META_LEN` del contrato. */
export const MAX_META = 160;

/** Un lugar de los premios, como lo devuelve la lectura del texto armado. */
export type { LugarDePremio } from "./lugares-de-meta";

/** El rótulo de un lugar, en el idioma dado: «1.er premio», «2.º premio» / «1st prize», «2nd prize». */
export const etiquetaDeLugar = (lugar: number, lang: "es" | "en"): string => T[lang].prizeLugar(lugar);

/**
 * Cuánto pesa un texto en el sello: el contrato mide `meta` en bytes de UTF-8, no en letras. Una tilde, una eñe o la
 * marca de «2.º» pesan dos, y un emoji cuatro: 156 letras con tildes pueden pasar de 160 y el sello falla.
 */
const largoDe = (s: string): number => new TextEncoder().encode(s).length;

/**
 * El premio de un lugar como va al sello cuando hay varios: sin espacios de más y con sus signos como se escribieron
 * («Nº 5», «m²», «½»). Solo el que trae algo con forma de rótulo pasa además por NFKC, que cambia la «º» escrita a
 * mano por una «o»: así «Termo 3º premio: x» no se lee después como otro lugar.
 */
const premioDeVarios = (escrito: string): string => (pareceRotulo(escrito) ? limpio(escrito) : escrito.trim().replace(/\s+/g, " "));

/** El premio de un lugar en la lista corta, donde la coma separa: «Taza, blanca» va «Taza blanca». Un número queda como está: «12,50». Un guion solo es un lugar sin premio. */
const sinComas = (premio: string): string => entreComas(premio).filter((x) => x && x !== "-").join(" ");

/** Una palabra de un premio, un número o el signo de una moneda. «S/» solo es moneda pegada a un número: «S/M» es una talla. */
const PIEZA = /\d+|U\$S|US\$|R\$|\$us\b|\$b\b|S\/(?=[. ]*\d)|\p{L}+|[$%€£]/giu;
/** Las monedas y las unidades que se conocen. Nada más cuenta como una: en «iPhone 16 Pro», «Pro» es parte del nombre. */
const MEDIDAS = new Set(
  ("$ % € £ u$s us$ r$ $us $b s/ bs bob usd usdc usdt xlm btc eth eur ars brl clp cop mxn pen pyg uyu gbp gs boliviano bolivianos dólar dólares dolar dolares dollar dollars " +
    "euro euros peso pesos soles reales guaraníes guaranies centavos mil millón millon millones thousand million gb mb tb kg kgs gr grs lb lbs oz ml lt lts km cm mm mts").split(" "),
);
const esNumero = (pieza = ""): boolean => /^\d/.test(pieza);

/**
 * Las formas más cortas de un premio, de la más larga a la más corta: pierde el final, en una palabra entera, y los puntos lo dicen. Un
 * número y su moneda o su unidad no se separan, y no se pierden: después del último monto se puede cortar, antes no.
 */
export function cortes(premio: string): string[] {
  const piezas = [...premio.matchAll(PIEZA)].map((m) => ({ dice: m[0], desde: m.index, hasta: m.index + m[0].length }));
  let i = piezas.length - 1;
  while (i >= 0 && !MEDIDAS.has(piezas[i]?.dice.toLowerCase() ?? "")) i--;
  if (i >= 0) while (esNumero(piezas[i + 1]?.dice)) i++;
  const monto = piezas[i]?.hasta ?? 0, van: string[] = [];
  piezas.forEach((p, k) => {
    // Lo que sigue pegado a la palabra se queda con ella («(blanca)»), y «2 500» es un número solo.
    const corte = premio.indexOf(" ", p.hasta), sigue = piezas[k + 1];
    if (corte < 0 || p.hasta < monto || (sigue && (sigue.desde < corte || (esNumero(p.dice) && esNumero(sigue.dice))))) return;
    const corto = `${premio.slice(0, corte).replace(/[.,:;…]$/, "")}…`;
    if (largoDe(corto) < largoDe(premio)) van.unshift(corto);
  });
  return van;
}

/** El nombre de un premio que no se puede cortar: su número, o los suyos si es de varios lugares seguidos. */
const conSuNumero = (numero: number, veces: number, lang: "es" | "en"): string =>
  veces > 1 ? (lang === "es" ? `Premios ${numero} a ${numero + veces - 1}` : `Prizes ${numero} to ${numero + veces - 1}`) : `${lang === "es" ? "Premio" : "Prize"} ${numero}`;

/**
 * La lista corta: cuántos lugares son y el premio de cada uno, sin repetir el rótulo («10 premios: Polera, Stickers, Termo x3.»). Si no
 * entra, el más largo se acorta de a una palabra (`cortes`) hasta que entre. Un corte que también es el comienzo de otro premio no dice
 * cuál es: ese va con su número, el mismo con que lo cuenta la pantalla grande. Ahí el primero que sale es el 1, así que con `salen`
 * lugares el 1.º sellado es el último (`orden-de-premios.ts`). Sin `salen`, se cuenta por su lugar. `enOrden`: con la marca que la hace
 * leerse siempre (`leerListaCorta`).
 */
function armarListaCorta(premios: readonly string[], lang: "es" | "en", max: number, salen: number, enOrden = false): string {
  const grupos: { clave: string; numero: number; veces: number }[] = [], enteros = new Map<string, string>();
  premios.forEach((escrito, i) => {
    const premio = sinComas(escrito), k = premio.toLocaleLowerCase(), ultimo = grupos[grupos.length - 1];
    if (!enteros.has(k)) enteros.set(k, premio);
    if (ultimo?.clave === k) ultimo.veces++;
    else grupos.push({ clave: k, numero: i + 1, veces: 1 });
  });
  // Con premios todos iguales se cuenta del primero al último, como los muestra la sala.
  if (salen && [...enteros.keys()].filter(Boolean).length > 1) for (const g of grupos) g.numero = salen - g.numero - g.veces + 2;
  const numeros = new Map<string, number>();
  for (const g of grupos) numeros.set(g.clave, Math.max(numeros.get(g.clave) ?? 0, largoDe(conSuNumero(g.numero, g.veces, lang))));
  // Cada premio, de su forma más larga a la más corta. La última, sin texto, es su número. En orden alfabético, los que empiezan igual van juntos.
  const formas = new Map<string, (string | null)[]>(), orden = [...enteros.keys()].sort();
  orden.forEach((k, i) => {
    const entero = enteros.get(k) ?? "", otros = [orden[i - 1] ?? "", orden[i + 1] ?? ""];
    const van = cortes(entero).filter((c) => !otros.some((o) => o.startsWith(c.slice(0, -1).toLocaleLowerCase())));
    formas.set(k, [entero, ...van, ...(largoDe(van[van.length - 1] ?? entero) > (numeros.get(k) ?? 0) ? [null] : [])]);
  });
  const va = new Map(orden.map((k) => [k, 0])), forma = (k: string): string | null => formas.get(k)?.[va.get(k) ?? 0] ?? null;
  const escribir = (entran = grupos.length): string => {
    // Alguien puede haber escrito «Premio 3» en otro lugar: ese también va con su número, así no hay dos iguales.
    const conNumero = new Set(orden.filter((k) => forma(k) === null));
    for (let antes = -1; antes !== conNumero.size; ) {
      antes = conNumero.size;
      const usados = new Set(grupos.filter((g) => conNumero.has(g.clave)).map((g) => conSuNumero(g.numero, g.veces, lang).toLowerCase()));
      for (const k of orden) if (usados.has((forma(k) ?? "").replace(/…$/, "").toLowerCase())) conNumero.add(k);
    }
    const celdas = grupos.slice(0, entran).map(({ clave: k, numero, veces }) => {
      const dice = conNumero.has(k) ? conSuNumero(numero, veces, lang) : forma(k) || "-";
      return veces > 1 || / x\d{1,3}$/.test(dice) ? `${dice} x${veces}` : dice;
    });
    const resto = grupos.slice(entran).reduce((s, g) => s + g.veces, 0);
    if (resto) celdas.push(`- x${resto}`);
    // «5» y «100 Bs» pegados con una coma sola se leerían como un número. Los demás espacios van mientras haya lugar.
    const pegados = celdas.map((c, i) => i > 0 && /\d$/.test(celdas[i - 1] ?? "") && /^\d/.test(c));
    const inicio = `${premios.length} ${lang === "es" ? `premios${enOrden ? " en orden" : ""}` : `prizes${enOrden ? " in order" : ""}`}: `;
    let sobran = max - largoDe(`${inicio}${celdas.join(",")}.`) - pegados.filter(Boolean).length;
    return `${inicio}${celdas.map((c, i) => (i === 0 ? c : pegados[i] || sobran-- > 0 ? `, ${c}` : `,${c}`)).join("")}.`;
  };
  let texto = escribir(), sobra = largoDe(texto) - max;
  while (sobra > 0) {
    // El más largo de ahora y, entre iguales, el del último lugar.
    let mayor: string | undefined, pesa = 0;
    for (let g = grupos.length - 1; g >= 0; g--) {
      const k = grupos[g]?.clave ?? "", largo = largoDe(forma(k) ?? "");
      if (largo > pesa && (va.get(k) ?? 0) < (formas.get(k)?.length ?? 0) - 1) [mayor, pesa] = [k, largo];
    }
    if (mayor === undefined) {
      sobra = largoDe((texto = escribir())) - max;
      break;
    }
    va.set(mayor, (va.get(mayor) ?? 0) + 1);
    // Con cientos de premios, el texto se vuelve a escribir recién cuando la cuenta dice que ya puede entrar.
    sobra -= (pesa - (forma(mayor) === null ? numeros.get(mayor) ?? 0 : largoDe(forma(mayor) ?? ""))) * grupos.filter((g) => g.clave === mayor).length;
    if (sobra <= 0) sobra = largoDe((texto = escribir())) - max;
  }
  if (sobra > 0) {
    // Con decenas de premios distintos no entra ni un pedazo de cada uno: los últimos lugares van sin nombre.
    for (let entran = Math.min(grupos.length - 1, max); largoDe(texto) > max && entran > 0; entran--) texto = escribir(entran);
    return texto;
  }
  // Lo que soltó un premio largo puede alcanzar para otro: cada uno recupera lo que entre, del primero al último.
  for (const { clave: k } of grupos) for (let i = 0; i < (va.get(k) ?? 0); i++) {
    const era = va.get(k) ?? 0;
    va.set(k, i);
    const otra = escribir();
    if (largoDe(otra) <= max) texto = otra;
    else va.set(k, era);
  }
  return texto;
}

/**
 * El nombre de un orden de turnos o de un Amigo secreto como entra en el sello: si no, pierde el final. Siempre queda su principio, que es
 * lo que dice qué es. Vacío si no hay dónde cortarlo.
 */
export const paraElSello = (nombre: string): string => (largoDe(nombre) <= MAX_META ? nombre : cortes(nombre).find((c) => largoDe(c) <= MAX_META) ?? "");

/**
 * Un premio solo que pesa más de lo que admite el sello (letras que pesan tres bytes): pierde el final como los demás, y si no se puede
 * cortar va con su número. Antes de sellar se avisa (`loQueSeAcorta`).
 */
function unoSolo(premio: string, lugar: number, lang: "es" | "en", max: number): string {
  // Escrito igual que una lista de premios se leería como una: sin su punto final, no.
  if (largoDe(premio) <= max) return leerListaCorta(premio) ? premio.slice(0, -1) : premio;
  return cortes(premio).find((c) => largoDe(c) <= max) ?? conSuNumero(lugar, 1, lang);
}

/**
 * Arma el texto que va al sello con el premio de cada lugar. Con un solo lugar con texto queda tal cual: es el sello
 * de siempre y un `meta` viejo no se distingue de uno nuevo con un solo premio. Con varios, cada uno con su rótulo
 * («1.er premio: Bici, 2.º premio: Termo»). Si así pasa de los 160 bytes que admite `meta`, va la lista corta: siempre entra, y
 * nadie tiene que acortar nada. Quien la lee cuenta los nombres ya sin comas (`leerListaCorta`): si sin ellas entran con su rótulo, van así.
 * `comoSalen`: el premio que queda con su número lleva el de la pantalla grande, donde el primero que sale es el 1.
 */
export function armarMeta(lugares: readonly string[], lang: "es" | "en", max = MAX_META, comoSalen = true): string {
  const premios = lugares.map(premioDeVarios);
  while (premios[premios.length - 1] === "") premios.pop();
  const conTexto = premios.map((premio, i) => ({ lugar: i + 1, premio })).filter((x) => x.premio !== "");
  const [primero] = conTexto;
  if (!primero) return "";
  // Un solo premio se sella como se escribió, solo sin los espacios de las puntas, igual que el campo único de antes:
  // sin pasar por `limpio`, que juntaba los espacios de adentro y cambiaba signos como el de «Nº 5» por «No 5».
  if (conTexto.length === 1) return unoSolo((lugares[primero.lugar - 1] ?? "").trim(), primero.lugar, lang, max);
  const conRotulos = (como: (premio: string) => string): string =>
    conTexto.flatMap(({ lugar, premio }) => (como(premio) ? `${etiquetaDeLugar(lugar, lang)}: ${como(premio)}` : [])).join(", ");
  const deSiempre = conRotulos((p) => p);
  if (largoDe(deSiempre) <= max) return deSiempre;
  // Un solo rótulo no se lee como lugares: con un premio y lo demás en guiones va la lista.
  const limpios = conRotulos(sinComas);
  if (largoDe(limpios) <= max && conTexto.filter((x) => sinComas(x.premio)).length > 1) return limpios;
  const salen = comoSalen ? lugares.length : 0, lista = armarListaCorta(premios, lang, max, salen);
  return leerListaCorta(lista) ? lista : armarListaCorta(premios, lang, max, salen, true);
}

/** De cuántos sorteos sellados se recuerdan los nombres enteros: todos los que entran en el historial (`history.ts`), 200 en cada modo. */
const MAX_ENTEROS = 400;

/** El texto que se está armando, mientras no se selle: con cada letra cambia, y el de antes se olvida. */
let porSellar: string | null = null;

/** Cuántos lugares con nombre lee en ese texto quien no tiene los enteros. */
const cuantosSeLeen = (meta: string): number => leerListaCorta(meta)?.length ?? 0;

/**
 * El texto que se sella. Si es la lista corta, o lleva algún nombre distinto del escrito, los enteros quedan anotados para la pantalla de
 * este aparato. Van por el texto sellado: si otro sorteo de este aparato ya selló el mismo texto con otros nombres, el nuevo pesa un
 * poco menos hasta que sea otro (primero se van los espacios de las comas), así ninguno muestra los del otro. Si no hay cómo, valen los de ahora.
 */
export function sellarCon(lugares: readonly string[], lang: "es" | "en"): string {
  if (porSellar !== null) enteros.delete(porSellar);
  porSellar = null;
  const comoSalen = seCuentaComoSalen(null);
  let meta = armarMeta(lugares, lang, MAX_META, comoSalen);
  // Dos que se sellan igual («Taza, blanca» y «Taza blanca») se ven igual, y un guion solo es un lugar sin premio: así este aparato y los
  // demás cuentan los mismos premios.
  const iguales = new Map<string, string>(), escritos = lugares.map(premioDeVarios), tales = escritos.every((p) => !p || meta.includes(`: ${p}`));
  const premios = tales ? escritos : escritos.map((p) => {
    const suyo = sinComas(p).toLocaleLowerCase();
    if (suyo && !iguales.has(suyo)) iguales.set(suyo, p);
    return iguales.get(suyo) ?? "";
  });
  while (premios[premios.length - 1] === "") premios.pop();
  if (escritos.filter(Boolean).length < 2) return meta;
  const deOtro = (): boolean => enteros.has(meta) && JSON.stringify(enteros.get(meta)) !== JSON.stringify(premios);
  while (leerListaCorta(meta) && deOtro()) {
    // Si ya no hay nada que acortar puede volver más largo, o con un lugar sin su nombre: no sirve, y vuelta a empezar no terminaba nunca.
    const menos = armarMeta(lugares, lang, largoDe(meta) - 1, comoSalen);
    if (largoDe(menos) >= largoDe(meta) || cuantosSeLeen(menos) < cuantosSeLeen(meta)) break;
    meta = menos;
  }
  if (enteros.has(meta) && !deOtro()) return meta;
  const leidos = lugaresDeMeta(meta) ?? [];
  if (!leerListaCorta(meta) && premios.every((p, i) => p === (leidos.find((l) => l.lugar === i + 1)?.premio ?? ""))) return meta;
  enteros.set(meta, premios);
  porSellar = meta;
  return meta;
}

/**
 * Los premios que en lo sellado, que es lo que ven los celulares y quien comprueba, van más cortos que lo escrito, si alguno va con su
 * número en vez del nombre, y cuántos van sin nada. Un premio solo que no entra (`solo`) queda corto en todos lados, también acá.
 */
export function loQueSeAcorta(lugares: readonly string[], meta: string): { cortos: string[]; conNumero?: boolean; sinNombre: number; solo?: boolean } {
  const escritos = lugares.map((x) => x.trim()).filter(Boolean);
  if (escritos.length === 1) return largoDe(escritos[0] ?? "") > MAX_META ? { cortos: [meta], sinNombre: 0, solo: true } : { cortos: [], sinNombre: 0 };
  const suyos = new Map(leerListaCorta(meta)?.map((l) => [l.lugar, l.premio])), cortos = new Set<string>();
  let sinNombre = 0;
  if (suyos.size) lugares.forEach((escrito, i) => {
    const premio = sinComas(premioDeVarios(escrito)), suyo = suyos.get(i + 1);
    if (premio && !suyo) sinNombre++;
    else if (suyo && suyo !== premio) cortos.add(suyo);
  });
  return { cortos: [...cortos], conNumero: [...cortos].some((x) => ES_NUMERO.test(x)), sinNombre };
}

/**
 * Ese texto se está sellando o ya se selló: sus nombres enteros se recuerdan también después de recargar. Se anotan antes de mandar nada:
 * con la red lenta se puede cambiar el idioma o cerrar la página, y el sello que se retoma vuelve con sus nombres.
 */
export function guardarEnteros(meta: string): void {
  const suyos = enteros.get(meta);
  if (!suyos) return;
  if (porSellar === meta) porSellar = null;
  try {
    const otros = (JSON.parse(localStorage.getItem(CLAVE_ENTEROS) ?? "[]") as [string, unknown][]).filter(([m]) => m !== meta);
    localStorage.setItem(CLAVE_ENTEROS, JSON.stringify([...otros, [meta, suyos]].slice(-MAX_ENTEROS)));
  } catch {
    /* sin almacenamiento, duran lo que la página */
  }
}

/** Los nombres enteros de los sorteos ya sellados en este aparato. */
export function leerEnteros(): void {
  try {
    for (const x of JSON.parse(localStorage.getItem(CLAVE_ENTEROS) ?? "[]") as unknown[]) {
      if (Array.isArray(x) && typeof x[0] === "string" && Array.isArray(x[1]) && x[1].every((p) => typeof p === "string")) enteros.set(x[0], x[1] as string[]);
    }
  } catch {
    /* sin almacenamiento o con datos rotos, se ve lo sellado */
  }
}
leerEnteros();

/**
 * La lectura de vuelta del texto armado (`lugaresDeMeta`) vive en `lugares-de-meta.ts`, sin página ni idioma, para que
 * el resultado, el pago y «No está» la lean aunque las pruebas reemplacen este módulo. Se exporta también desde acá.
 */
export { lugaresDeMeta };


/* -------------------------------------------------------------- recuerdo */

const CLAVE = "tinkazo.premios";

export function leerRecientes(): string[] {
  try {
    const crudo = localStorage.getItem(CLAVE);
    const lista = crudo ? (JSON.parse(crudo) as unknown) : [];
    return Array.isArray(lista)
      ? lista
          .filter((p): p is string => typeof p === "string")
          .slice(0, MAX_RECIENTES)
          .map(conSusMarcas)
      : [];
  } catch {
    // Sin almacenamiento o con datos rotos: simplemente no hay recientes.
    return [];
  }
}

function guardarRecientes(lista: string[]): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    /* que no se pueda recordar no frena el sorteo */
  }
}

/* ---------------------------------------------------------------- pantalla */

/** Los campos por lugar no se ofrecen en el modo Orden de turnos (lo pone `src/ui/turnos.ts`, que no se puede importar acá). */
let lugaresApagados = false;

/** El modo de turnos prende o apaga la oferta de campos por lugar: un orden no tiene premios. */
export const bloquearLugares = (si: boolean): void => {
  lugaresApagados = si;
};

const cajaLugares = (): HTMLElement | null => document.getElementById("prize-lugares");

/** Los campos por lugar que hay ahora, con lo que cada uno dice. */
const camposDeLugares = (): HTMLInputElement[] => [...(cajaLugares()?.querySelectorAll<HTMLInputElement>("input[data-lugar]") ?? [])];

/** El rótulo de un lugar a la vista, a la izquierda de su campo: no se va al escribir, como el texto de ayuda. */
function rotuloDeLugar(lugar: number): HTMLSpanElement {
  const rotulo = document.createElement("span");
  rotulo.className = "premio-lugar-n";
  // El campo ya lo dice con su nombre accesible: el lector de pantalla no lo lee dos veces.
  rotulo.setAttribute("aria-hidden", "true");
  rotulo.textContent = etiquetaDeLugar(lugar, getLang());
  return rotulo;
}

/** El cuadro de arriba lleva el nombre de 1.er premio: ganan varios y hay premio escrito en otro lugar. */
function primeroLlevaLugar(): boolean {
  const caja = cajaLugares();
  return !!caja && !caja.hidden && camposDeLugares().some((i) => i.value.trim() !== "");
}

/**
 * El cuadro de siempre es el del 1.er premio cuando ganan varios y hay premio escrito en otro lugar: lleva su rótulo a
 * la vista (`#prize-n1`) y ese nombre. Con un solo ganador, o con los demás lugares vacíos, ni rótulo ni nombre de
 * lugar, como siempre: lo escrito ahí se lo llevan todos, y «1.er premio» decía que era solo del primero.
 */
function rotularElPrimero(): void {
  const varios = primeroLlevaLugar();
  if (varios) lugaresAbiertos = true;
  mostrarLugares();
  const rotulo = document.getElementById("prize-n1");
  if (rotulo) {
    rotulo.hidden = !varios;
    rotulo.textContent = varios ? etiquetaDeLugar(1, getLang()) : "";
  }
  const campo = document.getElementById("prize");
  if (!campo) return;
  if (varios) campo.setAttribute("aria-label", etiquetaDeLugar(1, getLang()));
  else campo.removeAttribute("aria-label");
}

/** Los campos por lugar están a la vista: se tocó Premios distintos, o alguno ya tiene algo escrito. */
let lugaresAbiertos = false;

/**
 * Con más de un ganador, los campos por lugar no salen solos: se ofrecen con el botón Premios distintos, porque casi siempre
 * todos se llevan lo mismo. Abiertos, el botón se va. Lo escrito nunca queda escondido.
 */
function mostrarLugares(): void {
  const caja = cajaLugares();
  const boton = document.getElementById("btn-premios-lugar");
  if (!caja || !boton) return;
  const hay = !caja.hidden;
  if (!hay) lugaresAbiertos = false;
  caja.classList.toggle("plegados", hay && !lugaresAbiertos);
  boton.hidden = !hay || lugaresAbiertos;
  boton.setAttribute("aria-expanded", String(lugaresAbiertos));
}

/** Las sugerencias salen con el campo vacío y enfocado, y se van al escribir, al elegir o al salir de él. */
function sugerir(si: boolean): void {
  document.getElementById("premio-campo")?.classList.toggle("sugiere", si);
  document.getElementById("prize-chips")?.classList.toggle("sugiere", si);
}

/**
 * Lo escrito en cada lugar del 2.º en adelante cuando solo la lista los sacó de la vista: si la lista se achica un momento
 * (se está pegando o corrigiendo), el premio del 4.º lugar vuelve a su campo cuando la lista vuelve a alcanzar. Cualquier
 * otro cambio (la cantidad, el modo, una campaña) arma los campos con lo que se ve y la olvida, como siempre. El cambio de
 * idioma no cuenta: solo cambian los rótulos. Va al borrador de la pestaña (`premiosDeLaReserva`) y vuelve con él.
 */
let reserva: string[] = [];

/**
 * Arma `cuantos - 1` campos por lugar, conservando lo que ya estaba escrito. `porLaLista`: el cambio vino de la lista
 * (`CAMBIO_MOSTRADO`), y lo de los lugares que se van queda en la reserva.
 */
function armarCampos(cuantos: number, porLaLista = false): void {
  const caja = cajaLugares();
  if (!caja) return;
  // Las sugerencias pueden estar junto a un campo de lugar: vuelven a su sitio antes de vaciar la caja, que se las llevaría.
  devolverSugerencias();
  const campo = document.getElementById("prize");
  const ahora = camposDeLugares().map((i) => i.value);
  if (porLaLista) ahora.forEach((v, i) => (reserva[i] = v));
  else reserva = [];
  const valores = porLaLista ? reserva : ahora;
  caja.hidden = cuantos <= 1;
  if (caja.hidden) {
    caja.replaceChildren();
    alCambiar();
    return;
  }
  caja.replaceChildren(
    ...Array.from({ length: cuantos - 1 }, (_, i) => i).flatMap((i) => {
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 60;
      input.autocomplete = "off";
      input.dataset.lugar = String(i + 2);
      // Su rótulo de la izquierda ya dice qué va: el campo vacío no repite una frase en cada lugar.
      input.placeholder = "";
      input.setAttribute("aria-label", etiquetaDeLugar(i + 2, getLang()));
      input.value = valores[i] ?? "";
      input.disabled = campo instanceof HTMLInputElement ? campo.disabled : false;
      // Cada lugar en su renglón, con su rótulo a la izquierda, como el cuadro de arriba.
      const fila = document.createElement("div");
      fila.className = "premio-fila";
      // El mismo regalo que el campo de arriba: los campos de cada lugar son iguales (ficha.css).
      fila.dataset.ico = "regalo";
      fila.append(rotuloDeLugar(i + 2), input);
      return [fila, lineaDelCampo(input)];
    }),
  );
  alCambiar();
}

/**
 * Los campos por lugar que se ofrecen ahora: con más de un ganador y fuera del modo de turnos. Lo llaman el cambio
 * de la cantidad (`#nw`), el cambio de idioma y el modo de turnos.
 * Con la cantidad fija por una campaña de empresa tampoco: lo que se sella es el premio de la campaña, el que firmó
 * la sala, y un premio de otro lugar escrito antes se colaba en ese texto.
 */
export function actualizarLugares(): void {
  armarCampos(lugaresApagados || fijoPorCampana() ? 1 : ganadoresMostrados());
}

/** La lista creció o se achicó y el contador dice otra cantidad: los campos lo siguen, sin perder lo escrito. */
const seguirALaLista = (): void => armarCampos(lugaresApagados || fijoPorCampana() ? 1 : ganadoresMostrados(), true);

/**
 * Los premios del 2.º lugar en adelante que hay que guardar: lo que está en los campos y, después, lo que la lista sacó de
 * la vista y espera en la reserva. Al recargar o al volver de entrar con Google vuelven todos (`reponerLugares`).
 */
export const premiosDeLaReserva = (): string[] => {
  const campos = camposDeLugares().map((i) => i.value);
  return Array.from({ length: Math.max(campos.length, reserva.length) }, (_, i) => (i < campos.length ? campos[i] : reserva[i]) ?? "");
};

/** El premio de cada lugar tal como está en los campos: el cuadro de siempre es el del 1.er. */
export const premiosDeLosCampos = (): string[] => {
  const campo = document.getElementById("prize");
  return [campo instanceof HTMLInputElement ? campo.value : "", ...camposDeLugares().map((i) => i.value)];
};

/**
 * Vacía los campos de los lugares 2 en adelante. El cuadro de siempre (`#prize`, el 1.er premio) no se toca: lo
 * maneja quien llama, con `ponerPremio`. Sirve para que un sorteo nuevo no herede los premios del anterior.
 */
export function vaciarLugares(): void {
  reserva = [];
  for (const input of camposDeLugares()) input.value = "";
  alCambiar();
}

/**
 * Vuelve a escribir en los campos de los lugares 2 en adelante lo que se guardó de ellos tal como estaba (el borrador de
 * la pestaña, el modo de turnos). Los campos siguen la cantidad de ganadores de ahora: lo que no tiene campo no se
 * escribe. Va aparte del texto que se sella para no perder el premio que no entraba ni mover uno de lugar.
 */
export function reponerLugares(valores: readonly unknown[]): void {
  actualizarLugares();
  camposDeLugares().forEach((input, i) => {
    const valor = valores[i];
    if (typeof valor === "string") input.value = recortar(valor);
  });
  // Lo que no tiene campo porque la lista todavía no alcanza espera en la reserva, como si la lista lo hubiera sacado.
  reserva = valores.map((v) => (typeof v === "string" ? recortar(v) : ""));
  alCambiar();
}

/** El premio que se sella: los lugares armados en un solo texto; con el campo único queda tal cual. */
export function premioActual(): string {
  return sellarCon(premiosDeLosCampos(), getLang());
}

/**
 * Cambió lo escrito, cuántos ganan o el idioma: pone o saca el rótulo del cuadro de arriba, que depende de si hay premio en otro lugar,
 * y vuelve a mirar los avisos de los premios.
 */
function alCambiar(): void {
  rotularElPrimero();
  refrescarAvisoDePlata();
  mirarPremioPronto();
  decirLoQueSeAcorta();
}

const ACORTA = {
  es: {
    solo: (nombre: string) => `Este premio es muy largo y se guarda así: ${nombre}`,
    van: (nombres: string) => `En los celulares y al comprobar, estos premios se leen así: ${nombres}`,
    mas: (n: number) => ` y ${n} más`,
    afuera: "En los celulares, algunos premios van más cortos.",
    conNumero: "En los celulares y al comprobar, algunos premios van con su número.",
    afueraSolo: "Este premio es muy largo y se guarda más corto.",
    sinNombre: (n: number) => `Son muchos premios distintos: ${n === 1 ? "uno va a salir sin nombre" : `${n} van a salir sin nombre`} en los celulares.`,
  },
  en: {
    solo: (nombre: string) => `This prize is too long and is saved like this: ${nombre}`,
    van: (nombres: string) => `On phones and when checking, these prizes read like this: ${nombres}`,
    mas: (n: number) => ` and ${n} more`,
    afuera: "On phones, some prizes show shorter.",
    conNumero: "On phones and when checking, some prizes show their number.",
    afueraSolo: "This prize is too long and is saved shorter.",
    sinNombre: (n: number) => `That is a lot of different prizes: ${n === 1 ? "one will show without its name" : `${n} will show without their names`} on phones.`,
  },
} as const;
/** Lo que ya no vale se va en el acto. Lo que se dice espera a que se deje de escribir: el lector de pantalla lo lee una vez. */
const DEJO_DE_ESCRIBIR_MS = 600;
let relojDeLoCorto = 0;

/**
 * Debajo de los premios, antes de sellar: cómo van a leerse en los demás aparatos los que no entran enteros, y cuántos se quedan sin
 * nombre. No frena la tecla. Acá se siguen viendo enteros, y sin decirlo nadie se enteraba.
 */
function decirLoQueSeAcorta(): void {
  const linea = document.getElementById("prize-corto");
  if (!linea) return;
  const decir = (soloSiYaNoVa = false): void => {
    const lugares = premiosDeLosCampos(), { cortos, conNumero, sinNombre, solo } = loQueSeAcorta(lugares, premioActual()), L = ACORTA[getLang()];
    const nombres = cortos.slice(-3).reverse().join(", ") + (cortos.length > 3 ? L.mas(cortos.length - 3) : "");
    const dice = [sinNombre ? L.sinNombre(sinNombre) : "", solo ? L.solo(nombres) : cortos.length ? L.van(nombres) + (nombres.endsWith("…") ? "" : ".") : ""].filter(Boolean).join(" ");
    if (dice && soloSiYaNoVa) return;
    // Con la ventana de los premios cerrada, arriba de la tecla: una frase, sin los nombres (mundo/premios.ts).
    const afuera = sinNombre ? L.sinNombre(sinNombre) : solo ? L.afueraSolo : conNumero ? L.conNumero : cortos.length ? L.afuera : "";
    if (afuera) linea.dataset.afuera = afuera;
    else delete linea.dataset.afuera;
    if (linea.textContent !== dice) linea.textContent = dice;
  };
  window.clearTimeout(relojDeLoCorto);
  if (linea.textContent) decir(true);
  relojDeLoCorto = window.setTimeout(() => {
    if (typeof document !== "undefined") decir();
  }, DEJO_DE_ESCRIBIR_MS);
}

/** Los premios que ya salieron en esta sentada: se marcan para no repetir sin querer. */
let salieron: string[] = [];
let montado = false;

/** Los premios que ya salieron en esta sentada, para que los renglones de la herramienta por momentos los marquen igual. */
export const premiosQueSalieron = (): readonly string[] => salieron;

/** Dónde está el cuadro y los botones, o null si la página no los tiene (no es la herramienta). */
function partes(): { campo: HTMLInputElement; caja: HTMLElement } | null {
  const campo = document.getElementById("prize");
  const caja = document.getElementById("prize-chips");
  return campo instanceof HTMLInputElement && caja ? { campo, caja } : null;
}

/** El último campo de lugar que tuvo el foco: los botones de sugerencias lo usan aunque el foco esté en un botón. */
let ultimoCampoDeLugar: HTMLInputElement | null = null;

/**
 * El campo en el que Escape cerró las sugerencias: ahí no se reabren hasta la próxima tecla que escriba o hasta que el foco
 * salga de los premios. Es el campo y no un sí o no: volver del botón al campo con Escape no las reabre, y pasar a otro sí.
 */
let cerradasEn: HTMLInputElement | null = null;

/** Dónde vivían las sugerencias al montar, para devolverlas ahí cuando el foco vuelve al 1.er premio. */
let sitioDeSugerencias: { padre: Node; siguiente: Node | null } | null = null;

/** El campo de premio que tiene el foco, o el primero si ninguno lo tiene: las sugerencias hablan de ese. */
function campoConFoco(): HTMLInputElement | null {
  const p = partes();
  if (!p) return null;
  const activo = document.activeElement;
  if (activo instanceof HTMLInputElement && (activo === p.campo || camposDeLugares().includes(activo))) return activo;
  // Con el foco en una sugerencia, seguir hablando del último lugar que se escribió y no del 1.er premio.
  if (activo instanceof Node && p.caja.contains(activo)) {
    if (ultimoCampoDeLugar?.isConnected && camposDeLugares().includes(ultimoCampoDeLugar)) return ultimoCampoDeLugar;
  }
  return p.campo;
}

/** El número de lugar de un campo de premio: el cuadro de siempre es el 1 y los demás dicen el suyo en `data-lugar`. */
function lugarDelCampo(campo: HTMLInputElement): number {
  if (campo === document.getElementById("prize")) return 1;
  const n = Number(campo.dataset.lugar);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/**
 * El grupo de sugerencias dice para qué lugar son: el lector lo nombra con el campo que tiene el foco. Para el cuadro de
 * arriba, solo cuando ese cuadro dice 1.er premio (`primeroLlevaLugar`, el criterio de `rotularElPrimero`): con un solo
 * ganador, o sin premio en otro lugar, lo escrito se lo llevan todos y el grupo se llama como el cuadro, ¿Qué se sortea?
 */
function rotularSugerencias(caja: HTMLElement, campo: HTMLInputElement): void {
  if (campo === document.getElementById("prize") && !primeroLlevaLugar()) {
    caja.removeAttribute("aria-label");
    caja.setAttribute("aria-labelledby", "prize-etiqueta");
    return;
  }
  caja.removeAttribute("aria-labelledby");
  caja.setAttribute("aria-label", T[getLang()].prizeSugerencias(lugarDelCampo(campo)));
}

/** Enfoca algo dentro de una caja que se recorre y lo lleva a la vista, sin mover la página más de lo necesario. */
function enfocarALaVista(el: HTMLElement): void {
  el.focus({ preventScroll: true });
  el.scrollIntoView?.({ block: "nearest" });
}

/**
 * Los recientes que se ofrecen en un campo. Un reciente sellado con premios distintos es el texto armado (1.er premio:
 * Termo, 2.º premio: Bici): en el cuadro de arriba se ofrece entero, porque `ponerPremio` lo vuelve a repartir en sus
 * campos, y en el campo de un lugar se ofrece cada premio por separado, que es lo que ese campo lleva.
 */
function recientesDelCampo(campo: HTMLInputElement): string[] {
  const recientes = leerRecientes();
  if (campo === document.getElementById("prize")) return recientes;
  return recientes.flatMap((r) => {
    const lugares = lugaresDeMeta(r);
    return lugares ? lugares.map((l) => l.premio) : [r];
  });
}

/**
 * Mueve la caja de sugerencias justo después del campo que tiene el foco. Con el 1.er premio vuelve a su sitio. Si ya está
 * ahí no se toca: sacarla y volver a ponerla le quitaría el foco a la sugerencia que lo tenga.
 */
function ubicarSugerencias(caja: HTMLElement, campo: HTMLInputElement): void {
  if (campo !== document.getElementById("prize")) {
    if (campo.isConnected && campo.nextSibling !== caja) campo.insertAdjacentElement("afterend", caja);
    return;
  }
  const sitio = sitioDeSugerencias;
  if (sitio?.padre.isConnected && (sitio.siguiente === null || sitio.siguiente.parentNode === sitio.padre)) {
    if (caja.parentNode !== sitio.padre || caja.nextSibling !== sitio.siguiente) sitio.padre.insertBefore(caja, sitio.siguiente);
    return;
  }
  const fila = campo.closest(".premio-fila") ?? campo;
  if (fila.nextSibling !== caja) fila.insertAdjacentElement("afterend", caja);
}

/**
 * Las sugerencias vuelven a su sitio de siempre, debajo del 1.er premio, si están junto a un campo de lugar. Esos campos
 * viven en una caja que se vacía y se rearma (`armarCampos`), y vaciarla con ellas adentro las sacaba de la página para
 * siempre. Se esconden: el campo del que hablaban se va o ya no tiene el foco.
 */
function devolverSugerencias(): void {
  const p = partes();
  if (!p || !cajaLugares()?.contains(p.caja)) return;
  ubicarSugerencias(p.caja, p.campo);
  cerradasEn = null;
  ultimoCampoDeLugar = null;
  sugerir(false);
}

/**
 * Muestra u oculta las sugerencias según el campo: salen vacío y enfocado, y se van al escribir, elegir o salir. Solo se
 * mudan junto al campo que tiene el foco: un premio escrito por código en otro campo no se las lleva.
 */
function mirarSugerencias(campo: HTMLInputElement): void {
  const p = partes();
  // Si ya se veían debajo de este mismo campo: entonces no hay nada que acercar.
  const yaSeVeian = !!p && p.caja.classList.contains("sugiere") && p.caja.previousElementSibling === campo;
  if (p && document.activeElement === campo) ubicarSugerencias(p.caja, campo);
  // Escape las cerró en otro campo: en este salen como siempre.
  if (cerradasEn !== campo) cerradasEn = null;
  // Los botones se arman para el cuadro de arriba o para un lugar (`recientesDelCampo`): al pasar de uno al otro, se rearman.
  if (p && document.activeElement === campo && pintadoParaUnLugar !== (campo !== p.campo)) pintar();
  const salen = !cerradasEn && document.activeElement === campo && !campo.value.trim() && !campo.disabled;
  sugerir(salen);
  // Debajo de un lugar al fondo de la columna, con el teclado del celular abierto o con zoom, se abrirían fuera de la vista: se
  // acercan una vez, al abrirse junto a ese campo. El foco se queda en el campo, para seguir escribiendo.
  if (p && salen && !yaSeVeian && campo !== p.campo) p.caja.scrollIntoView?.({ block: "nearest" });
  sincronizarPremios();
}

/** Si los botones se armaron por última vez para el campo de un lugar y no para el cuadro de arriba. */
let pintadoParaUnLugar = false;

export const sugeridos = (): string[] => {
  const v = T[getLang()].prizeSugeridos;
  return Array.isArray(v) ? v : [];
};

/** Arma los botones: los recientes y los sugeridos, marcando el elegido y los que ya salieron. */
function pintar(): void {
  const p = partes();
  if (!p) return;
  const { caja } = p;
  const campo = campoConFoco() ?? p.campo;
  pintadoParaUnLugar = campo !== p.campo;
  rotularSugerencias(caja, campo);
  const usados = new Set(salieron.map(clave));
  caja.innerHTML = opciones(sugeridos(), recientesDelCampo(campo))
    .map((o) => {
      const ya = usados.has(clave(o.texto));
      const texto = esc(o.texto);
      const clases = [o.reciente ? "reciente" : "", ya ? "salio" : ""].filter(Boolean).join(" ");
      const aviso = [o.reciente ? t("prizeRecent") : "", ya ? t("prizeUsed") : ""].filter(Boolean).join(", ");
      return (
        `<button type="button" class="${clases}" data-premio="${texto}" aria-pressed="${esElegido(campo.value, o.texto)}"` +
        `${aviso ? ` title="${aviso}"` : ""}${campo.disabled ? " disabled" : ""}>` +
        `${o.reciente ? '<span aria-hidden="true">↺ </span>' : ""}${ya ? '<span aria-hidden="true">✓ </span>' : ""}${texto}` +
        `${ya ? `<span class="sr-only"> (${t("prizeUsed")})</span>` : ""}</button>`
      );
    })
    .join("");
}

/** Pone lo que dice el cuadro en los botones: cuál está elegido, y si se pueden tocar. */
export function sincronizarPremios(): void {
  const p = partes();
  if (!p) return;
  const campo = campoConFoco() ?? p.campo;
  rotularSugerencias(p.caja, campo);
  for (const b of p.caja.querySelectorAll<HTMLButtonElement>("button[data-premio]")) {
    b.setAttribute("aria-pressed", String(esElegido(campo.value, b.dataset.premio ?? "")));
    b.disabled = campo.disabled;
  }
}

/**
 * Escribe el premio en el cuadro (el sello, la imagen y las bases lo leen de ahí) y refleja el cambio. Un texto
 * armado por lugares vuelve a sus campos: el 1.er al cuadro de siempre y los demás a los suyos, aunque la cantidad
 * de ganadores de ahora no los ofrezca (se restauro un sorteo ya sellado).
 */
export function ponerPremio(valor: string): void {
  const p = partes();
  if (!p) return;
  const lugares = lugaresDeMeta(valor);
  if (lugares) {
    // Cada premio vuelve al campo de su número de lugar, no al de su orden en el texto: si el 1.º quedó vacío, el
    // 2.º no sube al cuadro de arriba. Por eso hacen falta campos hasta el lugar más alto, no tantos como premios.
    armarCampos(Math.max(lugaresApagados ? 1 : ganadoresPedidos(), ...lugares.map((l) => l.lugar)));
    p.campo.value = recortar(lugares.find((l) => l.lugar === 1)?.premio ?? "");
    const caja = cajaLugares();
    for (const { lugar, premio } of lugares) {
      if (lugar === 1) continue;
      const input = caja?.querySelector<HTMLInputElement>(`input[data-lugar="${lugar}"]`);
      if (input) input.value = recortar(premio);
    }
  } else {
    actualizarLugares();
    p.campo.value = recortar(valor);
  }
  sincronizarPremios();
  alCambiar();
  // Sin `input`, que es del teclado: lo escuchan el resumen de "Sellar la lista" y la barra, que lo muestran.
  p.campo.dispatchEvent(new CustomEvent("tinkazo:premio"));
}

/**
 * Anota un premio como usado en un sello: la próxima vez es uno de los últimos.
 * Se llama solo con sorteos de verdad, no con la demo.
 */
export function recordarPremio(premio: string): void {
  if (!limpio(premio)) return;
  guardarEnteros(premio);
  guardarRecientes(agregarReciente(leerRecientes(), premio));
  pintar();
}

/** Un premio ya salió en esta sentada: queda marcado "ya salió" hasta recargar o empezar de nuevo. */
export function marcarSalio(premio: string): void {
  if (!limpio(premio) || salieron.some((p) => clave(p) === clave(premio))) return;
  salieron = [...salieron, limpio(premio)];
  pintar();
}

/** Empieza de nuevo (otra lista, otro evento): ninguno está marcado. */
export function olvidarSalieron(): void {
  if (!salieron.length) return;
  salieron = [];
  pintar();
}

/** Los botones de la herramienta: se arman, se tocan, y se vuelven a armar al cambiar de idioma. */
export function montarPremios(): void {
  const p = partes();
  if (!p || montado) return;
  montado = true;
  sitioDeSugerencias = { padre: p.caja.parentNode as Node, siguiente: p.caja.nextSibling };
  // Debajo del cuadro, la línea que dice que lo escrito lo ven todos, si trae un dato de una persona (premio-publico.ts).
  (p.campo.closest(".premio-fila") ?? p.campo).after(lineaDelCampo(p.campo));
  p.caja.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-premio]");
    const campo = campoConFoco();
    if (!b || !campo || campo.disabled) return;
    // Al elegir con el teclado el foco está en la caja; reubicarla puede soltarlo antes de tiempo.
    const desdeSugerencia = document.activeElement instanceof Node && p.caja.contains(document.activeElement);
    const texto = alternar(campo.value, b.dataset.premio ?? "");
    if (campo === p.campo) {
      ponerPremio(texto);
    } else {
      // Un texto armado por lugares no entra en el campo de un lugar: el sello quedaría con un rótulo dentro de otro y no
      // se podría leer por lugares. `recientesDelCampo` ya no los ofrece ahí, y esto frena uno que quedara de antes.
      if (lugaresDeMeta(texto)) return;
      campo.value = recortar(texto);
      campo.dispatchEvent(new Event("input", { bubbles: true }));
      sincronizarPremios();
      alCambiar();
    }
    sugerir(false);
    // Elegido en el 1.er premio: en un celular el teclado se va, que taparía la tecla. El foco pasa a lo que sigue, cuántos
    // ganan, y no queda en el aire: con el teclado se sigue desde ahí. En el campo de un lugar, ese botón queda arriba y
    // cambiaría cuántos ganan: el foco se queda en el campo. Si se eligió desde una sugerencia, vuelve al campo que escribió.
    if (document.activeElement === campo) {
      if (campo !== p.campo) return;
      const sigue = document.getElementById("nw-mas");
      if (sigue instanceof HTMLButtonElement && !sigue.disabled && !sigue.hidden) sigue.focus({ preventScroll: true });
      else campo.blur();
    } else if (desdeSugerencia || (document.activeElement instanceof Node && p.caja.contains(document.activeElement))) {
      enfocarALaVista(campo);
    }
  });
  // Apretar una sugerencia no le saca el foco al campo: si se lo sacara, se irían antes de recibir el toque.
  p.caja.addEventListener("mousedown", (e) => e.preventDefault());
  const mirar = (e: Event): void => {
    ultimoCampoDeLugar = null;
    if (e.type === "input") cerradasEn = null;
    mirarSugerencias(p.campo);
  };
  p.campo.addEventListener("focus", mirar);
  p.campo.addEventListener("click", mirar);
  p.campo.addEventListener("input", mirar);
  // Los campos de cada lugar se arman y se rearman: los escucha su caja, que no cambia.
  const lugares = cajaLugares();
  const mirarLugar = (e: Event): void => {
    if (e.target instanceof HTMLInputElement) {
      ultimoCampoDeLugar = e.target;
      if (e.type === "input") cerradasEn = null;
      mirarSugerencias(e.target);
    }
  };
  lugares?.addEventListener("focusin", mirarLugar);
  lugares?.addEventListener("click", mirarLugar);
  lugares?.addEventListener("input", mirarLugar);
  /** El foco está en los premios: en un campo de premio o en una sugerencia. */
  const enLosPremios = (nodo: EventTarget | null): boolean =>
    nodo instanceof Node && (nodo === p.campo || p.caja.contains(nodo) || camposDeLugares().some((c) => c === nodo));
  // El foco sale de los premios, de un campo o de una sugerencia a otra parte: se van y la caja vuelve a su sitio, fuera de
  // los campos de lugar que se rearman. Si pasa a otro campo o a una sugerencia, decide lo que lo recibe (`mirarSugerencias`).
  const alSalir = (e: FocusEvent): void => {
    if (enLosPremios(e.relatedTarget)) return;
    cerradasEn = null;
    sugerir(false);
    devolverSugerencias();
  };
  // Escape cierra las sugerencias del campo que tiene el foco y, desde una sugerencia, vuelve a ese campo.
  const alEscape = (e: KeyboardEvent): void => {
    const activo = document.activeElement;
    if (e.key !== "Escape" || !enLosPremios(activo)) return;
    const campo = campoConFoco();
    cerradasEn = campo;
    sugerir(false);
    if (activo instanceof Node && p.caja.contains(activo) && campo) enfocarALaVista(campo);
  };
  // Con la flecha abajo se pasa a las sugerencias del campo que tiene el foco, para alcanzarlas con el teclado.
  const bajarASugerencias = (e: KeyboardEvent): void => {
    if (e.key !== "ArrowDown") return;
    // Con el foco ya en una sugerencia, la flecha abajo pasa a la siguiente y no vuelve a la primera.
    if (e.target instanceof Element && e.target.closest("#prize-chips")) {
      const botones = [...p.caja.querySelectorAll<HTMLButtonElement>("button[data-premio]:not([disabled])")];
      const actual = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
      const siguiente = actual ? botones[botones.indexOf(actual) + 1] : undefined;
      if (!siguiente) return;
      e.preventDefault();
      enfocarALaVista(siguiente);
      return;
    }
    if (!document.getElementById("premio-campo")?.classList.contains("sugiere")) return;
    const primera = p.caja.querySelector<HTMLButtonElement>("button[data-premio]:not([disabled])");
    if (!primera) return;
    e.preventDefault();
    enfocarALaVista(primera);
  };
  // Las sugerencias viven en una de estas dos cajas, la del 1.er premio o la de los lugares, que no se tocan entre sí: cada
  // tecla y cada salida de un campo o de una sugerencia llega a una sola.
  for (const contenedor of [document.getElementById("premio-campo"), lugares]) {
    contenedor?.addEventListener("focusout", alSalir);
    contenedor?.addEventListener("keydown", (e) => {
      alEscape(e);
      bajarASugerencias(e);
    });
  }
  // Por si una página no tiene la caja del 1.er premio: Escape y la salida desde una sugerencia las cierran igual. Atender
  // dos veces lo mismo no cambia nada. La flecha abajo no va acá, porque saltaría dos sugerencias.
  p.caja.addEventListener("focusout", alSalir);
  p.caja.addEventListener("keydown", alEscape);
  document.getElementById("btn-premios-lugar")?.addEventListener("click", () => {
    lugaresAbiertos = true;
    mostrarLugares();
    camposDeLugares()[0]?.focus();
  });
  p.campo.addEventListener("input", sincronizarPremios);
  p.campo.addEventListener("input", alCambiar);
  lugares?.addEventListener("input", alCambiar);
  // Con más de un ganador, un campo por lugar: sigue la cantidad y, al cambiar de idioma, los rótulos.
  document.getElementById("nw")?.addEventListener("change", actualizarLugares);
  document.getElementById("nw")?.addEventListener("input", actualizarLugares);
  // La lista creció o se achicó y el contador dice otra cantidad: los campos lo siguen.
  document.getElementById("nw")?.addEventListener(CAMBIO_MOSTRADO, seguirALaLista);
  // El idioma cambia los rótulos y no la cantidad: los campos se rearman sin olvidar lo que la lista sacó de la vista.
  onLangChange(() => {
    pintar();
    seguirALaLista();
  });
  actualizarLugares();
  pintar();
}

/** Para las pruebas: vuelve al estado de recién cargada la página. */
export function reiniciarPremios(): void {
  salieron = [];
  montado = false;
  lugaresAbiertos = false;
  ultimoCampoDeLugar = null;
  cerradasEn = null;
  sitioDeSugerencias = null;
}

