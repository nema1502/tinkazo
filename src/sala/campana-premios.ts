/**
 * Lo que el panel le pide a la sala sobre los premios en dólares de una campaña de personas (issue 584): leer cómo va cada uno y
 * dar un paso. Los estados y los pasos están escritos en `workers/sala/src/premios.ts`, que es el único que decide.
 */
import { esCuentaValida } from "../../workers/sala/src/logica";
import { type DependenciasOrg, auth, conCuerpo, llamar, motivoDe, rutaDe } from "./campana-org";
import type { Sala } from "./cliente";

/** Cómo va un premio según la sala. Sin `estado` está libre: se puede mandar. */
export interface PremioEnSala {
  /** La cuenta que dejó quien ganó, cuándo (Unix, milisegundos) y las cuatro letras que también ve en su celular. */
  cuenta?: string;
  dejada?: number;
  letras?: string;
  estado?: "apartado" | "mandado";
  /** A qué cuenta va el pago armado y su huella, con el premio apartado o mandado. Uno anotado sin saber cuál fue no los tiene. */
  destino?: string;
  tx?: string;
  /** El pago apartado ya venció: quien organiza puede decir que lo pagó por otro lado. */
  vencio?: true;
  /** Si ya se escribió el código de quien ganó. Falta en una campaña donde el código no abre el premio: ahí se manda como siempre. */
  abierta?: boolean;
}

/**
 * Un pago armado: a qué cuenta va, su huella, la ventana que lo armó (32 cifras hexadecimales al azar) y la cuenta de quien ganó que esa
 * ventana tenía a la vista, o `null` si no había ninguna. `sobre` es el pago entero, como se armó: con él la sala sabe hasta cuándo puede
 * entrar, y si nunca salió lo puede soltar con prueba.
 */
export interface PagoArmadoDelPremio {
  destino: string;
  tx: string;
  quien: string;
  cuenta: string | null;
  sobre?: string;
}

const ES_HUELLA = /^[0-9a-f]{64}$/;

/** Lo que se entiende de un premio, o `null` si no tiene su forma: con uno que no se entiende no se lee ninguno. */
function premioDe(x: unknown): PremioEnSala | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const { cuenta, dejada, letras, estado, destino, tx, vencio, abierta } = x as Record<string, unknown>;
  if (cuenta !== undefined && !esCuentaValida(cuenta)) return null;
  if (dejada !== undefined && (typeof dejada !== "number" || !Number.isSafeInteger(dejada) || dejada <= 0)) return null;
  if (letras !== undefined && (typeof letras !== "string" || !/^[A-Z]{4}$/.test(letras))) return null;
  if (destino !== undefined && !esCuentaValida(destino)) return null;
  if (abierta !== undefined && typeof abierta !== "boolean") return null;
  if (estado !== undefined && estado !== "apartado" && estado !== "mandado") return null;
  if (tx !== undefined && (typeof tx !== "string" || !ES_HUELLA.test(tx))) return null;
  return {
    ...(cuenta === undefined ? {} : { cuenta }),
    ...(dejada === undefined ? {} : { dejada }),
    ...(letras === undefined ? {} : { letras }),
    ...(estado === undefined ? {} : { estado }),
    ...(destino === undefined ? {} : { destino }),
    ...(tx === undefined ? {} : { tx }),
    ...(estado === "apartado" && vencio === true ? { vencio } : {}),
    ...(abierta === undefined ? {} : { abierta }),
  };
}

/** Lo que la sala dice de toda la campaña junto con los premios: cuándo empezó y, si esperan a su persona, hasta cuándo (Unix, milisegundos). */
export interface PlazoDeLosPremios {
  desde?: number | undefined;
  hasta?: number | undefined;
}

const horaDe = (x: unknown): number | undefined => (typeof x === "number" && Number.isSafeInteger(x) && x > 0 ? x : undefined);

/**
 * Los premios de la campaña, en orden de puesto, o `red` si no se pudo saber: sin saber cómo van no se ofrece mandar ninguno. `sin-ruta`
 * es una sala de antes, que contesta que eso no existe: no lleva los premios. `alSaber` recibe el plazo que vino en la misma respuesta.
 */
export async function leerPremios(s: Sala, dep: DependenciasOrg = {}, alSaber?: (plazo: PlazoDeLosPremios) => void): Promise<PremioEnSala[] | "red" | "sin-ruta"> {
  const r = await llamar(dep, rutaDe(s, "/campana/premios"), { headers: auth(s), cache: "no-store" });
  if (r?.status === 404) return (await motivoDe(r)) === "no-existe" ? "sin-ruta" : "red";
  if (!r?.ok) return "red";
  const x = (await r.json().catch(() => null)) as { premios?: unknown; desde?: unknown; hasta?: unknown } | null;
  if (!x || !Array.isArray(x.premios)) return "red";
  const premios = (x.premios as unknown[]).map(premioDe);
  if (!premios.every((p) => p !== null)) return "red";
  alSaber?.({ desde: horaDe(x.desde), hasta: horaDe(x.hasta) });
  return premios;
}

