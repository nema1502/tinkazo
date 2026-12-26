/**
 * Un libro en la red de prueba, con un número en cada estado, y la auditoría mirándolo (scripts/libro-en-la-red.mjs).
 *
 * Cada llamada va con el `Evento` del ensayo: se manda a la red, se le hace también a la referencia a la hora de su bloque, y las dos
 * tienen que contestar lo mismo.
 */
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { crearCadena } from "../ensayo-v3/cadena.mjs";
import { cargarReferencia } from "../ensayo-v3/cargar.mjs";
import { Evento, Rojo } from "../ensayo-v3/evento.mjs";
import { deA, dormir, hastaQue } from "../ensayo-v3/util.mjs";
import { revisar, testigosDe } from "../noche-v3/recibo.mjs";
import { Freno, codigoDe, porQueNo } from "../noche-v3/red.mjs";

const SERIE = "Bonos 2027";
const HASTA = 8;
/** Lo que tiene que decir la auditoría de cada número. */
const ESPERADO = {
  1: ["drawn-once", "green"],
  2: ["free", "grey"],
  3: ["opened-not-sealed", "yellow"],
  4: ["sealed-not-recorded", "yellow"],
  5: ["drawn-not-closed", "yellow"],
  6: ["could-draw-more", "red"],
  7: ["sealed-waiting", "grey"],
  8: ["free", "grey"],
};
const exigir = (bien, que) => {
  if (!bien) throw new Rojo(que);
};
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function conectar(S) {
  const red = S.redParaSellarV3("testnet");
  if (!red) throw new Freno(porQueNo({ red }));
  const comun = { S, raiz: null, rpcUrl: red.rpc.actual(), historial: S.HORIZON_URLS.testnet, passphrase: red.passphrase, contrato: red.contractId };
  const mira = crearCadena({ ...comun, grifo: null });
  const dice = await mira.rpc("getNetwork");
  const historial = (await (await fetch(S.HORIZON_URLS.testnet, { signal: AbortSignal.timeout(20_000) })).json()).network_passphrase;
  const codigo = await codigoDe(mira.rpc, red.contractId);
  const no = porQueNo({ red, dice, historial, codigo });
  if (no) throw new Freno(no);
  const cadena = crearCadena({ ...comun, grifo: dice.friendbotUrl.replace(/\/$/, "") });
  cadena.sha256 = codigo;
  return { red, cadena, codigo };
}

/** Gente inventada: diez con una participación, dos con tres y una con dos. */
const LISTA = [...Array.from({ length: 10 }, (_, i) => `P-${String(i + 1).padStart(4, "0")}`), ...["Q-0001", "Q-0002"].flatMap((p) => [1, 2, 3].map((k) => `${p} (${k}/3)`)), "R-0001 (1/2)", "R-0001 (2/2)"];
const REGLAS = {
  1: { name: "pick", places: 3 },
  4: { name: "split", into: ["Sala 1", "Sala 2", "Sala 3"] },
};

