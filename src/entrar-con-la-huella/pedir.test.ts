// @vitest-environment jsdom
// @vitest-environment-options { "url": "http://localhost:4173/" }
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RP_ID_LOCAL, ORIGEN_PRINCIPAL, RP_ID_PRINCIPAL } from "../llave/rp";
import { CLAVE_PREMIO } from "../campana/invitada";
import { CLAVE_DEL_PILOTO_DEL_INGRESO } from "../ingreso/bandera";
import { claveDeLasCuentas } from "../llave/sin-resolver";
import { aBase64url, deBase64url, loQueSeFirma } from "./contrato";
import { CON_ALGO_ABIERTO_MS, DESAFIO_VIEJO_MS, RP, SIN_ABRIRSE_MS, TOPE_CON_LLAVE_MS, TOPE_DEL_PEDIDO_MS, TOPE_DEL_SERVICIO_MS, TOPE_SIN_LLAVE_MS, contarCon, empezarDeNuevo, pedirEnLaPortada, pedirLaHuella, preparar, type QuienEspera } from "./pedir";
import { seVaAPedir } from "./bandera";
import { confirmarConLaSesion } from "./confirmar";
import { deLaEntrada } from "./enganche";
import { anotarLlaves, estaAnotada, queOfrecer, saltarLaProxima, seDijoQueNo, sumarLlaves, tomarLoFirmado } from "./recuerdo";

/**
 * La pieza que pide la huella, con un navegador y un servicio de mentira: qué se pide, cuándo, cuánto se espera y qué queda recordado.
 */
const h = vi.hoisted(() => ({ red: "testnet", servicio: "http://127.0.0.1:8799" as string | null }));
vi.mock("../stellar/config", () => ({ network: { get name() { return h.red; } } }));
vi.mock("../stellar/patrocinio-config", () => ({ configDelPortero: () => ({ url: h.servicio, porDefecto: false }) }));

const LLAVE = aBase64url(new Uint8Array(20).fill(7));
const OTRA = aBase64url(new Uint8Array(20).fill(9));
const SESION = { sesion: `tk1.abc.${"m".repeat(43)}`, vence: 2_000_000_000_000, sujeto: "a".repeat(64), nombre: "Ana" };
const buf = (n: number, con: number): ArrayBuffer => new Uint8Array(n).fill(con).buffer;
const credencial = (id = LLAVE) => ({ id, rawId: (deBase64url(id) as Uint8Array<ArrayBuffer>).buffer, type: "public-key", response: { authenticatorData: buf(37, 1), clientDataJSON: buf(20, 2), signature: buf(70, 3) } });

/** La ventana del sistema: contesta cuando la prueba dice. */
let sistema: Array<{ opciones: CredentialRequestOptions & { uiMode?: string }; si: (c?: unknown) => void; no: () => void }>;
let inmediato: boolean | "falla";
let activo: boolean;
let foco: boolean;
/** Lo que contesta el servicio al POST, o una promesa que no termina. */
let contesta: () => Promise<Response>;
let pedidos: Array<{ url: string; metodo: string; cuerpo: Record<string, unknown> | null; cabeceras: unknown; signal: AbortSignal | undefined }>;
let desafios: number;
let hayRed: boolean;
/** El servicio tiene la ruta prendida. */
let atiende: boolean;
let contado: string[];
const json = (cuerpo: unknown, status = 200): Promise<Response> => Promise.resolve(new Response(JSON.stringify(cuerpo), { status }));
const nunca = (): Promise<never> => new Promise(() => undefined);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });
  vi.stubEnv("VITE_LLAVE", "prueba");
  vi.stubEnv("VITE_HUELLA_ENTRA", "1");
  h.red = "testnet";
  h.servicio = "http://127.0.0.1:8799";
  localStorage.clear();
  sessionStorage.clear();
  empezarDeNuevo();
  sistema = [];
  pedidos = [];
  contado = [];
  desafios = 0;
  hayRed = true;
  atiende = true;
  inmediato = true;
  activo = true;
  foco = true;
  contesta = () => json(SESION);
  contarCon((como, por, tardo) => void contado.push(`${como} ${por}${tardo === null ? "" : " con-tiempo"}`));
  vi.stubGlobal("PublicKeyCredential", { getClientCapabilities: async () => { if (inmediato === "falla") throw new Error("no"); return { immediateGet: inmediato }; } });
  Object.defineProperty(navigator, "credentials", { configurable: true, value: { get: (opciones: CredentialRequestOptions) => new Promise((si, no) => sistema.push({ opciones, si: (c = credencial()) => si(c as Credential), no: () => no(new DOMException("", "NotAllowedError")) })) } });
  Object.defineProperty(navigator, "userActivation", { configurable: true, value: { get isActive() { return activo; } } });
  // El SHA-256 de verdad termina en otro hilo, cuando quiere: acá da lo mismo y contesta enseguida.
  vi.spyOn(crypto.subtle, "digest").mockImplementation(async (_como, datos) => new Uint8Array(createHash("sha256").update(new Uint8Array(datos as ArrayBuffer)).digest()).buffer);
  vi.spyOn(document, "hasFocus").mockImplementation(() => foco);
  vi.stubGlobal("fetch", (url: string, o: RequestInit = {}) => {
    const metodo = o.method ?? "GET";
    pedidos.push({ url, metodo, cuerpo: o.body ? (JSON.parse(String(o.body)) as Record<string, unknown>) : null, cabeceras: o.headers, signal: o.signal ?? undefined });
    if (!hayRed) return Promise.reject(new TypeError("sin red"));
    if (metodo === "GET" && !atiende) return json({ motivo: "no-existe" }, 404);
    if (metodo === "GET") return json({ desafio: aBase64url(new Uint8Array(32).fill(++desafios)), vence: Date.now() + 300_000 });
    return new Promise((si, no) => {
      o.signal?.addEventListener("abort", () => no(new DOMException("", "AbortError")));
      contesta().then(si, no);
    });
  });
});
afterEach(() => {
  // Lo que una prueba dejó pedido termina con ella.
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "otra prueba" }));
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** El modo callado nace apagado: lo prende cada prueba que lo mira. */
const callada = (): void => void vi.stubEnv("VITE_HUELLA_CALLADA", "1");
const gets = () => pedidos.filter((p) => p.metodo === "GET");
const posts = () => pedidos.filter((p) => p.metodo === "POST");
/** Deja correr lo que no depende del reloj, y el reloj `ms`. */
async function calma(ms = 0): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise<void>((r) => setImmediate(r));
  await vi.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 5; i++) await new Promise<void>((r) => setImmediate(r));
}
const nadie = () => ({ terminando: vi.fn<QuienEspera["terminando"]>(), alTarde: vi.fn<QuienEspera["alTarde"]>() });
/** El desenlace, si ya lo hay. */
function seguir<T>(p: Promise<T>): { fue: T | "espera todavía" } {
  const r: { fue: T | "espera todavía" } = { fue: "espera todavía" };
  void p.then((x) => void (r.fue = x));
  return r;
}
const salioLaVentana = () => {
  foco = false;
  dispatchEvent(new Event("blur"));
};

