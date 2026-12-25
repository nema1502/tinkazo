import { cobroPorUso } from "../stellar/cobro-oficial";
import { network } from "../stellar/config";
import { pagosActivos } from "../stellar/pagos-bandera";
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
 */
const PARTES: readonly (() => Promise<unknown> | null)[] = [
  // Sellar.
  () => import("../stellar/errores"),
  () => import("./detalle-error"),
  () => import("../stellar/wallet-lite"),
  () => import("../stellar/wallet-pollar"),
  () => import("../stellar/contract"),
  () => import("./envio-sdk"),
  () => import("../stellar/envio"),
  () => import("./sello-seguro"),
  () => import("../stellar/rpc-red"),
  () => import("../stellar/chequeo-red"),
  () => import("./chequeo-red-sdk"),
  () => import("../stellar/registro-red"),
  () => import("../stellar/patrocinador"),
  () => import("../evento-cuando"),
  () => import("./saldo-de-prueba"),
  () => (cobroPorUso() ? import("./sin-sorteos") : null),
  // La espera y el juego. El juego elegido lo baja `games/engine.ts`.
  () => import("./espera"),
  () => import("./espectador-enlace"),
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

let bajando = false;
/** Las que ya están. */
const listas = new Set<number>();

/**
 * Se llama en cada pintada de la tecla con una lista para sortear. Lo que no bajó se vuelve a pedir en la pintada que sigue. Si no baja
 * porque ya hay otra versión, el aviso sale ahora, con la página quieta, y no en el medio del sorteo.
 */
export async function bajarAntes(partes: readonly (() => Promise<unknown> | null)[] = PARTES): Promise<void> {
  if (bajando || listas.size === partes.length || navigator.onLine === false) return;
  // Las pruebas de la página no salen a buscar medio sitio: esto tiene la suya.
  if (partes === PARTES && import.meta.env.MODE === "test") return;
  bajando = true;
  try {
    for (const [i, parte] of partes.entries()) {
      if (listas.has(i)) continue;
      await ratoLibre();
      try {
        await parte();
        listas.add(i);
      } catch {
        /* la pide el que la necesita, o la pintada que sigue */
      }
    }
  } finally {
    bajando = false;
  }
}
