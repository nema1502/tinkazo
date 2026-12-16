import { Address, StrKey, TransactionBuilder, hash, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { claveDeInstancia, controlEnVivo, leerHuellaDeLaSimulacion, revisarCantidadDeReglas, revisarInstancia, revisarRegla, type CuentaEsperada } from "./control-vivo";
import { firmanteExterno } from "./firma";
import { CODIGO_CUENTA, REDES_DE_LLAVE } from "./redes";
import { VIDA_DE_LA_FIRMA_LEDGERS } from "./entrada";
import { RespuestaDeLaRed, SinRespuestaDelRpc, crearLlamadorRpc, leerUltimoLedger, simularLectura, type LlamadorRpc } from "./rpc-llave";

/**
 * El control en vivo contra lo que contestó de verdad la red de prueba el 8 de diciembre de 2026, leído sin firmar ni gastar
 * nada, para una cuenta c514d35e que nació en esa red (`src/prueba-llave/datos-reales.ts`): la cantidad de reglas, la regla
 * 0 y la instancia. Sobre esas respuestas se cambia lo que una cuenta alterada cambiaría.
 */

const CUENTA_REAL = "CD4I4P74ZZAFEYD4XIJTSX3EFFDBVQ2E2NQON6PT5E2GECCFEIVDSRQI";
const CANTIDAD_REAL = "AAAAAwAAAAE=";
const REGLA_REAL =
  "AAAAEQAAAAEAAAAIAAAADwAAAAxjb250ZXh0X3R5cGUAAAAQAAAAAQAAAAEAAAAPAAAAB0RlZmF1bHQAAAAADwAAAAJpZAAAAAAAAwAAAAAAAAAPAAAABG5hbWUAAAAOAAAACG11bHRpc2lnAAAADwAAAAhwb2xpY2llcwAAABAAAAABAAAAAAAAAA8AAAAKcG9saWN5X2lkcwAAAAAAEAAAAAEAAAAAAAAADwAAAApzaWduZXJfaWRzAAAAAAAQAAAAAQAAAAEAAAADAAAAAAAAAA8AAAAHc2lnbmVycwAAAAAQAAAAAQAAAAEAAAAQAAAAAQAAAAMAAAAPAAAACEV4dGVybmFsAAAAEgAAAAG+RSDwfubeCBGA2j8IjsapddrC1fpjzH1qwT+E3TPyhwAAAA0AAABhBIyYqw4kuQdlLzjzwhAu9L76jgY9N34ly7iJuTbKuwA6vKNZDmcWrLXkBsTmint8eP7lbdSzXIzPFkoLu+6P1KMVDNR1PYIY2cuvyXJJykSwpI+rgSRPogyP2EDfhD4IUgAAAAAAAA8AAAALdmFsaWRfdW50aWwAAAAAAQ==";
const INSTANCIA_REAL =
  "AAAABgAAAAAAAAAB+I4//M5AUmB8uhM5X2QpRhrDRNNg5vnz6TRiCEUiKjkAAAAUAAAAAQAAABMAAAAAxRTTXqZ+rqm/wfszJ4VMDAYRG8Hd69T+IXxQTBAEueEAAAABAAAAAwAAABAAAAABAAAAAQAAAA8AAAAFQ291bnQAAAAAAAADAAAAAQAAABAAAAABAAAAAQAAAA8AAAAGTmV4dElkAAAAAAADAAAAAQAAABAAAAABAAAAAQAAAA8AAAAMTmV4dFNpZ25lcklkAAAAAwAAAAE=";
const ULTIMO_LEDGER_REAL = 6_150_842;

const fila = REDES_DE_LLAVE.testnet;
const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
const texto = (s: string): Uint8Array => new TextEncoder().encode(s);

/** La llave y la credencial de la cuenta real, sacadas de su firmante (65 bytes de la llave y el resto de la credencial). */
const { LLAVE, CREDENCIAL } = (() => {
  const regla = xdr.ScVal.fromXdr(REGLA_REAL, "base64");
  if (regla.type !== "scvMap" || !regla.map) throw new Error("regla");
  const firmantes = regla.map.find((e) => e.key.type === "scvSymbol" && String(e.key.value) === "signers")?.val;
  if (firmantes?.type !== "scvVec" || !firmantes.vec) throw new Error("firmantes");
  const unico = firmantes.vec[0];
  if (unico?.type !== "scvVec" || !unico.vec) throw new Error("firmante");
  const datos = unico.vec[2];
  if (datos?.type !== "scvBytes") throw new Error("datos");
  const b = Uint8Array.from(datos.bytes.toBytes());
  return { LLAVE: b.slice(0, 65), CREDENCIAL: b.slice(65) };
})();
const FIRMANTE = firmanteExterno(fila.verificador, LLAVE, CREDENCIAL);
const ESPERADA: CuentaEsperada = { cuenta: CUENTA_REAL, fila, llave: LLAVE, credencial: CREDENCIAL };

/** La regla real con un campo cambiado (o quitado con `null`), o con el campo repetido (el original dos veces). */
function reglaCon(nombre: string, valor: xdr.ScVal | null, repetir = false): string {
  const regla = xdr.ScVal.fromXdr(REGLA_REAL, "base64");
  if (regla.type !== "scvMap" || !regla.map) throw new Error("regla");
  const entradas: xdr.ScMapEntry[] = [];
  for (const e of regla.map) {
    if (e.key.type === "scvSymbol" && String(e.key.value) === nombre) {
      if (repetir) entradas.push(e, new xdr.ScMapEntry({ key: e.key, val: e.val }));
      else if (valor) entradas.push(new xdr.ScMapEntry({ key: e.key, val: valor }));
    } else entradas.push(e);
  }
  return xdr.ScVal.scvMap(entradas).toXdr("base64");
}

/** La instancia real con el hash del código reemplazado byte a byte (aparece una sola vez). */
function instanciaConCodigo(otro: Uint8Array): string {
  const bytes = Uint8Array.from(xdr.LedgerEntryData.fromXdr(INSTANCIA_REAL, "base64").toXdr());
  const codigo = Uint8Array.from(CODIGO_CUENTA.match(/../g) ?? [], (x) => parseInt(x, 16));
  const donde = hex(bytes).indexOf(CODIGO_CUENTA) / 2;
  expect(donde).toBeGreaterThan(0);
  expect(hex(bytes).indexOf(CODIGO_CUENTA, donde * 2 + 2)).toBe(-1);
  bytes.set(otro.length === 32 ? otro : codigo, donde);
  return xdr.LedgerEntryData.fromXdr(bytes).toXdr("base64");
}

/** La instancia real con otro tipo de ejecutable: el del activo de Stellar. */
function instanciaDeActivo(): string {
  const datos = xdr.LedgerEntryData.fromXdr(INSTANCIA_REAL, "base64");
  if (datos.type !== "contractData") throw new Error("instancia");
  const d = datos.contractData;
  if (d.val.type !== "scvContractInstance") throw new Error("instancia");
  const val = xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: xdr.ContractExecutable.contractExecutableStellarAsset(), storage: d.val.instance.storage }));
  return xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: d.ext, contract: d.contract, key: d.key, durability: d.durability, val })).toXdr("base64");
}

