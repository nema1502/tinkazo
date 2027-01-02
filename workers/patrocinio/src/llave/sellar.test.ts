/**
 * El sello con la llave (rutas 8 y 9) en el objeto, sin red: una passkey de programa firma como el navegador, la red de mentira
 * de `sellar-prueba.ts` contesta como la de verdad, y las selladoras, la reserva y el sobre son los de verdad. Las pruebas
 * obligatorias del paquete D que se hacen sin red: nunca dos sellos (el mismo pedido dos veces y en paralelo, dos nonces con la
 * misma intención en serie y en paralelo, la respuesta del envío perdida, el reinicio entre reservar y mandar, la escritura que
 * falla a la mitad, la misma entrada en dos transacciones), nunca de otra persona, nunca el sorteo de otro, `ronda-cerca` y
 * `firma-vieja` sin pago, la selladora tomada hasta el cierre y ocupado con las dos tomadas, y el sello ajeno. La tabla de lo
 * que no se paga está en `sellar-tabla.test.ts`. Cada respuesta se mira contra el contrato.
 */
import { readFileSync } from "node:fs";
import { FeeBumpTransaction, Keypair, StrKey, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { horaDeLaRonda } from "../sello-tarde";
import { sqlDePrueba } from "../sqlite-prueba";
import { atenderLlaveEnElObjeto } from "./index-llave";
import { emitirSesion } from "./sesion";
import { ANA, BETO, DIA, LLAVE_DEL_WORKER, LLAVE_SELLADORAS, PATROCINADORA, SELLADORA_1, SELLADORA_2, T, montarSello } from "./sellar-montaje-prueba";
import { FILA, RedDeSellarFalsa, cuentaEnLaRed, passkeyDePrueba } from "./sellar-prueba";
import { AJENO_POR_VER_MS, MARGEN_DEVUELTO_S, PURGA_SELLOS_MS, VENTANA_SELLO_S, claveDelNonce, sellosSinDecidir, terminarSellos } from "./sellar";

const texto = new TextEncoder();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
});
afterEach(() => {
  vi.useRealTimers();
});

const ANA_PASSKEY = passkeyDePrueba("ana");
const BETO_PASSKEY = passkeyDePrueba("beto");
const hexDe = (b: Uint8Array) => Buffer.from(b).toString("hex");

describe("un sello de punta a punta", () => {
  it("200 enviado, la interna de la selladora con la entrada tal cual, el sobre de la patrocinadora, y cierra con el número del sorteo", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const r = await m.llamar(m.cuerpo(p));
    expect(r.estado).toBe(200);
    const enviado = r.cuerpo as { estado: string; hash: string; nonce: string };
    expect(enviado).toMatchObject({ estado: "enviado", nonce: "42" });
    // El sobre: un aumento de comisión de la patrocinadora firmado por la llave del Worker.
    expect(m.red.enviados).toHaveLength(1);
    const sobre = TransactionBuilder.fromXDR(m.red.enviados[0] as string, FILA.passphrase) as FeeBumpTransaction;
    expect(sobre).toBeInstanceOf(FeeBumpTransaction);
    expect(sobre.feeSource).toBe(PATROCINADORA.publicKey());
    expect(LLAVE_DEL_WORKER.verify(Buffer.from(sobre.hash()), sobre.signatures[0]?.signature as never)).toBe(true);
    // La interna: desde la primera selladora, su secuencia más uno, firmada por la llave de las selladoras, con la entrada tal cual.
    const interna = sobre.innerTransaction as Transaction;
    expect(hexDe(interna.hash())).toBe(enviado.hash);
    expect(interna.source).toBe(SELLADORA_1);
    expect(interna.sequence).toBe("501");
    expect(interna.signatures).toHaveLength(1);
    expect(LLAVE_SELLADORAS.verify(Buffer.from(interna.hash()), interna.signatures[0]?.signature as never)).toBe(true);
    const op = interna.operations[0];
    expect(op?.type).toBe("invokeHostFunction");
    if (op?.type !== "invokeHostFunction") return;
    expect(op.func.toXdr("base64")).toBe(p.func);
    expect((op.auth ?? []).map((a) => a.toXdr("base64"))).toEqual([p.auth]);
    // El vencimiento: el menor entre el cierre más 60 s y la ronda menos 31.
    const ronda = m.datos().ronda;
    expect(Number(interna.timeBounds?.maxTime)).toBe(Math.min(Math.floor(T / 1000) + 60, horaDeLaRonda(ronda) - 31));
    // Los recursos del portero: el 115 % del mínimo más 20.000, y la comisión de la interna es su oferta más eso.
    expect(interna.fee).toBe(String(100 + Math.ceil(1.15 * m.red.recursos) + 20_000));
    // Lo reservado: el derecho de la persona, el sello del mes, la fila de `sellos_portero` con la C y la del sello.
    expect(m.quedan(ANA)).toBe(2);
    expect(m.sql.exec("SELECT cuenta, titular, metodo, estado FROM uso").toArray()).toEqual([{ cuenta, titular: ANA, metodo: "seal", estado: "enviado" }]);
    expect(m.sql.exec("SELECT organizador, ronda FROM sellos_portero").toArray()).toEqual([{ organizador: cuenta, ronda }]);
    expect(m.cupos.consultar(ANA, T, { maxSellos: 20, maxSorteos: 40 }).sellos).toBe(1);
    expect(m.enElAire()).toBe(1);
    // La espera de fondo lo cierra: ok con el número del sorteo, y la selladora queda libre.
    await m.libres();
    expect(m.filas()).toMatchObject([{ estado: "ok", sorteo: "77", selladora: SELLADORA_1 }]);
    expect(m.sql.exec("SELECT estado, real FROM uso").toArray()).toEqual([{ estado: "ok", real: 123_456 }]);
    expect(m.sql.exec("SELECT hash_pendiente FROM selladoras WHERE cuenta = ?", SELLADORA_1).toArray()).toEqual([{ hash_pendiente: null }]);
    expect(await m.consultar(cuenta, "42")).toEqual({ estado: 200, cuerpo: { estado: "ok", hash: enviado.hash, sorteo: "77", venceLedger: p.vence } });
    // Y el mismo pedido otra vez: su estado, con el número.
    expect(await m.llamar(m.cuerpo(p))).toEqual({ estado: 200, cuerpo: { estado: "ok", hash: enviado.hash, nonce: "42", sorteo: "77" } });
    expect(m.red.enviados).toHaveLength(1);
  });

  it("la ruta 9 sin fila contesta no-recibido, y nada de lo que se anota lleva la cuenta, la persona ni un hash", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    expect(await m.consultar(cuenta, "42")).toEqual({ estado: 200, cuerpo: { estado: "no-recibido" } });
    const r = await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)));
    await m.libres();
    const anotado = JSON.stringify(m.eventos);
    for (const x of [cuenta, ANA, String(r.cuerpo.hash), SELLADORA_1]) expect(anotado).not.toContain(x);
  });

  it("un ok cuyo número la red no trajo se ve como enviado: el sitio sigue el hash en el RPC", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.conRetorno = false;
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const r = await m.llamar(m.cuerpo(p));
    await m.libres();
    expect(m.filas()).toMatchObject([{ estado: "ok", sorteo: null }]);
    expect(await m.consultar(cuenta, "42")).toEqual({ estado: 200, cuerpo: { estado: "enviado", hash: r.cuerpo.hash, venceLedger: p.vence } });
    expect(await m.llamar(m.cuerpo(p))).toEqual({ estado: 200, cuerpo: { estado: "enviado", hash: r.cuerpo.hash, nonce: "42" } });
  });
});

describe("nunca dos sellos", () => {
  it("el mismo pedido dos veces, en serie: un solo envío, una sola reserva", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const a = await m.llamar(m.cuerpo(p));
    const b = await m.llamar(m.cuerpo(p));
    expect(b).toEqual({ estado: 200, cuerpo: { estado: "enviado", hash: a.cuerpo.hash, nonce: "42" } });
    expect(m.red.enviados).toHaveLength(1);
    expect(m.cuantos("uso")).toBe(1);
    expect(m.quedan(ANA)).toBe(2);
  });

  it("el mismo pedido dos veces, en paralelo: un solo envío, una sola reserva, las dos con el mismo hash", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const [a, b] = await Promise.all([m.llamar(m.cuerpo(p)), m.llamar(m.cuerpo(p))]);
    expect([a.estado, b.estado]).toEqual([200, 200]);
    expect(a.cuerpo.hash).toBe(b.cuerpo.hash);
    expect(m.red.enviados).toHaveLength(1);
    expect(m.cuantos("uso")).toBe(1);
    expect(m.quedan(ANA)).toBe(2);
    // La segunda selladora que se tomó para el pedido igual no quedó con nada pendiente.
    await m.libres();
    expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL")).toBe(0);
  });

  it("dos nonces con la misma intención, en serie: el segundo da en-curso con el nonce y el hash del primero, sin pagar", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    // El primero queda en el aire: la red lo toma y todavía no entra.
    m.red.desenlace = "nada";
    const a = await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 1n })));
    const b = await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 2n })));
    expect(b).toEqual({ estado: 409, cuerpo: { motivo: "en-curso", nonce: "1", hash: a.cuerpo.hash, estado: "enviado" } });
    expect(m.red.enviados).toHaveLength(1);
    expect(m.quedan(ANA)).toBe(2);
    // Con el primero ya cerrado bien, la intención sigue viva: otra vez en-curso, ahora con ok.
    await m.libres();
    m.red.fijar(String(a.cuerpo.hash), { status: "SUCCESS", ledger: m.red.ledger, feeCharged: 1, retorno: xdr.ScVal.scvU64(9n).toXdr("base64") });
    await m.terminar();
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 3n })))).toMatchObject({ estado: 409, cuerpo: { motivo: "en-curso", nonce: "1", estado: "ok" } });
  });

  it("dos nonces con la misma intención, en paralelo: uno se manda y el otro da en-curso", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const [a, b] = await Promise.all([m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 1n }))), m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 2n })))]);
    expect([a.estado, b.estado].sort()).toEqual([200, 409]);
    expect([a, b].find((x) => x.estado === 409)?.cuerpo.motivo).toBe("en-curso");
    expect(m.red.enviados).toHaveLength(1);
    expect(m.cuantos("uso")).toBe(1);
    expect(m.quedan(ANA)).toBe(2);
  });

  it("la respuesta del envío se pierde: 502 sin-saber con el nonce, nada se deshace, y la alarma lo deja ok", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    expect(await m.llamar(m.cuerpo(p))).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "sin-saber", nonce: "42" } });
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(await m.consultar(cuenta, "42")).toMatchObject({ cuerpo: { estado: "reservado" } });
    // La espera de fondo lo encuentra entrado.
    await m.libres();
    expect(m.filas()).toMatchObject([{ estado: "ok", sorteo: "77" }]);
  });

  it("el objeto se reinicia entre reservar y mandar: la selladora sigue tomada en la base y la alarma manda el mismo sobre", async () => {
    const m = await montarSello({ selladoras: [SELLADORA_1] });
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    const otra = m.cuentaDe(BETO_PASSKEY, BETO);
    m.darSorteos(ANA);
    m.darSorteos(BETO);
    // El objeto se cae justo al mandar (antes de que el sobre salga): lo que esperaba en su memoria no sigue.
    const esperar = m.deps.esperar;
    m.deps.esperar = () => new Promise<void>(() => undefined);
    m.red.envio = "lanza";
    m.red.desenlace = "nada";
    await expect(m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).rejects.toThrow("raro");
    m.red.enviados.length = 0;
    m.reiniciar();
    m.deps.esperar = esperar;
    // Sin nada en la memoria, la selladora sigue tomada por la base: otro sello no usa su secuencia.
    m.red.envio = { status: "PENDING" };
    m.red.desenlace = "bien";
    expect(await m.llamar(m.cuerpo(m.pedido(BETO_PASSKEY, otra)))).toMatchObject({ estado: 503, cuerpo: { motivo: "ocupado" } });
    // La alarma: todavía puede entrar y la red nunca lo tomó, así que manda el mismo sobre (el mismo hash).
    const guardado = m.filas()[0] as { xdr_bump: string; hash_interno: string };
    m.red.cierreDeConsulta = Math.floor(T / 1000) + 5;
    await m.terminar();
    expect(m.red.enviados).toEqual([guardado.xdr_bump]);
    expect(m.filas()).toMatchObject([{ estado: "enviado", hash_interno: guardado.hash_interno }]);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ok", sorteo: "77" }]);
    expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL")).toBe(0);
  });

  it("una escritura que falla a la mitad del tramo no deja nada escrito ni manda nada, y el mismo pedido después sale", async () => {
    const sql = sqlDePrueba();
    const exec = sql.exec;
    let fallar = true;
    sql.exec = (consulta: string, ...enlaces: unknown[]) => {
      if (fallar && /^INSERT INTO sellos_llave/.test(consulta)) {
        fallar = false;
        throw new Error("SQLITE_FULL: database or disk is full");
      }
      return exec(consulta, ...enlaces);
    };
    const m = await montarSello({ sql });
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    await expect(m.llamar(m.cuerpo(p))).rejects.toThrow("SQLITE_FULL");
    expect(m.cuantos("uso")).toBe(0);
    expect(m.cuantos("sellos_portero")).toBe(0);
    expect(m.cuantos("sellos_llave")).toBe(0);
    expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL")).toBe(0);
    expect(m.quedan(ANA)).toBe(3);
    expect(m.red.enviados).toHaveLength(0);
    expect(await m.llamar(m.cuerpo(p))).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
  });

  it("la misma entrada en dos transacciones: si la red ya gastó su nonce, la simulación falla y no se paga otro sello (queda ajeno)", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    // La entrada ya entró por fuera del portero (alguien la mandó por su cuenta).
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    const r = await m.llamar(m.cuerpo(p));
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "ajeno", nonce: "42" } });
    expect(m.red.enviados).toHaveLength(0);
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver", selladora: null, xdr_bump: null }]);
    // El derecho queda gastado y la fila de `sellos_portero` también, para el sorteo por el servicio; el portero no pagó nada.
    expect(m.quedan(ANA)).toBe(2);
    expect(m.sql.exec("SELECT estado, real FROM uso").toArray()).toEqual([{ estado: "ok", real: 0 }]);
    expect(m.cuantos("sellos_portero", `organizador = '${cuenta}'`)).toBe(1);
    expect(await m.consultar(cuenta, "42")).toEqual({ estado: 200, cuerpo: { estado: "ajeno", venceLedger: p.vence } });
    // Y el mismo pedido otra vez: ajeno, sin simular de nuevo.
    const simulaciones = m.red.simulacionesDelSello.length;
    expect(await m.llamar(m.cuerpo(p))).toMatchObject({ estado: 200, cuerpo: { estado: "ajeno" } });
    expect(m.red.simulacionesDelSello).toHaveLength(simulaciones);
  });

  it("la entrada ya gastada se lee en todos los RPC: el primero que contesta va atrasado y no la ve, otro sí, y queda ajeno", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    m.red.rpcsDeLectura = [{ ledger: m.red.ledger - 30 }, "igual"];
    expect(await m.llamar(m.cuerpo(p))).toMatchObject({ estado: 200, cuerpo: { estado: "ajeno", nonce: "42" } });
    expect(m.red.enviados).toHaveLength(0);
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
  });
});

