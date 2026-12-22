/**
 * Lo que sale mal en la vida real, cada cosa con su noche corta y con la hora de verdad. Un caso termina siempre igual que una noche:
 * se lee el evento de la red y se rehace con las otras dos cuentas (comprobar.mjs).
 */
import { randomBytes } from "node:crypto";
import { authorizeEntry } from "@stellar/stellar-sdk";
import { comprobarEvento } from "./comprobar.mjs";
import { Evento, Rojo, elError, nombreDelError } from "./evento.mjs";
import { deA, hastaQue, primerRenglon } from "./util.mjs";

const hex = (b) => Buffer.from(b).toString("hex");
const CEROS = "00".repeat(32);
const personas = (n) => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);
const exigir = (bien, que) => {
  if (!bien) throw new Rojo(que);
};

/** Una noche corta: su evento, sus cuentas y cómo se piden las cosas. */
class NocheCorta {
  constructor(ctx, nombre, cuentas) {
    const { cadena, numeros, drand } = ctx;
    const [organizadora, aparato, ajena, paga] = cuentas;
    Object.assign(this, { cadena, S: cadena.S, drand, organizadora, aparato, ajena, paga, lista: [], sales: new Map(), premio: 1 });
    this.evento = new Evento({ cadena, nombre, organizadora, clave: hex(randomBytes(32)), personas: 12, anotar: numeros.anotar });
  }

  async hora() {
    return (await this.cadena.ultimo()).hora;
  }

  /** Lo que pide una tanda, con su programa numerado y la hora límite a cuatro minutos. */
  async tanda({ llegan = [], sal = null, vence = 240, ...cambia } = {}) {
    const { S } = this;
    const { prizes = 1 } = cambia;
    const etiquetas = Array.from({ length: prizes }, (_, i) => S.numberedLabel(this.premio + i, `Premio ${this.premio + i}`));
    this.premio += prizes;
    const huella = !llegan.length ? CEROS : hex(sal ? S.arrivalsHash(llegan, sal) : S.listHash(llegan));
    const base = { addCount: llegan.length, addHash: huella, retire: [], absent: [], prizes, alternates: 0, pool: "remaining", when: { now: 30 }, program: hex(S.programHash(etiquetas)), meta: "", prevSignature: null };
    return { ...base, ...cambia, validUntil: BigInt((await this.hora()) + vence) };
  }

  /** Abre con la tanda 1 adentro, como la aplicación. */
  async abrir(cambia = {}, opciones = {}) {
    this.lista = personas(12);
    const { validUntil, prevSignature: _, ...first } = await this.tanda({ llegan: this.lista, ...cambia });
    return this.evento.abrir({ ...(await this.setup()), first, validUntil }, opciones);
  }
  async setup() {
    return { devices: [this.aparato.id], flags: 0, maxBatches: 0, notBefore: 0n, endsAt: BigInt((await this.hora()) + 43_200), tailDays: 1, listLock: null, terms: CEROS, meta: "Ensayo" };
  }

  /** Espera a que nazca el número de una tanda y a que un bloque ya sea posterior. Devuelve su firma. */
  async numero(tanda) {
    const ronda = this.evento.referencia.batches[tanda - 1].round;
    const firma = await this.drand.firma(ronda);
    await hastaQue(`un bloque posterior a la ronda ${ronda}`, async () => (await this.hora()) >= Number(this.S.roundTimeOf(ronda)));
    return firma;
  }
  async grabar(tanda) {
    const firma = await this.numero(tanda);
    await this.evento.grabar(this.paga, tanda, firma);
    return firma;
  }
  cerrar(absent = [], quien = this.organizadora, opciones = {}) {
    return this.evento.cerrar(quien, { batches: this.evento.referencia.batches.length, absent }, opciones);
  }

  /** El evento en el estado de la red. */
  async estado() {
    const { cadena, S } = this;
    return S.leerEvento({ red: "testnet", contractId: cadena.contrato, passphrase: cadena.passphrase, rpc: S.crearRpcRed("testnet", [cadena.rpcUrl]) }, this.evento.id);
  }

