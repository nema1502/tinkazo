// La tanda en vivo de la renta de la llave (paquete G) contra el portero local de la corrida de prueba. Lo corre
// prueba-local/correr.mjs --renta, que siembra el almacén con las cuentas de la tanda (prueba-local/renta-en-vivo.mjs), lee su
// vida antes de levantar el portero y deja todo en el archivo de estado:
//
//   node workers/patrocinio/prueba-local/correr.mjs --renta
//
// Este programa espera que la alarma del portero corra la renta (la pide sola al arrancar, con cuentas que mantener), mirando el
// bloque `passkey` de /v1/patrocinio/estado hasta que la renta extendió y restauró lo que tenía que extender y restaurar y no
// queda nada en el aire. Después lee la vida de cada clave en la red de prueba y la compara con la de antes (lo que tenía que
// cambiar cambió, y lo demás no), mira que la cuenta de referencia siga viva más allá de su día 8, que el desplegador no haya
// pagado ni un stroop y que la patrocinadora haya pagado exactamente lo que el portero anotó en la bolsa de renta, y que el
// bloque no muestre ninguna cuenta ni persona.
//
// Imprime OK o FALLA por prueba y sale con 1 si alguna falla (con 2 si no pudo seguir). Lo que imprime pasa por
// prueba-local/redactar.mjs. Se niega a correr contra otra cosa que 127.0.0.1 o localhost, y fuera del portero local sale solo a
// la red de prueba (prueba-local/red-de-prueba.mjs). Nada en la red principal.

import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { cambiosDeSaldos, saldosDe } from "./prueba-local/creacion-en-vivo.mjs";
import { instalarFetchDePrueba, politicaDeEsteProceso } from "./prueba-local/red-de-prueba.mjs";
import { crearRedactor, secretosParaRedactar } from "./prueba-local/redactar.mjs";
import { juzgarLaTanda, ledgerDelDia, leerVidas } from "./prueba-local/renta-en-vivo.mjs";
import { revisarRutaDeEstado } from "./prueba-local/ruta-de-estado.mjs";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(base)) {
  console.error("probar-renta.mjs solo corre contra el portero local de la corrida de prueba (http://127.0.0.1:<puerto>).");
  process.exit(2);
}
if (!politicaDeEsteProceso()) instalarFetchDePrueba({ locales: [base] });
const AQUI = dirname(fileURLToPath(import.meta.url));
const ADMIN = process.env.PORTERO_PRUEBA_ADMIN ?? "";
const redactor = crearRedactor([...secretosParaRedactar(AQUI), ADMIN]);
const opcion = (nombre) => (process.argv.includes(nombre) ? process.argv[process.argv.indexOf(nombre) + 1] : null);
/** Cuánto se espera a que la renta termine, y cada cuánto se mira. La alarma la pide a los 20 s del arranque. */
const ESPERA_MS = Number(process.env.PROBAR_RENTA_ESPERA_MS ?? 6 * 60_000);
const CADA_MS = 5_000;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

let fallas = 0;
let total = 0;
function ver(nombre, ok, detalle = "") {
  total++;
  if (!ok) fallas++;
  console.log(redactor.texto(`${ok ? "OK   " : "FALLA"} ${nombre}${!ok && detalle ? ` (${detalle})` : ""}`));
}

let archivo;
try {
  archivo = revisarRutaDeEstado(opcion("--estado") ?? "");
} catch (e) {
  console.error(redactor.texto(String(e?.message ?? e)));
  process.exit(2);
}

async function estado() {
  const r = await fetch(`${base}/v1/patrocinio/estado`, { headers: { Authorization: `Bearer ${ADMIN}` } });
  return { estado: r.status, json: await r.json().catch(() => null) };
}

/** La fecha aproximada de un ledger, contando desde uno cuya hora se sabe, a cinco segundos cada uno. */
const fechaDe = (ledger, desde) => new Date(desde.ms + (ledger - desde.ledger) * 5000).toISOString().slice(0, 16).replace("T", " ");

