/**
 * Las piezas de scripts/check-renta.mjs que no tocan la red. Sin efectos al importarse.
 *
 * Cada entrada que el producto necesita viva paga su alquiler por separado, y si nadie la extiende se archiva. El guion vigila,
 * en cada red, la lista de `vigiladosDe`:
 *  - la instancia y el código del contrato del sorteo (los de `src/stellar/deployments.json`), y los del contrato v3 cuando la
 *    fila de la red lo tenga (`v3`, con su `contractId` y su `wasmSha256`);
 *  - la instancia y el código del verificador WebAuthn de la passkey (sin ellos ninguna cuenta de sellar firma);
 *  - el código de la cuenta de sellar, c514d35e (sin él ninguna cuenta corre).
 *  - la instancia y el código del verificador del permiso por horas (issue 850): sin ellos ningún permiso firma.
 * La vida de las cuentas de sellar de cada persona no va acá: la mantiene el portero (`workers/patrocinio/src/llave/renta.ts`).
 *
 * Que falte una entrada vigilada, o que esté archivada, es alarma, igual que tener menos días que el umbral, y que no se pueda leer
 * qué código corre la instancia del sorteo. Lo de la passkey (el verificador y c514d35e) alarma solo en una red donde la llave está
 * prendida (`llavePrendidaEn`: que su fila tenga el desplegador escrito); mientras no, se muestra como información. Lo del permiso, además,
 * solo con `VITE_PERMISO` en 1 en la tabla de banderas (`permisoPrendidoEn`). El sorteo alarma siempre. El guion solo lee y avisa: nunca extiende nada, en ninguna red. Extender en la red principal pide la palabra de
 * quien mantiene el proyecto, y lo que se sugiere lo dice.
 *
 * Extender solo la instancia deja que el código se archive, y entonces el contrato tampoco se lee: las dos van siempre. Las dos
 * opciones de la orden (`--id` para una instancia y `--wasm-hash` para un código) se comprobaron con `stellar contract extend
 * --help` en la 28.1.0 y la 30.0.1.
 */

import { leerTabla, SIN_DEFINIR } from "./banderas.mjs";

/** Un ledger cada cinco segundos: 17 280 por día (como `DAY_LEDGERS` del contrato y la renta del portero). */
export const LEDGERS_POR_DIA = 17_280;

/**
 * Lo que se vigila de la passkey, por red: el verificador WebAuthn y los dos códigos. Son las constantes de `src/llave/redes.ts` y
 * de `workers/patrocinio/src/llave/lista-blanca-crear.ts` (una prueba exige que sean iguales): este guion corre en Node sin armar
 * el sitio.
 */
export const CODIGO_CUENTA = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
export const CODIGO_DEL_VERIFICADOR = "e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76";
export const VERIFICADOR = Object.freeze({
  mainnet: "CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR",
  testnet: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
});

/** El verificador Ed25519 del permiso por horas, por red, y su código: los de `src/llave/fila-*.ts` y el del portero (con su prueba). */
export const CODIGO_DEL_PERMISO = "60e8798db610bdaf3370d39ebda56ee1dc2c15ce1c3a9e28b528bfa24a06b477";
export const VERIFICADOR_DEL_PERMISO = Object.freeze({
  mainnet: "CBOOZV2BK5OETGL4Q4KGEBESPRLJFN7DOFWDT7OZGLD7EQEZUVOWUEMC",
  testnet: "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4",
});

/**
 * Con cuántos días de vida se avisa, por red. En la principal, 60: el umbral en el que `docs/deployments.md` manda extender, con
 * tiempo de sobra para pedir la palabra. En la de prueba, 14: dos veces la vida mínima de una entrada (7 días), y la red se
 * reinicia sola cada tanto. `--dias` lo cambia para todas.
 */
export const UMBRAL_DIAS = Object.freeze({ mainnet: 60, testnet: 14 });

/** Unos 120 días a un ledger cada cinco segundos: lo que se viene extendiendo. */
export const LEDGERS_A_EXTENDER = 2_073_600;

/**
 * Las opciones del guion: `--dias N` (un número de días mayor que cero) y `--red R`. Una opción sin valor, o con otra opción como
 * valor, o un `--dias` que no es un número mayor que cero, es un error: una vigilancia no puede apagarse en silencio por un error
 * de tipeo (con `--dias 60d`, comparar contra NaN daba todo bien).
 */
