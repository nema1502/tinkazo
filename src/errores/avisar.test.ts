/** @vitest-environment jsdom */
// Cuándo sale un aviso, cuántas veces y qué pasa si el servicio no está (issue 525).
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";

const enviados: string[] = [];
let responder: () => Promise<{ status: number }>;
let enLinea = true;

async function cargar(url = "https://tinkazo.app/") {
  vi.resetModules();
  const m = await import("./avisar");
  const idioma = await import("../idioma");
  vi.stubGlobal("location", new URL(url));
  vi.stubGlobal("fetch", (_u: string, init: RequestInit) => {
    enviados.push(String(init.body));
    return responder();
  });
  return { avisar: (...p: Parameters<typeof import("./aviso").avisarError>) => m.vaciar([p]), setLang: idioma.setLang };
}
const codigos = (): string[] => enviados.map((b) => (JSON.parse(b) as { c: string }).c);
const asentar = () => new Promise((r) => setTimeout(r, 5));

beforeEach(() => {
  enviados.length = 0;
  enLinea = true;
  responder = async () => ({ status: 204 });
  sessionStorage.clear();
  document.head.innerHTML = '<meta name="version" content="abc1234 index">';
  document.body.innerHTML = '<p id="m">No pudimos.</p>';
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => enLinea);
  setLang("es");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("una vez por error y con tope", () => {
  it("el mismo error doce veces es un aviso, también después de recargar", async () => {
    const { avisar } = await cargar();
    for (let i = 0; i < 12; i++) avisar("rpcDown", "sellar", new Error("x"));
    const otra = await cargar();
    otra.avisar("rpcDown", "sellar", new Error("x"));
    expect(codigos()).toEqual(["RED-01"]);
  });

  it("cuatro comunes por pestaña, y uno reservado para lo urgente", async () => {
    const { avisar } = await cargar();
    for (const k of ["rpcDown", "busy", "unknown", "wallet", "walletUnknown", "loginFailed"]) avisar(k, "entrar", new Error("x"));
    expect(codigos()).toHaveLength(4);
    avisar("grabNoCoincide", "resultado");
    avisar("invalidSignature", "sortear");
    expect(codigos().slice(4)).toEqual(["SELLO-01"]);
  });
});

describe("lo que es de la persona o del negocio no avisa", () => {
  it("cancelar, un cupón usado, la lista completa o una clave que no existe", async () => {
    const { avisar } = await cargar();
    const m = document.getElementById("m") as HTMLElement;
    for (const k of ["userRejected", "noFunds", "altaErrUsado", "cel-llena", "cel-carga-no-esta", "porteroCupoSellos", "loquesea"]) avisar(k, "sellar", new Error("x"), m);
    expect(enviados).toEqual([]);
    expect(m.textContent).toBe("No pudimos.");
  });
});

describe("quién avisa", () => {
  it("solo el sitio de verdad, y nadie que pida que no lo sigan", async () => {
    for (const url of ["http://localhost:5173/", "https://tinkazo.vercel.app/", "https://tinkazo-abc.vercel.app/"]) (await cargar(url)).avisar("unknown", "sellar", new Error("x"));
    Object.defineProperty(navigator, "doNotTrack", { value: "1", configurable: true });
    (await cargar()).avisar("unknown", "sellar", new Error("x"));
    Reflect.deleteProperty(navigator, "doNotTrack");
    expect(enviados).toEqual([]);
  });
});

describe("el código a la vista", () => {
  const codigo = (e: Element | null) => e?.getAttribute("data-codigo-de-error") ?? null;

  it("sale junto al mensaje, también donde no se avisa, sigue el idioma y no toca el texto", async () => {
    const { avisar, setLang: cambiar } = await cargar("http://localhost:5173/");
    const m = document.getElementById("m") as HTMLElement;
    avisar("rpcDown", "sellar", new Error("x"), m);
    avisar("rpcDown", "sellar", new Error("x"), m);
    expect(codigo(m)).toBe("Código RED 01");
    expect(m.textContent).toBe("No pudimos.");
    cambiar("en");
    document.documentElement.lang = "en";
    m.textContent = "We couldn't.";
    await asentar();
    expect(codigo(m)).toBe("Code RED 01");
  });

  it("se va con el mensaje: si cambia, el código de antes no queda", async () => {
    const { avisar } = await cargar();
    const m = document.getElementById("m") as HTMLElement;
    avisar("rpcDown", "sellar", new Error("x"), m);
    m.textContent = "No pudimos.";
    await asentar();
    expect(codigo(m)).toBe("Código RED 01");
    m.textContent = "Listo, quedó sellada.";
    await asentar();
    expect(codigo(m)).toBeNull();
    m.textContent = "No pudimos otra vez.";
    avisar("busy", "sellar", new Error("x"), m);
    await asentar();
    expect(codigo(m)).toBe("Código RED 02");
  });

  it("busca dónde va cuando el mensaje todavía no se pintó", async () => {
    const { avisar } = await cargar();
    avisar("walletUnknown", "entrar", new Error("x"), ".aviso p");
    document.body.innerHTML = '<div class="aviso"><p>No pudimos entrar.</p></div>';
    await asentar();
    expect(codigo(document.querySelector(".aviso p"))).toBe("Código ENTRAR 99");
  });
});

describe("si el servicio no está, nadie nota nada", () => {
  it("sin conexión espera y sale al volver, diciendo que no había", async () => {
    const { avisar } = await cargar();
    enLinea = false;
    avisar("offline", "sellar", new TypeError("Failed to fetch"));
    expect(enviados).toEqual([]);
    enLinea = true;
    dispatchEvent(new Event("online"));
    expect(enviados.map((b) => JSON.parse(b))).toEqual([expect.objectContaining({ c: "RED-03", o: "0" })]);
  });

  it("si el pedido falla, vuelve a la cola y sale con el próximo", async () => {
    const { avisar } = await cargar();
    responder = async () => Promise.reject(new TypeError("Failed to fetch"));
    avisar("unknown", "sellar", new Error("x"));
    await asentar();
    responder = async () => ({ status: 204 });
    avisar("busy", "sellar", new Error("x"));
    expect(codigos()).toEqual(["SELLO-99", "SELLO-99", "RED-02"]);
  });

  it("el servicio de antes contesta 404: no insiste más en esa pestaña", async () => {
    const { avisar } = await cargar();
    responder = async () => ({ status: 404 });
    avisar("unknown", "sellar", new Error("x"));
    await asentar();
    avisar("busy", "sellar", new Error("x"));
    expect(codigos()).toEqual(["SELLO-99"]);
  });

  it("con el servicio en 500, sin almacenamiento o sin fetch, no lanza nunca", async () => {
    const { avisar } = await cargar();
    responder = async () => ({ status: 500 });
    expect(() => avisar("unknown", "sellar", new Error("x"))).not.toThrow();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("bloqueado"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("bloqueado"); });
    expect(() => avisar("busy", "sellar", new Error("x"))).not.toThrow();
    vi.stubGlobal("fetch", undefined);
    expect(() => avisar("wallet", "sellar", new Error("x"))).not.toThrow();
  });
});

