/**
 * Una noche entera en la red de prueba, jugada con la aplicación (src/evento-v3): es ella la que arma, manda, espera y anota cada
 * llamada, por los servidores públicos y con los números de drand de verdad.
 *
 * Al lado va un espejo, el `Evento` del ensayo en la red propia: con los argumentos que quedaron en el sobre de cada transacción hace la
 * misma llamada a la referencia, a la hora de su bloque, y las dos tienen que contestar lo mismo. También es el que manda lo que tiene
 * que fallar: la aplicación no lo mandaría.
 */
import { randomBytes } from "node:crypto";
import { TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { leerArgumentos, llamadaDelSobre } from "../ensayo-v3/comprobar.mjs";
import { Evento, Rojo } from "../ensayo-v3/evento.mjs";
import { comoTexto, dormir, hastaQue, primerRenglon } from "../ensayo-v3/util.mjs";

export const exigir = (bien, que) => {
  if (!bien) throw new Rojo(que);
};
/**
 * La gente de una corrida, con su marca en cada nombre. La huella de la primera tanda sale solo de la lista: con los mismos nombres en
 * todas, la página que comprueba diría de cada noche que su lista ya se usó en otro evento, y tendría razón.
 */
export function gente(marca = randomBytes(4).toString("hex")) {
  return (desde, hasta) => Array.from({ length: hasta - desde + 1 }, (_, i) => `Persona ${desde + i} n${marca}`);
}

/** Quién firma, como lo pide la aplicación. */
export const firmanteDe = (S, cuenta) =>
  S.evento.firmanteDe({
    kind: "guest",
    label: "Cuenta de la noche",
    address: cuenta.id,
    signTransaction: async (sobre, { networkPassphrase }) => {
      const t = TransactionBuilder.fromXDR(sobre, networkPassphrase);
      t.sign(cuenta.par);
      return { signedTxXdr: t.toXDR() };
    },
  });

/** Un guardado como el del navegador, en la memoria. `alGuardar` recibe cada escritura. */
export function almacen(alGuardar = () => {}) {
  const datos = new Map();
  return {
    get length() {
      return datos.size;
    },
    key: (i) => [...datos.keys()][i] ?? null,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => {
      datos.set(k, v);
      alGuardar(k, v);
    },
    removeItem: (k) => void datos.delete(k),
  };
}

export class Noche {
  /** `cuentas`: quien organiza, su aparato, una ajena y una que solo graba. */
  constructor({ S, cadena, red, numeros, decir, cuentas, alGuardar }) {
    const { evento: app } = S;
    const [organizadora, aparato, ajena, graba] = cuentas;
    Object.assign(this, { S, app, cadena, red, decir, organizadora, aparato, ajena, graba });
    this.guardado = almacen(alGuardar);
    this.personas = gente();
    this.cuadro = this.personas(1, 60);
    const programa = app.programaDe(["Parlante", "Mochila", "Taza", "Gorra", "Cuaderno", "Llavero"], "es");
    const nuevo = app.nuevoEvento({ red: red.red, cuenta: organizadora.id, contrato: red.contractId, ahora: Date.now(), aparatos: [aparato.id], programa });
    this.cuaderno = this.copia(nuevo);
    this.espejo = new Evento({ cadena, nombre: "la noche", organizadora, clave: nuevo.clave, personas: 72, anotar: numeros.anotar });
    this.pasos = [];
    this.rechazos = [];
    this.avisados = [];
  }

  get evento() {
    return this.cuaderno.evento;
  }
  /** Un cuaderno aparte, con su propio guardado: otro aparato con lo que se sabía hasta ese momento. */
  copia(e, guardado = this.guardado) {
    return new this.app.Cuaderno(e, (x) => this.app.guardarEvento(x, guardado));
  }
  medios(cuenta) {
    return { red: this.red, quien: firmanteDe(this.S, cuenta) };
  }

  /** Pasa al evento lo que dice el cuadro de la lista, como al escribir. */
  async escribir(cuadro) {
    this.cuadro = cuadro;
    const r = await this.cuaderno.cambiar((e) => this.app.leerCuadro(e, cuadro.join("\n")).evento);
    exigir(r.ok, `no se pudo guardar la lista: ${r.motivo}`);
  }

  plan(pide) {
    const r = this.app.planDeLaTanda(this.evento, { ...pide, huellaDeLosQueLlegan: this.app.huellaDeLosQueLlegan(this.evento) });
    exigir(r.ok, `el plan no sale: ${r.freno}`);
    return r.plan;
  }

  /** La aplicación hizo algo y entró: se le hace al espejo y se anota. */
  async anotar(que, transaccion, tardo) {
    const { S, cadena, espejo } = this;
    const r = await cadena.esperar(transaccion.hash);
    exigir(r.ok, `${que}: la aplicación dice que entró y la red da ${r.resultado}`);
    const { contrato, metodo, args } = llamadaDelSobre(r.cruda.envelopeXdr, cadena.passphrase);
    exigir(S.leer("cuenta", contrato) === cadena.contrato, `${que}: llamó a otro contrato`);
    const { da } = espejo.paso(que, { metodo, id: espejo.id, args: leerArgumentos(S, metodo, args) }, { ...r, tardo });
    this.pasos.push({ que, metodo, hash: r.hash, bloque: r.bloque, hora: r.hora, tardo });
    this.decir(`  ${que}: bloque ${r.bloque}, ${(tardo / 1000).toFixed(1)} s, ${r.hash}`);
    return da;
  }

  /** Corre algo de la aplicación con su reloj, y exige que haya entrado. */
  async hacer(que, hacer) {
    const empezo = Date.now();
    const fin = await hacer();
    exigir(fin.estado === "entro", `${que}: la aplicación contestó ${fin.estado} ${fin.motivo ?? ""} ${fin.error ? primerRenglon(fin.error) : ""}`);
    exigir(fin.guardado, `${que}: entró y no quedó guardado`);
    if (fin.transaccion) await this.anotar(que, fin.transaccion, Date.now() - empezo);
    return fin;
  }

  sellar(que, pide, quien = this.organizadora) {
    return this.hacer(que, () => this.app.sellarTanda(this.cuaderno, this.plan(pide), this.medios(quien)));
  }

  /** Espera el número de una tanda y lo anota, como la pantalla: la firma se comprueba acá antes de creerle. */
  async numero(tanda) {
    const { S, app } = this;
    const ronda = Number(this.evento.tandas[tanda - 1].ronda);
    const falta = Number(S.roundTimeOf(BigInt(ronda))) * 1000 - Date.now();
    if (falta > 0) await dormir(falta);
    const { signature } = await S.fetchRound(ronda);
    exigir(S.verifyRound(ronda, signature), `la firma que dio drand de la ronda ${ronda} no vale`);
    const semilla = Buffer.from(S.randomnessOf(signature)).toString("hex");
    const r = await this.cuaderno.cambiar((e) => app.salioElNumero(e, tanda, semilla, signature));
    exigir(r.ok, `no se pudo guardar el número de la tanda ${tanda}`);
    this.decir(`  Tanda ${tanda}, ronda ${ronda}: salieron las líneas ${this.evento.tandas[tanda - 1].elegidas.join(", ")}`);
    return signature;
  }

  async grabar(que, tanda, quien) {
    const fin = await this.hacer(que, () => this.app.grabarTanda(this.cuaderno, tanda, this.medios(quien), { conToque: true }));
    exigir(comoTexto(fin.elegidas) === comoTexto(this.evento.tandas[tanda - 1].elegidas), `la tanda ${tanda}: la red eligió ${fin.elegidas} y la aplicación ${this.evento.tandas[tanda - 1].elegidas}`);
  }

  /** Los argumentos de un sello con el plan de la aplicación, a la hora de ahora. */
  async argumentos(plan, prevSignature = null) {
    return { batch: plan.tanda, ...plan.sello, validUntil: BigInt((await this.cadena.ultimo()).hora + 240), prevSignature };
  }

  /**
   * Algo que tiene que fallar: la simulación da ese error, la transacción mandada igual entra en un bloque y falla con el mismo, y lo que
   * la red guarda del evento queda igual, byte por byte.
   */
  async rechaza(que, cuenta, metodo, args, falla) {
    const { cadena, espejo } = this;
    const tandas = this.evento.tandas.length + 1;
    const antes = await cadena.guardadoDe(espejo.id, tandas);
    exigir(antes.length > 0, `${que}: el evento no está en la red`);
    // La cuenta también la usa la aplicación, que lee su secuencia de la red.
    cuenta.secuencia = await cadena.secuenciaDe(cuenta.id);
    const { r, error } = await espejo.llamar(cuenta, metodo, args, { falla, tandas });
    const despues = await cadena.guardadoDe(espejo.id, tandas, r.bloque);
    exigir(comoTexto(antes) === comoTexto(despues), `${que}: falló con ${error} y el evento cambió`);
    this.rechazos.push({ que, error, hash: r.hash, bloque: r.bloque });
    this.decir(`  ${que}: ${error}, y nada cambió. ${r.hash}`);
  }

  /** Lo mismo pedido a la aplicación: se da cuenta sola, no manda nada, y dice por qué. */
  async laAplicacionDice(que, cuaderno, plan, quien, espera) {
    const antes = await this.cadena.secuenciaDe(quien.id);
    const fin = await this.app.sellarTanda(cuaderno, plan, this.medios(quien));
    const dijo = [fin.estado, fin.motivo, fin.error ? this.S.errorV3(fin.error) : null].filter(Boolean).join(" ");
    exigir(dijo === espera, `${que}: la aplicación tenía que contestar ${espera} y contestó ${dijo} ${fin.error ? primerRenglon(fin.error) : ""}`);
    exigir((await this.cadena.secuenciaDe(quien.id)) === antes, `${que}: la aplicación mandó una transacción`);
    this.avisados.push({ que, dijo });
    this.decir(`  La aplicación, ${que}: ${dijo}, sin mandar nada`);
  }
}

/**
 * La noche: 60 personas al abrir, 8 que llegan antes de la segunda tanda y 4 antes de la tercera. La 1 es de un premio, con una ausencia
 * y su suplente. La 2, de tres premios. La 3, del premio mayor, sin suplentes, y la sella el aparato. En el medio va todo lo que tiene
 * que fallar.
 */
export async function jugar(n) {
  const { S, organizadora, aparato, ajena, graba, cadena, personas } = n;

  await n.escribir(personas(1, 60));
  // Con un minuto de margen hay lugar para probar que no se graba antes de tiempo.
  await n.sellar("Abrir con la tanda 1", { premios: [5], margen: 60 });
  const vieja = await S.fetchRound(Number(n.evento.tandas[0].ronda) - 100);
  await n.rechaza("Grabar antes de la ronda", graba, "draw", { batch: 1, signature: S.uncompressG1(Uint8Array.from(Buffer.from(vieja.signature, "hex"))) }, "RoundNotReady");
  const buena = S.uncompressG1(Uint8Array.from(Buffer.from(await n.numero(1), "hex")));
  await hastaQue("un bloque posterior a la ronda de la tanda 1", async () => (await cadena.ultimo()).hora >= Number(S.roundTimeOf(BigInt(n.evento.tandas[0].ronda))));
  await n.rechaza("Grabar con la firma de otra ronda", graba, "draw", { batch: 1, signature: S.uncompressG1(Uint8Array.from(Buffer.from(vieja.signature, "hex"))) }, "InvalidSignature");
  await n.rechaza("Grabar con un bit de la firma cambiado", graba, "draw", { batch: 1, signature: buena.map((b, i) => (i === 0 ? b ^ 0x80 : b)) }, "InvalidSignature");
  await n.grabar("Grabar la tanda 1", 1, organizadora);

  // Quien salió no está, y el premio pasa a su suplente.
  const falto = n.evento.tandas[0].elegidas[0];
  const r = await n.cuaderno.cambiar((e) => n.app.noEsta(e, 0));
  exigir(r.ok, "no se pudo tocar No está");
  const suplente = n.evento.tandas[0].elegidas[1];
  exigir(n.app.resultadoDe(n.evento, 1).duenos[0] === suplente, "el premio tenía que pasar al suplente");

  // Llegan 8, y alguien que no salió se fue: su línea se retira.
  const seFue = n.evento.lista.findIndex((_, i) => i !== falto && i !== suplente);
  await n.escribir([...n.cuadro.filter((nombre) => nombre !== n.evento.lista[seFue].nombre), ...personas(61, 68)]);
  const plan2 = n.plan({ premios: [2, 3, 4] });
  exigir(plan2.ausencias.join() === "0" && plan2.retiran.map((x) => x.linea).join() === String(seFue) && plan2.suman.length === 8, "el plan de la tanda 2 no lleva la ausencia, el retiro y quienes llegaron");
  const deAntes = n.copia(n.evento, almacenCon(n));
  await n.rechaza("Sellar el evento de otra cuenta", ajena, "seal", { by: ajena.id, ...(await n.argumentos(plan2)) }, "NotOperator");
  await n.rechaza("Cerrar el evento de otra cuenta", ajena, "close", { by: ajena.id, openedAt: n.espejo.abiertoA, batches: 1, absent: [] }, "NotOperator");
  await n.laAplicacionDice("con la cuenta de otra persona", deAntes, plan2, ajena, "no-entro sin-permiso");

  await n.sellar("Sellar la tanda 2, de tres premios", { premios: [2, 3, 4] });
  await n.rechaza("Sellar otra vez la tanda 2", organizadora, "seal", { by: organizadora.id, ...(await n.argumentos(plan2)) }, "WrongBatch");
  await n.laAplicacionDice("en otro aparato que no vio la tanda 2", deAntes, plan2, aparato, "otro-aparato");
  await n.numero(2);

  // La tanda 2 la graba el sello de la 3, con la firma que lleva. La sella el otro aparato de quien organiza.
  await n.escribir([...n.cuadro, ...personas(69, 72)]);
  await n.sellar("Sellar la tanda 3 y grabar la 2", { premios: [1] }, aparato);
  exigir(n.evento.tandas[1].grabada && n.evento.tandas[2].suplentes === 0, "la tanda 2 tenía que quedar grabada, y el premio mayor va sin suplentes");
  await n.numero(3);
  await n.grabar("Grabar la tanda 3 con una cuenta cualquiera", 3, graba);

  const plan4 = n.plan({ premios: [6] });
  const sinCerrar = n.copia(n.evento, almacenCon(n));
  await n.hacer("Cerrar", () => n.app.cerrarEvento(n.cuaderno, n.medios(organizadora)));
  await n.rechaza("Sellar después de cerrar", organizadora, "seal", { by: organizadora.id, ...(await n.argumentos(plan4)) }, "EventClosed");
  await n.rechaza("Cerrar otra vez", organizadora, "close", { by: organizadora.id, openedAt: n.espejo.abiertoA, batches: 3, absent: [] }, "EventClosed");
  await n.laAplicacionDice("en otro aparato que no vio el cierre", sinCerrar, plan4, aparato, "no-entro rechazado EventClosed");
}

/** Un guardado aparte con el evento como está ahora: el de otro aparato. */
function almacenCon(n) {
  const otro = almacen();
  otro.setItem(n.app.claveGuardada(n.evento), JSON.stringify(n.evento));
  return otro;
}

/**
 * Una clave durable: se abre con ella, se juega y se cierra, y después no se vuelve a abrir. La aplicación siempre usa la común, así que
 * esto lo manda el espejo, con los argumentos de una apertura de la aplicación.
 */
export async function claveDurable({ S, cadena, red, numeros, decir, cuentas: [organizadora, graba] }) {
  const DURABLE = 2;
  const { evento: app } = S;
  const lista = gente()(1, 20);
  const clave = randomBytes(32).toString("hex");
  const e = new Evento({ cadena, nombre: "la clave durable", organizadora, clave, durable: true, personas: lista.length, anotar: numeros.anotar });
  const comun = app.leerCuadro(app.nuevoEvento({ red: red.red, cuenta: organizadora.id, contrato: red.contractId, ahora: Date.now(), programa: app.programaDe(["Taza"], "es"), clave }), lista.join("\n")).evento;
  const pedido = async () => {
    const { hora } = await cadena.ultimo();
    const { plan } = app.planDeLaTanda(comun, { premios: [1], huellaDeLosQueLlegan: app.huellaDeLosQueLlegan(comun) });
    const { organizer: _o, key: _k, ...setup } = app.planDeApertura(comun, hora);
    return { ...setup, flags: DURABLE, first: plan.sello, validUntil: BigInt(hora + 240) };
  };
  const usada = async () => S.leer("siNo", (await cadena.leer(graba, "durable_key_used", [S.escribir("huella", e.id)])).valor);

  exigir(!(await usada()), "la clave figura como usada antes de abrir");
  const abrio = await e.abrir(await pedido());
  const { round } = e.referencia.batches[0];
  const falta = Number(S.roundTimeOf(round)) * 1000 - Date.now();
  if (falta > 0) await dormir(falta);
  const { signature } = await S.fetchRound(Number(round));
  await hastaQue("un bloque posterior a la ronda", async () => (await cadena.ultimo()).hora >= Number(S.roundTimeOf(round)));
  await e.grabar(graba, 1, S.uncompressG1(Uint8Array.from(Buffer.from(signature, "hex"))));
  const cerro = await e.cerrar(organizadora, { batches: 1, absent: [] });
  exigir(await usada(), "la clave tenía que quedar usada");
  const antes = await cadena.guardadoDe(e.id, 1);
  const otra = await e.abrir(await pedido(), { falla: "EventExists" });
  exigir(comoTexto(antes) === comoTexto(await cadena.guardadoDe(e.id, 1, otra.r.bloque)), "abrir otra vez cambió algo");
  // De lo que guarda el evento, la marca es lo único persistente.
  const persistentes = antes.filter((x) => xdr.LedgerKey.fromXdr(x.llave, "base64").contractData.durability === xdr.ContractDataDurability.persistent);
  exigir(persistentes.length === 1, `el evento tenía que tener una sola entrada persistente y tiene ${persistentes.length}`);
  const vence = persistentes[0].viveHasta;
  decir(`  La clave durable: abrir otra vez da ${otra.error}. ${otra.r.hash}`);
  return { e, lista, id: e.id, abrio: abrio.r.hash, cerro: cerro.r.hash, otra: otra.r.hash, error: otra.error, vence };
}

/**
 * Más tandas a pedido, cada una en su bloque, para mirar la hora que lee el contrato: los bloques de hoy pueden cerrar todos con los mismos
 * milisegundos, y redondear daría otra ronda en uno de cada tres. Corta apenas hay `quiere` que lo muestren, o al llegar a `tope`.
 */
export async function muestrasDeLaHora({ S, cadena, red, numeros, decir, cuenta, filasDe, tope = 9, quiere = 2 }) {
  const { evento: app } = S;
  const lista = gente()(1, 5);
  let muestran = 0;
  let hechas = 0;
  while (hechas < tope && muestran < quiere) {
    const nuevo = app.nuevoEvento({ red: red.red, cuenta: cuenta.id, contrato: red.contractId, ahora: Date.now(), programa: app.programaDe(["Taza"], "es") });
    const e = app.leerCuadro(nuevo, lista.join("\n")).evento;
    const { hora } = await cadena.ultimo();
    const { plan } = app.planDeLaTanda(e, { premios: [1], huellaDeLosQueLlegan: app.huellaDeLosQueLlegan(e) });
    const { organizer: _o, key: _k, ...setup } = app.planDeApertura(e, hora);
    const vivo = new Evento({ cadena, nombre: `la hora, ${hechas + 1}`, organizadora: cuenta, clave: nuevo.clave, personas: lista.length, anotar: numeros.anotar });
    await vivo.abrir({ ...setup, endsAt: BigInt(hora + 600), tailDays: 1, first: plan.sello, validUntil: BigInt(hora + 240) });
    hechas++;
    const { dariaOtra } = await filasDe(numeros.filas.filter((f) => f.evento === vivo.nombre));
    muestran += dariaOtra;
  }
  decir(`  La hora: ${hechas} aperturas más, y en ${muestran} redondear daría otra ronda`);
  return { hechas, muestran };
}
