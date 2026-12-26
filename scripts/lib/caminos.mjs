/**
 * Por qué camino salió un sorteo, mirando solo lo que está en la cadena.
 *
 * Hay dos caminos para sellar, y se distinguen sin preguntarle a nadie:
 *
 * - `passkey`: la organizadora del sello es una dirección de contrato (empieza con C) cuyo código es el de la cuenta de
 *   la llave del aparato, la transacción salió de una de las cuentas selladoras del servicio y la comisión la pagó la
 *   cuenta de comisiones con un aumento de comisión (fee bump). No pasa por el proveedor de billeteras: no cuesta créditos.
 * - `firma-de-hoy`: la organizadora es una cuenta común (empieza con G), la transacción es suya y la comisión la pagó
 *   la cuenta de comisiones del servicio con un aumento de comisión (fee bump). La cuenta tiene la cofirma del proveedor,
 *   que no se ve en la cadena: el camino se define por esas tres cosas juntas y lo que cuesta sale de una regla
 *   (`creditosDelSello`, `creditosDelSorteo`).
 *
 * Lo que no se puede decir con certeza queda como `sin-clasificar`, con su motivo, y no se adivina. Esta parte no toca la
 * red: recibe lo ya leído (el código de la cuenta lo lee `leerCodigoDeLaCuenta`, de costos-cadena.mjs).
 *
 * La configuración (`docs/metricas/caminos.json`) trae lo que reconoce a cada camino por red. Lo que dice `prueba: true`
 * son valores de mentira: `configDeUnaRed` los saca antes de clasificar de verdad.
 */

import { StrKey } from "@stellar/stellar-sdk";

export const CAMINOS = Object.freeze({
  passkey: "passkey",
  firmaDeHoy: "firma-de-hoy",
  sinClasificar: "sin-clasificar",
});

const HEX64 = /^[0-9a-f]{64}$/;

/**
 * Valida el archivo de configuración y devuelve la lista de problemas (vacía si está bien).
 * No lanza: quien lo carga decide qué hacer.
 */
export function problemasDeLaConfiguracion(config) {
  const problemas = [];
  const regla = config?.regla;
  if (!Number.isInteger(regla?.creditosPorConfirmacionConCofirma) || regla.creditosPorConfirmacionConCofirma < 0) {
    problemas.push("regla.creditosPorConfirmacionConCofirma tiene que ser un entero desde 0");
  }
  if (!Number.isInteger(regla?.creditosPorDolar) || regla.creditosPorDolar <= 0) problemas.push("regla.creditosPorDolar tiene que ser un entero mayor que 0");
  const redes = config?.redes;
  if (!redes || typeof redes !== "object") return [...problemas, "faltan las redes"];
  for (const [red, c] of Object.entries(redes)) {
    const en = (campo) => `${red}.${campo}`;
    if (!StrKey.isValidEd25519PublicKey(String(c?.cuentaDeComisiones))) problemas.push(`${en("cuentaDeComisiones")} no es una dirección G válida`);
    for (const d of c?.sorteadoras ?? []) if (!StrKey.isValidEd25519PublicKey(String(d))) problemas.push(`${en("sorteadoras")}: ${d} no es una dirección G válida`);
    const dirs = c?.selladoras?.direcciones;
    if (!Array.isArray(dirs)) problemas.push(`${en("selladoras.direcciones")} tiene que ser una lista`);
    else for (const d of dirs) if (!StrKey.isValidEd25519PublicKey(String(d))) problemas.push(`${en("selladoras.direcciones")}: ${d} no es una dirección G válida`);
    if (typeof c?.selladoras?.prueba !== "boolean" && c?.selladoras?.prueba !== undefined) problemas.push(`${en("selladoras.prueba")} tiene que ser verdadero o falso`);
    if (!HEX64.test(String(c?.codigoDeLaCuenta?.hash))) problemas.push(`${en("codigoDeLaCuenta.hash")} tiene que ser un hash de 64 caracteres en minúscula`);
    if (typeof c?.codigoDeLaCuenta?.prueba !== "boolean" && c?.codigoDeLaCuenta?.prueba !== undefined) problemas.push(`${en("codigoDeLaCuenta.prueba")} tiene que ser verdadero o falso`);
  }
  return problemas;
}

/**
 * La configuración de una red lista para clasificar. Con `permitirPrueba` en falso (lo normal) los valores marcados
 * `prueba: true` se sacan: sin selladoras ni código conocidos, ningún sello se clasifica como passkey, y eso queda dicho
 * en `pruebaIgnorada`.
 */
