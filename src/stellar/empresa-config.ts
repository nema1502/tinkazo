/**
 * Los precios de los eventos, como los dice la página de precios nueva (`src/sitio/paginas/precios-nueva.ts`). Acá no se cobra
 * nada: cada servicio cobra con sus propios números, y un armado de producción no sale si no son los mismos
 * (`problemasDelPrecioConLosServicios`).
 *
 * - `VITE_PRECIO_EMPRESA`: solo con `1`, la página de precios nueva.
 * - `VITE_EVENTO_EMPRESA_PRECIO`: lo que cuesta un evento de empresa. La sala: `EVENTO_EMPRESA_PRECIO`.
 * - `VITE_EVENTO_EMPRESA_PERSONAS`: hasta cuánta gente se anota en uno. La sala: `EVENTO_EMPRESA_PERSONAS`.
 * - `VITE_COSTO_PREMIO`: lo que cuesta mandar cada premio en dólares. El portero y la sala: `COSTO_PREMIO`. Lo que el sitio cobra es
 *   `VITE_PREMIO_COSTO` (`costos-config.ts`): van con el mismo número, o la página diría uno y se cobraría otro.
 * - `VITE_PREMIO_MINIMO`: lo menos que puede ser cada premio en dólares. La sala: `PREMIO_MINIMO`. Tiene que alcanzar para retirarlo.
 *   El panel de quien organiza lo dice antes de cobrar (`ui/campana-premio-chico.ts`). Lo ya pagado sigue como se pagó.
 * - `VITE_PRECIOS`: lo que se vende para tu gente, escrito igual que `PRECIOS` del portero (`sorteo:<monto>:1:<días>` y, con los
 *   planes, `mes:<monto>:<eventos>:<días>`).
 * - `VITE_PLANES`: solo con `1`, los eventos que se compran juntos, para tu gente y para una empresa.
 * - `VITE_PLAN_EMPRESA`: los de una empresa, `<monto>:<eventos>:<días>`. El portero y la sala: `PLAN_EMPRESA`.
 *
 * Los montos van en dólares digitales con punto y hasta dos decimales. Sin algo que haga falta, o mal escrito, no hay página nueva:
 * queda la de siempre, nunca un precio dudoso.
 *
 * Es un archivo sin nada del navegador a propósito: lo lee también `vite.config.ts`.
 */
import { leerMinimo } from "./comision-config";
import { costoDelPremio } from "./costos-config";
import { costoDelRetiro, minimoDelRetiro } from "./retiro-config";

type Entorno = Readonly<Record<string, unknown>>;

/** Eventos que se compran juntos: cuánto cuestan, cuántos son y cuántos días valen. */
export interface Paquete {
  readonly precio: bigint;
  readonly eventos: number;
  readonly dias: number;
}

export interface LosPrecios {
  /** Un evento de empresa. */
  readonly evento: bigint;
  readonly personas: number;
  readonly costoPremio: bigint;
  /** Lo menos que puede ser cada premio en dólares: siempre alcanza para retirarlo. */
  readonly premioMinimo: bigint;
  readonly retiro: bigint;
  /** Un evento más para tu gente, o `null` si no se dice. */
  readonly suelto: Paquete | null;
  /** Los que se compran juntos, o `null` con los planes apagados. */
  readonly planes: { readonly gente: Paquete; readonly empresa: Paquete } | null;
}

export const precioDeEmpresaPrendido = (env: Entorno): boolean => env.VITE_PRECIO_EMPRESA === "1";
export const planesPrendidos = (env: Entorno): boolean => env.VITE_PLANES === "1";

function monto(crudo: unknown): bigint | null {
  const lectura = leerMinimo(crudo);
  return lectura.tipo === "valido" ? lectura.valor : null;
}

function cuantos(crudo: unknown, menos: number, mas: number): number | null {
  const n = typeof crudo === "string" && /^\d{1,4}$/.test(crudo.trim()) ? Number(crudo) : Number.NaN;
  return n >= menos && n <= mas ? n : null;
}

/** `<monto>:<eventos>:<días>`, o `null` si no está escrito así. */
export function leerPaquete(crudo: unknown): Paquete | null {
  if (typeof crudo !== "string") return null;
  const partes = crudo.trim().split(":");
  const precio = monto(partes[0]), eventos = cuantos(partes[1], 1, 1000), dias = cuantos(partes[2], 1, 3650);
  return partes.length === 3 && precio !== null && eventos !== null && dias !== null ? { precio, eventos, dias } : null;
}

