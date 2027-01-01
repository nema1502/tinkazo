/**
 * Las reglas del armado para el módulo de la llave. Sin imports: lo lee `vite.config.ts`.
 *
 * - `VITE_LLAVE` vacía, `0` o `false` la apaga; `1` (la red principal) o `prueba` (la red de prueba, solo local) la prenden.
 *   Cualquier otro valor frena el armado. `prueba` también lo frena en Vercel: con `VERCEL_ENV` puesto (una publicación de
 *   producción o una vista previa), porque el módulo de la red de prueba se arma solo en local.
 * - Apagada, ni `VITE_LLAVE_RP_ID` ni `VITE_LLAVE_DESPLEGADOR` se miran: el armado es el de siempre.
 * - Prendida, `VITE_LLAVE_RP_ID`, si se pone, tiene que ser el de su red: `tinkazo.app` con `1` y `localhost` con `prueba`.
 *   `VITE_LLAVE_DESPLEGADOR`, si se pone, tiene que ser una cuenta G con su suma de control, nunca el desplegador compartido
 *   del kit, cuya llave es pública (quien la usara podría ocupar de antemano la dirección de cualquier cuenta), y con `1` y
 *   la cuenta escrita en la fila de la red principal, esa misma (en ejecución, otra deja la llave apagada).
 * - Con `1`, el desplegador de la red principal tiene que estar escrito en su fila (`fila-principal.ts`, desde el 16 de
 *   diciembre de 2026). Si alguien la vuelve a dejar en hueco, el armado frena: el módulo viajaría con la llave apagada.
 * - `VITE_PERMISO` (el permiso por horas, issue 850) vale `1` o nada, y solo con la llave y el ingreso propio prendidos.
 * - Ninguna entrada que no sea `index.html` alcanza un módulo de `src/llave/`, ni con `import()`.
 * - Con la llave apagada ningún trozo trae un módulo de `src/llave/` que no sea de la puerta (los archivos chicos que la
 *   herramienta puede importar sin el módulo). Prendida, lo que `index.html` baja al abrir tampoco: el módulo se baja con
 *   `import()` desde `carga.ts`.
 *
 * Ningún mensaje escribe el valor de una variable.
 */

export type EntornoDelArmado = Record<string, string | undefined>;

/** El desplegador compartido del kit de cuentas de contrato: su llave es pública y nunca puede ser el de Tinkazo. */
const DESPLEGADOR_COMPARTIDO_DEL_KIT = ["GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO", "4GUHA6CF7UKQ4MMV24WQ4N"].join("");

/** Los valores de `VITE_LLAVE` con que la llave queda apagada. */
export const LLAVE_APAGADA: readonly string[] = ["", "0", "false"];

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** El CRC16-XModem que usan las direcciones de Stellar como suma de control. */
function crc16XModem(bytes: Uint8Array): number {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

/**
 * Si el texto es una cuenta G de verdad (`StrKey.isValidEd25519PublicKey`, escrito a mano porque este archivo no importa
 * nada): 56 caracteres de base32 que dan la versión de cuenta, 32 bytes de llave y la suma de control de los 33 primeros.
 */
export function esCuentaG(texto: string): boolean {
  if (!/^G[A-Z2-7]{55}$/.test(texto)) return false;
  const bytes = new Uint8Array(35);
  let acumulado = 0;
  let bits = 0;
  let i = 0;
  for (const letra of texto) {
    acumulado = ((acumulado << 5) | BASE32.indexOf(letra)) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[i++] = (acumulado >> bits) & 0xff;
    }
  }
  if (bytes[0] !== 6 << 3) return false;
  const suma = crc16XModem(bytes.subarray(0, 33));
  return bytes[33] === (suma & 0xff) && bytes[34] === suma >> 8;
}

/**
 * Lo que frena el armado, en texto. Vacío si todo está bien. `desplegadorPrincipal` es el de la fila de la red principal
 * (`FILA_PRINCIPAL.desplegador`, null si fuera un hueco).
 */
