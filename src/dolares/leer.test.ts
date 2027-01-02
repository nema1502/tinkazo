import { xdr } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { autorizacionDe, funcionDe, type Llamada } from "./armar";
import { comunDe, contratoDe, Mundo, type ServidorFalso } from "./ayuda-de-pruebas";
import { buscarCuentas, buscarElComprobante, conPaciencia, COSTO_MAXIMO_DEL_PUENTE, costoDelPuente, enLosDos, entregaEnBase, type Fuentes, horaDeLaRed, leerSaldo, numeroDeOrden, preguntar, probarEn, quePaso, queSaldoEs, type Rastro, seMovio, SinRespuesta, ultimoBloque } from "./leer";
import { DOLARES_DE_PRUEBA } from "./redes";

const RED = DOLARES_DE_PRUEBA, CIRCLE = "https://circle.example.org";
const ANA = contratoDe("ana"), NADIE = contratoDe("nadie"), NORA = comunDe("nora");
const CODIGO = "c5".repeat(32), OTRO_CODIGO = "ab".repeat(32);
let mundo: Mundo, f: Fuentes;

beforeEach(() => {
  mundo = new Mundo(RED, CIRCLE);
  mundo.saldos.set(ANA, 200_000_000n);
  mundo.cuentas.set(ANA, { codigo: CODIGO, reglas: new Map([[0, [xdr.ScVal.scvVoid()]]]) });
  f = { red: RED, circle: CIRCLE, fetch: mundo.fetch, topeMs: 40, pausaMs: 1, pacienciaMs: 1, colgados: new Set() };
});
afterEach(() => vi.useRealTimers());

const con = (a: ServidorFalso, b: ServidorFalso = {}): void => void (mundo.servidores = [a, b]);
/** Una autorización de Ana ya firmada, como para mandarla. */
const firmada = (l: Llamada, numero: bigint): xdr.SorobanAuthorizationEntry => {
  const e = autorizacionDe(RED, l, numero);
  if (e.credentials.type !== "sorobanCredentialsAddress") throw new Error("no");
  const { address, nonce } = e.credentials.address;
  return new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address, nonce, signatureExpirationLedger: mundo.bloque + 60, signature: xdr.ScVal.scvMap([]) })), rootInvocation: e.rootInvocation });
};

describe("cuánto hay", () => {
  it("con los dos de acuerdo, es eso", async () => expect(await leerSaldo(f, ANA)).toEqual({ estado: "hay", monto: 200_000_000n }));

  it("que no hay nada se dice solo si los dos lo dicen", async () => {
    expect(await leerSaldo(f, NADIE)).toEqual({ estado: "vacia" });
    for (const s of [{ caido: true }, { colgado: true }]) {
      con(s);
      expect(await leerSaldo(f, NADIE)).toEqual({ estado: "no-se-sabe" });
      con({}, s);
      expect(await leerSaldo(f, NADIE)).toEqual({ estado: "no-se-sabe" });
    }
  });

  it("con uno caído vale lo que dice el otro, si dice que hay", async () => {
    con({ caido: true });
    expect(await leerSaldo(f, ANA)).toEqual({ estado: "hay", monto: 200_000_000n, solo: true });
  });

  it("con los dos caídos no se sabe", async () => {
    con({ caido: true }, { colgado: true });
    expect(await leerSaldo(f, ANA)).toEqual({ estado: "no-se-sabe" });
  });

  it.each([
    ["que no hay nada", () => 0n, [0n, 200_000_000n]],
    ["que hay una fortuna", () => 9_000_000_000_000n, [200_000_000n, 9_000_000_000_000n]],
  ])("si uno miente y dice %s, no se toma por cierto", async (_, miente, montos) => {
    con({ miente });
    expect(await leerSaldo(f, ANA)).toEqual({ estado: "no-coinciden", montos });
  });

  it("si uno iba atrás y se pone al día, no molesta", async () => {
    let veces = 0;
    con({ miente: (m) => (++veces < 2 ? 0n : m) });
    expect(await leerSaldo(f, ANA)).toEqual({ estado: "hay", monto: 200_000_000n });
  });

  it("uno que se quedó en otro día dice lo que había entonces, y no cuenta", async () => {
    con({ otroBloque: mundo.bloque - 5_000, miente: () => 30_000_000n });
    expect(await leerSaldo(f, ANA)).toEqual({ estado: "hay", monto: 200_000_000n, solo: true });
    // Con ese solo en duda, un cero del otro sigue siendo no saber.
    con({ otroBloque: mundo.bloque - 5_000, miente: () => 30_000_000n }, { miente: () => 0n });
    expect(await leerSaldo(f, ANA)).toEqual({ estado: "no-se-sabe" });
    // Uno que se adelanta para dejar mal al otro queda mal él.
    con({}, { otroBloque: mundo.bloque + 5_000, miente: () => 900_000_000n });
    expect(await leerSaldo(f, ANA)).toEqual({ estado: "hay", monto: 200_000_000n, solo: true });
    mundo.sinHorizon = true;
    expect(await leerSaldo(f, ANA)).toMatchObject({ estado: "no-coinciden" });
  });

  it("un saldo negativo o una respuesta rara es no saber", async () => {
    con({ miente: () => -1n }, { caido: true });
    expect(await leerSaldo(f, ANA)).toEqual({ estado: "no-se-sabe" });
    expect(queSaldoEs([0n, null])).toEqual({ estado: "no-se-sabe" });
    expect(queSaldoEs([null, null])).toEqual({ estado: "no-se-sabe" });
  });
});

