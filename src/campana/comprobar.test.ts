import { afterEach, expect, it, vi } from "vitest";
import { listHash } from "../protocol/canonical";
import { encodeProof } from "../protocol/proof";
import { bytesToHex, roundTime } from "../protocol/quicknet";
import { MARGEN_DE_NUMEROS } from "../protocol/verificacion";
import { contratosOficiales } from "../stellar/oficiales";
import { AVISOS_POR_SALA, comprobar, type Consulta } from "./comprobar";

const avisar = vi.hoisted(() => vi.fn());
vi.mock("../errores/aviso", () => ({ avisarError: avisar }));
afterEach(() => {
  avisar.mockClear();
  vi.unstubAllGlobals();
});

const contrato = contratosOficiales("testnet")[0]!;
const cuentas = [`G${"A".repeat(55)}`, `G${"B".repeat(55)}`];
const hash = "2".repeat(64);
const round = 1000;
const cierre = roundTime(round) - 30;
async function caso(names = cuentas, id = "7") {
  const base = {
    organizer: cuentas[0]!, listHash: bytesToHex(listHash(names)), count: names.length, numWinners: 1, round, meta: "",
  };
  const comprobante = "/verificar.html#" + await encodeProof({
    v: 2, names, net: contrato.red, contract: contrato.contractId, id, round, signature: "0".repeat(96), stx: hash,
  });
  const datos: Consulta = {
    red: contrato.red, contrato: contrato.contractId, promo: null, comprobante,
    sorteo: id, ronda: round, persona: names[1]!, ganadoras: [names[0]!],
  };
  const sello = { ...base, hash, hashInterior: hash, contractId: contrato.contractId, ledger: 123, closedAt: cierre };
  const guardado = {
    wasm: contrato.wasmSha256 as string | null, siguiente: Number(id) + 1,
    sello: { ...base, id, drawn: true, sealedAt: cierre, sealedLedger: 123 },
    resultado: { raffleId: id, round, drawnAt: cierre + 35, winners: [0], signature: "0".repeat(96), randomness: "0".repeat(64) },
  };
  const historial = vi.fn(async () => ({ ok: true as const, sello }));
  const registro = vi.fn(async () => guardado as never);
  return { datos, sello, guardado, historial, registro };
}

/** El comprobante de `caso()` como lo escribe un navegador que no comprime. */
const sinComprimir = (c: Awaited<ReturnType<typeof caso>>): string => btoa(JSON.stringify({
  v: 2, names: cuentas, net: contrato.red, contract: contrato.contractId, id: c.datos.sorteo, round, signature: "0".repeat(96), stx: hash,
})).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");

it("con una sola lectura dice las tres cosas, el lugar de la persona y cuánto pasó entre el sello y el número", async () => {
  const c = await caso();
  expect(await comprobar(c.datos, c)).toEqual({
    estado: "bien", renglones: ["si", "si", "si"], personas: 2, lugar: 2, segundos: 30, puesto: null,
  });
  expect(c.registro).toHaveBeenCalledExactlyOnceWith(contrato, "7", 2);
  // Sin promoción no hace falta la transacción, que baja la librería de Stellar.
  expect(c.historial).not.toHaveBeenCalled();
});

it("a quien ganó le dice en qué puesto salió", async () => {
  const c = await caso();
  expect(await comprobar({ ...c.datos, persona: cuentas[0]!, gano: true }, c)).toMatchObject({ estado: "bien", lugar: 1, puesto: { n: 1, suplente: false } });
});

it("las líneas anónimas comprueban la lista y el resultado, sin decir nada de la persona", async () => {
  const c = await caso([`p1:${"a".repeat(26)}`, `p1:${"b".repeat(25)}a`]);
  expect(await comprobar({ ...c.datos, persona: null, gano: true }, c)).toMatchObject({ estado: "bien", personas: 2, lugar: null, puesto: null });
  // Esa lista no es de cuentas: con una cuenta en la mano no se afirma nada.
  expect((await comprobar(c.datos, c)).estado).toBe("sin-leer");
});