describe("lo que contestó la red de prueba de verdad", () => {
  it("el firmante que arma el sitio es byte a byte el que guarda la cuenta real", () => {
    expect(LLAVE[0]).toBe(0x04);
    expect(CREDENCIAL.length).toBe(32);
    expect(revisarRegla(REGLA_REAL, FIRMANTE)).toBeNull();
  });

  it("la cuenta real corre el código c514d35e y tiene una sola regla", () => {
    expect(revisarInstancia(INSTANCIA_REAL, CUENTA_REAL, CODIGO_CUENTA)).toBeNull();
    expect(revisarCantidadDeReglas(CANTIDAD_REAL)).toBeNull();
    // La clave de la instancia es la que leyó la red.
    expect(claveDeInstancia(CUENTA_REAL).toXdr("base64")).toBe("AAAABgAAAAH4jj/8zkBSYHy6EzlfZClGGsNE02Dm+fPpNGIIRSIqOQAAABQAAAAB");
  });
});

describe("lo que una cuenta alterada cambiaría", () => {
  it("dos reglas, o ninguna", () => {
    expect(revisarCantidadDeReglas(xdr.ScVal.scvU32(2).toXdr("base64"))).toBe("otra-regla");
    expect(revisarCantidadDeReglas(xdr.ScVal.scvU32(0).toXdr("base64"))).toBe("otra-regla");
    // Legible y de otro tipo es contenido distinto; lo que no se decodifica es ilegible.
    expect(revisarCantidadDeReglas(xdr.ScVal.scvU64(1n).toXdr("base64"))).toBe("cantidad-otro-tipo");
    expect(revisarCantidadDeReglas("nada")).toBe("cantidad-ilegible");
  });

  it("dos firmantes, ninguno, otro firmante o uno delegado", () => {
    const otraLlave = Uint8Array.from(LLAVE);
    otraLlave[10] = (otraLlave[10] ?? 0) ^ 1;
    const otro = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), xdr.ScVal.scvAddress(Address.fromString(fila.verificador).toScAddress()), xdr.ScVal.scvBytes(Uint8Array.of(...LLAVE, 9, 9, 9))]);
    expect(revisarRegla(reglaCon("signers", xdr.ScVal.scvVec([FIRMANTE, otro])), FIRMANTE)).toBe("firmante-de-mas");
    expect(revisarRegla(reglaCon("signers", xdr.ScVal.scvVec([otro, FIRMANTE])), FIRMANTE)).toBe("firmante-de-mas");
    expect(revisarRegla(reglaCon("signers", xdr.ScVal.scvVec([])), FIRMANTE)).toBe("sin-firmante");
    expect(revisarRegla(reglaCon("signers", xdr.ScVal.scvVec([otro])), FIRMANTE)).toBe("otro-firmante");
    const conOtroVerificador = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), xdr.ScVal.scvAddress(Address.fromString(REDES_DE_LLAVE.mainnet.verificador).toScAddress()), xdr.ScVal.scvBytes(Uint8Array.of(...LLAVE, ...CREDENCIAL))]);
    expect(revisarRegla(reglaCon("signers", xdr.ScVal.scvVec([conOtroVerificador])), FIRMANTE)).toBe("otro-firmante");
    const delegado = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Delegated"), xdr.ScVal.scvAddress(Address.fromString(StrKey.encodeEd25519PublicKey(hash(texto("g")))).toScAddress())]);
    expect(revisarRegla(reglaCon("signers", xdr.ScVal.scvVec([delegado])), FIRMANTE)).toBe("otro-firmante");
    expect(revisarRegla(reglaCon("signer_ids", xdr.ScVal.scvVec([xdr.ScVal.scvU32(0), xdr.ScVal.scvU32(1)])), FIRMANTE)).toBe("firmante-de-mas");
  });

  it("una política", () => {
    const politica = xdr.ScVal.scvAddress(Address.fromString(StrKey.encodeContract(hash(texto("politica")))).toScAddress());
    expect(revisarRegla(reglaCon("policies", xdr.ScVal.scvVec([politica])), FIRMANTE)).toBe("politicas");
    expect(revisarRegla(reglaCon("policy_ids", xdr.ScVal.scvVec([xdr.ScVal.scvU32(0)])), FIRMANTE)).toBe("politicas");
  });

  it("otro tipo de regla, un vencimiento, otro número o una forma que no se lee", () => {
    const deLlamada = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("CallContract"), xdr.ScVal.scvAddress(Address.fromString(fila.contrato).toScAddress())]);
    expect(revisarRegla(reglaCon("context_type", deLlamada), FIRMANTE)).toBe("regla-otro-tipo");
    expect(revisarRegla(reglaCon("valid_until", xdr.ScVal.scvU32(7_000_000)), FIRMANTE)).toBe("regla-vence");
    expect(revisarRegla(reglaCon("id", xdr.ScVal.scvU32(1)), FIRMANTE)).toBe("regla-otro-id");
    // Una regla que se lee pero no tiene la forma es contenido distinto.
    expect(revisarRegla(reglaCon("policies", null), FIRMANTE)).toBe("regla-otra-forma");
    expect(revisarRegla(reglaCon("signers", null), FIRMANTE)).toBe("regla-otra-forma");
    expect(revisarRegla(reglaCon("valid_until", null), FIRMANTE)).toBe("regla-vence");
    expect(revisarRegla(reglaCon("signers", null, true), FIRMANTE)).toBe("regla-otra-forma");
    expect(revisarRegla(xdr.ScVal.scvVec([]).toXdr("base64"), FIRMANTE)).toBe("regla-otra-forma");
    // Solo lo que no se decodifica es ilegible.
    expect(revisarRegla("AAAA", FIRMANTE)).toBe("regla-ilegible");
    expect(revisarRegla(REGLA_REAL.slice(0, 40), FIRMANTE)).toBe("regla-ilegible");
  });

  it("otro código, otro tipo de ejecutable, otra cuenta u otra entrada", () => {
    expect(revisarInstancia(instanciaConCodigo(hash(texto("otro-codigo"))), CUENTA_REAL, CODIGO_CUENTA)).toBe("otro-codigo");
    expect(revisarInstancia(instanciaDeActivo(), CUENTA_REAL, CODIGO_CUENTA)).toBe("otro-ejecutable");
    expect(revisarInstancia(INSTANCIA_REAL, StrKey.encodeContract(hash(texto("otra"))), CODIGO_CUENTA)).toBe("instancia-de-otra-cuenta");
    expect(revisarInstancia("AAAA", CUENTA_REAL, CODIGO_CUENTA)).toBe("instancia-ilegible");
  });
});

