#!/usr/bin/env node
/**
 * El previo de la corrida local del portero: antes de levantar nada, mira en la red de prueba que estén las cuentas de
 * `.prueba.json` con sus pesos, el contrato del sorteo y, para la llave, el código de la cuenta de sellar y el verificador.
 * Solo lee, y solo la red de prueba, con la política de `red-de-prueba.mjs` (sin seguir redirecciones, con tope).
 *
 *   node workers/patrocinio/prueba-local/previo.mjs            la patrocinadora, el contrato del sorteo y lo de la llave
 *   node workers/patrocinio/prueba-local/previo.mjs --hoy      la patrocinadora y el contrato del sorteo (lo que pide probar.mjs)
 *
 * Sale con 0 si todo está, con 2 si algo falta o cambió (la red de prueba se reinicia cada tanto: entonces se rehace con
 * `preparar-testnet.mjs`) o si no se pudo leer. Una entrada cuya vida ya venció cuenta como que no está, aunque la red todavía
 * no la haya archivado. Con la llave también falla si la patrocinadora no tiene disponible, sobre su reserva, lo más que puede
 * costar la creación real de la corrida (`TOPE_TOTAL_CREAR_STROOPS`), que paga ella. Los avisos (saldos por encima o por
 * debajo de la reserva, vidas cortas) no hacen fallar: el desplegador y las selladoras firman lo que paga la patrocinadora
 * con un aumento de comisión, así que su saldo no es condición para operar (con exactamente su reserva no tienen nada
 * disponible y la red de prueba igual aceptó sus creaciones).
 *
 * `revisarPrevio` es pura: se prueba con datos fijos en `previo.test.mjs`.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { fetchDePrueba, instalarFetchDePrueba } from "./red-de-prueba.mjs";
import { crearRedactor, secretosParaRedactar } from "./redactar.mjs";
import {
  CODIGO_CUENTA,
  CODIGO_DEL_VERIFICADOR,
  CONTRATO_DE_PRUEBA,
  TOPE_TOTAL_CREAR_STROOPS,
  VERIFICADOR_DE_PRUEBA,
  claveDeCodigo,
  claveDeInstancia,
  ejecutableDe,
  esperadoDeLasCuentas,
  horizonCuenta,
  leerEntradas,
  minimoDeCuenta,
  problemasDeFirmantes,
  reservaBase,
  saldoEnStroops,
} from "./testnet-llave.mjs";

/** La cuenta pública de una semilla, o null si no es una semilla válida. */
const publicaDe = (semilla) => {
  try {
    return typeof semilla === "string" ? Keypair.fromSecret(semilla).publicKey() : null;
  } catch {
    return null;
  }
};

/** Un ledger cada 5 segundos, más o menos: para pasar vidas a días. */
const LEDGERS_POR_DIA = 17_280;
/** Por debajo de esta vida, un aviso: la renta (paquete G) tiene que estar andando para que no se archive. */
const DIAS_DE_AVISO = 3;

/** Lo que el previo lee de la red de prueba para `prueba`. */
export async function leerParaElPrevio(prueba, { conLlave = true, fetchFn = fetchDePrueba } = {}) {
  const cuentas = { patrocinadora: await horizonCuenta(prueba.patrocinadora, fetchFn) };
  // El contrato del sorteo lo usa también probar.mjs de hoy; el código de la cuenta y el verificador, solo la llave.
  const claves = { contrato: claveDeInstancia(CONTRATO_DE_PRUEBA) };
  if (conLlave) Object.assign(claves, { codigo: claveDeCodigo(CODIGO_CUENTA), verificador: claveDeInstancia(VERIFICADOR_DE_PRUEBA) });
  if (conLlave && prueba.llave) {
    const l = prueba.llave;
    cuentas.desplegador = await horizonCuenta(l.desplegador.cuenta, fetchFn);
    cuentas.selladoras = [];
    for (const c of l.selladoras.cuentas) cuentas.selladoras.push(await horizonCuenta(c, fetchFn));
    cuentas.sorteadora = await horizonCuenta(l.sorteadora.cuenta, fetchFn);
    if (l.renta?.cuenta) cuentas.renta = await horizonCuenta(l.renta.cuenta, fetchFn);
    for (const etiqueta of ["referencia", "archivar"]) if (l[etiqueta]?.cuenta) claves[etiqueta] = claveDeInstancia(l[etiqueta].cuenta);
  }
  const { ultimo, porClave } = await leerEntradas(Object.values(claves), fetchFn);
  const entradas = Object.fromEntries(Object.entries(claves).map(([k, clave]) => [k, porClave.get(clave) ?? null]));
  return { reserva: await reservaBase(fetchFn), ultimo, cuentas, entradas };
}

/**
 * El juicio del previo: `fallas` (algo falta o no es como se creó: la corrida no arranca) y `avisos`. `datos` es lo que dio
 * `leerParaElPrevio`; `prueba`, el `.prueba.json`.
 */