it("quien no está en la lista se entera, y el resultado se comprueba igual", async () => {
  const c = await caso();
  expect(await comprobar({ ...c.datos, persona: `G${"C".repeat(55)}` }, c)).toMatchObject({ estado: "fuera", renglones: ["si", "no-se-supo", "si"], lugar: null });
});

it("un navegador que no abre el enlace comprimido lo dice, y no lo confunde con un enlace roto", async () => {
  const c = await caso(Array.from({ length: 30 }, (_, i) => `p1:${String(i).padStart(26, "a")}`));
  const datos = { ...c.datos, persona: null };
  expect(datos.comprobante).toContain("#z");
  // En Safari antes de 16.4 no está, y Chrome antes de 103 la trae sin este formato.
  for (const falta of [undefined, class { constructor() { throw new TypeError("deflate-raw"); } }]) {
    vi.stubGlobal("DecompressionStream", falta);
    expect(await comprobar(datos, c)).toMatchObject({ estado: "sin-leer", porDatos: true, viejo: true });
  }
  // Uno sin comprimir se lee igual en ese navegador.
  const crudo = await caso();
  expect((await comprobar({ ...crudo.datos, comprobante: "/verificar.html#r" + sinComprimir(crudo) }, crudo)).estado).toBe("bien");
  vi.unstubAllGlobals();
  expect((await comprobar(datos, c)).viejo).toBeUndefined();
  expect(await comprobar({ ...datos, comprobante: "/verificar.html#zroto" }, c)).not.toHaveProperty("viejo");
});

it("con la lista en la mano comprueba sin comprobante, por nombre", async () => {
  const nombres = ["Ana", "Beto", "Nora"];
  const c = await caso(nombres);
  const datos: Consulta = { red: contrato.red, contrato: contrato.contractId, sorteo: "7", ronda: round, lista: nombres, persona: "Nora", ganadoras: ["Ana"] };
  expect(await comprobar(datos, c)).toMatchObject({ estado: "bien", lugar: 3 });
  // La misma persona con dos lugares: está, y no se elige uno.
  expect(await comprobar({ ...datos, suyas: ["Beto", "Nora"] }, c)).toMatchObject({ estado: "bien", lugar: null });
});

it.each([
  ["otro sorteo que el que dijo la sala", { sorteo: "8" }], ["otra ronda que la que dijo la sala", { ronda: 42 }],
  ["un comprobante que no se entiende", { comprobante: "#no" }], ["un comprobante sin nada", { comprobante: "/verificar.html?demo=1" }],
] as const)("con %s no se afirma nada ni se pide nada", async (_, cambio) => {
  const c = await caso();
  expect((await comprobar({ ...c.datos, ...cambio }, c)).estado).toBe("sin-leer");
  expect(c.registro).not.toHaveBeenCalled();
});

it.each([
  ["otra ganadora de la misma lista", { ganadoras: [cuentas[1]!] }], ["una ganadora que no está en la lista", { ganadoras: [`G${"C".repeat(55)}`] }],
  ["una ganadora de más", { ganadoras: cuentas }],
  ["un ganaste que el resultado no dice", { gano: true }],
] as const)("%s no es lo que quedó grabado", async (_, cambio) => {
  const c = await caso();
  expect(await comprobar({ ...c.datos, ...cambio }, c)).toMatchObject({ estado: "distinto", renglones: ["si", "si", "no"] });
});

it("un comprobante con la firma cambiada no coincide, igual que en la página del comprobante, y da lo mismo cómo esté escrita", async () => {
  const c = await caso();
  c.guardado.resultado.signature = "ab".repeat(48);
  expect(await comprobar(c.datos, c)).toMatchObject({ estado: "distinto", renglones: ["si", "si", "no"] });
  const conFirma = (signature?: string) => encodeProof({
    v: 2, names: cuentas, net: contrato.red, contract: contrato.contractId, id: "7", round, stx: hash, ...(signature ? { signature } : {}),
  });
  c.datos.comprobante = `/verificar.html#${await conFirma("AB".repeat(48))}`;
  expect((await comprobar(c.datos, c)).estado).toBe("bien");
  // Un comprobante sin la firma no la contradice.
  c.datos.comprobante = `/verificar.html#${await conFirma()}`;
  expect((await comprobar(c.datos, c)).estado).toBe("bien");
});