describe("las selladoras", () => {
  it("cada una queda tomada hasta el cierre de su sello; con las dos tomadas, 503 ocupado con reintentarEn, sin gastar nada", async () => {
    const m = await montarSello();
    const personas = ["a", "b", "c"].map((x) => ({ persona: `v1:${x.repeat(64)}`, passkey: passkeyDePrueba(`sel-${x}`) }));
    const cuentas = personas.map((x) => m.cuentaDe(x.passkey, x.persona));
    personas.forEach((x) => m.darSorteos(x.persona));
    // Los sellos quedan en el aire: la red los toma y todavía no entran.
    m.red.desenlace = "nada";
    const r1 = await m.llamar(m.cuerpo(m.pedido(personas[0]!.passkey, cuentas[0]!)));
    const r2 = await m.llamar(m.cuerpo(m.pedido(personas[1]!.passkey, cuentas[1]!)));
    expect([r1.estado, r2.estado]).toEqual([200, 200]);
    const origenes = m.red.enviados.map((s) => (TransactionBuilder.fromXDR(s, FILA.passphrase) as FeeBumpTransaction).innerTransaction.source);
    expect(origenes).toEqual([SELLADORA_1, SELLADORA_2]);
    const r3 = await m.llamar(m.cuerpo(m.pedido(personas[2]!.passkey, cuentas[2]!)));
    expect(r3.estado).toBe(503);
    expect(r3.cuerpo).toMatchObject({ motivo: "ocupado" });
    expect(Number(r3.cuerpo.reintentarEn)).toBeGreaterThan(m.ahora());
    expect(m.quedan(personas[2]!.persona)).toBe(3);
    expect(m.cuantos("uso")).toBe(2);
    // El primero entra: su selladora queda libre y el tercero sale por ella.
    await m.libres();
    m.red.fijar(String(r1.cuerpo.hash), { status: "SUCCESS", ledger: m.red.ledger, feeCharged: 1, retorno: xdr.ScVal.scvU64(5n).toXdr("base64") });
    await m.terminar();
    expect(m.cuantos("selladoras", `cuenta = '${SELLADORA_1}' AND hash_pendiente IS NULL`)).toBe(1);
    m.red.desenlace = "bien";
    expect(await m.llamar(m.cuerpo(m.pedido(personas[2]!.passkey, cuentas[2]!)))).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
  });
});

describe("la secuencia de las selladoras", () => {
  it("con un RPC atrasado que todavía da la secuencia de antes del último sello que entró, el siguiente usa la de después", async () => {
    const m = await montarSello({ selladoras: [SELLADORA_1] });
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA, 10);
    await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 1n })));
    await m.libres();
    expect(m.filas()).toMatchObject([{ estado: "ok", secuencia: "501" }]);
    // La red de mentira sigue diciendo 500 (un RPC atrasado): el sello siguiente sale con 502, no con 501 otra vez.
    await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 2n, datos: { cantidad: 20 } })));
    const segundo = TransactionBuilder.fromXDR(m.red.enviados[1] as string, FILA.passphrase) as FeeBumpTransaction;
    expect(segundo.innerTransaction.sequence).toBe("502");
    // Y si la red ya va más adelante, vale la de la red.
    m.red.secuencias.set(SELLADORA_1, 900n);
    await m.libres();
    await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 3n, datos: { cantidad: 30 } })));
    const tercero = TransactionBuilder.fromXDR(m.red.enviados[2] as string, FILA.passphrase) as FeeBumpTransaction;
    expect(tercero.innerTransaction.sequence).toBe("901");
  });

  it("un sello que entró y falló cuenta para la secuencia aunque haya pasado a ajeno-por-ver o siga sin cerrar; uno que nunca entró, no", async () => {
    const secuenciaDe = (sobre: unknown) => (TransactionBuilder.fromXDR(sobre as string, FILA.passphrase) as FeeBumpTransaction).innerTransaction.sequence;
    const casos: Array<[string, string, string, (m: Awaited<ReturnType<typeof montarSello>>, cuenta: string, nonce: string) => Promise<void>]> = [
      [
        "entró, falló y el nonce lo usó otro",
        "ajeno-por-ver",
        "502",
        async (m, cuenta, nonce) => {
          m.red.desenlace = "falla";
          m.red.antesDeConsultar = () => m.red.noncesUsados.add(claveDelNonce(cuenta, nonce));
        },
      ],
      [
        "entró, falló y el nonce no se pudo leer",
        "enviado",
        "502",
        async (m) => {
          m.red.desenlace = "falla";
          m.red.antesDeConsultar = () => (m.red.lecturaSinRed = true);
        },
      ],
      [
        "nunca entró y la alarma vio el nonce usado",
        "ajeno-por-ver",
        "501",
        async (m) => {
          m.red.envio = "corte";
          m.red.desenlace = "nada";
        },
      ],
    ];
    for (const [nombre, estado, siguiente, preparar] of casos) {
      const m = await montarSello({ selladoras: [SELLADORA_1] });
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA, 10);
      const p = m.pedido(ANA_PASSKEY, cuenta, { nonce: 1n });
      await preparar(m, cuenta, p.nonce);
      await m.llamar(m.cuerpo(p));
      await m.libres();
      if (m.red.envio === "corte") {
        m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
        m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
        await m.terminar();
      }
      expect(m.filas(), nombre).toMatchObject([{ estado, secuencia: "501" }]);
      // El RPC sigue diciendo 500: el sello siguiente sale con la de después del que entró, o con la misma si nunca entró.
      m.red.antesDeConsultar = undefined;
      m.red.lecturaSinRed = false;
      m.red.envio = { status: "PENDING" };
      m.red.desenlace = "bien";
      m.red.cierreDeConsulta = undefined;
      await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 2n, datos: { cantidad: 20 } })));
      expect(secuenciaDe(m.red.enviados.at(-1)), nombre).toBe(siguiente);
      await m.libres();
    }
  });
});

