/**
 * Los eventos del contrato v3 de punta a punta, contra el portero local y la red de prueba (nunca otra). Lo levanta el corredor:
 *
 *   node workers/patrocinio/prueba-local/correr.mjs --evento [C…]
 *
 * Con cuentas creadas en el momento, que nunca tienen XLM propio, y con el azar de drand de verdad:
 *  - una noche de tres tandas con un aparato, que gasta uno solo y no deja nada guardado. La segunda tanda la mandan a la vez las dos
 *    cuentas: entra una, la otra falla en la red, y las dos cuentan en los topes;
 *  - una de 60 premios en tres tandas, que gasta dos al armar el programa;
 *  - lo que no se paga: un evento abierto por afuera, una cuenta que no está anotada y una tanda sin sortear la de antes.
 * Los argumentos los arma el código de la aplicación (`src/stellar/v3`). Gasta menos de un XLM de prueba y tarda unos cuatro minutos.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, createHash } from "node:crypto";
import { Contract, Keypair, TransactionBuilder, scValToNative } from "@stellar/stellar-sdk";
import { cargarReferencia } from "../../../scripts/lib/ensayo-v3/cargar.mjs";
import { crearDrand } from "../../../scripts/lib/ensayo-v3/drand.mjs";
import { hastaQue } from "../../../scripts/lib/ensayo-v3/util.mjs";
import { FRASE, HORIZON, conGrifo, crearCuentaPatrocinada, enviarYEsperar, servidor } from "../testnet.mjs";

const [base, contrato] = process.argv.slice(2);
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base ?? "") || !/^C[A-Z2-7]{55}$/.test(contrato ?? "")) {
  console.error("probar-evento.mjs <portero local> <contrato v3>");
  process.exit(2);
}
const { patrocinadora, pollarDePrueba, adminToken } = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", ".prueba.json"), "utf8"));
const S = await cargarReferencia();
const drand = crearDrand(S);
const app = Keypair.fromSecret(pollarDePrueba);

let total = 0;
let fallas = 0;
const ver = (nombre, ok, detalle) => {
  total++;
  if (!ok) fallas++;
  console.log(`${ok ? "OK   " : "FALLA"} ${nombre}${ok ? "" : ` (${typeof detalle === "string" ? detalle : JSON.stringify(detalle)})`}`);
};
const pedir = async (metodo, ruta, cuerpo, admin = false) => {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: { Origin: "https://tinkazo.app", "Content-Type": "application/json", ...(admin ? { Authorization: `Bearer ${adminToken}` } : {}) },
    ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
  });
  return { estado: r.status, json: await r.json().catch(() => null) };
};
const cupo = async (k, mas = "") => (await pedir("GET", `/v1/patrocinio/cupo?cuenta=${k.publicKey()}${mas}`)).json;
const segundos = () => Math.floor(Date.now() / 1000);
const huella = (texto) => createHash("sha256").update(texto).digest("hex");

/** Una transacción armada como la de la aplicación. Simular falla mientras el bloque no pasó la hora de la ronda anterior: se insiste. */
const armar = (k, llamada) =>
  hastaQue(`que la red acepte ${llamada.metodo}`, async () => {
    const tx = new TransactionBuilder(await servidor.getAccount(k.publicKey()), { fee: "100", networkPassphrase: FRASE })
      .addOperation(new Contract(contrato).call(llamada.metodo, ...S.argumentosDe(llamada)))
      .setTimeout(240)
      .build();
    const lista = await servidor.prepareTransaction(tx);
    lista.sign(k);
    return lista;
  }, { tope: 40_000, pausa: 1_500 });
const pagar = async (tx, evento) => ({ ...(await pedir("POST", "/v1/patrocinio", { xdr: tx.toXDR(), ...(evento ? { evento } : {}) })), hash: tx.hash().toString("hex") });
const enRed = async (hash) => {
  const r = await servidor.pollTransaction(hash, { attempts: 40, sleepStrategy: () => 1_500 });
  return { estado: r.status, devuelve: r.returnValue ? scValToNative(r.returnValue) : null };
};