/** Un producto de una lista escrita como `PRECIOS` del portero, por su nombre. */
export function productoDe(lista: unknown, nombre: string): Paquete | null {
  if (typeof lista !== "string") return null;
  const suyos = lista.split(",").map((x) => x.trim()).filter((x) => x.startsWith(`${nombre}:`));
  return suyos.length === 1 ? leerPaquete((suyos[0] ?? "").slice(nombre.length + 1)) : null;
}

const sueltoDe = (lista: unknown): Paquete | null => {
  const p = productoDe(lista, "sorteo");
  return p?.eventos === 1 ? p : null;
};

/** Los precios de este armado, o `null` con la llave apagada o si falta algo de un evento de empresa. */
export function losPrecios(env: Entorno): LosPrecios | null {
  if (!precioDeEmpresaPrendido(env)) return null;
  const evento = monto(env.VITE_EVENTO_EMPRESA_PRECIO), personas = cuantos(env.VITE_EVENTO_EMPRESA_PERSONAS, 2, 1000);
  const costoPremio = monto(env.VITE_COSTO_PREMIO), retiro = costoDelRetiro(env);
  if (evento === null || personas === null || costoPremio === null || retiro === null) return null;
  // Quien gana el premio más chico lo tiene que poder retirar.
  const premioMinimo = monto(env.VITE_PREMIO_MINIMO);
  if (premioMinimo === null || premioMinimo < minimoDelRetiro(retiro)) return null;
  const gente = productoDe(env.VITE_PRECIOS, "mes"), empresa = leerPaquete(env.VITE_PLAN_EMPRESA);
  return { evento, personas, costoPremio, premioMinimo, retiro, suelto: sueltoDe(env.VITE_PRECIOS), planes: planesPrendidos(env) && gente && empresa ? { gente, empresa } : null };
}

/** Lo que se le mira al `wrangler.toml` de cada servicio: el portero en `[env.mainnet.vars]` y la sala en `[vars]`. */
export const VARIABLES_DEL_PORTERO_DEL_PRECIO: readonly string[] = ["PRECIOS", "COSTO_PREMIO", "COSTO_RETIRO", "PLANES", "PLAN_EMPRESA"];
export const VARIABLES_DE_LA_SALA_DEL_PRECIO: readonly string[] = ["PRECIO_EMPRESA", "EVENTO_EMPRESA_PRECIO", "EVENTO_EMPRESA_PERSONAS", "COSTO_PREMIO", "PREMIO_MINIMO", "COSTO_RETIRO", "PLANES", "PLAN_EMPRESA"];

/**
 * Lo que tiene que estar hecho antes de que la página nueva salga en producción. Comparar los `wrangler.toml` no alcanza: un número
 * puede estar escrito ahí y que ningún servicio lo lea. Cada dato pasa a `true` en el mismo pedido que termina lo suyo. Los dos primeros no
 * pasan antes: las pruebas miran que los servicios lean todo (`empresa-config.test.ts`) y que el portero acepte esa
 * lista de precios (`workers/patrocinio/src/precios-de-la-pagina.test.ts`).
 */
export const YA_ESTA = {
  /** El portero y la sala leen estas variables: cobran esos precios y hacen cumplir esos topes. Hoy la sala cobra por tamaño y un porcentaje. */
  losServiciosCobranAsi: false,
  /** Los eventos que se compran juntos se venden, para tu gente (el producto `mes` del portero) y para una empresa. */
  losPlanesSeVenden: false,
  /** Los términos y la descripción de la página dicen este cobro. Hoy dicen el porcentaje de los premios y los dos tamaños de evento,
   *  y que cambiar el día siempre se paga de nuevo (`tmEventoDia`, y `pnDia` en la página de precios): uno pagado que no llegó a activarse se pasa a otro día con el mismo pago. */
  losTextosDicenLoMismo: false,
};
export type LoQueYaEsta = Readonly<Record<keyof typeof YA_ESTA, boolean>>;

type DelToml = Readonly<Record<string, string>> | null;

const mismoPaquete = (a: Paquete | null, b: Paquete | null): boolean => a !== null && b !== null && a.precio === b.precio && a.eventos === b.eventos && a.dias === b.dias;

/**
 * Lo que frena la publicación de producción con la página de precios nueva: que falte algo de `YA_ESTA` o un número, o que el portero
 * o la sala, como están en sus `wrangler.toml`, no cobren lo mismo que la página dice. Lee los archivos del repositorio, no lo que está desplegado:
 * lo que asegura que los servicios ya cobran así es el orden de `docs/operacion.md`. Fuera de producción, o con la llave apagada,
 * nunca frena. Ningún mensaje escribe el valor de una variable.
 */
