import { cobroPorUso } from "../stellar/cobro-oficial";
import { comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";
import { network } from "../stellar/config";
import { pagosActivos } from "../stellar/pagos-bandera";
import { hayVersionNueva } from "../version-nueva";
import { precargarQr } from "./qr";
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
  () => import("../games/lore"),
  () => import("./gente-de-las-tarjetas"),
  // Quien ganó.
  () => import("./pantalla"),
  () => import("./compartir"),
  () => import("./compartir-mas"),
  () => import("./corona-de-la-sala"),
  () => precargarQr(),
  () => (pagosActivos() ? import("./pagos-resultado") : null),
  () => bajarElVideo(false),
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
/** Ya se ofreció recargar: no se insiste, ni se vuelve a pedir lo que esta página ya no puede bajar. */
let ofrecida = false;

const MARCA_OFRECIDA = "tinkazo.falta-una-parte";
/**
 * Ofrece recargar, si ahora se puede decir. Una vez por pestaña: si después de recargar tampoco baja (algo del aparato la frena), no lo
 * arregla otra recarga, y quien la necesite dice lo suyo.
 */
async function ofrecerRecargar(): Promise<boolean> {
  try {
    if (sessionStorage.getItem(MARCA_OFRECIDA)) return true;
  } catch {
    /* sin almacenamiento se ofrece igual, una vez por página */
  }
  if (!(await import("./wallet-ui")).avisarQueFaltaUnaParte()) return false;
  try {
    sessionStorage.setItem(MARCA_OFRECIDA, "1");
  } catch {
    /* sin almacenamiento, vale lo de esta página */
  }
  return true;
}

/**
 * Se llama en cada pintada de la tecla con una lista para sortear. Lo que no bajó se vuelve a pedir en la pintada que sigue. Si no baja
 * porque ya hay otra versión, el aviso sale ahora, con la página quieta, y no en el medio del sorteo.
 */
export async function bajarAntes(partes: readonly (() => Promise<unknown> | null)[] = PARTES, ofrecer: () => Promise<boolean> = ofrecerRecargar): Promise<void> {
  if (bajando || ofrecida || listas.size === partes.length || sinRed()) return;
  // Las pruebas de la página no salen a buscar medio sitio: esto tiene la suya.
  if (partes === PARTES && import.meta.env.MODE === "test") return;
  bajando = true;
  clearTimeout(otraVuelta);
  let vistoEn = -Infinity;
  const fallaron: number[] = [];
  const bajar = async (i: number): Promise<boolean> => {
    try {
      await partes[i]?.();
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
  try {
    for (const i of partes.keys()) {
      if (listas.has(i)) continue;
      await ratoLibre();
      let corte = sinRed() || (Date.now() - vistoEn >= VALE_LO_VISTO_MS && (await cortado()));
      if (!corte && !(await bajar(i))) {
        // Con internet andando las demás se bajan igual, y a esta se la vuelve a pedir al final.
        corte = await cortado();
        if (!corte) fallaron.push(i);
      }
      if (!corte) continue;
      otraVuelta = setTimeout(() => void bajarAntes(partes, ofrecer), OTRA_VUELTA_MS);
      return;
    }
    let falta = false;
    for (const i of fallaron) falta = !(await bajar(i)) || falta;
    // Si no baja porque se publicó otra versión, ya lo dice la cinta (`version-nueva.ts`).
    if (falta && !(await cortado()) && !(await hayVersionNueva())) ofrecida = await ofrecer();
  } finally {
    bajando = false;
  }
}
