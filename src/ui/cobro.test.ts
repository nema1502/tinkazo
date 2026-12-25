// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claveDeCobrar } from "../campana/cuenta-del-premio";
import { dejarLaDeQuienVolvio, quedaSuCuenta } from "../campana/celular-prestado";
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
  /** El token de la sesión del proveedor, o `undefined` si la cuenta no es de las que lo dan. */
  sesion: undefined as string | null | undefined,
  /** Quién está adentro ahora. Sin nadie, `null`. */
  adentro: undefined as string | null | undefined,
  /** El momento del sorteo, y quién quiere saber cuándo se toca Sellar. */
  momento: false,
  alTocar: new Set<() => void>(),
}));
vi.mock("./linea-fuera-del-sorteo", () => ({
  MIRAR_MS: 20,
  enElMomento: () => h.momento,
  alTocarSellar: (f: () => void) => {
    h.alTocar.add(f);
    return () => void h.alTocar.delete(f);
  },
}));
vi.mock("../stellar/wallet-lite", async (orig) => ({
  ...(await orig<typeof import("../stellar/wallet-lite")>()),
  activeWallet: () => (h.sesion === undefined ? null : { tokenDeSesion: async () => h.sesion }),
}));
vi.mock("./wallet-ui", () => ({ currentSession: () => (h.adentro === null ? null : { address: h.adentro ?? CUENTA, name: "Ana Rojas" }), cerrarSesion: h.cerrarSesion }));
vi.mock("./cuenta-lista-flujo", () => ({ permitirPasoDelPremio: h.permitir }));
vi.mock("./saldo", () => ({ abrirSaldo: h.abrirSaldo }));
vi.mock("./mandar", () => ({ mandarTexto: h.mandar }));
vi.mock("../sala/cliente", () => ({ servicioDeSala: () => "https://sala.example.org" }));

