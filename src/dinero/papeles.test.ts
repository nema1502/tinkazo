import { Networks, Transaction } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { USDC_MAINNET, USDC_TESTNET } from "../stellar/pagos";
import { AHORA_S, AYUDANTE, CASA, COBROS, COMISIONES, COSTO, DESTINO, DUENA, OTRA, quienFirma, RESERVAS, SECUENCIA } from "./ayuda-de-pruebas";
import { EMISOR_DEL_DOLAR, ESPERA_DE_LA_AYUDA_S, leerCasa, type Casa } from "./casa";
import { ErrorDePapel, type Nota, SALTO_DE_LA_AYUDA } from "./formas";
import { esSegundoDe, type Lectura, leerPapel, numeroSirve, type Papel } from "./leer";
import {
  armarAbrir,
  armarAyuda,
  armarCerrar,
  armarMandar,
  armarMandarPorAyuda,
  armarMandarXlm,
  armarQuitarAyuda,
  type EstadoDeLaCuenta,
  firmarPapel,
  motivosDeNoCerrar,
  reservaPropia,
  VALE_S,
} from "./papeles";

const cuenta = DUENA.publicKey();
const ayudante = AYUDANTE.publicKey();
const comun = { cuenta, secuencia: SECUENCIA, ahoraS: AHORA_S };
const estado: EstadoDeLaCuenta = { cuenta, secuencia: SECUENCIA, dolares: 125_000_000n, xlm: 0n, reserva: 0n, otrasMonedas: 0, firmantes: [cuenta], anotadas: 1, pagaPorOtras: 0, inmutable: false };
/** La primera ayuda de una cuenta: nunca se firmó otra. */
const primera = { cuenta, ayudante, secuencia: SECUENCIA, anterior: null, firmantes: [cuenta] };
const SIGUE = (BigInt(SECUENCIA) + 1n).toString();

function leido(l: Lectura): Papel {
  if (!l.ok) throw new Error(`no se leyó: ${l.razon}`);
  return l.papel;
}
function cierre(e: Partial<EstadoDeLaCuenta> = {}, casa = CASA) {
  const r = armarCerrar(casa, { estado: { ...estado, ...e }, destino: DESTINO, ahoraS: AHORA_S });
  if (!r.ok) throw new Error(`no se armó: ${r.motivos.join(" ")}`);
  return r;
}
/** Por qué no se armó, en una palabra. */
function porque(armar: () => unknown): string {
  try {
    armar();
  } catch (e) {
    if (e instanceof ErrorDePapel) return e.razon;
    throw e;
  }
  return "se armó";
}

