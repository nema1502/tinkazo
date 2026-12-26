import { Address, StrKey, hash, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { CABECERA_CASO, crearPorteroFalso } from "../../scripts/lib/portero-falso.mjs";
import { aBase64url, type PedidoCrear, type RutaLlave } from "./contrato-portero";
import { buscarLlaveEnElEstado, crearClientePortero, resolverSelloIncierto } from "./portero-llave";
import type { LecturaDelLedger } from "./rpc-llave";

/**
 * El cliente de las rutas contra el portero de mentira: cada pedido que arma pasa la forma del contrato, cada respuesta se
 * valida, y en crear y sellar lo que no es una respuesta del contrato (un corte, un 500, un cuerpo roto) es incierto.
 */

const BASE = "http://127.0.0.1:8793";
const SITIO = "http://localhost:4173";
const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
const C = StrKey.encodeContract(hash(texto("cliente-cuenta")));
const SORTEO = StrKey.encodeContract(hash(texto("cliente-sorteo")));
const TOKEN = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2lu";
const LLAVE = aBase64url(Uint8Array.from(Buffer.from("046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5", "hex")));
const CREDENCIAL = aBase64url(hash(texto("cliente-credencial")).slice(0, 16));
const SESION_CON_FORMA = `tk1.x.${"y".repeat(43)}`;
const CREAR: PedidoCrear = { token: TOKEN, credentialId: CREDENCIAL, publicKey: LLAVE, clientDataJSON: aBase64url(texto("{}")), authenticatorData: aBase64url(new Uint8Array(37)), etiqueta: "celular" };

function selloDe(nonce: bigint): { cuenta: string; func: string; auth: string } {
  const args = [xdr.ScVal.scvAddress(Address.fromString(C).toScAddress()), xdr.ScVal.scvBytes(new Uint8Array(32)), xdr.ScVal.scvU32(10), xdr.ScVal.scvU32(1), xdr.ScVal.scvU64(7n), xdr.ScVal.scvString("")];
  const llamada = new xdr.InvokeContractArgs({ contractAddress: Address.fromString(SORTEO).toScAddress(), functionName: "seal", args });
  const raiz = new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(llamada), subInvocations: [] });
  const cred = new xdr.SorobanAddressCredentials({ address: Address.fromString(C).toScAddress(), nonce, signatureExpirationLedger: 99, signature: xdr.ScVal.scvVoid() });
  return {
    cuenta: C,
    func: xdr.HostFunction.hostFunctionTypeInvokeContract(llamada).toXdr("base64"),
    auth: new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(cred), rootInvocation: raiz }).toXdr("base64"),
  };
}

/**
 * Un `fetch` que le pasa cada pedido al portero de mentira, con el caso que toca a esa ruta (una fila por ruta). Un caso
 * `corte` hace que el pedido no llegue, y `roto` contesta algo que no es del contrato.
 */
function fetchDelFalso(guion: Partial<Record<RutaLlave, string[]>> = {}) {
  const falso = crearPorteroFalso({ ahora: () => 1_800_000_000_000 });
  const pedidos: Array<{ ruta: string; caso: string; cuerpo: string | null; autorizacion: string | null }> = [];
  const f = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    const ruta = url.pathname.slice("/v1/llave/".length) as RutaLlave;
    const caso = guion[ruta]?.shift() ?? "ok";
    const cabeceras = new Headers(init?.headers);
    pedidos.push({ ruta, caso, cuerpo: typeof init?.body === "string" ? init.body : null, autorizacion: cabeceras.get("Authorization") });
    if (caso === "corte") throw new TypeError("fetch failed");
    if (caso === "roto") return new Response("<html>502 Bad Gateway</html>", { status: 502 });
    cabeceras.set("Origin", SITIO);
    if (caso !== "ok") cabeceras.set(CABECERA_CASO, caso);
    return falso.atender(new Request(url, { method: init?.method ?? "GET", headers: cabeceras, ...(init?.body ? { body: init.body as string } : {}) }));
  }) as typeof fetch;
  return { f, pedidos, falso };
}

const SESION_FALSA = async (f: typeof fetch): Promise<string> => {
  const r = await crearClientePortero({ base: BASE, fetch: f }).entrar(TOKEN);
  if (r.tipo !== "ok") throw new Error("entrar");
  return r.cuerpo.sesion;
};