/**
 * Lo que armó la simulación de cada lectura sobre la misma cuenta real, ya archivada, el 8 de diciembre de 2026 (de nuevo sin
 * firmar ni gastar): la huella lee el código c514d35e y escribe la instancia, y la instancia es la primera archivada
 * (`archivedSorobanEntries` = [0]). La cantidad y la regla que devolvieron son las de arriba, byte a byte.
 */
const DATOS_CANTIDAD_ARCHIVADA_REAL = "AAAAAQAAAAEAAAAAAAAAAQAAAAfFFNNepn6uqb/B+zMnhUwMBhEbwd3r1P4hfFBMEAS54QAAAAEAAAAGAAAAAfiOP/zOQFJgfLoTOV9kKUYaw0TTYOb58+k0YghFIio5AAAAFAAAAAEACmchAAAA3AAAANwAAAAAAAECKA==";
const DATOS_REGLA_ARCHIVADA_REAL =
  "AAAAAQAAAAEAAAAAAAAAAwAAAAYAAAAB+I4//M5AUmB8uhM5X2QpRhrDRNNg5vnz6TRiCEUiKjkAAAAQAAAAAQAAAAIAAAAPAAAAD0NvbnRleHRSdWxlRGF0YQAAAAADAAAAAAAAAAEAAAAGAAAAAfiOP/zOQFJgfLoTOV9kKUYaw0TTYOb58+k0YghFIio5AAAAEAAAAAEAAAACAAAADwAAAApTaWduZXJEYXRhAAAAAAADAAAAAAAAAAEAAAAHxRTTXqZ+rqm/wfszJ4VMDAYRG8Hd69T+IXxQTBAEueEAAAABAAAABgAAAAH4jj/8zkBSYHy6EzlfZClGGsNE02Dm+fPpNGIIRSIqOQAAABQAAAABAA3k6gAAANwAAADcAAAAAAAFiQ8=";

const deHex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));

/**
 * Los datos de una simulación armados según el XDR: lee el código (y `leidas`) y escribe `archivadas`. Las archivadas son
 * todas las que escribe, o las de `indices`.
 */
function datosDeSimulacion(o: { archivadas?: xdr.LedgerKey[]; indices?: number[]; leidas?: xdr.LedgerKey[]; codigo?: string } = {}): string {
  const codigo = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: deHex(o.codigo ?? CODIGO_CUENTA) }));
  const readWrite = o.archivadas ?? [];
  const resources = new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: [...(o.leidas ?? []), codigo], readWrite }), instructions: 700_000, diskReadBytes: 220, writeBytes: 220 });
  const indices = o.indices ?? readWrite.map((_, i) => i);
  const ext = indices.length > 0 ? xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: indices })) : xdr.SorobanTransactionDataExt.v0();
  return new xdr.SorobanTransactionData({ ext, resources, resourceFee: 66_000n }).toXdr("base64");
}

interface Guion {
  cantidad?: string | Error;
  regla?: string | Error;
  instancia?: string | null | Error;
  /** La vida de la instancia (`liveUntilLedgerSeq`) tal cual: sin la clave, 0, como la devolvió la red real. */
  vive?: unknown;
  /** El último ledger (`latestLedger`) tal cual: sin la clave, el real. */
  ultimo?: unknown;
  /** Los datos de la transacción de cada simulación (`transactionData`): sin la clave, no vienen. */
  datos?: { cantidad?: string; regla?: string };
}

/** Un RPC de mentira que contesta lo real, salvo lo que se le cambie. Cuenta lo que se le pidió. */
function rpcFalso(o: Guion = {}): LlamadorRpc & { pedidos: string[] } {
  const pedidos: string[] = [];
  return {
    pedidos,
    async llamar<T>(metodo: string, params: unknown): Promise<T> {
      if (metodo === "getLedgerEntries") {
        pedidos.push("instancia");
        if (o.instancia instanceof Error) throw o.instancia;
        const datos = o.instancia === undefined ? INSTANCIA_REAL : o.instancia;
        const vive = Object.hasOwn(o, "vive") ? o.vive : 0;
        const ultimo = Object.hasOwn(o, "ultimo") ? o.ultimo : ULTIMO_LEDGER_REAL;
        return { entries: datos === null ? [] : [{ xdr: datos, liveUntilLedgerSeq: vive }], latestLedger: ultimo } as T;
      }
      if (metodo === "simulateTransaction") {
        const tx = TransactionBuilder.fromXDR((params as { transaction: string }).transaction, fila.passphrase);
        const op = tx.operations[0];
        if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("simulación rara");
        expect(Address.fromScAddress(op.func.invokeContract.contractAddress).toString()).toBe(CUENTA_REAL);
        const funcion = String(op.func.invokeContract.functionName);
        pedidos.push(funcion);
        const esCantidad = funcion === "get_context_rules_count";
        const r = esCantidad ? (o.cantidad ?? CANTIDAD_REAL) : (o.regla ?? REGLA_REAL);
        if (r instanceof Error) throw r;
        const datos = esCantidad ? o.datos?.cantidad : o.datos?.regla;
        return { results: [{ xdr: r, auth: [] }], latestLedger: ULTIMO_LEDGER_REAL, ...(datos ? { transactionData: datos } : {}) } as T;
      }
      throw new Error(`método ${metodo}`);
    },
  };
}

