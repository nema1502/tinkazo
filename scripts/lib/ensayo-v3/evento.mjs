/**
 * Un evento del ensayo: cada llamada se manda a la red y, con la hora del bloque en que entró, se le hace también a la referencia. Las
 * dos tienen que contestar lo mismo, y además lo que se esperaba de ese paso. Si no, el paso queda en rojo con lo que dijo cada una.
 *
 * Una llamada que tiene que fallar se mira dos veces: la simulación tiene que dar ese error, y mandada igual a la red (`aLaFuerza`)
 * tiene que entrar en un bloque y fallar con ese error y no con otro.
 */
import { comoTexto, primerRenglon } from "./util.mjs";

export class Rojo extends Error {}

/** El nombre de un error de la red: el del contrato, o el texto tal cual si no es suyo. */
export function nombreDelError(S, texto) {
  return S.errorV3(new Error(texto)) ?? /Error\([A-Za-z]+, [#\w]+\)/.exec(texto)?.[0] ?? primerRenglon(texto);
}

/** De los errores que dejó una transacción, el del contrato si hay uno, y si no el primero. */
export const elError = (S, r) => (r.errores.length ? nombreDelError(S, r.errores.find((e) => /Contract, #/.test(e)) ?? r.errores[0]) : r.resultado);

export class Evento {
  /**
   * `personas`: cuántas líneas tiene su lista al final. `durable`: si el número es el de la clave durable. `anotar`: recibe cada transacción que entró, para la tabla
   * de los números.
   */
  constructor({ cadena, nombre, organizadora, clave, durable = false, personas = 0, anotar = () => {} }) {
    Object.assign(this, { cadena, S: cadena.S, nombre, organizadora, clave, durable, personas, anotar });
    this.id = this.S.eventId(organizadora.id, clave, durable);
    this.referencia = new this.S.EventV3();
    this.pasos = 0;
    this.sinEntrar = 0;
    this.fallaron = 0;
    this.sala = null;
    this.abiertoA = null;
    this.primerBloque = null;
  }

  /** Lo que contesta la referencia a la misma llamada, a la hora del bloque en que entró. */
  enLaReferencia({ metodo, args }, hora, sala) {
    const time = BigInt(hora);
    if (metodo === "open") return this.referencia.open({ ...args, time, ...(sala === null ? {} : { room: sala }) });
    return this.referencia[metodo]({ ...args, time });
  }

  /**
   * Hace una llamada y comprueba que dé lo esperado: `falla` es el nombre del error, o null si tiene que pasar. `cuenta` firma y paga.
   * `rechazo` acepta además que la red corte la llamada sin llegar a un error del contrato (§10).
   */
  async llamar(cuenta, metodo, args, { falla = null, rechazo = false, tandas } = {}) {
    const { cadena, S } = this;
    const llamada = { metodo, id: this.id, args };
    const paso = `${this.nombre}, paso ${++this.pasos} (${metodo}${args.batch ? ` ${args.batch}` : ""})`;
    const rojo = (que) => new Rojo(`${paso}: ${que}`);
    const operacion = cadena.operacion(llamada);
    const s = await cadena.simular(cuenta, operacion);

    if (falla === null) {
      if (!s.ok) throw rojo(`tenía que pasar y la simulación da ${nombreDelError(S, s.error)}`);
      const r = await cadena.mandar(cuenta, [cadena.operacion(llamada, s.auth)], { datos: cadena.conAire(s.datos, s.comision) });
      if (!r.ok) throw rojo(`tenía que pasar y en el bloque ${r.bloque} da ${elError(S, r)}`);
      return this.paso(paso, llamada, r, rojo);
    }

    if (s.ok) throw rojo(`tenía que fallar con ${falla} y la simulación pasa`);
    const simulado = nombreDelError(S, s.error);
    if (simulado !== falla && !rechazo) throw rojo(`tenía que fallar con ${falla} y la simulación da ${simulado}`);
    const r = await cadena.aLaFuerza(cuenta, llamada, { id: this.id, tandas: tandas ?? this.referencia.batches.length + 1 });
    if (r.ok) throw rojo(`tenía que fallar con ${falla} y entró en el bloque ${r.bloque}`);
    const dio = elError(S, r);
    if (dio !== falla && !rechazo) throw rojo(`tenía que fallar con ${falla} y en el bloque ${r.bloque} da ${dio}`);
    if (rechazo && !/InvalidSignature|Crypto/.test(dio)) throw rojo(`tenía que rechazarse la firma y da ${dio}`);
    const suya = this.enLaReferencia(llamada, r.hora, null);
    if (suya.ok || suya.error !== falla) throw rojo(`la red da ${dio} y la referencia, ${suya.ok ? "que pasa" : suya.error}`);
    this.fallaron++;
    return { r, error: dio };
  }

  /** Una llamada que entró y pasó: se le hace a la referencia y se compara lo que devolvió. */
  paso(paso, llamada, r, rojo = (que) => new Rojo(`${paso}: ${que}`)) {
    const { S } = this;
    const valor = devuelto(r);
    let sala = null;
    if (llamada.metodo === "open") {
      const hecha = S.leerAperturaHecha(valor);
      if (!hecha || hecha.id !== this.id) throw rojo("lo que devolvió la apertura no es de este evento");
      sala = hecha.room;
      this.sala = hecha.room;
      this.abiertoA = hecha.openedAt;
      this.primerBloque = r.bloque;
      if (hecha.openedAt !== BigInt(r.hora)) throw rojo(`opened_at es ${hecha.openedAt} y la hora del bloque, ${r.hora}`);
    }
    const suya = this.enLaReferencia(llamada, r.hora, sala);
    if (!suya.ok) throw rojo(`la red lo aceptó y la referencia da ${suya.error}`);
    const dela = llamada.metodo === "open" ? (suya.first?.round ?? null) : llamada.metodo === "seal" ? suya.round : llamada.metodo === "draw" ? suya.selected : null;
    const deLaRed = llamada.metodo === "open" ? S.leerAperturaHecha(valor).round : llamada.metodo === "seal" ? S.leer("u64", valor) : llamada.metodo === "draw" ? S.leer("lineas", valor) : null;
    if (comoTexto(dela) !== comoTexto(deLaRed)) throw rojo(`la red devolvió ${comoTexto(deLaRed)} y la referencia da ${comoTexto(dela)}`);
    this.anotar({ evento: this, metodo: llamada.metodo, conTanda: llamada.metodo === "open" && !!llamada.args.first, r, lugares: lugaresDe(this.referencia, llamada), referencia: suya, cuando: (llamada.args.first ?? llamada.args).when ?? null });
    return { r, da: suya };
  }

  /* ------------------------------------------------------- las llamadas */

  abrir(args, opciones) {
    return this.llamar(this.organizadora, "open", { organizer: this.organizadora.id, key: this.clave, ...args }, opciones);
  }
  sellar(quien, args, opciones) {
    return this.llamar(quien, "seal", { by: quien.id, ...args }, opciones);
  }
  grabar(quien, batch, signature, opciones) {
    return this.llamar(quien, "draw", { batch, signature }, opciones);
  }
  cerrar(quien, args, opciones) {
    return this.llamar(quien, "close", { by: quien.id, openedAt: this.abiertoA ?? 0n, ...args }, opciones);
  }
}

/** El valor que devolvió una transacción que pasó. */
function devuelto(r) {
  if (!r.valor) throw new Rojo(`la transacción ${r.hash} no trae lo que devolvió`);
  return r.valor;
}

function lugaresDe(referencia, { metodo, args }) {
  if (metodo === "draw") {
    const b = referencia.batches[args.batch - 1];
    return b ? b.prizes + b.alternates : 0;
  }
  const t = metodo === "open" ? args.first : metodo === "seal" ? args : null;
  return t ? t.prizes + t.alternates : 0;
}
