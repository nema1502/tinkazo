/**
 * Una clave durable no se vuelve a usar nunca, tampoco cuando la red ya archivó su marca (docs/protocolo-v3.md §5.4 y §15.3). Una entrada
 * persistente que venció pasa por dos lugares, y se prueban los dos, cada uno en su red:
 *
 * 1. **Vencida, y todavía en el estado** (`durable`), con las vidas de la red de prueba sin tocar: 120.960 bloques, 7 días. Para llegar sin
 *    esperar se frena la red, se corre stellar-core en su modo de pruebas (RUN_STANDALONE con MANUAL_CLOSE), que deja decir el número y la
 *    hora del próximo bloque, se salta más allá de esa vida y se vuelve a prender todo como estaba. Ahí el evento ya se borró, y lo único
 *    que frena una segunda apertura es la marca.
 * 2. **Ya sacada del estado y guardada en el archivo** (`sacada`), sin saltos: en una red donde una persistente nace con pocos bloques de
 *    vida y la limpieza pasa seguido (`VIDAS_CORTAS`). Ahí el evento sigue vivo, así que lo que se mira es la marca misma.
 */
import { randomBytes } from "node:crypto";
import { Address, Operation, SorobanDataBuilder, xdr } from "@stellar/stellar-sdk";
import { comprobarEvento } from "./comprobar.mjs";
import { Evento, Rojo, elError, nombreDelError } from "./evento.mjs";
import { entero } from "./numeros.mjs";
import { hastaQue } from "./util.mjs";

/** Lo que cambia de los límites de la red de prueba en la segunda red. */
export const VIDAS_CORTAS = { min_persistent_ttl: 40, starting_eviction_scan_level: 1 };
const DURABLE = 2;
const CEROS = "00".repeat(32);
const NUCLEO = "/opt/stellar/core/etc/stellar-core.cfg";
/** El puerto donde el stellar-core del RPC contesta por el estado, el que trae de fábrica. Solo se ve adentro del contenedor. */
const CONSULTAS_DEL_NUCLEO = 11628;
const DE_A_UNO = "/tmp/nucleo-a-mano.cfg";
/**
 * El salto va de a tantos bloques enteros. stellar-core guarda el estado en niveles que se mezclan cada cierta cantidad de bloques, y con
 * qué mezcla cada uno depende del número del bloque. Con otro largo descarta una mezcla a medio hacer, y con ella entradas que siguen
 * vigentes. Con un múltiplo de este, los niveles de una red recién nacida quedan en el mismo lugar de su vuelta.
 */
export const VUELTA = 131_072;
/** El bloque al que se salta: el siguiente al que está, más las vueltas que hagan falta para dejar atrás a `pasar`. */
export const bloqueDelSalto = (quieto, pasar) => quieto + 1 + VUELTA * Math.ceil((pasar - quieto) / VUELTA);
/** Cuántos bloques se cierran de a uno después del salto: el RPC empieza de nuevo desde uno de los que se publican cada ocho. */
const DESPUES_DEL_SALTO = 40;
/** Cuánto más tarde, en segundos, va cada uno de esos bloques. */
const ADELANTE = 1_800;

const exigir = (bien, que) => {
  if (!bien) throw new Rojo(que);
};