describe("hablar con un servidor", () => {
  it("insiste una vez con uno que cortó, y no con uno colgado", async () => {
    con({ caido: true }, { colgado: true });
    await leerSaldo(f, ANA);
    expect(mundo.pedidos.filter((p) => p.startsWith(RED.servidores[0]))).toHaveLength(2);
    expect(mundo.pedidos.filter((p) => p.startsWith(RED.servidores[1]))).toHaveLength(1);
  });

  it("al colgado se lo espera menos la próxima, y cuando vuelve se lo perdona", async () => {
    con({ colgado: true });
    await leerSaldo(f, ANA);
    expect([...(f.colgados ?? [])]).toEqual([new URL(RED.servidores[0]).host]);
    const desde = Date.now();
    await leerSaldo(f, ANA);
    expect(Date.now() - desde).toBeLessThan(40);
    con({});
    await leerSaldo(f, ANA);
    expect(f.colgados?.size).toBe(0);
  });

  it.each<[string, () => Response]>([
    ["un error del servidor", () => new Response("{}", { status: 503 })],
    ["una página en vez de datos", () => new Response("<html>", { status: 200 })],
    ["un límite de uso", () => Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32005, message: "limit" } })],
    ["un resultado vacío", () => Response.json({ jsonrpc: "2.0", id: 1, result: null })],
  ])("%s no es una respuesta", async (_, da) => {
    await expect(preguntar({ ...f, fetch: () => Promise.resolve(da()) }, RED.servidores[0], "getHealth", {})).rejects.toBeInstanceOf(SinRespuesta);
  });

  it("no manda galletas, ni de dónde viene, ni guarda lo que le contestan", async () => {
    const pedidos: RequestInit[] = [];
    await preguntar({ ...f, fetch: ((_: string, i: RequestInit) => (pedidos.push(i), Promise.resolve(Response.json({ result: {} })))) as typeof fetch }, RED.servidores[0], "getHealth", {});
    expect(pedidos[0]).toMatchObject({ method: "POST", credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
  });

  it("una falla nuestra no se disfraza de servidor caído", async () => {
    await expect(enLosDos(f, () => Promise.reject(new TypeError("nuestra")))).rejects.toThrow("nuestra");
  });

  it("con paciencia pregunta hasta que alcanza, y no más de lo dicho", async () => {
    let n = 0;
    expect(await conPaciencia(() => Promise.resolve(++n), (x) => x === 2, 5, 1)).toBe(2);
    n = 0;
    expect(await conPaciencia(() => Promise.resolve(++n), () => false, 3, 1)).toBe(3);
  });
});

describe("qué cuentas existen", () => {
  it("la nuestra está, la de nadie no, y otra cosa en esa dirección se distingue", async () => {
    const rara = contratoDe("rara");
    mundo.cuentas.set(rara, { codigo: OTRO_CODIGO, reglas: new Map() });
    expect(await buscarCuentas(f, [ANA, NADIE, rara], CODIGO)).toEqual(["esta", "no-esta", "otra"]);
  });

  it("una cuenta dormida está, también si el servidor no muestra lo que duerme", async () => {
    (mundo.cuentas.get(ANA) as { dormida?: boolean }).dormida = true;
    expect(await buscarCuentas(f, [ANA, NADIE], CODIGO)).toEqual(["esta", "no-esta"]);
    con({ escondeLoDormido: true }, { escondeLoDormido: true });
    expect(await buscarCuentas(f, [ANA, NADIE], CODIGO)).toEqual(["esta", "no-esta"]);
    expect(await leerSaldo(f, ANA)).toEqual({ estado: "hay", monto: 200_000_000n });
  });

  it("con uno caído, la que está está, y de la otra no se sabe", async () => {
    con({ caido: true });
    expect(await buscarCuentas(f, [ANA, NADIE], CODIGO)).toEqual(["esta", "no-se-sabe"]);
    con({ caido: true }, { caido: true });
    expect(await buscarCuentas(f, [ANA, NADIE], CODIGO)).toEqual(["no-se-sabe", "no-se-sabe"]);
  });
});