describe("controlEnVivo: tres desenlaces distintos", () => {
  it("la cuenta real, con la entrada viva: ok, con las tres lecturas", async () => {
    const rpc = rpcFalso({ vive: ULTIMO_LEDGER_REAL + 100_000 });
    expect(await controlEnVivo(ESPERADA, rpc)).toEqual({ estado: "ok" });
    expect([...rpc.pedidos].sort()).toEqual(["get_context_rule", "get_context_rules_count", "instancia"]);
  });

  it("la cuenta real tal como estaba (la instancia vencida): archivada, que no es alterada", async () => {
    expect(await controlEnVivo(ESPERADA, rpcFalso())).toEqual({ estado: "archivada" });
  });

  it("dos reglas, dos firmantes, una política u otro código: alterada", async () => {
    const politica = xdr.ScVal.scvAddress(Address.fromString(StrKey.encodeContract(hash(texto("politica")))).toScAddress());
    const otro = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), xdr.ScVal.scvAddress(Address.fromString(fila.verificador).toScAddress()), xdr.ScVal.scvBytes(Uint8Array.of(...LLAVE, 1))]);
    const vive = ULTIMO_LEDGER_REAL + 10;
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, cantidad: xdr.ScVal.scvU32(2).toXdr("base64") }))).toEqual({ estado: "alterada", motivo: "otra-regla" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, regla: reglaCon("signers", xdr.ScVal.scvVec([FIRMANTE, otro])) }))).toEqual({ estado: "alterada", motivo: "firmante-de-mas" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, regla: reglaCon("policies", xdr.ScVal.scvVec([politica])) }))).toEqual({ estado: "alterada", motivo: "politicas" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, instancia: instanciaConCodigo(hash(texto("otro"))) }))).toEqual({ estado: "alterada", motivo: "otro-codigo" });
    // Archivada y con el contenido distinto, sigue siendo alterada.
    expect(await controlEnVivo(ESPERADA, rpcFalso({ cantidad: xdr.ScVal.scvU32(2).toXdr("base64") }))).toEqual({ estado: "alterada", motivo: "otra-regla" });
    // Otra llave en el aparato (la cuenta no es la suya): el firmante no coincide.
    expect(await controlEnVivo({ ...ESPERADA, credencial: Uint8Array.of(1, 2, 3) }, rpcFalso({ vive }))).toEqual({ estado: "alterada", motivo: "otro-firmante" });
  });

  it("la regla 0 que ya no está: el contrato contesta con su error y eso prueba la alteración", async () => {
    const sinRegla = new RespuestaDeLaRed("HostError: Error(Contract, #3000)\n\nEvent log...");
    expect(await controlEnVivo(ESPERADA, rpcFalso({ regla: sinRegla }))).toEqual({ estado: "alterada", motivo: "regla-error-del-contrato" });
  });

  it("una lectura que no contestó: sin respuesta, sin marcar nada", async () => {
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: new SinRespuestaDelRpc("corte") }))).toEqual({ estado: "sin-respuesta", detalle: "instancia" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null }))).toEqual({ estado: "sin-respuesta", detalle: "sin-instancia" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ cantidad: new SinRespuestaDelRpc("corte") }))).toEqual({ estado: "sin-respuesta", detalle: "cantidad" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ regla: new SinRespuestaDelRpc("http-503") }))).toEqual({ estado: "sin-respuesta", detalle: "regla" });
    // Un error de la red que no es del contrato tampoco prueba nada.
    expect(await controlEnVivo(ESPERADA, rpcFalso({ regla: new RespuestaDeLaRed("transaction simulation failed: ledger closed") }))).toEqual({ estado: "sin-respuesta", detalle: "regla" });
    // Pero si otra lectura prueba la alteración, gana la prueba.
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: instanciaConCodigo(hash(texto("otro"))), regla: new SinRespuestaDelRpc("corte") }))).toEqual({ estado: "alterada", motivo: "otro-codigo" });
  });

  it("lo que no se puede decodificar no prueba nada: sin respuesta, nunca alterada", async () => {
    const vive = ULTIMO_LEDGER_REAL + 10;
    // Una instancia cortada, una cantidad y una regla que no son XDR.
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, instancia: INSTANCIA_REAL.slice(0, 40) }))).toEqual({ estado: "sin-respuesta", detalle: "instancia-ilegible" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, instancia: "AAAA" }))).toEqual({ estado: "sin-respuesta", detalle: "instancia-ilegible" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, cantidad: "nada" }))).toEqual({ estado: "sin-respuesta", detalle: "cantidad-ilegible" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, regla: "AAAA" }))).toEqual({ estado: "sin-respuesta", detalle: "regla-ilegible" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, regla: REGLA_REAL.slice(0, 40) }))).toEqual({ estado: "sin-respuesta", detalle: "regla-ilegible" });
    // Con la instancia archivada pasa lo mismo: lo ilegible no deja decidir.
    expect(await controlEnVivo(ESPERADA, rpcFalso({ cantidad: "nada" }))).toEqual({ estado: "sin-respuesta", detalle: "cantidad-ilegible" });
    // Si otra lectura legible prueba la alteración, gana la prueba.
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, instancia: "AAAA", cantidad: xdr.ScVal.scvU32(2).toXdr("base64") }))).toEqual({ estado: "alterada", motivo: "otra-regla" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, regla: "AAAA", instancia: instanciaConCodigo(hash(texto("otro"))) }))).toEqual({ estado: "alterada", motivo: "otro-codigo" });
    // Lo legible y distinto sí es alterada.
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, cantidad: xdr.ScVal.scvU64(1n).toXdr("base64") }))).toEqual({ estado: "alterada", motivo: "cantidad-otro-tipo" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive, regla: xdr.ScVal.scvVec([]).toXdr("base64") }))).toEqual({ estado: "alterada", motivo: "regla-otra-forma" });
  });

  it("un nodo que contesta algo ilegible se descarta y se le pregunta al siguiente", async () => {
    const respuesta = (cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: 200, headers: { "content-type": "application/json" } });
    /** Dos nodos: el primero contesta `malo` en lo que se le diga y el segundo contesta lo real. Anota a quién se le pidió qué. */
    const dosNodos = (malo: { instancia?: string; cantidad?: string; regla?: string }, segundoMalo = false) => {
      const pedidos: string[] = [];
      const f = (async (url: RequestInfo | URL, init?: RequestInit) => {
        const pedido = JSON.parse(String(init?.body)) as { method: string; params: { transaction?: string } };
        const nodo = String(url) === "https://uno.example" || segundoMalo ? malo : {};
        if (pedido.method === "getLedgerEntries") {
          pedidos.push(`${String(url)}#instancia`);
          return respuesta({ jsonrpc: "2.0", id: 1, result: { entries: [{ xdr: nodo.instancia ?? INSTANCIA_REAL, liveUntilLedgerSeq: ULTIMO_LEDGER_REAL + 10 }], latestLedger: ULTIMO_LEDGER_REAL } });
        }
        const tx = TransactionBuilder.fromXDR(String(pedido.params.transaction), fila.passphrase);
        const op = tx.operations[0];
        if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("simulación rara");
        const esCantidad = String(op.func.invokeContract.functionName) === "get_context_rules_count";
        pedidos.push(`${String(url)}#${esCantidad ? "cantidad" : "regla"}`);
        const xdrDelRetorno = esCantidad ? (nodo.cantidad ?? CANTIDAD_REAL) : (nodo.regla ?? REGLA_REAL);
        return respuesta({ jsonrpc: "2.0", id: 1, result: { results: [{ xdr: xdrDelRetorno, auth: [] }], latestLedger: ULTIMO_LEDGER_REAL } });
      }) as typeof fetch;
      return { pedidos, rpc: crearLlamadorRpc(["https://uno.example", "https://dos.example"], { fetch: f }) };
    };
    for (const [nombre, malo, lectura] of [
      ["instancia-ilegible", { instancia: INSTANCIA_REAL.slice(0, 40) }, "instancia"],
      ["cantidad-ilegible", { cantidad: "nada" }, "cantidad"],
      ["regla-ilegible", { regla: "AAAA" }, "regla"],
    ] as const) {
      const { pedidos, rpc } = dosNodos(malo);
      expect(await controlEnVivo(ESPERADA, rpc), nombre).toEqual({ estado: "ok" });
      expect(pedidos.filter((p) => p.endsWith(`#${lectura}`)), nombre).toEqual([`https://uno.example#${lectura}`, `https://dos.example#${lectura}`]);
      // Si ningún nodo contesta algo legible, es sin respuesta: nunca alterada.
      expect(await controlEnVivo(ESPERADA, dosNodos(malo, true).rpc), nombre).toEqual({ estado: "sin-respuesta", detalle: lectura });
    }
  });
});