/** Frena la red, salta más allá del bloque `pasar`, cierra unos cuantos más y la vuelve a prender. Devuelve el último. */
export async function saltar({ red, pasar, hora, decir }) {
  const adentro = async (orden, opciones) => (await red.correrAdentro(["bash", "-c", orden], { tope: 300_000, ...opciones })).salida.trim();
  const como = (orden) => `sudo -u stellar ${orden}`;
  await adentro("supervisorctl stop friendbot horizon stellar-rpc stellar-core", { puedeFallar: true });
  await adentro(`sed -e 's/^MANUAL_CLOSE=.*/MANUAL_CLOSE=true\\nRUN_STANDALONE=true/' ${NUCLEO} > ${DE_A_UNO} && chmod 644 ${DE_A_UNO}`);
  await adentro(`cd /opt/stellar/core && ${como(`stellar-core force-scp --conf ${DE_A_UNO}`)}`, { puedeFallar: true });
  await adentro(`cd /opt/stellar/core && (${como(`stellar-core run --conf ${DE_A_UNO}`)} > /tmp/nucleo.log 2>&1 & echo listo)`);
  const nucleo = async (que) => (await fetch(`${red.nucleo}/${que}`, { signal: AbortSignal.timeout(20_000) })).text();
  await hastaQue("que el núcleo contestara en su modo de pruebas", async () => /"state"/.test(await nucleo("info")));
  /**
   * Cierra un bloque a la hora pedida, o un rato después. En ese modo el reloj de stellar-core corre solo, mucho más rápido que el de
   * verdad, y si la hora pedida cae en el mismo segundo el programa se corta: por eso va siempre bien por delante, y si contesta que
   * quedó atrás se le pide otra.
   */
  const cerrar = async (que, cuando) => {
    for (let hora = cuando, i = 0; i < 20; i++) {
      const dijo = await nucleo(`manualclose?${que}closeTime=${hora}`);
      const m = /sequence number (\d+) and closeTime (\d+)/.exec(dijo);
      if (m) return { bloque: Number(m[1]), hora: Number(m[2]) };
      const suya = /too early .*now=(\d+)/.exec(dijo);
      if (!suya) throw new Error(`stellar-core no cerró el bloque: ${dijo.slice(0, 300)}`);
      hora = Number(suya[1]) + ADELANTE;
    }
    throw new Error("el reloj de stellar-core siempre va por delante de la hora pedida");
  };
  const quieto = JSON.parse(await nucleo("info")).info.ledger.num;
  const bloque = bloqueDelSalto(quieto, pasar);
  let ultimo;
  try {
    ultimo = await cerrar(`ledgerSeq=${bloque}&`, hora + (bloque - quieto) * 5);
    decir(`  Después del salto, el bloque ${ultimo.bloque} a la hora ${ultimo.hora}. Van ${DESPUES_DEL_SALTO} más`);
    for (let i = 0; i < DESPUES_DEL_SALTO; i++) ultimo = await cerrar("", ultimo.hora + ADELANTE);
  } catch (e) {
    decir(await adentro("grep -A60 'exception' /tmp/nucleo.log | grep -E 'exception|/wd/src' | head -n 40", { puedeFallar: true }));
    throw e;
  }
  if (ultimo.bloque !== bloque + DESPUES_DEL_SALTO) throw new Error(`después del salto la red quedó en el bloque ${ultimo.bloque}`);
  // Un momento para que termine de escribir la historia, de donde el RPC empieza de nuevo.
  await hastaQue("que la red publicara su historia", async () => (await nucleo("info")).includes("Synced!\""), { tope: 60_000, pausa: 1_000 }).catch(() => {});
  await adentro("pkill -INT -x stellar-core; for i in $(seq 60); do pgrep -x stellar-core > /dev/null || exit 0; sleep 1; done; exit 1");
  await adentro(`cd /opt/stellar/core && ${como(`stellar-core force-scp --conf ${NUCLEO}`)}`, { puedeFallar: true });
  red.ponerHora(ultimo.hora + 60);
  await adentro("rm -rf /opt/stellar/stellar-rpc/rpc_db.sqlite* /opt/stellar/stellar-rpc/captive-core/*; supervisorctl start stellar-core && supervisorctl start stellar-rpc");
  return ultimo;
}

const LISTA = Array.from({ length: 20 }, (_, i) => `Persona ${i + 1}`);