export function problemasDeLaLlave(env: EntornoDelArmado, desplegadorPrincipal: string | null): string[] {
  const problemas: string[] = [];
  const llave = env["VITE_LLAVE"] ?? "";
  if (!LLAVE_APAGADA.includes(llave) && llave !== "1" && llave !== "prueba") {
    problemas.push("VITE_LLAVE vale vacía, 0 o false (apagada), 1 (la red principal) o prueba (la red de prueba, en local). Otro valor frena el armado: para apagarla, borrala o ponela en 0.");
  }
  if (llave === "prueba" && (env["VERCEL_ENV"] ?? "").trim() !== "") {
    problemas.push("VITE_LLAVE=prueba no se arma en Vercel, ni en una publicación de producción ni en una vista previa: la llave de la red de prueba vive solo en local.");
  }
  const permiso = env["VITE_PERMISO"] ?? "";
  if (!LLAVE_APAGADA.includes(permiso) && permiso !== "1") {
    problemas.push("VITE_PERMISO vale vacía, 0 o false (apagada) o 1. Otro valor frena el armado.");
  } else if (permiso === "1" && !llaveEnElArmado(env)) {
    problemas.push("VITE_PERMISO=1 pide la llave (VITE_LLAVE): el permiso por horas es de la cuenta de este camino, y sin ella no hace nada.");
  } else if (permiso === "1" && !["1", "piloto"].includes(env["VITE_INGRESO_PROPIO"] ?? "")) {
    problemas.push("VITE_PERMISO=1 pide el ingreso propio (VITE_INGRESO_PROPIO): con él sabe cuándo la página está quieta para ofrecerlo.");
  }
  // Apagada, el armado es el de siempre: no se mira nada más.
  if (!llaveEnElArmado(env)) return problemas;
  const rpId = (env["VITE_LLAVE_RP_ID"] ?? "").trim();
  if (rpId !== "") {
    if (llave === "1" && rpId !== "tinkazo.app") problemas.push("VITE_LLAVE_RP_ID con VITE_LLAVE=1 tiene que ser tinkazo.app: la passkey queda atada a ese nombre y el portero exige el mismo.");
    if (llave === "prueba" && rpId !== "localhost") problemas.push("VITE_LLAVE_RP_ID con VITE_LLAVE=prueba tiene que ser localhost.");
  }
  if (llave === "1" && desplegadorPrincipal === null) {
    problemas.push("VITE_LLAVE=1 con el desplegador de la red principal en hueco (src/llave/fila-principal.ts): la llave quedaría apagada. Esa cuenta va escrita en la fila.");
  }
  const desplegador = (env["VITE_LLAVE_DESPLEGADOR"] ?? "").trim();
  if (desplegador !== "") {
    if (!/^G[A-Z2-7]{55}$/.test(desplegador)) problemas.push("VITE_LLAVE_DESPLEGADOR no tiene la forma de una cuenta G.");
    else if (!esCuentaG(desplegador)) problemas.push("VITE_LLAVE_DESPLEGADOR no es una cuenta G válida: su suma de control no da.");
    if (desplegador === DESPLEGADOR_COMPARTIDO_DEL_KIT) problemas.push("VITE_LLAVE_DESPLEGADOR es el desplegador compartido del kit, cuya llave es pública: nunca puede ser el de Tinkazo.");
    if (llave === "1" && desplegadorPrincipal !== null && desplegador !== desplegadorPrincipal) {
      problemas.push("VITE_LLAVE_DESPLEGADOR con VITE_LLAVE=1 tiene que ser el desplegador escrito en src/llave/fila-principal.ts: con otro, la llave queda apagada.");
    }
  }
  return problemas;
}

/** Si la llave está en este armado. */
export const llaveEnElArmado = (env: EntornoDelArmado): boolean => env["VITE_LLAVE"] === "1" || env["VITE_LLAVE"] === "prueba";

/** La ruta con barras normales, que es sobre la que corren las marcas. */
export const rutaNormal = (id: string): string => id.replace(/\\/g, "/");

/** Un módulo de la carpeta de la llave del sitio. */
export const esModuloDeLaLlave = (id: string): boolean => /\/src\/llave\/[^/]+$/.test(rutaNormal(id).replace(/\?.*$/, ""));

/**
 * La puerta: los archivos chicos de la carpeta que la herramienta puede importar sin el módulo. No traen el SDK, ni el código
 * de la cuenta, ni ninguna fila de red (lo vigila `aislamiento.test.ts`). `sin-resolver.ts` lee del almacén si una lista quedó
 * con algo de la llave sin resolver, para que el botón no la selle por el camino de hoy cuando el módulo no bajó.
 * `otra-pestana.ts` espera a que otra pestaña termine de sellar con una cuenta de este aparato, antes de olvidarla por perdida.
 * `dueno.ts` dice de quién es cada cosa guardada, y lo usa `sin-resolver.ts` dentro del toque.
 * `espera.ts` es la línea de un toque que llegó antes que todo eso. `activada.ts` recuerda quién ya activó su cuenta del proveedor,
 * para que su toque no espere la lectura con red.
 */
export const PUERTA_DE_LA_LLAVE: readonly string[] = ["carga.ts", "bandera.ts", "rp.ts", "camino.ts", "dispositivo.ts", "sin-resolver.ts", "otra-pestana.ts", "dueno.ts", "espera.ts", "activada.ts"];

export const esPuertaDeLaLlave = (id: string): boolean => {
  const ruta = rutaNormal(id).replace(/\?.*$/, "");
  return esModuloDeLaLlave(ruta) && PUERTA_DE_LA_LLAVE.some((f) => ruta.endsWith(`/src/llave/${f}`));
};

/** Un módulo del módulo de la llave: de la carpeta y fuera de la puerta. */
export const esDelModuloDeLaLlave = (id: string): boolean => esModuloDeLaLlave(id) && !esPuertaDeLaLlave(id);

/**
 * Los archivos de la llave que viven fuera de la carpeta: el botón (`src/ui/llave-sello.ts`, que bajan `freeze.ts` y `account.ts`) y
 * la grabación del sorteo de una lista sellada con la llave (`src/ui/llave-grabar.ts`, que bajan `grabar-sorteo.ts`, `draw.ts` y
 * `history.ts`), los sorteos de la llave en Mis sorteos (`src/ui/llave-historia.ts`, que baja `history.ts`) y el cupón y la compra
 * con la llave (`src/ui/llave-comprado.ts`, que bajan `cuenta-lista-flujo.ts` y `account.ts`).
 * Solo los baja la herramienta, con `import()` y detrás del literal de la bandera. El armado los vigila como al módulo: apagada,
 * ningún trozo los trae, ninguna otra entrada los alcanza, y la herramienta no los baja al abrir.
 */
export const esDeLaLlaveFueraDeLaCarpeta = (id: string): boolean => /\/src\/ui\/llave-(?:sello|grabar|historia|comprado)\.ts$/.test(rutaNormal(id).replace(/\?.*$/, ""));
