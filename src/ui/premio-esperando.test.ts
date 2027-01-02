// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://tinkazo.app/" }
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { cerrarLaCuentaDeEsteNavegador } from "../campana/cerrar-cuenta-prestada";
import { claveDeLaSesionPropia } from "../ingreso/sesion-propia";
import { CLAVE_DE_LOS_QUE_ESPERAN, VALE_QUE_NO_HAY_MS, guardarElPase, guardarLosQueEsperan, losQueEsperanA } from "./premio-esperando-guardado";

/**
 * Tenés un premio esperando (issue 848): quien ganó y entra solo a la página ve una línea con el botón que lleva a recibirlo. Con la sala,
 * la sesión y el proveedor de mentira.
 */
const h = vi.hoisted(() => ({
  cuenta: null as string | null,
  sesion: undefined as string | null | undefined,
  tapada: false,
  sellando: false,
  enShow: false,
  abre: true,
}));
vi.mock("./wallet-ui", () => ({ currentSession: () => (h.cuenta === null ? null : { address: h.cuenta }) }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => (h.sesion === undefined ? null : { tokenDeSesion: async () => h.sesion }) }));
vi.mock("./cuenta-lista-flujo", () => ({ nadaSeAbreSolo: () => h.tapada }));
vi.mock("./modo-ui", () => ({ seEstaSellando: () => h.sellando }));
vi.mock("./show/en-pleno-sorteo", () => ({ enPlenoSorteo: () => h.enShow }));
vi.mock("./premio-pide", () => ({ pideLaVentanaDelPremio: (red: string) => h.abre && red === "mainnet" }));
vi.mock("../sala/cliente", () => ({ servicioDeSala: () => "https://sala.example.org" }));

