/**
 * Las palabras del premio que hacen que su número no sea el monto: un límite o un aproximado ("hasta 50 USD", "50 USD al
 * menos"), una escala que quedó separada del número ("USD 5 de mil"), una cantidad que lo multiplica, lo parte o lo reparte
 * ("dos entradas de 50 USD", "la mitad de 50 USD", "50 USD entre todos"), un pago cada tanto ("50 USD por mes") o una parte
 * del pago ("cuota de 50 USD"). Las usa `montoPropuestoDelPremio` (`pagar-premio.ts`) para dejar el campo vacío. Es plata: una
 * palabra de más en estas listas solo hace que la persona elija el monto, y una de menos puede proponer uno que el premio no
 * dice. Van sin tildes y en minúsculas. Lógica pura, sin DOM y sin red.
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
    "share shares shared sharing tope topes limite limites limit limits cap " +
    // Un pago en partes, o uno de varios: el número es lo de cada vez y no el premio entero.
    "cuota cuotas pago pagos abono abonos adelanto anticipo parcial parciales partes tramos plazos pico " +
    "installment installments instalment instalments payment payments advance deposit upfront partial",
);
/** Repartir, dividir, compartir y distribuir en cualquiera de sus formas, y los números de veintiuno a veintinueve. */
const OTRA_CANTIDAD_EMPIEZA = /^(?:repart|divid|divis|compart|distribu|prorrat|split|veinti)/u;
const esOtraCantidad = (p: string): boolean => OTRA_CANTIDAD.has(p) || OTRA_CANTIDAD_EMPIEZA.test(p);
/** Cada cuánto se paga. "Del mes" o "de la semana" nombran a quien gana ("la foto de la semana") y no cuentan. */
const PLAZO = lista(
  "hora horas dia dias semana semanas finde findes quincena quincenas mes meses bimestre bimestres trimestre trimestres cuatrimestre cuatrimestres " +
    "semestre semestres ano anos hour hours day days week weeks weekend weekends fortnight fortnights month months quarter quarters semester semesters year years",
);
/** Los días en plural, que en inglés y en sábado y domingo cambian de forma: son todos los de la semana, no uno. */
const CADA_TANTO = lista(
  "diario diarios diaria diarias diariamente hourly daily nightly sabados domingos " +
    "mondays tuesdays wednesdays thursdays fridays saturdays sundays",
);
/** Mensual, trimestral, monthly y parecidas, en cualquiera de sus formas ("mensualmente", "mensualidades"). */
const CADA_TANTO_EMPIEZA =
  /^(?:(?:bi|tri|cuatri|se)mestral|(?:bi|semi|tri)?(?:mensual|semanal|anual|annual|weekly|monthly|yearly)|quincenal|quarterly|fortnightly)/u;
/** De lunes a viernes el plural es igual: solo "los" dice que son todos ("los lunes"), y "hasta el viernes" es uno. */
const DIA_IGUAL = lista("lunes martes miercoles jueves viernes");
const pagaCadaTanto = (palabras: string[]): boolean =>
  palabras.some((p, i) => {
    if (CADA_TANTO.has(p) || CADA_TANTO_EMPIEZA.test(p)) return true;
    const previa = palabras[i - 1] ?? "";
    if (DIA_IGUAL.has(p)) return previa === "los";
    if (!PLAZO.has(p)) return false;
    // "Los fines de semana" son todos; "del fin de semana" es uno.
    if (previa === "de" && palabras[i - 2] === "fines") return true;
    const deQuien = previa === "la" || previa === "the" ? palabras[i - 2] : previa;
    return !(deQuien === "de" || deQuien === "del" || deQuien === "of");
  });
/**
 * Lo que sigue a "cada" o "por" es una lista cerrada: quien gana ("cada persona", "por ganador"). Con cualquier otra cosa
 * ("por partido", "cada feriado", "per night") el número puede ser lo de una sola vez, y no hay lista que las nombre a todas.
 */