describe("lo que pide el cliente pasa el contrato, y lo que contesta el portero se valida", () => {
  it("cada ruta, con su éxito", async () => {
    const { f, pedidos, falso } = fetchDelFalso();
    const cliente = crearClientePortero({ base: `${BASE}/`, fetch: f });
    const sesion = await SESION_FALSA(f);
    expect((await cliente.desafio("crear")).tipo).toBe("ok");
    expect((await cliente.estado(sesion)).tipo).toBe("ok");
    expect((await cliente.regalo(sesion)).tipo).toBe("ok");
    expect(await cliente.crear(CREAR)).toMatchObject({ tipo: "ok", estado: 200, cuerpo: { estado: "activa", credentialId: CREDENCIAL } });
    expect((await cliente.perdida(TOKEN, C)).tipo).toBe("ok");
    expect((await cliente.cerrarSesiones(sesion)).tipo).toBe("ok");
    expect(await cliente.sellar(selloDe(-5n))).toMatchObject({ tipo: "ok", cuerpo: { estado: "enviado", nonce: "-5" } });
    expect((await cliente.sello(C, "-5")).tipo).toBe("ok");
    // El portero de mentira recibió cada pedido con la forma del contrato (si no, habría contestado 400 forma).
    expect(falso.llamadas.map((l) => l.ruta)).toEqual(["entrar", "desafio", "estado", "regalo", "crear", "perdida", "cerrar-sesiones", "sellar", "sello"]);
    // La sesión viaja solo en las rutas que la piden.
    for (const p of pedidos) expect(p.autorizacion !== null, p.ruta).toBe(["estado", "regalo", "cerrar-sesiones"].includes(p.ruta));
  });

  it("un error del contrato sale con su motivo, su fila de la tabla y si pudo salir", async () => {
    const { f } = fetchDelFalso({ crear: ["tope-persona:dia", "red:sin-saber", "interno"], sellar: ["ronda-cerca", "en-curso:enviado", "interno", "red:sin-saber"], estado: ["sesion:vencida", "interno"] });
    const cliente = crearClientePortero({ base: BASE, fetch: f });
    expect(await cliente.crear(CREAR)).toMatchObject({ tipo: "error", estado: 429, motivo: "tope-persona", pudoSalir: false, fila: { salida: "otra-forma" } });
    expect(await cliente.crear(CREAR)).toMatchObject({ tipo: "error", motivo: "red", pudoSalir: true });
    expect(await cliente.crear(CREAR)).toMatchObject({ tipo: "error", estado: 500, motivo: "interno", pudoSalir: true });
    expect(await cliente.sellar(selloDe(1n))).toMatchObject({ tipo: "error", motivo: "ronda-cerca", pudoSalir: false, fila: { salida: "reintentar" } });
    expect(await cliente.sellar(selloDe(1n))).toMatchObject({ tipo: "error", motivo: "en-curso", pudoSalir: true });
    expect(await cliente.sellar(selloDe(1n))).toMatchObject({ tipo: "error", estado: 500, motivo: "interno", pudoSalir: true });
    expect(await cliente.sellar(selloDe(1n))).toMatchObject({ tipo: "error", motivo: "red", pudoSalir: true });
    expect(await cliente.estado(SESION_CON_FORMA)).toMatchObject({ tipo: "error", motivo: "sesion" });
    expect(await cliente.estado(SESION_CON_FORMA)).toMatchObject({ tipo: "error", motivo: "interno", pudoSalir: false });
  });

  it("en crear y en sellar, un corte o una respuesta fuera del contrato es incierto; en las demás, sin respuesta", async () => {
    const { f } = fetchDelFalso({ crear: ["corte", "roto"], sellar: ["corte", "roto"], estado: ["corte"], sello: ["roto"], desafio: ["corte"] });
    const cliente = crearClientePortero({ base: BASE, fetch: f });
    expect(await cliente.crear(CREAR)).toEqual({ tipo: "incierto", detalle: "corte" });
    expect((await cliente.crear(CREAR)).tipo).toBe("incierto");
    expect(await cliente.sellar(selloDe(2n))).toEqual({ tipo: "incierto", detalle: "corte" });
    expect((await cliente.sellar(selloDe(2n))).tipo).toBe("incierto");
    expect((await cliente.estado(SESION_CON_FORMA)).tipo).toBe("sin-respuesta");
    expect((await cliente.sello(C, "2")).tipo).toBe("sin-respuesta");
    expect((await cliente.desafio("entrar")).tipo).toBe("sin-respuesta");
  });

  it("una respuesta que dice éxito pero no tiene la forma del contrato no se toma por buena", async () => {
    const f = (async () => new Response(JSON.stringify({ estado: "enviado", hash: "x", nonce: "1" }), { status: 200 })) as typeof fetch;
    expect((await crearClientePortero({ base: BASE, fetch: f }).sellar(selloDe(3n))).tipo).toBe("incierto");
    const g = (async () => new Response(JSON.stringify({ motivo: "inventado" }), { status: 418 })) as typeof fetch;
    expect((await crearClientePortero({ base: BASE, fetch: g }).sellar(selloDe(3n))).tipo).toBe("incierto");
  });

  it("no acepta una base que no es un portero", () => {
    for (const mala of ["ftp://x", "https://x/v1", "https://x?y", "x"]) expect(() => crearClientePortero({ base: mala }), mala).toThrow(/portero-base/);
  });
});

