/**
 * Un evento terminado, comprobado como lo haría alguien de afuera: con el número del evento y nada más. Se piden sus avisos, de ellos
 * salen sus transacciones, y del sobre de cada una, los argumentos. Con eso se rehace todo dos veces: con la referencia y con la tercera
 * cuenta (scripts/rehacer-v3.mjs), que no usa nada del proyecto. Lo que dijo la red, lo que da la referencia y lo que da la tercera
 * tienen que ser los mismos elegidos.
 *
 * No recibe nada de lo que el ensayo sabe de la noche, salvo la lista de nombres, que nunca va a la red.
 */
import { TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { replay } from "../../rehacer-v3.mjs";
import { comoTexto, deA, hastaQue } from "./util.mjs";

const hex = (b) => Buffer.from(b).toString("hex");

/** La llamada directa a un contrato que hay en un sobre: `{ contrato, metodo, args }`. */
export function llamadaDelSobre(sobre, passphrase) {
  const t = TransactionBuilder.fromXDR(sobre, passphrase);
  const [op, ...sobran] = (t.innerTransaction ?? t).operations;
  if (op?.type !== "invokeHostFunction" || sobran.length || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("el sobre no es una llamada a un contrato");
  const { contractAddress, functionName, args } = op.func.invokeContract;
  return { contrato: xdr.ScVal.scvAddress(contractAddress), metodo: String(functionName), args };
}

/** Los argumentos de una llamada, como los pide la referencia. Un campo que no se entiende corta. */
export function leerArgumentos(S, metodo, args) {
  const uno = (tipo, i) => {
    const v = S.leer(tipo, args[i]);
    if (v === undefined) throw new Error(`no se entiende el argumento ${i} de ${metodo}`);
    return v;
  };
  const estructura = (tabla, i) => {
    const leida = S.leerCampos(tabla, args[i]);
    const falta = leida ? Object.entries(leida.campos).find(([, v]) => v === undefined) : ["todo"];
    if (falta || Object.keys(leida.otros).length) throw new Error(`no se entiende el argumento ${i} de ${metodo}`);
    return leida.campos;
  };
  if (metodo === "open") {
    const primera = args[3].type === "scvVoid" ? null : estructura(S.PRIMERA_TANDA, 3);
    return { organizer: uno("cuenta", 0), key: uno("huella", 1), ...estructura(S.APERTURA, 2), first: primera, validUntil: uno("u64", 4) };
  }
  if (metodo === "seal") return { by: uno("cuenta", 0), id: uno("huella", 1), batch: uno("u32", 2), ...estructura(S.SELLO, 3) };
  if (metodo === "draw") return { id: uno("huella", 0), batch: uno("u32", 1), signature: uno("firma", 2) };
  if (metodo === "close") return { by: uno("cuenta", 0), id: uno("huella", 1), openedAt: uno("u64", 2), batches: uno("u32", 3), absent: uno("lineas", 4) };
  throw new Error(`una función que no es de un evento: ${metodo}`);
}

/** Un paso como lo lee la tercera cuenta, con los nombres de los casos. */
function pasoDeLaTercera(metodo, a, expect) {
  const tanda = (t) => ({ add_count: t.addCount, add_hash: t.addHash, retire: t.retire, absent: t.absent, prizes: t.prizes, alternates: t.alternates, pool: t.pool });
  if (metodo === "open") return { open: { organizer: a.organizer, key: a.key, flags: a.flags, ...(a.first ? { first: tanda(a.first) } : {}) }, expect: { ok: true, ...(a.first ? { first: expect } : {}) } };
  if (metodo === "seal") return { seal: { batch: a.batch, ...tanda(a), ...(a.prevSignature ? { prev_signature: hex(a.prevSignature) } : {}) }, expect: { ok: true, ...expect } };
  if (metodo === "draw") return { draw: { batch: a.batch, signature_uncompressed: hex(a.signature) }, expect: { ok: true, ...expect } };
  return { close: {}, expect: { ok: true } };
}

/** Un aviso de la referencia con sus campos juntos, como los lee la red. */
const juntos = (p) => ({ name: p.name, ...Object.fromEntries(Object.entries(p.topics).filter(([, v]) => v !== undefined)), ...p.data });
const sinOrigen = ({ numero: _n, tx: _t, bloque: _b, hora: _h, otros: _o, ...campos }) => campos;

/**
 * Lee el evento `id` de la red y lo rehace. `lista` son los nombres y `sales`, las sales de quienes llegaron. `desde`: el bloque desde
 * donde se buscan sus avisos. `trampa(leido)` cambia lo que se leyó, solo para probar el ensayo al revés.
 *
 * Devuelve `{ problemas, elegidos, eventoRehecho, transacciones }`. Sin problemas, las tres cuentas dan lo mismo.
 */
export async function comprobarEvento({ cadena, id, lista, sales = new Map(), desde, tandas, trampa = null }) {
  const { S } = cadena;
  const problemas = [];
  const mal = (que) => problemas.push(que);
  const red = { red: "testnet", contractId: cadena.contrato, passphrase: cadena.passphrase, rpc: S.crearRpcRed("testnet", [cadena.rpcUrl]) };

  // Los avisos dan qué transacciones son del evento, y en qué orden.
  const { avisos } = await S.leerAvisos(red, S.deUnEvento(id), { desde });
  if (!avisos.length) return { problemas: ["la red no tiene ningún aviso de este evento"], elegidos: [], transacciones: [] };
  const estado = await hastaQue("que el RPC tuviera el evento", () => S.leerEvento(red, id));
  const leido = { avisos: avisos.map((a) => ({ ...a })), tandas: estado.tandas.map((t) => ({ ...t })), evento: estado.evento };
  trampa?.(leido);

  const hashes = [...new Set(leido.avisos.map((a) => a.tx))];
  const transacciones = await deA(6, hashes, async (hash) => {
    const t = await cadena.delHistorial(hash);
    if (t.successful !== true || t.hash !== hash) throw new Error(`el historial dice otra cosa de la transacción ${hash}`);
    const { contrato, metodo, args } = llamadaDelSobre(t.envelope_xdr, cadena.passphrase);
    if (S.leer("cuenta", contrato) !== cadena.contrato) throw new Error(`la transacción ${hash} llama a otro contrato`);
    const { segundos } = await cadena.milisegundos(Number(t.ledger));
    const resultado = xdr.TransactionResult.fromXdr(t.result_xdr, "base64").result.value[0].value.value;
    return { hash, bloque: Number(t.ledger), hora: segundos, metodo, args: leerArgumentos(S, metodo, args), resultado: hex(resultado.success.toXdr()) };
  });

  // La referencia, desde los argumentos de los sobres. El número de sala lo dice el aviso, y lo prueba el resultado más abajo.
  const evento = new S.EventV3();
  const pasos = [];
  for (const t of transacciones) {
    const suyos = leido.avisos.filter((a) => a.tx === t.hash);
    const sello = suyos.find((a) => a.name === "sealed");
    const grabada = suyos.find((a) => a.name === "drawn");
    if (t.metodo !== "open" && t.args.id !== id) mal(`la transacción ${t.hash} es de otro evento`);
    const sala = t.metodo === "open" ? { room: suyos[0].room } : {};
    const da = evento[t.metodo]({ ...t.args, ...sala, time: t.hora });
    if (!da.ok) mal(`la red aceptó ${t.metodo} ${t.args.batch ?? ""} y la referencia da ${da.error}`);
    // Un sello que grabó la tanda anterior es, para la tercera cuenta, grabarla y después sellar.
    if (t.metodo === "seal" && grabada) pasos.push(pasoDeLaTercera("draw", { batch: grabada.batch, signature: t.args.prevSignature }, { selected: grabada.selected }));
    pasos.push(pasoDeLaTercera(t.metodo, t.args, t.metodo === "draw" ? { selected: grabada?.selected } : sello ? { count: sello.count, commitment: sello.commitment } : {}));
  }

  const publicados = evento.published.map(juntos);
  leido.avisos.forEach((a, i) => {
    if (comoTexto(sinOrigen(a)) !== comoTexto(publicados[i])) mal(`el aviso ${i + 1} (${a.name}${a.batch ? ` ${a.batch}` : ""}) no es el que publica la referencia`);
  });
  if (publicados.length !== leido.avisos.length) mal(`la red tiene ${leido.avisos.length} avisos y la referencia publica ${publicados.length}`);

  // El hash que guardó la red de cada resultado se rehace con los argumentos: prueba también el número de sala.
  for (const t of transacciones) {
    const llamada = t.metodo === "seal" || t.metodo === "draw" ? { call: t.metodo, batch: t.args.batch } : { call: t.metodo };
    const r = S.checkResult({ contract: cadena.contrato, event: evento, call: llamada, direct: true, hash: t.resultado, bytes: null });
    if (r !== "rebuilt") mal(`el resultado de ${t.metodo} ${t.args.batch ?? ""} no se puede rehacer (${r})`);
  }

  // Y con otro número de sala no da: el resultado prueba ese y ninguno más.
  const apertura = transacciones.find((t) => t.metodo === "open");
  if (apertura) {
    const otra = new S.EventV3();
    otra.open({ ...apertura.args, room: leido.avisos[0].room + 1n, time: apertura.hora });
    if (S.checkResult({ contract: cadena.contrato, event: otra, call: { call: "open" }, direct: true, hash: apertura.resultado, bytes: null }) !== "mismatch") mal("el resultado de la apertura da también con otro número de sala");
  } else mal("no está la apertura");

  // El estado de la red contra la referencia.
  if (!leido.evento) mal("el evento ya no está en el estado de la red");
  else {
    const e = leido.evento;
    const ultima = evento.batches.at(-1);
    if (e.batches !== evento.batches.length || e.closed !== evento.isClosed) mal(`el estado dice ${e.batches} tandas, ${e.closed ? "cerrado" : "abierto"}, y la referencia ${evento.batches.length}, ${evento.isClosed ? "cerrado" : "abierto"}`);
    if (ultima && (e.count !== ultima.count || e.commitment !== hex(ultima.commitment))) mal("la lista del estado no es la de la última tanda");
    if (comoTexto(e.retired) !== comoTexto(evento.summary().retired)) mal("quienes se retiraron no son los mismos en el estado");
    if (leido.tandas.length !== evento.batches.length) mal(`el estado tiene ${leido.tandas.length} tandas de ${evento.batches.length}`);
  }
  if (tandas !== undefined && evento.batches.length !== tandas) mal(`el evento tiene ${evento.batches.length} tandas y se sellaron ${tandas}`);

  // La lista, que la tiene quien organiza, contra las huellas de la red.
  for (const p of S.listProblems(lista, evento, sales)) mal(`la lista no da: ${comoTexto(p)}`);

  // Las tres cuentas. La tercera se compara con lo que dijo la red en sus avisos.
  const tercera = replay({ name: "la tercera cuenta", steps: pasos });
  tercera.problems.forEach(mal);
  const elegidos = evento.batches.map((b) => {
    const enElAviso = leido.avisos.find((a) => a.name === "drawn" && a.batch === b.batch)?.selected ?? null;
    const enElEstado = leido.tandas.find((t) => t.batch === b.batch)?.selected ?? null;
    if (comoTexto(enElAviso) !== comoTexto(b.selected)) mal(`tanda ${b.batch}: la red eligió ${comoTexto(enElAviso)} y la referencia ${comoTexto(b.selected)}`);
    if (comoTexto(enElEstado) !== comoTexto(b.selected)) mal(`tanda ${b.batch}: el estado dice ${comoTexto(enElEstado)} y la referencia ${comoTexto(b.selected)}`);
    return b.selected;
  });
  const grabadas = elegidos.filter((s) => s !== null).length;
  if (tercera.compared !== grabadas) mal(`la tercera cuenta rehizo ${tercera.compared} tandas de ${grabadas}`);

  return { problemas, elegidos, evento, transacciones, tandasRehechas: tercera.compared };
}