export function configDeUnaRed(config, red, { permitirPrueba = false } = {}) {
  const problemas = problemasDeLaConfiguracion(config);
  if (problemas.length) throw new Error(`caminos.json no sirve: ${problemas[0]}`);
  const c = config.redes[red];
  if (!c) throw new Error(`caminos.json no tiene la red ${red}`);
  const selladorasDePrueba = c.selladoras.prueba === true;
  const codigoDePrueba = c.codigoDeLaCuenta.prueba === true;
  const pruebaIgnorada = !permitirPrueba && (selladorasDePrueba || codigoDePrueba);
  return {
    red,
    cuentaDeComisiones: c.cuentaDeComisiones,
    sorteadoras: [...(c.sorteadoras ?? [])],
    selladoras: !permitirPrueba && selladorasDePrueba ? [] : [...c.selladoras.direcciones],
    codigoDeLaCuenta: !permitirPrueba && codigoDePrueba ? null : c.codigoDeLaCuenta.hash,
    pruebaIgnorada,
    regla: { ...config.regla },
  };
}

const esDeContrato = (d) => StrKey.isValidContract(String(d));
const esCuenta = (d) => StrKey.isValidEd25519PublicKey(String(d));

/**
 * El camino de un sello.
 *
 * `sello` trae lo que dice la transacción: `organizadora` (quien firma el sello, del propio llamado), `cuentaFuente` (la
 * cuenta de origen de la transacción interior), `cuentaQuePaga` (quien paga la comisión), `conAumento` (si va envuelta en
 * un aumento de comisión) y `codigoDeLaOrganizadora` (el hash del código de la cuenta, si la organizadora es de contrato y
 * se pudo leer, o `null`).
 *
 * Devuelve `{ camino, motivo }`: `motivo` es un código fijo que dice por qué (no hay frases para la persona acá).
 */
export function clasificarCamino(sello, config) {
  const { organizadora, cuentaFuente, cuentaQuePaga, conAumento, codigoDeLaOrganizadora } = sello ?? {};
  const sin = (motivo) => ({ camino: CAMINOS.sinClasificar, motivo });
  if (esDeContrato(organizadora)) {
    if (!config.selladoras.length || !config.codigoDeLaCuenta) return sin("sin-configuracion-de-la-llave");
    if (!codigoDeLaOrganizadora) return sin("codigo-sin-leer");
    if (codigoDeLaOrganizadora !== config.codigoDeLaCuenta) return sin("codigo-distinto");
    if (!config.selladoras.includes(String(cuentaFuente))) return sin("origen-no-es-selladora");
    // Una selladora no paga nunca: si el sello no lo pagó la cuenta de comisiones, no es de este camino.
    if (!conAumento) return sin("sin-aumento-de-comision");
    if (cuentaQuePaga !== config.cuentaDeComisiones) return sin("paga-otra-cuenta");
    return { camino: CAMINOS.passkey, motivo: "cuenta-de-contrato-desde-selladora" };
  }
  if (esCuenta(organizadora)) {
    if (!conAumento) return sin("sin-aumento-de-comision");
    if (cuentaQuePaga !== config.cuentaDeComisiones) return sin("paga-otra-cuenta");
    if (cuentaFuente !== organizadora) return sin("origen-distinto-de-la-organizadora");
    return { camino: CAMINOS.firmaDeHoy, motivo: "cuenta-comun-pagada-con-aumento" };
  }
  return sin("organizadora-invalida");
}

/**
 * Créditos del proveedor que costó el sello. Passkey: 0, el proveedor no interviene. Firma de hoy: la regla. Sin
 * clasificar: `null` (sin dato, no cero).
 */
export function creditosDelSello(camino, config) {
  if (camino === CAMINOS.passkey) return 0;
  if (camino === CAMINOS.firmaDeHoy) return config.regla.creditosPorConfirmacionConCofirma;
  return null;
}

/**
 * Créditos que costó el sorteo, según quién lo mandó (`cuentaFuente` de su transacción):
 * - una cuenta sorteadora del servicio: 0, la confirma el servicio y no el proveedor de quien organiza;
 * - la propia organizadora: la regla, porque su cuenta lleva la cofirma;
 * - cualquier otra, o un sorteo sin transacción: `null` (sin dato).
 * Un sorteo del camino passkey cuesta 0 siempre, venga de donde venga.
 */
export function creditosDelSorteo({ camino, cuentaFuenteDelSorteo, organizadora }, config) {
  if (camino === CAMINOS.passkey) return 0;
  if (camino !== CAMINOS.firmaDeHoy || !cuentaFuenteDelSorteo) return null;
  if (config.sorteadoras.includes(cuentaFuenteDelSorteo)) return 0;
  if (cuentaFuenteDelSorteo === organizadora) return config.regla.creditosPorConfirmacionConCofirma;
  return null;
}

/** Lo que vale un crédito, en dólares, por la regla. Un número redondeado a 4 cifras para que el archivo no arrastre binarios. */
export function dolaresDeCreditos(creditos, regla) {
  return Math.round((creditos / regla.creditosPorDolar) * 10_000) / 10_000;
}