export async function elLibroEnLaRed({ decir, mediaHora }) {
  const S = await cargarReferencia(fileURLToPath(new URL("en-la-red.ts", import.meta.url)));
  const { red, cadena, codigo } = await conectar(S);
  decir(`El contrato es ${red.contractId}`);
  const organiza = await cadena.delGrifo();
  const [otra] = await cadena.crearCuentas(organiza, 1, 1_000);
  decir(`Dos cuentas nuevas. Organiza ${organiza.id}`);

  const papeles = new Map();
  const eventos = new Map();
  const pasos = [];
  const costos = [];
  const anota = (numero, que, r) => {
    pasos.push({ numero, que, hash: r.hash, bloque: r.bloque });
    decir(`  Número ${numero}, ${que}: ${r.hash}`);
  };
  const pedido = async (numero, { lista = LISTA, notas = [], margen = 60 } = {}) => {
    const personas = new Set(S.peopleByLine(lista)).size;
    const bases = { lang: "es", series: SERIE, number: numero, what: "Un bono de ensayo", register: { total: personas + 2, leftOut: [{ why: "Sin el formulario firmado", count: 2 }] }, lines: lista.length, rule: REGLAS[numero] ?? { name: "pick", places: 1 }, notes: notas };
    const now = BigInt((await cadena.ultimo()).hora);
    const { organizer: _o, key: _k, ...args } = S.openingOf({ organizer: organiza.id, bases, lines: lista, now, margin: margen });
    return { args, bases: S.basesText(bases), lista };
  };
  const abrir = async (numero, opciones = {}, cambio = {}) => {
    const p = await pedido(numero, opciones);
    const e = new Evento({ cadena, nombre: `el número ${numero}`, organizadora: organiza, clave: S.bookKey(SERIE, numero), durable: true, personas: p.lista.length, anotar: ({ r, metodo }) => costos.push({ numero, metodo, stroops: S.leerCobro(r.cruda).totalStroops }) });
    exigir(e.id === S.bookId(organiza.id, SERIE, numero), "el número del evento no es el del libro");
    const { r } = await e.abrir({ ...p.args, ...cambio });
    papeles.set(numero, { bases: p.bases, lines: p.lista, abrio: r, args: p.args });
    eventos.set(numero, e);
    anota(numero, "abrir", r);
    return e;
  };
  const tandaDe = (numero) => eventos.get(numero).referencia.batches[0];
  const nacido = async (numero) => {
    const nace = Number(S.roundTimeOf(tandaDe(numero).round));
    await dormir(Math.max(0, nace * 1000 - Date.now()));
    await hastaQue(`un bloque posterior al número público del ${numero}`, async () => (await cadena.ultimo()).hora >= nace, { tope: 120_000 });
  };
  const firmas = new Map();
  const grabar = async (numero, quien) => {
    await nacido(numero);
    const { signature } = await S.fetchRound(Number(tandaDe(numero).round));
    firmas.set(numero, signature);
    const { r } = await eventos.get(numero).grabar(quien, 1, S.uncompressG1(Uint8Array.from(Buffer.from(signature, "hex"))));
    anota(numero, "grabar", r);
  };

  await abrir(1);
  await abrir(3, {}, { first: null });
  await abrir(4);
  await abrir(5);
  await abrir(6, {}, { maxBatches: 64 });
  const otraVez = await eventos.get(1).abrir((await pedido(1)).args, { falla: "EventExists" });
  anota(1, "abrir otra vez, y da EventExists", otraVez.r);
  await grabar(1, otra);
  const cierre = await eventos.get(1).cerrar(organiza, { batches: 1, absent: [] });
  anota(1, "cerrar", cierre.r);
  papeles.get(1).cerro = cierre.r;
  await grabar(5, otra);
  await nacido(4);
  await nacido(6);
  // El 7 va al final, con el margen más largo, para que la auditoría lo encuentre esperando. En sus bases anula el 4.
  const nota = { kind: "void", number: 4, reason: "La lista no tenía a todos", replacedBy: 7 };
  await abrir(7, { notas: [nota], margen: 600 });

  decir("Auditando");
  const auditar = (mas = {}) => S.auditBook({ organizer: organiza.id, series: SERIE, upTo: HASTA, look: S.mirarElLibro(red), signatureOf: S.firmaDeLaRonda, papersOf: async (n) => papeles.get(n) ?? null, ...mas });
  const informe = await auditar();
  const comoDio = Object.fromEntries(informe.numbers.map((n) => [n.number, [n.state, n.color]]));
  exigir(igual(comoDio, ESPERADO), `la auditoría dijo ${JSON.stringify(comoDio)}`);
  exigir(igual(informe.holes, [2]), `los huecos son ${informe.holes}`);
  const cuatro = informe.numbers[3];
  exigir(cuatro.void?.by === 7 && cuatro.void.afterItsNumber && cuatro.void.replacedBy === 7, "el 4 tenía que figurar anulado por el 7, después de su número");
  exigir(informe.numbers[0].absences === "none", "del 1 tenía que verse que cerró sin ausencias");
  exigir(cuatro.result?.outcome?.assigned.length === 13, "del 4 tenían que salir las trece personas con su sala");

  // Los avisos de cada número cuentan lo mismo que su estado: es lo que queda cuando la red borra el evento.
  const mirar = S.mirarElLibro(red);
  for (const { id, number } of informe.numbers.filter((n) => n.used)) {
    await hastaQue(`que los avisos del ${number} digan lo mismo que su estado`, async () => {
      const [{ event }, { avisos }] = [await mirar(id), await S.leerAvisos(red, S.deUnEvento(id), { desde: eventos.get(number).primerBloque })];
      return event !== null && isDeepStrictEqual(S.delHistorial(avisos), event);
    }, { tope: 60_000 });
  }

  // Lo que la auditoría calculó del 4 es lo que graba el contrato cuando alguien se lo pide.
  await grabar(4, otra);
  exigir(igual(tandaDe(4).selected, cuatro.result.selected), "lo que grabó el contrato no es lo que había calculado la auditoría");
  const despues = await auditar();
  exigir(despues.numbers[3].state === "drawn-not-closed" && despues.numbers[3].void?.by === 7, "grabado después, el 4 tenía que seguir anulado");

  let miradas = 0;
  const cortada = await auditar({ atOnce: 1, look: async (id) => (++miradas > 4 ? Promise.reject(new Error("red cortada")) : S.mirarElLibro(red)(id)) });
  exigir(igual(cortada.numbers.map((n) => n.state), [...informe.numbers.slice(0, 3).map((n) => n.state), "drawn-not-closed", "unknown", "unknown", "unknown", "unknown"]), "con la red cortada, los que faltaban tenían que quedar sin saber");

  // La carpeta del 1, sin red, y su comprobante.
  const uno = papeles.get(1);
  const carpeta = S.recount({ bases: uno.bases, lines: uno.lines, opening: { organizer: organiza.id, key: S.bookKey(SERIE, 1), ...uno.args }, claimedSealedAt: BigInt(uno.abrio.hora), signature: firmas.get(1) });
  exigir(carpeta.says === "adds-up" && igual(carpeta.outcome, informe.numbers[0].result.outcome), "la carpeta del 1 no da lo mismo que la red");
  const comprobante = await elComprobante({ S, cadena, red, codigo, organiza, uno, firma: firmas.get(1), evento: eventos.get(1) });

  let cerroCualquiera = null;
  if (mediaHora) {
    const desde = Number(S.anyoneClosesAt(papeles.get(5).args.endsAt, tandaDe(5).round));
    const temprano = await eventos.get(5).cerrar(otra, { batches: 1, absent: [] }, { falla: "NotOperator" });
    anota(5, "otra cuenta la cierra antes de tiempo, y da NotOperator", temprano.r);
    exigir(Number(informe.numbers[4].anyoneClosesAt) === desde, "la auditoría dijo otra hora de cierre");
    decir(`Esperando hasta que lo pueda cerrar cualquiera (${new Date(desde * 1000).toISOString()})`);
    await dormir(Math.max(0, desde * 1000 - Date.now()));
    await hastaQue("un bloque posterior a esa hora", async () => (await cadena.ultimo()).hora >= desde, { tope: 120_000 });
    const r = await eventos.get(5).cerrar(otra, { batches: 1, absent: [] });
    anota(5, "la cierra otra cuenta, a la media hora", r.r);
    cerroCualquiera = r.r.hora - desde;
    const fin = await auditar();
    exigir(igual(comoDioDe(fin, 5), ["drawn-once", "green"]), "cerrado por otra cuenta, el 5 tenía que dar verde");
  }

  const nombres = (n) => n.result?.outcome?.assigned.map((a) => (a.to === null ? a.person : `${a.person} en ${a.to}`)).join(", ") ?? "";
  return {
    organiza: organiza.id,
    contrato: red.contractId,
    pasos,
    costos,
    informe,
    comprobante,
    cerroCualquiera,
    texto: [
      `Contrato \`${red.contractId}\`, cuenta \`${organiza.id}\`, serie «${SERIE}».`,
      "| Número | Estado | Color | Quiénes salieron |\n|---|---|---|---|\n" + informe.numbers.map((n) => `| ${n.number} | ${n.state}${n.void ? `, anulado por el ${n.void.by}` : ""} | ${n.color} | ${nombres(n)} |`).join("\n"),
      "| Número | Qué | Bloque | Transacción |\n|---|---|---|---|\n" + pasos.map((p) => `| ${p.numero} | ${p.que} | ${p.bloque} | \`${p.hash}\` |`).join("\n"),
      `El comprobante del 1 da **${comprobante.color}** (${comprobante.avisos.join(", ")}). ${cerroCualquiera === null ? "" : `El 5 lo cerró otra cuenta, ${cerroCualquiera} segundos después de que se pudo.`}`,
    ].join("\n\n"),
  };
}
const comoDioDe = (informe, n) => [informe.numbers[n - 1].state, informe.numbers[n - 1].color];