describe("cada papel, armado y vuelto a leer", () => {
  it("abrir: lo empiezan las reservas y lo firman las dos", () => {
    const { sobre, hash } = armarAbrir(CASA, { ...comun, yaExiste: false });
    expect(leido(leerPapel(sobre, CASA))).toEqual({ tipo: "abrir", cuenta, hash, numero: SIGUE, venceS: AHORA_S + VALE_S, firmas: [], firmasDeMas: 0 });
    const suyo = firmarPapel(CASA, sobre, quienFirma(DUENA));
    expect(leido(leerPapel(suyo, CASA))).toMatchObject({ hash, firmas: [cuenta] });
    expect(leido(leerPapel(firmarPapel(CASA, suyo, quienFirma(RESERVAS)), CASA))).toMatchObject({ hash, firmas: [cuenta, CASA.reservas], firmasDeMas: 0 });
  });

  it("abrir una que ya existe: solo le pone la línea del dólar, y también lo firman las dos", () => {
    const { sobre, hash } = armarAbrir(CASA, { ...comun, yaExiste: true });
    const suyo = [DUENA, RESERVAS].reduce((s, k) => firmarPapel(CASA, s, quienFirma(k)), sobre);
    expect(leido(leerPapel(suyo, CASA))).toEqual({ tipo: "abrir-linea", cuenta, hash, numero: SIGUE, venceS: AHORA_S + VALE_S, firmas: [cuenta, CASA.reservas], firmasDeMas: 0 });
  });

  it.each<[string, Nota]>([
    ["sin nota", null],
    ["con un número", { tipo: "id", valor: "18446744073709551615" }],
    ["con un texto", { tipo: "texto", valor: "cuenta de Ñandú 12" }],
  ])("mandar, %s", (_que, nota) => {
    const { sobre, hash } = armarMandar(CASA, { ...comun, destino: DESTINO, monto: 1n, nota });
    expect(leido(leerPapel(sobre, CASA))).toEqual({
      tipo: "mandar", cuenta, destino: DESTINO, monto: 1n, nota, hash, numero: SIGUE, venceS: AHORA_S + VALE_S, firmas: [], firmasDeMas: 0,
    });
  });

  it("mandar con la firma de quien ayuda: lo empiezan las reservas, y lo firman ella y las reservas", () => {
    const { sobre, hash } = armarMandarPorAyuda(CASA, { ...comun, ayudante, destino: DESTINO, monto: 30_000_000n });
    const suyo = [RESERVAS, AYUDANTE].reduce((s, k) => firmarPapel(CASA, s, quienFirma(k)), sobre);
    expect(leido(leerPapel(suyo, CASA))).toEqual({
      tipo: "mandar-ayuda", cuenta, ayudante, destino: DESTINO, monto: 30_000_000n, nota: null, hash, numero: SIGUE, venceS: AHORA_S + VALE_S, firmas: [ayudante, CASA.reservas], firmasDeMas: 0,
    });
    // La cuenta de la dueña no lo empieza: el número que gasta es el de las reservas, y los dos pagos salen de la cuenta de ella.
    const t = new Transaction(sobre, Networks.PUBLIC);
    expect(t.source).toBe(CASA.reservas);
    expect(t.operations).toMatchObject([{ type: "payment", source: cuenta, destination: DESTINO }, { type: "payment", source: cuenta, destination: COBROS }]);
    const mandar = (d: object) => porque(() => armarMandarPorAyuda(CASA, { ...comun, ayudante, destino: DESTINO, monto: 1n, ...d }));
    expect([mandar({ ayudante: cuenta }), mandar({ ayudante: COMISIONES }), mandar({ destino: cuenta }), mandar({ destino: COBROS }), mandar({ monto: 0n })]).toEqual(["ayudante", "ayudante", "destino", "destino", "monto"]);
  });

  it("sacar todo y cerrar: llega todo menos el costo", () => {
    const { papel, llega } = cierre();
    expect(llega).toBe(120_000_000n);
    expect(leido(leerPapel(papel.sobre, CASA))).toMatchObject({ tipo: "cerrar", cuenta, destino: DESTINO, monto: 120_000_000n, nota: null, hash: papel.hash });
  });

  it("cerrar una cuenta ya vacía, y cerrar sin costo si la configuración lo dice", () => {
    expect(leido(leerPapel(cierre({ dolares: 0n }).papel.sobre, CASA))).toMatchObject({ tipo: "cerrar", monto: 0n });
    const gratis: Casa = { ...CASA, costo: 0n };
    const { papel, llega } = cierre({}, gratis);
    expect(llega).toBe(estado.dolares);
    expect(leido(leerPapel(papel.sobre, gratis))).toMatchObject({ tipo: "cerrar", monto: estado.dolares });
    expect(leerPapel(papel.sobre, CASA)).toEqual({ ok: false, razon: "distinto" });
  });

  it("los dos de la ayuda son pareja y no vencen", () => {
    const { empezar, sumar } = armarAyuda(CASA, primera);
    const uno = leido(leerPapel(empezar.sobre, CASA));
    const dos = leido(leerPapel(sumar.sobre, CASA));
    expect(uno).toMatchObject({ tipo: "ayuda-empezar", cuenta, ayudante, venceS: 0, numero: (BigInt(SECUENCIA) + SALTO_DE_LA_AYUDA).toString() });
    expect(dos).toMatchObject({ tipo: "ayuda-sumar", cuenta, ayudante, venceS: 0 });
    expect(BigInt(dos.numero)).toBe(BigInt(uno.numero) + 1n);
    expect([esSegundoDe(dos, uno), esSegundoDe(uno, dos), esSegundoDe(dos, dos)]).toEqual([true, false, false]);
  });

  /**
   * Hay papeles de la ayuda firmados hoy que se usan meses después. Si uno de estos hashes cambia, los que ya están firmados dejan de leerse:
   * no se cambia el hash, se deshace lo que lo movió, o se guarda también la forma vieja.
   */
  it("la forma de cada uno no se mueve", () => {
    const { empezar, sumar } = armarAyuda(CASA, primera);
    expect({
      abrir: armarAbrir(CASA, { ...comun, yaExiste: false }).hash,
      linea: armarAbrir(CASA, { ...comun, yaExiste: true }).hash,
      mandar: armarMandar(CASA, { ...comun, destino: DESTINO, monto: 30_000_000n, nota: { tipo: "id", valor: "12345" } }).hash,
      cerrar: cierre().papel.hash,
      vacia: cierre({ dolares: 0n }).papel.hash,
      empezar: empezar.hash,
      sumar: sumar.hash,
      quitar: armarQuitarAyuda(CASA, { ...comun, ayudante }).hash,
      porAyuda: armarMandarPorAyuda(CASA, { ...comun, ayudante, destino: DESTINO, monto: 30_000_000n, nota: { tipo: "id", valor: "12345" } }).hash,
    }).toEqual({
      abrir: "390eba92ce398466a45be4c103e9ff06056f1979ba768dac081ffaf0e4160db6",
      linea: "b70e92277affb0d8994c2773438821273a35ae5d95dc6337b76f82ab9fd2b71f",
      mandar: "ac2a72dcbed52083b541b883aaf2dcb0ab47d43ddd864c0c3894d0944f129422",
      cerrar: "ef1ed924e4b4562ff4daccb2f0e2f4760f00a2f68c5c59f827e1cef3ad211763",
      vacia: "5cf3e156ad6d62b917ddc4b0e4a949afe5c86f2b74d494c0055c62bd1aa00871",
      empezar: "095a83b75eef133e5692622c0ed53097fe54487c997d259d319c1ee330447a32",
      sumar: "60f065a9beeae9052b6e4043453f8c02519284773eec6c55e8ff86e430b6fc5e",
      quitar: "0c49747ce7a4aaa2a02861298e1503a2a7ffb4c5b4a197ee012b7d0583842583",
      porAyuda: "83f02f3a1e4c72c5f30995fe0bfc030176fb538571c911ec8cb4ebb1a0056ba7",
    });
  });
});