describe("rechazos limpios y sin saber", () => {
  it("un TRY_AGAIN_LATER del primer nodo con NOT_FOUND en todos los RPC se deshace: devuelto, el derecho vuelve, y el mismo pedido se reenvía bajo la misma fila", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    const p = m.pedido(ANA_PASSKEY, cuenta);
    expect(await m.llamar(m.cuerpo(p))).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    expect(m.filas()).toMatchObject([{ estado: "devuelto" }]);
    expect(m.quedan(ANA)).toBe(3);
    expect(m.cuantos("sellos_portero")).toBe(0);
    expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL")).toBe(0);
    expect(await m.consultar(cuenta, "42")).toEqual({ estado: 200, cuerpo: { estado: "devuelto", venceLedger: p.vence } });
    // El mismo pedido, con la firma viva: se reenvía con la misma entrada bajo la misma fila.
    m.red.envio = { status: "PENDING" };
    const r = await m.llamar(m.cuerpo(p));
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "enviado", nonce: "42" } });
    expect(m.cuantos("sellos_llave")).toBe(1);
    expect(m.filas()).toMatchObject([{ estado: "enviado", hash_interno: r.cuerpo.hash }]);
    expect(m.quedan(ANA)).toBe(2);
  });

  it("mientras la ruta decide si deshace un rechazo limpio, la alarma no reenvía ese sobre: se deshace y nada queda en vuelo", async () => {
    const m = await montarSello({ selladoras: [SELLADORA_1] });
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    m.red.desenlace = "nada";
    // Mientras la ruta consulta (todos NOT_FOUND) corre la alarma: la red todavía podría tomarlo, y esta vez un nodo lo aceptaría.
    m.red.antesDeConsultar = async (n) => {
      if (n !== 1) return;
      m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) - 5;
      m.red.envio = { status: "PENDING" };
      await m.terminar();
    };
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    // Un solo envío, el de la ruta: la alarma no reenvió lo que la ruta estaba por deshacer.
    expect(m.red.enviados).toHaveLength(1);
    expect(m.filas()).toMatchObject([{ estado: "devuelto" }]);
    expect(m.quedan(ANA)).toBe(3);
    expect(m.cuantos("sellos_portero")).toBe(0);
    expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL")).toBe(0);
  });

  it("si la alarma ya estaba reenviando el mismo sobre cuando llega el rechazo limpio, la ruta espera ese reenvío: la red lo tomó y no se deshace", async () => {
    const m = await montarSello({ selladoras: [SELLADORA_1] });
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    m.red.desenlace = "nada";
    let soltar = (): void => undefined;
    const compuerta = new Promise<void>((r) => {
      soltar = r;
    });
    let alarma: Promise<unknown> = Promise.resolve();
    m.red.antesDeEnviar = async (n) => {
      if (n === 1) {
        // Mientras la ruta manda, la alarma ve la fila reservada (la red todavía puede tomarla) y reenvía el mismo sobre.
        m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) - 5;
        alarma = m.terminar();
        await new Promise((r) => setTimeout(r, 5));
        // Ese reenvío sigue en vuelo cuando a la ruta le llega el rechazo limpio, y un nodo lo acepta un momento después.
        setTimeout(soltar, 20);
      } else {
        await compuerta;
        m.red.envio = { status: "PENDING" };
      }
    };
    const r = await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)));
    await alarma;
    expect(m.red.enviados).toHaveLength(2);
    expect(m.red.enviados[1]).toBe(m.red.enviados[0]);
    expect(r).toEqual({ estado: 200, cuerpo: { estado: "enviado", hash: m.red.internaDe(m.red.enviados[0] as string), nonce: "42" } });
    expect(m.filas()).toMatchObject([{ estado: "enviado" }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(m.cuantos("sellos_portero")).toBe(1);
    expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL")).toBe(1);
    // La red lo cierra: ok con su número, y la selladora queda libre.
    m.red.fijar(m.red.internaDe(m.red.enviados[0] as string), { status: "SUCCESS", ledger: m.red.ledger, feeCharged: 1, retorno: xdr.ScVal.scvU64(77n).toXdr("base64") });
    await m.libres();
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ok", sorteo: "77" }]);
    expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL")).toBe(0);
  });

  it("si la alarma reenvió el mismo sobre y la red lo tomó antes del rechazo limpio de la ruta, la ruta no deshace lo que ya está enviado", async () => {
    const m = await montarSello({ selladoras: [SELLADORA_1] });
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    m.red.desenlace = "nada";
    m.red.antesDeEnviar = async (n) => {
      if (n !== 1) return;
      // Mientras la ruta manda, corre la alarma entera: reenvía el mismo sobre y un nodo lo acepta.
      m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) - 5;
      m.red.envio = { status: "PENDING" };
      await m.terminar();
      // Lo que contesta después el nodo de la ruta es un rechazo limpio.
      m.red.envio = { status: "TRY_AGAIN_LATER" };
    };
    const r = await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)));
    expect(m.red.enviados).toHaveLength(2);
    expect(r).toEqual({ estado: 200, cuerpo: { estado: "enviado", hash: m.red.internaDe(m.red.enviados[0] as string), nonce: "42" } });
    expect(m.filas()).toMatchObject([{ estado: "enviado" }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL")).toBe(1);
    await m.libres();
  });

  it("si la ruta deshace entre la lectura de la alarma y su reenvío, la alarma relee la fila y no manda el sobre de una fila devuelta", async () => {
    const m = await montarSello({ selladoras: [SELLADORA_1] });
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    m.red.desenlace = "nada";
    let soltar = (): void => undefined;
    const compuerta = new Promise<void>((r) => {
      soltar = r;
    });
    let alarma: Promise<unknown> = Promise.resolve();
    m.red.antesDeEnviar = async (n) => {
      if (n !== 1) return;
      // Mientras la ruta manda, la alarma lee la fila reservada y le pregunta a la red por ella: esa consulta queda colgada.
      m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) - 5;
      alarma = m.terminar();
      await new Promise((r) => setTimeout(r, 5));
    };
    m.red.antesDeConsultar = async (n) => {
      if (n === 1) await compuerta;
    };
    // La ruta recibe un rechazo limpio, nadie tiene el sobre, y lo deshace antes de que la alarma siga.
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    expect(m.filas()).toMatchObject([{ estado: "devuelto" }]);
    // La alarma sigue con su lectura de antes: la red todavía podría tomar el sobre, pero la fila ya no está reservada.
    m.red.envio = { status: "PENDING" };
    soltar();
    await alarma;
    expect(m.red.enviados).toHaveLength(1);
    expect(m.filas()).toMatchObject([{ estado: "devuelto" }]);
    expect(m.quedan(ANA)).toBe(3);
    expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL")).toBe(0);
  });

  it("un pedido devuelto no se reenvía si la cuenta se marcó perdida mientras tanto", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    const p = m.pedido(ANA_PASSKEY, cuenta);
    await m.llamar(m.cuerpo(p));
    expect(m.filas()).toMatchObject([{ estado: "devuelto" }]);
    m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida' WHERE cuenta = ?", cuenta);
    m.red.envio = { status: "PENDING" };
    expect(await m.llamar(m.cuerpo(p))).toEqual({ estado: 403, cuerpo: { motivo: "llave-perdida" } });
    expect(m.filas()).toMatchObject([{ estado: "devuelto" }]);
    expect(m.red.enviados).toHaveLength(1);
    expect(m.quedan(ANA)).toBe(3);
  });

  it("un rechazo con NOT_FOUND que no vino de todos los RPC, un txBadSeq, un ERROR sin código o uno después de un nodo incierto: sin saber, nada se deshace", async () => {
    const casos: Array<[string, (r: RedDeSellarFalsa) => void]> = [
      ["consulta incompleta", (r) => ((r.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadAuth" }), (r.consultaIncompleta = true))],
      ["txBadSeq", (r) => (r.envio = { status: "ERROR", codigo: "txBadSeq" })],
      ["ERROR sin código", (r) => (r.envio = { status: "ERROR" })],
      ["después de un nodo incierto", (r) => (r.envio = { status: "TRY_AGAIN_LATER", incierto: true })],
    ];
    for (const [nombre, preparar] of casos) {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      m.red.desenlace = "nada";
      preparar(m.red);
      expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta))), nombre).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "sin-saber", nonce: "42" } });
      expect(m.filas(), nombre).toMatchObject([{ estado: "reservado" }]);
      expect(m.quedan(ANA), nombre).toBe(2);
    }
  });

  it("un ERROR con su código de saldo, limpio: devuelto y 503 bolsa", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txInsufficientBalance" };
    m.red.desenlace = "nada";
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 503, cuerpo: { motivo: "bolsa" } });
    expect(m.filas()).toMatchObject([{ estado: "devuelto" }]);
    expect(m.quedan(ANA)).toBe(3);
  });
});

