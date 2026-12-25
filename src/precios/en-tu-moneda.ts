/**
 * Un precio dicho en la moneda de cada persona (`VITE_PRECIOS_LOCALES`), sin DOM y sin red. Hay dos clases y no se mezclan:
 *
 * - Se cobra en esa moneda: va ese número solo, tal como lo cobra el servicio (Bs 6).
 * - Se paga con dólares digitales: va el dólar primero, como siempre, y al lado cuánto es más o menos (unos ARS 12.500). Ese cambio lo
 *   pone la app con que se paga, así que se dice como lo que es: redondeado para arriba y nunca menos que el precio.
 *
 * La página de precios, la ventana de compra y el panel de una empresa usan todos `precioEnTuMoneda`.
 */
import { CAMBIOS, DIAS_DE_AVISO, DIAS_QUE_VALE, type Cambio, type Moneda } from "./cambios";

export type { Moneda };
/** Lo que se puede elegir: una moneda, o solo dólares. */
export type Elegida = Moneda | "USD";
type Idioma = "es" | "en";

export const MONEDAS = Object.keys(CAMBIOS) as readonly Moneda[];

const DIA = 86_400_000;
/** Un dólar, en la unidad en que se escriben los precios. */
const DOLAR = 10_000_000n;
/** Con el espacio que no se parte: el monto nunca queda en dos renglones. */
const DURO = String.fromCharCode(0xa0);

/** Cómo se escribe cada una. El signo solo no alcanza: es el mismo para cinco países y para el dólar. */
const SIGNO: Readonly<Record<Moneda, string>> = { BOB: "Bs", ARS: "ARS", BRL: "R$", MXN: "MXN", COP: "COP", PEN: "S/", CLP: "CLP", UYU: "UYU", PYG: "Gs" };

/** Cuántos días pasaron desde que se miró ese cambio. */
const edad = (c: Cambio, ahora: number): number => (ahora - Date.parse(`${c.fecha}T00:00:00Z`)) / DIA;

/** Si ese cambio todavía se puede mostrar: no venció y su número tiene sentido. */
export const vale = (c: Cambio, ahora: number): boolean => edad(c, ahora) <= DIAS_QUE_VALE && c.porDolar >= c.rango[0] && c.porDolar <= c.rango[1];

/** Las monedas que vencen dentro de pocos días, o que ya vencieron: hay que ponerlas al día. */
export const porVencer = (ahora: number, cambios: Readonly<Record<string, Cambio>> = CAMBIOS): string[] =>
  Object.keys(cambios).filter((m) => edad(cambios[m] as Cambio, ahora) >= DIAS_QUE_VALE - DIAS_DE_AVISO);

/**
 * Para arriba, a un número que se diga fácil: hasta 10, de a medio. Hasta 20, de a uno. Después, dos cifras y, si la primera es un 1,
 * una más que es 0 o 5 (12.232 pasa a 12.500, y 6.216 a 6.300). Recibe y devuelve centavos.
 */
export function redondear(centavos: bigint): bigint {
  let paso = 50n;
  if (centavos > 1_000n) {
    let grande = 1_000n;
    while (centavos >= grande * 10n) grande *= 10n;
    paso = centavos < grande * 2n ? grande / 20n : grande / 10n;
    if (paso < 100n) paso = 100n;
  }
  return ((centavos + paso - 1n) / paso) * paso;
}

/** Un monto en centavos de su moneda, escrito como se lee en cada idioma: 12.500 en español y 12,500 en inglés. */
export function escribir(centavos: bigint, moneda: Moneda, idioma: Idioma): string {
  const [mil, coma] = idioma === "en" ? [",", "."] : [".", ","];
  const entero = String(centavos / 100n).replace(/\B(?=(?:\d{3})+$)/g, mil), resto = centavos % 100n;
  return `${SIGNO[moneda]}${DURO}${entero}${resto === 0n ? "" : `${coma}${String(resto).padStart(2, "0")}`}`;
}

/** Cuántos centavos de esa moneda son esos dólares al cambio del archivo, sin que falte ninguno. */
export function alCambio(usd: bigint, c: Cambio): bigint {
  const total = usd * BigInt(Math.round(c.porDolar * 100));
  return (total + DOLAR - 1n) / DOLAR;
}