/** Un evento, con las llamadas que la aplicación manda. Cada una se paga por el portero y se espera en la red. */
function evento(k, aparatos = []) {
  const key = randomBytes(32).toString("hex");
  const id = S.eventId(k.publicKey(), key, false);
  const tanda = (prizes, alternates) => ({ addCount: 0, addHash: "00".repeat(32), retire: [], absent: [], prizes, alternates, pool: "remaining", when: { now: 45 }, program: huella(`premios ${prizes}`), meta: "" });
  const e = { id, abiertoA: null, rondas: [] };
  const firmaDe = (n) => drand.firma(e.rondas[n - 1]);
  e.apertura = (prizes, alternates = 0) => ({
    metodo: "open",
    args: {
      organizer: k.publicKey(), key, devices: aparatos.map((a) => a.publicKey()), flags: 0, maxBatches: 0, notBefore: 0n, endsAt: BigInt(segundos() + 12 * 3_600), tailDays: 7, listLock: null,
      terms: "00".repeat(32), meta: "", validUntil: BigInt(segundos() + 240), first: { ...tanda(prizes, alternates), addCount: 90, addHash: huella(id) },
    },
  });
  e.sello = async (n, prizes, alternates = 0, { quien = k, graba = false } = {}) => ({
    metodo: "seal",
    id,
    args: { ...tanda(prizes, alternates), by: quien.publicKey(), batch: n, validUntil: BigInt(segundos() + 240), prevSignature: graba ? await firmaDe(n - 1) : null },
  });
  e.abrir = async (prizes, alternates, declara) => {
    const r = await pagar(await armar(k, e.apertura(prizes, alternates)), declara);
    const red = r.estado === 200 ? await enRed(r.hash) : null;
    if (red?.devuelve) {
      e.abiertoA = red.devuelve.opened_at;
      e.rondas[0] = red.devuelve.round;
    }
    return { ...r, red };
  };
  e.sellar = async (n, ...x) => {
    const r = await pagar(await armar(x[2]?.quien ?? k, await e.sello(n, ...x)));
    const red = r.estado === 200 ? await enRed(r.hash) : null;
    if (red?.estado === "SUCCESS") e.rondas[n - 1] = red.devuelve;
    return { ...r, red };
  };
  e.grabar = async (n, quien = k) => {
    const signature = await firmaDe(n);
    const r = await pagar(await armar(quien, { metodo: "draw", id, args: { batch: n, signature } }));
    return { ...r, red: r.estado === 200 ? await enRed(r.hash) : null };
  };
  e.cerrar = async (batches) => {
    const r = await pagar(await armar(k, { metodo: "close", id, args: { by: k.publicKey(), openedAt: e.abiertoA, batches, absent: [] } }));
    return { ...r, red: r.estado === 200 ? await enRed(r.hash) : null };
  };
  return e;
}
const entro = (r) => r.estado === 200 && r.red?.estado === "SUCCESS";

const [ana, aparato, nora] = [Keypair.random(), Keypair.random(), Keypair.random()];
for (const k of [ana, aparato, nora]) await crearCuentaPatrocinada(app, k);
const ajena = Keypair.random();
await conGrifo(ajena);

const inicio = await cupo(ana, "&v3=1");
ver("el cupo dice qué contrato se paga y los topes de un evento", inicio?.v3?.contrato === contrato && inicio.v3.tandas === 20 && inicio.v3.evento === null, inicio);

async function laNoche() {
  const e = evento(ana, [aparato]);
  let r = await e.abrir(1, 1);
  ver("una cuenta sin XLM abre el evento con su primera tanda, y lo paga el portero", entro(r) && r.json.evento.sorteos === 1, r);
  await e.grabar(1).then((x) => ver("graba la tanda 1", entro(x), x));

  // Las dos cuentas mandan la tanda 2 a la vez: las dos simulan bien, y en la red entra una sola.
  const dos = await Promise.all([ana, aparato].map(async (quien) => ({ tx: await armar(quien, await e.sello(2, 3, 1, { quien })) })));
  const pagadas = await Promise.all(dos.map(({ tx }) => pagar(tx)));
  const cerradas = await Promise.all(pagadas.map((x) => enRed(x.hash)));
  ver("dos cuentas del evento sellan la misma tanda a la vez: se pagan las dos, entra una y la otra falla en la red", pagadas.every((x) => x.estado === 200) && cerradas.map((x) => x.estado).sort().join() === "FAILED,SUCCESS", { pagadas, cerradas: cerradas.map((x) => x.estado) });
  e.rondas[1] = cerradas.find((x) => x.estado === "SUCCESS")?.devuelve;

  r = await e.sellar(3, 1, 0, { quien: aparato, graba: true });
  ver("el aparato sella la tanda 3, que graba la 2 con su firma", entro(r), r);
  r = await pagar(await armar(ajena, { ...(await e.apertura(1)), args: { ...e.apertura(1).args, organizer: ajena.publicKey() } }));
  ver("una cuenta que no entró por la app no abre: 403 cuenta-ajena", r.estado === 403 && r.json.motivo === "cuenta-ajena", r);
  r = await e.grabar(3);
  ver("graba la tanda 3", entro(r), r);
  r = await e.cerrar(3);
  ver("y cierra", entro(r), r);

  const c = await cupo(ana, `&v3=1&evento=${e.id}`);
  ver("la noche entera gastó uno solo", c.sellos.usados === 1, c.sellos);
  ver("el cupo cuenta lo que llevó, con la que falló", c.v3.evento?.tandas.usadas === 3 && c.v3.evento.premios.usados === 7 && c.v3.evento.transacciones.usadas === 7, c.v3.evento);
  return e;
}

