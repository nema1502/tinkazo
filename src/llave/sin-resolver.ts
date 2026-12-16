/**
 * Lo que la llave dejó en el almacén y se lee sin el módulo de la llave (paquete F, vueltas 2 a 4 de la revisión). Archivo chico
 * y sin dependencias, en la puerta: lo lee también el botón de sellar (`src/ui/llave-sello.ts`).
 *
 * - Lo que quedó sin resolver de una lista: un sello guardado que pudo haber salido (`pendiente.ts`) o una marca de que alguna
 *   pestaña lo está firmando. Las filas se validan acá con las mismas reglas con que las lee el módulo (`esFilaDePendiente` y
 *   `esFilaDeMarca`, que usa también `pendiente.ts`): una fila que el módulo no tomaría no traba la lista ni salta las guardas
 *   del sello. `src/ui/freeze.ts` lo pregunta con `hayAlgoSinResolver` antes de cualquier camino que selle.
 * - Los sorteos que se sellaron con la llave en este navegador (`anotarSelladoConLlave`): el sorteo de una lista sellada así no
 *   pasa por las compuertas de la cuenta del proveedor (`src/ui/draw.ts`) y lo graba solo el servicio (`src/ui/grabar-sorteo.ts`).
 * - Si este aparato guarda una cuenta de sellar (`hayCuentaGuardada`), para no bajar lo de la llave cuando no hace falta.
 *
 * `freeze.ts`, `draw.ts`, `grabar-sorteo.ts` y `account.ts` lo importan fijo y lo usan solo detrás del literal de la bandera: viaja
 * con ellos, así que no hay nada que esperar a que baje, y apagada, como acá nada corre al cargar, el armado no lo lleva.
 */

/**
 * Cuánto vive un sello guardado que pudo haber salido: más que las 24 horas en que el portero decide un sello ajeno sin número
 * (`AJENO_POR_VER_MS` del paquete D: a las 24 horas lee el contrato y, si el sorteo no está, devuelve el derecho). Hasta que la
 * ruta 9 o la red digan en qué quedó, esa lista no se sella de ninguna otra forma.
 */
export const VIDA_DEL_PENDIENTE_MS = 30 * 3600_000;
/** Cuánto vale la marca de firmando: más que el tope del desbloqueo más lento (75 s y su margen). */
export const VIDA_DE_LA_MARCA_MS = 2 * 60_000;
/** Cuánto se recuerda que un sorteo se selló con la llave: lo que el portero guarda sus sellos (35 días). */
export const VIDA_DE_LOS_SELLADOS_MS = 35 * 24 * 3600_000;
/** Cuántos sorteos sellados con la llave se recuerdan por red, como mucho (los más nuevos). */
export const MAX_SELLADOS = 50;

export const claveDelPendiente = (red: string): string => `tinkazo.llave.${red}.pendiente`;
export const claveDeLaMarca = (red: string): string => `tinkazo.llave.${red}.firmando`;
export const claveDeLosSellados = (red: string): string => `tinkazo.llave.${red}.sellados`;
/** La clave del id de esta pestaña en el almacén de la pestaña (`sessionStorage`): dura lo que dura la pestaña, con sus recargas. */
export const CLAVE_DE_LA_PESTANA = "tinkazo.llave.pestana";

/** Las cuentas de sellar de este aparato: la clave de `claveDe` en `estado.ts` (`sin-resolver.test.ts` las ata). */
export const claveDeLasCuentas = (red: string): string => `tinkazo.llave.${red}.cuentas`;

/** Lo mínimo de un almacén: el del navegador, o uno de mentira en las pruebas. */
interface SoloLeer {
  getItem(clave: string): string | null;
}
interface LeerYEscribir extends SoloLeer {
  setItem(clave: string, valor: string): void;
}

/** Los objetos de una lista guardada, o ninguno si no se puede leer. */
function filas(almacen: SoloLeer | null, clave: string): Array<Record<string, unknown>> {
  try {
    const texto = almacen?.getItem(clave);
    if (!texto) return [];
    const lista: unknown = JSON.parse(texto);
    return Array.isArray(lista) ? lista.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x)) : [];
  } catch {
    return [];
  }
}

const vivo = (desde: unknown, ahora: number, vida: number): boolean => typeof desde === "number" && Number.isFinite(desde) && ahora - desde < vida && desde - ahora < vida;

/* ------------------------------------------------ la forma de lo guardado (la misma que lee el módulo) */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** El byte de versión de una dirección de contrato (la C): 2 << 3. */
const VERSION_DE_CONTRATO = 16;

/**
 * Una dirección de contrato (una C) con su suma de control, sin el SDK: lo mismo que `StrKey.isValidContract`
 * (`esCuentaC` de `contrato-portero.ts`). 56 letras de base32 que dan 35 bytes: la versión, los 32 de la dirección y la suma
 * (CRC16-XModem de los 33 primeros, el byte bajo primero). `sin-resolver.test.ts` la compara con la del SDK.
 */
export function esCuentaDeContrato(s: unknown): s is string {
  if (typeof s !== "string" || s.length !== 56 || s[0] !== "C") return false;
  const bytes = new Uint8Array(35);
  let acumulado = 0;
  let bits = 0;
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const v = BASE32.indexOf(s.charAt(i));
    if (v < 0) return false;
    acumulado = ((acumulado << 5) | v) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[n++] = (acumulado >> bits) & 0xff;
    }
  }
  if (n !== 35 || bytes[0] !== VERSION_DE_CONTRATO) return false;
  let crc = 0;
  for (let i = 0; i < 33; i++) {
    crc ^= (bytes[i] as number) << 8;
    for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return bytes[33] === (crc & 0xff) && bytes[34] === crc >> 8;
}