describe("lo que no se arma", () => {
  it.each<[string, Partial<EstadoDeLaCuenta>, string[]]>([
    ["otra moneda", { otrasMonedas: 1, anotadas: 2 }, ["otra-moneda"]],
    ["XLM propios", { xlm: 101n }, ["xlm"]],
    ["otra firma", { firmantes: [cuenta, ayudante], anotadas: 2 }, ["otra-firma"]],
    ["algo que no es ni moneda ni firma", { anotadas: 2 }, ["otra-cosa"]],
    ["la reserva suya y XLM de más", { reserva: 10_000_000n, xlm: 10_000_101n }, ["xlm"]],
    ["nada, ni la línea del dólar", { dolares: null, anotadas: 0 }, ["sin-linea"]],
    ["otra moneda y sin la del dólar", { dolares: null, otrasMonedas: 1, anotadas: 1 }, ["sin-linea", "otra-moneda"]],
    ["menos que el costo", { dolares: COSTO }, ["no-alcanza"]],
    ["algo que paga por otra cuenta", { pagaPorOtras: 1, reserva: 5_000_000n, xlm: 5_000_000n }, ["otra-cosa"]],
    ["algo que paga por otra y otra cosa anotada", { pagaPorOtras: 1, anotadas: 2 }, ["otra-cosa"]],
    ["la marca que no la deja cerrar nunca", { inmutable: true }, ["nunca"]],
    ["todo junto", { otrasMonedas: 2, xlm: 5_000_000n, firmantes: [ayudante, cuenta], anotadas: 5, dolares: 1n }, ["otra-moneda", "xlm", "otra-firma", "otra-cosa", "no-alcanza"]],
  ])("una cuenta con %s no se cierra, y dice por qué", (_que, e, motivos) => {
    expect(motivosDeNoCerrar(CASA, { ...estado, ...e })).toEqual(motivos);
    expect(armarCerrar(CASA, { estado: { ...estado, ...e }, destino: DESTINO, ahoraS: AHORA_S })).toEqual({ ok: false, motivos });
  });

  it("un resto de XLM que no paga ni su comisión no traba el cierre", () => {
    expect(motivosDeNoCerrar(CASA, { ...estado, xlm: 100n })).toEqual([]);
  });

  it("los XLM van enteros a la persona, menos la comisión, y el lector no toma ese sobre", () => {
    const { sobre } = armarMandarXlm(CASA, { ...comun, destino: DESTINO, xlm: 30_000_000n, reserva: 0n });
    expect(new Transaction(sobre, Networks.PUBLIC).operations).toMatchObject([{ type: "payment", destination: DESTINO, amount: "2.9999900" }]);
    expect(leerPapel(sobre, CASA)).toEqual({ ok: false, razon: "forma" });
    const mandarXlm = (d: Partial<Parameters<typeof armarMandarXlm>[1]>) => porque(() => armarMandarXlm(CASA, { ...comun, destino: DESTINO, xlm: 500n, reserva: 0n, ...d }));
    expect([mandarXlm({ xlm: 100n }), mandarXlm({ comision: 500n }), mandarXlm({ comision: 99n }), mandarXlm({ destino: CASA.reservas })]).toEqual(["monto", "monto", "monto", "destino"]);
    expect([mandarXlm({ reserva: 400n }), mandarXlm({ reserva: -1n }), mandarXlm({ reserva: 399n })]).toEqual(["monto", "monto", "se armó"]);
  });

  it("una cuenta que creó otra persona: su reserva no se manda, y le llega al cerrar", () => {
    const BASE = 5_000_000n;
    // Con la línea del dólar pagada por Tinkazo, se paga las dos reservas de existir. La que abrió Tinkazo no se paga ninguna.
    const reserva = reservaPropia({ anotadas: 1, pagaPorOtras: 0, lePagan: 1, reservaBase: BASE });
    expect(reserva).toBe(10_000_000n);
    expect(reservaPropia({ anotadas: 1, pagaPorOtras: 0, lePagan: 3, reservaBase: BASE })).toBe(0n);
    expect(reservaPropia({ anotadas: 2, pagaPorOtras: 1, lePagan: 1, reservaBase: BASE })).toBe(20_000_000n);
    expect(porque(() => reservaPropia({ anotadas: 0, pagaPorOtras: 0, lePagan: 3, reservaBase: BASE }))).toBe("monto");

    const { sobre } = armarMandarXlm(CASA, { ...comun, destino: DESTINO, xlm: 25_000_000n, reserva });
    expect(new Transaction(sobre, Networks.PUBLIC).operations).toMatchObject([{ amount: "1.4999900" }]);
    // Lo que queda después de ese envío es la reserva justa, y con eso se cierra.
    expect(cierre({ xlm: reserva, reserva }).llegaXlm).toBe(reserva);
  });

  it.each([
    ["a sí misma", cuenta],
    ["a las reservas", CASA.reservas],
    ["a cobros", COBROS],
    ["a la que paga las comisiones", COMISIONES],
    ["a quien emite el dólar, que lo quemaría", EMISOR_DEL_DOLAR.mainnet],
    ["a algo que no es una cuenta", "GABC"],
  ])("no se manda ni se cierra %s", (_que, destino) => {
    expect(porque(() => armarMandar(CASA, { ...comun, destino, monto: 1n }))).toBe("destino");
    expect(porque(() => armarCerrar(CASA, { estado, destino, ahoraS: AHORA_S }))).toBe("destino");
  });

  it.each<[string, Nota]>([
    ["la de una compra", { tipo: "texto", valor: "tk:o:ABCD2345" }],
    ["la de una compra escrita distinto", { tipo: "texto", valor: "T-K :o:ABCD2345" }],
    ["la de un premio", { tipo: "texto", valor: "tk:premio:5:0" }],
    ["un texto vacío", { tipo: "texto", valor: "" }],
    ["un texto de 29 bytes", { tipo: "texto", valor: `${"a".repeat(27)}ñ` }],
    ["un número que no entra", { tipo: "id", valor: "18446744073709551616" }],
    ["un número con ceros adelante", { tipo: "id", valor: "007" }],
  ])("no se acepta una nota como %s", (_que, nota) => {
    expect(porque(() => armarMandar(CASA, { ...comun, destino: DESTINO, monto: 1n, nota }))).toBe("nota");
  });

  it("ni un monto, una hora o un número que no son", () => {
    const mandar = (d: object) => porque(() => armarMandar(CASA, { ...comun, destino: DESTINO, monto: 1n, ...d }));
    expect([mandar({ monto: 0n }), mandar({ monto: -1n }), mandar({ monto: 1n << 63n })]).toEqual(["monto", "monto", "monto"]);
    expect([mandar({ ahoraS: 0 }), mandar({ ahoraS: Number.NaN }), mandar({ ahoraS: 1.5 })]).toEqual(["hora", "hora", "hora"]);
    expect([mandar({ secuencia: "" }), mandar({ secuencia: "-1" }), mandar({ secuencia: "9223372036854775807" })]).toEqual(["numero", "numero", "numero"]);
    expect(porque(() => armarMandar({ ...CASA, costo: 0n }, { ...comun, destino: DESTINO, monto: 1n }))).toBe("costo");
    expect(porque(() => armarAbrir(CASA, { ...comun, cuenta: CASA.reservas, yaExiste: false }))).toBe("cuenta");
    expect(porque(() => armarAbrir(CASA, { ...comun, cuenta: COBROS, yaExiste: true }))).toBe("cuenta");
  });

  it("no ayuda la propia dueña ni una cuenta de Tinkazo, y el número no sale del rango de la cuenta", () => {
    const ayuda = (d: object) => porque(() => armarAyuda(CASA, { ...primera, ...d }));
    expect([ayuda({ ayudante: cuenta }), ayuda({ ayudante: CASA.reservas }), ayuda({ ayudante: COMISIONES })]).toEqual(["ayudante", "ayudante", "ayudante"]);
    const rango = 55_000_000n << 32n;
    const tope = rango + (1n << 32n) - SALTO_DE_LA_AYUDA - 2n;
    expect([ayuda({ secuencia: tope.toString() }), ayuda({ secuencia: (tope + 1n).toString() }), ayuda({ secuencia: "0" })]).toEqual(["se armó", "numero", "numero"]);
  });

  it("firmar con la llave de otro lanza", () => {
    const { sobre } = armarAbrir(CASA, { ...comun, yaExiste: false });
    expect(() => firmarPapel(CASA, sobre, { direccion: OTRA, firmar: (h) => DUENA.sign(h) })).toThrow();
  });
});