describe("la alarma", () => {
  it("lo que ningún RPC tiene se deshace solo con la hora de cierre de la red pasada su max_time más 60 s y la firma vencida, nunca con la hora del objeto", async () => {
    const casos = [
      ["corte", "reservado"],
      [{ status: "PENDING" }, "enviado"],
    ] as const;
    for (const [envio, enElAire] of casos) {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      m.red.envio = envio;
      m.red.desenlace = "nada";
      const p = m.pedido(ANA_PASSKEY, cuenta);
      await m.llamar(m.cuerpo(p));
      await m.libres();
      const maxTime = Number((m.filas()[0] as { max_time: number }).max_time);
      // El reloj del objeto corre una hora, pero la red dice que todavía no pasó: no se decide nada.
      m.correr(3_600_000);
      m.red.cierreDeConsulta = maxTime + MARGEN_DEVUELTO_S;
      await m.terminar();
      expect(m.filas(), enElAire).toMatchObject([{ estado: enElAire }]);
      expect(m.quedan(ANA), enElAire).toBe(2);
      // La red pasó, pero la firma sigue viva: un tercero todavía podría meter la entrada. Se espera.
      m.red.cierreDeConsulta = maxTime + MARGEN_DEVUELTO_S + 1;
      await m.terminar();
      expect(m.filas(), enElAire).toMatchObject([{ estado: enElAire }]);
      expect(m.quedan(ANA), enElAire).toBe(2);
      // La firma venció y el contrato no tiene su sorteo: devuelto, el derecho vuelve y la selladora queda libre.
      m.red.ledger = p.vence + 1;
      await m.terminar();
      expect(m.filas(), enElAire).toMatchObject([{ estado: "devuelto" }]);
      expect(m.quedan(ANA), enElAire).toBe(3);
      expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL"), enElAire).toBe(0);
    }
  });

  it("sin la hora de cierre de ningún RPC y sin ninguna lectura que sirva: no se decide nada, nunca ajeno-por-ver sin haber leído, y cuando se lee decide", async () => {
    const casos = [
      ["corte", "reservado"],
      [{ status: "PENDING" }, "enviado"],
    ] as const;
    for (const [envio, enElAire] of casos) {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      m.red.envio = envio;
      m.red.desenlace = "nada";
      const p = m.pedido(ANA_PASSKEY, cuenta);
      await m.llamar(m.cuerpo(p));
      await m.libres();
      expect(m.filas(), enElAire).toMatchObject([{ estado: enElAire }]);
      m.red.lecturaSinRed = true;
      m.correr(DIA + 120_000);
      await m.terminar();
      expect(m.filas(), enElAire).toMatchObject([{ estado: enElAire }]);
      expect(m.quedan(ANA), enElAire).toBe(2);
      // Cuando se puede leer: la firma venció y el contrato no tiene su sorteo, se devuelve en esa misma vuelta.
      m.red.lecturaSinRed = false;
      m.red.ledger = p.vence + 1;
      await m.terminar();
      expect(m.filas(), enElAire).toMatchObject([{ estado: "devuelto" }]);
      expect(m.quedan(ANA), enElAire).toBe(3);
      expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL"), enElAire).toBe(0);
    }
  });

  it("sin la hora de cierre de ningún RPC, un día después el nonce leído en todos decide: sin usar y con la firma vencida se devuelve, usado queda ajeno, y con la firma viva espera", async () => {
    const casos = [
      ["sin usar, la firma vencida en el RPC más adelantado", { usado: false, ledger: 1 }, "devuelto", 3],
      ["usado", { usado: true, ledger: 1 }, "ajeno-por-ver", 2],
      ["sin usar, la firma viva en todos", { usado: false, ledger: 0 }, "enviado", 2],
    ] as const;
    for (const [nombre, nonce, esperado, quedan] of casos) {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      m.red.envio = { status: "PENDING" };
      m.red.desenlace = "nada";
      const p = m.pedido(ANA_PASSKEY, cuenta);
      await m.llamar(m.cuerpo(p));
      await m.libres();
      // El primero que contesta va atrasado: vale el ledger más alto de los que contestan.
      m.red.rpcsDeLectura = [{ ledger: p.vence - 10 }, "igual"];
      m.red.ledger = p.vence + nonce.ledger;
      if (nonce.usado) m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
      m.correr(DIA + 120_000);
      await m.terminar();
      expect(m.filas(), nombre).toMatchObject([{ estado: esperado }]);
      expect(m.quedan(ANA), nombre).toBe(quedan);
    }
  });

  it("entró y falló con el nonce sin usar: fallo como hoy, lo guardado para el sorteo se suelta y queda para probar si entró tarde", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.desenlace = "falla";
    await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)));
    await m.libres();
    expect(m.filas()).toMatchObject([{ estado: "fallo" }]);
    expect(m.sql.exec("SELECT estado, real FROM uso").toArray()).toEqual([{ estado: "fallo", real: 54_321 }]);
    expect(m.cuantos("sellos_portero")).toBe(0);
    expect(m.quedan(ANA)).toBe(2);
    expect(m.sql.exec("SELECT motivo, intentos FROM devoluciones_pendientes").toArray()).toEqual([{ motivo: "sin-datos", intentos: 1 }]);
  });

  it("entró y falló con el nonce usado por otro: ajeno-por-ver, con el derecho y la fila de sellos_portero; a las 24 horas sin sorteo, el derecho vuelve", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.desenlace = "falla";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    // Alguien mandó la misma entrada antes: el nonce ya está gastado cuando el sello del portero entra.
    m.red.antesDeConsultar = () => m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    await m.llamar(m.cuerpo(p));
    await m.libres();
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
    expect(m.sql.exec("SELECT estado, real FROM uso").toArray()).toEqual([{ estado: "fallo", real: 54_321 }]);
    expect(m.cuantos("sellos_portero", `organizador = '${cuenta}'`)).toBe(1);
    expect(m.quedan(ANA)).toBe(2);
    expect(await m.consultar(cuenta, "42")).toMatchObject({ cuerpo: { estado: "ajeno" } });
    // La alarma vuelve a las 24 horas: sin número, antes de devolver lee el sorteo en el contrato. No está (con lecturas de
    // después del vencimiento): el derecho vuelve.
    const cuando = await m.terminar();
    expect(cuando).toBe(m.ahora() + AJENO_POR_VER_MS);
    m.correr(AJENO_POR_VER_MS);
    m.red.ledger = p.vence + 1;
    expect(await m.terminar()).toBeNull();
    expect(m.filas()).toMatchObject([{ estado: "devuelto" }]);
    expect(m.quedan(ANA)).toBe(3);
    expect(m.cuantos("sellos_portero")).toBe(0);
  });

  it("nunca entró pero su nonce está usado: ajeno-por-ver sin costo; con el sorteo pedido por el servicio, ajeno", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    await m.llamar(m.cuerpo(p));
    await m.libres();
    const f = m.filas()[0] as { max_time: number; hash_interno: string };
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    m.red.cierreDeConsulta = Number(f.max_time) + MARGEN_DEVUELTO_S + 1;
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
    expect(m.sql.exec("SELECT estado, real FROM uso").toArray()).toEqual([{ estado: "ok", real: 0 }]);
    // El servicio paga el sorteo de ese sello (lo que hace `/v1/sorteo`): la alarma lo ve y queda ajeno.
    const lim = { maxSellos: 20, maxSorteos: 40, topeGeneral: 8e7, reservaSorteo: 100_000 };
    expect(m.cupos.reservar({ hash: "d".repeat(64), cuenta, metodo: "draw", estimado: 50_000, vence: 1, selloHash: f.hash_interno, titular: ANA }, m.ahora(), lim)).toMatchObject({ ok: true });
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno" }]);
    m.correr(AJENO_POR_VER_MS);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno" }]);
    expect(m.quedan(ANA)).toBe(2);
  });

  it("con la hora de cierre pasada y el nonce sin usar: con la firma viva espera, y vencida se devuelve si el contrato no tiene su sorteo", async () => {
    for (const pasados of [0, 1, 500]) {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      m.red.envio = "corte";
      m.red.desenlace = "nada";
      const p = m.pedido(ANA_PASSKEY, cuenta);
      await m.llamar(m.cuerpo(p));
      await m.libres();
      m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
      m.red.ledger = p.vence + pasados;
      await m.terminar();
      expect(m.filas(), String(pasados)).toMatchObject([{ estado: pasados === 0 ? "reservado" : "devuelto" }]);
      expect(m.quedan(ANA), String(pasados)).toBe(pasados === 0 ? 2 : 3);
    }
  });

  it("entró y falló con el nonce sin usar, leído después del vencimiento de la firma: fallo como en la base, con lo cobrado y para probar si entró tarde", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.desenlace = "falla";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    m.red.antesDeConsultar = () => (m.red.ledger = p.vence + 1);
    await m.llamar(m.cuerpo(p));
    await m.libres();
    expect(m.filas()).toMatchObject([{ estado: "fallo" }]);
    expect(m.sql.exec("SELECT estado, real FROM uso").toArray()).toEqual([{ estado: "fallo", real: 54_321 }]);
    expect(m.cuantos("sellos_portero")).toBe(0);
    expect(m.sql.exec("SELECT motivo, intentos FROM devoluciones_pendientes").toArray()).toEqual([{ motivo: "sin-datos", intentos: 1 }]);
  });

  it("el nonce se lee en todos los RPC: si el primero que contesta va atrasado y no lo ve pero otro sí, está usado (la alarma y el fallo)", async () => {
    // La alarma, con la hora de cierre pasada: no se devuelve, queda ajeno-por-ver.
    const a = await montarSello();
    const ca = a.cuentaDe(ANA_PASSKEY, ANA);
    a.darSorteos(ANA);
    a.red.envio = "corte";
    a.red.desenlace = "nada";
    const pa = a.pedido(ANA_PASSKEY, ca);
    await a.llamar(a.cuerpo(pa));
    await a.libres();
    a.red.noncesUsados.add(claveDelNonce(ca, pa.nonce));
    a.red.rpcsDeLectura = [{ ledger: a.red.ledger - 30 }, "igual"];
    a.red.cierreDeConsulta = Number((a.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
    await a.terminar();
    expect(a.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
    expect(a.quedan(ANA)).toBe(2);
    // Entró y falló: ajeno-por-ver, no fallo.
    const b = await montarSello();
    const cb = b.cuentaDe(ANA_PASSKEY, ANA);
    b.darSorteos(ANA);
    b.red.desenlace = "falla";
    const pb = b.pedido(ANA_PASSKEY, cb);
    b.red.rpcsDeLectura = [{ ledger: b.red.ledger - 30 }, "igual"];
    b.red.antesDeConsultar = () => b.red.noncesUsados.add(claveDelNonce(cb, pb.nonce));
    await b.llamar(b.cuerpo(pb));
    await b.libres();
    expect(b.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
  });

  it("si ningún RPC contesta la lectura del nonce, no se decide nada: la fila sigue en el aire para la vuelta siguiente", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    await m.llamar(m.cuerpo(p));
    await m.libres();
    m.red.rpcsDeLectura = ["sin-red", "sin-red"];
    m.red.ledger = p.vence + 1;
    m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
    // Contesta uno: se decide.
    m.red.rpcsDeLectura = ["sin-red", "igual"];
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "devuelto" }]);
  });

  it("un tercero usó la entrada y su nonce ya venció: decide el sorteo sellado en el contrato, ajeno con su número (con hora de cierre, sin ella y en un fallo)", async () => {
    for (const caso of ["con hora", "sin hora", "fallo"] as const) {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      const p = m.pedido(ANA_PASSKEY, cuenta);
      // El número que reservó la simulación (77) lo tomó otro sorteo, de otra intención: el del tercero, con esta entrada, es el 78.
      // Los dos, antes del vencimiento de la firma. La entrada del nonce ya no está: venció.
      m.red.sellarEnElContrato(m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 99 } }).func, 77n, p.vence - 10);
      m.red.sellarEnElContrato(p.func, 78n, p.vence - 3);
      if (caso === "fallo") {
        m.red.desenlace = "falla";
        m.red.antesDeConsultar = () => (m.red.ledger = p.vence + 1);
        await m.llamar(m.cuerpo(p));
        await m.libres();
      } else {
        m.red.envio = "corte";
        m.red.desenlace = "nada";
        await m.llamar(m.cuerpo(p));
        await m.libres();
        m.red.ledger = p.vence + 1;
        if (caso === "con hora") m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
        else m.correr(DIA + 120_000);
        await m.terminar();
      }
      // Con el número probado queda ajeno en el mismo tramo: no hace falta otra vuelta.
      expect(m.filas(), caso).toMatchObject([{ estado: "ajeno", sorteo: "78" }]);
      expect(m.eventos, caso).toContainEqual(["llave-sellar", { resultado: "ajeno", desde: caso === "fallo" ? "fallo" : "sin-entrar" }]);
      expect(m.quedan(ANA), caso).toBe(2);
      expect(m.cuantos("sellos_portero", `organizador = '${cuenta}'`), caso).toBe(1);
      expect(await m.consultar(cuenta, "42"), caso).toEqual({ estado: 200, cuerpo: { estado: "ajeno", sorteo: "78", venceLedger: p.vence } });
      if (caso === "fallo") expect(m.sql.exec("SELECT estado, real FROM uso").toArray()).toEqual([{ estado: "fallo", real: 54_321 }]);
    }
  });

  it("un sello que no entró, con la firma vencida y sin su sorteo en el contrato, se devuelve en la misma vuelta (con hora de cierre y sin ella)", async () => {
    const casos = [
      ["con hora", "sin otros sorteos"],
      ["con hora", "el siguiente sellado después del vencimiento"],
      ["sin hora", "sin otros sorteos"],
      ["sin hora", "el siguiente sellado después del vencimiento"],
    ] as const;
    for (const [hora, otros] of casos) {
      const nombre = `${hora}, ${otros}`;
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      m.red.envio = "corte";
      m.red.desenlace = "nada";
      const p = m.pedido(ANA_PASSKEY, cuenta);
      await m.llamar(m.cuerpo(p));
      await m.libres();
      if (otros !== "sin otros sorteos") m.red.sellarEnElContrato(p.func, 77n, p.vence + 1);
      m.red.ledger = p.vence + 2;
      if (hora === "con hora") m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
      else m.correr(DIA + 120_000);
      await m.terminar();
      expect(m.filas(), nombre).toMatchObject([{ estado: "devuelto" }]);
      expect(m.quedan(ANA), nombre).toBe(3);
    }
  });

  it("con la firma vencida, si ninguna lectura del contrato sirve no se decide nada: la fila sigue en el aire (con hora de cierre y en un fallo)", async () => {
    // Con hora de cierre: el único RPC que lee el nonce no contesta la lectura de los sorteos.
    const a = await montarSello();
    const ca = a.cuentaDe(ANA_PASSKEY, ANA);
    a.darSorteos(ANA);
    a.red.envio = "corte";
    a.red.desenlace = "nada";
    const pa = a.pedido(ANA_PASSKEY, ca);
    await a.llamar(a.cuerpo(pa));
    await a.libres();
    a.red.rpcsDeLectura = ["sin-sorteos"];
    a.red.ledger = pa.vence + 1;
    a.red.cierreDeConsulta = Number((a.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
    await a.terminar();
    expect(a.filas()).toMatchObject([{ estado: "reservado" }]);
    expect(a.quedan(ANA)).toBe(2);
    // La firma ya venció: la fila espera una hora antes de volver a mirarla. Entonces se puede leer, y se devuelve.
    a.red.rpcsDeLectura = ["igual"];
    a.correr(3_600_000);
    await a.terminar();
    expect(a.filas()).toMatchObject([{ estado: "devuelto" }]);
    // Un fallo: queda en el aire hasta que se pueda leer, y entonces es fallo.
    const b = await montarSello();
    const cb = b.cuentaDe(ANA_PASSKEY, ANA);
    b.darSorteos(ANA);
    b.red.desenlace = "falla";
    const pb = b.pedido(ANA_PASSKEY, cb);
    b.red.rpcsDeLectura = ["sin-sorteos"];
    b.red.antesDeConsultar = () => (b.red.ledger = pb.vence + 1);
    await b.llamar(b.cuerpo(pb));
    await b.libres();
    expect(b.filas()).toMatchObject([{ estado: "enviado" }]);
    b.red.rpcsDeLectura = ["igual"];
    await b.terminar();
    expect(b.filas()).toMatchObject([{ estado: "fallo" }]);
  });

  it("un RPC atrasado, con un ledger anterior al vencimiento de la firma, no cuenta para decir que el sorteo no está sellado", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    await m.llamar(m.cuerpo(p));
    await m.libres();
    // El tercero selló con esta entrada dos ledgers antes del vencimiento. El RPC atrasado todavía no lo ve, y el que está al día
    // no contesta la lectura de los sorteos.
    m.red.sellarEnElContrato(p.func, 77n, p.vence - 2);
    m.red.rpcsDeLectura = [{ ledger: p.vence - 5 }, "sin-sorteos"];
    m.red.ledger = p.vence + 1;
    m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
    expect(m.quedan(ANA)).toBe(2);
    // El que está al día contesta (la fila, con la firma vencida, se vuelve a mirar en una hora): sellado, queda ajeno con su número.
    m.red.rpcsDeLectura = [{ ledger: p.vence - 5 }, "igual"];
    m.correr(3_600_000);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno", sorteo: "77" }]);
  });

  it("un sello con el sorteo probado en el contrato queda ajeno en el mismo tramo, sin devolver el derecho, también pasadas las 24 horas", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    m.red.sellarEnElContrato(p.func, 77n, p.vence - 3);
    await m.llamar(m.cuerpo(p));
    await m.libres();
    m.red.ledger = p.vence + 1;
    m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno", sorteo: "77" }]);
    // Ya no hay nada que mirar: la alarma no tiene que volver por él.
    expect(await m.terminar()).toBeNull();
    m.correr(AJENO_POR_VER_MS + 1);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno", sorteo: "77" }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(m.cuantos("sellos_portero", `organizador = '${cuenta}'`)).toBe(1);
    expect(await m.consultar(cuenta, "42")).toEqual({ estado: 200, cuerpo: { estado: "ajeno", sorteo: "77", venceLedger: p.vence } });
  });

  it("un ajeno-por-ver sin número (el nonce usado antes de vencer): a las 24 horas lee el contrato, si aparece queda ajeno, y sin lectura vuelve a mirar en una hora", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    await m.llamar(m.cuerpo(p));
    await m.libres();
    // El tercero metió la entrada: su nonce está gastado y su sorteo es el 77.
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    m.red.sellarEnElContrato(p.func, 77n, m.red.ledger - 1);
    m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver", sorteo: null }]);
    // A las 24 horas, sin ninguna lectura que sirva: no devuelve, y vuelve a mirar en una hora.
    m.correr(AJENO_POR_VER_MS);
    m.red.lecturaSinRed = true;
    const cuando = await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(cuando).toBe(m.ahora() + 3_600_000);
    // Se puede leer: el sorteo aparece, queda ajeno con su número y el derecho no vuelve.
    m.red.lecturaSinRed = false;
    m.red.ledger = p.vence + 1;
    m.correr(3_600_000);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno", sorteo: "77" }]);
    expect(m.quedan(ANA)).toBe(2);
  });

  it("si la ventana de 100 sorteos se llena sin cerrar, sigue con la siguiente, hasta 10: el sorteo del tercero en el número 230 aparece", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    await m.llamar(m.cuerpo(p));
    await m.libres();
    const otro = m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 99 } }).func;
    for (let n = 77n; n < 230n; n++) m.red.sellarEnElContrato(otro, n, p.vence - 20);
    m.red.sellarEnElContrato(p.func, 230n, p.vence - 3);
    m.red.ledger = p.vence + 1;
    m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno", sorteo: "230" }]);
  });

  it("si las 10 ventanas no cierran, la fila sigue en el aire: a los 3 días de su max_time se avisa una sola vez, cuenta en sellosSinDecidir y la alarma la mira una vez por hora", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    await m.llamar(m.cuerpo(p));
    await m.libres();
    const otro = m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 99 } }).func;
    for (let n = 77n; n < 77n + 1_000n; n++) m.red.sellarEnElContrato(otro, n, p.vence - 20);
    m.red.ledger = p.vence + 1;
    const maxTime = Number((m.filas()[0] as { max_time: number }).max_time);
    m.red.cierreDeConsulta = maxTime + MARGEN_DEVUELTO_S + 1;
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
    expect(sellosSinDecidir(m.sql, m.ahora())).toBe(0);
    // Tres días después de su max_time: un solo aviso, y cuenta para quien opera.
    m.correr(3 * DIA + 60_000);
    const avisos = () => m.eventos.filter(([e]) => e === "sello-sin-decidir").length;
    const cuando = await m.terminar();
    expect(avisos()).toBe(1);
    expect(sellosSinDecidir(m.sql, m.ahora())).toBe(1);
    expect(cuando).toBe(m.ahora() + 3_600_000);
    // En la misma hora no se la vuelve a mirar ni se avisa otra vez.
    const consultas = m.red.consultados.length;
    await m.terminar();
    expect(m.red.consultados).toHaveLength(consultas);
    expect(avisos()).toBe(1);
    // Una hora después se la mira de nuevo, sin otro aviso.
    m.correr(3_600_000);
    await m.terminar();
    expect(m.red.consultados.length).toBeGreaterThan(consultas);
    expect(avisos()).toBe(1);
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
  });

  it("un ajeno que vio la simulación (sin sobre): a las 24 horas busca su sorteo hacia atrás desde el NextId; si aparece queda ajeno sin devolver, se devuelve solo si llega al número 1 con todo leído, y un contrato sin sorteos no decide nada", async () => {
    const casos = [
      ["aparece", "ajeno", 2],
      ["llega al número 1 con todos los sorteos leídos y sin el suyo", "devuelto", 3],
      ["un contrato sin ningún sorteo", "ajeno-por-ver", 2],
    ] as const;
    for (const [nombre, esperado, quedan] of casos) {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      const p = m.pedido(ANA_PASSKEY, cuenta);
      const otro = m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 99 } }).func;
      // El tercero ya metió la entrada antes de que el portero mandara nada: su nonce está gastado.
      m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
      if (nombre === "aparece") {
        for (let n = 70n; n < 80n; n++) m.red.sellarEnElContrato(otro, n, p.vence - 200);
        m.red.sellarEnElContrato(p.func, 80n, m.red.ledger - 2);
        for (let n = 81n; n < 86n; n++) m.red.sellarEnElContrato(otro, n, m.red.ledger - 1);
      } else if (nombre === "llega al número 1 con todos los sorteos leídos y sin el suyo") {
        for (let n = 1n; n < 80n; n++) m.red.sellarEnElContrato(otro, n, p.vence - 200);
      }
      expect(await m.llamar(m.cuerpo(p)), nombre).toMatchObject({ estado: 200, cuerpo: { estado: "ajeno" } });
      expect(m.filas(), nombre).toMatchObject([{ estado: "ajeno-por-ver", xdr_bump: null, sorteo: null }]);
      m.correr(AJENO_POR_VER_MS);
      m.red.ledger = p.vence + 100;
      await m.terminar();
      expect(m.filas(), nombre).toMatchObject([{ estado: esperado, ...(esperado === "ajeno" ? { sorteo: "80" } : {}) }]);
      expect(m.quedan(ANA), nombre).toBe(quedan);
    }
  });

  it("hacia atrás, un sorteo de otro sellado antes de vence_ledger menos 120 no corta la búsqueda: sigue de largo hasta el de la misma intención, que queda ajeno sin devolver el derecho", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const otro = m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 99 } }).func;
    // La entrada se firmó con un vencimiento lejano y un tercero la usó mucho antes de que llegara al portero (el tope de 120
    // ledgers se mide al recibir el pedido, no al firmar): su sorteo es el 50, sellado 5.000 ledgers antes del vencimiento. Los
    // que siguen, de otra intención, también son de antes de vence_ledger menos 120.
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    for (let n = 1n; n < 50n; n++) m.red.sellarEnElContrato(otro, n, p.vence - 6_000);
    m.red.sellarEnElContrato(p.func, 50n, p.vence - 5_000);
    for (let n = 51n; n < 80n; n++) m.red.sellarEnElContrato(otro, n, p.vence - 4_000);
    expect(await m.llamar(m.cuerpo(p))).toMatchObject({ estado: 200, cuerpo: { estado: "ajeno" } });
    m.correr(AJENO_POR_VER_MS);
    m.red.ledger = p.vence + 100;
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno", sorteo: "50" }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(m.cuantos("sellos_portero", `organizador = '${cuenta}'`)).toBe(1);
  });

  it("hacia atrás, si las 10 ventanas no llegan al número 1 no se devuelve: sigue ajeno-por-ver, se avisa una sola vez a los 3 días y cuenta en sellosSinDecidir", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const otro = m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 99 } }).func;
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    // 1.100 sorteos de otra intención, todos de antes de vence_ledger menos 120: diez ventanas de 100 no llegan al número 1.
    for (let n = 1n; n <= 1_100n; n++) m.red.sellarEnElContrato(otro, n, p.vence - 4_000);
    expect(await m.llamar(m.cuerpo(p))).toMatchObject({ estado: 200, cuerpo: { estado: "ajeno" } });
    m.correr(AJENO_POR_VER_MS);
    m.red.ledger = p.vence + 100;
    const cuando = await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver", sorteo: null }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(cuando).toBe(m.ahora() + 3_600_000);
    // A los 3 días, un solo aviso, y cuenta para quien opera. El derecho sigue sin volver.
    const avisos = () => m.eventos.filter(([e]) => e === "sello-sin-decidir").length;
    m.correr(2 * DIA + 120_000);
    await m.terminar();
    expect(avisos()).toBe(1);
    expect(sellosSinDecidir(m.sql, m.ahora())).toBe(1);
    m.correr(3_600_000);
    await m.terminar();
    expect(avisos()).toBe(1);
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver", sorteo: null }]);
    expect(m.quedan(ANA)).toBe(2);
  });

  it("hacia atrás, si llega al número 1 pero un sorteo no está en la lectura no se puede negar: no se devuelve hasta leerlo entero", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const otro = m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 99 } }).func;
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    // Del 1 al 79, de otra intención y dentro de la vida de la firma, salvo el 40, que ningún RPC trae (archivado, por ejemplo).
    for (let n = 1n; n < 80n; n++) if (n !== 40n) m.red.sellarEnElContrato(otro, n, p.vence - 100);
    expect(await m.llamar(m.cuerpo(p))).toMatchObject({ estado: 200, cuerpo: { estado: "ajeno" } });
    m.correr(AJENO_POR_VER_MS);
    m.red.ledger = p.vence + 100;
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver", sorteo: null }]);
    expect(m.quedan(ANA)).toBe(2);
    // La lectura trae el 40 (de otro): llega al 1 con todo leído y sin el suyo, y el derecho vuelve.
    m.red.sellarEnElContrato(otro, 40n, p.vence - 100);
    m.correr(3_600_000);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "devuelto" }]);
    expect(m.quedan(ANA)).toBe(3);
  });

  it("un ajeno que vio la simulación, sin ninguna lectura de después de ese ledger: no se devuelve, se avisa una vez a los 3 días, desde ahí se mira una vez por día, y cuando se puede leer decide", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    m.red.sellarEnElContrato(p.func, 80n, m.red.ledger - 2);
    await m.llamar(m.cuerpo(p));
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
    // A las 24 horas, todos los RPC siguen en el ledger en que la simulación vio el nonce usado: ninguna lectura sirve.
    m.correr(AJENO_POR_VER_MS);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
    expect(m.quedan(ANA)).toBe(2);
    // A los 3 días, un solo aviso, y cuenta para quien opera. Desde ahí se mira una vez por día: su búsqueda lee en todos los RPC.
    const avisos = () => m.eventos.filter(([e]) => e === "sello-sin-decidir").length;
    m.correr(2 * DIA + 120_000);
    const cuando = await m.terminar();
    expect(avisos()).toBe(1);
    expect(sellosSinDecidir(m.sql, m.ahora())).toBe(1);
    expect(cuando).toBe(m.ahora() + DIA);
    // Ya se puede leer, pero dos horas después todavía no se la vuelve a mirar.
    m.red.ledger = p.vence + 100;
    const lecturas = m.red.lecturasEnTodos.length;
    m.correr(2 * 3_600_000);
    await m.terminar();
    expect(m.red.lecturasEnTodos).toHaveLength(lecturas);
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
    expect(avisos()).toBe(1);
    // Al día de la última mirada: el sorteo aparece, ajeno con su número, y el derecho no vuelve.
    m.correr(DIA);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno", sorteo: "80" }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(sellosSinDecidir(m.sql, m.ahora())).toBe(0);
    expect(avisos()).toBe(1);
  });

  it("los ajeno-por-ver que no se pueden decidir no tapan a los demás: con 51, las 50 más viejas sin decidir, la 51 se atiende en la vuelta siguiente", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    // 50 ajenos sin número, de un día antes, cuya búsqueda no se puede decidir: ningún RPC da una lectura de después de su `visto`.
    for (let i = 0; i < 50; i++) {
      m.sql.exec(
        [
          "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, max_time, selladora, secuencia, hash_interno,",
          "hash_externo, xdr_bump, estado, sorteo, creado, actualizado, visto) VALUES (?, ?, ?, 'r', ?, 1, 'h', ?, NULL, NULL, NULL, ?, NULL, NULL, 'ajeno-por-ver', NULL, ?, ?, ?)",
        ].join(" "),
        cuenta,
        String(1_000 + i),
        ANA,
        `intencion-${i}`,
        m.red.ledger,
        (i + 1).toString(16).padStart(64, "0"),
        m.ahora() - DIA,
        m.ahora() - DIA,
        1_000_000_000,
      );
    }
    // La 51, la más nueva: el ajeno que vio la simulación, cuyo sorteo sí está en el contrato.
    const p = m.pedido(ANA_PASSKEY, cuenta);
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    m.red.sellarEnElContrato(p.func, 80n, m.red.ledger - 2);
    expect(await m.llamar(m.cuerpo(p))).toMatchObject({ estado: 200, cuerpo: { estado: "ajeno" } });
    m.correr(AJENO_POR_VER_MS);
    m.red.ledger = p.vence + 100;
    const deLa51 = () => m.sql.exec("SELECT estado, sorteo FROM sellos_llave WHERE nonce = ?", p.nonce).toArray();
    // La primera vuelta mira las 50 más viejas, que no se deciden.
    await m.terminar();
    expect(m.cuantos("sellos_llave", "estado = 'ajeno-por-ver' AND revisado IS NOT NULL AND nonce <> '42'")).toBe(50);
    expect(deLa51()).toEqual([{ estado: "ajeno-por-ver", sorteo: null }]);
    // La siguiente ya no las toma (se miraron hace menos de una hora) y llega a la 51: su sorteo aparece y queda ajeno.
    await m.terminar();
    expect(deLa51()).toEqual([{ estado: "ajeno", sorteo: "80" }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(m.cuantos("sellos_llave", "estado = 'ajeno-por-ver'")).toBe(50);
  });

  it("una fila que la vuelta no alcanzó a mirar (sin revisado) vuelve enseguida, no en una hora: un ajeno sin número de más de 24 horas y una en el aire de más de tres días", async () => {
    // Un ajeno sin número que ya cumplió 24 horas, con la hora límite de la vuelta vencida: no se lo mira.
    const a = await montarSello();
    const ca = a.cuentaDe(ANA_PASSKEY, ANA);
    a.darSorteos(ANA);
    const pa = a.pedido(ANA_PASSKEY, ca);
    a.red.noncesUsados.add(claveDelNonce(ca, pa.nonce));
    await a.llamar(a.cuerpo(pa));
    a.correr(AJENO_POR_VER_MS);
    expect(await a.terminar({ presupuestoMs: 0 })).toBe(a.ahora());
    expect(a.filas()).toMatchObject([{ estado: "ajeno-por-ver", revisado: null }]);
    // Una en el aire de más de tres días, igual.
    const b = await montarSello();
    const cb = b.cuentaDe(ANA_PASSKEY, ANA);
    b.darSorteos(ANA);
    b.red.envio = "corte";
    b.red.desenlace = "nada";
    await b.llamar(b.cuerpo(b.pedido(ANA_PASSKEY, cb)));
    await b.libres();
    b.correr(3 * DIA + 120_000);
    expect(await b.terminar({ presupuestoMs: 0 })).toBe(b.ahora());
    expect(b.filas()).toMatchObject([{ estado: "reservado", revisado: null }]);
  });

  it("las filas en el aire, que tienen la plata reservada, van antes que la búsqueda de un ajeno sin número: con un RPC lento, esa búsqueda no les come la hora límite", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    // Un ajeno sin número de hace 24 horas, que la vuelta va a buscar en el contrato.
    const ajeno = m.pedido(ANA_PASSKEY, cuenta);
    m.red.noncesUsados.add(claveDelNonce(cuenta, ajeno.nonce));
    await m.llamar(m.cuerpo(ajeno));
    m.correr(AJENO_POR_VER_MS);
    // Y un sello en el aire que la red ya tiene.
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 9n, datos: { cantidad: 12 } })));
    await m.libres();
    const fila = (nonce: string) => m.sql.exec("SELECT estado, sorteo, revisado FROM sellos_llave WHERE nonce = ?", nonce).toArray()[0] as { estado: string; sorteo: string | null; revisado: number | null };
    const hash = String((m.sql.exec("SELECT hash_interno FROM sellos_llave WHERE nonce = '9'").toArray()[0] as { hash_interno: string }).hash_interno);
    m.red.fijar(hash, { status: "SUCCESS", ledger: m.red.ledger, feeCharged: 1, retorno: xdr.ScVal.scvU64(5n).toXdr("base64") });
    // Cada lectura de entradas tarda toda la hora límite de una vuelta.
    const leer = m.red.leerEnTodos.bind(m.red);
    m.red.leerEnTodos = async (...a: Parameters<typeof leer>) => {
      m.correr(10_000);
      return leer(...a);
    };
    m.red.ledger = ajeno.vence + 100;
    await m.terminar();
    // El sello en el aire se cerró, y con lo que quedó de la vuelta se miró el ajeno.
    expect(fila("9")).toMatchObject({ estado: "ok", sorteo: "5" });
    expect(fila("42")).toMatchObject({ estado: "ajeno-por-ver", sorteo: null });
    expect(fila("42").revisado).not.toBeNull();
  });

  it("si el servicio pide el sorteo mientras la búsqueda hacia atrás está en vuelo, el derecho no vuelve: el sello queda ajeno", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const otro = m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 99 } }).func;
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    // Del 1 al 79, de otra intención y todos legibles: la búsqueda llega al número 1 sin el suyo y lo negaría.
    for (let n = 1n; n < 80n; n++) m.red.sellarEnElContrato(otro, n, p.vence - 100);
    expect(await m.llamar(m.cuerpo(p))).toMatchObject({ estado: 200, cuerpo: { estado: "ajeno" } });
    const hash = String((m.filas()[0] as { hash_interno: string }).hash_interno);
    m.correr(AJENO_POR_VER_MS);
    m.red.ledger = p.vence + 100;
    // Mientras la búsqueda lee, el servicio sortea esa lista con este sello (lo que hace `/v1/sorteo`).
    const lim = { maxSellos: 20, maxSorteos: 40, topeGeneral: 8e7, reservaSorteo: 100_000 };
    const leer = m.red.leerEnTodos.bind(m.red);
    let pedido = false;
    m.red.leerEnTodos = async (...a: Parameters<typeof leer>) => {
      if (!pedido) {
        pedido = true;
        expect(m.cupos.reservar({ hash: "d".repeat(64), cuenta, metodo: "draw", estimado: 50_000, vence: 1, selloHash: hash, titular: ANA }, m.ahora(), lim)).toMatchObject({ ok: true });
      }
      return leer(...a);
    };
    await m.terminar();
    expect(pedido).toBe(true);
    expect(m.filas()).toMatchObject([{ estado: "ajeno", sorteo: null }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(m.cupos.sorteoDelSello(hash)).toMatchObject({ hash: "d".repeat(64) });
    expect(m.cuantos("sellos_portero", `organizador = '${cuenta}'`)).toBe(1);
  });

  it("las filas en el aire sin decidir que se miraron hace menos de una hora no tapan a las nuevas: con 21, la nueva se mira en la misma vuelta", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    // 20 en el aire desde hace cinco días sin poder decidirse, miradas hace diez minutos.
    for (let i = 0; i < 20; i++) {
      m.sql.exec(
        [
          "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, max_time, selladora, secuencia, hash_interno,",
          "hash_externo, xdr_bump, estado, sorteo, creado, actualizado, revisado) VALUES (?, ?, ?, 'r', ?, 1, 'h', ?, ?, NULL, NULL, ?, NULL, NULL, 'reservado', NULL, ?, ?, ?)",
        ].join(" "),
        cuenta,
        String(1_000 + i),
        ANA,
        `intencion-${i}`,
        m.red.ledger,
        Math.floor(m.ahora() / 1000) - 5 * 86_400,
        (i + 1).toString(16).padStart(64, "0"),
        m.ahora() - 5 * DIA,
        m.ahora() - 600_000,
        m.ahora() - 600_000,
      );
    }
    // Y una nueva, con la plata reservada, que la red ya tiene.
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)));
    await m.libres();
    const hash = String((m.sql.exec("SELECT hash_interno FROM sellos_llave WHERE nonce = '42'").toArray()[0] as { hash_interno: string }).hash_interno);
    m.red.fijar(hash, { status: "SUCCESS", ledger: m.red.ledger, feeCharged: 1, retorno: xdr.ScVal.scvU64(5n).toXdr("base64") });
    const antes = m.red.consultados.length;
    await m.terminar();
    expect(m.sql.exec("SELECT estado, sorteo FROM sellos_llave WHERE nonce = '42'").toArray()).toEqual([{ estado: "ok", sorteo: "5" }]);
    // Las atascadas no se consultaron: vuelven a mirarse a la hora de su última mirada.
    expect(m.red.consultados.slice(antes)).toEqual([hash]);
  });

  it("un ajeno-por-ver mirado hace menos de una hora pasa a ajeno en la vuelta siguiente si el servicio ya pidió su sorteo", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    await m.llamar(m.cuerpo(p));
    const hash = String((m.filas()[0] as { hash_interno: string }).hash_interno);
    // A las 24 horas se lo mira y no se puede leer: queda revisado.
    m.correr(AJENO_POR_VER_MS);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
    expect((m.filas()[0] as { revisado: number | null }).revisado).not.toBeNull();
    // Un minuto después el servicio sortea esa lista con este sello: la vuelta siguiente lo deja ajeno, sin esperar la hora.
    m.correr(60_000);
    const lim = { maxSellos: 20, maxSorteos: 40, topeGeneral: 8e7, reservaSorteo: 100_000 };
    expect(m.cupos.reservar({ hash: "d".repeat(64), cuenta, metodo: "draw", estimado: 50_000, vence: 1, selloHash: hash, titular: ANA }, m.ahora(), lim)).toMatchObject({ ok: true });
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno" }]);
    expect(m.quedan(ANA)).toBe(2);
  });

  it("los ajenos de menos de 24 horas no ocupan los lugares de la vuelta: el que toca mirar se mira, y la alarma no gira por los jóvenes", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    // El que toca mirar: el ajeno que vio la simulación, con su sorteo en el contrato.
    const p = m.pedido(ANA_PASSKEY, cuenta);
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    m.red.sellarEnElContrato(p.func, 80n, m.red.ledger - 2);
    await m.llamar(m.cuerpo(p));
    // A las 24 horas se lo mira sin ninguna lectura que sirva: queda revisado.
    m.correr(AJENO_POR_VER_MS);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "ajeno-por-ver" }]);
    // 50 ajenos jóvenes, de dos horas después de él: todavía no cumplieron sus 24 horas.
    for (let i = 0; i < 50; i++) {
      m.sql.exec(
        [
          "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, max_time, selladora, secuencia, hash_interno,",
          "hash_externo, xdr_bump, estado, sorteo, creado, actualizado, visto) VALUES (?, ?, ?, 'r', ?, 1, 'h', ?, NULL, NULL, NULL, ?, NULL, NULL, 'ajeno-por-ver', NULL, ?, ?, ?)",
        ].join(" "),
        cuenta,
        String(1_000 + i),
        ANA,
        `intencion-${i}`,
        m.red.ledger,
        (i + 1).toString(16).padStart(64, "0"),
        T + 2 * 3_600_000,
        T + 2 * 3_600_000,
        1_000_000_000,
      );
    }
    // Una hora después de su mirada ya se puede leer: se lo mira, su sorteo aparece y queda ajeno.
    m.correr(3_600_000);
    m.red.ledger = p.vence + 100;
    const cuando = await m.terminar();
    expect(m.sql.exec("SELECT estado, sorteo FROM sellos_llave WHERE nonce = ?", p.nonce).toArray()).toEqual([{ estado: "ajeno", sorteo: "80" }]);
    // Los jóvenes se miran recién a sus 24 horas: la alarma no vuelve antes por ellos.
    expect(cuando).toBe(T + 26 * 3_600_000);
    expect(m.cuantos("sellos_llave", "estado = 'ajeno-por-ver' AND revisado IS NULL")).toBe(50);
  });

  it("un ajeno sin sobre guarda el contrato de su pedido y busca su sorteo ahí, aunque la configuración de hoy apunte a otro (redesplegado)", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const otro = m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 99 } }).func;
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    // El tercero selló con esta entrada en el contrato del pedido: el 80.
    m.red.sellarEnElContrato(p.func, 80n, m.red.ledger - 2);
    await m.llamar(m.cuerpo(p));
    // El contrato de hoy es otro, nuevo, con sus propios sorteos (ninguno de esta lista) que se leen enteros hasta el 1.
    const NUEVO = StrKey.encodeContract(hash(texto.encode("contrato-redesplegado")));
    for (let n = 1n; n < 5n; n++) m.red.sellarEnOtroContrato(NUEVO, otro, n, m.red.ledger - 1);
    m.correr(AJENO_POR_VER_MS);
    m.red.ledger = p.vence + 100;
    // Una vuelta de la alarma con el contrato de la configuración de hoy (antes, la búsqueda usaba ese).
    const conElDeHoy = { sql: m.sql, cupos: m.cupos, red: m.red, reloj: () => m.ahora(), contrato: NUEVO };
    await terminarSellos(conElDeHoy);
    expect(m.filas()).toMatchObject([{ estado: "ajeno", sorteo: "80" }]);
    expect(m.quedan(ANA)).toBe(2);
    // La fila guarda el contrato de su pedido.
    expect(m.filas()).toMatchObject([{ contrato: FILA.contrato }]);
  });

  it("una fila sin hash, que ninguna vuelta puede mirar, no hace volver a la alarma (ni un ajeno-por-ver ni una en el aire)", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    for (const [nonce, estado] of [
      ["1", "ajeno-por-ver"],
      ["2", "reservado"],
    ] as const) {
      m.sql.exec(
        "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, estado, creado, actualizado) VALUES (?, ?, ?, 'r', ?, 1, 'h', 9, ?, ?, ?)",
        cuenta,
        nonce,
        ANA,
        `intencion-${nonce}`,
        estado,
        m.ahora() - 2 * DIA,
        m.ahora() - 2 * DIA,
      );
    }
    expect(await m.terminar()).toBeNull();
  });

  it("una fila en el aire no se devuelve si el servicio pidió un sorteo con ese sello mientras la alarma leía la red: queda sin decidir, se vuelve a mirar en una hora y avisa", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    await m.llamar(m.cuerpo(p));
    await m.libres();
    const hash = String((m.filas()[0] as { hash_interno: string }).hash_interno);
    // La hora de cierre pasó y la firma venció sin su sorteo en el contrato: la fila se devolvería.
    m.red.cierreDeConsulta = Number((m.filas()[0] as { max_time: number }).max_time) + MARGEN_DEVUELTO_S + 1;
    m.red.ledger = p.vence + 1;
    // Mientras la alarma lee la red, el servicio sortea esa lista con este sello (un sorteo de la misma lista sellado por otra vía).
    const lim = { maxSellos: 20, maxSorteos: 40, topeGeneral: 8e7, reservaSorteo: 100_000 };
    const leer = m.red.leerEnTodos.bind(m.red);
    let pedido = false;
    m.red.leerEnTodos = async (...a: Parameters<typeof leer>) => {
      if (!pedido) {
        pedido = true;
        expect(m.cupos.reservar({ hash: "d".repeat(64), cuenta, metodo: "draw", estimado: 50_000, vence: 1, selloHash: hash, titular: ANA }, m.ahora(), lim)).toMatchObject({ ok: true });
      }
      return leer(...a);
    };
    const cuando = await m.terminar();
    expect(pedido).toBe(true);
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(m.cupos.sorteoDelSello(hash)).toMatchObject({ hash: "d".repeat(64) });
    expect(m.cuantos("sellos_portero", `organizador = '${cuenta}'`)).toBe(1);
    // No puede cambiar sola: la alarma no gira por ella. Se la vuelve a mirar en una hora, no en cada vuelta.
    expect(cuando).toBe(m.ahora() + 3_600_000);
    const consultas = m.red.consultados.length;
    await m.terminar();
    expect(m.red.consultados).toHaveLength(consultas);
    m.correr(3_600_000);
    await m.terminar();
    expect(m.red.consultados.length).toBeGreaterThan(consultas);
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
    // No hay prueba de que el sello entró: no pasa a ajeno. Sigue sin decidir, y a los tres días se avisa.
    const avisos = () => m.eventos.filter(([e]) => e === "sello-sin-decidir").length;
    m.correr(3 * DIA + 120_000);
    await m.terminar();
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
    expect(avisos()).toBe(1);
    expect(sellosSinDecidir(m.sql, m.ahora())).toBe(1);
    expect(m.quedan(ANA)).toBe(2);
  });

  it("una fila en el aire con la firma vencida cuyo sorteo el contrato no puede negar espera una hora entre miradas, y al cumplir sus tres días se mira y se avisa a tiempo", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    const p = m.pedido(ANA_PASSKEY, cuenta);
    await m.llamar(m.cuerpo(p));
    await m.libres();
    // 1.000 sorteos de otra intención desde el que reservó la simulación: las diez ventanas no cierran.
    const otro = m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 99 } }).func;
    for (let n = 77n; n < 77n + 1_000n; n++) m.red.sellarEnElContrato(otro, n, p.vence - 20);
    m.red.ledger = p.vence + 1;
    const maxTime = Number((m.filas()[0] as { max_time: number }).max_time);
    m.red.cierreDeConsulta = maxTime + MARGEN_DEVUELTO_S + 1;
    expect(await m.terminar()).toBe(m.ahora() + 3_600_000);
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
    // En la misma hora no se la vuelve a mirar.
    const consultas = m.red.consultados.length;
    await m.terminar();
    expect(m.red.consultados).toHaveLength(consultas);
    // Diez minutos antes de sus tres días se la mira, y la mirada siguiente es al cumplirlos, no una hora después.
    const tresDias = (maxTime + 3 * 86_400 + 1) * 1000;
    m.correr(tresDias - 600_000 - m.ahora());
    expect(await m.terminar()).toBe(tresDias);
    expect(m.red.consultados.length).toBeGreaterThan(consultas);
    const avisos = () => m.eventos.filter(([e]) => e === "sello-sin-decidir").length;
    expect(avisos()).toBe(0);
    m.correr(600_000);
    expect(await m.terminar()).toBe(m.ahora() + 3_600_000);
    expect(avisos()).toBe(1);
    expect(sellosSinDecidir(m.sql, m.ahora())).toBe(1);
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
    expect(m.quedan(ANA)).toBe(2);
  });

  it("el primer paso de los ajenos trae solo los que tienen número o un sorteo pedido: no pregunta uno por uno por los que esperan", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    // 30 ajenos que esperan sus 24 horas, sin número ni sorteo pedido.
    for (let i = 0; i < 30; i++) {
      m.sql.exec(
        [
          "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, max_time, selladora, secuencia, hash_interno,",
          "hash_externo, xdr_bump, estado, sorteo, creado, actualizado) VALUES (?, ?, ?, 'r', ?, 1, 'h', ?, NULL, NULL, NULL, ?, NULL, NULL, 'ajeno-por-ver', NULL, ?, ?)",
        ].join(" "),
        cuenta,
        String(1_000 + i),
        ANA,
        `intencion-${i}`,
        m.red.ledger,
        (i + 1).toString(16).padStart(64, "0"),
        m.ahora(),
        m.ahora(),
      );
    }
    // Y uno cuyo sorteo pidió el servicio.
    const p = m.pedido(ANA_PASSKEY, cuenta);
    m.red.noncesUsados.add(claveDelNonce(cuenta, p.nonce));
    await m.llamar(m.cuerpo(p));
    const hash = String((m.sql.exec("SELECT hash_interno FROM sellos_llave WHERE nonce = '42'").toArray()[0] as { hash_interno: string }).hash_interno);
    const lim = { maxSellos: 20, maxSorteos: 40, topeGeneral: 8e7, reservaSorteo: 100_000 };
    expect(m.cupos.reservar({ hash: "d".repeat(64), cuenta, metodo: "draw", estimado: 50_000, vence: 1, selloHash: hash, titular: ANA }, m.ahora(), lim)).toMatchObject({ ok: true });
    const preguntas = vi.spyOn(m.cupos, "sorteoDelSello");
    await m.terminar();
    expect(m.sql.exec("SELECT estado FROM sellos_llave WHERE nonce = '42'").toArray()).toEqual([{ estado: "ajeno" }]);
    expect(m.cuantos("sellos_llave", "estado = 'ajeno-por-ver'")).toBe(30);
    expect(preguntas).toHaveBeenCalledTimes(1);
  });

  it("con la hora límite de la vuelta vencida, no le pregunta nada a la red y la fila queda para la vuelta siguiente", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.envio = "corte";
    m.red.desenlace = "nada";
    await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)));
    await m.libres();
    const antes = m.red.consultados.length;
    await m.terminar({ presupuestoMs: 0 });
    expect(m.red.consultados).toHaveLength(antes);
    expect(m.filas()).toMatchObject([{ estado: "reservado" }]);
  });
});