/** El registro no es de Tinkazo: no coincide, y de las tres cosas no se afirma ninguna. */
const AJENO = { estado: "distinto", renglones: ["no-se-supo", "no-se-supo", "no-se-supo"] };
/** No se pudo contestar, y no fue el internet. */
const POR_DATOS = { estado: "sin-leer", porDatos: true };
/** Lo mismo, y dentro de un rato puede alcanzar. */
const ATRASADO = { ...POR_DATOS, atrasado: true };
const enlaceCon = async (cambio: Partial<Parameters<typeof encodeProof>[0]>) => `/verificar.html#${await encodeProof({
  v: 2, names: cuentas, net: contrato.red, contract: contrato.contractId, id: "7", round, signature: "0".repeat(96), stx: hash, ...cambio,
})}`;

it.each([
  ["un contrato que no es de Tinkazo", { contract: `C${"A".repeat(55)}` }], ["un número de sorteo mal escrito", { id: "07" }],
  ["una lista que no es como se sella", { names: [cuentas[0]!, `${cuentas[1]!} `] }], ["una lista de una sola persona", { names: [cuentas[0]!] }],
] as const)("un comprobante con %s no coincide, igual que en la página del comprobante", async (_, cambio) => {
  const c = await caso();
  const comprobante = await enlaceCon(cambio as never);
  expect(await comprobar({ ...c.datos, comprobante, persona: cuentas[0]! }, c)).toMatchObject(AJENO);
  expect(c.registro).not.toHaveBeenCalled();
});

it("un sorteo hecho en un contrato retirado, después del último de Tinkazo, no es de Tinkazo", async () => {
  const viejo = contratosOficiales("testnet").find((x) => x.ultimoId !== undefined)!;
  const c = await caso();
  const id = String(viejo.ultimoId! + 1);
  c.datos.comprobante = await enlaceCon({ contract: viejo.contractId, id });
  expect(await comprobar({ ...c.datos, sorteo: id }, c)).toMatchObject(AJENO);
  expect(c.registro).not.toHaveBeenCalled();
});

it("un número que el contrato nunca dio no es de Tinkazo, y uno recién dado puede ser un servicio atrasado", async () => {
  const c = await caso();
  Object.assign(c.guardado, { sello: null, resultado: null, siguiente: 1 });
  const con = async (id: string) => comprobar({ ...c.datos, sorteo: id, comprobante: await enlaceCon({ id }) }, c);
  expect(await con(String(1n + MARGEN_DE_NUMEROS))).toMatchObject(AJENO);
  expect(await con(String(MARGEN_DE_NUMEROS))).toMatchObject(ATRASADO);
});

it("lo que no depende del internet no le echa la culpa, y una lectura que falla sí", async () => {
  const c = await caso();
  expect(await comprobar({ ...c.datos, comprobante: "#no" }, c)).toMatchObject(POR_DATOS);
  expect(await comprobar({ ...c.datos, sorteo: "8" }, c)).toMatchObject(POR_DATOS);
  c.registro.mockRejectedValueOnce(new Error("rpc 429"));
  expect(await comprobar(c.datos, c)).not.toHaveProperty("porDatos");
  Object.assign(c.guardado, { sello: null, resultado: null });
  expect(await comprobar(c.datos, c)).toMatchObject(ATRASADO);
  expect(await comprobar({ ...c.datos, comprobante: "#no" }, c)).not.toHaveProperty("atrasado");
  expect(avisar).toHaveBeenCalledTimes(1);
});

it("con el premio guardado y un comprobante sin la transacción del sello, no es el internet y no pide de más", async () => {
  const c = await caso();
  c.datos.comprobante = await enlaceCon({ stx: undefined as never });
  expect(await comprobar({ ...c.datos, promo: "5" }, c)).toMatchObject(POR_DATOS);
  expect(c.historial).not.toHaveBeenCalled();
});