describe("la causa fina", () => {
  it("el portero dice por qué, aunque la pantalla junte varias en una frase", async () => {
    const { avisar } = await cargar();
    const portero = (motivo: string) => Object.assign(new Error("x"), { name: "ErrorPortero", motivo, estado: 403 });
    avisar("porteroFondo", "sellar", portero("cupo-ip"));
    avisar("unknown", "sellar", portero("origen"));
    avisar("porteroFondo", "sellar", portero("fondo"));
    expect(codigos()).toEqual(["CUENTA-03", "CUENTA-05", "CUENTA-02"]);
  });

  it("en el celular, un error del código no se confunde con la red", async () => {
    const { avisar } = await cargar();
    avisar("cel-inesperado", "abrir", new TypeError("x is not a function"));
    avisar("cel-inesperado", "anotarse", new TypeError("Failed to fetch"));
    expect(codigos()).toEqual(["CEL-01", "CEL-07"]);
  });
});

describe("lo que bajan todas las páginas", () => {
  it("es solo la cola: lo demás se baja con import(), y con cargaOpcional para que su fallo no avise de nuevo", () => {
    const aviso = readFileSync("src/errores/aviso.ts", "utf8");
    expect([...aviso.matchAll(/^import .*from "([^"]+)"/gm)].map((m) => m[1])).toEqual(["../carga-opcional"]);
    expect(aviso).toContain('cargaOpcional(import("./avisar"))');
  });
});
