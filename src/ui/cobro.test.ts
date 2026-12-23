// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claveDeCobrar } from "../campana/cuenta-del-premio";
import { claveDeMemoria } from "../campana/memoria";
import { llaveDelCelular } from "../equipos/celular";
import { horaTexto } from "../campana/formato";
import { cifrarEquipo } from "../equipos/datos";
import { setLang } from "../i18n";

/**
 * Recibir mi premio (issue 584): antes de guardar dice de quién es el premio y a qué cuenta va, y con el sí la cuenta queda en su fila de
 * la sala con la llave que guardó su celular. Siempre hay algo para seguir. Con la sala y la sesión de mentira.
 */
const h = vi.hoisted(() => ({
  abrirSaldo: vi.fn(),
  permitir: vi.fn(),
  cerrarSesion: vi.fn(async () => undefined),
  mandar: vi.fn(async (_t: string): Promise<string | null> => "whatsapp"),
}));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: CUENTA, name: "Ana Rojas" }), cerrarSesion: h.cerrarSesion }));
vi.mock("./cuenta-lista-flujo", () => ({ permitirPasoDelPremio: h.permitir }));
vi.mock("./saldo", () => ({ abrirSaldo: h.abrirSaldo }));
vi.mock("./mandar", () => ({ mandarTexto: h.mandar }));
vi.mock("../sala/cliente", () => ({ servicioDeSala: () => "https://sala.example.org" }));

import { TEXTOS_DEL_COBRO, cobrarElPremio } from "./cobro";

const CUENTA = `G${"A".repeat(55)}`;
const SALA = "AbCd1234";
const pedidos: { url: string; cuerpo: unknown; senal: AbortSignal | null | undefined }[] = [];
let respuestas: (Response | null)[] = [];

const OTRA = `G${"B".repeat(55)}`;
const CLAVE = "C".repeat(22);
/** Lo que contesta la sala: el premio libre, y con la cuenta puesta. */
const premio = (x: object = {}): Response => new Response(JSON.stringify(x));
/** El nombre de quien ganó como lo guarda la sala, que este celular lee con la clave del enlace. */
const deAna = (): Promise<string> => cifrarEquipo(CLAVE, { nombre: "Ana Quispe", integrantes: [] });
/** El premio libre de Ana, con la clave en el enlace: lo de siempre. */
const libre = async (x: object = {}): Promise<Response> => premio({ d: await deAna(), ...x });
const conCuenta = (x: object = {}): Response => premio({ cuenta: CUENTA, letras: "KXRP", ...x });
const LISTO = "Listo. Quien organiza ya tiene tu cuenta para mandarte el premio. Tus letras son KXRP. Si te las pide, decíselas.";
const no = (error: string, status = 409): Response => new Response(JSON.stringify({ error }), { status });
const texto = (): string => document.querySelector(".dlg-cuerpo")?.textContent ?? "";
const tocar = async (clave: string): Promise<void> => {
  const b = await vi.waitFor(() => {
    const x = document.querySelector<HTMLButtonElement>(`button[data-cobro="${clave}"]`);
    expect(x, clave).not.toBeNull();
    return x as HTMLButtonElement;
  });
  b.click();
};

beforeEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  pedidos.length = 0;
  respuestas = [];
  setLang("es");
  history.replaceState(null, "", `/?red=oficial&premio=1&cobrar=${SALA}`);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    pedidos.push({ url, cuerpo: JSON.parse(String(init.body)), senal: init.signal });
    const r = respuestas.shift();
    if (!r) throw new Error("sin red");
    return r;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Recibir mi premio", () => {
  it("dice de quién es el premio, con el nombre con que se anotó, y a qué cuenta va, y recién con el sí la deja y abre sus dólares digitales", async () => {
    const llave = llaveDelCelular(SALA);
    respuestas = [premio({ d: await cifrarEquipo(CLAVE, { nombre: "Ana Quispe", integrantes: [] }) }), conCuenta()];
    history.replaceState(null, "", `/?red=oficial&premio=1&cobrar=${SALA}#cobrar=${CLAVE}`);
    const fin = cobrarElPremio(SALA, CUENTA, claveDeCobrar(location.hash));
    await vi.waitFor(() => expect(texto()).toBe("El premio de Ana Quispe va a tu cuenta GAAA…AAAA (Ana Rojas)."));
    // Hasta ahora solo se miró.
    expect(pedidos.map((p) => p.cuerpo)).toEqual([{ llave }]);
    await tocar("si");
    await fin;
    const pedido = new URL(pedidos[1]?.url ?? "");
    expect([pedido.origin, pedido.pathname]).toEqual(["https://sala.example.org", `/v1/sala/${SALA}/campana/cuenta`]);
    expect(pedidos[1]?.cuerpo).toEqual({ llave, cuenta: CUENTA });
    expect(document.querySelector(".dlg-card")).toBeNull();
    expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: LISTO });
    // Preparar mi cuenta es el paso de siempre, y una recarga no vuelve a empezar ni deja la clave en la dirección.
    expect(h.permitir).toHaveBeenLastCalledWith(null);
    expect(`${location.search}${location.hash}`).toBe("?red=oficial");
  });

  it("si en otra pestaña ya salieron de esa cuenta, no dice de quién es: solo el principio y el final de la dirección (#718)", async () => {
    llaveDelCelular(SALA);
    const { mirarSiLaCuentaYaSalio } = await import("./cuenta-tapada");
    mirarSiLaCuentaYaSalio(() => true);
    try {
      respuestas = [await libre()];
      const fin = cobrarElPremio(SALA, CUENTA, CLAVE);
      await vi.waitFor(() => expect(texto()).toBe("El premio de Ana Quispe va a tu cuenta GAAA…AAAA."));
      respuestas = [conCuenta()];
      await tocar("si");
      await fin;
    } finally {
      mirarSiLaCuentaYaSalio(() => false);
    }
  });

  it("sin poder decir de quién es el premio no ofrece guardarla con un toque: lo avisa, y se manda la dirección o se vuelve a empezar", async () => {
    llaveDelCelular(SALA);
    const vacio = await cifrarEquipo(CLAVE, { nombre: " ", integrantes: [] });
    // Sin la clave en el enlace, con el nombre roto o vacío, sin nombre en la fila y con otra cuenta ya guardada.
    for (const [clave, x] of [[null, { d: "x" }], [CLAVE, { d: "roto" }], [CLAVE, { d: vacio }], [CLAVE, {}], [null, { cuenta: OTRA, letras: "TDHG" }]] as const) {
      document.body.innerHTML = "";
      pedidos.length = 0;
      h.abrirSaldo.mockClear();
      respuestas = [premio(x)];
      const fin = cobrarElPremio(SALA, CUENTA, clave);
      await vi.waitFor(() => expect(texto()).toContain("No pudimos ver de quién es este premio y no guardamos tu cuenta."));
      expect(texto()).toContain("GAAA…AAAA (Ana Rojas)");
      expect([...document.querySelectorAll<HTMLElement>("button[data-cobro]")].map((b) => b.dataset.cobro)).toEqual(["mandar", "ver", "otra"]);
      await tocar("ver");
      await fin;
      // Solo se miró: no quedó ninguna cuenta.
      expect(pedidos.every((p) => !("cuenta" in (p.cuerpo as object)))).toBe(true);
      expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, {});
    }
    expect([claveDeCobrar(`#cobrar=${CLAVE}`), claveDeCobrar("#sortear"), claveDeCobrar("#cobrar=corta")]).toEqual([CLAVE, null, null]);
  });

  it("un nombre con llaves se dice tal cual, y dice quién lo da si este celular lo recuerda", async () => {
    llaveDelCelular(SALA);
    const recuerdo = { cuenta: "persona", fase: "sorteada", resultado: "gano", comprobante: null, guardado: Date.now(), premio: "40 dólares digitales de Casa Andina", premioDatos: { empresa: "Casa Andina", monto: "400000000" } };
    localStorage.setItem(claveDeMemoria(SALA), JSON.stringify(recuerdo));
    respuestas = [premio({ d: await cifrarEquipo(CLAVE, { nombre: "{cuenta} $& Ana", integrantes: [] }) })];
    void cobrarElPremio(SALA, CUENTA, CLAVE);
    await vi.waitFor(() => expect(texto()).toBe("El premio de {cuenta} $& Ana va a tu cuenta GAAA…AAAA (Ana Rojas).Lo da Casa Andina."));
  });

  it("si ya la había dejado no pregunta de nuevo: muestra sus letras, y puede usar otra", async () => {
    llaveDelCelular(SALA);
    respuestas = [conCuenta()];
    const fin = cobrarElPremio(SALA, CUENTA);
    await vi.waitFor(() => expect(texto()).toContain("Tus letras son KXRP."));
    expect(document.querySelector('button[data-cobro="si"]')).toBeNull();
    expect(document.querySelector('button[data-cobro="otra"]')?.textContent).toBe("Usar otra cuenta");
    await tocar("ver");
    await fin;
    expect(pedidos).toHaveLength(1);
    expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, {});
    expect(location.search).toBe("?red=oficial");
  });

  it("si ya hay otra guardada dice cuál, desde qué hora y con qué letras, sin decir quién la dejó, y la cambia recién con el sí", async () => {
    const llave = llaveDelCelular(SALA);
    const dejada = Date.UTC(2026, 11, 22, 1, 40);
    respuestas = [await libre({ cuenta: OTRA, letras: "TDHG", dejada }), conCuenta()];
    const fin = cobrarElPremio(SALA, CUENTA, CLAVE);
    const hora = horaTexto(dejada, Intl.DateTimeFormat().resolvedOptions().timeZone, "es");
    await vi.waitFor(() => expect(texto()).toContain(`Ya hay otra cuenta guardada: GBBB…BBBB. Está desde las ${hora} y sus letras son TDHG. ¿La cambiamos por esta?`));
    expect(texto()).not.toContain("habías");
    expect(document.querySelector('button[data-cobro="si"]')).toBeNull();
    expect(pedidos).toHaveLength(1);
    await tocar("cambiar");
    await fin;
    expect(pedidos[1]?.cuerpo).toEqual({ llave, cuenta: CUENTA });
    expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: LISTO });
  });

  it("con el premio ya saliendo no ofrece cambiarla: dice a dónde va, y lo que no es para esta cuenta se dice como aviso", async () => {
    llaveDelCelular(SALA);
    for (const [estado, dicho, mal] of [
      [{ estado: "apartado", destino: CUENTA }, TEXTOS_DEL_COBRO.es.sale, false],
      [{ estado: "mandado", destino: CUENTA }, TEXTOS_DEL_COBRO.es.salio, false],
      [{ estado: "apartado", destino: OTRA }, TEXTOS_DEL_COBRO.es["en-camino"], true],
      [{ cuenta: CUENTA, estado: "mandado", destino: OTRA }, TEXTOS_DEL_COBRO.es["salio-a-otra"], true],
      [{ estado: "mandado" }, TEXTOS_DEL_COBRO.es.anotado, true],
    ] as const) {
      h.abrirSaldo.mockClear();
      respuestas = [premio(estado)];
      await cobrarElPremio(SALA, CUENTA);
      expect(document.querySelector(".dlg-card")).toBeNull();
      expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, mal ? { dicho, dichoMal: true } : { dicho });
    }
    expect(TEXTOS_DEL_COBRO.es["salio-a-otra"]).toContain("ya no se puede cambiar");
    expect(TEXTOS_DEL_COBRO.en["salio-a-otra"]).toContain("can't be changed anymore");
  });

  it("un premio que se empezó a mandar puede no salir: no dice que ya salió ni que nunca más se cambia, y dice cómo seguir", () => {
    for (const clave of ["sale", "en-camino"] as const) {
      expect(TEXTOS_DEL_COBRO.es[clave]).not.toMatch(/ya mandó|ya no se puede/);
      expect(TEXTOS_DEL_COBRO.en[clave]).not.toMatch(/already sent|anymore/);
    }
    expect(TEXTOS_DEL_COBRO.es["en-camino"]).toContain("volvé a tocar Recibir mi premio");
    expect(TEXTOS_DEL_COBRO.en["en-camino"]).toContain("tap Get my prize again");
  });

  it("si se empezó a mandar mientras miraba la pregunta, vuelve a leer y dice a dónde va", async () => {
    llaveDelCelular(SALA);
    respuestas = [await libre(), no("en-camino"), premio({ estado: "apartado", destino: OTRA })];
    const fin = cobrarElPremio(SALA, CUENTA, CLAVE);
    await tocar("si");
    await fin;
    expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: TEXTOS_DEL_COBRO.es["en-camino"], dichoMal: true });
  });

  it("sin conexión ofrece Probar de nuevo, y la dirección sigue igual hasta que quede", async () => {
    llaveDelCelular(SALA);
    respuestas = [await libre(), null, conCuenta()];
    const fin = cobrarElPremio(SALA, CUENTA, CLAVE);
    await tocar("si");
    await vi.waitFor(() => expect(texto()).toBe(TEXTOS_DEL_COBRO.es.red));
    expect(new URLSearchParams(location.search).get("cobrar")).toBe(SALA);
    await tocar("probar");
    await fin;
    expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: LISTO });
    expect(pedidos).toHaveLength(3);
  });

  it("con muchos cambios seguidos dice que no quedó guardada y cuánto esperar, y puede probar de nuevo, mandar su dirección o seguir", async () => {
    llaveDelCelular(SALA);
    const espera = (s: number): Response => new Response(JSON.stringify({ error: "muchos-cambios" }), { status: 429, headers: { "Retry-After": String(s) } });
    respuestas = [await libre(), espera(40), espera(1_801), conCuenta()];
    const fin = cobrarElPremio(SALA, CUENTA, CLAVE);
    await tocar("si");
    await vi.waitFor(() => expect(texto()).toBe("Cambiaste de cuenta muchas veces seguidas y esta no quedó guardada. Esperá un minuto y tocá Probar de nuevo."));
    expect([...document.querySelectorAll<HTMLElement>("button[data-cobro]")].map((b) => b.dataset.cobro)).toEqual(["probar", "mandar", "ver"]);
    await tocar("probar");
    await vi.waitFor(() => expect(texto()).toContain("Esperá 31 minutos y tocá Probar de nuevo."));
    await tocar("probar");
    await fin;
    expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: LISTO });
  });

  it("si la sala no contesta no queda encerrada: puede mandar su dirección o ver sus dólares digitales, y Recibir mi premio sigue a mano", async () => {
    llaveDelCelular(SALA);
    respuestas = [new Response("no", { status: 404 }), new Response("caída", { status: 502 })];
    const fin = cobrarElPremio(SALA, CUENTA);
    await tocar("probar");
    await vi.waitFor(() => expect(pedidos).toHaveLength(2));
    await tocar("mandar");
    expect(h.mandar.mock.calls[0]?.[0]).toContain(CUENTA);
    expect(h.abrirSaldo).not.toHaveBeenCalled();
    await tocar("ver");
    await fin;
    expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, {});
    expect(document.querySelector('[data-cobro="oferta"]')).not.toBeNull();
    // Una recarga la retoma: su cuenta todavía no quedó.
    expect(new URLSearchParams(location.search).get("cobrar")).toBe(SALA);
  });

  it("si la sala tarda lo dice, y al contestar sigue sola", async () => {
    llaveDelCelular(SALA);
    let contestar: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", () => new Promise<Response>((r) => (contestar = r)));
    const p = await libre();
    void cobrarElPremio(SALA, CUENTA, CLAVE);
    await vi.waitFor(() => expect(texto()).toBe("Un momento."), { timeout: 10_000 });
    contestar(p);
    await vi.waitFor(() => expect(document.querySelector('button[data-cobro="si"]')).not.toBeNull());
    expect(document.querySelectorAll(".dlg-card")).toHaveLength(1);
    expect(document.querySelector('[data-cobro="oferta"]')).toBeNull();
  });

  it("si cierra la pregunta no se queda sin camino: abajo queda Recibir mi premio, que vuelve a empezar", async () => {
    llaveDelCelular(SALA);
    respuestas = [await libre(), await libre(), conCuenta()];
    const fin = cobrarElPremio(SALA, CUENTA, CLAVE);
    await vi.waitFor(() => expect(document.querySelector('button[data-cobro="si"]')).not.toBeNull());
    document.querySelector<HTMLButtonElement>('[data-dlg="x"]')?.click();
    await fin;
    expect(pedidos).toHaveLength(1);
    const oferta = document.querySelector<HTMLElement>('[data-cobro="oferta"]');
    expect(oferta?.textContent).toContain("Tu premio todavía no tiene dónde llegar.");
    oferta?.querySelector("button")?.click();
    expect(document.querySelector('[data-cobro="oferta"]')).toBeNull();
    await tocar("si");
    await vi.waitFor(() => expect(h.abrirSaldo).toHaveBeenCalled());
  });

  it("desde otro navegador, o con la sala apagada, lo dice de entrada sin preguntar nada, y manda la dirección en un toque", async () => {
    for (const conLlave of [false, true]) {
      history.replaceState(null, "", `/?red=oficial&premio=1&cobrar=${SALA}`);
      h.abrirSaldo.mockClear();
      if (conLlave) llaveDelCelular(SALA);
      respuestas = [no("apagada", 503)];
      const fin = cobrarElPremio(SALA, CUENTA);
      await vi.waitFor(() => expect(texto()).toBe(TEXTOS_DEL_COBRO.es["no-llega"].replace("{cuenta}", "GAAA…AAAA (Ana Rojas)")));
      expect(document.querySelector('button[data-cobro="si"]')).toBeNull();
      // Si no se pudo mandar ni copiar, la dirección entera queda a la vista.
      h.mandar.mockResolvedValueOnce(null);
      await tocar("mandar");
      await vi.waitFor(() => expect(texto()).toContain(CUENTA));
      await tocar("ver");
      await fin;
      expect(pedidos).toHaveLength(conLlave ? 1 : 0);
      expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, {});
      expect(location.search).toBe("?red=oficial");
    }
  });

  it("desde otro navegador y con la cuenta de otra persona, Usar otra cuenta está a mano y la dirección sigue igual", async () => {
    void cobrarElPremio(SALA, CUENTA);
    await tocar("otra");
    await vi.waitFor(() => expect(h.cerrarSesion).toHaveBeenCalledWith({ paraCambiar: true }));
    expect(new URLSearchParams(location.search).get("cobrar")).toBe(SALA);
    expect(h.abrirSaldo).not.toHaveBeenCalled();
  });

  it("en un navegador sin AbortSignal.timeout (Safari anterior al 16) la cuenta queda igual", async () => {
    const deSiempre = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");
    Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true, writable: true });
    try {
      const llave = llaveDelCelular(SALA);
      respuestas = [await libre(), conCuenta()];
      void cobrarElPremio(SALA, CUENTA, CLAVE);
      await tocar("si");
      await vi.waitFor(() => expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: LISTO }));
      expect(pedidos.map((p) => p.cuerpo)).toEqual([{ llave }, { llave, cuenta: CUENTA }]);
      // Y el pedido sigue teniendo su plazo.
      expect(pedidos[1]?.senal?.aborted).toBe(false);
    } finally {
      if (deSiempre) Object.defineProperty(AbortSignal, "timeout", deSiempre);
      else Reflect.deleteProperty(AbortSignal, "timeout");
    }
  });

  it("Usar otra cuenta cierra la sesión sin dejar nada", async () => {
    const llave = llaveDelCelular(SALA);
    respuestas = [await libre()];
    void cobrarElPremio(SALA, CUENTA, CLAVE);
    await tocar("otra");
    await vi.waitFor(() => expect(h.cerrarSesion).toHaveBeenCalledWith({ paraCambiar: true }));
    expect(pedidos.map((p) => p.cuerpo)).toEqual([{ llave }]);
    expect(new URLSearchParams(location.search).get("cobrar")).toBe(SALA);
  });

  it("los dos idiomas traen los mismos textos, con las mismas marcas", () => {
    expect(Object.keys(TEXTOS_DEL_COBRO.en).sort()).toEqual(Object.keys(TEXTOS_DEL_COBRO.es).sort());
    const marcas = (s: string): string[] => (s.match(/\{[a-z]+\}/g) ?? []).sort();
    for (const [clave, t] of Object.entries(TEXTOS_DEL_COBRO.en) as [keyof typeof TEXTOS_DEL_COBRO.en, string][]) {
      expect(t).toMatch(/^[\x20-\x7e]+$/);
      expect(marcas(t), clave).toEqual(marcas(TEXTOS_DEL_COBRO.es[clave]));
    }
  });
});