describe("el último bloque", () => {
  it("es el más nuevo de los dos, con la hora en que se leyó", async () => {
    con({ otroBloque: mundo.bloque - 3 });
    expect(await ultimoBloque(f, () => 77)).toEqual({ bloque: mundo.bloque, leidoEn: 77, cadaS: 5 });
  });

  it("trae el ritmo que tiene guardado la red, para el día que lo cambie", async () => {
    mundo.ritmoMs = 2_500;
    expect((await ultimoBloque(f))?.cadaS).toBe(2.5);
    con({ caido: true });
    expect((await ultimoBloque(f))?.cadaS).toBe(2.5);
  });

  it("si cada uno dice un ritmo, vale el más lento. Uno que no puede ser, o que nadie dice, es el de siempre", async () => {
    con({ otroRitmo: 1_000 }, { otroRitmo: 4_000 });
    expect((await ultimoBloque(f))?.cadaS).toBe(4);
    for (const otroRitmo of [0, 1, 999, 10_001, 4_000_000_000]) {
      con({ otroRitmo }, { otroRitmo });
      expect((await ultimoBloque(f))?.cadaS, String(otroRitmo)).toBe(5);
    }
  });

  it.each([1, 9_999_999])("si uno dice cualquier cosa (%i), decide el que se parece a Horizon", async (otroBloque) => {
    con({ otroBloque });
    expect((await ultimoBloque(f))?.bloque).toBe(mundo.bloque);
    con({}, { otroBloque });
    expect((await ultimoBloque(f))?.bloque).toBe(mundo.bloque);
    mundo.sinHorizon = true;
    expect(await ultimoBloque(f)).toBeNull();
  });

  it("con uno solo vale ese, y sin ninguno no hay", async () => {
    con({ caido: true });
    expect((await ultimoBloque(f))?.bloque).toBe(mundo.bloque);
    con({ caido: true }, { caido: true });
    expect(await ultimoBloque(f)).toBeNull();
  });

  it("uno solo no decide hasta cuándo vale la firma: si no se parece a Horizon, no sirve", async () => {
    for (const otroBloque of [mundo.bloque + 500_000, mundo.bloque - 5_000]) {
      con({ otroBloque }, { caido: true });
      expect(await ultimoBloque(f)).toBeNull();
      con({ colgado: true }, { otroBloque });
      expect(await ultimoBloque(f)).toBeNull();
    }
    // Si Horizon tampoco contesta, no hay con qué comparar.
    mundo.sinHorizon = true;
    con({ caido: true });
    expect((await ultimoBloque(f))?.bloque).toBe(mundo.bloque);
  });
});