export function revisarPrevio(datos, prueba, { conLlave = true } = {}) {
  const fallas = [];
  const avisos = [];
  const dias = (entrada) => (entrada?.vivaHasta ? (entrada.vivaHasta - datos.ultimo) / LEDGERS_POR_DIA : null);
  /** Una entrada cuya vida terminó antes del último ledger: para la red ya no está viva, aunque todavía no la archivó. */
  const vencida = (entrada) => typeof entrada?.vivaHasta === "number" && entrada.vivaHasta < datos.ultimo;
  const p = datos.cuentas.patrocinadora;
  const w = publicaDe(prueba?.worker);
  const f = publicaDe(prueba?.fria);
  if (!w || !f) fallas.push("a .prueba.json le falta la llave del Worker (worker) o la fría (fria) de la patrocinadora: corré node workers/patrocinio/preparar-testnet.mjs --rehacer (lo de antes queda en .prueba.anteriores.json)");
  else for (const x of problemasDeFirmantes(p, { firmantes: { [prueba.patrocinadora]: 0, [f]: 2, [w]: 1 }, umbrales: [1, 2, 2] })) fallas.push(`la patrocinadora: ${x}`);
  const saldoP = saldoEnStroops(p);
  if (saldoP !== null && saldoP < 1_000_000_000n) avisos.push(`la patrocinadora tiene ${Number(saldoP) / 1e7} XLM`);

  const vivas = [
    ["contrato", "el contrato del sorteo", null],
    ...(conLlave
      ? [
          ["codigo", "el código de la cuenta de sellar (c514d35e)", null],
          ["verificador", "el verificador WebAuthn", CODIGO_DEL_VERIFICADOR],
        ]
      : []),
  ];
  for (const [k, nombre, codigo] of vivas) {
    const e = datos.entradas[k];
    if (!e) {
      fallas.push(`no está ${nombre} en la red de prueba`);
      continue;
    }
    if (vencida(e)) {
      fallas.push(`${nombre} ya no está viva en la red de prueba: su vida terminó en el ledger ${e.vivaHasta} y el último es el ${datos.ultimo}`);
      continue;
    }
    if (codigo && ejecutableDe(e.datos) !== codigo) fallas.push(`${nombre} corre otro código: ${ejecutableDe(e.datos)}`);
    const d = dias(e);
    if (d !== null && d < DIAS_DE_AVISO) avisos.push(`${nombre} vive ${d.toFixed(1)} días más`);
  }

  if (conLlave) {
    // La creación real de la corrida (probar-llave.mjs) la paga la patrocinadora con su aumento de comisión: tiene que tener
    // disponible, por encima de su reserva, lo más que puede costar una creación.
    if (saldoP !== null) {
      const reservaP = minimoDeCuenta(datos.reserva, Number(p?.subentry_count ?? 0));
      if (saldoP - reservaP < TOPE_TOTAL_CREAR_STROOPS)
        fallas.push(`la patrocinadora tiene ${Number(saldoP - reservaP) / 1e7} XLM disponibles sobre su reserva (${Number(reservaP) / 1e7} XLM), y la creación de la corrida puede costar hasta ${Number(TOPE_TOTAL_CREAR_STROOPS) / 1e7} XLM: pasale XLM de prueba`);
    }
    const l = prueba.llave;
    if (!l || l.estado !== "lista") {
      fallas.push("lo de la llave no está creado: node workers/patrocinio/preparar-testnet.mjs --llave");
      return { ok: false, fallas, avisos };
    }
    if (!publicaDe(l.desplegador?.fria)) {
      fallas.push("el desplegador no tiene su firmante frío en .prueba.json: node workers/patrocinio/preparar-testnet.mjs --llave se lo suma, sin cambiar la cuenta");
      return { ok: false, fallas, avisos };
    }
    if (!publicaDe(l.selladoras?.clave)) {
      fallas.push("a .prueba.json le falta la llave del Worker de las selladoras: node workers/patrocinio/preparar-testnet.mjs --llave --rehacer-llave");
      return { ok: false, fallas, avisos };
    }
    const esperado = esperadoDeLasCuentas(l);
    const minimo = (sub) => minimoDeCuenta(datos.reserva, sub);
    // Las dos direcciones: de más es lo que se podría sacar con la llave del Worker; de menos, la red no le deja sumar nada
    // que pida reserva (no frena: lo que firma lo paga la patrocinadora).
    const revisarSaldo = (nombre, cuenta, sub) => {
      const s = saldoEnStroops(cuenta);
      if (s === null) return;
      if (s > minimo(sub)) avisos.push(`${nombre} tiene ${Number(s) / 1e7} XLM, más que su reserva (${Number(minimo(sub)) / 1e7})`);
      if (s < minimo(sub)) avisos.push(`${nombre} tiene ${Number(s) / 1e7} XLM, menos que su reserva (${Number(minimo(sub)) / 1e7}): no puede sumar nada que pida reserva`);
    };
    for (const x of problemasDeFirmantes(datos.cuentas.desplegador, esperado.desplegador)) fallas.push(`el desplegador: ${x}`);
    revisarSaldo("el desplegador", datos.cuentas.desplegador, 1);
    esperado.selladoras.forEach((e, i) => {
      for (const x of problemasDeFirmantes(datos.cuentas.selladoras?.[i], e)) fallas.push(`la selladora ${i + 1}: ${x}`);
      revisarSaldo(`la selladora ${i + 1}`, datos.cuentas.selladoras?.[i], 1);
    });
    for (const x of problemasDeFirmantes(datos.cuentas.sorteadora, esperado.sorteadora)) fallas.push(`la sorteadora: ${x}`);
    // La cuenta propia de la renta: sin ella, la renta de la corrida no corre (crear y sellar sí).
    if (!l.renta || l.renta.estado !== "lista") avisos.push("no hay cuenta de la renta: node workers/patrocinio/preparar-testnet.mjs --llave la crea");
    else if (esperado.renta) {
      for (const x of problemasDeFirmantes(datos.cuentas.renta, esperado.renta)) fallas.push(`la cuenta de la renta: ${x}`);
      revisarSaldo("la cuenta de la renta", datos.cuentas.renta, 0);
    }
    const todas = [prueba.patrocinadora, l.desplegador.cuenta, ...l.selladoras.cuentas, l.sorteadora.cuenta, ...(l.renta?.cuenta ? [l.renta.cuenta] : [])];
    if (new Set(todas).size !== todas.length) fallas.push("hay cuentas repetidas entre la patrocinadora, el desplegador, las selladoras, la sorteadora y la de la renta");
    for (const [etiqueta, nombre] of [
      ["referencia", "la cuenta de referencia"],
      ["archivar", "la cuenta que se deja archivar"],
    ]) {
      const r = l[etiqueta];
      if (!r) {
        avisos.push(`no hay ${nombre}: node workers/patrocinio/preparar-testnet.mjs --llave la crea`);
        continue;
      }
      const e = datos.entradas[etiqueta];
      const edad = r.creada ? ((Date.now() - Date.parse(r.creada)) / 86_400_000).toFixed(1) : "?";
      if (!e || vencida(e)) avisos.push(`${nombre} (${edad} días) ya no está viva: está archivada o no existe`);
      else {
        if (ejecutableDe(e.datos) !== CODIGO_CUENTA) fallas.push(`${nombre} corre otro código: ${ejecutableDe(e.datos)}`);
        const d = dias(e);
        if (d !== null && d < DIAS_DE_AVISO) avisos.push(`${nombre} (${edad} días) vive ${d.toFixed(1)} días más`);
      }
    }
  }
  return { ok: fallas.length === 0, fallas, avisos };
}