describe("qué se pide", () => {
  it("con una llave anotada, esa, en el mismo turno del toque y como al sellar", async () => {
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    void pedirLaHuella(nadie());
    // Sin ninguna espera antes: ya está pedida.
    expect(sistema).toHaveLength(1);
    const { publicKey, uiMode } = sistema[0]!.opciones;
    expect(uiMode).toBeUndefined();
    expect(publicKey).toMatchObject({ rpId: "localhost", userVerification: "required", timeout: 60_000, hints: ["client-device"] });
    expect(publicKey?.allowCredentials?.map((c) => [c.type, aBase64url(new Uint8Array(c.id as ArrayBuffer)), c.transports])).toEqual([["public-key", LLAVE, ["internal"]]]);
    // Nunca el desafío tal cual.
    const desafio = aBase64url(new Uint8Array(32).fill(1));
    expect(new Uint8Array(publicKey?.challenge as ArrayBuffer)).toEqual(await loQueSeFirma(desafio));
  });

  it("sin ninguna llave anotada en este navegador no se le pide nada, ni con un navegador que sabe ofrecerlas callado: nunca sin una lista", async () => {
    // Como nace, y con cualquier valor que no sea 1.
    for (const v of [undefined, "", "0", "true", "piloto"]) {
      vi.stubEnv("VITE_HUELLA_CALLADA", v);
      empezarDeNuevo();
      await preparar();
      pedirEnLaPortada();
      await calma();
      expect(await pedirLaHuella(nadie()), String(v)).toEqual({ tipo: "no" });
      await calma(TOPE_DEL_PEDIDO_MS);
      // Ni la ventana del sistema, ni un viaje al servicio.
      expect([sistema, pedidos], String(v)).toEqual([[], []]);
    }
    // Entró con Google y preparó este aparato: desde ahí, con la suya.
    anotarLlaves("testnet", [LLAVE]);
    empezarDeNuevo();
    void pedirLaHuella(nadie());
    await calma();
    expect(sistema.map((s) => [s.opciones.uiMode, s.opciones.publicKey?.allowCredentials?.length])).toEqual([[undefined, 1]]);
  });

  it("sin ninguna, el modo callado: sin lista y sin señal, y solo si el navegador dice que sabe", async () => {
    callada();
    await preparar();
    await calma();
    void pedirLaHuella(nadie());
    expect(sistema).toHaveLength(1);
    expect(sistema[0]!.opciones.uiMode).toBe("immediate");
    expect(sistema[0]!.opciones.publicKey?.allowCredentials).toBeUndefined();
    expect(sistema[0]!.opciones.signal).toBeUndefined();
  });

  it("si el navegador no sabe, o no contesta bien, nunca se pide sin una lista, ni se llama al servicio", async () => {
    callada();
    for (const no of [false, "falla"] as const) {
      empezarDeNuevo();
      inmediato = no;
      await preparar();
      await calma();
      const d = seguir(pedirLaHuella(nadie()));
      await calma();
      expect(d.fue).toEqual({ tipo: "no" });
    }
    vi.stubGlobal("PublicKeyCredential", {});
    empezarDeNuevo();
    const d = seguir(pedirLaHuella(nadie()));
    await calma();
    expect(d.fue).toEqual({ tipo: "no" });
    expect(sistema).toEqual([]);
    // Ni un viaje: quien toca Entrar en un iPhone o en Firefox no espera nada.
    expect(pedidos).toEqual([]);
  });

  it("quien preparó este aparato antes de esto entra una vez con Google: no se le pide en el modo callado", async () => {
    callada();
    localStorage.setItem(claveDeLasCuentas("testnet"), JSON.stringify([{ cuenta: "C" }]));
    expect(await pedirLaHuella(nadie())).toEqual({ tipo: "no" });
    expect(sistema).toEqual([]);
    anotarLlaves("testnet", [LLAVE]);
    void pedirLaHuella(nadie());
    await calma();
    expect(sistema).toHaveLength(1);
  });

  it("nunca sin un toque, adentro de una app, en otra red, en otro dominio, sin servicio o con la bandera apagada", async () => {
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    const no = async (que: string) => {
      expect(await pedirLaHuella(nadie()), que).toEqual({ tipo: "no" });
      expect(sistema, que).toEqual([]);
    };
    activo = false;
    await no("sin un toque");
    activo = true;
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14) Instagram 300");
    await no("adentro de una app");
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 Chrome/150");
    h.red = "mainnet";
    await no("en la otra red");
    h.red = "testnet";
    h.servicio = null;
    await no("sin servicio");
    h.servicio = "http://127.0.0.1:8799";
    vi.stubEnv("VITE_LLAVE", "1");
    h.red = "mainnet";
    await no("la de Oficial, en localhost");
    vi.stubEnv("VITE_LLAVE", "prueba");
    h.red = "testnet";
    vi.stubEnv("VITE_HUELLA_ENTRA", "piloto");
    await no("en piloto, sin su marca");
    vi.stubEnv("VITE_HUELLA_ENTRA", "0");
    await no("apagada");
  });

  it("donde la herramienta no iba a tomar lo que se entró, no se le pide la huella a nadie: sin su ingreso propio, o esperando un premio", async () => {
    anotarLlaves("testnet", [LLAVE]);
    const nada = async (que: string) => {
      await preparar();
      pedirEnLaPortada();
      await calma();
      expect(await pedirLaHuella(nadie()), que).toEqual({ tipo: "no" });
      expect([sistema, pedidos], que).toEqual([[], []]);
    };
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    await nada("el ingreso propio en piloto, sin su marca");
    localStorage.setItem(CLAVE_DEL_PILOTO_DEL_INGRESO, String(Date.now()));
    sessionStorage.setItem(CLAVE_PREMIO, String(Date.now() + 60_000));
    await nada("esta pestaña espera a quien ganó un premio");
    sessionStorage.removeItem(CLAVE_PREMIO);
    empezarDeNuevo();
    void pedirLaHuella(nadie());
    await calma();
    expect(sistema).toHaveLength(1);
  });

  it("el dominio es el de la llave", () => {
    expect(RP.mainnet).toEqual({ rpId: RP_ID_PRINCIPAL, origen: ORIGEN_PRINCIPAL });
    expect(RP.testnet.rpId).toBe(RP_ID_LOCAL);
  });
});