export function opcionesDeLaVigilancia(args) {
  const valor = (nombre) => {
    const i = args.indexOf(nombre);
    if (i < 0) return { esta: false, v: null };
    const v = args[i + 1];
    return { esta: true, v: typeof v === "string" && v !== "" && !v.startsWith("--") ? v : null };
  };
  const dias = valor("--dias");
  const red = valor("--red");
  if (dias.esta && (dias.v === null || !/^\d+(\.\d+)?$/.test(dias.v) || !(Number(dias.v) > 0))) {
    return { error: `--dias necesita un número de días mayor que cero (llegó ${dias.v === null ? "nada" : JSON.stringify(dias.v)})` };
  }
  if (red.esta && red.v === null) return { error: "--red necesita el nombre de una red" };
  return { dias: dias.esta ? Number(dias.v) : null, red: red.esta ? red.v : null, error: null };
}

/** Dónde está la fila de la llave de cada red: su desplegador escrito es lo que dice que la llave está prendida en esa red. */
export const FILAS_DE_LA_LLAVE = Object.freeze({ mainnet: "src/llave/fila-principal.ts", testnet: "src/llave/fila-de-prueba.ts" });

/**
 * El desplegador escrito en el texto de una fila de la llave (`src/llave/fila-*.ts`): la cuenta G, null si es un hueco, o
 * undefined si no se encuentra (el guion corre en Node sin armar el sitio, y la fila importa un JSON: se lee como texto).
 */
export function desplegadorDeLaFila(texto) {
  const m = /^\s*desplegador:\s*(null|"(G[A-Z2-7]{55})")\s*,?\s*(\/\/.*)?$/m.exec(String(texto ?? ""));
  if (!m) return undefined;
  return m[2] ?? null;
}

/**
 * Si la llave está prendida en una red, por su fila: con el desplegador escrito, sí; con un hueco, no. Si la fila no se
 * puede leer, se toma como prendida: así lo de la passkey alarma (lo seguro).
 */
export function llavePrendidaEn(textoDeLaFila) {
  return desplegadorDeLaFila(textoDeLaFila) !== null;
}

/** Dónde está escrito qué trae el sitio publicado. `pnpm check:banderas` la compara cada día con el sitio. */
export const TABLA_DE_BANDERAS = "docs/operacion.md";

/**
 * Si el permiso por horas está prendido en el sitio publicado, por su fila de la tabla de banderas. Si la fila no está o no se
 * entiende, se toma como prendido: así su verificador alarma (lo seguro).
 */
export function permisoPrendidoEn(textoDeLaTabla) {
  const fila = leerTabla(textoDeLaTabla).filas.find((f) => f.variable === "VITE_PERMISO");
  return fila?.produccion !== SIN_DEFINIR && fila?.produccion !== "0";
}

/**
 * El hash del código de un `ContractExecutable` del SDK, en hexadecimal, o null si no es un .wasm. El
 * SDK lo da como un objeto `Hash` (con `Buffer.from` lanzaba); se acepta también la forma vieja, con
 * `wasmHash()` como función. Si llega otra forma, lanza diciendo cuál: un hash falso daría una orden de
 * extensión equivocada.
 */
export function hashDelCodigo(ejecutable) {
  const h = typeof ejecutable?.wasmHash === "function" ? ejecutable.wasmHash() : ejecutable?.wasmHash;
  if (h == null) return null;
  let hex;
  try {
    hex = typeof h.toXdr === "function" ? h.toXdr("hex") : Buffer.isBuffer(h) || h instanceof Uint8Array ? Buffer.from(h).toString("hex") : null;
  } catch {
    hex = null;
  }
  if (typeof hex !== "string" || !/^[0-9a-f]{64}$/.test(hex)) {
    const forma = typeof h === "object" ? `${h.constructor?.name ?? "objeto"} de ${h.length ?? "?"} bytes` : typeof h;
    throw new Error(`el hash del código llegó con una forma inesperada (${forma})`);
  }
  return hex;
}

/**
 * Las órdenes para extender: la instancia y el código. Lo que no se sepa (el hash si no se pudo leer, la cuenta que paga) queda
 * como `<…>` para completar a mano.
 */