// Los topes de un entero de 64 bits con signo, escritos enteros: una cuenta acá correría al cargar el archivo.
const MIN_I64 = -9223372036854775808n;
const MAX_I64 = 9223372036854775807n;
/** El nonce de una entrada: el texto decimal de un entero de 64 bits con signo (lo mismo que `esNonce` de `contrato-portero.ts`). */
export function esNonceDeEntrada(s: unknown): s is string {
  if (typeof s !== "string" || !/^(0|-?[1-9]\d{0,18})$/.test(s)) return false;
  const n = BigInt(s);
  return n >= MIN_I64 && n <= MAX_I64;
}

const esEnteroPositivo = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

/**
 * Si una fila del sello guardado tiene la forma que lee el módulo (`valido` de `pendiente.ts` la usa): la C, la huella de la
 * lista, el nonce, lo firmado, lo que se selló y desde cuándo.
 */
export function esFilaDePendiente(x: unknown): boolean {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return false;
  const o = x as Record<string, unknown>;
  if (!esCuentaDeContrato(o.cuenta) || typeof o.huella !== "string" || !/^[0-9a-f]{64}$/.test(o.huella)) return false;
  if (!esNonceDeEntrada(o.nonce) || typeof o.func !== "string" || typeof o.auth !== "string" || typeof o.meta !== "string") return false;
  if (![o.cantidad, o.ganadores, o.ronda, o.vence, o.desde].every(esEnteroPositivo)) return false;
  return o.premio === undefined || (typeof o.premio === "string" && o.premio.length <= 2000);
}

/** Si una marca de firmando tiene la forma que lee el módulo (`leerMarcas` de `pendiente.ts` la usa): la C, la huella y la hora. */
export function esFilaDeMarca(x: unknown): boolean {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return false;
  const o = x as Record<string, unknown>;
  return esCuentaDeContrato(o.cuenta) && typeof o.huella === "string" && esEnteroPositivo(o.desde);
}

/* ------------------------------------------------ lo que quedó sin resolver */

/** El id de esta pestaña si ya tiene uno (sin crearlo), o null. */
export function pestanaGuardada(pestana: SoloLeer | null): string | null {
  try {
    const id = pestana?.getItem(CLAVE_DE_LA_PESTANA);
    return id && /^[0-9a-z-]{8,64}$/u.test(id) ? id : null;
  } catch {
    return null;
  }
}

/**
 * Si de esta lista (por su huella) quedó algo de la llave sin resolver: un sello guardado vivo, de cualquier cuenta, o una
 * marca de firmando viva de otra pestaña (la de esta pestaña, `miPestana`, no cuenta: la deja una recarga en medio del
 * desbloqueo, y el módulo la suelta al volver). Solo las filas que el módulo toma: una fila rara no traba nada. Nunca lanza: sin
 * almacén no hay nada.
 */
export function hayAlgoSinResolver(red: string, huella: string, ahora: number, almacen: SoloLeer | null, miPestana: string | null = null): boolean {
  const pendiente = filas(almacen, claveDelPendiente(red)).some((x) => esFilaDePendiente(x) && x.huella === huella && vivo(x.desde, ahora, VIDA_DEL_PENDIENTE_MS));
  return (
    pendiente ||
    filas(almacen, claveDeLaMarca(red)).some((x) => esFilaDeMarca(x) && x.huella === huella && vivo(x.desde, ahora, VIDA_DE_LA_MARCA_MS) && (miPestana === null || x.pestana !== miPestana))
  );
}

/** Si este aparato guarda alguna cuenta de sellar de la llave para esa red, sin leerla entera (eso lo hace el módulo). Nunca lanza. */
export function hayCuentaGuardada(red: string, almacen: SoloLeer | null): boolean {
  try {
    const texto = almacen?.getItem(claveDeLasCuentas(red));
    return !!texto && texto !== "[]";
  } catch {
    return false;
  }
}

/* ------------------------------------------------ los sorteos sellados con la llave */

const esFilaDeSellado = (x: Record<string, unknown>): boolean => typeof x.id === "string" && /^[1-9]\d{0,19}$/.test(x.id) && typeof x.contrato === "string" && esEnteroPositivo(x.desde);

/**
 * Anota que el sorteo `id` del contrato `contrato` se selló con la llave en este navegador (lo lee `src/ui/draw.ts` al sortear,
 * también después de recargar y desde otra pestaña). Los más viejos que su vida se van, y quedan los más nuevos. Dice si se pudo
 * escribir (sin almacén, no: el sorteo de esta página lo sabe igual por su lista sellada).
 */
export function anotarSelladoConLlave(red: string, contrato: string, id: string, ahora: number, almacen: LeerYEscribir | null): boolean {
  if (!almacen || !contrato || !/^[1-9]\d{0,19}$/.test(id)) return false;
  try {
    const otros = filas(almacen, claveDeLosSellados(red)).filter((x) => esFilaDeSellado(x) && vivo(x.desde, ahora, VIDA_DE_LOS_SELLADOS_MS) && !(x.id === id && x.contrato === contrato));
    almacen.setItem(claveDeLosSellados(red), JSON.stringify([...otros, { id, contrato, desde: ahora }].slice(-MAX_SELLADOS)));
    return true;
  } catch {
    return false;
  }
}

/** Si el sorteo `id` del contrato `contrato` se selló con la llave en este navegador (y se anotó hace menos de su vida). */
export function selladoConLlave(red: string, contrato: string, id: string, ahora: number, almacen: SoloLeer | null): boolean {
  return filas(almacen, claveDeLosSellados(red)).some((x) => esFilaDeSellado(x) && x.id === id && x.contrato === contrato && vivo(x.desde, ahora, VIDA_DE_LOS_SELLADOS_MS));
}