export function problemasDelPrecioConLosServicios(env: Entorno, portero: DelToml, sala: DelToml, ya: LoQueYaEsta = YA_ESTA): string[] {
  if (env.VERCEL_ENV !== "production" || !precioDeEmpresaPrendido(env)) return [];
  const p = losPrecios(env);
  if (p === null) return ["La página de precios nueva pide VITE_EVENTO_EMPRESA_PRECIO, VITE_EVENTO_EMPRESA_PERSONAS, VITE_COSTO_PREMIO, el costo del retiro y VITE_PREMIO_MINIMO, bien escritos, y un premio mínimo que alcance para retirarlo."];
  const planes = planesPrendidos(env);
  const problemas: string[] = [];
  if (!ya.losServiciosCobranAsi) problemas.push("El portero y la sala todavía no cobran estos precios, aunque sus archivos los digan (YA_ESTA.losServiciosCobranAsi).");
  if (planes && !ya.losPlanesSeVenden) problemas.push("VITE_PLANES todavía no va: los eventos que se compran juntos no se venden, y el producto mes en PRECIOS deja al portero sin vender nada (YA_ESTA.losPlanesSeVenden).");
  if (!ya.losTextosDicenLoMismo) problemas.push("Los términos y la descripción de la página todavía dicen el cobro de antes (YA_ESTA.losTextosDicenLoMismo).");
  if (env.VITE_SITIO_NUEVO !== "1") problemas.push("La página de precios nueva va con VITE_SITIO_NUEVO en 1.");
  if (env.VITE_GRATIS_MES !== "1") problemas.push("La página de precios nueva va con VITE_GRATIS_MES en 1: sin el gratis por mes queda la de siempre.");
  if (costoDelPremio(env) !== p.costoPremio) problemas.push("VITE_COSTO_PREMIO no es lo que este sitio cobra al mandar un premio: va con el mismo número que VITE_PREMIO_COSTO.");
  if (p.suelto === null) problemas.push("La página de precios nueva pide VITE_PRECIOS con el evento suelto (sorteo:<monto>:1:<días>).");
  if (planes && p.planes === null) problemas.push("VITE_PLANES pide VITE_PRECIOS con el producto mes y VITE_PLAN_EMPRESA (<monto>:<eventos>:<días>).");
  const mirar = (donde: string, toml: DelToml, casos: (t: Readonly<Record<string, string>>) => readonly (readonly [string, boolean])[]): void => {
    if (toml === null) return void problemas.push(`La página de precios nueva pide comparar con ${donde}, y el archivo no se pudo leer.`);
    for (const [nombre, bien] of casos(toml)) if (!bien) problemas.push(`${nombre} de ${donde} no dice lo mismo que la página de precios: el servicio va primero.`);
  };
  const deLosPlanes = (t: Readonly<Record<string, string>>): readonly (readonly [string, boolean])[] =>
    planes ? [["PLANES", t.PLANES === "1"], ["PLAN_EMPRESA", mismoPaquete(leerPaquete(t.PLAN_EMPRESA), p.planes?.empresa ?? null)]] : [];
  mirar("[env.mainnet.vars] de workers/patrocinio/wrangler.toml", portero, (t) => [
    ["PRECIOS", mismoPaquete(sueltoDe(t.PRECIOS), p.suelto) && (!planes || mismoPaquete(productoDe(t.PRECIOS, "mes"), p.planes?.gente ?? null))],
    ["COSTO_PREMIO", monto(t.COSTO_PREMIO) === p.costoPremio],
    ["COSTO_RETIRO", monto(t.COSTO_RETIRO) === p.retiro],
    ...deLosPlanes(t),
  ]);
  mirar("[vars] de workers/sala/wrangler.toml", sala, (t) => [
    ["PRECIO_EMPRESA", t.PRECIO_EMPRESA === "1"],
    ["EVENTO_EMPRESA_PRECIO", monto(t.EVENTO_EMPRESA_PRECIO) === p.evento],
    ["EVENTO_EMPRESA_PERSONAS", cuantos(t.EVENTO_EMPRESA_PERSONAS, 2, 1000) === p.personas],
    ["PREMIO_MINIMO", monto(t.PREMIO_MINIMO) === p.premioMinimo],
    ["COSTO_PREMIO", monto(t.COSTO_PREMIO) === p.costoPremio],
    ["COSTO_RETIRO", monto(t.COSTO_RETIRO) === p.retiro],
    ...deLosPlanes(t),
  ]);
  return problemas;
}