describe("el desafío", () => {
  it("se trae con la página quieta, sin cabeceras propias, y otra vez solo si tiene más de 3 minutos o ya se usó", async () => {
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    await preparar();
    await calma();
    expect(gets()).toHaveLength(1);
    expect(gets()[0]).toMatchObject({ url: "http://127.0.0.1:8799/v1/llave/huella", cabeceras: undefined });
    await calma(DESAFIO_VIEJO_MS + 1);
    await preparar();
    await calma();
    expect(gets()).toHaveLength(2);
    const d = seguir(pedirLaHuella(nadie()));
    sistema[0]!.si();
    await calma();
    expect(d.fue).toMatchObject({ tipo: "entro" });
    await preparar();
    await calma();
    expect(gets()).toHaveLength(3);
  });

  it("con el celular guardado el reloj de la página no corre: manda el de pared, y el desafío se trae otra vez", async () => {
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    const pagina = performance.now();
    vi.setSystemTime(Date.now() + DESAFIO_VIEJO_MS);
    expect(performance.now() - pagina).toBeLessThan(DESAFIO_VIEJO_MS);
    void pedirLaHuella(nadie());
    // El viejo no se firma: la primera huella tiene que servir.
    expect(sistema).toEqual([]);
    await calma();
    expect(gets()).toHaveLength(2);
    expect(new Uint8Array(sistema[0]!.opciones.publicKey?.challenge as ArrayBuffer)).toEqual(await loQueSeFirma(aBase64url(new Uint8Array(32).fill(2))));
    // Y si alguien atrasó la hora, tampoco se confía.
    empezarDeNuevo();
    await preparar();
    await calma();
    vi.setSystemTime(Date.now() - 60_000);
    await preparar();
    await calma();
    expect(gets()).toHaveLength(4);
  });

  it("si no llegó antes del toque, se pide apenas está, mientras siga siendo el toque de la persona", async () => {
    anotarLlaves("testnet", [LLAVE]);
    void pedirLaHuella(nadie());
    expect(sistema).toEqual([]);
    await calma();
    expect(sistema).toHaveLength(1);
    empezarDeNuevo();
    sistema = [];
    const d = seguir(pedirLaHuella(nadie()));
    activo = false;
    await calma();
    expect(sistema).toEqual([]);
    expect(d.fue).toEqual({ tipo: "no" });
  });

  it("sin internet, los tres botones y nada más", async () => {
    anotarLlaves("testnet", [LLAVE]);
    hayRed = false;
    const d = seguir(pedirLaHuella(nadie()));
    await calma();
    expect(d.fue).toEqual({ tipo: "no" });
    expect(seDijoQueNo()).toBe(false);
  });

  it("quien no va a poder usarla no llama al servicio", async () => {
    callada();
    inmediato = false;
    await preparar();
    sessionStorage.clear();
    localStorage.setItem(claveDeLasCuentas("testnet"), JSON.stringify([{}]));
    await preparar();
    await calma();
    expect(pedidos).toEqual([]);
  });
});