/** Cuántas veces se pide un paso antes de darse por vencido. Repetirlo con la misma huella nunca cambia nada de más. */
const INTENTOS = 3;

async function pedirElPaso(s: Sala, cuerpo: object, dep: DependenciasOrg): Promise<Response | null> {
  let r: Response | null = null;
  for (let i = 0; i < INTENTOS; i++) {
    r = await llamar(dep, rutaDe(s, "/campana/premios"), { method: "POST", headers: conCuerpo(s), body: JSON.stringify(cuerpo) });
    // Una respuesta de la sala, sí o no, es la respuesta. Sin ella, o con una falla del servicio, se pide lo mismo de nuevo.
    if (r && r.status < 500) return r;
  }
  return r;
}

/**
 * Cómo terminó apartar un premio. Solo con `ok` se firma. Con `de-otro` (ese pago ya es el de otro premio), `cambio` (la cuenta de quien
 * ganó ya no es la que se vio), `ocupada` (el pago de otro premio todavía puede entrar), `reloj` (la hora del aparato que lo armó está
 * corrida), `sobre` (lo armado no es el pago de ese premio) y `falta-codigo` (nadie escribió el código de quien ganó) el premio sigue libre.
 */
export type Apartado = "ok" | "en-camino" | "mandado" | "de-otro" | "cambio" | "ocupada" | "reloj" | "sobre" | "falta-codigo" | "red";
const MOTIVOS: readonly unknown[] = ["falta-codigo", "en-camino", "mandado", "de-otro", "cambio", "ocupada", "reloj", "sobre"];

/** Lo que contestó la sala a un paso que puede tener un motivo. `red`: no se sabe. */
async function comoTermino(r: Response | null): Promise<Apartado> {
  if (r?.status === 204) return "ok";
  const motivo = r?.status === 409 ? await motivoDe(r) : undefined;
  return MOTIVOS.includes(motivo) ? (motivo as Apartado) : "red";
}

/**
 * Aparta el premio de ese puesto para el pago `tx`, justo antes de firmarlo. Con `red` no se sabe si la sala lo apartó: como no se
 * va a firmar nada, se le pide que lo suelte. Una sala de antes no entiende el pago entero y contesta que el pedido no tiene su forma: se
 * le pide lo mismo solo con la huella.
 */
export async function apartarPremio(s: Sala, puesto: number, p: PagoArmadoDelPremio, dep: DependenciasOrg = {}): Promise<Apartado> {
  const { sobre, ...conLaHuella } = p;
  let contesto = await pedirElPaso(s, { puesto, paso: "apartar", ...p }, dep);
  if (sobre !== undefined && contesto?.status === 400) contesto = await pedirElPaso(s, { puesto, paso: "apartar", ...conLaHuella }, dep);
  const r = await comoTermino(contesto);
  if (r === "red") await soltarPremio(s, puesto, p, dep);
  return r;
}

/**
 * Lo que contestó la sala a un código: de qué puesto es (esa fila queda abierta), que no es de nadie (`no-es`) o en cuántos segundos se
 * puede probar otro, después de varios mal seguidos. `sin-ruta`: en esta campaña el código no abre nada. `red`: no se sabe.
 */
export type CodigoProbado = { puesto: number } | { esperaS: number } | "no-es" | "sin-ruta" | "red";

/**
 * Quien organiza escribió las cuatro cifras que le muestra quien ganó. No dice de qué puesto son: lo contesta la sala. Va una sola vez:
 * uno mal que se repite solo contaría dos veces, y si no hubo respuesta lo repite quien lo escribió. El código no va en la dirección.
 */
export async function abrirConCodigo(s: Sala, codigo: string, dep: DependenciasOrg = {}): Promise<CodigoProbado> {
  const r = await llamar(dep, rutaDe(s, "/campana/premios"), { method: "POST", headers: conCuerpo(s), body: JSON.stringify({ paso: "codigo", codigo }), cache: "no-store" });
  if (r?.status === 400) return "sin-ruta";
  if (r?.status === 429) {
    const esperaS = Number(r.headers.get("Retry-After"));
    return { esperaS: Number.isSafeInteger(esperaS) && esperaS > 0 ? esperaS : 60 };
  }
  if (r?.status === 409) return (await motivoDe(r)) === "codigo-no-es" ? "no-es" : "red";
  if (!r?.ok) return "red";
  const puesto = ((await r.json().catch(() => null)) as { puesto?: unknown } | null)?.puesto;
  return typeof puesto === "number" && Number.isSafeInteger(puesto) && puesto >= 0 ? { puesto } : "red";
}