describe("la cuenta archivada, también cuando la red no devuelve su instancia", () => {
  const REAL = { cantidad: DATOS_CANTIDAD_ARCHIVADA_REAL, regla: DATOS_REGLA_ARCHIVADA_REAL };
  const clave = claveDeInstancia(CUENTA_REAL);

  it("la huella real de las dos simulaciones lista la instancia entre las archivadas y lee el código c514d35e", () => {
    for (const datos of [DATOS_CANTIDAD_ARCHIVADA_REAL, DATOS_REGLA_ARCHIVADA_REAL]) {
      expect(leerHuellaDeLaSimulacion(datos, clave)).toEqual({ instanciaArchivada: true, codigos: [CODIGO_CUENTA] });
      // La de otra cuenta no está entre las archivadas.
      expect(leerHuellaDeLaSimulacion(datos, claveDeInstancia(StrKey.encodeContract(hash(texto("otra")))))?.instanciaArchivada).toBe(false);
    }
    expect(leerHuellaDeLaSimulacion("AAAA", clave)).toBeNull();
    // Lo armado a mano según el XDR se lee igual que lo real.
    expect(leerHuellaDeLaSimulacion(datosDeSimulacion({ archivadas: [clave] }), clave)).toEqual({ instanciaArchivada: true, codigos: [CODIGO_CUENTA] });
    expect(leerHuellaDeLaSimulacion(datosDeSimulacion({ leidas: [clave] }), clave)).toEqual({ instanciaArchivada: false, codigos: [CODIGO_CUENTA] });
  });

  it("con la instancia que devolvió la red real (vida 0) y con la que no devolvió: archivada las dos veces", async () => {
    expect(await controlEnVivo(ESPERADA, rpcFalso({ datos: REAL }))).toEqual({ estado: "archivada" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null, datos: REAL }))).toEqual({ estado: "archivada" });
    // Con una sola de las dos simulaciones alcanza.
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null, datos: { regla: DATOS_REGLA_ARCHIVADA_REAL } }))).toEqual({ estado: "archivada" });
  });

  it("sin la instancia y sin que la simulación la dé por archivada: sin respuesta, nunca archivada", async () => {
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null }))).toEqual({ estado: "sin-respuesta", detalle: "sin-instancia" });
    const viva = datosDeSimulacion({ leidas: [clave] });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null, datos: { cantidad: viva, regla: viva } }))).toEqual({ estado: "sin-respuesta", detalle: "sin-instancia" });
    const otraArchivada = datosDeSimulacion({ archivadas: [claveDeInstancia(StrKey.encodeContract(hash(texto("otra"))))], leidas: [clave] });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null, datos: { cantidad: otraArchivada, regla: otraArchivada } }))).toEqual({ estado: "sin-respuesta", detalle: "sin-instancia" });
    // La instancia se escribe pero el índice archivado es el de otra entrada.
    const escritaSinArchivar = datosDeSimulacion({ archivadas: [claveDeInstancia(StrKey.encodeContract(hash(texto("otra")))), clave], indices: [0] });
    expect(leerHuellaDeLaSimulacion(escritaSinArchivar, clave)?.instanciaArchivada).toBe(false);
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null, datos: { cantidad: escritaSinArchivar, regla: escritaSinArchivar } }))).toEqual({ estado: "sin-respuesta", detalle: "sin-instancia" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null, datos: { cantidad: "AAAA", regla: "AAAA" } }))).toEqual({ estado: "sin-respuesta", detalle: "sin-instancia" });
    // Archivada pero sin el código en la huella: no se sabe qué corrió.
    const sinCodigo = new xdr.SorobanTransactionData({
      ext: xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: [0] })),
      resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: [], readWrite: [clave] }), instructions: 1, diskReadBytes: 1, writeBytes: 1 }),
      resourceFee: 1n,
    }).toXdr("base64");
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null, datos: { cantidad: sinCodigo, regla: sinCodigo } }))).toEqual({ estado: "sin-respuesta", detalle: "sin-instancia" });
  });

  it("archivada y con el contenido distinto sigue siendo alterada, también por el código que corrió la simulación", async () => {
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null, datos: REAL, cantidad: xdr.ScVal.scvU32(2).toXdr("base64") }))).toEqual({ estado: "alterada", motivo: "otra-regla" });
    const otroCodigo = datosDeSimulacion({ archivadas: [clave], codigo: hex(hash(texto("otro-codigo"))) });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ instancia: null, datos: { cantidad: otroCodigo, regla: DATOS_REGLA_ARCHIVADA_REAL } }))).toEqual({ estado: "alterada", motivo: "otro-codigo" });
    // Con la instancia viva, la huella de otro código también lo prueba.
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive: ULTIMO_LEDGER_REAL + 10, datos: { cantidad: datosDeSimulacion({ leidas: [clave], codigo: hex(hash(texto("otro"))) }) } }))).toEqual({ estado: "alterada", motivo: "otro-codigo" });
  });
});

