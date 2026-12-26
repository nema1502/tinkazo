import { cobroPorUso } from "../stellar/cobro-oficial";
import { comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";
import { network } from "../stellar/config";
import { pagosActivos } from "../stellar/pagos-bandera";
import { hayVersionNueva } from "../version-nueva";
import { bajarElVideo } from "./video/puerta";

/**
 * Todo lo que un sorteo necesita desde el toque de Sortear hasta quedar guardado, bajado apenas hay una lista.
 *
 * Cada parte del sitio baja la primera vez que se usa. Si en el medio se publicaba otra versión, la que faltaba ya no existía: el sorteo
 * salía y no se podía guardar, ni mostrar su QR, hasta recargar. Con todo acá, una pestaña abierta desde antes termina el suyo. Sirve
 * igual para el wifi que se corta después de sellar.
 *
 * Va de a una, en los ratos libres: con internet lento no le saca lugar a lo que la persona está esperando.
 *
 * Con internet cortado no se pide ninguna: el navegador se acuerda de la parte que no bajó y no la vuelve a pedir hasta recargar, así que
 * pedirlas contra una red muerta rompía justo lo que el sorteo iba a necesitar cuando volviera. A la que estaba en camino cuando se cortó
 * le pasa igual: si con internet andando sigue sin bajar, se ofrece recargar ahora, antes del toque y con la página quieta.
 *
 * Una parte que no baja tiene que fallar: si se traga su error se da por bajada, y nadie se entera hasta que hace falta.
 *
 * `bajar-antes-partes.test.ts` compara esta lista con lo que piden los archivos que sellan y que guardan.
 */
const PARTES: readonly (() => Promise<unknown> | null)[] = [
  // Sellar.
  () => import("../stellar/errores"),
  () => import("./detalle-error"),
  () => import("../stellar/wallet-lite"),
  () => import("../stellar/billeteras/comparar"),
  () => import("../stellar/wallet-pollar"),
  () => import("../stellar/contract"),
  () => import("../stellar/wallet"),
  () => import("../stellar/seals"),
  () => import("./envio-sdk"),
  () => import("../stellar/envio"),
  () => import("./sello-seguro"),
  () => import("../stellar/rpc-red"),
  () => import("../stellar/chequeo-red"),
  () => import("./chequeo-red-sdk"),
  () => import("../stellar/registro-red"),
  () => import("../stellar/patrocinador"),
  () => import("../stellar/cofirma-regla"),
  () => import("../stellar/evento-pagado"),
  () => import("../evento-cuando"),
  () => import("./saldo-de-prueba"),
  () => (network.name === "testnet" ? import("../stellar/recarga-de-prueba") : null),
  () => (cobroPorUso() ? import("./sin-sorteos") : null),
  // La espera y el juego. El juego elegido lo baja `games/engine.ts`.
  () => import("./espera"),
  () => import("./espectador-enlace"),
  () => import("./espectador"),
  // Quien ganó.
  () => import("./pantalla"),
  () => import("./compartir"),
  () => import("./corona-de-la-sala"),
  // La librería del QR.
  () => import("qrcode-generator"),
  () => (pagosActivos() ? import("./pagos-resultado") : null),
  // Guardarlo.
  () => import("./sorteo-seguro"),
  () => import("./grabar-sorteo"),
  () => import("./history"),
  () => import("./sortear-propio"),
  () => import("../protocol/drand"),
  () => (network.name === "mainnet" ? import("../stellar/acceso-oficial") : null),
  // El servicio que lo guarda en Oficial, donde el armado lo trae.
  () => (import.meta.env.VITE_SORTEO_SERVIDOR === "1" ? import("./sorteo-del-servicio") : null),
  // Lo que se selló con la llave lo guarda el servicio (detrás de VITE_LLAVE: con la bandera apagada, el armado borra este renglón).
  () => (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba" ? import("./llave-grabar") : null),
];

/** Lo que viste al sorteo: baja igual, al final. Si falla, el sorteo sale y se guarda, así que no se manda a nadie a recargar por esto. */
const DE_ADORNO: typeof PARTES = [
  () => import("../games/lore"),
  () => import("./gente-de-las-tarjetas"),
  () => import("./compartir-mas"),
  () => bajarElVideo(false),
];

/** Cuánto se espera a un rato libre antes de cada parte. */
const PLAZO_DEL_RATO_LIBRE_MS = 1_500;
const ratoLibre = (): Promise<void> =>
  new Promise((r) => {
    const w = globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout?: number }) => number };
    if (typeof w.requestIdleCallback === "function") w.requestIdleCallback(() => r(), { timeout: PLAZO_DEL_RATO_LIBRE_MS });
    else setTimeout(r, 50);
  });