describe("nunca de otra persona", () => {
  const casos: Array<[string, string, Record<string, unknown>]> = [
    ["una cuenta sin fila", "ninguna", { estado: 403, cuerpo: { motivo: "llave-desconocida" } }],
    ["una cuenta perdida", "perdida", { estado: 403, cuerpo: { motivo: "llave-perdida" } }],
    ["una cuenta alterada", "alterada", { estado: 409, cuerpo: { motivo: "cuenta-alterada" } }],
    ["una cuenta que se está creando", "creando", { estado: 403, cuerpo: { motivo: "llave-desconocida" } }],
    ["una cuenta rechazada", "rechazada", { estado: 403, cuerpo: { motivo: "llave-desconocida" } }],
  ];
  for (const [nombre, estado, esperado] of casos) {
    it(`${nombre}: ${JSON.stringify(esperado)} sin gastar nada`, async () => {
      const m = await montarSello();
      const cuenta = estado === "ninguna" ? cuentaEnLaRed(ANA_PASSKEY).cuenta : m.cuentaDe(ANA_PASSKEY, ANA, estado);
      m.darSorteos(ANA);
      expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual(esperado);
      expect(m.cuantos("uso")).toBe(0);
      expect(m.red.simulacionesDelSello).toHaveLength(0);
    });
  }

  it("la persona bloqueada: 403 bloqueada", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.sql.exec("UPDATE personas SET bloqueada = 1 WHERE persona = ?", ANA);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 403, cuerpo: { motivo: "bloqueada" } });
  });

  const firmas: Array<[string, (m: Awaited<ReturnType<typeof montarSello>>, cuenta: string) => ReturnType<Awaited<ReturnType<typeof montarSello>>["pedido"]>, string]> = [
    ["firmada por otra passkey que se declara como la de la cuenta", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { firmaCon: BETO_PASSKEY } }), "curva"],
    ["con el firmante de otra passkey", (m, c) => m.pedido(BETO_PASSKEY, c), "firmante"],
    ["con otro verificador", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { verificador: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A" } }), "firmante"],
    ["desde otro origen", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { origen: "https://otro.example" } }), "origen"],
    ["cruzada (un marco de otro sitio)", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { clienteDeMas: { crossOrigin: true } } }), "origen"],
    ["para otro RP ID", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { rpId: "otro.example" } }), "rp"],
    ["sin la verificación de la persona", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { banderas: 0x01 } }), "banderas"],
    ["sin la presencia de la persona", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { banderas: 0x04 } }), "banderas"],
    ["respaldada sin poder respaldarse", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { banderas: 0x15 } }), "banderas"],
    ["con un JSON del cliente de más de 1024 bytes", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { clienteDeMas: { relleno: "x".repeat(1100) } } }), "forma"],
    ["de una creación y no de un desbloqueo", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { tipo: "webauthn.create" } }), "forma"],
    ["sobre otro desafío (los argumentos cambiaron después de firmar)", (m, c) => m.pedido(ANA_PASSKEY, c, { firma: { desafio: hash(texto.encode("otro")) } }), "desafio"],
  ];
  for (const [nombre, armar, razon] of firmas) {
    it(`una firma ${nombre}: 400 firma ${razon}, sin llamar a la red`, async () => {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      expect(await m.llamar(m.cuerpo(armar(m, cuenta)))).toEqual({ estado: 400, cuerpo: { motivo: "firma", razon } });
      expect(m.red.simulacionesDelSello).toHaveLength(0);
      expect(m.cuantos("uso")).toBe(0);
    });
  }

  it("los argumentos cambiados después de firmar, en la llamada y en la raíz: la firma no es de esta entrada", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const firmado = m.pedido(ANA_PASSKEY, cuenta);
    // Otro pedido con otra cantidad, con la firma del primero pegada.
    const otro = m.pedido(ANA_PASSKEY, cuenta, { datos: { cantidad: 11 } });
    const firmaVieja = xdr.SorobanAuthorizationEntry.fromXdr(firmado.auth, "base64");
    const entradaNueva = xdr.SorobanAuthorizationEntry.fromXdr(otro.auth, "base64");
    const conFirmaVieja = new xdr.SorobanAuthorizationEntry({ credentials: firmaVieja.credentials, rootInvocation: entradaNueva.rootInvocation });
    expect(await m.llamar({ cuenta, func: otro.func, auth: conFirmaVieja.toXdr("base64") })).toEqual({ estado: 400, cuerpo: { motivo: "firma", razon: "desafio" } });
  });

  it("una pérdida o una alteración metidas mientras se simulaba: no se reserva, no se manda y la selladora queda libre", async () => {
    for (const [estado, esperado] of [
      ["perdida", { estado: 403, cuerpo: { motivo: "llave-perdida" } }],
      ["alterada", { estado: 409, cuerpo: { motivo: "cuenta-alterada" } }],
    ] as const) {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      m.red.antesDeSimular = () => {
        m.sql.exec("UPDATE cuentas_llave SET estado = ? WHERE cuenta = ?", estado, cuenta);
      };
      expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta))), estado).toEqual(esperado);
      expect(m.cuantos("uso"), estado).toBe(0);
      expect(m.cuantos("sellos_llave"), estado).toBe(0);
      expect(m.red.enviados, estado).toHaveLength(0);
      expect(m.quedan(ANA), estado).toBe(3);
      expect(m.deps.selladoras.libres(), estado).toBe(2);
    }
  });

  it("el estado de un sello que ya salió se contesta aunque la cuenta se haya marcado perdida después", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const r = await m.llamar(m.cuerpo(p));
    m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida' WHERE cuenta = ?", cuenta);
    expect(await m.llamar(m.cuerpo(p))).toEqual({ estado: 200, cuerpo: { estado: "enviado", hash: r.cuerpo.hash, nonce: "42" } });
    // Otro sello con esa cuenta, no.
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 9n, datos: { cantidad: 12 } })))).toEqual({ estado: 403, cuerpo: { motivo: "llave-perdida" } });
  });
});