async function laDeSesenta() {
  const e = evento(nora);
  const pase = randomBytes(32).toString("hex");
  let r = await e.abrir(20, 0, { premios: 20, pase: huella(pase) });
  ver("la de 60 premios abre con 20", entro(r) && r.json.evento.sorteos === 1, r);
  r = await pedir("POST", "/v1/patrocinio/evento", { evento: e.id, premios: 60, pase: "x".repeat(40) });
  ver("sin el pase no se suman premios", r.estado === 403 && r.json.motivo === "pase", r);
  r = await pedir("POST", "/v1/patrocinio/evento", { evento: e.id, premios: 60, pase });
  ver("con el pase se declaran los 60, y ahí se toma el segundo", r.estado === 200 && r.json.evento.sorteos === 2, r);
  await drand.firma(e.rondas[0]);
  for (const n of [2, 3]) {
    r = await e.sellar(n, 20, 0, { graba: true });
    ver(`la tanda ${n}, de 20 premios`, entro(r), r);
    await drand.firma(e.rondas[n - 1]);
  }
  r = await e.grabar(3);
  ver("graba la última", entro(r), r);
  const c = await cupo(nora, `&v3=1&evento=${e.id}`);
  ver("gastó dos, con 60 premios", c.sellos.usados === 2 && c.v3.evento.premios.usados === 60, { sellos: c.sellos, evento: c.v3.evento });
}

async function loQueNoSePaga() {
  const e = evento(ajena, [ana]);
  const abre = await armar(ajena, e.apertura(1));
  const red = await enviarYEsperar(abre);
  e.rondas[0] = scValToNative(red.returnValue).round;
  await drand.firma(e.rondas[0]);
  const r = await pagar(await armar(ana, await e.sello(2, 1, 0, { quien: ana, graba: true })));
  ver("un evento abierto por afuera no recibe nada, aunque la cuenta esté anotada en él: 403 evento-ajeno", r.estado === 403 && r.json.motivo === "evento-ajeno", r);
}

const [noche] = await Promise.all([laNoche(), laDeSesenta(), loQueNoSePaga()]);
const cerrada = await pagar(TransactionBuilder.cloneFrom(await armar(ajena, { metodo: "open", args: { ...evento(ajena).apertura(1).args, organizer: ajena.publicKey() } })).build());
ver("una transacción sin firmar da 400", cerrada.estado === 400, cerrada);

// La alarma del portero corre cada 20 s: se espera a que cierre todo antes de mirar lo que quedó.
const exporte = await hastaQue("que el portero cierre lo que quedó en el aire", async () => {
  const { json } = await pedir("GET", "/v1/patrocinio/exportar", null, true);
  return json?.tablas.uso.every((u) => u.estado === "ok" || u.estado === "fallo") ? json.tablas : null;
}, { tope: 120_000, pausa: 5_000 });
ver("no queda nada guardado para grabar tandas ya grabadas", exporte.reserva.every((x) => x.usada !== null), exporte.reserva.filter((x) => x.usada === null));
ver("una sola transacción falló, y también se contó", exporte.uso.filter((u) => u.estado === "fallo").length === 1, exporte.uso.map((u) => [u.metodo, u.estado]));
const suyas = new Set(exporte.eventos_v3_tandas.filter((t) => t.evento === noche.id).map((t) => t.hash));
const costo = exporte.uso.filter((u) => suyas.has(u.hash)).reduce((n, u) => n + u.real, 0);
ver("la noche costó menos que su tope de 2 XLM", costo > 0 && costo < 20_000_000, costo);
console.log(`      la noche de tres tandas costó ${(costo / 1e7).toFixed(4)} XLM de prueba, en ${suyas.size} transacciones`);
const primera = [...suyas][0];
const h = await (await fetch(`${HORIZON}/transactions/${primera}`)).json();
ver("y la pagó la cuenta patrocinadora", h.fee_account === patrocinadora, h.fee_account);
const saldo = (await (await fetch(`${HORIZON}/accounts/${ana.publicKey()}`)).json()).balances.find((b) => b.asset_type === "native").balance;
ver("quien organizó sigue con 0 XLM", Number(saldo) === 0, saldo);
const estado = (await pedir("GET", "/v1/patrocinio/estado", null, true)).json.eventosV3;
ver("el estado cuenta los dos eventos y la que falló", estado?.prendido && estado.eventos24h === 2 && estado.fallidas24h === 1, estado);

console.log(`\n${total - fallas} de ${total} pruebas en verde`);
process.exit(fallas ? 1 : 0);