  /** Simula un pedido que hoy pasa y lo deja firmado, sin mandarlo. */
  async firmado(quien, args) {
    const { cadena, evento } = this;
    const llamada = { metodo: "seal", id: evento.id, args: { by: quien.id, ...args } };
    const s = await cadena.simular(quien, cadena.operacion(llamada));
    exigir(s.ok, `el pedido tenía que simular bien y da ${s.ok ? "" : nombreDelError(this.S, s.error)}`);
    const datos = cadena.conAire(s.datos, s.comision);
    return { llamada, quien, ...cadena.firmar(quien, [cadena.operacion(llamada, s.auth)], { datos }) };
  }

  /** Uno que entró y falló en la red: el error, el mismo que da la referencia a esa hora. */
  fallo(r, llamada, error) {
    exigir(!r.ok, `tenía que fallar con ${error} y entró en el bloque ${r.bloque}`);
    exigir(elError(this.S, r) === error, `tenía que fallar con ${error} y da ${elError(this.S, r)}`);
    const suya = this.evento.enLaReferencia(llamada, r.hora, null);
    exigir(!suya.ok && suya.error === error, `la red da ${error} y la referencia ${suya.ok ? "que pasa" : suya.error}`);
    this.evento.fallaron++;
  }

  async terminar(demas = {}) {
    const { evento } = this;
    const { problemas, elegidos } = await comprobarEvento({ cadena: this.cadena, id: evento.id, lista: this.lista, sales: this.sales, desde: evento.primerBloque, tandas: evento.referencia.batches.length, ...demas });
    exigir(!problemas.length, problemas.slice(0, 3).join(". "));
    return elegidos;
  }
}