describe("la vida de la instancia: archivada solo con los dos números legibles", () => {
  it("sin la vida o sin el último ledger, o con algo que no es un número de ledger: sin respuesta", async () => {
    const casos: Array<[string, Guion]> = [
      ["sin la vida", { vive: undefined }],
      ["la vida en texto", { vive: "pronto" }],
      ["la vida negativa", { vive: -1 }],
      ["la vida con decimales", { vive: 6_150_842.5 }],
      ["la vida de más de 32 bits", { vive: 2 ** 32 }],
      ["sin el último ledger", { ultimo: undefined }],
      ["el último ledger en cero", { ultimo: 0 }],
      ["el último ledger nulo", { ultimo: null }],
    ];
    for (const [nombre, guion] of casos) {
      expect(await controlEnVivo(ESPERADA, rpcFalso(guion)), nombre).toEqual({ estado: "sin-respuesta", detalle: "ttl-ilegible" });
    }
  });

  it("con los dos números: archivada si la vida es menor que el último, viva si no (también en texto decimal)", async () => {
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive: ULTIMO_LEDGER_REAL - 1 }))).toEqual({ estado: "archivada" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive: 0 }))).toEqual({ estado: "archivada" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive: ULTIMO_LEDGER_REAL }))).toEqual({ estado: "ok" });
    expect(await controlEnVivo(ESPERADA, rpcFalso({ vive: String(ULTIMO_LEDGER_REAL + 5), ultimo: String(ULTIMO_LEDGER_REAL) }))).toEqual({ estado: "ok" });
  });
});