describe("qué pasó con lo que se mandó", () => {
  const mandar: Llamada = { que: "mandar", cuenta: ANA, a: NORA, monto: 50_000_000n };
  let rastro: Rastro;
  const salir = (numero = 7n): Promise<string> => mundo.correr(funcionDe(RED, mandar), [firmada(mandar, numero)], true);
  beforeEach(() => {
    mundo.comunes.set(NORA, { numero: 5n, linea: { saldo: 0n, limite: 1n << 62n } });
    rastro = { llamada: mandar, numero: 7n, desde: mundo.bloque, vence: mundo.bloque + 60 };
  });

  it("antes de mandarlo todavía puede, y después los dos dicen que salió", async () => {
    expect(await quePaso(f, rastro)).toEqual({ estado: "todavia-puede" });
    const comprobante = await salir();
    expect(await quePaso(f, rastro)).toEqual({ estado: "salio", segun: 2 });
    expect(await quePaso(f, { ...rastro, numero: 8n })).toEqual({ estado: "todavia-puede" });
    expect(await buscarElComprobante(f, rastro)).toBe(comprobante);
    expect(await buscarElComprobante(f, { ...rastro, llamada: { ...mandar, monto: 1n } })).toBeNull();
    expect(await buscarElComprobante(f, { ...rastro, desde: mundo.bloque + 1 })).toBeNull();
  });

  it("la misma firma no sale dos veces", async () => {
    const e = firmada(mandar, 7n);
    await mundo.correr(funcionDe(RED, mandar), [e], true);
    await expect(mundo.correr(funcionDe(RED, mandar), [e], true)).rejects.toThrow("Auth");
    expect(mundo.saldos.get(ANA)).toBe(150_000_000n);
  });

  it("cuando la firma vence la red se olvida de ella, y no por eso se dice que no salió", async () => {
    await salir();
    mundo.bloque += 100;
    expect(await quePaso(f, rastro)).toEqual({ estado: "salio", segun: 2 });
    // También un día entero después, que son varias vueltas de búsqueda.
    mundo.bloque += 25_000;
    expect(await quePaso(f, rastro)).toEqual({ estado: "salio", segun: 2 });
  });

  it("que no salió se dice solo cuando ya no puede entrar y los dos dicen que no entró", async () => {
    mundo.bloque += 61;
    expect(await quePaso(f, rastro)).toEqual({ estado: "no-salio" });
    con({ caido: true });
    expect(await quePaso(f, rastro)).toEqual({ estado: "no-se-sabe" });
  });

  it("vencida la firma, que lo muestre uno solo cuando el otro contesta que no, es no saber", async () => {
    mundo.bloque += 61;
    con({ avisosDeMas: [{ que: "transfer", hash: "ab".repeat(32), bloque: rastro.desde, de: ANA, a: NORA, monto: 50_000_000n }] });
    expect(await quePaso(f, rastro)).toEqual({ estado: "no-se-sabe" });
    con({ diceQueSalio: true });
    expect(await quePaso(f, rastro)).toEqual({ estado: "no-se-sabe" });
    // Con el otro sin contestar sus avisos, vale como uno solo.
    await mundo.correr(funcionDe(RED, mandar), [firmada(mandar, 7n)], true);
    mundo.bloque += 100;
    con({}, { sinAvisos: true });
    expect(await quePaso(f, rastro)).toEqual({ estado: "salio", segun: 1 });
  });

  it("si los dólares se movieron lo dicen los avisos, aunque el número se haya usado en otra cosa", async () => {
    const probar: Llamada = { que: "probar", cuenta: ANA };
    await mundo.correr(funcionDe(RED, probar), [firmada(probar, 7n)], true);
    expect(await quePaso(f, rastro)).toEqual({ estado: "salio", segun: 2 });
    expect(await seMovio(f, rastro)).toBe(false);
    con({ sinAvisos: true });
    expect(await seMovio(f, rastro)).toBeNull();
    // Y el pedido que llevaba ese número ya no entra.
    await expect(salir()).rejects.toThrow("Auth");
    await salir(8n);
    expect(await seMovio(f, rastro)).toBe(true);
  });

  it("un permiso también deja su rastro", async () => {
    const permitir: Llamada = { que: "permitir", cuenta: ANA, monto: 50_000_000n, hasta: mundo.bloque + 100 };
    await mundo.correr(funcionDe(RED, permitir), [firmada(permitir, 9n)], true);
    mundo.bloque += 100;
    expect(await quePaso(f, { ...rastro, llamada: permitir, numero: 9n })).toEqual({ estado: "salio", segun: 2 });
  });

  it("si uno va atrás no se sabe todavía, y si está caído alcanza con el otro", async () => {
    await salir();
    con({ atrasado: true });
    expect(await quePaso(f, rastro)).toEqual({ estado: "no-se-sabe" });
    con({ caido: true });
    expect(await quePaso(f, rastro)).toEqual({ estado: "salio", segun: 1 });
    // Que uno solo diga que no, no alcanza para mandarlo de nuevo.
    expect(await quePaso(f, { ...rastro, numero: 8n })).toEqual({ estado: "no-se-sabe" });
  });

  it("la hora es la de la red, y si nadie la dice, la de este aparato", async () => {
    expect(Math.abs((await horaDeLaRed(f, () => 5_000)) - Date.now() / 1000)).toBeLessThan(5);
    con({ caido: true }, { caido: true });
    expect(await horaDeLaRed(f, () => 5_000)).toBe(5);
  });
});

describe("probar sin mandar", () => {
  it("dice qué cuesta, o el motivo de la red", async () => {
    const l: Llamada = { que: "mandar", cuenta: ANA, a: NORA, monto: 200_000_000n };
    mundo.comunes.set(NORA, { numero: 5n, linea: { saldo: 0n, limite: 1n << 62n } });
    const bien = await probarEn(f, RED.servidores[0], funcionDe(RED, l), [firmada(l, 7n)]);
    expect(bien).toMatchObject({ salio: true, costo: 47_000n });
    mundo.saldos.set(ANA, 1n);
    expect(await probarEn(f, RED.servidores[0], funcionDe(RED, l), [firmada(l, 7n)])).toEqual({ salio: false, error: "HostError: Error(Contract, #10)" });
    expect(mundo.movimientos).toEqual([]);
  });
});