it.each([
  ["fallida", AJENO], ["no-es-un-sello", AJENO], ["contrato-ajeno", AJENO], ["no-encontrada", ATRASADO], ["fuera-de-ventana", POR_DATOS],
] as const)("con el premio guardado, una transacción %s no es una falla del internet", async (error, espera) => {
  const c = await caso();
  c.historial.mockResolvedValueOnce({ ok: false, error } as never);
  expect(await comprobar({ ...c.datos, promo: "5" }, c)).toMatchObject(espera);
  c.historial.mockResolvedValueOnce({ ok: false, error: "red-caida" } as never);
  expect(await comprobar({ ...c.datos, promo: "5" }, c)).not.toHaveProperty("porDatos");
});

it("sin saber quiénes salieron no hay con qué cotejar: no pide nada y no dice que algo no coincide", async () => {
  const c = await caso();
  expect((await comprobar({ ...c.datos, ganadoras: [] }, c)).estado).toBe("sin-leer");
  expect(c.registro).not.toHaveBeenCalled();
});

it("una lectura que falla se avisa a quien mantiene el sitio, salvo sin internet o si la persona ya cerró", async () => {
  const c = await caso();
  const falla = new Error("registro-deforme");
  c.registro.mockRejectedValue(falla);
  await comprobar(c.datos, c);
  expect(avisar).toHaveBeenCalledExactlyOnceWith("sinLeer", "verificar", falla);
  await comprobar({ ...c.datos, signal: AbortSignal.abort() }, c);
  vi.stubGlobal("navigator", { onLine: false });
  await comprobar(c.datos, c);
  expect(avisar).toHaveBeenCalledTimes(1);
});

it("si no puede leer una sala entera se avisa por unos pocos, y en una sala chica por todos", async () => {
  const azar = vi.spyOn(Math, "random");
  for (const [personas, avisan] of [[300, AVISOS_POR_SALA], [AVISOS_POR_SALA, AVISOS_POR_SALA]] as const) {
    avisar.mockClear();
    const nombres = Array.from({ length: personas }, (_, i) => `Persona ${i}`);
    const c = await caso(nombres);
    c.registro.mockRejectedValue(new Error("rpc 429"));
    const datos: Consulta = { red: contrato.red, contrato: contrato.contractId, sorteo: "7", ronda: round, lista: nombres, persona: null, ganadoras: [nombres[0]!] };
    // El azar de cada celular, parejo entre 0 y 1.
    for (let i = 0; i < personas; i++) {
      azar.mockReturnValue(i / personas);
      expect((await comprobar(datos, c)).estado).toBe("sin-leer");
    }
    expect(avisar).toHaveBeenCalledTimes(avisan);
  }
  azar.mockRestore();
});

it("en una campaña, donde la lista llega con el comprobante, tampoco avisa la sala entera", async () => {
  const letras = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const sala = Array.from({ length: 300 }, (_, i) => `G${letras[i >> 5]}${letras[i & 31]}${"A".repeat(53)}`);
  const c = await caso(sala);
  c.registro.mockRejectedValue(new Error("rpc 429"));
  const azar = vi.spyOn(Math, "random").mockReturnValue(0.5);
  expect((await comprobar(c.datos, c)).estado).toBe("sin-leer");
  expect(c.registro).toHaveBeenCalledTimes(1);
  expect(avisar).not.toHaveBeenCalled();
  azar.mockReturnValue(0.01);
  await comprobar(c.datos, c);
  expect(avisar).toHaveBeenCalledTimes(1);
  azar.mockRestore();
});

it.each([["en la misma ronda", 0], ["después del número", 5], ["con menos de 30 segundos", -29]])("un sello %s no es de antes", async (_, s) => {
  const c = await caso();
  c.guardado.sello.sealedAt = roundTime(round) + s;
  expect(await comprobar(c.datos, c)).toMatchObject({ estado: "distinto", renglones: ["no", "si", "si"], segundos: null });
});