const CASOS = {
  "el mismo pedido mandado dos veces": async (n) => {
    const { cadena, S, evento, organizadora, paga } = n;
    await n.abrir();
    await n.grabar(1);
    // Firma quien organiza y paga otra cuenta: el permiso va aparte de la transacción, y es lo que alguien podría mandar de nuevo.
    const llamada = { metodo: "seal", id: evento.id, args: { by: organizadora.id, batch: 2, ...(await n.tanda()) } };
    const permisoDe = async () => {
      const s = await cadena.simular(paga, cadena.operacion(llamada));
      const [sinFirma] = s.ok ? s.auth : cadena.permisoSuelto(llamada, organizadora);
      return authorizeEntry(sinFirma, organizadora.par, (await cadena.ultimo()).bloque + 120, cadena.passphrase);
    };
    const permiso = await permisoDe();
    const s = await cadena.simular(paga, cadena.operacion(llamada, [permiso]));
    exigir(s.ok, `el pedido con su permiso tenía que simular bien: ${s.ok ? "" : primerRenglon(s.error)}`);
    const datos = cadena.conAire(s.datos, s.comision);
    const primero = await cadena.mandar(paga, [cadena.operacion(llamada, [permiso])], { datos });
    exigir(primero.ok, `el primer pedido tenía que entrar y da ${elError(S, primero)}`);
    evento.paso("el pedido con permiso aparte", llamada, primero);

    // La misma transacción otra vez: la red no la vuelve a tomar, y lo que se sabe de ella es que ya entró.
    const otra = await cadena.rpc("sendTransaction", { transaction: primero.sobre });
    exigir(otra.status !== "PENDING", `reenviar la misma transacción dio ${otra.status}`);
    // El mismo permiso en otra transacción: lo corta la red, sin llegar al contrato (§9.7).
    const repetido = await cadena.simular(paga, cadena.operacion(llamada, [permiso]));
    exigir(!repetido.ok && nombreDelError(S, repetido.error) === "AutorizacionRepetida", `simular el mismo permiso dio ${repetido.ok ? "que pasa" : nombreDelError(S, repetido.error)}`);
    const segundo = await cadena.mandar(paga, [cadena.operacion(llamada, [permiso])], { datos });
    exigir(!segundo.ok && elError(S, segundo) === "AutorizacionRepetida", `el mismo permiso en un bloque dio ${elError(S, segundo)}`);
    // Lo mismo firmado de nuevo: contesta el contrato.
    const nuevo = await permisoDe();
    const tercero = await cadena.aLaFuerza(paga, llamada, { id: evento.id, tandas: 3, auth: [nuevo], firmante: organizadora });
    n.fallo(tercero, llamada, "WrongBatch");
    exigir((await n.estado()).evento.batches === 2, "tenía que haber dos tandas");
    await n.grabar(2);
    await n.cerrar();
    await n.terminar();
    return "entró uno solo. El mismo permiso da Error(Auth, ExistingValue), y firmado de nuevo, WrongBatch";
  },

  "dos aparatos sellando la misma tanda a la vez": async (n) => {
    const { cadena, evento, organizadora, aparato } = n;
    await n.abrir();
    await n.grabar(1);
    const dos = await Promise.all([organizadora, aparato].map(async (quien) => n.firmado(quien, { batch: 2, ...(await n.tanda()) })));
    const fueron = await Promise.all(dos.map(async (d) => ({ ...d, r: await cadena.mandarFirmada(d) })));
    fueron.sort((a, b) => a.r.bloque - b.r.bloque || a.r.orden - b.r.orden);
    exigir(fueron.filter((f) => f.r.ok).length === 1, "tenía que entrar uno y solo uno");
    const [primero, segundo] = fueron;
    exigir(primero.r.ok, "tenía que ganar el primero que entró");
    evento.paso("el que llegó primero", primero.llamada, primero.r);
    n.fallo(segundo.r, segundo.llamada, "WrongBatch");
    await n.grabar(2);
    await n.cerrar([], aparato);
    await n.terminar();
    return `entró uno, y al otro le contestó WrongBatch${primero.r.bloque === segundo.r.bloque ? ", los dos en el mismo bloque" : ", un bloque después"}`;
  },

  "la respuesta que se pierde después de mandar": async (n) => {
    const { cadena, evento, organizadora } = n;
    await n.abrir();
    await n.grabar(1);
    const pedido = await n.firmado(organizadora, { batch: 2, ...(await n.tanda()) });
    // Se manda y no se escucha nada: lo que se sabe después sale de leer el evento, como dice §9.7.
    cadena.rpc("sendTransaction", { transaction: pedido.sobre }).catch(() => {});
    const estado = await hastaQue("que el evento tuviera la tanda 2", async () => {
      const e = await n.estado();
      return e.evento?.batches === 2 ? e : null;
    });
    exigir(estado.tandas[1].round !== undefined, "la tanda 2 no trae su ronda");
    evento.paso("el sello recuperado", pedido.llamada, await cadena.esperar(pedido.hash));
    const otra = await cadena.rpc("sendTransaction", { transaction: pedido.sobre });
    exigir(otra.status !== "PENDING", `reenviar el mismo pedido dio ${otra.status}`);
    organizadora.secuencia = await cadena.secuenciaDe(organizadora.id);
    const { by: _, ...mismos } = pedido.llamada.args;
    await evento.sellar(organizadora, mismos, { falla: "WrongBatch" });
    exigir((await n.estado()).evento.batches === 2, "reenviar no podía sumar una tanda");
    await n.grabar(2);
    await n.cerrar();
    await n.terminar();
    return "se supo leyendo el evento, y mandarlo otra vez no sumó nada";
  },

  "el pedido que vence antes de entrar": async (n) => {
    const { cadena, organizadora } = n;
    await n.abrir();
    await n.grabar(1);
    const pedido = await n.firmado(organizadora, { batch: 2, ...(await n.tanda({ vence: 8 })) });
    await hastaQue("que venciera el pedido", async () => (await n.hora()) > Number(pedido.llamada.args.validUntil));
    n.fallo(await cadena.mandarFirmada(pedido), pedido.llamada, "RequestExpired");
    exigir((await n.estado()).evento.batches === 1, "un pedido vencido no podía sellar");
    await n.evento.sellar(organizadora, { batch: 2, ...(await n.tanda()) });
    await n.grabar(2);
    await n.cerrar();
    await n.terminar();
    return "simuló bien, entró tarde y dio RequestExpired. Uno nuevo pasó";
  },

  "una cuenta que no está en el evento": async (n) => {
    const { ajena, evento } = n;
    await n.abrir();
    await n.grabar(1);
    await evento.sellar(ajena, { batch: 2, ...(await n.tanda()) }, { falla: "NotOperator" });
    await n.cerrar([], ajena, { falla: "NotOperator" });
    await n.cerrar();
    await n.terminar();
    return "ni sella ni cierra: NotOperator";
  },

  "grabar antes de tiempo, con otra firma y dos veces": async (n) => {
    const { S, evento, paga, drand } = n;
    await n.abrir({ prizes: 2, alternates: 1 });
    const ronda = evento.referencia.batches[0].round;
    const otra = await drand.firma(ronda - 40n);
    await evento.grabar(paga, 1, otra, { falla: "RoundNotReady" });
    const buena = await n.numero(1);
    await evento.grabar(paga, 1, otra, { falla: "InvalidSignature" });
    const con = (i, mascara) => Uint8Array.from(buena, (b, j) => (j === i ? b ^ mascara : b));
    // Un bit de la bandera de compresión: lo ve el contrato. Un bit de adentro: el punto ya no está en la curva, y puede cortar la red.
    await evento.grabar(paga, 1, con(0, 0x80), { falla: "InvalidSignature" });
    const cortada = await evento.grabar(paga, 1, con(47, 0x01), { falla: "InvalidSignature", rechazo: true });
    exigir((await n.estado()).tandas[0].selected === null, "una firma que no vale no podía grabar nada");
    await evento.grabar(paga, 1, buena);
    await evento.grabar(paga, 1, buena, { falla: "AlreadyDrawn" });
    exigir(S.checkSignature(ronda, buena).status === "valid", "la firma buena tenía que valer");
    await n.cerrar();
    await n.terminar();
    return `RoundNotReady, InvalidSignature con la firma de otra ronda y con la bandera cambiada, ${cortada.error} con un bit cambiado adentro, y AlreadyDrawn`;
  },

  "sellar apurado": async (n) => {
    const { evento, organizadora } = n;
    await n.abrir();
    await evento.sellar(organizadora, { batch: 2, ...(await n.tanda()) }, { falla: "PreviousRoundPending" });
    const firma = await n.numero(1);
    await evento.sellar(organizadora, { batch: 2, ...(await n.tanda()) }, { falla: "PreviousNotDrawn" });
    await evento.sellar(organizadora, { batch: 2, ...(await n.tanda({ prevSignature: Uint8Array.from(firma, (b, i) => (i === 0 ? b ^ 0x80 : b)) })) }, { falla: "InvalidSignature" });
    // Con la firma de la anterior, el mismo sello la graba.
    await evento.sellar(organizadora, { batch: 2, ...(await n.tanda({ prevSignature: firma })) });
    await n.grabar(2);
    await n.cerrar();
    await n.terminar();
    return "PreviousRoundPending antes del número y PreviousNotDrawn después. Con la firma, el sello graba la tanda anterior";
  },

  "cerrar con una tanda sin grabar, y sellar después": async (n) => {
    const { evento, organizadora } = n;
    await n.abrir({ prizes: 1, alternates: 1 });
    await n.cerrar([0], organizadora, { falla: "PreviousRoundPending" });
    const firma = await n.numero(1);
    await n.cerrar([0], organizadora, { falla: "PreviousNotDrawn" });
    await evento.cerrar(organizadora, { batches: 0, absent: [] }, { falla: "WrongBatch" });
    await n.cerrar();
    await evento.sellar(organizadora, { batch: 2, ...(await n.tanda()) }, { falla: "EventClosed" });
    await n.cerrar([], organizadora, { falla: "EventClosed" });
    // El resultado no se pierde: cualquiera lo graba después del cierre.
    await evento.grabar(n.paga, 1, firma);
    await n.terminar();
    return "cierra, no deja sellar más (EventClosed), y el resultado se graba igual";
  },

  "alguien que se fue, el suplente y la lista corregida": async (n) => {
    const { S, evento, organizadora } = n;
    await n.abrir({ prizes: 2, alternates: 2 });
    await n.grabar(1);
    const salieron = evento.referencia.batches[0].selected;
    // Quien ganó el primer premio no está. A alguien que sigue jugando le escribieron mal el nombre: sale su línea y llega la buena, con sal.
    const mal = Array.from({ length: 12 }, (_, i) => i).find((i) => !salieron.includes(i));
    const sal = S.newSalt();
    const llegan = ["Persona corregida", "Persona que llegó"];
    await evento.sellar(organizadora, { batch: 2, ...(await n.tanda({ llegan, sal, absent: [0], retire: [mal], prizes: 3, alternates: 1 })) });
    n.lista = [...n.lista, ...llegan];
    n.sales.set(2, sal);
    const [primera] = evento.referencia.results();
    exigir(primera.owners[0] === salieron[2] && primera.owners[1] === salieron[1], "el primer premio tenía que pasar al primer suplente");
    await n.grabar(2);
    const segunda = evento.referencia.batches[1].selected;
    exigir(![salieron[0], salieron[1], salieron[2], mal].some((x) => segunda.includes(x)), "salió alguien que ya no participaba");
    await n.cerrar([1]);
    await n.terminar();
    return "el premio pasó al suplente, y ni quien faltó ni la línea retirada volvieron a salir";
  },
};