describe("entró", () => {
  it("manda lo que firmó, sin otro pedido antes, y queda anotada", async () => {
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    const q = nadie();
    const d = seguir(pedirLaHuella(q));
    sistema[0]!.si();
    await calma();
    expect(q.terminando).toHaveBeenCalledTimes(1);
    expect(posts()).toHaveLength(1);
    expect(posts()[0]!.cabeceras).toBeUndefined();
    expect(posts()[0]!.cuerpo).toEqual({ desafio: aBase64url(new Uint8Array(32).fill(1)), credentialId: LLAVE, authenticatorData: aBase64url(new Uint8Array(37).fill(1)), clientDataJSON: aBase64url(new Uint8Array(20).fill(2)), firma: aBase64url(new Uint8Array(70).fill(3)), nueva: false });
    expect(d.fue).toMatchObject({ tipo: "entro", ...SESION, respuesta: { credentialId: LLAVE, firmado: aBase64url(await loQueSeFirma(aBase64url(new Uint8Array(32).fill(1)))) } });
    expect(contado).toEqual(["in list"]);
  });

  it("con una que no estaba anotada lo dice, y desde ahí se recuerda", async () => {
    callada();
    await preparar();
    await calma();
    void pedirLaHuella(nadie());
    sistema[0]!.si();
    await calma();
    expect(posts()[0]!.cuerpo).toMatchObject({ nueva: true });
    expect(queOfrecer("testnet", Date.now())).toEqual([LLAVE]);
    expect(contado).toEqual(["in silent"]);
  });
});