/** El comprobante de un número, armado con sus transacciones y revisado contra la red. */
async function elComprobante({ S, cadena, red, codigo, organiza, uno, firma, evento }) {
  const transaccion = async ({ hash, bloque, hora }) => {
    const { resultXdr, resultMetaXdr, envelopeXdr } = await cadena.rpc("getTransaction", { hash });
    return { hash, bloque, hora: BigInt(hora), sobre: envelopeXdr, resultado: S.resultadoDeLaRed(resultXdr, resultMetaXdr).resultado };
  };
  const [apertura, cierre] = await deA(2, [uno.abrio, uno.cerro], transaccion);
  const recibo = { red: red.red, contrato: red.contractId, wasm: codigo, organiza: organiza.id, clave: evento.clave, sala: evento.sala, lista: uno.lines, apertura, tandas: [{ sello: null, firma, etiquetas: S.ORDER_LABELS, sal: null }], cierre };
  const enlace = await S.encodeFragment(S.escribirRecibo(recibo));
  const testigos = await testigosDe({ S, cadena, red, wasm: codigo, id: evento.id, hashes: [apertura.hash, cierre.hash], desde: evento.primerBloque });
  const { bueno } = await revisar({ S, enlace, testigos, cambios: {} });
  exigir(bueno.problemas.length === 0 && bueno.faltas.length === 0, `el comprobante del 1 da ${bueno.color}: ${JSON.stringify([...bueno.problemas, ...bueno.faltas].map((p) => p.tipo))}`);
  return { color: bueno.color, avisos: [...new Set(bueno.avisos.map((a) => a.tipo))], letras: enlace.length };
}