export function sugerenciasDeExtension({ red, contrato, wasmHashHex, cuenta } = {}) {
  return [ordenDeExtension({ red, cuenta, tipo: "instancia", contrato }), ordenDeExtension({ red, cuenta, tipo: "codigo", hash: wasmHashHex })];
}

/** La orden para extender una entrada vigilada: una instancia por `--id`, un código por `--wasm-hash`. */
export function ordenDeExtension({ red, cuenta, tipo, contrato, hash } = {}) {
  const resto = ` --ledgers-to-extend ${LEDGERS_A_EXTENDER} --durability persistent --source ${cuenta || "<cuenta>"} --network ${red || "<red>"}`;
  return tipo === "codigo" ? `stellar contract extend --wasm-hash ${hash || "<hash del código>"}${resto}` : `stellar contract extend --id ${contrato || "<contrato>"}${resto}`;
}

const G_O_C = /^[GC][A-Z2-7]{55}$/;
const HEX64 = /^[0-9a-f]{64}$/;

/**
 * La lista de lo que se vigila en una red: cada entrada con su nombre, su tipo (`instancia` o `codigo`), el contrato o el hash, y
 * de quién es (`sorteo`, `sorteo-v3`, `passkey` o `permiso`). `despliegue` es la fila de la red de `deployments.json` (su `contractId` y su
 * `wasmSha256`, y los del v3 en `v3` si está desplegado).
 * Sin contrato desplegado, solo lo de la passkey. Lanza con una red desconocida o un dato con otra forma: una lista equivocada
 * vigilaría otra cosa sin avisar.
 */
export function vigiladosDe(red, despliegue) {
  if (!Object.hasOwn(VERIFICADOR, red)) throw new Error(`red desconocida: ${red}`);
  const lista = [];
  const sumarContrato = (fila, de, como) => {
    if (!G_O_C.test(fila.contractId ?? "") || !HEX64.test(fila.wasmSha256 ?? "")) throw new Error(`el contrato ${como} de ${red} no tiene la forma esperada en deployments.json`);
    lista.push({ nombre: `instancia ${como}`, de, tipo: "instancia", contrato: fila.contractId });
    lista.push({ nombre: `código ${como}`, de, tipo: "codigo", hash: fila.wasmSha256 });
  };
  if (despliegue?.contractId) sumarContrato(despliegue, "sorteo", "del sorteo");
  if (despliegue?.v3) sumarContrato(despliegue.v3, "sorteo-v3", "del sorteo v3");
  lista.push({ nombre: "instancia del verificador", de: "passkey", tipo: "instancia", contrato: VERIFICADOR[red] });
  lista.push({ nombre: "código del verificador", de: "passkey", tipo: "codigo", hash: CODIGO_DEL_VERIFICADOR });
  lista.push({ nombre: "código de la cuenta (c514d35e)", de: "passkey", tipo: "codigo", hash: CODIGO_CUENTA });
  lista.push({ nombre: "instancia del permiso", de: "permiso", tipo: "instancia", contrato: VERIFICADOR_DEL_PERMISO[red] });
  lista.push({ nombre: "código del permiso", de: "permiso", tipo: "codigo", hash: CODIGO_DEL_PERMISO });
  return lista;
}

/** Si una entrada vigilada es de un contrato del sorteo: de esos se mira también qué código corren. */
export const esDelSorteo = (v) => v.de === "sorteo" || v.de === "sorteo-v3";

/**
 * En qué está cada entrada vigilada, con lo que devolvió el RPC (`porClave`: lo leído por cada una, `{ vivaHasta, ejecutable }`,
 * o nada si no vino) y su último ledger. Una que no vino, `falta`. Con la vida en 0 o pasada, `archivada`. Con menos días que el
 * umbral, `extender`. La instancia del sorteo: si no se pudo leer qué código corre (`ejecutable` null o sin venir), `ilegible`; si
 * corre otro que el de `deployments.json` (o algo que no es un .wasm), `otro-codigo`. Si no, `ok`.
 * Todo lo que no es `ok` es alarma, salvo lo de la passkey con la llave apagada en esa red (`llavePrendida` falso) y lo del permiso por
 * horas con cualquiera de los dos apagado (`permisoPrendido` falso): eso va como información (`info`). Lanza si el umbral no es un número de días mayor que cero.
 */