describe("cambiar a quien ayuda", () => {
  const numeros = (a: { empezar: { sobre: string }; sumar: { sobre: string } }) => [leido(leerPapel(a.empezar.sobre, CASA)), leido(leerPapel(a.sumar.sobre, CASA))] as const;
  const vieja = numeros(armarAyuda(CASA, primera));
  /** Adónde deja a la cuenta el papel de quitar, mandado desde esa secuencia. */
  const despuesDeQuitar = (secuencia: string): string => {
    const op = new Transaction(armarQuitarAyuda(CASA, { ...comun, ayudante, secuencia }).sobre, Networks.PUBLIC).operations.at(-1);
    if (op?.type !== "bumpSequence") throw new Error("no adelanta el número");
    return op.bumpTo;
  };

  it("sin quitar a la anterior no se arma: las dos llevarían los mismos números", () => {
    const otra = (d: object) => porque(() => armarAyuda(CASA, { ...primera, ayudante: OTRA, anterior: vieja[0].numero, ...d }));
    const [N, UNO] = [BigInt(vieja[0].numero), 1n];
    expect([otra({}), otra({ secuencia: (N - UNO).toString() }), otra({ secuencia: N.toString() }), otra({ secuencia: (N + UNO).toString() })]).toEqual(["quitar", "quitar", "quitar", "se armó"]);
    expect(otra({ secuencia: (N + UNO).toString(), firmantes: [cuenta, ayudante] })).toBe("quitar");
    expect(otra({ anterior: "" })).toBe("numero");
  });

  it("quitar deja atrás a todos los papeles firmados hasta ese momento, y los nuevos no repiten ningún número", () => {
    // Se firmó una ayuda en cada uno de estos momentos, y se quita en el último.
    const momentos = [0n, 1n, 500n, 40_000n].map((n) => (BigInt(SECUENCIA) + n).toString());
    const firmadas = momentos.map((secuencia) => numeros(armarAyuda(CASA, { ...primera, secuencia })));
    const queda = despuesDeQuitar(momentos.at(-1) as string);
    // Un papel ya no entra si la cuenta llegó a su número o lo pasó.
    for (const par of firmadas) for (const p of par) expect(BigInt(p.numero)).toBeLessThanOrEqual(BigInt(queda));
    const nueva = numeros(armarAyuda(CASA, { ...primera, ayudante: OTRA, secuencia: queda, anterior: firmadas.at(-1)?.[0].numero ?? null }));
    expect(Number(BigInt(nueva[0].numero) > BigInt(queda))).toBe(1);
  });

  it("el papel de quitar lo firma solo la dueña, y saca justo esa firma y la de las reservas", () => {
    const { sobre, hash } = armarQuitarAyuda(CASA, { ...comun, ayudante });
    expect(leido(leerPapel(firmarPapel(CASA, sobre, quienFirma(DUENA)), CASA))).toEqual({
      tipo: "ayuda-quitar", cuenta, ayudante, hash, numero: SIGUE, venceS: AHORA_S + VALE_S, firmas: [cuenta], firmasDeMas: 0,
    });
    expect(leido(leerPapel(firmarPapel(CASA, sobre, quienFirma(AYUDANTE)), CASA))).toMatchObject({ firmas: [], firmasDeMas: 1 });
    expect(new Transaction(sobre, Networks.PUBLIC).operations.slice(0, -1)).toMatchObject([ayudante, CASA.reservas].map((de) => ({ type: "setOptions", signer: { ed25519PublicKey: de, weight: 0 } })));
    const quitar = (d: object) => porque(() => armarQuitarAyuda(CASA, { ...comun, ayudante, ...d }));
    const tope = (55_000_001n << 32n) - SALTO_DE_LA_AYUDA - 2n;
    // Con la cuenta en el último número que existe, lo dice con su razón y no con un error de otra parte.
    const ULTIMO = "9223372036854775807";
    expect([quitar({ secuencia: ULTIMO }), quitar({ secuencia: "9223372036854775806" })]).toEqual(["numero", "numero"]);
    expect(porque(() => armarMandarXlm(CASA, { ...comun, secuencia: ULTIMO, destino: DESTINO, xlm: 500n, reserva: 0n }))).toBe("numero");
    expect([quitar({ ayudante: cuenta }), quitar({ secuencia: tope.toString() }), quitar({ secuencia: (tope + 1n).toString() })]).toEqual(["ayudante", "se armó", "numero"]);
  });

  it("el segundo papel de una persona no es el que sigue al primero de otra, aunque los números encajen", () => {
    // Lo que pasaría si alguien arma la segunda ayuda diciendo que no hubo otra.
    const otra = numeros(armarAyuda(CASA, { ...primera, ayudante: OTRA }));
    expect(otra[1].numero).toBe(vieja[1].numero);
    expect([esSegundoDe(otra[1], otra[0]), esSegundoDe(vieja[1], otra[0]), esSegundoDe(otra[1], vieja[0])]).toEqual([true, false, false]);
    const deOtraCuenta = { ...otra[0], cuenta: DESTINO };
    expect([esSegundoDe(otra[1], deOtraCuenta), esSegundoDe(otra[1], { ...otra[0], numero: SECUENCIA })]).toEqual([false, false]);
  });

  /**
   * El umbral medio es el de mandar, y también el de dejarle a otro un permiso sobre el dólar, trabar el saldo con una oferta o poner la marca de no
   * cerrarse. Si la firma de quien ayuda alcanzara sola, quitarla no desharía nada de eso. El bajo es el de mover el número y el de empezar un sobre.
   */
  it("con la ayuda adentro, mandar pide dos firmas, y ni las dos juntas mueven el número ni sacan a la dueña", () => {
    const ops = new Transaction(armarAyuda(CASA, primera).sumar.sobre, Networks.PUBLIC).operations;
    const [, op, otra] = ops;
    if (op?.type !== "setOptions" || otra?.type !== "setOptions") throw new Error("no suma las dos firmas");
    expect(ops).toHaveLength(4);
    expect([op, otra]).toMatchObject([{ signer: { ed25519PublicKey: ayudante } }, { signer: { ed25519PublicKey: CASA.reservas } }]);
    // La segunda suma la firma y no toca lo que dejó la primera.
    expect([otra.masterWeight, otra.lowThreshold, otra.medThreshold, otra.highThreshold, op.setFlags, otra.setFlags]).toEqual(Array(6).fill(undefined));
    const { masterWeight: duena = 0, lowThreshold: bajo = 0, medThreshold: medio = 0, highThreshold: alto = 0 } = op;
    const [suya, reservas] = [Number(op.signer?.weight), Number(otra.signer?.weight)];
    const alcanza = (peso: number) => ({ bajo: peso >= bajo, medio: peso >= medio, alto: peso >= alto });
    const NADA = { bajo: false, medio: false, alto: false };
    expect({ suya: alcanza(suya), reservas: alcanza(reservas), juntas: alcanza(suya + reservas), duena: alcanza(duena) }).toEqual({
      suya: NADA,
      reservas: NADA,
      juntas: { ...NADA, medio: true },
      duena: { bajo: true, medio: true, alto: true },
    });
  });
});

