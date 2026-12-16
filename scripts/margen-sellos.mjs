/**
 * Con cuánto margen entraron de verdad los sellos de una red (issue 76), por camino: la comisión la pagó otra cuenta (la
 * cuenta de Google, con el portero o con el proveedor de la billetera), la pagó quien firma (Varial, la cuenta de prueba o
 * la línea de comandos), o el sello llegó desde otro contrato.
 *
 * El margen es el nacimiento de la ronda elegida menos la hora del ledger del sello. Las dos cosas las guarda el propio
 * contrato en cada sorteo (`round` y `sealed_at`), y el contrato las conserva 120 días: se leen de su almacenamiento con el
 * RPC, sin índice de eventos ni historial. Para saber quién pagó se busca la transacción del `seal` en Horizon, entre las
 * del ledger del sello. La cuenta y la lógica son las de `scripts/lib/margen-sellos.mjs`, con las piezas de
 * `scripts/metricas-cadena.mjs` (redes, contratos, cuentas internas y lista de ejemplo).
 *
 * Solo lee servidores públicos, no usa llaves y no escribe nada en el repositorio. Imprime una tabla en Markdown, lista
 * para pegar en el issue, sin cuentas de quien organiza.
 *
 * Uso:
 *   node scripts/margen-sellos.mjs --red mainnet|testnet
 *       [--desde AAAA-MM-DD]   solo los sellos desde ese día (UTC)
 *       [--hasta AAAA-MM-DD]   solo los sellos hasta ese día (UTC), incluido
 *       [--concurrencia N]     pedidos a Horizon a la vez (4)
 *       [--json ruta]          además escribe los márgenes por sello (contrato, id, ronda, hora, margen, camino), sin cuentas
 *
 * Sale con 1 si algún sello figura con menos margen del que acepta el contrato: es un error de lectura, no un sello real.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { leerNextId } from "./lib/metricas-cadena.mjs";
import { caminoDe, conSuTransaccion, leerSorteos, margenDe, margenesPorCamino, tablaMarkdown, transaccionDelSello } from "./lib/margen-sellos.mjs";
import { REDES, contratosDe, cuentasInternas, listasDeEjemplo } from "./metricas-cadena.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIA = 86_400;

/**
 * Las cuentas del portero, con su nombre: las `CUENTA_PATROCINADORA` de su configuración, de cualquier red. Así la tabla
 * dice portero en lugar de una cuenta acortada. Una cuenta que no está acá sale acortada (la del proveedor de la billetera).
 */
export function cuentasDelPortero(wranglerToml) {
  const nombres = new Map();
  for (const [, cuenta] of wranglerToml.matchAll(/^\s*CUENTA_PATROCINADORA\s*=\s*"(G[A-Z2-7]{55})"/gm)) nombres.set(cuenta, "portero");
  return nombres;
}

/** Un día `AAAA-MM-DD` en segundos Unix (UTC), o error si no se entiende. */
export function diaASegundos(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto ?? "")) throw new Error(`fecha no válida: ${texto} (se espera AAAA-MM-DD)`);
  const ms = Date.parse(`${texto}T00:00:00Z`);
  if (!Number.isFinite(ms)) throw new Error(`fecha no válida: ${texto}`);
  return ms / 1000;
}

export function argumentos(argv) {
  const a = { red: "mainnet", concurrencia: 4, desde: -Infinity, hasta: Infinity };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === "--red") a.red = v();
    else if (k === "--desde") a.desde = diaASegundos(v());
    else if (k === "--hasta") a.hasta = diaASegundos(v()) + DIA - 1;
    else if (k === "--concurrencia") a.concurrencia = Number(v());
    else if (k === "--json") a.json = v();
    else throw new Error(`argumento desconocido: ${k}`);
  }
  if (!REDES[a.red]) throw new Error(`red desconocida: ${a.red}`);
  if (!Number.isInteger(a.concurrencia) || a.concurrencia < 1) throw new Error("--concurrencia pide un entero mayor que 0");
  return a;
}

/** Los ids que tuvo cada contrato: del 1 al anterior a `next_id`, o hasta el último oficial en los anteriores. */
export function idsDe(contrato, nextId) {
  const tope = Number.isFinite(contrato.ultimoId) ? contrato.ultimoId : (nextId ?? 1) - 1;
  return Array.from({ length: Math.max(0, tope) }, (_, i) => i + 1);
}