describe("nunca el sorteo de otro", () => {
  it("reservar para una persona no toca los derechos, el cupo ni las filas de otra", async () => {
    const m = await montarSello();
    const deAna = m.cuentaDe(ANA_PASSKEY, ANA);
    m.cuentaDe(BETO_PASSKEY, BETO);
    m.darSorteos(ANA);
    m.darSorteos(BETO);
    const antes = m.sql.exec("SELECT * FROM derechos WHERE usuario = ?", BETO).toArray();
    await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, deAna)));
    await m.libres();
    expect(m.sql.exec("SELECT * FROM derechos WHERE usuario = ?", BETO).toArray()).toEqual(antes);
    expect(m.cupos.consultar(BETO, T, { maxSellos: 20, maxSorteos: 40 }).sellos).toBe(0);
    expect(m.sql.exec("SELECT titular FROM uso").toArray()).toEqual([{ titular: ANA }]);
    expect(m.quedan(ANA)).toBe(2);
    expect(m.quedan(BETO)).toBe(3);
  });

  it("los derechos del proveedor de una cuenta G nunca pagan un sello con la llave", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.cupos.otorgar({ usuario: "pollar-ana", cuenta: Keypair.random().publicKey(), origen: "cupon", ref: "cupon:x:pollar-ana", sorteos: 5, dias: 30 }, T);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 402, cuerpo: { motivo: "sin-sorteos", vencieron: 0 } });
  });
});

