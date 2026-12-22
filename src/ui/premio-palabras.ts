/**
 * Las palabras del premio que hacen que su número no sea el monto: un límite o un aproximado ("hasta 50 USD", "50 USD al
 * menos"), una escala que quedó separada del número ("USD 5 de mil"), una cantidad que lo multiplica, lo parte o lo reparte
 * ("dos entradas de 50 USD", "la mitad de 50 USD", "50 USD entre todos") o un pago cada tanto ("50 USD por mes"). Las usa
 * `montoPropuestoDelPremio` (`pagar-premio.ts`) para dejar el campo vacío. Es plata: una palabra de más en estas listas solo
 * hace que la persona elija el monto, y una de menos puede proponer uno que el premio no dice. Van sin tildes y en
 * minúsculas. Lógica pura, sin DOM y sin red.
 */

const lista = (palabras: string): ReadonlySet<string> => new Set(palabras.split(" "));

/** En cualquier lado antes del número: lo vuelven un tope, un piso o un aproximado. */
const LIMITE_ANTES = lista(
  "hasta desde menos min minimo minima minimos minimas minimum max maximo maxima maximos maximas maximum least " +
    "aprox aproximado aproximadamente approx approximately",
);
/**
 * Antes o después del número: lo multiplican, lo parten, lo reparten, lo suman entre varios o le ponen un tope. "Un" y "una"
 * no están: una sola cosa no cambia el monto ("un premio de 50 USD").
 */
const OTRA_CANTIDAD = lista(
  "mitad mitades medio media tercio tercios doble dobles triple triples cuadruple quintuple par pares pareja parejas docena docenas varios varias veces " +
    "half halves double twice triple thrice quadruple pair pairs couple dozen dozens several multiple times " +
    "dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte " +
    "treinta cuarenta cincuenta sesenta setenta ochenta noventa cien ciento cientos doscientos trescientos cuatrocientos quinientos " +
    "seiscientos setecientos ochocientos novecientos mil miles millon millones " +
    "two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty " +
    "thirty forty fifty sixty seventy eighty ninety hundred hundreds thousand thousands million millions " +
    "entre among amongst between todos todas ambos ambas both ganadores ganadoras winners total totales pozo pool " +
    "share shares shared sharing tope topes limite limites limit limits cap",
);
/** Repartir, dividir, compartir y distribuir en cualquiera de sus formas, y los números de veintiuno a veintinueve. */
const OTRA_CANTIDAD_EMPIEZA = /^(?:repart|divid|divis|compart|distribu|prorrat|split|veinti)/u;
const esOtraCantidad = (p: string): boolean => OTRA_CANTIDAD.has(p) || OTRA_CANTIDAD_EMPIEZA.test(p);
/** Cada cuánto se paga. "Del mes" o "de la semana" nombran a quien gana ("la foto de la semana") y no cuentan. */
const PLAZO = lista("hora horas dia dias semana semanas quincena mes meses ano anos hour hours day days week weeks month months year years");
const CADA_TANTO = lista(
  "mensual mensuales semanal semanales diario diarios diaria diarias quincenal quincenales anual anuales hourly daily weekly monthly yearly annual annually",
);
const pagaCadaTanto = (palabras: string[]): boolean =>
  palabras.some((p, i) => {
    if (CADA_TANTO.has(p)) return true;
    if (!PLAZO.has(p)) return false;
    const previa = palabras[i - 1] ?? "";
    const deQuien = previa === "la" || previa === "the" ? palabras[i - 2] : previa;
    return !(deQuien === "de" || deQuien === "del" || deQuien === "of");
  });
/** Solo justo antes del número o de su moneda ("unos 50 USD", "up to USD 50"): en otro lado no dicen nada del monto. */
const JUSTO_ANTES = lista("casi unos unas cerca alrededor most to from over under above below than about around nearly almost roughly");
/** Una parte, solo si un nexo la une al número: "un cuarto de 50 USD" sí, "cuarto premio: 50 USD" no. */
const PARTE = lista("cuarto cuartos parte partes third thirds quarter quarters part parts");
/** Lo que puede ir entre una de esas palabras y el número ("cerca de 50 USD", "más de los 50 USD"). */
const NEXOS = lista("de con y los las of and the");
/** En cualquier lado después del número: una escala, un porcentaje o un límite. */
const DUDA_DESPUES = lista(
  "millar millares mill millardo millardos billon billones billion billions porciento percent " +
    "menos less fewer up adelante min minimo minima minimum max maximo maxima maximum least " +
    "aprox aproximado aproximadamente approx approximately",
);
/** Las escalas de una o dos letras: solo cuentan donde iría la escala, no en un nombre ("para Ana M."). */
const ESCALA_CORTA = lista("k m mm mn b bn");
/** Lo que se saltea para ver qué sigue: la moneda y las palabras permitidas después del número. */
const DE_PASO = lista("usdc usd us dolar dolares dollar dollars digitales de para al cada c u por");
const MONEDA = lista("usdc usd us");
/** Un porcentaje, centavos o un piso ("USD 50+") escritos con su signo. */
const SIGNO_DESPUES = /[%‰¢+]/u;
/** Un límite o un aproximado escrito con su signo antes del número o de su moneda: mayor, menor, sus iguales y casi igual. */
const SIGNO_DE_LIMITE_ANTES = /[<>~\u2264\u2265\u2248]\s*(?:(?:usdc|usd|us\$|\$)\s*)?$/iu;

/** Las palabras de un texto, en minúsculas y sin tildes. */
const palabrasDe = (texto: string): string[] =>
  texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((p) => p !== "");
/** La última palabra, sin `at()`, que los Safari viejos no traen. */
const ultimaDe = (palabras: string[]): string => palabras[palabras.length - 1] ?? "";

/** Si lo que hay antes o después del único número del premio hace dudar de que ese número sea el monto. */
export function numeroConDuda(antes: string, despues: string): boolean {
  const previas = palabrasDe(antes);
  if (previas.some((p) => LIMITE_ANTES.has(p) || esOtraCantidad(p)) || pagaCadaTanto(previas) || SIGNO_DE_LIMITE_ANTES.test(antes)) return true;
  while (MONEDA.has(ultimaDe(previas))) previas.pop();
  if (JUSTO_ANTES.has(ultimaDe(previas))) return true;
  const conNexo = NEXOS.has(ultimaDe(previas));
  while (NEXOS.has(ultimaDe(previas))) previas.pop();
  const unida = conNexo ? ultimaDe(previas) : "";
  // "más de 50 USD" es un piso, y "una polera más 50 USD" no.
  if (JUSTO_ANTES.has(unida) || PARTE.has(unida) || unida === "mas") return true;

  const siguen = palabrasDe(despues);
  if (SIGNO_DESPUES.test(despues) || siguen.some((p) => DUDA_DESPUES.has(p) || esOtraCantidad(p)) || pagaCadaTanto(siguen)) return true;
  // "50 USD (o más)": al final del texto es un piso. En el medio puede ser "para el más votado".
  if (ultimaDe(siguen) === "mas" || ultimaDe(siguen) === "more") return true;
  return ESCALA_CORTA.has(siguen.find((p) => !DE_PASO.has(p)) ?? "");
}