describe("no salió", () => {
  async function conUna(status: number, motivo: string, o: { anotada?: boolean } = {}) {
    if (o.anotada !== false) anotarLlaves("testnet", [LLAVE]);
    contesta = () => json({ motivo }, status);
    await preparar();
    await calma();
    const d = seguir(pedirLaHuella(nadie()));
    sistema.at(-1)!.si();
    await calma();
    return d.fue;
  }

  it("cada motivo con su cartel, y solo se olvida la que el servicio dice que no abre", async () => {
    const casos: Array<[number, string, string | undefined, boolean]> = [
      [401, "otra-vez", "huellaNoSalio", true],
      [409, "falta-google", "huellaFaltaGoogle", true],
      [403, "bloqueada", "huellaNoSalio", true],
      [429, "ip", "huellaNoSalio", true],
      [500, "interno", "huellaNoSalio", true],
      [503, "apagado", "huellaNoSalio", true],
      [404, "no-existe", undefined, true],
      [401, "no-abre", "huellaNoSalio", false],
      [403, "sacada", "huellaSacada", false],
      // Un estado que no le toca a ese motivo no se cree.
      [500, "no-abre", "huellaNoSalio", true],
    ];
    for (const [status, motivo, cartel, queda] of casos) {
      localStorage.clear();
      sessionStorage.clear();
      empezarDeNuevo();
      expect(await conUna(status, motivo), motivo).toEqual({ tipo: "no", ...(cartel ? { cartel } : {}) });
      expect(estaAnotada("testnet", LLAVE), motivo).toBe(queda);
      // La que pide pasar por Google no se olvida, y en esta pestaña no se pide otra vez hasta entonces.
      expect(seDijoQueNo(), motivo).toBe(!queda || motivo === "falta-google");
    }
  });

  it("la que pidió Google: lo que firmó queda en la pestaña, y se manda una sola vez con la sesión de ese Google", async () => {
    await conUna(409, "falta-google");
    const firmado = tomarLoFirmado("testnet");
    expect(tomarLoFirmado("testnet")).toBeNull();
    await confirmarConLaSesion(firmado ?? "", SESION.sesion);
    expect(posts()).toHaveLength(2);
    expect(posts()[1]).toMatchObject({ url: posts()[0]!.url, cabeceras: undefined, cuerpo: { ...posts()[0]!.cuerpo, sesion: SESION.sesion } });
    // Ningún otro final deja nada.
    empezarDeNuevo();
    sessionStorage.clear();
    await conUna(401, "otra-vez");
    expect(tomarLoFirmado("testnet")).toBeNull();
  });

  it("la que ya no abre sola: los tres botones con su cartel una vez, y en este navegador no se pide más", async () => {
    expect(await conUna(409, "siempre-google")).toEqual({ tipo: "no", cartel: "huellaFaltaGoogle" });
    expect(contado).toEqual(["google list"]);
    // Confirmar no la volvería a abrir: no queda nada para mandar.
    expect(tomarLoFirmado("testnet")).toBeNull();
    expect(seVaAPedir("testnet")).toBe(false);
    // Ni en esta pestaña ni en otra visita, tampoco después de entrar con Google.
    for (const visita of [1, 2]) {
      if (visita > 1) sessionStorage.clear();
      sumarLlaves("testnet", [LLAVE], [LLAVE]);
      empezarDeNuevo();
      await preparar();
      await calma();
      expect(await pedirLaHuella(nadie()), String(visita)).toEqual({ tipo: "no" });
    }
    expect(sistema).toHaveLength(1);
    // Preparó el aparato otra vez: entra con la nueva, y se pide solo esa.
    sumarLlaves("testnet", [OTRA], [OTRA]);
    empezarDeNuevo();
    void pedirLaHuella(nadie());
    await calma();
    expect(sistema.at(-1)!.opciones.publicKey?.allowCredentials?.map((c) => aBase64url(new Uint8Array(c.id as ArrayBuffer)))).toEqual([OTRA]);
  });

  it("confirmar no manda lo que no es un pedido, y no lanza si no hay red", async () => {
    for (const malo of ["", "roto", "{}", "null"]) await confirmarConLaSesion(malo, SESION.sesion);
    expect(pedidos).toEqual([]);
    await conUna(409, "falta-google");
    hayRed = false;
    await expect(confirmarConLaSesion(tomarLoFirmado("testnet") ?? "", SESION.sesion)).resolves.toBeUndefined();
  });

  it("con el servicio apagado deja de decirse que acá se entra así, y vuelve cuando atiende", async () => {
    anotarLlaves("testnet", [LLAVE]);
    expect(seVaAPedir("testnet")).toBe(true);
    atiende = false;
    await preparar();
    await calma();
    expect(seVaAPedir("testnet")).toBe(false);
    expect(estaAnotada("testnet", LLAVE)).toBe(true);
    atiende = true;
    await preparar();
    await calma();
    expect(seVaAPedir("testnet")).toBe(true);
    // El freno puesto con el desafío ya en la mano.
    await conUna(404, "no-existe");
    expect(seVaAPedir("testnet")).toBe(false);
    // Sin internet no se sabe: queda como estaba.
    empezarDeNuevo();
    await preparar();
    await calma();
    expect(seVaAPedir("testnet")).toBe(true);
    empezarDeNuevo();
    hayRed = false;
    await preparar();
    await calma();
    expect(seVaAPedir("testnet")).toBe(true);
  });

  it("con una que no estaba anotada, que puede ser la del proveedor, el cartel no manda a Google", async () => {
    callada();
    expect(await conUna(401, "no-abre", { anotada: false })).toEqual({ tipo: "no", cartel: "huellaNoSalioOtra" });
    // En esta pestaña no se ofrece más.
    expect(await pedirLaHuella(nadie())).toEqual({ tipo: "no" });
    expect(sistema).toHaveLength(1);
  });

  it("después de otra-vez, el toque siguiente pide otra vez, con otro desafío, y entra", async () => {
    await conUna(401, "otra-vez");
    contesta = () => json(SESION);
    const d = seguir(pedirLaHuella(nadie()));
    await calma();
    sistema[1]!.si();
    await calma();
    expect(d.fue).toMatchObject({ tipo: "entro" });
    expect(posts()[1]!.cuerpo?.desafio).not.toBe(posts()[0]!.cuerpo?.desafio);
  });

  it("una respuesta que no se entiende no entra a nadie", async () => {
    for (const cuerpo of [{}, { ...SESION, sesion: "x" }, { ...SESION, sujeto: "Z" }, null, "ok"]) {
      localStorage.clear();
      sessionStorage.clear();
      empezarDeNuevo();
      anotarLlaves("testnet", [LLAVE]);
      contesta = () => json(cuerpo);
      await preparar();
      await calma();
      const d = seguir(pedirLaHuella(nadie()));
      sistema.at(-1)!.si();
      await calma();
      expect(d.fue).toEqual({ tipo: "no", cartel: "huellaNoSalio" });
    }
  });

  it("canceló: los tres botones sin cartel, y en esta pestaña no se ofrece más", async () => {
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    const d = seguir(pedirLaHuella(nadie()));
    salioLaVentana();
    await calma(3_000);
    // Con la ventana del sistema a la vista no hay reloj.
    expect(d.fue).toBe("espera todavía");
    sistema[0]!.no();
    await calma();
    expect(d.fue).toEqual({ tipo: "no" });
    expect(seDijoQueNo()).toBe(true);
    expect(estaAnotada("testnet", LLAVE)).toBe(true);
    expect(contado).toEqual(["no list"]);
    foco = true;
    expect(await pedirLaHuella(nadie())).toEqual({ tipo: "no" });
    expect(sistema).toHaveLength(1);
  });

  it("no había ninguna llave: no cuenta como un no, aunque el navegador conteste lo mismo", async () => {
    callada();
    await preparar();
    await calma();
    const d = seguir(pedirLaHuella(nadie()));
    await calma(300);
    sistema[0]!.no();
    await calma();
    expect(d.fue).toEqual({ tipo: "no" });
    expect(seDijoQueNo()).toBe(false);
    expect(queOfrecer("testnet", Date.now())).toBe("callado");
    expect(contado).toEqual(["none silent con-tiempo"]);
  });
});