/** Lo que usan las dos: cómo se pide una apertura, dónde está la marca y qué contesta el contrato de ella. */
function herramientas({ red, cadena, paga, decir }) {
  const { S } = cadena;
  const contrato = new Address(cadena.contrato).toScAddress();
  const llaveDe = (id) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: contrato, key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Durable"), S.escribir("huella", id)]), durability: xdr.ContractDataDurability.persistent }));
  const pasos = [];
  const anota = (que, dio) => {
    pasos.push([que, dio]);
    decir(`  ${que}: ${dio}`);
  };

  const pedido = async (flags) => {
    const { hora } = await cadena.ultimo();
    const first = { addCount: LISTA.length, addHash: Buffer.from(S.listHash(LISTA)).toString("hex"), retire: [], absent: [], prizes: 1, alternates: 1, pool: "remaining", when: { now: 30 }, program: Buffer.from(S.programHash(["1. Premio"])).toString("hex"), meta: "" };
    return { devices: [], flags, maxBatches: 1, notBefore: 0n, endsAt: BigInt(hora + 3_600), tailDays: 1, listLock: null, terms: CEROS, meta: "", first, validUntil: BigInt(hora + 240) };
  };
  const usada = async (id) => S.leer("siNo", (await cadena.leer(paga, "durable_key_used", [S.escribir("huella", id)])).valor);
  const evento = async (id) => (await cadena.leer(paga, "get_event", [S.escribir("huella", id)])).valor.type !== "scvVoid";
  const enElEstado = async (marca) => (await cadena.rpc("getLedgerEntries", { keys: [marca] })).entries?.[0] ?? null;
  /**
   * Dónde está la marca. El RPC da igual una vencida que sigue en el estado y una que ya pasó al archivo: las dos con su último bloque en
   * cero. El núcleo que lleva adentro contesta también solo por el estado (getledgerentryraw), y ahí la que pasó al archivo no figura.
   */
  const dondeEsta = async (marca) => {
    const e = await enElEstado(marca);
    if (!e) return "en ningún lado";
    if (Number(e.liveUntilLedgerSeq) > 0) return "viva";
    const { salida } = await red.correrAdentro(["curl", "-sS", "--max-time", "20", "--data-urlencode", `key=${marca}`, `http://localhost:${CONSULTAS_DEL_NUCLEO}/getledgerentryraw`]);
    const cruda = JSON.parse(salida);
    if (!cruda.ledgerSeq) throw new Error(`el núcleo no contestó por la marca: ${salida.slice(0, 200)}`);
    return cruda.entries?.length ? "vencida en el estado" : "en el archivo";
  };

  /** Abrir otra vez con la marca archivada: sin decir que está archivada, y restaurándola en el mismo pedido. */
  const abrirDeNuevo = async (organizadora, clave, id, marca) => {
    const otra = { metodo: "open", id, args: { organizer: organizadora.id, key: clave, ...(await pedido(DURABLE)) } };
    const simulada = await cadena.simular(organizadora, cadena.operacion(otra));
    exigir(!simulada.ok && nombreDelError(S, simulada.error) === "EventExists", `simular la apertura da ${simulada.ok ? "que pasa" : nombreDelError(S, simulada.error)}`);
    const sinRestaurar = await cadena.aLaFuerza(organizadora, otra, { id, tandas: 1 });
    exigir(!sinRestaurar.ok && /EntryArchived/.test(sinRestaurar.resultado), `sin restaurar la marca tenía que cortarla la red y da ${sinRestaurar.ok ? "que pasa" : `${sinRestaurar.resultado} ${sinRestaurar.errores.join(" ")}`}`);
    anota("Abrir de nuevo sin restaurar la marca", "la red corta la transacción: la entrada está archivada (invokeHostFunctionEntryArchived)");
    const restaurando = await cadena.aLaFuerza(organizadora, otra, { id, tandas: 1, archivadas: [marca] });
    exigir(!restaurando.ok && elError(S, restaurando) === "EventExists", `restaurándola en el mismo pedido da ${restaurando.ok ? "que pasa" : `${elError(S, restaurando)} (${restaurando.resultado})`}`);
    anota("Abrir de nuevo restaurándola en el mismo pedido", "EventExists");
  };
  const restaurar = async (id) => {
    const datos = new SorobanDataBuilder().setFootprint([], [llaveDe(id)]).build();
    const { sobre } = cadena.firmar({ par: paga.par, id: paga.id, secuencia: paga.secuencia }, [Operation.restoreFootprint({})], { datos });
    const costo = await cadena.rpc("simulateTransaction", { transaction: sobre });
    exigir(!costo.error, `simular la restauración da ${costo.error}`);
    const r = await cadena.mandar(paga, [Operation.restoreFootprint({})], { datos: cadena.conAire(costo.transactionData, BigInt(costo.minResourceFee)) });
    exigir(r.ok, `restaurar la marca da ${r.resultado}`);
  };
  return { pasos, anota, llaveDe, pedido, usada, evento, enElEstado, dondeEsta, abrirDeNuevo, restaurar };
}