export function juzgarVigilados({ vigilados, porClave, ultimo, umbralDias, llavePrendida = true, permisoPrendido = true }) {
  if (typeof umbralDias !== "number" || !Number.isFinite(umbralDias) || umbralDias <= 0) throw new Error(`umbral de días inválido: ${String(umbralDias)}`);
  const filas = vigilados.map((v, i) => {
    const leida = porClave[i];
    const info = (v.de === "passkey" && !llavePrendida) || (v.de === "permiso" && !(llavePrendida && permisoPrendido));
    if (!leida) return { ...v, info, estado: "falta", dias: null, hasta: null };
    const hasta = Number(leida.vivaHasta ?? 0);
    if (!Number.isFinite(hasta) || hasta <= ultimo) return { ...v, info, estado: "archivada", dias: null, hasta: hasta || null };
    const dias = (hasta - ultimo) / LEDGERS_POR_DIA;
    if (esDelSorteo(v) && v.tipo === "instancia") {
      const codigo = vigilados.find((x) => x.de === v.de && x.tipo === "codigo")?.hash;
      if (typeof leida.ejecutable !== "string") return { ...v, info, estado: "ilegible", dias, hasta };
      if (codigo && leida.ejecutable !== codigo) return { ...v, info, estado: "otro-codigo", dias, hasta };
    }
    return { ...v, info, estado: dias < umbralDias ? "extender" : "ok", dias, hasta };
  });
  return { filas, alarma: filas.some((f) => f.estado !== "ok" && !f.info) };
}

/**
 * Lo que se imprime para cada entrada con alarma: la orden para extenderla y, en la red principal, que no se corre sin la palabra
 * de quien mantiene el proyecto. Una que falta o está archivada no se extiende: se restaura (con `stellar contract restore`), y lo
 * dice. Un contrato que corre otro código no se arregla con renta: se mira a mano.
 */
export function avisosDe({ red, filas, cuenta }) {
  const avisos = [];
  for (const f of filas) {
    if (f.estado === "ok" || f.info) continue;
    if (f.estado === "otro-codigo") {
      avisos.push(`${f.nombre}: corre otro código que el de deployments.json. No es renta: mirarlo a mano.`);
      continue;
    }
    if (f.estado === "ilegible") {
      avisos.push(`${f.nombre}: no se pudo leer qué código corre. Sin eso no se sabe si es el de deployments.json: mirarlo a mano.`);
      continue;
    }
    const orden = ordenDeExtension({ red, cuenta, tipo: f.tipo, contrato: f.contrato, hash: f.hash });
    if (f.estado === "falta" || f.estado === "archivada") {
      const restaurar = orden.replace("stellar contract extend", "stellar contract restore").replace(/ --ledgers-to-extend \d+/, "");
      avisos.push(`${f.nombre}: ${f.estado === "falta" ? "no está en la cadena (archivada y fuera de lo que sirve el RPC, o borrada)" : "está archivada"}. Hay que restaurarla y después extenderla:\n    ${restaurar}\n    ${orden}`);
    } else avisos.push(`${f.nombre}: le quedan ${f.dias.toFixed(1)} días. Para extenderla:\n    ${orden}`);
  }
  if (avisos.length && red === "mainnet") avisos.push("En la red principal esto se paga con plata real: no se corre sin la palabra de quien mantiene el proyecto. Este guion no extiende nada.");
  return avisos;
}

/** Lo de la passkey o del permiso por horas que no está bien donde está apagado: se muestra, sin alarma, para tenerlo a la vista. */
export function informacionDe(filas) {
  return filas
    .filter((f) => f.info && f.estado !== "ok")
    .map((f) => `${f.nombre}: ${f.estado === "extender" ? `le quedan ${f.dias.toFixed(1)} días` : f.estado}. Es información: ${f.de === "permiso" ? "alarma recién cuando el permiso por horas esté prendido (VITE_PERMISO en la tabla de banderas). Hay que extenderla antes de prenderlo." : "alarma recién cuando la llave esté prendida en esta red (con su desplegador escrito en la fila)."}`);
}