/** Cada cuánto se comprueba que hay internet: una vez por parte sería un pedido de más por cada una. */
export const VALE_LO_VISTO_MS = 2_000;
/** Con internet cortado, cuándo se vuelve a empezar: nadie avisa cuando vuelve la salida de un wifi. */
export const OTRA_VUELTA_MS = 15_000;

const sinRed = (): boolean => navigator.onLine === false;

let bajando = false;
/** Las que ya están. */
const listas = new Set<number>();
let otraVuelta: ReturnType<typeof setTimeout> | undefined;
/** Lo que falta ya se dijo, y esta página ya no lo puede bajar: no se vuelve a pedir. */
let terminado = false;
/** Qué se dijo en esta página: que hay que recargar, acá, o que hay otra versión, en la cinta (`version-nueva.ts`). Con una vez alcanza. */
let dicho: "recargar" | "version" | null = null;

/**
 * Las partes por las que ya se ofreció recargar en esta pestaña. Si después de recargar la misma tampoco baja (algo del aparato la frena),
 * no lo arregla otra recarga, y quien la necesite dice lo suyo. Cuando baja todo se olvida: un corte de más tarde se vuelve a ofrecer.
 */
const MARCA_OFRECIDAS = "tinkazo.falta-una-parte";
function ofrecidas(): string[] {
  try {
    return (sessionStorage.getItem(MARCA_OFRECIDAS) ?? "").split(",").filter(Boolean);
  } catch {
    return [];
  }
}
function guardarOfrecidas(cuales: readonly string[]): void {
  try {
    if (cuales.length) sessionStorage.setItem(MARCA_OFRECIDAS, cuales.join(","));
    else sessionStorage.removeItem(MARCA_OFRECIDAS);
  } catch {
    /* sin almacenamiento, vale lo de esta página */
  }
}

/** Ofrece recargar, si ahora se puede decir. */
const ofrecerRecargar = async (): Promise<boolean> => (await import("./wallet-ui")).avisarQueFaltaUnaParte();

/**
 * Se llama en cada pintada de la tecla con una lista para sortear. Lo que no bajó se vuelve a pedir ahí mismo y, si no se pudo decir, en la
 * pintada que sigue. Se dice apenas se sabe, con la página quieta: quien toca Sortear antes de que baje el resto ya lo leyó.
 */
export async function bajarAntes(partes: typeof PARTES = PARTES, ofrecer: () => Promise<boolean> = ofrecerRecargar, adorno: typeof PARTES = partes === PARTES ? DE_ADORNO : []): Promise<void> {
  const todas = [...partes, ...adorno];
  if (bajando || terminado || listas.size === todas.length || sinRed()) return;
  // Las pruebas de la página no salen a buscar medio sitio: esto tiene la suya.
  if (partes === PARTES && import.meta.env.MODE === "test") return;
  bajando = true;
  clearTimeout(otraVuelta);
  let vistoEn = -Infinity, sinDecir = false;
  const bajar = async (i: number): Promise<boolean> => {
    try {
      await todas[i]?.();
      listas.add(i);
      return true;
    } catch {
      return false;
    }
  };
  const cortado = async (): Promise<boolean> => {
    if (sinRed()) return true;
    vistoEn = Date.now();
    return sinSalida(await comoEstaInternet());
  };
  /** Lo mismo, con lo que se vio recién si todavía vale. */
  const siguioCortado = async (): Promise<boolean> => sinRed() || (Date.now() - vistoEn >= VALE_LO_VISTO_MS && (await cortado()));
  try {
    for (const i of todas.keys()) {
      if (listas.has(i)) continue;
      await ratoLibre();
      let corte = await siguioCortado(), bajo = !corte && (await bajar(i));
      if (!corte && !bajo) {
        // Ya se dijo que hay que recargar: a las demás se las pide una vez, sin preguntar por internet en cada una.
        corte = await (dicho ? siguioCortado() : cortado());
        if (!corte && !dicho) {
          // Con internet andando se la pide otra vez. Si tampoco, y no fue otro corte, esta página ya no la baja.
          bajo = await bajar(i);
          corte = !bajo && (await cortado());
        }
      }
      if (corte) {
        otraVuelta = setTimeout(() => void bajarAntes(partes, ofrecer, adorno), OTRA_VUELTA_MS);
        return;
      }
      if (bajo) continue;
      if (i >= partes.length) {
        // No se insiste: quien la necesite dice lo suyo.
        listas.add(i);
        continue;
      }
      const ya = ofrecidas(), suya = String(i);
      if (ya.includes(suya)) continue;
      // Si no baja porque se publicó otra versión, ya lo dice la cinta.
      if (!dicho) dicho = (await hayVersionNueva()) ? "version" : (await ofrecer()) ? "recargar" : null;
      if (!dicho) sinDecir = true;
      else if (dicho === "recargar") guardarOfrecidas([...ya, suya]);
    }
    if (listas.size === todas.length) guardarOfrecidas([]);
    else terminado = !sinDecir;
  } finally {
    bajando = false;
  }
}