async function enParalelo(items, n, hacer) {
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const mio = i++;
        await hacer(items[mio]);
      }
    }),
  );
}

const leerJson = (ruta) => JSON.parse(readFileSync(ruta, "utf8"));
const iso = (seg) => new Date(seg * 1000).toISOString().replace(".000Z", "Z");

async function principal() {
  const a = argumentos(process.argv.slice(2));
  const red = REDES[a.red];
  const log = (...x) => console.error(...x);
  const contratos = contratosDe(leerJson(join(RAIZ, "src/stellar/deployments.json")), a.red);
  if (!contratos.length) {
    log(`No hay contrato de Tinkazo desplegado en ${a.red} (src/stellar/deployments.json).`);
    process.exit(2);
  }
  const listaInterna = leerJson(join(RAIZ, "docs/cuentas-internas.json"));

  // 1. Los sorteos, del almacenamiento de cada contrato.
  const leidos = [];
  let vencidos = 0;
  let corte = null;
  for (const c of contratos) {
    const nextId = c.vigente ? await leerNextId(red.rpc, c.contractId) : null;
    const ids = idsDe(c, nextId);
    const r = await leerSorteos(red.rpc, c.contractId, ids);
    leidos.push(...r.sorteos);
    vencidos += r.vencidos;
    corte = r.latestLedger ?? corte;
    log(`${c.contractId.slice(0, 8)}… ${ids.length} sorteos, ${r.sorteos.length} leídos, ${r.vencidos} ya vencidos`);
  }
  const enTramo = leidos.filter((s) => s.selladoEn >= a.desde && s.selladoEn <= a.hasta);

  // 2. Quién pagó cada sello, de su transacción en Horizon.
  const sorteos = [];
  let hechos = 0;
  await enParalelo(enTramo, a.concurrencia, async (s) => {
    const tx = s.organizador.startsWith("C") ? null : await transaccionDelSello(red.horizon, s, red.passphrase).catch(() => null);
    sorteos.push(conSuTransaccion(s, tx));
    hechos++;
    if (hechos % 25 === 0 || hechos === enTramo.length) process.stderr.write(`\r  transacciones ${hechos}/${enTramo.length}`);
  });
  if (enTramo.length) process.stderr.write("\n");
  sorteos.sort((x, y) => x.contrato.localeCompare(y.contrato) || x.id - y.id);

  // 3. La tabla.
  const nombres = cuentasDelPortero(readFileSync(join(RAIZ, "workers/patrocinio/wrangler.toml"), "utf8"));
  const resultado = margenesPorCamino(sorteos, { ejemplos: listasDeEjemplo(listaInterna), internas: cuentasInternas(listaInterna, a.red), nombres });
  const sinTransaccion = sorteos.filter((s) => s.sinTransaccion).length;
  const tramo = [Number.isFinite(a.desde) ? `desde ${iso(a.desde).slice(0, 10)}` : "", Number.isFinite(a.hasta) ? `hasta ${iso(a.hasta).slice(0, 10)}` : ""]
    .filter(Boolean)
    .join(" ");
  console.log(`Margen de los sellos en ${a.red}${tramo ? `, ${tramo}` : ""}, leído en el ledger ${corte} (${sorteos.length} sellos):\n`);
  console.log(tablaMarkdown(resultado));
  const notas = [];
  if (vencidos) notas.push(`${vencidos} sorteos ya vencieron en el contrato (más de 120 días): no se pueden leer.`);
  if (sinTransaccion) notas.push(`${sinTransaccion} sellos sin su transacción en Horizon: cuentan como pagados por quien firma.`);
  if (notas.length) console.log(`\n${notas.join("\n")}`);

  if (a.json) {
    const ruta = resolve(a.json);
    mkdirSync(dirname(ruta), { recursive: true });
    const porSello = sorteos.map((s) => ({ contrato: s.contrato, id: s.id, round: s.round, selladoEn: s.selladoEn, margen: margenDe(s), camino: caminoDe(s) }));
    writeFileSync(ruta, `${JSON.stringify({ red: a.red, ledger: corte, sellos: porSello }, null, 2)}\n`);
    log(`Márgenes por sello: ${ruta}`);
  }
  if (resultado.filas.some((f) => f.bajoElMinimo > 0)) process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