describe("cuánto se espera", () => {
  it("sin ninguna llave, 700 ms en total desde el toque, también con el servicio que no contesta", async () => {
    callada();
    vi.stubGlobal("fetch", nunca);
    const d = seguir(pedirLaHuella(nadie()));
    await calma(TOPE_SIN_LLAVE_MS - 1);
    expect(d.fue).toBe("espera todavía");
    await calma(1);
    expect(d.fue).toEqual({ tipo: "no" });
  });

  it("con una llave anotada, hasta dos segundos para poder pedirla", async () => {
    anotarLlaves("testnet", [LLAVE]);
    vi.stubGlobal("fetch", nunca);
    const d = seguir(pedirLaHuella(nadie()));
    await calma(TOPE_CON_LLAVE_MS - 1);
    expect(d.fue).toBe("espera todavía");
    await calma(1);
    expect(d.fue).toEqual({ tipo: "no" });
  });

  it("el tope cuenta desde el toque, aunque la pieza haya llegado después", async () => {
    callada();
    vi.stubGlobal("fetch", nunca);
    const d = seguir(pedirLaHuella(nadie(), performance.now() - 500));
    await calma(TOPE_SIN_LLAVE_MS - 500);
    expect(d.fue).toEqual({ tipo: "no" });
  });

  it("la pieza que bajó tarde no pide nada, aunque todo esté a mano: ese toque ya abrió la ventana de siempre", async () => {
    callada();
    await preparar();
    await calma();
    expect(await pedirLaHuella(nadie(), performance.now() - TOPE_SIN_LLAVE_MS)).toEqual({ tipo: "no" });
    anotarLlaves("testnet", [LLAVE]);
    expect(await pedirLaHuella(nadie(), performance.now() - TOPE_CON_LLAVE_MS)).toEqual({ tipo: "no" });
    expect(sistema).toEqual([]);
  });

  it("el navegador callado que tarda: se abre la de siempre, y si igual pone la huella entra", async () => {
    callada();
    await preparar();
    await calma();
    const q = nadie();
    const d = seguir(pedirLaHuella(q));
    await calma(TOPE_SIN_LLAVE_MS);
    expect(d.fue).toEqual({ tipo: "no" });
    expect(q.alTarde).not.toHaveBeenCalled();
    sistema[0]!.si();
    await calma();
    expect(q.alTarde).toHaveBeenCalledWith(expect.objectContaining({ tipo: "entro", nombre: "Ana" }));
    // Con la ventana ya abierta no se dice Terminando de entrar encima.
    expect(q.terminando).not.toHaveBeenCalled();
  });

  it("si la ventana del sistema ya salió, no se abre la de siempre encima", async () => {
    callada();
    await preparar();
    await calma();
    const d = seguir(pedirLaHuella(nadie()));
    salioLaVentana();
    await calma(TOPE_SIN_LLAVE_MS * 10);
    expect(d.fue).toBe("espera todavía");
  });

  it("el servicio que no contesta nunca: a los 8 segundos, los tres botones con su cartel", async () => {
    anotarLlaves("testnet", [LLAVE]);
    contesta = nunca;
    await preparar();
    await calma();
    const d = seguir(pedirLaHuella(nadie()));
    sistema[0]!.si();
    await calma(TOPE_DEL_SERVICIO_MS - 1);
    expect(d.fue).toBe("espera todavía");
    await calma(1);
    expect(d.fue).toEqual({ tipo: "no", cartel: "huellaNoSalio" });
    expect(estaAnotada("testnet", LLAVE)).toBe(true);
  });

  it("cancelar mientras termina: sin cartel, sin contar como un no, y la sesión que llega después no entra a nadie", async () => {
    anotarLlaves("testnet", [LLAVE]);
    let llega: (r: Response) => void = () => undefined;
    contesta = () => new Promise((r) => (llega = r));
    await preparar();
    await calma();
    const q = nadie();
    const d = seguir(pedirLaHuella(q));
    sistema[0]!.si();
    await calma();
    q.terminando.mock.calls[0]![0]();
    await calma();
    expect(d.fue).toEqual({ tipo: "no" });
    expect(posts()[0]!.signal?.aborted).toBe(true);
    llega(new Response(JSON.stringify(SESION)));
    await calma();
    expect(q.alTarde).not.toHaveBeenCalled();
    expect(seDijoQueNo()).toBe(false);
    expect(contado).toEqual([]);
  });
});

