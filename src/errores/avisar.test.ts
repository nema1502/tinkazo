/** @vitest-environment jsdom */
// Cuándo sale un aviso, cuántas veces y qué pasa si el servicio no está (issue 525).
import { readFileSync } from "node:fs";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("en qué paso estaba el celular de quien sigue el sorteo", () => {
  it("el juego, lo que salió, o ninguno de los dos", async () => {
    document.head.innerHTML = '<meta name="version" content="abc1234 vivo">';
    const { avisar } = await cargar("https://tinkazo.app/v/Abcd1234");
    const pasos = [
      '<main id="vivo"><div class="jv-cuerpo" data-cara="espera"></div></main><div id="stadium" style="display:none"></div>',
      '<main id="vivo"><div class="jv-cuerpo" data-cara="espera"></div></main><div id="stadium" style="display:block"></div>',
      '<main id="vivo"><div class="jv-cuerpo" data-cara="salio"></div></main><div id="stadium" style="display:none"></div>',
    ];
    pasos.forEach((html, i) => {
      document.body.innerHTML = html;
      avisar((["SITIO-01", "SITIO-02", "SITIO-03"] as const)[i] ?? "SITIO-01", "", new Error("x"));
    });
    expect(enviados.map((b) => (JSON.parse(b) as { s: string }).s)).toEqual(["otro", "show", "resultado"]);
  });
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

describe("un error que no para no traba la página", () => {
  const ruidoso = (i: number, mensaje = "x") => Object.assign(new TypeError(mensaje), { stack: `TypeError: ${mensaje}\n    at f (https://tinkazo.app/assets/race-Ab12Cd34.js:1:5)`, i });

  it("el mismo, sesenta veces por segundo, se arma una sola vez", async () => {
    const { avisar } = await cargar();
    const caro = vi.spyOn(performance, "getEntriesByType");
    for (let i = 0; i < 3000; i++) avisar("SITIO-01", "", ruidoso(i));
    expect(codigos()).toEqual(["SITIO-01"]);
    expect(caro).toHaveBeenCalledTimes(1);
  });

  it("si cada vez es distinto hay un tope que no se pasa, y el ruido no tapa a otro código", async () => {
    const { avisar } = await cargar();
    const caro = vi.spyOn(performance, "getEntriesByType");
    for (let i = 0; i < 3000; i++) avisar("SITIO-01", "", ruidoso(i, `cuadro ${i}`));
    expect(caro.mock.calls.length).toBeLessThanOrEqual(8);
    avisar("compraFalloConPago", "pagar", new Error("x"));
    expect(codigos()).toContain("PAGO-02");
  });

  it("repetido, el código sigue saliendo junto al mensaje", async () => {
    const { avisar } = await cargar();
    for (let i = 0; i < 20; i++) {
      document.body.innerHTML = "<p>No pudimos.</p>";
      avisar("rpcDown", "sellar", new Error("x"), document.querySelector("p"));
    }
    expect(document.querySelector("p")?.getAttribute("data-codigo-de-error")).toBe("Código RED 01");
    expect(codigos()).toEqual(["RED-01"]);
  });

  it("con la dirección bloqueada, repetirse no la vuelve a pedir", async () => {
    const { avisar } = await cargar();
    responder = async () => Promise.reject(new TypeError("Failed to fetch"));
    for (let i = 0; i < 50; i++) {
      avisar("SITIO-01", "", ruidoso(i));
      await Promise.resolve();
    }
    await asentar();
    for (let i = 0; i < 50; i++) avisar("SITIO-01", "", ruidoso(i));
    expect(enviados).toHaveLength(1);
    // Queda en la cola, y sale una sola vez al volver la conexión.
    responder = async () => ({ status: 204 });
    dispatchEvent(new Event("online"));
    dispatchEvent(new Event("online"));
    expect(codigos()).toEqual(["SITIO-01", "SITIO-01"]);
  });
});

describe("lo ajeno no gasta los intentos de lo nuestro", () => {
  const nuestro = () => Object.assign(new TypeError("nuestro"), { stack: "TypeError: nuestro\n    at f (https://tinkazo.app/assets/race-Ab12Cd34.js:1:5)" });
  const deExtension = (i: number) => Object.assign(new TypeError(`ajeno ${i} en https://tinkazo.app/`), { stack: `TypeError: ajeno ${i} en https://tinkazo.app/\n    at f (chrome-extension://abcdefghijklmnop/a.js:${i}:5)` });

  it("una extensión que lanza errores distintos sin parar no tapa uno nuestro del mismo código", async () => {
    const { avisar } = await cargar();
    const caro = vi.spyOn(performance, "getEntriesByType");
    for (let i = 0; i < 3000; i++) avisar("SITIO-01", "", deExtension(i));
    expect(enviados).toEqual([]);
    // Ni siquiera se miran los guiones cargados.
    expect(caro).not.toHaveBeenCalled();
    avisar("SITIO-01", "", nuestro());
    expect(codigos()).toEqual(["SITIO-01"]);
  });

  it("los rechazos sin traza, que no se sabe de quién son, tienen su propio tope", async () => {
    const { avisar } = await cargar();
    for (let i = 0; i < 3000; i++) avisar("SITIO-02", "", `texto suelto ${i}`);
    expect(codigos()).toEqual(["SITIO-02"]);
    document.head.insertAdjacentHTML("beforeend", '<link rel="modulepreload" href="https://tinkazo.app/assets/race-Ab12Cd34.js">');
    avisar("SITIO-02", "", nuestro());
    expect(enviados.map((b) => (JSON.parse(b) as { u?: string }).u)).toEqual([undefined, "race-Ab12Cd34.js:1:5"]);
  });
});

describe("con el almacenamiento del navegador lleno", () => {
  const lleno = (hasta = 0) => {
    const escribir = Storage.prototype.setItem;
    return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (v.length > hasta) throw new DOMException("x", "QuotaExceededError");
      escribir.call(this, k, v);
    });
  };

  it("cada aviso sale una vez, también el que esperaba la conexión desde antes de llenarse", async () => {
    const { avisar } = await cargar();
    enLinea = false;
    avisar("offline", "sellar", new TypeError("Failed to fetch"));
    lleno();
    enLinea = true;
    dispatchEvent(new Event("online"));
    await asentar();
    avisar("busy", "sellar", new Error("x"));
    avisar("unknown", "sellar", new Error("x"));
    avisar("busy", "sellar", new Error("y"));
    expect(codigos()).toEqual(["RED-03", "RED-02", "SELLO-99"]);
  });

  it("al recargar no queda una cola vieja, y si entra algo, lo ya avisado se recuerda", async () => {
    const { avisar } = await cargar();
    enLinea = false;
    avisar("offline", "sellar", new TypeError("Failed to fetch"));
    lleno(60);
    avisar("busy", "sellar", new Error("x"));
    enLinea = true;
    dispatchEvent(new Event("online"));
    await asentar();
    const antes = codigos();
    expect(antes).toEqual(["RED-03", "RED-02"]);
    const otra = await cargar();
    otra.avisar("busy", "sellar", new Error("x"));
    expect(codigos()).toEqual(antes);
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

  it("también quien prueba el sitio con la marca que lo saca del conteo", async () => {
    localStorage.setItem("tinkazo.nocontar", "1");
    try {
      const { avisar } = await cargar();
      expect((await import("../contar")).puedeContar(location, navigator)).toBe(false);
      avisar("unknown", "sellar", new Error("x"));
      expect(enviados).toHaveLength(1);
    } finally {
      localStorage.removeItem("tinkazo.nocontar");
    }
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

describe("los mensajes que la pantalla ya sacó se sueltan solos", () => {
  it("ni el elemento ni quien lo miraba quedan en la memoria", async () => {
    setFlagsFromString("--expose-gc");
    const juntarBasura = runInNewContext("gc") as () => void;
    const { avisar } = await cargar("http://localhost:5173/");
    const sacados: WeakRef<Element>[] = [];
    const uno = () => {
      const p = document.createElement("p");
      p.textContent = "No pudimos.";
      document.body.append(p);
      avisar("rpcDown", "sellar", new Error("x"), p);
      expect(p.hasAttribute("data-codigo-de-error")).toBe(true);
      p.remove();
      sacados.push(new WeakRef(p));
    };
    for (let i = 0; i < 20; i++) uno();
    for (let i = 0; i < 10 && sacados.some((r) => r.deref()); i++) {
      await asentar();
      juntarBasura();
    }
    expect(sacados.filter((r) => r.deref())).toHaveLength(0);
  });
});

describe("si el servicio contesta que no pudo", () => {
  const MINUTO = 60_000;
  const contesta = (status: number) => (responder = async () => ({ status }));
  beforeEach(() => void vi.useFakeTimers());

  it("con un 500, un aviso sale otra vez solo, y una sola", async () => {
    const { avisar } = await cargar();
    contesta(500);
    avisar("grabNoCoincide", "resultado");
    await vi.advanceTimersByTimeAsync(0);
    expect(codigos()).toEqual(["SELLO-01"]);
    await vi.advanceTimersByTimeAsync(10 * MINUTO);
    expect(codigos()).toEqual(["SELLO-01", "SELLO-01"]);
    dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(10 * MINUTO);
    expect(enviados).toHaveLength(2);
  });

  it("otro error enseguida no le gasta ese intento, y si la página se recarga sale ahí", async () => {
    const { avisar } = await cargar();
    contesta(503);
    avisar("grabNoCoincide", "resultado");
    await vi.advanceTimersByTimeAsync(0);
    avisar("rpcDown", "sellar", new Error("x"));
    await vi.advanceTimersByTimeAsync(0);
    expect(codigos()).toEqual(["SELLO-01", "RED-01"]);
    contesta(204);
    const otra = await cargar();
    otra.avisar("busy", "sellar", new Error("x"));
    expect(codigos().slice(2).sort()).toEqual(["RED-01", "RED-02", "SELLO-01"]);
    // La de antes, si vuelve de atrás, ve que ya salieron.
    dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    await vi.advanceTimersByTimeAsync(10 * MINUTO);
    expect(enviados).toHaveLength(5);
  });

  it("si en el segundo intento se corta la red, no se pierde y sigue siendo el último", async () => {
    const { avisar } = await cargar();
    contesta(500);
    avisar("grabNoCoincide", "resultado");
    await vi.advanceTimersByTimeAsync(0);
    responder = async () => Promise.reject(new TypeError("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(MINUTO);
    contesta(500);
    dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(10 * MINUTO);
    expect(enviados).toHaveLength(3);
  });

  it.each([429, 400, 413])("con un %i no insiste, y lo urgente sale si vuelve a pasar", async (status) => {
    const { avisar } = await cargar();
    contesta(status);
    avisar("grabNoCoincide", "resultado");
    avisar("rpcDown", "sellar", new Error("x"));
    await vi.advanceTimersByTimeAsync(10 * MINUTO);
    expect(codigos()).toEqual(["SELLO-01", "RED-01"]);
    contesta(204);
    avisar("grabNoCoincide", "resultado");
    avisar("rpcDown", "sellar", new Error("x"));
    expect(codigos().slice(2)).toEqual(["SELLO-01"]);
    await vi.advanceTimersByTimeAsync(10 * MINUTO);
    avisar("grabNoCoincide", "resultado");
    expect(enviados).toHaveLength(3);
  });

  it("también después de recargar, y en seguida", async () => {
    const { avisar } = await cargar();
    contesta(429);
    avisar("grabNoCoincide", "resultado");
    await vi.advanceTimersByTimeAsync(0);
    const otra = await cargar();
    otra.avisar("grabNoCoincide", "resultado");
    expect(enviados).toHaveLength(2);
  });

  it.each([429, 500])("un error urgente que no para, con un %i, no llena al servicio de pedidos", async (status) => {
    const { avisar } = await cargar();
    contesta(status);
    for (let i = 0; i < 600; i++) {
      avisar("grabNoCoincide", "resultado");
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(enviados).toHaveLength(1);
    for (let i = 0; i < 600; i++) {
      avisar("grabNoCoincide", "resultado");
      await vi.advanceTimersByTimeAsync(MINUTO);
    }
    expect(enviados.length).toBeLessThanOrEqual(16);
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