describe("con un servicio de antes, que no guarda quién entra (#861)", () => {
  it("decir lo que se leyó no cambia nada: entra igual, con el mismo cuerpo, y lo que no conoce no se toma por una falla", async () => {
    const { f, falso, pedidos } = fetchDelFalso(), leido = { version: "1", idioma: "es", aparato: "celular", novedades: true } as const;
    const cliente = crearClientePortero({ base: BASE, fetch: f });
    const r = await cliente.entrar(TOKEN, leido);
    if (r.tipo !== "ok") throw new Error("entrar");
    expect(pedidos.at(-1)?.cuerpo).toBe(JSON.stringify({ token: TOKEN }));
    expect(falso.llamadas.map((l) => l.ruta)).toEqual(["entrar"]);
    // No la conoce (404): no es "espera", que haría insistir, y Tu cuenta no ofrece las novedades.
    expect(await cliente.contacto("token-del-proveedor", { leido, hace: 0 })).toBeNull();
    expect(await cliente.novedades(r.cuerpo.sesion)).toBeNull();
    expect(await cliente.novedades(r.cuerpo.sesion, { novedades: true, frase: "1" })).toBeNull();
  });
});

describe("las cuentas de antes y crear con la sesión (18-dic)", () => {
  it("crear lleva la sesión solo si se la pasan, y entonces puede ir sin el token; unir lleva la sesión en la cabecera y el token del proveedor en el cuerpo", async () => {
    const { f, pedidos } = fetchDelFalso({ unir: ["ok", "otra-cuenta"] });
    const cliente = crearClientePortero({ base: BASE, fetch: f });
    const sesion = await SESION_FALSA(f);
    await cliente.crear(CREAR);
    expect(pedidos.at(-1)?.autorizacion).toBeNull();
    const { token: _sinToken, ...sinToken } = CREAR;
    expect((await cliente.crear(sinToken, sesion)).tipo).toBe("ok");
    expect(pedidos.at(-1)).toMatchObject({ ruta: "crear", autorizacion: `Bearer ${sesion}` });
    expect(JSON.parse(pedidos.at(-1)?.cuerpo ?? "{}")).not.toHaveProperty("token");
    expect(await cliente.unir(sesion, "pollar-token-de-prueba-1234567890")).toMatchObject({ tipo: "ok", cuerpo: { cuentas: [expect.stringMatching(/^G/)] } });
    expect(pedidos.at(-1)).toMatchObject({ ruta: "unir", autorizacion: `Bearer ${sesion}`, cuerpo: JSON.stringify({ pollar: "pollar-token-de-prueba-1234567890" }) });
    expect(await cliente.unir(sesion, "pollar-token-de-prueba-1234567890")).toMatchObject({ tipo: "error", estado: 409, motivo: "otra-cuenta" });
  });
});