describe("si el número de un papel sirve en la cuenta que lo empieza", () => {
  const { empezar, sumar } = armarAyuda(CASA, primera);
  const [uno, dos] = [leido(leerPapel(empezar.sobre, CASA)), leido(leerPapel(sumar.sobre, CASA))];
  const HOY = BigInt(SECUENCIA);
  const N = HOY + SALTO_DE_LA_AYUDA;

  it("los que se mandan en el momento y el segundo de la ayuda: solo el que sigue", () => {
    const mandar = leido(leerPapel(armarMandar(CASA, { ...comun, destino: DESTINO, monto: 1n }).sobre, CASA));
    expect([HOY - 1n, HOY, HOY + 1n].map((s) => numeroSirve(mandar, s.toString()))).toEqual([false, true, false]);
    expect([HOY, N - 1n, N, N + 1n].map((s) => numeroSirve(dos, s.toString()))).toEqual([false, false, true, false]);
  });

  it("el primero de la ayuda: desde que se firmó hasta que la cuenta llega a su número", () => {
    expect([HOY - 1n, HOY, HOY + 500n, N - 1n, N, N + 1n].map((s) => numeroSirve(uno, s.toString()))).toEqual([false, true, true, true, false, false]);
  });

  it("uno armado con un número de otro rango no sirve: dejaría a la cuenta sin poder cerrarse", () => {
    const borde = (55_000_001n << 32n) - 10n;
    expect(numeroSirve({ ...uno, numero: (borde + 8n).toString() }, borde.toString())).toBe(true);
    expect(numeroSirve({ ...uno, numero: (borde + 9n).toString() }, borde.toString())).toBe(false);
    expect(numeroSirve({ ...uno, numero: "9223372036854775806" }, SECUENCIA)).toBe(false);
  });

  it("con una secuencia que no es un número, no sirve ninguno", () => {
    for (const mala of ["", "-1", "1.5", "0x10", " 7"]) expect([numeroSirve(uno, mala), numeroSirve(dos, mala)]).toEqual([false, false]);
  });
});