/**
 * Lee y juzga; imprime lo que encontró, todo tapado con `redactor` (los errores, las fallas y los avisos). `fetchFn` es por dónde
 * lee (la política de la red de prueba si no se dice). Devuelve el código de salida.
 */
export async function correrPrevio(prueba, { conLlave = true, escribir = console.log, redactor = crearRedactor(), fetchFn = fetchDePrueba } = {}) {
  let datos;
  try {
    datos = await leerParaElPrevio(prueba, { conLlave, fetchFn });
  } catch (e) {
    escribir(`previo: no se pudo leer la red de prueba, o .prueba.json está incompleto (${redactor.texto(String(e?.message ?? e)).slice(0, 160)})`);
    return 2;
  }
  let r;
  try {
    r = revisarPrevio(datos, prueba, { conLlave });
  } catch (e) {
    escribir(`previo: .prueba.json no tiene la forma que deja preparar-testnet.mjs (${redactor.texto(String(e?.message ?? e)).slice(0, 160)}): corré node workers/patrocinio/preparar-testnet.mjs --llave`);
    return 2;
  }
  for (const x of r.fallas) escribir(redactor.texto(`previo FALLA  ${x}`));
  for (const x of r.avisos) escribir(redactor.texto(`previo aviso  ${x}`));
  if (r.ok) escribir(`previo: la red de prueba está como la dejó preparar-testnet.mjs (ledger ${datos.ultimo})`);
  return r.ok ? 0 : 2;
}

const esPrincipal = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  // Solo la red de prueba sale de este proceso, también lo que pida el SDK.
  instalarFetchDePrueba();
  const aqui = dirname(fileURLToPath(import.meta.url));
  let prueba;
  try {
    prueba = JSON.parse(readFileSync(join(aqui, "..", ".prueba.json"), "utf8"));
  } catch {
    console.error("No hay workers/patrocinio/.prueba.json: corré node workers/patrocinio/preparar-testnet.mjs --llave");
    process.exit(2);
  }
  // Solo, el previo tapa lo que imprime con los secretos de esta máquina, como el corredor.
  const redactor = crearRedactor(secretosParaRedactar(join(aqui, "..")));
  process.exit(await correrPrevio(prueba, { conLlave: !process.argv.includes("--hoy"), redactor }));
}