describe("quien paga el envío", () => {
  it("su número de orden es el más nuevo de los que dicen", async () => {
    mundo.comunes.set(NORA, { numero: 5n });
    expect(await numeroDeOrden(f, NORA)).toEqual({ estado: "esta", numero: 5n });
    expect(await numeroDeOrden(f, comunDe("nadie"))).toEqual({ estado: "no-esta" });
    con({ caido: true });
    expect(await numeroDeOrden(f, comunDe("nadie"))).toEqual({ estado: "no-se-sabe" });
  });
});

describe("el puente de Circle", () => {
  it("cobra lo más alto que cotiza y un décimo más, en lo que el puente sabe contar", async () => {
    expect(await costoDelPuente(f, 200_000_000n)).toEqual({ estado: "sabe", costo: 579_010n });
  });

  const cotiza = (forwardFee: unknown, minimumFee: unknown = 0) => ({ ...f, fetch: () => Promise.resolve(Response.json([{ finalityThreshold: 2000, minimumFee, forwardFee }])) }) as unknown as Fuentes;
  it("suma la parte que se lleva del monto, para arriba", async () => {
    // Un punto básico de 20 dólares son 2.000 diezmillonésimas por cada centésimo: 20.000 en total.
    expect(await costoDelPuente(cotiza({ high: 50_000 }, 1), 200_000_000n)).toEqual({ estado: "sabe", costo: 570_000n });
    expect(await costoDelPuente(cotiza({ med: 50_000 }, 1.3), 200_000_001n)).toEqual({ estado: "sabe", costo: 576_010n });
  });

  it("si pide una barbaridad se dice, y si no se entiende no se inventa", async () => {
    expect(await costoDelPuente(cotiza({ high: Number(COSTO_MAXIMO_DEL_PUENTE) }), 900_000_000n)).toEqual({ estado: "caro" });
    for (const malo of [null, {}, { high: "52" }, { high: -1 }, { high: 1.5 }]) expect(await costoDelPuente(cotiza(malo), 200_000_000n)).toEqual({ estado: "no-se-sabe" });
    for (const parte of [null, -1, "1", 10_000, Number.NaN]) expect(await costoDelPuente(cotiza({ high: 1 }, parte), 200_000_000n)).toEqual({ estado: "no-se-sabe" });
    mundo.sinCircle = true;
    expect(await costoDelPuente(f, 200_000_000n)).toEqual({ estado: "no-se-sabe" });
  });

  it("dice que llegó recién cuando Circle muestra la entrega, y da su transacción de Base", async () => {
    const h = "ab".repeat(32);
    expect(await entregaEnBase(f, h)).toEqual({ estado: "falta", fallo: false, datos: null });
    mundo.entregados.add(h);
    expect(await entregaEnBase(f, h)).toEqual({ estado: "entregada", comprobante: `0x${h}` });
    mundo.sinCircle = true;
    expect(await entregaEnBase(f, h)).toEqual({ estado: "no-se-sabe" });
  });

  const dice = (m: object) => entregaEnBase({ ...f, fetch: (() => Promise.resolve(Response.json({ messages: [m] }))) as typeof fetch }, "ab".repeat(32));
  it("si Circle no lo pudo entregar lo distingue de una demora, y da lo que hace falta para terminarlo", async () => {
    const buena = { status: "complete", message: "0x0a0b", attestation: "0x0c0d" }, datos = `to: ${RED.terminaEnBase}\nreceiveMessage(bytes,bytes)\n1: 0x0a0b\n2: 0x0c0d`;
    expect(await dice({ ...buena, forwardState: "FAILED" })).toEqual({ estado: "falta", fallo: true, datos });
    expect(await dice({ ...buena, forwardState: "PENDING" })).toEqual({ estado: "falta", fallo: false, datos });
    expect(await dice({ status: "pending_confirmations", attestation: "PENDING", message: "0x" })).toEqual({ estado: "falta", fallo: false, datos: null });
    // La terminó otro.
    expect(await dice({ ...buena, forwardState: "FAILED", destinationMintTxHash: `0x${"cd".repeat(32)}` })).toEqual({ estado: "entregada", comprobante: `0x${"cd".repeat(32)}` });
  });
});