it("otra lista que la sellada: no se dice ningún lugar ni nada del resultado", async () => {
  const c = await caso();
  c.guardado.sello.listHash = "ab".repeat(32);
  expect(await comprobar(c.datos, c)).toMatchObject({ estado: "distinto", renglones: ["si", "no", "no-se-supo"], lugar: null });
});

it("con varios ganadores mira cada puesto: dos cambiados de lugar no coinciden", async () => {
  const c = await caso();
  c.guardado.sello.numWinners = 2;
  c.guardado.resultado.winners = [0, 1];
  c.datos.ganadoras = cuentas;
  expect(await comprobar(c.datos, c)).toMatchObject({ estado: "bien", puesto: { n: 2 } });
  c.datos.ganadoras = [cuentas[1]!, cuentas[0]!];
  expect((await comprobar(c.datos, c)).estado).toBe("distinto");
  // Dos puestos no pueden ser de la misma línea.
  c.datos.ganadoras = [cuentas[0]!, cuentas[0]!];
  c.guardado.resultado.winners = [0, 0];
  expect((await comprobar(c.datos, c)).estado).toBe("distinto");
});

it("sellado y sin resultado todavía se está guardando, y no es que algo no coincida", async () => {
  const c = await caso();
  c.guardado.sello.drawn = false;
  Object.assign(c.guardado, { resultado: null });
  expect(await comprobar(c.datos, c)).toMatchObject({ estado: "pendiente", renglones: ["si", "si", "no-se-supo"] });
});

it("si el registro ya no lo tiene, no contesta o falla, no hay veredicto", async () => {
  const c = await caso();
  c.registro.mockRejectedValueOnce(new Error("rpc 429"));
  expect((await comprobar(c.datos, c)).estado).toBe("sin-leer");
  expect(c.registro).toHaveBeenCalledTimes(1);
  Object.assign(c.guardado, { sello: null, resultado: null });
  expect((await comprobar(c.datos, c)).estado).toBe("sin-leer");
  c.guardado.wasm = null;
  expect((await comprobar(c.datos, c)).estado).toBe("sin-leer");
  // En esa dirección corre otro programa: eso sí se leyó, y no es el de Tinkazo.
  c.guardado.wasm = "ab".repeat(32);
  // De las tres cosas no se leyó ninguna: no se acusa a nadie de haber sellado tarde.
  expect(await comprobar(c.datos, c)).toMatchObject({ estado: "distinto", renglones: ["no-se-supo", "no-se-supo", "no-se-supo"] });
});

it("no acepta la promoción del sorteo 22 para el 21", async () => {
  const c = await caso(cuentas, "21");
  const premio = {
    contrato: "C" + "P".repeat(55), promocionId: "5", sorteoId: "22", deposito: "1", token: "USDC",
    inKind: false, rulesHash: hash, listHash: c.sello.listHash, premios: [],
  };
  Object.assign(c.sello, { premio });
  c.datos.promo = premio.promocionId;
  expect(await comprobar(c.datos, c)).toMatchObject({ estado: "distinto", renglones: ["si", "si", "no"] });
  premio.sorteoId = "21";
  expect((await comprobar(c.datos, c)).estado).toBe("bien");
  expect((await comprobar({ ...c.datos, promo: "23" }, c)).estado).toBe("distinto");
  c.historial.mockResolvedValueOnce({ ok: false, error: "red-caida" } as never);
  expect((await comprobar(c.datos, c)).estado).toBe("sin-leer");
});

it("si la persona cerró mientras leía, no sigue pidiendo", async () => {
  const c = await caso();
  const corte = new AbortController();
  c.registro.mockImplementationOnce(async () => {
    corte.abort();
    return c.guardado as never;
  });
  expect((await comprobar({ ...c.datos, promo: "5", signal: corte.signal }, c)).estado).toBe("sin-leer");
  expect(c.historial).not.toHaveBeenCalled();
});