describe("el llamador del RPC", () => {
  const respuesta = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { "content-type": "application/json" } });

  /** Un RPC por dirección: el primero contesta `primero` y el segundo contesta bien. Anota a quién se le pidió. */
  const dosRpc = (primero: () => Response) => {
    const pedidos: string[] = [];
    const f = (async (url: RequestInfo | URL) => {
      pedidos.push(String(url));
      return String(url) === "https://uno.example" ? primero() : respuesta({ jsonrpc: "2.0", id: 1, result: { sequence: 77 } });
    }) as typeof fetch;
    return { pedidos, rpc: crearLlamadorRpc(["https://uno.example", "https://dos.example"], { fetch: f }) };
  };

  it("pasa al siguiente RPC si uno se corta, contesta 429 o 5xx", async () => {
    const pedidos: string[] = [];
    const guion: Record<string, () => Response> = {
      "https://uno.example": () => respuesta({ error: "caido" }, 503),
      "https://dos.example": () => respuesta({ jsonrpc: "2.0", id: 1, result: { sequence: 77 } }),
    };
    const f = (async (url: RequestInfo | URL) => {
      pedidos.push(String(url));
      const r = guion[String(url)];
      if (!r) throw new TypeError("fetch failed");
      return r();
    }) as typeof fetch;
    const rpc = crearLlamadorRpc(["https://cero.example", "https://uno.example", "https://dos.example"], { fetch: f });
    expect(await rpc.llamar("getLatestLedger", {})).toEqual({ sequence: 77 });
    expect(pedidos).toEqual(["https://cero.example", "https://uno.example", "https://dos.example"]);

    const todosCaidos = crearLlamadorRpc(["https://cero.example"], { fetch: f });
    await expect(todosCaidos.llamar("getLatestLedger", {})).rejects.toBeInstanceOf(SinRespuestaDelRpc);
  });

  it("también con 401, 403 y 408, algo que no se lee y un error de JSON-RPC del nodo (un límite, un método)", async () => {
    const casos: Array<[string, () => Response]> = [
      ["401", () => respuesta({ error: "sin permiso" }, 401)],
      ["403", () => respuesta({ error: "prohibido" }, 403)],
      ["408", () => respuesta({ error: "tarde" }, 408)],
      ["429", () => respuesta({ error: "de a poco" }, 429)],
      ["502", () => respuesta({ error: "caido" }, 502)],
      ["no es JSON", () => new Response("<html>mantenimiento</html>", { status: 200 })],
      ["JSON nulo", () => respuesta(null)],
      ["sin resultado", () => respuesta({ jsonrpc: "2.0", id: 1 })],
      ["un resultado nulo", () => respuesta({ jsonrpc: "2.0", id: 1, result: null })],
      ["un resultado que es un número", () => respuesta({ jsonrpc: "2.0", id: 1, result: 7 })],
      ["un resultado que es un texto", () => respuesta({ jsonrpc: "2.0", id: 1, result: "ok" })],
      ["un límite de uso", () => respuesta({ jsonrpc: "2.0", id: 1, error: { code: -32005, message: "rate limit exceeded" } })],
      ["un método que no tiene", () => respuesta({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "method not found" } })],
      ["un error sin forma", () => respuesta({ jsonrpc: "2.0", id: 1, error: "cuota" })],
    ];
    for (const [nombre, primero] of casos) {
      const { pedidos, rpc } = dosRpc(primero);
      expect(await rpc.llamar("getLatestLedger", {}), nombre).toEqual({ sequence: 77 });
      expect(pedidos, nombre).toEqual(["https://uno.example", "https://dos.example"]);
    }
  });

  it("un 4xx de un solo nodo (400, 404, 405, 413) prueba el siguiente; si todos fallan, se corta al final", async () => {
    for (const estado of [400, 404, 405, 413]) {
      const { pedidos, rpc } = dosRpc(() => respuesta({ error: "mal" }, estado));
      expect(await rpc.llamar("getLatestLedger", {}), String(estado)).toEqual({ sequence: 77 });
      expect(pedidos, String(estado)).toEqual(["https://uno.example", "https://dos.example"]);
    }
    // Todos con un 4xx: se probaron todos y recién ahí sale sin respuesta, con el último estado.
    const pedidos: string[] = [];
    const todos = crearLlamadorRpc(["https://uno.example", "https://dos.example", "https://tres.example"], {
      fetch: (async (url: RequestInfo | URL) => (pedidos.push(String(url)), respuesta({ error: "mal" }, String(url).includes("tres") ? 404 : 400))) as typeof fetch,
    });
    const error = await todos.llamar("getLatestLedger", {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SinRespuestaDelRpc);
    expect((error as Error).message).toBe("rpc-http-404");
    expect(pedidos).toEqual(["https://uno.example", "https://dos.example", "https://tres.example"]);
  });

  it("si todos contestan un error de JSON-RPC, es sin respuesta: nunca una respuesta de la red", async () => {
    const f = (async () => respuesta({ jsonrpc: "2.0", id: 1, error: { code: -32005, message: "rate limit" } })) as typeof fetch;
    const rpc = crearLlamadorRpc(["https://uno.example", "https://dos.example"], { fetch: f });
    const error = await rpc.llamar("getLatestLedger", {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SinRespuestaDelRpc);
    expect(error).not.toBeInstanceOf(RespuestaDeLaRed);
    expect((error as Error).message).toBe("rpc-jsonrpc--32005");
  });

  it("un error del contrato en la simulación es igual en todos los nodos: sale como respuesta de la red, sin probar otro RPC", async () => {
    const { pedidos, rpc } = dosRpc(() => respuesta({ jsonrpc: "2.0", id: 1, result: { error: "HostError: Error(Contract, #3000)", latestLedger: 9 } }));
    const error = await simularLectura(rpc, fila.passphrase, CUENTA_REAL, "get_context_rules_count").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RespuestaDeLaRed);
    expect((error as RespuestaDeLaRed).texto).toContain("Error(Contract, #3000)");
    expect(pedidos).toEqual(["https://uno.example"]);
  });

  /** Dos RPC que simulan: cada uno contesta lo que le toca (una función que arma la respuesta, o un corte). */
  const dosSimuladores = (uno: (() => Response) | "corte", dos: (() => Response) | "corte") => {
    const pedidos: string[] = [];
    const f = (async (url: RequestInfo | URL) => {
      pedidos.push(String(url));
      const r = String(url) === "https://uno.example" ? uno : dos;
      if (r === "corte") throw new TypeError("fetch failed");
      return r();
    }) as typeof fetch;
    return { pedidos, rpc: crearLlamadorRpc(["https://uno.example", "https://dos.example"], { fetch: f }) };
  };
  const conError = (texto: string) => () => respuesta({ jsonrpc: "2.0", id: 1, result: { error: texto, latestLedger: 9 } });
  const bien = () => respuesta({ jsonrpc: "2.0", id: 1, result: { results: [{ xdr: CANTIDAD_REAL, auth: [] }], latestLedger: 9 } });

  it("un error de simulación que es del nodo (tiempo agotado, nodo atrasado, fuera de ventana) prueba el nodo siguiente", async () => {
    for (const texto of ["simulation timed out", "node is behind by 120 ledgers", "transaction is outside of the ledger range", "HostError: Error(Storage, MissingValue)"]) {
      const { pedidos, rpc } = dosSimuladores(conError(texto), bien);
      expect(await simularLectura(rpc, fila.passphrase, CUENTA_REAL, "get_context_rules_count"), texto).toBe(CANTIDAD_REAL);
      expect(pedidos, texto).toEqual(["https://uno.example", "https://dos.example"]);
    }
  });

  it("si todos los nodos dan error de simulación, sale como respuesta de la red con el último texto", async () => {
    const { pedidos, rpc } = dosSimuladores(conError("simulation timed out"), conError("node is behind"));
    const error = await simularLectura(rpc, fila.passphrase, CUENTA_REAL, "get_context_rules_count").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RespuestaDeLaRed);
    expect((error as RespuestaDeLaRed).texto).toBe("node is behind");
    expect(pedidos).toEqual(["https://uno.example", "https://dos.example"]);
    // Con un nodo que se cortó, no todos dieron error: es sin respuesta.
    const mezcla = dosSimuladores("corte", conError("simulation timed out"));
    const otro = await simularLectura(mezcla.rpc, fila.passphrase, CUENTA_REAL, "get_context_rules_count").catch((e: unknown) => e);
    expect(otro).toBeInstanceOf(SinRespuestaDelRpc);
    expect(otro).not.toBeInstanceOf(RespuestaDeLaRed);
  });

  it("una simulación que no se lee (sin retorno de texto, o con un error que no es texto) prueba el nodo siguiente", async () => {
    const simulacion = (result: unknown) => () => respuesta({ jsonrpc: "2.0", id: 1, result });
    for (const [nombre, mala] of [
      ["sin results", simulacion({ latestLedger: 9 })],
      ["results vacío", simulacion({ results: [], latestLedger: 9 })],
      ["un retorno que no es texto", simulacion({ results: [{ xdr: 7 }], latestLedger: 9 })],
      ["un retorno vacío", simulacion({ results: [{ xdr: "" }], latestLedger: 9 })],
      ["results que no es una lista", simulacion({ results: "AAAA", latestLedger: 9 })],
      ["un error que no es texto", simulacion({ error: { mensaje: "x" }, results: [{ xdr: CANTIDAD_REAL }], latestLedger: 9 })],
    ] as const) {
      const { pedidos, rpc } = dosSimuladores(mala, bien);
      expect(await simularLectura(rpc, fila.passphrase, CUENTA_REAL, "get_context_rules_count"), nombre).toBe(CANTIDAD_REAL);
      expect(pedidos, nombre).toEqual(["https://uno.example", "https://dos.example"]);
    }
    // Si ningún nodo contesta algo que se lea, es sin respuesta, nunca una respuesta de la red.
    const nadie = dosSimuladores(simulacion({ results: [] }), simulacion({ error: 5 }));
    const error = await simularLectura(nadie.rpc, fila.passphrase, CUENTA_REAL, "get_context_rules_count").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SinRespuestaDelRpc);
    expect(error).not.toBeInstanceOf(RespuestaDeLaRed);
    // Uno que no se lee y otro con un error del nodo: no todos dieron error, así que también es sin respuesta.
    const mezcla = dosSimuladores(simulacion({ results: [] }), conError("simulation timed out"));
    expect(await simularLectura(mezcla.rpc, fila.passphrase, CUENTA_REAL, "get_context_rules_count").catch((e: unknown) => e)).toBeInstanceOf(SinRespuestaDelRpc);
  });

  it("el último ledger se lee en dos nodos y se toma el mayor; si el segundo no contesta, vale el primero", async () => {
    /** Una lista de nodos que contestan el ledger dado, o se cortan (null), o contestan algo que no es un ledger. */
    const nodos = (...ledgers: Array<number | null | "raro">) => {
      const pedidos: string[] = [];
      const f = (async (url: RequestInfo | URL) => {
        pedidos.push(String(url));
        const n = ledgers[Number(new URL(String(url)).hostname.split(".")[0]?.replace("n", ""))];
        if (n === null || n === undefined) throw new TypeError("fetch failed");
        return respuesta({ jsonrpc: "2.0", id: 1, result: { sequence: n === "raro" ? "x" : n } });
      }) as typeof fetch;
      return { pedidos, rpc: crearLlamadorRpc(ledgers.map((_, i) => `https://n${i}.example`), { fetch: f }) };
    };
    const reloj = () => 1_000;
    const a = nodos(100, 105, 999);
    expect(await leerUltimoLedger(a.rpc, reloj)).toEqual({ ledger: 105, menor: 100, leidoEn: 1_000 });
    // Solo dos nodos: el tercero no se pregunta.
    expect(a.pedidos).toEqual(["https://n0.example", "https://n1.example"]);
    expect((await leerUltimoLedger(nodos(105, 100).rpc, reloj)).ledger).toBe(105);
    // El segundo no contesta (ni ninguno después): vale el primero.
    expect((await leerUltimoLedger(nodos(100, null).rpc, reloj)).ledger).toBe(100);
    // El primero no contesta: se leen los dos siguientes.
    const b = nodos(null, 100, 103);
    expect((await leerUltimoLedger(b.rpc, reloj)).ledger).toBe(103);
    expect(b.pedidos).toHaveLength(3);
    // Un nodo que contesta algo que no es un ledger pasa al siguiente.
    expect((await leerUltimoLedger(nodos("raro", 100, 102).rpc, reloj)).ledger).toBe(102);
    // Con un solo nodo, el suyo; sin ninguno que conteste, sin respuesta.
    expect((await leerUltimoLedger(nodos(77).rpc, reloj)).ledger).toBe(77);
    await expect(leerUltimoLedger(nodos(null, "raro").rpc, reloj)).rejects.toBeInstanceOf(SinRespuestaDelRpc);
    // Un llamador sin lectura en varios nodos usa el suyo.
    const uno: LlamadorRpc = { llamar: async <T>() => ({ sequence: 55 }) as T };
    expect((await leerUltimoLedger(uno, reloj)).ledger).toBe(55);
    // Un segundo nodo que contesta un 400 no tira lo que ya dio el primero.
    const conCorte = crearLlamadorRpc(["https://n0.example", "https://n1.example"], {
      fetch: (async (url: RequestInfo | URL) => (String(url).includes("n0") ? respuesta({ jsonrpc: "2.0", id: 1, result: { sequence: 88 } }) : respuesta({ error: "mal" }, 400))) as typeof fetch,
    });
    expect((await leerUltimoLedger(conCorte, reloj)).ledger).toBe(88);
  });

  it("el mayor es para el vencimiento de la firma y el menor para decir que ya venció; un ledger es un entero del JSON y nada más", async () => {
    /** Nodos que contestan cada uno su `sequence` tal cual, sea lo que sea. */
    const crudos = (...valores: unknown[]) => {
      const pedidos: string[] = [];
      const f = (async (url: RequestInfo | URL) => {
        pedidos.push(String(url));
        const i = Number(new URL(String(url)).hostname.split(".")[0]?.replace("n", ""));
        return respuesta({ jsonrpc: "2.0", id: 1, result: { sequence: valores[i] } });
      }) as typeof fetch;
      return { pedidos, rpc: crearLlamadorRpc(valores.map((_, i) => `https://n${i}.example`), { fetch: f }) };
    };
    const reloj = () => 1_000;
    expect(await leerUltimoLedger(crudos(100, 105).rpc, reloj)).toEqual({ ledger: 105, menor: 100, leidoEn: 1_000 });
    expect(await leerUltimoLedger(crudos(105, 100).rpc, reloj)).toEqual({ ledger: 105, menor: 100, leidoEn: 1_000 });
    // Con uno solo que contesta, el suyo vale para los dos.
    expect(await leerUltimoLedger(crudos(77).rpc, reloj)).toEqual({ ledger: 77, menor: 77, leidoEn: 1_000 });
    // Un booleano, un texto (aunque sea un número escrito), una lista, un decimal o un cero no son un ledger: se prueba el siguiente.
    for (const malo of [true, "105", "1e3", [5], 105.5, 0, -3, null, { n: 5 }]) {
      const { pedidos, rpc } = crudos(malo, malo, 100, 102);
      expect(await leerUltimoLedger(rpc, reloj), JSON.stringify(malo)).toEqual({ ledger: 102, menor: 100, leidoEn: 1_000 });
      expect(pedidos, JSON.stringify(malo)).toHaveLength(4);
    }
    await expect(leerUltimoLedger(crudos(true, "105").rpc, reloj)).rejects.toBeInstanceOf(SinRespuestaDelRpc);
  });

  it("los dos nodos del ledger se leen a la vez, y la lectura cuenta desde la primera respuesta que sirve", async () => {
    const pedidos: string[] = [];
    const contestar = new Map<string, (r: Response) => void>();
    const f = ((url: RequestInfo | URL) => {
      pedidos.push(String(url));
      return new Promise<Response>((r) => contestar.set(String(url), r));
    }) as typeof fetch;
    const rpc = crearLlamadorRpc(["https://n0.example", "https://n1.example"], { fetch: f });
    const reloj = { t: 1_000 };
    const lectura = leerUltimoLedger(rpc, () => reloj.t);
    const pasar = () => new Promise((r) => setTimeout(r, 0));
    await pasar();
    // Los dos pedidos salieron juntos, antes de que conteste ninguno.
    expect(pedidos).toEqual(["https://n0.example", "https://n1.example"]);
    // Contesta primero el segundo, y el primero bastante después.
    reloj.t = 2_000;
    contestar.get("https://n1.example")?.(respuesta({ jsonrpc: "2.0", id: 1, result: { sequence: 105 } }));
    await pasar();
    reloj.t = 9_000;
    contestar.get("https://n0.example")?.(respuesta({ jsonrpc: "2.0", id: 1, result: { sequence: 100 } }));
    expect(await lectura).toMatchObject({ ledger: 105, leidoEn: 2_000 });
    // Una primera respuesta que no sirve no cuenta como lectura.
    const otra = new Map<string, (r: Response) => void>();
    const rpc2 = crearLlamadorRpc(["https://n0.example", "https://n1.example"], {
      fetch: ((url: RequestInfo | URL) => new Promise<Response>((r) => otra.set(String(url), r))) as typeof fetch,
    });
    reloj.t = 1_000;
    const segunda = leerUltimoLedger(rpc2, () => reloj.t);
    await pasar();
    reloj.t = 2_000;
    otra.get("https://n0.example")?.(respuesta({ jsonrpc: "2.0", id: 1, result: { sequence: "x" } }));
    await pasar();
    reloj.t = 3_000;
    otra.get("https://n1.example")?.(respuesta({ jsonrpc: "2.0", id: 1, result: { sequence: 100 } }));
    expect(await segunda).toMatchObject({ ledger: 100, leidoEn: 3_000 });
  });

  it("los 60 ledgers de vida de la firma no cambian: el portero los revisa con ese número", () => {
    expect(VIDA_DE_LA_FIRMA_LEDGERS).toBe(60);
  });

  it("un nodo que contesta un resultado nulo no le llega a quien lee la instancia: se pregunta al siguiente", async () => {
    const red = (async (url: RequestInfo | URL, init?: RequestInit) => {
      const pedido = JSON.parse(String(init?.body)) as { method: string };
      if (String(url) === "https://uno.example") return respuesta({ jsonrpc: "2.0", id: 1, result: null });
      if (pedido.method === "getLedgerEntries") return respuesta({ jsonrpc: "2.0", id: 1, result: { entries: [{ xdr: INSTANCIA_REAL, liveUntilLedgerSeq: ULTIMO_LEDGER_REAL + 10 }], latestLedger: ULTIMO_LEDGER_REAL } });
      return null as unknown as Response;
    }) as typeof fetch;
    const rpc = crearLlamadorRpc(["https://uno.example", "https://dos.example"], { fetch: red });
    const r = await rpc.llamar<{ entries: unknown[] }>("getLedgerEntries", { keys: [] });
    expect(r.entries).toHaveLength(1);
  });
});