const REPITE = lista("cada por per each every");
const A_QUIEN = lista("persona quien cual ganador ganadora participante cabeza person winner participant head");
/** "Cada uno" es cada persona, salvo que siga de qué ("cada uno de los partidos"). "Por una noche" no nombra a nadie. */
const UNO = lista("uno una one");
/** "Por" también dice el motivo: "por el primer lugar", "por ganar". */
const POR_ALGO = lista("el la su tu ganar participar");
/** Si un "cada" o un "por" no dice a quién se le paga. Antes del número, tampoco si le sigue el propio número ("cada 50 USD"). */
const repiteOtraCosa = (palabras: string[], antes: boolean): boolean =>
  palabras.some((p, i) => {
    if (!REPITE.has(p)) return false;
    const sigue = palabras[i + 1];
    if (sigue === undefined || MONEDA.has(sigue)) return antes && p !== "por";
    if (UNO.has(sigue)) return p === "por" || p === "per" || /^(?:del?|of)$/.test(palabras[i + 2] ?? "");
    return !(A_QUIEN.has(sigue) || REPITE.has(sigue) || (p === "por" && POR_ALGO.has(sigue)));
  });
/** Solo justo antes del número o de su moneda ("unos 50 USD", "up to USD 50"): en otro lado no dicen nada del monto. */
const JUSTO_ANTES = lista(
  "casi unos unas cerca alrededor como bajo supera superan supere superen superando excede exceden exceda excedan excediendo " +
    "most to from over under above below beyond than about around nearly almost roughly exceed exceeds exceeding",
);
/**
 * Una comparación, solo si un nexo la une al número ("mayor a 50 USD", "por encima de 50 USD", "menor o igual a 50 USD") o si
 * la sigue ("50 USD o superior"): "Premio mayor: 50 USD" y "una polera más 50 USD" no comparan nada.
 */
const COMPARA = lista(
  "mas mayor mayores menor menores superior superiores inferior inferiores encima arriba debajo abajo " +
    "more less fewer greater higher larger bigger lower smaller excess",
);
/** Una parte, solo si un nexo la une al número: "un cuarto de 50 USD" sí, "cuarto premio: 50 USD" no. */
const PARTE = lista("cuarto cuartos parte partes third thirds quarter quarters part parts");
/** Lo que puede ir entre una de esas palabras y el número ("cerca de 50 USD", "más de los 50 USD", "igual o mayor a 50 USD"). */
const NEXOS = lista("de con y los las a al o que igual iguales of and the or to than equal");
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
  if (previas.some((p) => LIMITE_ANTES.has(p) || esOtraCantidad(p)) || pagaCadaTanto(previas) || repiteOtraCosa(previas, true)) return true;
  if (SIGNO_DE_LIMITE_ANTES.test(antes)) return true;
  while (MONEDA.has(ultimaDe(previas))) previas.pop();
  if (JUSTO_ANTES.has(ultimaDe(previas))) return true;
  const conNexo = NEXOS.has(ultimaDe(previas));
  while (NEXOS.has(ultimaDe(previas))) previas.pop();
  const unida = conNexo ? ultimaDe(previas) : "";
  if (JUSTO_ANTES.has(unida) || PARTE.has(unida) || COMPARA.has(unida)) return true;

  const siguen = palabrasDe(despues);
  if (SIGNO_DESPUES.test(despues) || siguen.some((p) => DUDA_DESPUES.has(p) || esOtraCantidad(p)) || pagaCadaTanto(siguen)) return true;
  if (repiteOtraCosa(siguen, false)) return true;
  // "50 USD (o más)": al final del texto, o después de una "o", es un piso. En el medio puede ser "para el más votado".
  if (COMPARA.has(ultimaDe(siguen)) || siguen.some((p, i) => COMPARA.has(p) && (siguen[i - 1] === "o" || siguen[i - 1] === "or"))) return true;
  return ESCALA_CORTA.has(siguen.find((p) => !DE_PASO.has(p)) ?? "");
}
