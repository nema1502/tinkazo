// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DetalleDelPatrocinio } from "../stellar/chequeo-red";
import type { Panel } from "./campana-sala-mundo";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * La noche de un evento de empresa, del panel al show: se abre el panel, la gente se anota, se cierra la lista y se sella, con el panel
 * y `freeze.ts` de verdad. Desde el toque de Sellar no se abre ninguna ventana: ni para entrar, ni el paso de la cuenta, ni los sorteos,
 * ni la primera vez en Oficial, ni permisos. Cada una de esas puertas, si se abre, queda anotada y la prueba falla.
 */
const h = vi.hoisted(() => {
  const ventanas: string[] = [];
  return {
    ventanas,
    abre: (que: string, r: unknown = false) => (): Promise<unknown> => (ventanas.push(que), Promise.resolve(r)),
    nombres: ["Ana", "Beto"],
    cuenta: "",
    token: "token" as string | null,
    /** Cuántas veces se miró la sesión. */
    miradas: 0,
    estado: { activacion: "lista", proteccion: "lista" },
    acceso: { que: "sigue" } as Record<string, unknown>,
    /** Los motivos que dijo la caja de la red, que no es una ventana. */
    cajas: [] as string[],
    caja: null as typeof import("./red") | null,
    /** Si quedó un sello de esta lista que no se sabe si entró. */
    pendiente: false,
    red: "mainnet" as "mainnet" | "testnet",
    /** La cuenta de Google o de correo. En falso, una billetera propia. */
    google: true,
    sealOnChain: vi.fn(),
  };
});

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, hayModoOficial: true, network: { ...o.network, get name() { return h.red; }, contractId: "CREAL" } };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({
  ...(await orig<typeof import("../stellar/wallet-lite")>()),
  activeWallet: () => ({
    address: h.cuenta,
    submitsItself: h.google,
    tokenDeSesion: async () => (h.miradas++, h.token),
    sesionPerdida: () => h.token === null,
    estadoOficialLocal: () => ({ activacion: "no-se-sabe", proteccion: "no-se-sabe" }),
    estadoOficial: async () => h.estado,
  }),
}));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: () => true, pollarWallet: { revisarPuertaDelPremio: async () => "libre" } }));
vi.mock("../stellar/cobro-oficial", async (orig) => ({ ...(await orig<typeof import("../stellar/cobro-oficial")>()), cobroPorUso: () => true, redPrincipalConPollar: () => true }));
vi.mock("../stellar/acceso-oficial", async (orig) => ({ ...(await orig<typeof import("../stellar/acceso-oficial")>()), consultarAcceso: async () => h.acceso }));
vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async (status: HTMLElement, e: unknown) => void (status.textContent = (e as Error).message),
  hideTxStatus: () => void ((document.getElementById("seal-status") as HTMLElement).textContent = ""),
  limpiarDetalle: () => undefined,
  margenParaAprobar: async () => 0,
  pagaElPortero: async () => false,
  precargarParaElSorteo: () => undefined,
  resolverSelloEnLaRed: async () => null,
  sealOnChain: (...a: unknown[]) => h.sealOnChain(...a),
  selloSinGrabar: () => false,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sello-seguro", async (orig) => ({
  ...(await orig<typeof import("./sello-seguro")>()),
  leerPendiente: () => (h.pendiente ? { intento: {}, premio: "" } : null),
  guardarPendiente: () => undefined,
  sellarSinDuplicar: async (inicial: { round: number; ts: number }, o: { sellar: (r: number) => Promise<unknown> }) => {
    await o.sellar(inicial.round);
    return { raffleId: 1n, txHash: "H", round: inicial.round, ts: inicial.ts };
  },
}));
// Las puertas que abren algo.
vi.mock("./cuenta-lista-flujo", () => ({ cuentaListaParaGrabar: h.abre("el paso de la cuenta"), abrirParaElError: h.abre("el paso de la cuenta"), abrirSumarSorteos: h.abre("sumar sorteos"), abrirDesdeTusDolares: h.abre("el paso de la cuenta", true), adelantarLoDelSello: () => undefined }));
vi.mock("./sin-sorteos", () => ({ accesoParaSellar: h.abre("se te acabaron"), alQuedarseSinSorteos: h.abre("se te acabaron"), esSinSorteos: () => true }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async (e: Error) => e.message === "recovery", protegerLaCuenta: h.abre("proteger la cuenta") }));
vi.mock("./modo-ui", () => ({ practicarEnPrueba: () => (h.ventanas.push("Prueba"), true), confirmarPrimerSelloOficial: h.abre("la primera vez en Oficial", true), marcarSellandoAhora: () => undefined, pasarAModo: () => true, puedeCambiarDeModo: () => true, haceFaltaConfirmar: () => true, yaConfirmoPrimerOficial: () => false }));
vi.mock("./campana-comision-real", () => ({ cambiarDeCuentaReal: h.abre("cambiar de cuenta"), depsDeComisionReales: () => ({}), entrarConGoogleReal: h.abre("Google") }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => false,
  canAnchor: () => true,
  claveDeSellar: () => "freeze",
  currentSession: () => ({ address: h.cuenta, label: "Google" }),
  estadoDeLaCuenta: () => ({ estado: "dentro" }),
  billeteraEnOtraRed: () => false,
  frenarPorOtraRed: async () => false,
  cerrarSesion: h.abre("cerrar la sesión"),
  openPicker: h.abre("la ventana de entrar"),
  entraConGoogleDeLaPagina: () => true,
  entrar: h.abre("Google"),
}));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c, origenActual: () => "" }));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 15, conDemo: () => false, enEnsayo: () => false, enStand: () => false, sinGrabar: () => false }));
vi.mock("./participants", () => ({ cerrarLista: () => undefined, listaBloqueada: () => false, olvidarBorrador: () => undefined, parseNames: () => h.nombres, setList: () => undefined }));
// La caja que toma la tecla es la de verdad (`h.caja`, nueva en cada prueba). Lo que mira la red, no.
vi.mock("./red", () => ({
  cajaDeLaRevisionPrevia: () => false,
  chequearAntesDeSellar: async () => true,
  hayAccionDeRed: () => h.caja?.hayAccionDeRed() === true,
  limpiarRed: () => undefined,
  marcarSellado: () => undefined,
  mostrarCostoAlto: async () => undefined,
  mostrarSinPatrocinio: async (p: DetalleDelPatrocinio) => {
    h.cajas.push(p.motivo);
    await h.caja?.mostrarSinPatrocinio(p);
  },
  mostrarSinSaldo: async () => undefined,
  patrocinioDelError: () => null,
  soltarElToque: () => undefined,
  verLaRedTrasFallar: async () => false,
  verSinSello: async () => undefined,
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => false }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ actualizarLugares: () => undefined, ponerPremio: () => undefined, recordarPremio: () => undefined }));
vi.mock("./recomendar", () => ({ juegoPorDefecto: () => "race", juegoSiguiente: () => "race", rangoParaLeer: () => [0, 0], rangoVisible: () => [0, 0], recomendar: () => ({ games: [] }) }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("../logo-guardado", () => ({ logoParaSellar: () => null }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

sinIntervalosSueltos();

const IDS = ["freeze-hint", "free-rule", "sec-frozen", "k-n", "k-digest", "k-status", "k-entries", "frozen-ts", "wheel-cap", "wait-box", "wait-round", "wait-left", "rules-text", "rules-pre-text", "entities", "gamepick", "seal-status", "red-estado", "names"];

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_CAMPANAS", "1");
  vi.stubEnv("VITE_PRECIO_EMPRESA", "1");
  localStorage.clear();
  h.ventanas.length = 0;
  h.cajas.length = 0;
  h.pendiente = false;
  h.red = "mainnet";
  h.google = true;
  h.token = "token";
  h.estado = { activacion: "lista", proteccion: "lista" };
  h.acceso = { que: "sigue" };
  h.cuenta = (await import("../campana/cuentas-de-prueba")).cuentaDePrueba(5);
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  document.body.innerHTML =
    '<button id="btn-freeze"></button><p id="sellar-modo" style="display:none"></p><input id="prize" value="Una pizza"><textarea id="ta"></textarea><input id="nw" type="number" value="1">' +
    IDS.map((id) => `<div id="${id}"></div>`).join("") +
    '<button id="btn-draw"></button><button id="g-wheel"></button>';
  h.caja = await vi.importActual<typeof import("./red")>("./red");
  Element.prototype.scrollIntoView = () => undefined;
  vi.spyOn(window, "open").mockImplementation(() => (h.ventanas.push("window.open"), null));
});
afterEach(async () => {
  (await import("./campana-sala-mundo")).cerrarTodos();
  vi.doUnmock("./campana-cuenta-lista");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Abre el panel del evento, se anota la gente y se cierra la lista, como lo hace quien organiza. */
async function hastaCerrarLaLista(antesDeAbrir?: (p: Panel, w: typeof import("./campana-sala-mundo")) => Promise<void>) {
  const w = await import("./campana-sala-mundo");
  const m = w.mundo();
  m.red = h.red;
  m.cuenta = h.cuenta;
  m.organizadora = h.cuenta;
  m.deps.cuentaParaSellar = () => import("./campana-cuenta-lista");
  m.deps.entrar = async () => {
    h.ventanas.push("Google");
    h.token = "token";
  };
  const p = w.nuevoPanel(m);
  await w.elegirArchivo(m, p, w.archivoDe({ red: h.red, organizadora: h.cuenta, premios: ["1200000000", "1200000000"] }));
  await antesDeAbrir?.(p, w);
  w.boton(p, "Abrir la inscripción").click();
  await vi.waitFor(() => expect(w.vistaDe(p)).toBe("abierta"));
  await w.alta(m, 1, "Ana");
  await w.alta(m, 2, "Beto");
  await w.suelta(4);
  const cerrar = async (): Promise<void> => {
    w.boton(p, "Cerrar la lista").click();
    await m.correr(700);
    w.boton(p, "Cerrar con 2 personas").click();
    await vi.waitFor(() => expect(w.vistaDe(p)).toBe("cerrada"));
    // Lo que deja el panel al pasar la lista al sorteo.
    const [{ guardarSorteoDeCampana }, { listHash }, { bytesToHex }] = await Promise.all([import("../campana/en-curso"), import("../protocol/canonical"), import("../protocol/quicknet")]);
    const { guardarOrg } = await import("../sala/campana-org");
    guardarOrg(localStorage, { sala: { ...w.SALA, evento: "evento-uno", red: h.red, vence: Date.now() + 86_400_000 }, fase: "cerrada", cuenta: h.cuenta });
    guardarSorteoDeCampana({ evento: "evento-uno", red: h.red, contrato: "CREAL", huella: bytesToHex(listHash(h.nombres)), premios: 2, organizadora: h.cuenta, pasadaEn: Date.now() });
  };
  return { w, m, p, cerrar };
}

const sellar = async (): Promise<void> => (await import("./freeze")).freeze();
/** Si el panel tiene la acción principal que esconde Sellar (`campana-sala.css`). */
const cedeSellar = (p: Panel): boolean => p.raiz.querySelector("#cpo-preparar + .primary") !== null;
const tecla = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
const enElSello = (): string => document.getElementById("seal-status")?.textContent ?? "";

describe("del panel al show, sin ninguna ventana", () => {
  it("con la cuenta lista, un toque sella", async () => {
    const { cerrar, p } = await hastaCerrarLaLista();
    await cerrar();
    expect(p.raiz.querySelector("#cpo-preparar")).toBeNull();
    await sellar();
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect((await import("../state")).app.frozen?.numWinners).toBe(2);
    expect(h.ventanas).toEqual([]);
  });

  it("con una billetera que firma en su propia ventana, la primera vez en Oficial también la aparta en el toque de Sellar", async () => {
    const { cerrar } = await hastaCerrarLaLista();
    await cerrar();
    const apartar = vi.fn(() => 1);
    const { ponerEnElToque } = await import("../stellar/billeteras/en-el-toque");
    ponerEnElToque({ apartar, apartada: () => true, soltar: () => undefined });
    await sellar();
    // Ninguna pregunta la aparta después: si no es en el toque, la firma no tendría ventana.
    expect(apartar).toHaveBeenCalledTimes(1);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(h.ventanas).toEqual([]);
  });

  it("la sesión vencida se arregla al abrir el panel, con tiempo, y después el toque sella", async () => {
    h.token = null;
    const { cerrar, p, w } = await hastaCerrarLaLista();
    await vi.waitFor(() => expect(w.texto(p, "#cpo-preparar")).toContain("la cuenta de este evento"));
    expect(h.ventanas).toEqual([]);
    expect(w.principales(p)).toHaveLength(1);
    w.boton(p, "Entrar con Google").click();
    await vi.waitFor(() => expect(p.raiz.querySelector("#cpo-preparar")).toBeNull());
    expect(h.ventanas).toEqual(["Google"]);
    h.ventanas.length = 0;
    await cerrar();
    await sellar();
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(h.ventanas).toEqual([]);
  });

  it("lo que falta se ve y se arregla antes de abrir la inscripción, cuando todavía no hay nadie mirando", async () => {
    h.token = null;
    const { cerrar, p } = await hastaCerrarLaLista(async (panel, w) => {
      await vi.waitFor(() => expect(w.texto(panel, "#cpo-preparar")).toContain("la cuenta de este evento"));
      expect(w.vistaDe(panel)).toBe("previa");
      expect(w.principales(panel).map((b) => b.textContent)).toEqual(["Abrir la inscripción"]);
      // En una pantalla chica los botones no quedan pegados abajo, tapando de qué sorteo es.
      expect(panel.raiz.hasAttribute("data-dias")).toBe(true);
      w.boton(panel, "Entrar con Google").click();
      await vi.waitFor(() => expect(panel.raiz.querySelector("#cpo-preparar")).toBeNull());
    });
    expect(p.raiz.querySelector("#cpo-preparar")).toBeNull();
    h.ventanas.length = 0;
    await cerrar();
    await sellar();
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(h.ventanas).toEqual([]);
  });

  it.each([
    [{ que: "cerrado", motivo: "sin-lugar" }, "Hoy no entra otro sorteo", "sin-lugar"],
    [{ que: "cerrado", motivo: "apagado" }, "No es por tu cuenta", "cerrado"],
    [{ que: "tope-mes", liberaEn: 5 }, "tope de sorteos", "cupo-cuenta"],
  ])("si el servicio no deja, el panel lo dice antes y el toque da el motivo y cómo seguir: %o", async (acceso, dicho, motivo) => {
    h.acceso = acceso;
    const { cerrar, p, w } = await hastaCerrarLaLista();
    await cerrar();
    await vi.waitFor(() => expect(w.texto(p, "#cpo-preparar")).toContain(dicho));
    // Probar de nuevo no lo arregla: Sellar sigue a la vista, que es lo que dice cuándo y cómo seguir.
    expect(cedeSellar(p)).toBe(false);
    expect(w.boton(p, "Probar de nuevo").className).toBe("ghost");
    await sellar();
    expect(h.cajas).toEqual([motivo]);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.ventanas).toEqual([]);
    await laTeclaDiceLoQueHace(motivo);
  });

  /** La tecla la tomó la caja: dice volver a probar, su toque vuelve a mirar la red, y nada manda a Prueba a un evento ya pagado. */
  async function laTeclaDiceLoQueHace(motivo: string): Promise<void> {
    const seguir = motivo === "cupo-cuenta" ? "Seguir sin sello" : "Probar ahora";
    expect([tecla().textContent, tecla().disabled]).toEqual([seguir, false]);
    expect(document.getElementById("red-estado")?.textContent).not.toMatch(/en Prueba/u);
    if (seguir !== "Probar ahora") return;
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("sin red")));
    expect(h.caja?.alApretarSellar()).toBe(true);
    expect(tecla().textContent).toBe("Mirando la red…");
    expect(h.ventanas).toEqual([]);
  }

  it("si el sello falla y lo que frena es el servicio, la tecla también dice lo que hace", async () => {
    const { cerrar } = await hastaCerrarLaLista();
    await cerrar();
    await yaSeMiro();
    h.sealOnChain.mockImplementation(async () => {
      h.acceso = { que: "cerrado", motivo: "sin-lugar" };
      throw Object.assign(new Error("no"), { name: "ErrorPortero", motivo: "sin-sorteos" });
    });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await sellar();
    expect(h.cajas).toEqual(["sin-lugar"]);
    await laTeclaDiceLoQueHace("sin-lugar");
  });

  it("sin la lista de un evento cerrada, la caja ofrece Prueba como siempre", async () => {
    await h.caja?.mostrarSinPatrocinio({ motivo: "sin-lugar" });
    expect(tecla().textContent).toBe("Sortear en Prueba");
    expect(document.getElementById("red-estado")?.textContent).toMatch(/Probá más tarde o sorteá en Prueba/u);
  });

  it("lo que no se pudo ver se vuelve a mirar solo, sin tocar nada", async () => {
    h.estado = { activacion: "no-se-sabe", proteccion: "no-se-sabe" };
    const { p, m, w } = await hastaCerrarLaLista();
    await vi.waitFor(() => expect(w.texto(p, "#cpo-preparar")).toContain("No pudimos revisar tu cuenta"));
    h.estado = { activacion: "lista", proteccion: "lista" };
    await m.correr(20_000);
    await vi.waitFor(() => expect(p.raiz.querySelector("#cpo-preparar")).toBeNull());
  });

  /** La lista está cerrada y la cuenta, mirada y en orden. */
  const yaSeMiro = async (): Promise<void> => {
    const { loUltimoVisto } = await import("./campana-cuenta-lista");
    await vi.waitFor(() => expect(loUltimoVisto({ duena: h.cuenta, ganadores: 2 })).toBeNull());
  };

  it("si la sesión vence mientras se espera para empezar, el panel lo dice solo, antes del toque", async () => {
    const { cerrar, p, m, w } = await hastaCerrarLaLista();
    await cerrar();
    await yaSeMiro();
    expect(p.raiz.querySelector("#cpo-preparar")).toBeNull();
    h.token = null;
    await m.correr(270_000);
    await vi.waitFor(() => expect(w.texto(p, "#cpo-preparar")).toContain("la cuenta de este evento"));
    expect(h.ventanas).toEqual([]);
    // Con el sorteo en marcha no se mira más.
    m.deps.enPlenoSorteo = () => true;
    h.miradas = 0;
    await m.correr(600_000);
    document.dispatchEvent(new Event("visibilitychange"));
    await w.suelta(6);
    expect(h.miradas).toBe(0);
  });

  it("una mirada de fondo que no contesta no dice nada ni esconde Sellar, y se repite enseguida", async () => {
    const { cerrar, p, m, w } = await hastaCerrarLaLista();
    await cerrar();
    await yaSeMiro();
    await w.suelta(4);
    h.estado = { activacion: "no-se-sabe", proteccion: "no-se-sabe" };
    h.miradas = 0;
    await m.correr(270_000);
    await vi.waitFor(() => expect(h.miradas).toBe(1));
    await w.suelta(4);
    expect(p.raiz.querySelector("#cpo-preparar")).toBeNull();
    await m.correr(20_000);
    await vi.waitFor(() => expect(h.miradas).toBeGreaterThan(1));
    expect(p.raiz.querySelector("#cpo-preparar")).toBeNull();
    await sellar();
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("al cerrar la lista se mira de nuevo sin olvidar que estaba todo bien", async () => {
    const { cerrar, m, w } = await hastaCerrarLaLista();
    await yaSeMiro();
    await w.suelta(4);
    h.miradas = 0;
    await cerrar();
    expect(m.deps.cuenta()).toBe(h.cuenta);
    await vi.waitFor(() => expect(h.miradas).toBe(1));
    await yaSeMiro();
  });

  it("con un sello por confirmar de esta lista no falta nada: Sellar queda a la vista y es lo que averigua si entró", async () => {
    // Ese sello pudo gastar el último sorteo: la cuenta contesta que no le queda ninguno.
    h.acceso = { que: "sin-sorteos", quedan: 0, hacenFalta: 1 };
    const { cerrar, p, w } = await hastaCerrarLaLista();
    await cerrar();
    await vi.waitFor(() => expect(cedeSellar(p)).toBe(true));
    h.pendiente = true;
    p.pintar();
    await w.suelta(4);
    expect(p.raiz.querySelector("#cpo-preparar")).toBeNull();
    await sellar();
    expect(enElSello()).not.toContain("Todavía no se selló nada.");
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(h.ventanas).toEqual([]);
    // Ya se supo que no entró: vuelve a decirse lo que falta.
    h.pendiente = false;
    p.pintar();
    await vi.waitFor(() => expect(cedeSellar(p)).toBe(true));
  });

  it("al volver a la pestaña se mira de nuevo", async () => {
    const { cerrar, p, m, w } = await hastaCerrarLaLista();
    await cerrar();
    await yaSeMiro();
    h.token = null;
    m.ahora += 31_000;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(w.texto(p, "#cpo-preparar")).toContain("la cuenta de este evento"));
  });

  it.each([
    ["con la sesión vencida", true, () => void (h.token = null)],
    ["con este aparato sin preparar", true, () => void (h.estado = { activacion: "lista", proteccion: "aparato-nuevo" })],
    ["sin sorteos que alcancen", true, () => void (h.acceso = { que: "sin-sorteos", quedan: 0, hacenFalta: 1 })],
    ["sin poder mirar la cuenta", false, () => void (h.estado = { activacion: "no-se-sabe", proteccion: "no-se-sabe" })],
  ])("%s, quien toca igual lee qué falta en una línea: no se abre nada ni se sella", async (_caso, loArregla, falla) => {
    falla();
    const { cerrar, p, w } = await hastaCerrarLaLista();
    await cerrar();
    // En la lista cerrada, lo que el botón arregla es la acción principal del panel. Si no se pudo mirar, la principal sigue siendo Sellar.
    await vi.waitFor(() => expect(p.raiz.querySelector("#cpo-preparar")).not.toBeNull());
    expect(cedeSellar(p)).toBe(loArregla);
    expect(w.principales(p)).toHaveLength(loArregla ? 1 : 0);
    await sellar();
    expect(enElSello()).toContain("Todavía no se selló nada.");
    expect(document.querySelectorAll("#seal-status button")).toHaveLength(1);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.ventanas).toEqual([]);
  });

  it.each([
    ["en la línea de la tecla", () => void (h.token = null), "Todavía no se selló nada."],
    ["en la caja de la red", () => void (h.acceso = { que: "cerrado", motivo: "sin-lugar" }), "Hoy ya hubo muchos sorteos"],
  ])("lo que falta, dicho %s, también se oye: una vez, sin el nombre del botón, y el foco vuelve a la tecla", async (_caso, falla, dice) => {
    falla();
    const { cerrar } = await hastaCerrarLaLista();
    await cerrar();
    const casa = document.createElement("div"), voz = document.createElement("p"), dichos: string[] = [];
    casa.className = "tecla";
    tecla().before(casa);
    casa.append(tecla());
    voz.id = "sig-aviso";
    document.body.append(voz);
    const oye = new MutationObserver(() => dichos.push(voz.textContent ?? ""));
    oye.observe(voz, { childList: true });
    const soltar = (await import("./se-oye")).queSeOiga();
    tecla().focus();
    await sellar();
    await vi.waitFor(() => expect(voz.textContent).toContain(dice));
    await vi.waitFor(() => expect(document.activeElement).toBe(tecla()));
    soltar();
    oye.disconnect();
    expect(dichos.filter((d) => d.includes(dice))).toHaveLength(1);
    for (const b of document.querySelectorAll("#seal-status button, #red-estado button")) expect(voz.textContent).not.toContain(b.textContent);
  });

  it.each([
    ["le pide proteger la cuenta", () => new Error("recovery")],
    ["dice que no quedan sorteos", () => Object.assign(new Error("no"), { name: "ErrorPortero", motivo: "sin-sorteos" })],
  ])("si el sello no sale porque el servicio %s, se dice en una línea y nada se abre", async (_caso, error) => {
    const { cerrar } = await hastaCerrarLaLista();
    await cerrar();
    h.sealOnChain.mockRejectedValue(error());
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await sellar();
    expect(enElSello()).toContain("Todavía no se selló nada.");
    expect(h.ventanas).toEqual([]);
  });

  describe("si la parte que mira la cuenta no baja, que el navegador recuerda hasta volver a cargar", () => {
    const noBaja = (): void => void vi.doMock("./campana-cuenta-lista", () => Promise.reject(new Error("no bajó")));
    const recargar = (): Element | null => document.querySelector('.cl-no-cargo [data-accion="recargar"]');

    it("el panel lo dice con la inscripción abierta y ofrece volver a cargar, sin esconder Sellar", async () => {
      noBaja();
      const { cerrar, p, m, w } = await hastaCerrarLaLista();
      const recargas = vi.fn();
      m.deps.recargar = recargas;
      await vi.waitFor(() => expect(w.texto(p, "#cpo-preparar")).toContain("volvé a cargar la página"));
      expect(w.vistaDe(p)).toBe("abierta");
      expect(w.boton(p, "Volver a cargar").className).toBe("ghost");
      w.boton(p, "Volver a cargar").click();
      expect(recargas).toHaveBeenCalledTimes(1);
      await cerrar();
      expect(p.raiz.querySelector("#cpo-preparar")).not.toBeNull();
      expect(cedeSellar(p)).toBe(false);
    });

    it("si después baja sola, la línea se va", async () => {
      // La primera vez falla, y la que sigue llega.
      let veces = 0;
      vi.doMock("./campana-cuenta-lista", async (orig) => (veces++ === 0 ? Promise.reject(new Error("no bajó")) : await orig()));
      const { p, m, w } = await hastaCerrarLaLista();
      await vi.waitFor(() => expect(w.texto(p, "#cpo-preparar")).toContain("volvé a cargar la página"));
      vi.doUnmock("./campana-cuenta-lista");
      await m.correr(15_000);
      p.pintar();
      await vi.waitFor(() => expect(p.raiz.querySelector("#cpo-preparar")).toBeNull());
      expect(w.vistaDe(p)).toBe("abierta");
    });

    it("cada toque en Sellar ofrece volver a cargar, y no sella sin haber mirado", async () => {
      noBaja();
      const { cerrar } = await hastaCerrarLaLista();
      await cerrar();
      for (const _toque of [1, 2]) {
        document.querySelector(".cl-no-cargo")?.remove();
        await sellar();
        expect(recargar()?.textContent).toBe("Volver a cargar");
        expect((document.getElementById("btn-freeze") as HTMLButtonElement).disabled).toBe(false);
      }
      expect(h.sealOnChain).not.toHaveBeenCalled();
      expect(h.ventanas).toEqual([]);
    });

    it.each([
      ["con una billetera propia", () => void (h.google = false)],
      ["en Prueba", () => void (h.red = "testnet")],
    ])("%s no había nada que preparar: ni se dice, ni frena el sello", async (_caso, asi) => {
      asi();
      noBaja();
      const { cerrar, p, w } = await hastaCerrarLaLista();
      await cerrar();
      await w.suelta(6);
      expect(p.raiz.querySelector("#cpo-preparar")).toBeNull();
      await sellar();
      expect(recargar()).toBeNull();
      expect(h.sealOnChain).toHaveBeenCalledTimes(1);
      expect(h.ventanas).toEqual([]);
    });
  });

  it("si el sello falla porque la sesión terminó recién, el panel ofrece entrar y el toque siguiente lo dice", async () => {
    const { cerrar, p } = await hastaCerrarLaLista();
    await cerrar();
    await yaSeMiro();
    h.sealOnChain.mockImplementation(async () => {
      h.token = null;
      throw new Error("se cortó");
    });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await sellar();
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(cedeSellar(p)).toBe(true));
    await sellar();
    expect(enElSello()).toContain("la cuenta de este evento");
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(h.ventanas).toEqual([]);
  });

  it("desde que se está sellando el panel no suma nada", async () => {
    h.token = null;
    const { cerrar, m, p } = await hastaCerrarLaLista();
    await cerrar();
    await vi.waitFor(() => expect(p.raiz.querySelector("#cpo-preparar")).not.toBeNull());
    m.deps.enPlenoSorteo = () => true;
    p.pintar();
    expect(p.raiz.querySelector("#cpo-preparar")).toBeNull();
  });
});

describe("apagado, como hoy", () => {
  it("el panel no mira la cuenta y las puertas de siempre siguen en el toque", async () => {
    vi.stubEnv("VITE_PRECIO_EMPRESA", "");
    h.token = null;
    const { cerrar, p } = await hastaCerrarLaLista();
    await cerrar();
    expect(p.raiz.querySelector("#cpo-preparar")).toBeNull();
    await sellar();
    expect(h.ventanas.length).toBeGreaterThan(0);
  });
});