describe("topes, ronda y vencimiento: sin pagar nada", () => {
  it("sin sorteos y con los gratis del mes para pedir, el 402 lo dice; pedidos o con el gratis por mes apagado, no", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.sql.exec("UPDATE personas SET huella_correo = ? WHERE persona = ?", `c1:${"a".repeat(64)}`, ANA);
    const pedir = async () => (await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).cuerpo;
    expect(await pedir()).toEqual({ motivo: "sin-sorteos", vencieron: 0 });
    m.contexto.cfg = { ...m.cfg, gratisMes: true, gratisMesTope: 100 };
    expect(await pedir()).toEqual({ motivo: "sin-sorteos", vencieron: 0, regalo: true });
    const r = await atenderLlaveEnElObjeto({ ruta: "regalo", pedido: {}, sesion: (await emitirSesion(ANA, m.ahora(), m.contexto.claves.sesion)).sesion, anfitrion: "127.0.0.1", ip: "10.0.0.1" }, m.contexto);
    expect(r.cuerpo).toMatchObject({ dado: true });
    // Gastados todos este mes: no hay otros para pedir, y nada salió a la red.
    m.sql.exec("UPDATE derechos SET usados = sorteos");
    expect(await pedir()).toEqual({ motivo: "sin-sorteos", vencieron: 0 });
    expect(m.red.enviados).toHaveLength(0);
  });

  it("ronda-cerca (menos de 50 s entre el cierre del último ledger y la ronda), firma-vieja (menos de 20 ledgers) y vencimiento (más de 120)", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const ronda = m.datos().ronda;
    // La red ya va 45 s antes de la ronda.
    m.red.cierreS = horaDeLaRonda(ronda) - 49;
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 409, cuerpo: { motivo: "ronda-cerca" } });
    m.red.cierreS = horaDeLaRonda(ronda) - 50;
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 2n })))).toMatchObject({ estado: 502 });
    m.red.cierreS = Math.floor(T / 1000);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 3n, vence: m.red.ledger + 19 })))).toEqual({ estado: 409, cuerpo: { motivo: "firma-vieja" } });
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 4n, vence: m.red.ledger + 121 })))).toEqual({ estado: 400, cuerpo: { motivo: "vencimiento" } });
    expect(m.red.enviados).toHaveLength(1);
    expect(m.quedan(ANA)).toBe(3);
  });

  it("sin sorteos (402), con el cupo del mes lleno (429 cupo-mes) y con la bolsa llena (503 bolsa)", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 402, cuerpo: { motivo: "sin-sorteos", vencieron: 0 } });
    m.darSorteos(ANA, 50);
    m.cupos.fijarAjuste("llave_sellos_mes", "1", T);
    m.sql.exec("INSERT INTO cuentas (cuenta, mes, sellos, sorteos) VALUES (?, '2026-12', 1, 0)", ANA);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-mes", max: 1 } });
    m.cupos.fijarAjuste("llave_sellos_mes", "20", T);
    m.cupos.fijarAjuste("llave_bolsa_sello", "1", T);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 503, cuerpo: { motivo: "bolsa" } });
    expect(m.red.enviados).toHaveLength(0);
    expect(m.cuantos("uso")).toBe(0);
  });

  it("la pausa frena el sello nuevo (503 apagado pausa) pero no la consulta ni el estado de uno que ya salió", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const r = await m.llamar(m.cuerpo(p));
    m.cupos.fijarAjuste("llave_pausa", "1", T);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, { nonce: 7n, datos: { cantidad: 30 } })))).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pausa" } });
    expect(await m.llamar(m.cuerpo(p))).toMatchObject({ estado: 200, cuerpo: { hash: r.cuerpo.hash } });
    expect(await m.consultar(cuenta, "42")).toMatchObject({ estado: 200 });
  });
});