/** La marca vencida que todavía está en el estado, con el evento ya borrado. */
export async function durable({ red, cadena, caja, drand, decir, numeros }) {
  const { S } = cadena;
  const [organizadora, paga] = await cadena.crearCuentas(caja, 2, 400);
  const clave = randomBytes(32).toString("hex");
  const { pasos, anota, llaveDe, pedido, usada, evento, enElEstado, dondeEsta, abrirDeNuevo, restaurar } = herramientas({ red, cadena, paga, decir });
  const nuevo = (nombre, esDurable) => new Evento({ cadena, nombre, organizadora, clave, durable: esDurable, personas: 20, anotar: numeros.anotar });
  const correrUno = async (e, flags) => {
    await e.abrir(await pedido(flags));
    const { round } = e.referencia.batches[0];
    const firma = await drand.firma(round);
    red.ponerHora(Number(S.roundTimeOf(round)));
    await hastaQue(`un bloque de la hora de la ronda ${round}`, async () => (await cadena.ultimo()).hora >= Number(S.roundTimeOf(round)));
    await e.grabar(paga, 1, firma);
    await e.cerrar(organizadora, { batches: 1, absent: [] });
    const { problemas } = await comprobarEvento({ cadena, id: e.id, lista: LISTA, desde: e.primerBloque, tandas: 1 });
    exigir(!problemas.length, problemas.join(". "));
  };

  // Un evento con la clave durable y otro con la misma clave, sin la bandera.
  const suyo = nuevo("con la clave durable", true);
  const comun = nuevo("la misma clave, común", false);
  exigir(!(await usada(suyo.id)), "la clave figura como usada antes de abrir");
  await correrUno(suyo, DURABLE);
  await correrUno(comun, 0);
  exigir((await usada(suyo.id)) && (await evento(suyo.id)), "la clave tenía que quedar usada, con su evento vivo");
  exigir(!(await usada(comun.id)), "un número común figura como durable");
  await suyo.abrir(await pedido(DURABLE), { falla: "EventExists" });
  anota("Recién usada, con el evento vivo", "abrir otra vez da EventExists, y durable_key_used dice que sí");

  const marca = llaveDe(suyo.id).toXdr("base64");
  const vence = Number((await enElEstado(marca)).liveUntilLedgerSeq);
  const antes = await cadena.ultimo();
  const minima = vence - suyo.primerBloque + 1;
  exigir(minima === 120_960, `la marca nació con ${minima} bloques de vida y en la red de prueba son 120.960`);

  decir(`La marca vence en el bloque ${vence}. Saltando más allá`);
  const despues = await saltar({ red, pasar: vence, hora: antes.hora, decir });
  await hastaQue("que el RPC volviera después del salto", async () => (await cadena.ultimo()).bloque > despues.bloque, { tope: 240_000, pausa: 1_000 });
  anota("El salto", `del bloque ${entero(antes.bloque)} al ${entero(despues.bloque)}, ${Math.round((despues.hora - antes.hora) / 86_400)} días después`);
  for (const c of [organizadora, paga]) c.secuencia = await cadena.secuenciaDe(c.id);

  const quedo = await dondeEsta(marca);
  exigir(quedo === "vencida en el estado", `la marca tenía que estar vencida y todavía en el estado, y está ${quedo}`);
  anota("La marca", `vencida y todavía en el estado: vivía hasta el bloque ${entero(vence)}`);
  exigir(!(await evento(suyo.id)), "el evento tenía que haberse ido del estado");
  anota("El evento", "la red ya lo borró: get_event no da nada");

  exigir(await usada(suyo.id), "con la marca archivada, durable_key_used dice que no se usó");
  anota("durable_key_used, simulada", "dice que sí, sin restaurar nada");
  await abrirDeNuevo(organizadora, clave, suyo.id, marca);
  await restaurar(suyo.id);
  // La referencia ya tiene el evento abierto, así que da lo mismo que la marca.
  await suyo.abrir(await pedido(DURABLE), { falla: "EventExists" });
  anota("Con la marca restaurada por otra cuenta", "abrir da EventExists otra vez");

  // La misma clave sin la bandera sí se puede volver a usar: es lo que la bandera evita.
  const deNuevo = nuevo("la misma clave, común, otra vez", false);
  exigir(deNuevo.id === comun.id, "con la misma clave el número común tiene que ser el mismo");
  await deNuevo.abrir(await pedido(0));
  exigir(deNuevo.abiertoA > comun.abiertoA && deNuevo.sala > comun.sala, "la segunda apertura tenía que ser otra");
  anota("La misma clave sin la bandera durable", "se vuelve a abrir, con otra hora y otra sala: por eso un sorteo único lleva la bandera");
  return { pasos, minima, antes, despues };
}