async function todo() {
  const e = JSON.parse(readFileSync(archivo, "utf8"));
  const plan = e.plan;
  const antes = { ledger: e.antes.ledger, vidas: new Map(e.antes.vidas) };
  const hora = { ledger: e.antes.ledger, ms: e.antes.ms };
  const extender = plan.filter((p) => p.espera === "extender").length;
  const restaurar = plan.filter((p) => p.espera === "restaurar").length;
  // Las que la renta mantiene (todas menos la intacta): tiene que mirarlas todas, aunque no haya nada que pagar.
  const mantenidas = plan.filter((p) => p.espera !== "intacta").length;
  // Sin nada que extender ni restaurar, la tanda no prueba el envío: no da verde (sale con 2, como quien no pudo seguir).
  if (extender + restaurar === 0) {
    console.log("la tanda no tiene nada que extender ni restaurar: no prueba el envío. Para una tanda con trabajo: node workers/patrocinio/preparar-testnet.mjs --llave --fresca");
    process.exit(2);
  }
  console.log(`# la renta en vivo contra el portero local en ${base}`);
  console.log(`  se espera: ${extender} cuenta(s) para extender, ${restaurar} para restaurar, ${plan.filter((p) => p.espera === "intacta").length} intacta(s)\n`);

  // 1. Que la alarma corra la renta y termine: lo dice el bloque `passkey` de /estado. Que miró cada cuenta que mantiene, también
  // cuando no hay nada que extender ni restaurar (sin eso, con cero esperado, no se esperaría a la alarma).
  let renta = null;
  let bloque = null;
  const limite = Date.now() + ESPERA_MS;
  for (;;) {
    const r = await estado();
    bloque = r.json?.passkey ?? null;
    renta = bloque?.renta ?? null;
    const listo = renta && renta.enElAire === 0 && renta.extendidas24h >= extender && renta.restauradas24h >= restaurar && renta.miradas24h >= mantenidas;
    if (listo || Date.now() > limite) break;
    await dormir(CADA_MS);
  }
  console.log(redactor.texto(`  el bloque passkey de /estado: ${JSON.stringify(bloque)}\n`));
  ver("/estado trae el bloque passkey con la renta (la llave está prendida)", !!renta, JSON.stringify(bloque)?.slice(0, 200) ?? "sin bloque");
  if (!renta) return;
  ver(
    `la alarma corrió la renta sola: miró ${renta.miradas24h} cuenta(s), ${renta.extendidas24h} extendida(s) y ${renta.restauradas24h} restaurada(s) en 24 horas, nada en el aire`,
    renta.enElAire === 0 && renta.extendidas24h >= extender && renta.restauradas24h >= restaurar && renta.miradas24h >= mantenidas,
    JSON.stringify(renta),
  );
  // Con algo que extender o restaurar, algo se pagó; sin nada, nada.
  const pago = extender + restaurar > 0 ? renta.gasto24h > 0 : renta.gasto24h === 0;
  ver("lo gastado de la bolsa de renta está en el bloque y dentro de su tope", Number(bloque.gasto24h?.renta) === Number(renta.gasto24h) && pago && renta.gasto24h <= renta.bolsa, `${renta.gasto24h} de ${renta.bolsa}`);
  ver("lo de crear y de sellar no se movió: la renta paga solo de su bolsa", Number(bloque.gasto24h?.crear) === 0 && Number(bloque.gasto24h?.sello) === 0, JSON.stringify(bloque.gasto24h));
  ver("ninguna cuenta quedó alterada por la renta (archivada no es alterada)", bloque.alteradas === 0, `alteradas ${bloque.alteradas}`);
  ver("el bloque passkey no muestra ninguna cuenta ni persona", !/[GC][A-Z2-7]{55}|v1:/.test(JSON.stringify(bloque)));

  // 2. La red, después: lo que tenía que cambiar cambió y lo demás no. El RPC puede ir un ledger atrás: hasta tres lecturas.
  let despues;
  let juicio;
  for (let i = 0; i < 3; i++) {
    despues = await leerVidas([...antes.vidas.keys()]);
    juicio = juzgarLaTanda({ plan, antes, despues });
    if (juicio.checks.every((c) => c.ok)) break;
    await dormir(6_000);
  }
  console.log(`\n  la vida de cada clave (ledger de antes ${antes.ledger}, de después ${despues.ledger}):`);
  for (const v of juicio.vidas) {
    console.log(redactor.texto(`  ${v.etiqueta} ${v.cuenta} (se esperaba: ${v.espera})`));
    for (const f of v.filas) {
      const a = f.antes === null ? "no viene" : f.antes === 0 ? "archivada (0)" : `${f.antes} (~${fechaDe(f.antes, hora)} UTC)`;
      const d = f.despues === null ? "no viene" : f.despues === 0 ? "archivada (0)" : `${f.despues} (~${fechaDe(f.despues, hora)} UTC)`;
      console.log(`      ${f.clave.padEnd(16)} antes ${a.padEnd(40)} después ${d}`);
    }
  }
  console.log("");
  for (const c of juicio.checks) ver(c.nombre, c.ok, c.detalle);
  const ref = plan.find((p) => p.etiqueta === "referencia");
  if (ref && e.nacimientoReferencia) {
    const dia8 = ledgerDelDia(e.nacimientoReferencia, 8);
    const menor = Math.min(...ref.claves.map((k) => despues.vidas.get(k) ?? 0));
    ver(`la cuenta de referencia sigue viva más allá de su día 8 (ledger ${dia8}, ~${fechaDe(dia8, hora)} UTC): su clave más corta vive hasta el ${menor}`, menor >= dia8, `${menor} < ${dia8}`);
  }

  // 3. Quién pagó: la patrocinadora, exactamente lo que el portero anotó; la cuenta de la renta, nada; y el desplegador ni se tocó
  // (la renta nunca lo usa). Horizon puede ir unos segundos detrás del RPC: hasta tres lecturas mientras la secuencia de la cuenta
  // de la renta no muestre todas las rentas.
  const transacciones = BigInt((extender ? 1 : 0) + restaurar);
  let cambios = [];
  for (let i = 0; i < 3; i++) {
    cambios = cambiosDeSaldos(e.saldosAntes, await saldosDe(Object.keys(e.saldosAntes)));
    if (cambios.find((c) => c.cuenta === e.cuentas.renta)?.secuencia === transacciones) break;
    await dormir(5_000);
  }
  const de = (g) => cambios.find((c) => c.cuenta === g);
  const nombre = (g) => (g === e.cuentas.patrocinadora ? "patrocinadora" : g === e.cuentas.renta ? "renta        " : "desplegador  ");
  for (const c of cambios) console.log(`      ${nombre(c.cuenta)} ${c.cuenta}  saldo ${c.saldo} stroops, secuencia ${c.secuencia >= 0n ? "+" : ""}${c.secuencia}`);
  ver("la cuenta de la renta no pagó ni un stroop (lo paga todo el aumento de comisión de la patrocinadora)", de(e.cuentas.renta)?.saldo === 0n, `${de(e.cuentas.renta)?.saldo}`);
  ver(`la patrocinadora pagó exactamente lo anotado en la bolsa de renta (${renta.gasto24h} stroops)`, de(e.cuentas.patrocinadora)?.saldo === -BigInt(renta.gasto24h), `${de(e.cuentas.patrocinadora)?.saldo}`);
  ver("cada renta salió de la cuenta de la renta: su secuencia subió una por transacción", de(e.cuentas.renta)?.secuencia === transacciones, `${de(e.cuentas.renta)?.secuencia}`);
  ver("el desplegador ni se tocó: la renta nunca lo usa, así una creación de cuenta no espera por ella", de(e.cuentas.desplegador)?.saldo === 0n && de(e.cuentas.desplegador)?.secuencia === 0n, `${de(e.cuentas.desplegador)?.saldo} ${de(e.cuentas.desplegador)?.secuencia}`);
}

try {
  await todo();
} catch (e) {
  console.error(redactor.texto(`la prueba no pudo seguir: ${e?.stack ?? e}`));
  process.exit(2);
}
console.log(`\n${total - fallas} de ${total} pruebas en verde${fallas ? `; ${fallas} FALLAN` : ""}`);
process.exit(fallas ? 1 : 0);