describe("un pedido por vez", () => {
  it("un segundo toque apurado no abre nada. Pasado el tope, abre la de siempre", async () => {
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    void pedirLaHuella(nadie());
    expect(await pedirLaHuella(nadie())).toEqual({ tipo: "espera" });
    await calma(TOPE_CON_LLAVE_MS);
    expect(await pedirLaHuella(nadie())).toEqual({ tipo: "no" });
    expect(sistema).toHaveLength(1);
  });

  it("lo que se pidió en la portada lo termina la herramienta, sin pedir otra vez", async () => {
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    pedirEnLaPortada();
    expect(sistema).toHaveLength(1);
    pedirEnLaPortada();
    expect(sistema).toHaveLength(1);
    sistema[0]!.si();
    await calma(5_000);
    expect(await pedirLaHuella(nadie())).toMatchObject({ tipo: "entro", nombre: "Ana" });
    expect(sistema).toHaveLength(1);
  });

  it("la portada pidió y esa llave ya no abre sola: la herramienta que llega después sabe que falta decirlo, una sola vez", async () => {
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    contesta = () => json({ motivo: "siempre-google" }, 409);
    expect(deLaEntrada.pidioLaPortada).toBe(false);
    pedirEnLaPortada();
    sistema[0]!.si();
    await calma();
    // En este navegador ya no queda ninguna para ofrecer, y hay una respuesta sin decir.
    expect(seVaAPedir("testnet")).toBe(false);
    expect(deLaEntrada.pidioLaPortada).toBe(true);
    expect(await pedirLaHuella(nadie())).toEqual({ tipo: "no", cartel: "huellaFaltaGoogle" });
    expect(deLaEntrada.pidioLaPortada).toBe(false);
    expect(sistema).toHaveLength(1);
  });

  it("la herramienta que llega con el servicio todavía sin contestar puede cancelar", async () => {
    anotarLlaves("testnet", [LLAVE]);
    contesta = nunca;
    await preparar();
    await calma();
    pedirEnLaPortada();
    sistema[0]!.si();
    await calma();
    const q = nadie();
    const d = seguir(pedirLaHuella(q));
    expect(q.terminando).toHaveBeenCalledTimes(1);
    q.terminando.mock.calls[0]![0]();
    await calma();
    expect(d.fue).toEqual({ tipo: "no" });
  });

  it("en la portada tardó y entró igual antes de que llegue la herramienta: entra", async () => {
    callada();
    await preparar();
    await calma();
    pedirEnLaPortada();
    await calma(TOPE_SIN_LLAVE_MS);
    sistema[0]!.si();
    await calma();
    expect(await pedirLaHuella(nadie())).toMatchObject({ tipo: "entro" });
  });

  it("lo de la portada que nadie tomó en un minuto no entra a nadie después", async () => {
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    pedirEnLaPortada();
    sistema[0]!.si();
    await calma(60_001);
    activo = false;
    expect(await pedirLaHuella(nadie())).toEqual({ tipo: "no" });
  });

  it("quien salió de la cuenta de otra persona, o pidió entrar con otra, ve los tres botones una vez", async () => {
    anotarLlaves("testnet", [LLAVE, OTRA]);
    await preparar();
    await calma();
    saltarLaProxima();
    expect(await pedirLaHuella(nadie())).toEqual({ tipo: "no" });
    expect(sistema).toEqual([]);
    void pedirLaHuella(nadie());
    expect(sistema).toHaveLength(1);
    expect(sistema[0]!.opciones.publicKey?.allowCredentials).toHaveLength(2);
  });
});

