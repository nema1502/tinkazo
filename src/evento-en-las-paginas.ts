/**
 * Precios y Términos cuando el servicio cuenta el evento entero como uno (`evento-cuenta.ts`).
 *
 * Lo dice el servicio, en `GET /v1/alta/precios` (`evento`), y no una variable del sitio que se pueda desfasar: con un servicio de
 * antes, con la regla apagada o sin respuesta, las páginas quedan como están escritas. Con la regla, las frases que contaban sorteos
 * dicen eventos, y las dos páginas suman lo que es un evento, con los números que manda el servicio.
 *
 * Va en su propio `<script>` de `precios.html` y `terminos.html`, y no adentro de `pagina.ts`: ese lo importa también la página del
 * celular de quien se anota, que está en su tope de peso. Acá está solo la pregunta: lo que se dice (`evento-dicho-en-las-paginas.ts`)
 * baja recién si el servicio contesta que cuenta así.
 */
import { leerNumerosDelEvento } from "./evento-cuenta";
import { senalConPlazo } from "./senal-con-plazo";
import { configDelPortero } from "./stellar/patrocinio-config";
import "./version-nueva";

/** La regla, como la manda el servicio. */
export interface ReglaDelEvento {
  horas: number;
  tandas: number;
  tandasSinLlave: number;
  premios: number;
  /** Lo que cuesta un evento, en dólares digitales, si se vende por unidad. */
  usdc: string | null;
}

/** La regla de una respuesta de `/v1/alta/precios`, o null si no vino o no se entiende. */
export function leerRegla(x: unknown): ReglaDelEvento | null {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const numeros = leerNumerosDelEvento(o.evento);
  if (o.red !== "mainnet" || !numeros) return null;
  const u = (o.unidad && typeof o.unidad === "object" ? o.unidad : null) as Record<string, unknown> | null;
  const usdc = o.pago === true && typeof u?.usdc === "string" && /^\d{1,4}(?:\.\d{1,2})?$/.test(u.usdc) ? u.usdc : null;
  return { ...numeros, usdc };
}

/** Dónde va en cada página: debajo de las tarjetas de Precios, o después de lo primero que dicen los Términos. */
const lugarDe = (): Element | null => document.querySelector(".precios-tarjetas") ?? document.querySelector('[data-i="tmQ1T"]')?.closest("article") ?? null;

/** Lo más que se espera la regla: una respuesta más tarde cambiaría el texto que la persona ya está leyendo. */
const PLAZO_MS = 6_000;

/** Le pregunta la regla al servicio de la red principal. null sin dirección, sin respuesta a tiempo o sin la regla. Nunca lanza. */
export async function preguntarLaRegla(o: { fetch?: typeof fetch; url?: string | null } = {}): Promise<ReglaDelEvento | null> {
  const url = o.url !== undefined ? o.url : configDelPortero({ red: "mainnet" }).url;
  if (!url) return null;
  try {
    const r = await (o.fetch ?? fetch)(`${url}/v1/alta/precios`, { credentials: "omit", signal: senalConPlazo(PLAZO_MS) });
    return r.status === 200 ? leerRegla(await r.json()) : null;
  } catch {
    return null;
  }
}

/** Lo que se dice, en su propio pedazo. */
const bajarLoDicho = () => import("./evento-dicho-en-las-paginas");

/** Las dos páginas que lo dicen. Si lo que se dice no baja, la página queda como está escrita, que es cierta igual. Nunca lanza. */
export async function montar(o: NonNullable<Parameters<typeof preguntarLaRegla>[0]> & { bajar?: typeof bajarLoDicho } = {}): Promise<boolean> {
  const regla = await preguntarLaRegla(o);
  if (!regla) return false;
  try {
    (await (o.bajar ?? bajarLoDicho)()).decirEnEventos(regla, lugarDe);
    return true;
  } catch {
    return false;
  }
}

// Solo con el acceso por el servicio en el armado: sin él, la página no le pregunta nada a nadie.
if (import.meta.env.VITE_ALTA === "1" && typeof document !== "undefined" && lugarDe()) void montar();