describe("la configuración", () => {
  it("el dólar digital es el mismo del resto del sitio", () => {
    expect(EMISOR_DEL_DOLAR).toEqual({ mainnet: USDC_MAINNET.issuer, testnet: USDC_TESTNET.issuer });
    expect(leerCasa(CASA).dolar.getCode()).toBe(USDC_MAINNET.code);
  });

  it("en la red principal nadie cambia el emisor ni achica las 48 horas", () => {
    expect(ESPERA_DE_LA_AYUDA_S).toBe(48 * 3600);
    expect(leerCasa(CASA).esperaS).toBe(ESPERA_DE_LA_AYUDA_S);
    expect(() => leerCasa({ ...CASA, esperaS: 20 })).toThrow("son fijos");
    expect(() => leerCasa({ ...CASA, emisor: OTRA })).toThrow("son fijos");
    expect(leerCasa({ ...CASA, red: "testnet", emisor: OTRA, esperaS: 20 })).toMatchObject({ emisor: OTRA, esperaS: 20 });
  });

  it.each<[string, object]>([
    ["una red que no existe", { red: "publica" }],
    ["sin reservas", { reservas: "" }],
    ["sin cobros", { cobros: undefined }],
    ["la misma cuenta para las dos cosas", { cobros: CASA.reservas }],
    ["un costo negativo", { costo: -1n }],
    ["un costo que no es exacto", { costo: 0.5 }],
    ["otra cuenta mal escrita", { otras: ["GABC"] }],
  ])("lanza con %s, también al leer", (_que, mal) => {
    const casa = { ...CASA, ...mal } as Casa;
    expect(() => leerCasa(casa)).toThrow(/^dinero: /);
    expect(() => leerPapel("", casa)).toThrow(/^dinero: /);
  });
});
