// @vitest-environment jsdom
import { Account, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cada billetera contra una de mentira que habla como la de verdad: entra, no acepta, no contesta, firma con otra cuenta, para otra red u otra
 * cosa. Las que se abren en su ventana, además, con la ventana cerrada a mitad y con el navegador que no deja abrirla.
 */
const YO = Keypair.random(), OTRA = Keypair.random();
const armar = (monto = "1", red: string = Networks.TESTNET): string =>
  new TransactionBuilder(new Account(YO.publicKey(), "7"), { fee: "100", networkPassphrase: red }).addOperation(Operation.bumpSequence({ bumpTo: monto })).setTimeout(0).build().toXDR();
const firmar = (xdr: string, quien = YO, red: string = Networks.TESTNET): string => {
  const t = TransactionBuilder.fromXDR(xdr, red);
  t.sign(quien);
  return t.toXDR();
};

type Conducta = "acepta" | "no-acepta" | "otra-cuenta" | "otra-red" | "otra-cosa" | "sin-firma" | "calla" | "se-rompe";
let hace: Conducta = "acepta";
/** Una falla suya, que no es la persona diciendo que no. */
const ROTA = "Internal failure";
/** Lo que manda la que contesta con un código: el del no, o el de su falla. */
const errorDe = (e: unknown): { code: number; message: string } => ({ code: (e as Error).message === ROTA ? -1 : -4, message: (e as Error).message });
/** Lo que contesta al pedirle una firma. Lanza si la persona dice que no. */
const contestar = (xdr: string): string => {
  if (hace === "se-rompe") throw new Error(ROTA);
  if (hace === "no-acepta") throw new Error("User declined");
  if (hace === "sin-firma") return xdr;
  if (hace === "otra-cosa") return firmar(armar("99"));
  return hace === "otra-cuenta" ? firmar(xdr, OTRA) : hace === "otra-red" ? firmar(xdr, YO, Networks.PUBLIC) : firmar(xdr);
};
const cuenta = (): string => {
  if (hace === "se-rompe") throw new Error(ROTA);
  if (hace === "no-acepta") throw new Error("User declined");
  return YO.publicKey();
};
const nunca = new Promise<never>(() => undefined);
const enSuLugar = <T>(f: () => T): Promise<T> => (hace === "calla" ? nunca : Promise.resolve().then(f));

/* ---------------------------------------------------------------- una ventana de mentira */
class Ventana {
  closed = false;
  fue: string[] = [];
  recibio: { data: any; destino: string; puertos: MessagePort[] }[] = [];
  document = document.implementation.createHTMLDocument("");
  location = { replace: (d: string) => this.ir(d) };
  constructor(readonly origen: () => string, readonly alRecibir: (v: Ventana, data: any, puertos: MessagePort[]) => void) {}
  ir(d: string): void {
    this.fue.push(d);
    if (hace !== "calla" && new URL(d).origin === "https://albedo.link") setTimeout(() => this.decir({ albedo: { protocol: 3 } }));
  }
  postMessage(data: any, destino: string, puertos: MessagePort[] = []): void {
    this.recibio.push({ data, destino, puertos });
    if (hace !== "calla") queueMicrotask(() => this.alRecibir(this, data, puertos));
  }
  decir(data: unknown, origin = this.origen(), source: unknown = this): void {
    dispatchEvent(Object.assign(new Event("message"), { data, origin, source }));
  }
  close(): void {
    this.closed = true;
  }
}
let ventanas: Ventana[] = [];
let deja = true;
const albedo = (v: Ventana, data: any): void => {
  const r = { __reqid: data.__reqid };
  try {
    if (data.intent === "public_key") v.decir({ albedoIntentResult: { ...r, pubkey: cuenta() } });
    else v.decir({ albedoIntentResult: { ...r, signed_envelope_xdr: contestar(data.xdr) } });
  } catch (e) {
    v.decir({ albedoIntentResult: { ...r, error: errorDe(e) } });
  }
};
const xbull = (_v: Ventana, _data: any, [p]: MessagePort[]): void => {
  if (!p) return;
  p.onmessage = ({ data: { id, method, params } }) => {
    try {
      p.postMessage({ jsonrpc: "2.0", id, result: method === "getAddress" ? { address: cuenta() } : { signedTxXdr: contestar(params.xdr) } });
    } catch (e) {
      p.postMessage({ jsonrpc: "2.0", id, error: errorDe(e) });
    }
  };
  p.postMessage({ type: "xbullv2:ready" });
};

/* ---------------------------------------------------------------- las extensiones de mentira */
const w = window as any;
/** Los mensajes que la página se manda a sí misma: la extensión de LOBSTR contesta ahí. */
let lobstrEsta = false;
const pidioLobstr: any[] = [];
const oirLobstr = (e: MessageEvent): void => {
  const m = e.data;
  if (!lobstrEsta || m?.source !== "LOBSTR_EXTERNAL_MSG_REQUEST") return;
  pidioLobstr.push(m);
  const contesta = (r: object): void => void dispatchEvent(Object.assign(new Event("message"), { data: { source: "LOBSTR_EXTERNAL_MSG_RESPONSE", messagedId: m.messageId, ...r }, origin: location.origin, source: window }));
  if (m.type === "REQUEST_CONNECTION_STATUS") return contesta({ isConnected: true });
  if (hace === "calla") return;
  try {
    contesta(m.type === "SIGN" ? { signedData: contestar(m.dataToSign) } : { publicKey: cuenta(), connectionKey: "permiso-1" });
  } catch (e2) {
    contesta({ error: (e2 as Error).message });
  }
};
const poner: Record<string, () => void> = {
  Albedo: () => vi.stubGlobal("open", (d: string) => abrirUna(d, "https://albedo.link", albedo)),
  xBull: () => vi.stubGlobal("open", (d: string) => abrirUna(d, "https://wallet.xbull.io", xbull)),
  "xBull con extensión": () => (w.xBullSDK = { getAddress: () => enSuLugar(() => ({ address: cuenta() })), signTransaction: ({ xdr }: any) => enSuLugar(() => ({ signedTxXdr: contestar(xdr) })).catch((e: Error) => ({ error: errorDe(e) })) }),
  LOBSTR: () => (lobstrEsta = true),
  Rabet: () => (w.rabet = { connect: () => enSuLugar(() => ({ publicKey: cuenta() })), sign: (xdr: string) => enSuLugar(() => ({ xdr: contestar(xdr) })).catch((e: Error) => Promise.reject({ error: e.message === ROTA ? ROTA : "denied" })) }),
  OneKey: () => (w.$onekey = { stellar: { getPublicKey: () => enSuLugar(cuenta), signTransaction: (xdr: string) => enSuLugar(() => ({ signedTxXdr: contestar(xdr), signerAddress: YO.publicKey() })) } }),
};
function abrirUna(d: string, origen: string, alRecibir: Ventana["alRecibir"]): Ventana | null {
  if (!deja) return null;
  const v = new Ventana(() => origen, alRecibir);
  ventanas.push(v);
  if (d) v.ir(d);
  return v;
}

async function traer(nombre: string) {
  poner[nombre]?.();
  const { retomarBilletera } = await import("./index");
  const b = retomarBilletera(nombre.split(" ")[0] ?? "", YO.publicKey());
  if (!b) throw new Error(nombre);
  await b.disconnect();
  return b;
}

beforeEach(() => {
  vi.resetModules();
  hace = "acepta";
  deja = true;
  ventanas = [];
  lobstrEsta = false;
  pidioLobstr.length = 0;
  sessionStorage.clear();
  document.body.replaceChildren();
  addEventListener("message", oirLobstr);
  // En jsdom un mensaje a la propia página no trae de dónde vino: se manda como lo manda un navegador.
  vi.spyOn(window, "postMessage").mockImplementation(((data: unknown) => void queueMicrotask(() => dispatchEvent(Object.assign(new Event("message"), { data, origin: location.origin, source: window })))) as never);
});
afterEach(() => {
  removeEventListener("message", oirLobstr);
  for (const k of ["xBullSDK", "rabet", "$onekey"]) delete w[k];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe.each(Object.keys(poner))("%s", (nombre) => {
  it("entra con su cuenta, y firma lo que se le pide", async () => {
    const b = await traer(nombre), xdr = armar();
    expect(await b.connect()).toBe(YO.publicKey());
    expect(b.address).toBe(YO.publicKey());
    const { signedTxXdr } = await b.signTransaction(xdr);
    expect(signedTxXdr).toBe(firmar(xdr));
    // Las ventanas que abrió quedaron cerradas.
    expect(ventanas.every((v) => v.closed)).toBe(true);
  });

  it("mira el momento antes de abrirse, una sola vez, y si ya no es el momento no le pide nada a la persona", async () => {
    const b = await traer(nombre);
    await b.connect();
    // Lo que la persona vería: una ventana, o el pedido de firma a su extensión.
    const firmo = vi.fn();
    if (w.xBullSDK) w.xBullSDK.signTransaction = firmo;
    if (w.rabet) w.rabet.sign = firmo;
    if (w.$onekey) w.$onekey.stellar.signTransaction = firmo;
    const antes = [ventanas.length, pidioLobstr.length], frenado = new Error("frenado");
    const mira = vi.fn(() => {
      throw frenado;
    });
    expect(await b.signTransaction(armar(), { justoAntesDeAbrir: mira }).catch((x: unknown) => x)).toBe(frenado);
    expect(mira).toHaveBeenCalledTimes(1);
    expect([ventanas.length, pidioLobstr.length, firmo.mock.calls.length]).toEqual([...antes, 0]);
  });

  it("si es el momento, firma con una sola aprobación", async () => {
    const b = await traer(nombre), xdr = armar(), mira = vi.fn();
    await b.connect();
    expect((await b.signTransaction(xdr, { justoAntesDeAbrir: mira })).signedTxXdr).toBe(firmar(xdr));
    expect(mira).toHaveBeenCalledTimes(1);
  });

  it("si la persona dice que no, se entiende como un no: al entrar y al firmar", async () => {
    const b = await traer(nombre), { errorKey } = await import("../errores");
    hace = "no-acepta";
    await expect(b.connect()).rejects.toThrow("wallet-rejected");
    expect(b.address).toBeNull();
    b.retomar(YO.publicKey());
    const e = await b.signTransaction(armar()).catch((x: unknown) => x);
    expect(errorKey(e)).toBe("userRejected");
  });

  it("una falla suya no es un no de la persona: se distingue al entrar y al firmar", async () => {
    const b = await traer(nombre), { errorKey } = await import("../errores");
    hace = "se-rompe";
    await expect(b.connect()).rejects.toThrow("wallet-fallo");
    b.retomar(YO.publicKey());
    const e = await b.signTransaction(armar()).catch((x: unknown) => x);
    expect([(e as Error).message, errorKey(e)]).toEqual(["wallet-fallo", "wallet"]);
  });

  it("si no contesta, Cancelar la deja, y lo que diga después no entra a nadie", async () => {
    const b = await traer(nombre);
    hace = "calla";
    const pedida = b.connect();
    b.dejarDePedir();
    await expect(pedida).rejects.toThrow("wallet-rejected");
    expect(b.address).toBeNull();
    expect(ventanas.every((v) => v.closed)).toBe(true);
    hace = "acepta";
    expect(await b.connect()).toBe(YO.publicKey());
  });

  it.each(["otra-cuenta", "otra-red", "otra-cosa", "sin-firma"] as const)("lo que vuelve firmado con %s no se usa", async (que) => {
    const b = await traer(nombre);
    b.retomar(YO.publicKey());
    hace = que;
    await expect(b.signTransaction(armar())).rejects.toThrow("wallet-firmo-otra");
  });
});

describe("la ventana de una billetera", () => {
  it("se abre en el mismo toque, sin ninguna espera antes", async () => {
    const b = await traer("Albedo");
    const pedida = b.connect();
    expect(ventanas).toHaveLength(1);
    await pedida;
  });

  it("si el gancho frena justo antes de abrir, no abre la ventana y sale ese error", async () => {
    const b = await traer("Albedo");
    b.retomar(YO.publicKey());
    const frenado = new Error("frenado");
    const e = await b.signTransaction(armar(), { justoAntesDeAbrir: () => { throw frenado; } }).catch((x: unknown) => x);
    expect(e).toBe(frenado);
    expect(ventanas).toHaveLength(0);
  });

  it("si la persona la cierra, es un no", async () => {
    const b = await traer("Albedo");
    hace = "calla";
    const pedida = b.connect();
    expect(b.sigueAbierta()).toBe(true);
    ventanas[0]!.closed = true;
    await expect(pedida).rejects.toThrow("wallet-rejected");
    expect(b.sigueAbierta()).toBe(false);
  });

  it("no le cree a otra página, a otra ventana ni a la respuesta de otro pedido", async () => {
    const b = await traer("Albedo");
    hace = "calla";
    let entro = false;
    const pedida = b.connect().then((c) => ((entro = true), c));
    const v = ventanas[0]!;
    v.decir({ albedo: { protocol: 3 } });
    const { __reqid } = v.recibio[0]!.data, bien = { albedoIntentResult: { __reqid, pubkey: YO.publicKey() } };
    v.decir(bien, "https://example.org");
    v.decir(bien, undefined, window);
    v.decir({ albedoIntentResult: { __reqid: "otro", pubkey: OTRA.publicKey() } });
    await new Promise((r) => setTimeout(r, 20));
    expect(entro).toBe(false);
    v.decir(bien);
    expect(await pedida).toBe(YO.publicKey());
    expect(v.recibio.every((m) => m.destino === "https://albedo.link")).toBe(true);
  });

  it("la que se aparta en el toque de sellar es la que firma, y si no se usó se cierra", async () => {
    const b = await traer("Albedo"), { setActiveWallet } = await import("../wallet-lite"), { apartarEnElToque, soltarLoApartado } = await import("./en-el-toque");
    expect(apartarEnElToque()).toBe(0);
    b.retomar(YO.publicKey());
    setActiveWallet(b);
    expect(apartarEnElToque()).toBeGreaterThan(0);
    expect(ventanas[0]!.document.body.textContent).toContain("Un momento");
    expect(ventanas[0]!.fue).toEqual([]);
    // Ya no hay toque: el navegador no dejaría abrir otra.
    deja = false;
    await b.signTransaction(armar());
    expect(ventanas).toHaveLength(1);
    expect(ventanas[0]!.fue).toEqual(["https://albedo.link/confirm"]);
    deja = true;
    soltarLoApartado(apartarEnElToque());
    expect(ventanas[1]!.closed).toBe(true);
    setActiveWallet(null);
    expect(apartarEnElToque()).toBe(0);
  });

  it("la apartada es del último toque: quien la había apartado antes ya no la cierra", async () => {
    const b = await traer("Albedo"), { setActiveWallet } = await import("../wallet-lite"), { apartarEnElToque, soltarLoApartado } = await import("./en-el-toque");
    b.retomar(YO.publicKey());
    setActiveWallet(b);
    const guardar = apartarEnElToque(), sellar = apartarEnElToque();
    expect(ventanas).toHaveLength(1);
    // El guardado viejo se frena y suelta lo suyo, con el sello todavía armándose.
    soltarLoApartado(guardar);
    expect(ventanas[0]!.closed).toBe(false);
    deja = false;
    await b.signTransaction(armar());
    expect(ventanas[0]!.fue).toEqual(["https://albedo.link/confirm"]);
    soltarLoApartado(sellar);
    setActiveWallet(null);
  });

  it("si la persona cierra la apartada antes de que se use, es un no: ni se le abre otra ni se le pide permitir ventanas", async () => {
    const b = await traer("Albedo"), { setActiveWallet } = await import("../wallet-lite"), { apartarEnElToque, soltarLoApartado, sinCartel } = await import("./en-el-toque");
    b.retomar(YO.publicKey());
    setActiveWallet(b);
    const ventana = apartarEnElToque();
    ventanas[0]!.closed = true;
    await expect(sinCartel(() => b.signTransaction(armar()))).rejects.toThrow("wallet-rejected");
    expect(ventanas).toHaveLength(1);
    expect(document.querySelector(".bl-toque")).toBeNull();
    soltarLoApartado(ventana);
    // El toque siguiente empieza de nuevo.
    expect(apartarEnElToque()).toBeGreaterThan(0);
    expect(ventanas).toHaveLength(2);
    setActiveWallet(null);
  });

  it("si el navegador no la deja abrir, un cartel pide el toque que falta, y con Cancelar es un no", async () => {
    const b = await traer("Albedo");
    b.retomar(YO.publicKey());
    deja = false;
    const xdr = armar(), firma = b.signTransaction(xdr), cartel = (): HTMLElement => document.querySelector(".bl-toque") as HTMLElement;
    expect(cartel().textContent).toContain("Abrí Albedo y aprobá ahí.");
    const [si, no] = [...cartel().querySelectorAll("button")];
    expect(document.activeElement).toBe(si);
    si!.click();
    expect(cartel(), "todavía no se abrió").not.toBeNull();
    deja = true;
    si!.click();
    expect((await firma).signedTxXdr).toBe(firmar(xdr));
    expect(cartel()).toBeNull();
    deja = false;
    const otra = b.signTransaction(xdr);
    (document.querySelectorAll(".bl-toque button")[1] as HTMLElement).click();
    await expect(otra).rejects.toThrow("wallet-rejected");
    expect(no!.isConnected).toBe(false);
  });

  it("mientras se sella no sale ningún cartel: la firma falla con su motivo, y no como un no de la persona", async () => {
    const b = await traer("Albedo"), { sinCartel } = await import("./en-el-toque"), { errorKey } = await import("../errores");
    b.retomar(YO.publicKey());
    deja = false;
    const e = await sinCartel(() => b.signTransaction(armar())).catch((x: unknown) => x);
    expect((e as Error).message).toBe("wallet-sin-ventana");
    expect(errorKey(e)).toBe("wallet");
    expect(document.querySelector(".bl-toque")).toBeNull();
    // Terminado el sello, el cartel vuelve a poder pedir el toque.
    void b.signTransaction(armar()).catch(() => undefined);
    expect(document.querySelector(".bl-toque")).not.toBeNull();
    b.dejarDePedir();
  });

  it("si ni el toque la abre, el cartel dice qué hacer en lugar de no hacer nada", async () => {
    const b = await traer("Albedo");
    b.retomar(YO.publicKey());
    deja = false;
    const firma = b.signTransaction(armar()), dice = (): HTMLElement => document.querySelector(".bl-toque p") as HTMLElement;
    expect(dice().getAttribute("role")).toBe("status");
    (document.querySelector(".bl-toque button") as HTMLElement).click();
    expect(dice().textContent).toContain("Permití las ventanas de Tinkazo");
    b.dejarDePedir();
    await expect(firma).rejects.toThrow("wallet-rejected");
  });

  it("otro toque mientras la billetera contesta no le cierra la ventana", async () => {
    const b = await traer("Albedo"), { setActiveWallet } = await import("../wallet-lite"), { apartarEnElToque, soltarLoApartado } = await import("./en-el-toque");
    b.retomar(YO.publicKey());
    setActiveWallet(b);
    hace = "calla";
    const firma = b.signTransaction(armar());
    expect(apartarEnElToque()).toBe(0);
    soltarLoApartado(0);
    expect(ventanas).toHaveLength(1);
    expect(ventanas[0]!.closed).toBe(false);
    b.dejarDePedir();
    await expect(firma).rejects.toThrow("wallet-rejected");
    setActiveWallet(null);
  });

  it("xBull con su extensión no abre ninguna ventana", async () => {
    vi.stubGlobal("open", () => { throw new Error("no"); });
    const b = await traer("xBull con extensión");
    await b.connect();
    expect(b.enElToque).toBeUndefined();
  });
});

describe("LOBSTR", () => {
  it("manda en cada firma el permiso que dio al entrar, y en una pestaña nueva lo pide otra vez", async () => {
    const b = await traer("LOBSTR");
    await b.connect();
    await b.signTransaction(armar());
    expect(pidioLobstr.at(-1)).toMatchObject({ type: "SIGN", connectionKey: "permiso-1", signType: "transaction" });
    sessionStorage.clear();
    pidioLobstr.length = 0;
    await b.signTransaction(armar());
    expect(pidioLobstr.map((m) => m.type)).toEqual(["REQUEST_ACCESS", "SIGN"]);
  });

  it.each([
    [1, []],
    [2, ["REQUEST_ACCESS"]],
  ])("sin el permiso mira el momento antes de pedirlo y otra vez antes de la firma: si frena en la mirada %i, pidió %j", async (cual, pidio) => {
    const b = await traer("LOBSTR");
    await b.connect();
    sessionStorage.clear();
    pidioLobstr.length = 0;
    const frenado = new Error("frenado");
    let miradas = 0;
    const e = await b.signTransaction(armar(), { justoAntesDeAbrir: () => { if (++miradas === cual) throw frenado; } }).catch((x: unknown) => x);
    expect(e).toBe(frenado);
    expect(pidioLobstr.map((m) => m.type)).toEqual(pidio);
  });
});

describe("Varial", () => {
  it("también se compara lo que firma con lo que se le pidió", async () => {
    vi.doMock("@stellar/freighter-api", () => ({ default: { signTransaction: async (xdr: string) => ({ signedTxXdr: contestar(xdr), signerAddress: YO.publicKey() }) } }));
    const { freighterWallet } = await import("../wallet-lite"), xdr = armar(), pedido = { address: YO.publicKey() };
    expect((await freighterWallet.signTransaction(xdr, pedido)).signedTxXdr).toBe(firmar(xdr));
    hace = "otra-cuenta";
    await expect(freighterWallet.signTransaction(xdr, pedido)).rejects.toThrow("wallet-firmo-otra");
    vi.doUnmock("@stellar/freighter-api");
  });
});