const SUJETO = "abc";
const PROPIA = `tk:${SUJETO}`;
const G = `G${"A".repeat(55)}`;
const SALA = "AbCd1234";
const premio = (x: object = {}): object => ({ sala: SALA, empresa: "Casa Andina", hasta: Date.now() + 86_400_000, ...x });
let pedidos: { url: string; cuerpo: unknown }[] = [];
let contesta: () => Response | null = () => null;
const con = (...premios: object[]): (() => Response) => () => new Response(JSON.stringify({ premios }));
const linea = (): HTMLElement | null => document.getElementById("premio-espera");
const entra = (cuenta: string | null): void => {
  h.cuenta = cuenta;
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: cuenta }));
};
/** La página recién abierta: el módulo se arma de nuevo, y de la carga anterior no queda ninguna escucha. */
const escuchas: [string, EventListenerOrEventListenerObject][] = [];
const abrirLaPagina = async (): Promise<typeof import("./premio-esperando")> => {
  for (const [que, f] of escuchas.splice(0)) document.removeEventListener(que, f);
  document.body.innerHTML = "<header></header><main></main>";
  vi.resetModules();
  const m = await import("./premio-esperando");
  const { setLang: poner } = await import("../i18n");
  poner("es");
  m.mirarSiHayUnPremio();
  return m;
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  history.replaceState(null, "", "/");
  Object.assign(h, { cuenta: null, sesion: undefined, tapada: false, sellando: false, enShow: false, abre: true });
  pedidos = [];
  contesta = () => null;
  setLang("es");
  const poner = document.addEventListener.bind(document);
  vi.spyOn(document, "addEventListener").mockImplementation((que: string, f: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
    if (que === "tinkazo:sesion") escuchas.push([que, f]);
    poner(que, f, o);
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    pedidos.push({ url, cuerpo: JSON.parse(String(init.body)) });
    const r = contesta();
    if (!r) throw new Error("sin red");
    return r;
  });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Tenés un premio esperando", () => {
  it("donde el sitio no abre la entrada del premio, la línea no va: su botón no llevaría a nada", async () => {
    h.abre = false;
    const m = await abrirLaPagina();
    contesta = con(premio());
    await m.preguntarConGoogle("el-token", SUJETO);
    entra(PROPIA);
    expect(linea()).toBeNull();
  });

  it("al entrar con el Google de Tinkazo pregunta con ese token, y la línea lleva derecho a recibirlo", async () => {
    const m = await abrirLaPagina();
    contesta = con(premio());
    const pregunta = m.preguntarConGoogle("el-token", SUJETO);
    entra(PROPIA);
    await pregunta;
    expect(pedidos).toEqual([{ url: "https://sala.example.org/v1/mis-premios", cuerpo: { google: "el-token" } }]);
    expect(linea()?.querySelector("p")?.textContent).toBe("Tenés un premio esperando. Lo da Casa Andina.");
    expect(linea()?.querySelector("button")?.textContent).toBe("Recibir mi premio");
    expect(document.querySelector("header")?.nextElementSibling).toBe(linea());
    expect(m.direccionDeRecibir(SALA, "https://tinkazo.app/?lang=en#sortear")).toBe(`/?red=oficial&premio=1&cobrar=${SALA}`);
    // El token no quedó guardado en ningún lado.
    expect(JSON.stringify({ ...localStorage })).not.toContain("el-token");
  });

  it("con la cuenta ya guardada dice que falta mostrar el código, también al volver a abrir la página", async () => {
    const m = await abrirLaPagina();
    entra(PROPIA);
    contesta = con({ ...premio(), falta: "codigo" });
    await m.preguntarConGoogle("el-token", SUJETO);
    const dice = (): (string | null | undefined)[] => [linea()?.querySelector("p")?.textContent, linea()?.querySelector("button")?.textContent];
    expect(dice()).toEqual(["Tenés un premio esperando. Falta que Casa Andina vea tu código.", "Ver mi código"]);
    await abrirLaPagina();
    expect(dice()).toEqual(["Tenés un premio esperando. Falta que Casa Andina vea tu código.", "Ver mi código"]);
    contesta = con({ ...premio(), empresa: "", falta: "codigo" });
    await m.preguntarConGoogle("otro", SUJETO);
    expect(dice()[0]).toBe("Tenés un premio esperando. Falta que quien organiza vea tu código.");
  });

  it("al volver a abrir la página la línea sigue, solo para esa cuenta, y no después de que venció", async () => {
    const m = await abrirLaPagina();
    contesta = con(premio());
    entra(PROPIA);
    await m.preguntarConGoogle("el-token", SUJETO);
    // Su sesión sigue guardada en este navegador: al abrir la página tarda en ponerse.
    localStorage.setItem(claveDeLaSesionPropia("mainnet"), "su-sesion");
    await abrirLaPagina();
    expect(linea()).not.toBeNull();
    entra(null);
    expect(linea()).toBeNull();
    entra("tk:otra");
    expect(linea()).toBeNull();
    entra(PROPIA);
    expect(linea()).not.toBeNull();
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 2 * 86_400_000);
    entra(PROPIA);
    expect(linea()).toBeNull();
  });

  it("quien ya tenía su sesión abierta antes del sorteo lo ve al abrir la página, sin salir ni volver a entrar", async () => {
    // Entró antes: todavía no había ganado nada, y la sala le dio su pase.
    localStorage.setItem(claveDeLaSesionPropia("mainnet"), "{}");
    const m = await abrirLaPagina();
    contesta = () => new Response(JSON.stringify({ premios: [], pase: "1800000000000.abc" }));
    entra(PROPIA);
    await m.preguntarConGoogle("el-token", SUJETO);
    expect(linea()).toBeNull();
    expect(pedidos).toHaveLength(1);
    // Otro día abre la página con esa misma sesión, y ya ganó. Mientras la página arranca no hay nadie adentro, y el pase sigue.
    h.cuenta = null;
    contesta = con(premio());
    await abrirLaPagina();
    entra(PROPIA);
    await vi.waitFor(() => expect(linea()?.querySelector("button")?.textContent).toBe("Recibir mi premio"));
    entra(PROPIA);
    expect(pedidos.slice(1)).toEqual([{ url: "https://sala.example.org/v1/mis-premios", cuerpo: { pase: "1800000000000.abc" } }]);
  });

  it("el pase es de esa cuenta, se olvida si la sala ya no lo toma y se va al salir", async () => {
    const guardado = (): string | null => localStorage.getItem("tinkazo.premio-pase");
    const conPase = async (): Promise<void> => {
      localStorage.setItem(claveDeLaSesionPropia("mainnet"), "{}");
      const m = await abrirLaPagina();
      contesta = () => new Response(JSON.stringify({ premios: [], pase: "el-pase" }));
      entra(PROPIA);
      await m.preguntarConGoogle("el-token", SUJETO);
      h.cuenta = null;
      pedidos = [];
    };
    await conPase();
    await abrirLaPagina();
    entra("tk:otra");
    expect(pedidos).toEqual([]);
    contesta = () => new Response("{}", { status: 503 });
    await abrirLaPagina();
    entra(PROPIA);
    await vi.waitFor(() => expect(pedidos).toHaveLength(1));
    expect(guardado()).toContain("el-pase");
    contesta = () => new Response("{}", { status: 401 });
    await abrirLaPagina();
    entra(PROPIA);
    await vi.waitFor(() => expect(guardado()).toBeNull());
    await conPase();
    expect(guardado()).toContain("el-pase");
    localStorage.removeItem(claveDeLaSesionPropia("mainnet"));
    entra(null);
    expect(guardado()).toBeNull();
  });

  it("quien sale y vuelve a entrar con la huella en la misma página pregunta otra vez, con el pase que trae esa entrada", async () => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    try {
      await abrirLaPagina();
      const conHuella = (pase: string): void => {
        localStorage.setItem(claveDeLaSesionPropia("mainnet"), "{}");
        guardarElPase(PROPIA, pase);
        entra(PROPIA);
      };
      contesta = con(premio());
      conHuella("h1.uno");
      await vi.waitFor(() => expect(linea()).not.toBeNull());
      localStorage.removeItem(claveDeLaSesionPropia("mainnet"));
      entra(null);
      expect(linea()).toBeNull();
      conHuella("h1.dos");
      await vi.waitFor(() => expect(linea()).not.toBeNull());
      expect(pedidos.map((p) => p.cuerpo)).toEqual([{ pase: "h1.uno" }, { pase: "h1.dos" }]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("con la sesión del proveedor pregunta una sola vez por página", async () => {
    await abrirLaPagina();
    h.sesion = "aaa.bbb.ccc";
    contesta = con(premio());
    entra(G);
    await vi.waitFor(() => expect(linea()).not.toBeNull());
    entra(G);
    entra(G);
    expect(pedidos.map((p) => p.cuerpo)).toEqual([{ sesion: "aaa.bbb.ccc" }]);
  });

  it("con la sesión del proveedor, si no había ninguno no vuelve a preguntar por un rato, y con el pase sí", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    {
      h.sesion = "aaa.bbb.ccc";
      contesta = con();
      const abre = async (cuenta: string): Promise<void> => {
        await abrirLaPagina();
        entra(cuenta);
        await new Promise((r) => setTimeout(r, 5));
      };
      await abre(G);
      await abre(G);
      expect(pedidos).toHaveLength(1);
      // Otra cuenta en el mismo navegador pregunta lo suyo.
      await abre(`G${"B".repeat(55)}`);
      expect(pedidos).toHaveLength(2);
      await abre(G);
      vi.setSystemTime(Date.now() + VALE_QUE_NO_HAY_MS);
      contesta = con(premio());
      await abre(G);
      await vi.waitFor(() => expect(linea()).not.toBeNull());
      expect(pedidos).toHaveLength(4);
    }
  });

  it("al salir no queda qué cuenta ganó ni en qué empresa, y uno vencido deja de estar guardado", async () => {
    const guardado = (): string | null => localStorage.getItem(CLAVE_DE_LOS_QUE_ESPERAN);
    localStorage.setItem("tinkazo.session.kind.mainnet", "google");
    h.sesion = "aaa.bbb.ccc";
    contesta = con(premio());
    await abrirLaPagina();
    entra(G);
    await vi.waitFor(() => expect(linea()).not.toBeNull());
    // Al abrir la página la sesión tarda en ponerse: todavía no salió nadie.
    await abrirLaPagina();
    entra(null);
    expect(guardado()).toContain("Casa Andina");
    localStorage.removeItem("tinkazo.session.kind.mainnet");
    entra(null);
    expect(guardado()).toBeNull();
    // Y lo mismo al sacar a quien entró en un celular prestado, desde la página del celular.
    guardarLosQueEsperan(G, [{ sala: SALA, empresa: "Casa Andina", hasta: Date.now() + 60_000 }]);
    cerrarLaCuentaDeEsteNavegador();
    expect(guardado()).toBeNull();
    guardarLosQueEsperan(G, [{ sala: SALA, empresa: "Casa Andina", hasta: Date.now() - 1 }]);
    expect(losQueEsperanA(PROPIA, Date.now())).toEqual([]);
    expect(guardado()).toBeNull();
  });

  it("si la persona ya no tiene ninguno, la línea se va y no queda nada guardado", async () => {
    const m = await abrirLaPagina();
    entra(PROPIA);
    contesta = con(premio());
    await m.preguntarConGoogle("uno", SUJETO);
    contesta = con();
    await m.preguntarConGoogle("dos", SUJETO);
    expect(linea()).toBeNull();
    expect(localStorage.length === 0 || !JSON.stringify({ ...localStorage }).includes(SALA)).toBe(true);
  });

  it("no aparece en el momento del sorteo, ni en una demostración, ni en la página que ya lo está recibiendo", async () => {
    contesta = con(premio());
    for (const caso of [{ tapada: true }, { sellando: true }, { url: "/?demo=race" }, { url: "/?red=oficial&premio=1" }] as { tapada?: boolean; sellando?: boolean; url?: string }[]) {
      history.replaceState(null, "", caso.url ?? "/");
      Object.assign(h, { tapada: caso.tapada ?? false, sellando: caso.sellando ?? false });
      const m = await abrirLaPagina();
      entra(PROPIA);
      await m.preguntarConGoogle("el-token", SUJETO);
      expect(linea(), JSON.stringify(caso)).toBeNull();
    }
  });

  it("con la línea ya puesta, se va al tocar Sellar y no vuelve hasta que termina el sorteo, y su botón no saca a nadie de la página", async () => {
    contesta = con(premio());
    const m = await abrirLaPagina();
    entra(PROPIA);
    await m.preguntarConGoogle("el-token", SUJETO);
    const puesta = linea();
    expect(puesta).not.toBeNull();
    // Sin cambios, mirar de nuevo no la vuelve a armar: quien tiene el foco en su botón no lo pierde.
    const boton = puesta?.querySelector("button");
    vi.advanceTimersByTime(5_000);
    expect(linea()?.querySelector("button")).toBe(boton);
    const { MIRAR_MS } = await import("./linea-fuera-del-sorteo");
    for (const momento of ["sellando", "tapada", "enShow"] as const) {
      const antes = linea()?.querySelector("button");
      h[momento] = true;
      // El sorteo empezó y la página todavía no volvió a mirar: el toque no lleva a ningún lado, y la línea se va.
      antes?.click();
      expect(linea(), momento).toBeNull();
      h[momento] = false;
      vi.advanceTimersByTime(MIRAR_MS);
      expect(linea(), momento).not.toBeNull();
      h[momento] = true;
      vi.advanceTimersByTime(MIRAR_MS);
      expect(linea(), momento).toBeNull();
      h[momento] = false;
      vi.advanceTimersByTime(MIRAR_MS);
      expect(linea(), momento).not.toBeNull();
    }
    // Con el toque de Sellar se va en el acto, sin esperar a la próxima mirada.
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    marcarTocoSellar(true);
    expect(linea()).toBeNull();
    marcarTocoSellar(false);
    expect(linea()).not.toBeNull();
  });

  it("si sale antes de que la sala conteste, sus premios y su pase no quedan a nombre de la que entra después", async () => {
    const m = await abrirLaPagina();
    let llega: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", () => new Promise<Response>((listo) => (llega = listo)));
    entra(PROPIA);
    const pregunta = m.preguntarConGoogle("el-token", SUJETO);
    entra(null);
    llega(new Response(JSON.stringify({ premios: [premio()], pase: "el-pase" })));
    await pregunta;
    entra("tk:otra");
    expect(linea()).toBeNull();
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/el-pase|Casa Andina/);
  });

  it("si entra con otra cuenta y la sala contesta antes de que la página la tome, lo suyo la espera", async () => {
    const m = await abrirLaPagina();
    contesta = con(premio());
    entra("tk:otra");
    await m.preguntarConGoogle("el-token", SUJETO);
    expect(linea()).toBeNull();
    entra(PROPIA);
    expect(linea()?.querySelector("button")?.textContent).toBe("Recibir mi premio");
  });

  it("si la sala no contesta, o la contestación no se entiende, no dice nada", async () => {
    const m = await abrirLaPagina();
    entra(PROPIA);
    for (const r of [() => null, () => new Response("{}", { status: 503 }), () => new Response("no"), con({ sala: "../otra", empresa: "X", hasta: 1 }, premio({ hasta: "mañana" }))]) {
      contesta = r;
      await m.preguntarConGoogle("el-token", SUJETO);
      expect(linea()).toBeNull();
    }
  });

  it("los dos idiomas, y el inglés solo con letras simples", async () => {
    const { TEXTOS_DEL_QUE_ESPERA } = await abrirLaPagina();
    for (const t of Object.values(TEXTOS_DEL_QUE_ESPERA.en)) expect(t).toMatch(/^[\x20-\x7e]+$/);
    expect(TEXTOS_DEL_QUE_ESPERA.es.titulo).toBe("Tenés un premio esperando.");
  });
});