/** Quien organiza ya lo pagó por fuera: el premio queda mandado y no sale nada. Con `null` no se sabe cuál fue el pago. */
export async function anotarPremio(s: Sala, puesto: number, pago: { destino: string; tx: string } | null, dep: DependenciasOrg = {}): Promise<Apartado> {
  return comoTermino(await pedirElPaso(s, { puesto, paso: "anotar", tx: pago?.tx ?? null, destino: pago?.destino ?? null }, dep));
}

/** Saca la cuenta que quien organiza está viendo. `cambio`: quien ganó dejó otra mientras tanto, y esa sigue. */
export async function descartarCuenta(s: Sala, puesto: number, cuenta: string, dep: DependenciasOrg = {}): Promise<Apartado> {
  return comoTermino(await pedirElPaso(s, { puesto, paso: "descartar", cuenta }, dep));
}

/** El pago `tx` salió: el premio queda mandado. `false` si la sala no lo pudo anotar, y entonces sigue apartado. */
export async function premioMandado(s: Sala, puesto: number, tx: string, dep: DependenciasOrg = {}): Promise<boolean> {
  return (await pedirElPaso(s, { puesto, paso: "mandado", tx }, dep))?.status === 204;
}

/**
 * El pago no salió ni puede salir, dicho por la ventana que lo apartó: el premio vuelve a estar libre. `false` si no se pudo, y entonces
 * sigue apartado.
 */
export async function soltarPremio(s: Sala, puesto: number, p: { tx: string; quien: string }, dep: DependenciasOrg = {}): Promise<boolean> {
  return (await pedirElPaso(s, { puesto, paso: "soltar", tx: p.tx, quien: p.quien }, dep))?.status === 204;
}

/**
 * Cómo quedó un premio en camino después de que la sala miró la red. `mandado`: el pago entró bien. `fallo` (entró y no movió plata) y
 * `no-salio` (no entró ni puede entrar nunca) lo dejan libre. `distinto`: ya no estaba en camino por ese pago, hay que leer de nuevo.
 * `en-camino`: no se sabe, y `en` es en cuántos segundos conviene volver a probar. Con `mirando` la red todavía está contestando a otra
 * pregunta por ese premio, y conviene repetirla enseguida. Con `confirmable` la sala ya tiene una prueba de que no salió, y para soltarlo
 * falta que quien organiza confirme que a quien ganó no le llegó. `sin-paso`: una sala de antes, que no mira la red.
 */
export type Comprobado =
  | { como: "mandado" | "fallo" | "no-salio" | "distinto" }
  | { como: "en-camino"; en?: number; mirando?: true; confirmable?: true }
  | "sin-paso"
  | "red";

/**
 * Le pide a la sala que mire en la red el pago `tx` de ese puesto. Nunca suelta un premio que se pueda pagar dos veces. `confirma`: quien
 * organiza confirma que a quien ganó no le llegó.
 */
export async function comprobarPremio(s: Sala, puesto: number, tx: string, dep: DependenciasOrg = {}, confirma = false): Promise<Comprobado> {
  // Una sola vez: si no contesta, el panel vuelve a probar solo.
  const r = await llamar(dep, rutaDe(s, "/campana/premios"), { method: "POST", headers: conCuerpo(s), body: JSON.stringify({ puesto, paso: "comprobar", tx, ...(confirma ? { confirma } : {}) }) });
  if (r?.status === 400) return "sin-paso";
  if (!r?.ok) return "red";
  const x = (await r.json().catch(() => null)) as { como?: unknown; en?: unknown; mirando?: unknown; confirmable?: unknown } | null;
  if (x?.como === "mandado" || x?.como === "fallo" || x?.como === "no-salio" || x?.como === "distinto") return { como: x.como };
  if (x?.como !== "en-camino") return "red";
  const en = typeof x.en === "number" && Number.isSafeInteger(x.en) && x.en > 0 ? { en: x.en } : {};
  return { como: "en-camino", ...en, ...(x.mirando === true ? { mirando: true } : {}), ...(x.confirmable === true ? { confirmable: true } : {}) };
}

/** La red muestra que el pago `tx` entró y falló: no movió plata, y el premio vuelve a estar libre. */
export async function premioQueFallo(s: Sala, puesto: number, tx: string, dep: DependenciasOrg = {}): Promise<boolean> {
  return (await pedirElPaso(s, { puesto, paso: "fallo", tx }, dep))?.status === 204;
}
