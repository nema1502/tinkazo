/**
 * Las palabras del premio que hacen que su número no sea el monto: un límite o un aproximado ("hasta 50 USD", "50 USD al
 * menos"), o una escala que quedó separada del número ("USD 5 de mil"). Las usa `montoPropuestoDelPremio` (`pagar-premio.ts`)
 * para dejar el campo vacío. Es plata: una palabra de más en estas listas solo hace que la persona elija el monto, y una de
 * menos puede proponer uno que el premio no dice. Van sin tildes y en minúsculas. Lógica pura, sin DOM y sin red.
 */

const lista = (palabras: string): ReadonlySet<string> => new Set(palabras.split(" "));

/** En cualquier lado antes del número: lo vuelven un tope, un piso o un aproximado. */
const LIMITE_ANTES = lista(
  "hasta desde menos min minimo minima minimos minimas minimum max maximo maxima maximos maximas maximum least " +
    "aprox aproximado aproximadamente approx approximately",
);
/** Solo justo antes del número o de su moneda ("unos 50 USD", "up to USD 50", "mil 50 USD"): en otro lado no dicen nada del monto. */
const JUSTO_ANTES = lista(
  "casi unos unas cerca alrededor most to from over under above below than about around nearly almost roughly " +
    "mil miles millon millones cien ciento cientos hundred thousand million",
);
/** Lo que puede ir entre una de esas palabras y el número ("cerca de 50 USD", "mil con 50 USD"). */
const NEXOS = lista("de con y of and");
/** En cualquier lado después del número: una escala, un porcentaje, un límite o un monto que se reparte. */
const DUDA_DESPUES = lista(
  "mil miles millar millares mill millon millones millardo millardos billon billones thousand thousands million millions billion billions " +
    "cien ciento cientos porciento percent hundred hundreds menos min minimo minima minimum max maximo maxima maximum least " +
    "aprox aproximado aproximadamente approx approximately repartir dividir compartir split",
);
/** Las escalas de una o dos letras: solo cuentan donde iría la escala, no en un nombre ("para Ana M."). */
const ESCALA_CORTA = lista("k m mm mn b bn");
/** Lo que se saltea para ver qué sigue: la moneda y las palabras permitidas después del número. */
const DE_PASO = lista("usdc usd us dolar dolares dollar dollars digitales de para al cada c u por");
const MONEDA = lista("usdc usd us");
/** Un porcentaje o centavos escritos con su signo. */
const SIGNO_DESPUES = /[%‰¢]/u;

/** Las palabras de un texto, en minúsculas y sin tildes. */
const palabrasDe = (texto: string): string[] =>
  texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((p) => p !== "");

/** Si lo que hay antes o después del único número del premio hace dudar de que ese número sea el monto. */
export function numeroConDuda(antes: string, despues: string): boolean {
  const previas = palabrasDe(antes);
  if (previas.some((p) => LIMITE_ANTES.has(p))) return true;
  while (MONEDA.has(previas.at(-1) ?? "")) previas.pop();
  const ultima = previas.at(-1) ?? "";
  const anterior = previas.at(-2) ?? "";
  if (JUSTO_ANTES.has(ultima)) return true;
  // "más de 50 USD" es un piso, y "una polera más 50 USD" no.
  if (NEXOS.has(ultima) && (JUSTO_ANTES.has(anterior) || anterior === "mas")) return true;

  const siguen = palabrasDe(despues);
  if (SIGNO_DESPUES.test(despues) || siguen.some((p) => DUDA_DESPUES.has(p))) return true;
  // "50 USD (o más)": al final del texto es un piso. En el medio puede ser "para el más votado".
  if (siguen.at(-1) === "mas" || siguen.at(-1) === "more") return true;
  return ESCALA_CORTA.has(siguen.find((p) => !DE_PASO.has(p)) ?? "");
}