import { MIRAR_EL_CODIGO_MS, TEXTOS_DEL_COBRO, cobrarElPremio } from "./cobro";
import { guardarLosQueEsperan, losQueEsperanA } from "./premio-esperando-guardado";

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
  h.sesion = undefined;
  h.adentro = undefined;
  h.momento = false;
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
  // Una ventana con el código que queda abierta sigue mirando si ya lo escribieron, y le sacaría la respuesta a la prueba que sigue.
  for (const x of document.querySelectorAll<HTMLButtonElement>('[data-dlg="x"]')) x.click();
  // La línea que queda abajo también: fuera de la página deja de mirar.
  document.body.innerHTML = "";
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

  describe("con la sesión con que entró, donde la sala sabe de quién es el premio (issue 848)", () => {
    const SESION = "aaa.bbb.ccc";
    beforeEach(() => {
      h.sesion = SESION;
    });

    it("la guarda sola, sin preguntar si es suya, sin la llave del celular ni la clave del evento en la dirección", async () => {
      guardarLosQueEsperan(CUENTA, [{ sala: SALA, empresa: "Casa Andina", hasta: Date.now() + 60_000 }]);
      respuestas = [premio({ cuenta: CUENTA })];
      await cobrarElPremio(SALA, CUENTA, null);
      expect(document.querySelector(".dlg-card")).toBeNull();
      expect(pedidos.map((p) => p.cuerpo)).toEqual([{ sesion: SESION, cuenta: CUENTA }]);
      expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: TEXTOS_DEL_COBRO.es.ok });
      expect(location.search).toBe("?red=oficial");
      // La página de entrada deja de ofrecérselo.
      expect(losQueEsperanA(CUENTA, Date.now())).toEqual([]);
    });

    it("con otro correo no queda nada guardado y dice con cuál entrar, tapado, con el botón para entrar con esa", async () => {
      const llave = llaveDelCelular(SALA);
      const contesta = (x: object): Response => new Response(JSON.stringify({ error: "otro-correo", ...x }), { status: 409 });
      for (const [x, dice] of [
        [{ con: "n...@example.org" }, "Entrá con la cuenta con la que te anotaste, n...@example.org."],
        [{}, "Entrá con la cuenta con la que te anotaste."],
      ] as const) {
        document.body.innerHTML = "";
        pedidos.length = 0;
        h.cerrarSesion.mockClear();
        respuestas = [contesta(x)];
        void cobrarElPremio(SALA, CUENTA, CLAVE);
        await vi.waitFor(() => expect(texto()).toBe(dice));
        expect([...document.querySelectorAll<HTMLElement>("button[data-cobro]")].map((b) => b.textContent)).toEqual(["Entrar con esa cuenta"]);
        await tocar("esa");
        await vi.waitFor(() => expect(h.cerrarSesion).toHaveBeenCalledWith({ paraCambiar: true }));
        expect(pedidos.map((p) => p.cuerpo)).toEqual([{ sesion: SESION, cuenta: CUENTA, celular: llave }]);
        expect(h.abrirSaldo).not.toHaveBeenCalled();
        // La recarga vuelve a este mismo premio.
        expect(new URLSearchParams(location.search).get("cobrar")).toBe(SALA);
      }
    });

    it("si cierra esa ventana, Recibir mi premio queda a mano", async () => {
      respuestas = [no("otro-correo")];
      const fin = cobrarElPremio(SALA, CUENTA);
      await vi.waitFor(() => expect(texto()).not.toBe(""));
      document.querySelector<HTMLButtonElement>('[data-dlg="x"]')?.click();
      await fin;
      expect(document.querySelector('[data-cobro="oferta"]')).not.toBeNull();
    });

    it("si ya se lo están mandando lee de nuevo y dice a dónde va", async () => {
      respuestas = [no("en-camino"), premio({ estado: "apartado", destino: CUENTA })];
      await cobrarElPremio(SALA, CUENTA);
      expect(pedidos.map((p) => p.cuerpo)).toEqual([{ sesion: SESION, cuenta: CUENTA }, { sesion: SESION }]);
      expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: TEXTOS_DEL_COBRO.es.sale });
    });

    it("a quien ya cobró, cuando la sala olvidó a qué cuenta fue, le dice que salió, sin tono de error ni pedirle un código que no ve", async () => {
      respuestas = [no("en-camino"), premio({ estado: "mandado", salio: true })];
      await cobrarElPremio(SALA, CUENTA);
      expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: "Tu premio ya se mandó. Si no lo ves en esta cuenta, lo recibiste en otra." });
      expect(location.search).toBe("?red=oficial");
    });

    it("si no se pudo comprobar su sesión sigue por el celular donde se anotó, y solo si tampoco alcanza ofrece probar de nuevo", async () => {
      const llave = llaveDelCelular(SALA);
      for (const [motivo, estado] of [["pollar", 502], ["sesion", 401], ["rechazos", 429], ["cupo-conexion", 429]] as const) {
        document.body.innerHTML = "";
        pedidos.length = 0;
        h.abrirSaldo.mockClear();
        respuestas = [no(motivo, estado), await libre(), conCuenta()];
        const fin = cobrarElPremio(SALA, CUENTA, CLAVE);
        await tocar("si");
        await fin;
        expect(pedidos.slice(1).map((p) => p.cuerpo), motivo).toEqual([{ llave }, { llave, cuenta: CUENTA }]);
        expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: LISTO });
      }
      // Sin la llave de ningún celular tampoco queda sin camino.
      document.body.innerHTML = "";
      localStorage.clear();
      respuestas = [no("pollar", 502)];
      void cobrarElPremio(SALA, CUENTA);
      await vi.waitFor(() => expect(texto()).toBe(TEXTOS_DEL_COBRO.es.sinCorreo));
    });

    it("con una billetera de afuera, y con dueña anotada, dice que se entra con Google y no que la cuenta es de otra persona", async () => {
      h.sesion = undefined;
      llaveDelCelular(SALA);
      respuestas = [await libre(), new Response(JSON.stringify({ error: "otro-correo", con: "n...@example.org" }), { status: 409 })];
      void cobrarElPremio(SALA, CUENTA, CLAVE);
      await tocar("si");
      await vi.waitFor(() => expect(texto()).toBe("Este premio se recibe entrando con Google. Usá la cuenta con la que te anotaste, n...@example.org."));
      await tocar("esa");
      await vi.waitFor(() => expect(h.cerrarSesion).toHaveBeenCalledWith({ paraCambiar: true }));
    });

    it("en el celular de otra persona, donde alguien volvió a lo suyo, queda anotado que abrió su cuenta ahí", async () => {
      respuestas = [premio({ cuenta: CUENTA })];
      await cobrarElPremio(SALA, CUENTA);
      expect(quedaSuCuenta(localStorage, SALA)).toBe(false);
      dejarLaDeQuienVolvio(localStorage, SALA, "L".repeat(22));
      respuestas = [premio({ cuenta: CUENTA })];
      await cobrarElPremio(SALA, CUENTA);
      expect(quedaSuCuenta(localStorage, SALA)).toBe(true);
    });

    it("si falta que vean su código lo muestra con quién tiene que verlo, y el premio sigue esperando", async () => {
      guardarLosQueEsperan(CUENTA, [{ sala: SALA, empresa: "Chocolates Sur", hasta: Date.now() + 60_000 }]);
      respuestas = [premio({ cuenta: CUENTA, codigo: "0427", empresa: "Chocolates Sur" })];
      const fin = cobrarElPremio(SALA, CUENTA);
      await vi.waitFor(() => expect(texto()).toContain("Tu cuenta quedó guardada. Mostrale o decile este código a Chocolates Sur y te manda el premio."));
      const codigo = document.querySelector(".cobro-codigo");
      expect(codigo?.textContent).toBe("0427");
      expect(codigo?.getAttribute("aria-label")).toBe("0 4 2 7");
      expect(document.querySelector(".dlg-card")?.getAttribute("aria-describedby")).toContain(codigo?.id);
      expect(losQueEsperanA(CUENTA, Date.now())).toEqual([expect.objectContaining({ sala: SALA, falta: "codigo" })]);
      // Hasta que toca, una recarga lo vuelve a mostrar.
      expect(location.search).toContain(`cobrar=${SALA}`);
      // Ningún botón tiene el foco: Enter no saca el código de la pantalla.
      expect(document.activeElement).toBe(document.querySelector(".dlg-card"));
      expect(document.querySelector(".dlg-pie .primary")).toBeNull();
      await tocar("ver");
      await fin;
      expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, {});
      expect(losQueEsperanA(CUENTA, Date.now())).toHaveLength(1);
    });

    it("cerrar el código, o ir a ver sus dólares digitales, no lo pierde: queda a mano Ver mi código, y una recarga lo vuelve a mostrar", async () => {
      const oferta = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[data-cobro="oferta"]')];
      const conCodigo = (): Response => premio({ cuenta: CUENTA, codigo: "0427", empresa: "Chocolates Sur" });
      respuestas = [conCodigo()];
      let fin = cobrarElPremio(SALA, CUENTA);
      for (const cierra of ["x", "ver", "x"]) {
        await vi.waitFor(() => expect(document.querySelector(".cobro-codigo")?.textContent).toBe("0427"));
        if (cierra === "x") document.querySelector<HTMLButtonElement>('[data-dlg="x"]')?.click();
        else await tocar("ver");
        await fin;
        expect(document.querySelector(".cobro-codigo")).toBeNull();
        expect(oferta().map((o) => o.textContent)).toEqual(["Falta que Chocolates Sur vea tu código.Ver mi código"]);
        expect(location.search).toContain(`cobrar=${SALA}`);
        respuestas = [conCodigo()];
        fin = Promise.resolve();
        oferta()[0]?.querySelector("button")?.click();
        expect(oferta()).toEqual([]);
      }
      // La última queda abierta: se espera a que esté para que el final de la prueba la cierre, y no siga preguntando en la que viene.
      await vi.waitFor(() => expect(document.querySelector(".cobro-codigo")).not.toBeNull());
    });

    /** Con su código ya mostrado y la ventana cerrada: queda la línea. */
    const conLaLinea = async (): Promise<HTMLElement> => {
      respuestas = [premio({ cuenta: CUENTA, codigo: "0427", empresa: "Chocolates Sur" })];
      const fin = cobrarElPremio(SALA, CUENTA);
      await vi.waitFor(() => expect(document.querySelector(".cobro-codigo")).not.toBeNull());
      document.querySelector<HTMLButtonElement>('[data-dlg="x"]')?.click();
      await fin;
      return document.querySelector<HTMLElement>('[data-cobro="oferta"]') as HTMLElement;
    };

    it("en el momento del sorteo la línea no está desde el toque de Sellar, su botón no abre nada, y vuelve sola al terminar", async () => {
      const linea = await conLaLinea();
      expect(linea.hidden).toBe(false);
      h.momento = true;
      for (const f of h.alTocar) f();
      expect(linea.hidden).toBe(true);
      linea.querySelector("button")?.click();
      expect(document.querySelector(".dlg-card")).toBeNull();
      expect(linea.isConnected).toBe(true);
      h.momento = false;
      await vi.waitFor(() => expect(linea.hidden).toBe(false));
      expect(linea.textContent).toBe("Falta que Chocolates Sur vea tu código.Ver mi código");
      // Una que nace en ese momento tampoco se ve.
      linea.querySelector("button")?.click();
      expect(h.alTocar.size).toBe(0);
      h.momento = true;
      expect((await conLaLinea()).hidden).toBe(true);
    });

    it("escondida no se ve aunque sea un aviso, y sobre una ventana abierta tampoco: taparía el título y la X", () => {
      const css = readFileSync("src/ui/cobro.css", "utf8");
      expect(css).toContain(".wallet-notice[data-cobro][hidden] { display: none; }");
      expect(css).toContain("body:has(.modal-back) .wallet-notice[data-cobro] { display: none; }");
    });

    it("con la ventana cerrada la línea también se entera de que ya lo vieron, y su botón dice cómo va el premio", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
      try {
        guardarLosQueEsperan(CUENTA, [{ sala: SALA, empresa: "Chocolates Sur", hasta: Date.now() + 3_600_000 }]);
        const linea = await conLaLinea();
        respuestas = [premio({ cuenta: CUENTA, codigo: "0427", empresa: "Chocolates Sur" }), premio({ cuenta: CUENTA, estado: "mandado", destino: CUENTA })];
        await vi.advanceTimersByTimeAsync(MIRAR_EL_CODIGO_MS);
        expect(linea.textContent).toBe("Falta que Chocolates Sur vea tu código.Ver mi código");
        await vi.advanceTimersByTimeAsync(MIRAR_EL_CODIGO_MS);
        expect(linea.textContent).toBe("Listo, Chocolates Sur ya vio tu código.Ver mis dólares digitales");
        expect(losQueEsperanA(CUENTA, Date.now())).toEqual([]);
        // Ya lo sabe: no pregunta más.
        await vi.advanceTimersByTimeAsync(4 * MIRAR_EL_CODIGO_MS);
        expect(pedidos).toHaveLength(3);
        linea.querySelector("button")?.click();
        await vi.waitFor(() => expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: TEXTOS_DEL_COBRO.es.salio }));
        expect(document.querySelector('[data-cobro="oferta"]')).toBeNull();
        expect(location.search).toBe("?red=oficial");
      } finally {
        vi.useRealTimers();
      }
    });

    it("preparar la cuenta, que es lo que sigue en una nueva, no se lleva la línea: al cerrar ese paso vuelve a su código", async () => {
      const { abrirCuentaLista } = await import("./cuenta-lista");
      const oferta = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-cobro="oferta"]');
      respuestas = [premio({ cuenta: CUENTA, codigo: "0427", empresa: "Chocolates Sur" })];
      const fin = cobrarElPremio(SALA, CUENTA);
      await tocar("ver");
      await fin;
      // Un aviso cualquiera de la página, que ese paso sí saca.
      document.body.append(Object.assign(document.createElement("div"), { className: "wallet-notice", id: "otro-aviso" }));
      const nueva = { activacion: "falta", proteccion: "falta", correoConfirmado: false, tieneLlaves: false, unicoNavegador: true, correoDeLaCuenta: null } as const;
      const nada = async (): Promise<undefined> => undefined;
      const si = async (): Promise<boolean> => true;
      const paso = abrirCuentaLista(
        {
          estadoOficial: async () => ({ ...nueva }), activarCuenta: async () => "activada", alCambiarLaCuenta: () => () => undefined, sesionViva: () => true,
          confirmarAparatoConDesbloqueo: si, mandarCodigoParaEsteAparato: nada, confirmarCodigoParaEsteAparato: si, protegerConPasskey: si, mandarCodigoDeProteccion: nada, confirmarCodigoDeProteccion: si,
        },
        { cerrarSesion: nada, pasarAPrueba: () => false, puedePasarAPrueba: () => true, entrarDeNuevo: () => undefined },
        { para: "entrada", correo: "ana@example.org", celular: true, inicial: nueva, direccion: CUENTA },
      );
      expect(document.querySelector(".cuenta-lista")).not.toBeNull();
      expect(document.getElementById("otro-aviso")).toBeNull();
      // Tapada por el paso, y sin que se la pueda tocar desde atrás.
      expect(oferta()?.inert).toBe(true);
      h.adentro = null;
      document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
      await paso;
      expect(document.querySelector(".cuenta-lista")).toBeNull();
      h.adentro = CUENTA;
      document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: CUENTA }));
      expect(oferta()?.inert).toBe(false);
      expect(oferta()?.textContent).toBe("Falta que Chocolates Sur vea tu código.Ver mi código");
    });

    it("si salió y entró con otra cuenta, el botón que quedó abajo recibe con la de ahora, y no deja la de antes", async () => {
      const oferta = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-cobro="oferta"]');
      const cambia = (cuenta: string | null): void => {
        h.adentro = cuenta;
        document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: cuenta }));
      };
      respuestas = [premio({ cuenta: CUENTA, codigo: "0427", empresa: "Chocolates Sur" })];
      const fin = cobrarElPremio(SALA, CUENTA);
      await vi.waitFor(() => expect(document.querySelector(".cobro-codigo")).not.toBeNull());
      document.querySelector<HTMLButtonElement>('[data-dlg="x"]')?.click();
      await fin;
      expect(oferta()?.textContent).toBe("Falta que Chocolates Sur vea tu código.Ver mi código");
      // Lo que decía era de la cuenta que salió.
      cambia(OTRA);
      expect(oferta()?.textContent).toBe("Tu premio todavía no tiene dónde llegar.Recibir mi premio");
      cambia(CUENTA);
      expect(oferta()?.textContent).toBe("Falta que Chocolates Sur vea tu código.Ver mi código");
      cambia(OTRA);
      respuestas = [premio({ cuenta: OTRA })];
      oferta()?.querySelector("button")?.click();
      await vi.waitFor(() => expect(h.abrirSaldo).toHaveBeenCalledWith({ address: OTRA }, {}, { dicho: TEXTOS_DEL_COBRO.es.ok }));
      expect(pedidos.map((p) => p.cuerpo)).toEqual([{ sesion: SESION, cuenta: CUENTA }, { sesion: SESION, cuenta: OTRA }]);
      expect(oferta()).toBeNull();
    });

    it("si recibe por otro camino con la cuenta de ahora, el botón que había quedado se va", async () => {
      respuestas = [null];
      const fin = cobrarElPremio(SALA, CUENTA);
      await vi.waitFor(() => expect(document.querySelector(".dlg-card")).not.toBeNull());
      document.querySelector<HTMLButtonElement>('[data-dlg="x"]')?.click();
      await fin;
      expect(document.querySelector('[data-cobro="oferta"]')).not.toBeNull();
      h.adentro = OTRA;
      respuestas = [premio({ cuenta: OTRA })];
      await cobrarElPremio(SALA, OTRA);
      expect(document.querySelector('[data-cobro="oferta"]')).toBeNull();
    });

    it("con la sesión de otra persona no manda la cuenta que tenía de antes", async () => {
      h.adentro = OTRA;
      const fin = cobrarElPremio(SALA, CUENTA);
      await vi.waitFor(() => expect(texto()).toContain("No pudimos comprobar el correo de tu cuenta y no guardamos nada."));
      expect(pedidos).toEqual([]);
      respuestas = [premio({ cuenta: OTRA })];
      await tocar("probar");
      await fin;
      expect(pedidos.map((p) => p.cuerpo)).toEqual([{ sesion: SESION, cuenta: OTRA }]);
    });

    it("con el código a la vista se entera sola de que ya lo escribieron, o de que ya se lo mandaron, y sigue sin que toque nada", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
      try {
        const casos = [
          [premio({ cuenta: CUENTA }), { dicho: TEXTOS_DEL_COBRO.es.ok }],
          [premio({ cuenta: CUENTA, estado: "mandado", destino: CUENTA }), { dicho: TEXTOS_DEL_COBRO.es.salio }],
        ] as const;
        for (const [despues, dicho] of casos) {
          document.body.innerHTML = "";
          pedidos.length = 0;
          h.abrirSaldo.mockClear();
          history.replaceState(null, "", `/?red=oficial&premio=1&cobrar=${SALA}`);
          const conCodigo = (): Response => premio({ cuenta: CUENTA, codigo: "0427", empresa: "Chocolates Sur" });
          // Todavía no, sin red, una respuesta que no dice nada, y recién ahí.
          respuestas = [conCodigo(), conCodigo(), null, no("pollar", 502), despues];
          const fin = cobrarElPremio(SALA, CUENTA);
          await vi.waitFor(() => expect(document.querySelector(".cobro-codigo")).not.toBeNull());
          for (let i = 0; i < 3; i++) {
            await vi.advanceTimersByTimeAsync(MIRAR_EL_CODIGO_MS);
            expect(document.querySelector(".cobro-codigo")).not.toBeNull();
          }
          await vi.advanceTimersByTimeAsync(MIRAR_EL_CODIGO_MS);
          await fin;
          // Solo miró: la cuenta se dejó una vez.
          expect(pedidos.map((p) => p.cuerpo)).toEqual([{ sesion: SESION, cuenta: CUENTA }, ...Array.from({ length: 4 }, () => ({ sesion: SESION }))]);
          expect(document.querySelector(".dlg-card")).toBeNull();
          expect(document.querySelector('[data-cobro="oferta"]')).toBeNull();
          expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, dicho);
          expect(location.search).toBe("?red=oficial");
          // Con la ventana cerrada no pregunta más.
          await vi.advanceTimersByTimeAsync(4 * MIRAR_EL_CODIGO_MS);
          expect(pedidos).toHaveLength(5);
        }
      } finally {
        vi.useRealTimers();
      }
    });

    it("con la página escondida no pregunta, y al volver pregunta en el momento", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
      const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      try {
        respuestas = [premio({ cuenta: CUENTA, codigo: "0427" }), premio({ cuenta: CUENTA })];
        const fin = cobrarElPremio(SALA, CUENTA);
        await vi.waitFor(() => expect(document.querySelector(".cobro-codigo")).not.toBeNull());
        await vi.advanceTimersByTimeAsync(5 * MIRAR_EL_CODIGO_MS);
        expect(pedidos).toHaveLength(1);
        visible.mockReturnValue("visible");
        document.dispatchEvent(new Event("visibilitychange"));
        await fin;
        expect(pedidos).toHaveLength(2);
        expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: TEXTOS_DEL_COBRO.es.ok });
      } finally {
        visible.mockRestore();
        vi.useRealTimers();
      }
    });

    it("por el camino de la llave también lo muestra, y sin saber quién lo da dice quien organiza", async () => {
      llaveDelCelular(SALA);
      h.sesion = undefined;
      respuestas = [await libre({ cuenta: CUENTA, codigo: "1234" })];
      void cobrarElPremio(SALA, CUENTA, CLAVE);
      await vi.waitFor(() => expect(texto()).toContain("este código a quien organiza"));
      expect(document.querySelector(".cobro-codigo")?.textContent).toBe("1234");
    });

    it("si no se pudo saber su correo no la manda a entrar con otra cuenta: lo dice, y prueba de nuevo o manda su dirección", async () => {
      for (const conLlave of [false, true]) {
        document.body.innerHTML = "";
        localStorage.clear();
        if (conLlave) llaveDelCelular(SALA);
        // Con la llave se intenta por ahí, y la sala dice que hace falta entrar con su correo.
        respuestas = [no("sin-correo"), ...(conLlave ? [await libre(), new Response(JSON.stringify({ error: "otro-correo", con: "a...@example.org" }), { status: 409 })] : [])];
        void cobrarElPremio(SALA, CUENTA, CLAVE);
        if (conLlave) await tocar("si");
        await vi.waitFor(() => expect(texto()).toContain("No pudimos comprobar el correo de tu cuenta y no guardamos nada."));
        expect([...document.querySelectorAll<HTMLElement>("button[data-cobro]")].map((b) => b.dataset.cobro)).toEqual(["probar", "mandar", "otra"]);
        respuestas = [conCuenta()];
        await tocar("probar");
        await vi.waitFor(() => expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: LISTO }));
        h.abrirSaldo.mockClear();
      }
    });

    it("sin conexión ofrece Probar de nuevo", async () => {
      respuestas = [null, premio({ cuenta: CUENTA })];
      const fin = cobrarElPremio(SALA, CUENTA);
      await vi.waitFor(() => expect(texto()).toBe(TEXTOS_DEL_COBRO.es.red));
      await tocar("probar");
      await fin;
      expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: TEXTOS_DEL_COBRO.es.ok });
    });

    it("donde la sala no sabe de quién es, o no lo atiende así, sigue el camino de la llave con su pregunta", async () => {
      const llave = llaveDelCelular(SALA);
      for (const [motivo, estado] of [["sin-dueno", 409], ["sin-correo", 409], ["forma", 400], ["apagada", 503]] as const) {
        document.body.innerHTML = "";
        pedidos.length = 0;
        h.abrirSaldo.mockClear();
        respuestas = [no(motivo, estado), await libre(), conCuenta()];
        const fin = cobrarElPremio(SALA, CUENTA, CLAVE);
        await tocar("si");
        await fin;
        expect(pedidos.slice(1).map((p) => p.cuerpo), motivo).toEqual([{ llave }, { llave, cuenta: CUENTA }]);
        expect(h.abrirSaldo).toHaveBeenCalledWith({ address: CUENTA }, {}, { dicho: LISTO });
      }
    });

    it("si el token de su sesión no se pudo leer, y con dueña anotada, no la manda a entrar con la cuenta en la que ya está", async () => {
      h.sesion = null;
      llaveDelCelular(SALA);
      respuestas = [await libre(), new Response(JSON.stringify({ error: "otro-correo", con: "n...@example.org" }), { status: 409 })];
      void cobrarElPremio(SALA, CUENTA, CLAVE);
      await tocar("si");
      await vi.waitFor(() => expect(texto()).toBe(TEXTOS_DEL_COBRO.es.sinCorreo));
      expect(h.abrirSaldo).not.toHaveBeenCalled();
    });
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