describe("el control en vivo y lo archivado", () => {
  it("una cuenta con otra regla: alterada (409), se marca y queda el evento para la vigilancia; no se paga nada", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.cuentas.set(cuenta, cuentaEnLaRed(ANA_PASSKEY, { reglas: 2 }).red);
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 409, cuerpo: { motivo: "cuenta-alterada" } });
    expect(m.sql.exec("SELECT estado FROM cuentas_llave").toArray()).toEqual([{ estado: "alterada" }]);
    expect(m.eventos.some(([e, d]) => e === "llave-alterada" && d?.motivo === "otra-regla")).toBe(true);
    expect(m.red.simulacionesDelSello).toHaveLength(0);
  });

  it("una lectura del control que no contesta: 502 red control, sin marcar nada", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.controlSinRed = true;
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "control" } });
    expect(m.sql.exec("SELECT estado FROM cuentas_llave").toArray()).toEqual([{ estado: "activa" }]);
  });

  it("una cuenta archivada no es alterada: sella, y lo propio archivado entra dentro de su tope", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    (m.red.cuentas.get(cuenta) as { archivada: boolean }).archivada = true;
    const { claveDeDato } = await import("./crear-prueba");
    m.red.archivadasDelSello = [claveDeDato(cuenta, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Rules")]))];
    m.red.recursos = 3_500_000;
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
    expect(m.sql.exec("SELECT estado FROM cuentas_llave").toArray()).toEqual([{ estado: "activa" }]);
  });

  it("quien vuelve años después con un pack que no vence sella igual: su cuenta se despierta con el sello y gasta uno", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.cupos.otorgar({ usuario: ANA, cuenta: null, origen: "paquete", ref: "orden:ABCD2345", sorteos: 10, dias: 0, pagador: "portero" }, Date.UTC(2024, 0, 1));
    (m.red.cuentas.get(cuenta) as { archivada: boolean }).archivada = true;
    const { claveDeDato } = await import("./crear-prueba");
    m.red.archivadasDelSello = [claveDeDato(cuenta, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Rules")]))];
    m.red.recursos = 3_500_000;
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
    expect(m.quedan(ANA)).toBe(9);
  });

  it("algo compartido archivado: 503 archivado sin pagar", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const { claveDeDato } = await import("./crear-prueba");
    m.red.archivadasDelSello = [claveDeDato(FILA.contrato, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Otro")]))];
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 503, cuerpo: { motivo: "archivado", que: "compartido" } });
    expect(m.cuantos("uso")).toBe(0);
    expect(m.eventos.some(([e]) => e === "error-archivado")).toBe(true);
  });
});

describe("lo que dice la simulación", () => {
  const casos: Array<[string, string, Record<string, unknown>]> = [
    ["un error del contrato del sorteo", "HostError: Error(Contract, #3)\n\nEvent log...", { estado: 400, cuerpo: { motivo: "fallaria", codigoContrato: 3 } }],
    ["la ronda muy cerca según la red", "HostError: Error(Contract, #5)", { estado: 400, cuerpo: { motivo: "fallaria", codigoContrato: 5 } }],
    ["el verificador no acepta la firma", "HostError: Error(Contract, #3118)", { estado: 400, cuerpo: { motivo: "firma", razon: "simulacion" } }],
    ["la autorización no pasa", "HostError: Error(Auth, InvalidAction)\n... Error(Contract, #5) ...", { estado: 400, cuerpo: { motivo: "firma", razon: "simulacion" } }],
    ["un nonce gastado que la red no confirma", "HostError: Error(Auth, ExistingValue)", { estado: 400, cuerpo: { motivo: "firma", razon: "simulacion" } }],
    ["el presupuesto", "HostError: Error(Budget, ExceededLimit)", { estado: 502, cuerpo: { motivo: "red", detalle: "simulacion" } }],
    ["algo sin forma de error", "algo raro", { estado: 502, cuerpo: { motivo: "red", detalle: "simulacion" } }],
  ];
  for (const [nombre, error, esperado] of casos) {
    it(`${nombre}: ${JSON.stringify(esperado)}, y fallaria siempre con su código`, async () => {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      m.red.simulacionDelSello = { error };
      expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual(esperado);
      expect(m.cuantos("uso")).toBe(0);
      expect(m.red.enviados).toHaveLength(0);
    });
  }

  it("un RPC viejo que pide restaurar aparte: 503 archivado sin pagar", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    m.red.simulacionDelSello = "restaurar";
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta)))).toEqual({ estado: 503, cuerpo: { motivo: "archivado", que: "compartido" } });
  });
});

describe("la purga y el contrato", () => {
  it("la purga de sellos_llave espera más que la ronda más lejana que acepta el contrato: una intención purgada ya no se puede sellar otra vez", () => {
    // El índice único de la intención cubre solo las filas que siguen en la tabla. Una fila se purga a los 35 días de creada, y
    // su ronda estaba a lo sumo `MAX_LEAD_SECS` después: purgada, esa ronda ya pasó, y el contrato (y la ruta, con `ronda-cerca`)
    // rechaza sellarla de nuevo. Si alguien sube el tope del contrato, esta prueba avisa.
    const lib = readFileSync(new URL("../../../../contracts/raffle/src/lib.rs", import.meta.url), "utf8");
    const m = /pub const MAX_LEAD_SECS: u64 = ([\d_ *]+);/.exec(lib);
    expect(m).not.toBeNull();
    const maxLeadS = (m?.[1] ?? "0")
      .split("*")
      .map((x) => Number(x.trim().replace(/_/g, "")))
      .reduce((a, b) => a * b, 1);
    expect(maxLeadS).toBe(30 * 86_400);
    expect(PURGA_SELLOS_MS).toBeGreaterThan((maxLeadS + VENTANA_SELLO_S + 3_600) * 1000);
  });
});