/** La marca ya sacada del estado: la red la guardó en su archivo de entradas vencidas. */
export async function sacada({ red, cadena, caja, decir, numeros }) {
  const [organizadora, paga] = await cadena.crearCuentas(caja, 2, 400);
  const clave = randomBytes(32).toString("hex");
  const { pasos, anota, llaveDe, pedido, usada, evento, enElEstado, dondeEsta, abrirDeNuevo, restaurar } = herramientas({ red, cadena, paga, decir });
  const suyo = new Evento({ cadena, nombre: "con la clave durable, sacada", organizadora, clave, durable: true, personas: 20, anotar: numeros.anotar });
  await suyo.abrir(await pedido(DURABLE));
  const marca = llaveDe(suyo.id).toXdr("base64");
  const vence = Number((await enElEstado(marca)).liveUntilLedgerSeq);
  anota("La marca", `nace con vida hasta el bloque ${vence}`);
  await hastaQue("que la red pasara la marca a su archivo", async () => (await cadena.ultimo()).bloque > vence && (await dondeEsta(marca)) === "en el archivo", { tope: 420_000, pausa: 2_000 });
  anota("Después", `en el bloque ${(await cadena.ultimo()).bloque} ya no está en el estado: la red la pasó a su archivo de entradas vencidas`);
  exigir(await evento(suyo.id), "en esta red el evento tenía que seguir vivo");
  exigir(await usada(suyo.id), "con la marca ya fuera del estado, durable_key_used dice que no se usó");
  anota("durable_key_used, simulada", "dice que sí, sin restaurar nada");
  await abrirDeNuevo(organizadora, clave, suyo.id, marca);
  await restaurar(suyo.id);
  await hastaQue("que la marca restaurada volviera al estado", async () => (await dondeEsta(marca)) === "viva");
  exigir(await usada(suyo.id), "con la marca restaurada, durable_key_used dice que no se usó");
  anota("Restaurada por otra cuenta", "vuelve al estado tal como estaba, y durable_key_used sigue diciendo que sí");
  return { pasos, vence };
}