describe("preguntar antes de repetir", () => {
  const preguntar = async (caso: string, menor?: number) => {
    const { f, pedidos } = fetchDelFalso({ sello: [caso] });
    const r = await resolverSelloIncierto(crearClientePortero({ base: BASE, fetch: f }), { cuenta: C, nonce: "-9", vence: 2_000_000 }, menor === undefined ? undefined : { menor });
    // Solo se pregunta: nunca se manda otro sello.
    expect(pedidos.map((p) => p.ruta)).toEqual(["sello"]);
    return r;
  };

  it("cada estado de la ruta 9 dice qué hacer", async () => {
    expect(await preguntar("ok")).toEqual({ saber: "sellado", sorteo: "17", hash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(await preguntar("enviado")).toMatchObject({ saber: "en-curso" });
    expect(await preguntar("reservado")).toMatchObject({ saber: "en-curso" });
    expect(await preguntar("ajeno")).toEqual({ saber: "ajeno" });
    expect(await preguntar("fallo")).toEqual({ saber: "fallo" });
    // Con una fila, el portero de mentira dice que la firma vence en el ledger 1.000.000. Sin fila (`no-recibido`) no dice nada,
    // como el de verdad (paquete D): vale el vencimiento con que se firmó, 2.000.000.
    expect(await preguntar("no-recibido", 999_999)).toEqual({ saber: "reenviable", venceLedger: 2_000_000 });
    expect(await preguntar("no-recibido", 2_000_001)).toEqual({ saber: "no-entro" });
    expect(await preguntar("devuelto", 999_000)).toEqual({ saber: "reenviable", venceLedger: 1_000_000 });
    expect(await preguntar("devuelto", 1_000_001)).toEqual({ saber: "no-entro" });
    // Sin saber el último ledger, no se da por vencida.
    expect(await preguntar("no-recibido")).toEqual({ saber: "reenviable", venceLedger: 2_000_000 });
    expect(await preguntar("corte")).toEqual({ saber: "sin-respuesta" });
    expect(await preguntar("interno")).toEqual({ saber: "sin-respuesta" });
  });

  it("un ajeno de la ruta 9 con el número que el portero leyó en el contrato llega con su número (paquete D, vuelta 3)", async () => {
    expect(await preguntar("ajeno-con-sorteo")).toEqual({ saber: "ajeno", sorteo: "17" });
  });

  it("para decir que la firma ya venció cuenta el menor de los nodos leídos, no el mayor", async () => {
    // Un nodo adelantado (o de otra red) dice 1.000.500 y el otro 999.999: la firma, que vence en 1.000.000, sigue viva.
    const { f } = fetchDelFalso({ sello: ["devuelto", "devuelto"] });
    const cliente = crearClientePortero({ base: BASE, fetch: f });
    const sello = { cuenta: C, nonce: "-9", vence: 2_000_000 };
    const viva: LecturaDelLedger = { ledger: 1_000_500, menor: 999_999, leidoEn: 0 };
    expect(await resolverSelloIncierto(cliente, sello, viva)).toEqual({ saber: "reenviable", venceLedger: 1_000_000 });
    // Solo cuando hasta el menor pasó el vencimiento, no entró.
    const vencida: LecturaDelLedger = { ledger: 1_000_500, menor: 1_000_001, leidoEn: 0 };
    expect(await resolverSelloIncierto(cliente, sello, vencida)).toEqual({ saber: "no-entro" });
  });

  it("la llave de un par en el estado de la persona", async () => {
    const { f } = fetchDelFalso();
    const cliente = crearClientePortero({ base: BASE, fetch: f });
    const sesion = await SESION_FALSA(f);
    expect(await buscarLlaveEnElEstado(cliente, sesion, CREDENCIAL, LLAVE)).toEqual({ saber: "no-esta" });
    await cliente.crear(CREAR);
    expect(await buscarLlaveEnElEstado(cliente, sesion, CREDENCIAL, LLAVE)).toMatchObject({ saber: "esta", llave: { credentialId: CREDENCIAL, publicKey: LLAVE, estado: "activa" } });
    // Otra llave con la misma credencial es otra cuenta: no se confunde.
    const otra = aBase64url(Uint8Array.of(4, ...new Uint8Array(64).fill(9)));
    expect(await buscarLlaveEnElEstado(cliente, sesion, CREDENCIAL, otra)).toEqual({ saber: "no-esta" });
    const conSesionVencida = fetchDelFalso({ estado: ["sesion:vencida"] });
    expect(await buscarLlaveEnElEstado(crearClientePortero({ base: BASE, fetch: conSesionVencida.f }), sesion, CREDENCIAL, LLAVE)).toEqual({ saber: "sesion" });
  });
});