export interface LoQueCuesta {
  /** El precio en dólares, en diezmillonésimos como lo escriben los servicios. */
  usd: bigint;
  /** La moneda de esta persona (`elegirMoneda`). */
  moneda: Elegida;
  idioma: Idioma;
  ahora: number;
  /** Lo que se cobra en una moneda, si se cobra así, tal como lo dijo el servicio. Sin esto, se paga con dólares digitales. */
  cobro?: { moneda: Moneda; centavos: bigint } | null;
  cambios?: Readonly<Record<Moneda, Cambio>>;
}

/**
 * Cómo se dice un precio: `solo` es lo que se cobra y reemplaza al precio en dólares, `alLado` acompaña al precio en dólares, y ninguno
 * de los dos es que queda el dólar como está. Nunca vienen los dos.
 */
export function precioEnTuMoneda(p: LoQueCuesta): { solo?: string; alLado?: string } {
  if (p.cobro) return { solo: escribir(p.cobro.centavos, p.cobro.moneda, p.idioma) };
  if (p.moneda === "USD" || p.usd <= 0n) return {};
  const cambio = (p.cambios ?? CAMBIOS)[p.moneda];
  if (!vale(cambio, p.ahora)) return {};
  return { alLado: `${p.idioma === "en" ? "about" : "unos"} ${escribir(redondear(alCambio(p.usd, cambio)), p.moneda, p.idioma)}` };
}

/* ------------------------------------------------------------ qué moneda */

const zonas = (region: string, ciudades: string): string[] => ciudades.split(" ").map((c) => `${region}/${c}`);

/** Las zonas horarias de cada país, con los nombres viejos que todavía dan algunos aparatos. */
export const ZONAS: Readonly<Record<Moneda, readonly string[]>> = {
  BOB: ["America/La_Paz"],
  ARS: [
    ...zonas("America/Argentina", "Buenos_Aires Catamarca ComodRivadavia Cordoba Jujuy La_Rioja Mendoza Rio_Gallegos Salta San_Juan San_Luis Tucuman Ushuaia"),
    ...zonas("America", "Buenos_Aires Catamarca Cordoba Jujuy Mendoza Rosario"),
  ],
  BRL: [
    ...zonas("America", "Araguaina Bahia Belem Boa_Vista Campo_Grande Cuiaba Eirunepe Fortaleza Maceio Manaus Noronha Porto_Acre Porto_Velho Recife Rio_Branco Santarem Sao_Paulo"),
    ...zonas("Brazil", "Acre DeNoronha East West"),
  ],
  MXN: [
    ...zonas("America", "Bahia_Banderas Cancun Chihuahua Ciudad_Juarez Ensenada Hermosillo Matamoros Mazatlan Merida Mexico_City Monterrey Ojinaga Santa_Isabel Tijuana"),
    ...zonas("Mexico", "BajaNorte BajaSur General"),
  ],
  COP: ["America/Bogota"],
  PEN: ["America/Lima"],
  CLP: [...zonas("America", "Coyhaique Punta_Arenas Santiago"), "Pacific/Easter", ...zonas("Chile", "Continental EasterIsland")],
  UYU: ["America/Montevideo"],
  PYG: ["America/Asuncion"],
};

export const esElegida = (x: unknown): x is Elegida => x === "USD" || MONEDAS.includes(x as Moneda);

/** La moneda de una persona, sin preguntarle: la que ya usó, la del lugar que dice su aparato y, si nada sirve, dólares. */
export function elegirMoneda(e: { usada: unknown; zona: string | null }): Elegida {
  if (esElegida(e.usada)) return e.usada;
  return MONEDAS.find((m) => e.zona !== null && ZONAS[m].includes(e.zona)) ?? "USD";
}

/** Unos dólares escritos con punto (`8.25`), como los dicen los servicios, en diezmillonésimos, o `null` si no son un monto. */
export function leerDolares(texto: string): bigint | null {
  const m = /^(\d{1,9})(?:\.(\d{1,7}))?$/.exec(texto.trim());
  return m ? BigInt(m[1] as string) * DOLAR + BigInt((m[2] ?? "").padEnd(7, "0")) : null;
}