/** Dos personas que abren en el mismo bloque: cada una con su número de sala. Se insiste hasta que caigan juntas. */
async function dosAperturas(ctx, cuentas) {
  const { cadena } = ctx;
  const { S } = cadena;
  for (let vuelta = 0; vuelta < 5; vuelta++) {
    const dos = [0, 1].map((i) => new NocheCorta(ctx, `dos aperturas, ${i + 1}`, cuentas.slice(vuelta * 8 + i * 4, vuelta * 8 + i * 4 + 4)));
    const pedidos = await Promise.all(
      dos.map(async (n) => {
        n.lista = personas(12);
        const { validUntil, prevSignature: _, ...first } = await n.tanda({ llegan: n.lista });
        const llamada = { metodo: "open", id: n.evento.id, args: { organizer: n.organizadora.id, key: n.evento.clave, ...(await n.setup()), first, validUntil } };
        const s = await cadena.simular(n.organizadora, cadena.operacion(llamada));
        exigir(s.ok, `la apertura tenía que simular bien: ${s.ok ? "" : nombreDelError(S, s.error)}`);
        return { n, llamada, ...cadena.firmar(n.organizadora, [cadena.operacion(llamada, s.auth)], { datos: cadena.conAire(s.datos, s.comision) }), quien: n.organizadora, simulada: S.leerAperturaHecha(s.valor).room };
      }),
    );
    const fueron = await Promise.all(pedidos.map(async (p) => ({ ...p, r: await cadena.mandarFirmada(p) })));
    for (const { n, llamada, r } of fueron) {
      exigir(r.ok, `las dos aperturas tenían que entrar y una da ${elError(S, r)}`);
      n.evento.paso("la apertura", llamada, r);
    }
    if (fueron[0].r.bloque !== fueron[1].r.bloque) continue;
    const salas = fueron.map((f) => f.n.evento.sala).sort((a, b) => (a < b ? -1 : 1));
    exigir(salas[0] !== salas[1], "las dos aperturas tienen el mismo número de sala");
    await deA(2, dos, async (n) => {
      await n.grabar(1);
      await n.cerrar();
      await n.terminar();
    });
    const misma = pedidos[0].simulada === pedidos[1].simulada;
    return `las dos entraron en el bloque ${fueron[0].r.bloque}, con las salas ${salas.join(" y ")}${misma ? ". La simulación les había mostrado el mismo número a las dos, por eso nunca se muestra ese" : ""}`;
  }
  throw new Rojo("en cinco intentos no cayeron en el mismo bloque");
}

/** Corre todos los casos a la vez. Devuelve uno por renglón: `{ nombre, dio, rojo }`. */
export async function correrCasos(ctx) {
  const { cadena, caja } = ctx;
  const nombres = Object.keys(CASOS);
  const cuentas = await cadena.crearCuentas(caja, nombres.length * 4 + 40, 100);
  const uno = async (nombre, hacer) => {
    try {
      const dio = await hacer();
      ctx.decir(`  ${nombre}: bien`);
      return { nombre, dio, rojo: null };
    } catch (e) {
      if (!(e instanceof Rojo) && process.env.ENSAYO_TRAZA) console.error(e);
      return { nombre, dio: null, rojo: primerRenglon(e) };
    }
  };
  return Promise.all([
    ...nombres.map((nombre, i) => uno(nombre, () => CASOS[nombre](new NocheCorta(ctx, nombre, cuentas.slice(i * 4, i * 4 + 4))))),
    uno("dos personas que abren en el mismo bloque", () => dosAperturas(ctx, cuentas.slice(nombres.length * 4))),
  ]);
}
export const CUANTOS_CASOS = Object.keys(CASOS).length + 1;