describe("un aparato que no contesta", () => {
  async function pedida(o: { anotada?: boolean; seVa?: true } = {}) {
    if (o.anotada !== false) anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    const q = { ...nadie(), ...(o.seVa ? { seVa: o.seVa } : {}) };
    return { q, d: seguir(pedirLaHuella(q)) };
  }

  it("no se abrió nada y la página sigue adelante: a los 7 segundos, los tres botones, y otro toque la pide de nuevo", async () => {
    const { d } = await pedida();
    await calma(SIN_ABRIRSE_MS - 1);
    expect(d.fue).toBe("espera todavía");
    await calma(1);
    expect(d.fue).toEqual({ tipo: "no" });
    expect(seDijoQueNo()).toBe(false);
    await preparar();
    await calma();
    const otra = seguir(pedirLaHuella(nadie()));
    await calma();
    // La de antes se corta: el navegador atiende una sola.
    expect(sistema).toHaveLength(2);
    expect(sistema[0]!.opciones.signal?.aborted).toBe(true);
    expect(sistema[1]!.opciones.signal?.aborted).toBe(false);
    sistema[0]!.no();
    sistema[1]!.si();
    await calma();
    expect(otra.fue).toMatchObject({ tipo: "entro" });
    expect(contado).toEqual(["none list con-tiempo", "in list"]);
  });

  it("con los tres botones a la vista, abrir la ventana de Google y arrepentirse no es decirle que no a la huella", async () => {
    const { d } = await pedida();
    await calma(SIN_ABRIRSE_MS);
    expect(d.fue).toEqual({ tipo: "no" });
    salioLaVentana();
    foco = true;
    await preparar();
    await calma();
    void pedirLaHuella(nadie());
    await calma();
    expect(seDijoQueNo()).toBe(false);
    expect(sistema).toHaveLength(2);
    expect(contado).toEqual(["none list con-tiempo"]);
  });

  it("entró con Google, su correo o su billetera: lo que quedó pedido se corta en el acto, y no cuenta como un no", async () => {
    const { q, d } = await pedida();
    await calma(SIN_ABRIRSE_MS);
    expect(d.fue).toEqual({ tipo: "no" });
    const signal = sistema[0]!.opciones.signal;
    // La cabecera que se pinta sin nadie adentro no corta nada.
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
    expect(signal?.aborted).toBe(false);
    // La ventana de Google saca el foco, como la del sistema.
    salioLaVentana();
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "tk:ana" }));
    // Preparar el aparato o sellar piden la suya enseguida: el navegador atiende una sola.
    expect(signal?.aborted).toBe(true);
    sistema[0]!.si();
    await calma(TOPE_DEL_PEDIDO_MS);
    expect(q.alTarde).not.toHaveBeenCalled();
    expect(posts()).toEqual([]);
    expect([seDijoQueNo(), queOfrecer("testnet", Date.now())]).toEqual([false, [LLAVE]]);
    expect(contado).toEqual(["none list con-tiempo"]);
  });

  it("con la ventana del sistema adelante (crear un PIN lleva un rato) se esperan 30 segundos, y no se la corta: si termina, entra", async () => {
    const { q, d } = await pedida();
    salioLaVentana();
    await calma(CON_ALGO_ABIERTO_MS - 1);
    expect(d.fue).toBe("espera todavía");
    await calma(1);
    expect(d.fue).toEqual({ tipo: "no" });
    expect(sistema[0]!.opciones.signal?.aborted).toBe(false);
    sistema[0]!.si();
    await calma();
    expect(q.alTarde).toHaveBeenCalledWith(expect.objectContaining({ tipo: "entro" }));
  });

  it("puso la huella con la ventana de siempre ya abierta y no abrió: se dice ahí. Si solo la canceló, nada", async () => {
    for (const [status, motivo, cartel] of [[409, "falta-google", "huellaFaltaGoogle"], [403, "sacada", "huellaSacada"], [500, "interno", "huellaNoSalio"]] as const) {
      localStorage.clear();
      sessionStorage.clear();
      empezarDeNuevo();
      sistema = [];
      foco = true;
      contesta = () => json({ motivo }, status);
      anotarLlaves("testnet", [LLAVE]);
      await preparar();
      await calma();
      const noTarde = vi.fn();
      const q = { ...nadie(), noTarde };
      void pedirLaHuella(q);
      salioLaVentana();
      await calma(CON_ALGO_ABIERTO_MS);
      expect(noTarde).not.toHaveBeenCalled();
      sistema[0]!.si();
      await calma();
      expect(noTarde.mock.calls, motivo).toEqual([[cartel]]);
      expect(q.alTarde).not.toHaveBeenCalled();
    }
    sessionStorage.clear();
    empezarDeNuevo();
    sistema = [];
    foco = true;
    anotarLlaves("testnet", [LLAVE]);
    await preparar();
    await calma();
    const noTarde = vi.fn();
    void pedirLaHuella({ ...nadie(), noTarde });
    salioLaVentana();
    await calma(CON_ALGO_ABIERTO_MS);
    sistema[0]!.no();
    await calma();
    expect(noTarde).not.toHaveBeenCalled();
  });

  it("desde una página que se va a otra no se la corta a los 30: irse la cerraría. Nunca más que su tope", async () => {
    const { d } = await pedida({ seVa: true });
    salioLaVentana();
    await calma(TOPE_DEL_PEDIDO_MS - 1);
    expect(d.fue).toBe("espera todavía");
    await calma(1);
    expect(d.fue).toEqual({ tipo: "no" });
    expect(sistema[0]!.opciones.signal?.aborted).toBe(true);
    // Lo que llegue después no entra a nadie.
    sistema[0]!.si();
    await calma();
    expect(posts()).toEqual([]);
  });

  it("el modo callado, que no admite la señal, también termina", async () => {
    callada();
    const { q, d } = await pedida({ anotada: false, seVa: true });
    salioLaVentana();
    await calma(TOPE_DEL_PEDIDO_MS);
    expect(d.fue).toEqual({ tipo: "no" });
    sistema[0]!.si();
    await calma();
    expect(q.alTarde).not.toHaveBeenCalled();
    expect(contado).toEqual(["no silent"]);
  });
});
