// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://tinkazo.app/"}
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Aparicion, type Guardia, LO_QUE_NO_CUMPLE_CON_LA_MESA, abrirGuardia, comprobarElMomento, recorrerElToque } from "./ayuda-de-pruebas-momento";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * El momento del sorteo no se interrumpe (`docs/ux.md`, principio 9), con la llave de quien organiza (`VITE_LLAVE=1`, como en
 * producción): el toque de Sellar la lista de quien entró con Google, en tinkazo.app. Corre de verdad el sello (`freeze.ts`), lo de
 * la llave en el botón (`llave-sello.ts`) y la decisión del camino (`caminoDeSello`, `src/llave/camino.ts`). De mentira: el módulo
 * de la llave (lo que baja con `import()`), que decide su camino con `caminoDeSello` y dibuja sus pantallas como ventanas con los
 * textos de verdad (`src/llave/textos.ts`), el aparato, el proveedor de cuentas y la red. Lo que ese simulacro no dibuja lo anota:
 * cuando le piden preparar el aparato (que sigue con crear una llave) o abrir Google, le avisa a la guardia, y cuenta como algo
 * nuevo igual que una ventana. Pedir una llave al navegador pasa por `navigator.credentials`, que la guardia mira de verdad.
 *
 * Tres estados: la llave sin preparar (quien entró con Google por primera vez en este aparato), la llave preparada (el desbloqueo
 * vale) y la llave perdida (la cuenta de este aparato se marcó perdida desde otro entre la última lectura y el toque: el portero la
 * rechaza después del desbloqueo, y el motivo va en una línea arriba de la tecla, con su acción, nunca en una pantalla encima, #608).
 * La llave perdida se mira también con el ingreso propio prendido y la sesión propia, como en producción: el simulacro olvida la
 * cuenta como la llave de verdad, y otro caso la saca del almacén justo antes del toque (otra pestaña la olvidó).
 */

const h = vi.hoisted(() => ({
  sealOnChain: vi.fn(),
  nombres: ["Ana", "Beto", "Nora"] as string[],
  /** El módulo de la llave, ya bajado. */
  cargado: null as unknown,
  modulo: null as unknown,
  /** Cómo termina el sello con la llave después del desbloqueo. */
  desenlace: { tipo: "fallo", fallo: "F5b-perdida" } as Record<string, unknown>,
  /** Qué pantalla de la llave se abrió. */
  pantallas: [] as string[],
  /** La lista que recibió la llave al tocar Sellar. */
  lista: null as unknown,
  /** La guardia de turno: el simulacro de la llave y el ingreso del proveedor le avisan. */
  guardia: null as null | { anotar: Guardia["anotar"] },
  /** Quién está adentro: la cuenta del proveedor con Google, o la sesión del ingreso propio. */
  sesion: { address: "GAAA", label: "Google", mail: "ana@example.org" } as { address: string; label: string; mail?: string },
  /** Lo que se llevó a la vista después de un error del sello (`verError`). */
  vistos: [] as string[],
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, hayModoOficial: true, network: { ...o.network, name: "mainnet", contractId: "CREAL" } };
});
vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async () => undefined,
  hideTxStatus: () => undefined,
  margenParaAprobar: async () => 0,
  pagaElPortero: async () => false,
  precargarParaElSorteo: () => undefined,
  resolverSelloEnLaRed: async () => null,
  sealOnChain: (...a: unknown[]) => h.sealOnChain(...a),
  selloSinGrabar: () => false,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sello-seguro", async (orig) => ({ ...(await orig<typeof import("./sello-seguro")>()), leerPendiente: () => null, guardarPendiente: () => undefined }));
// La cuenta del proveedor de quien entró con Google, sin activar: así el camino puede ofrecer preparar el aparato.
vi.mock("../stellar/wallet-pollar", () => ({
  pollarWallet: {
    label: "Google",
    estadoOficialLocal: () => ({ activacion: "falta", proteccion: "falta" }),
    estadoOficial: async () => ({ activacion: "falta", proteccion: "falta" }),
    tokenDeSesion: async () => null,
    sesionViva: () => true,
  },
  puedeUsarDesbloqueo: async () => false,
}));
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => null }));
// Este aparato sirve para la llave: una compu con bloqueo de pantalla, fuera de una app.
vi.mock("../llave/dispositivo", async (orig) => {
  const aparato = { enApp: false, puedeSellar: true, tipo: "compu" as const };
  return { ...(await orig<typeof import("../llave/dispositivo")>()), revisarAparato: async () => aparato, aparatoYaMirado: () => aparato };
});
// El módulo de la llave baja con la página quieta, como en la página de verdad.
vi.mock("../llave/carga", () => ({
  cargarLlave: async () => (h.cargado = h.modulo),
  llaveCargada: () => h.cargado,
  precargarLlave: () => void (h.cargado = h.modulo),
}));
vi.mock("./bolsa-del-portero", () => ({ preguntarLaBolsaUnica: async () => "no-se-sabe" }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", async (orig) => ({ ...(await orig<typeof import("../contar")>()), contar: () => undefined, contarUnaVez: () => undefined }));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 15, enEnsayo: () => false, enStand: () => false, enPractica: () => false, sinGrabar: () => false }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => false,
  canAnchor: () => true,
  claveDeSellar: () => "freeze",
  currentSession: () => h.sesion,
  estadoDeLaCuenta: () => ({ estado: "dentro" }),
  billeteraEnOtraRed: () => false,
  frenarPorOtraRed: async () => false,
  cerrarSesion: async () => undefined,
  // Abrir el ingreso (Google o el proveedor) después del toque es algo nuevo: la guardia lo ve.
  openPicker: () => h.guardia?.anotar({ que: "proveedor", detalle: "openPicker" }),
  entrar: () => h.guardia?.anotar({ que: "proveedor", detalle: "entrar" }),
}));
vi.mock("./participants", () => ({ cerrarLista: () => undefined, olvidarBorrador: () => undefined, parseNames: () => h.nombres, setList: () => undefined, listaBloqueada: () => false }));
vi.mock("./red", () => ({
  cajaDeLaRevisionPrevia: () => false,
  chequearAntesDeSellar: async () => true,
  hayAccionDeRed: () => false,
  limpiarRed: () => undefined,
  marcarSellado: () => undefined,
  mostrarCostoAlto: async () => undefined,
  mostrarSinPatrocinio: async () => undefined,
  mostrarSinSaldo: async () => undefined,
  patrocinioDelError: () => null,
  verLaRedTrasFallar: async () => false,
  verSinSello: async () => undefined,
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: (m: HTMLElement) => void h.vistos.push(m.id) }));
vi.mock("./qr", () => ({ precargarQr: async () => undefined }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => false }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined, puede3D: () => false, usa3D: () => false, usePixi: () => true }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: () => undefined }));
vi.mock("./recomendar", () => ({ juegoPorDefecto: () => "race", juegoSiguiente: () => "race", rangoParaLeer: () => [0, 0], rangoVisible: () => [0, 0], recomendar: () => ({ games: [] }) }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("../logo-guardado", () => ({ logoParaSellar: () => null }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined, historyOf: () => [] }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

/**
 * El módulo de la llave de mentira. Su camino es el de verdad (`caminoDeSello`, con lo que la página y este aparato saben), y sus
 * pantallas son ventanas con los textos de verdad: P0a (Confirmá que sos vos, la primera de preparar el aparato) y la de cada fallo.
 * El toque de sellar pide el desbloqueo a `navigator.credentials.get`, como la llave de verdad.
 */
async function moduloDeLaLlave(): Promise<unknown> {
  const { caminoDeSello } = await import("../llave/camino");
  const { hayCuentaGuardada, ahoraNoVigente } = await import("../llave/sin-resolver");
  const { textoDeLaLlave } = await import("../llave/textos");
  const { abrirDialogo } = await import("./dialogo");
  const texto = (k: Parameters<typeof textoDeLaLlave>[0]): string => textoDeLaLlave(k, "es");
  const ventana = (titulo: string, linea: string, principal: string): void => {
    h.pantallas.push(titulo);
    const d = abrirDialogo({ titulo });
    d.cuerpo.textContent = linea;
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = principal;
    d.pie.append(b);
  };
  return {
    contextoDelArmado: () => null,
    olvidarSesiones: () => undefined,
    laLlaveDeLaPagina: (_ctx: unknown, deps: { persona: () => string | null; aparato?: { enApp: boolean; puedeSellar: boolean; tipo: "celular" | "compu" } }) => ({
      contexto: {},
      camino: (d: { ingreso: "google"; redDeLaPagina: "mainnet" | "testnet"; cuentaDelProveedorActiva: boolean; yaSello: boolean; bolsaUnica?: boolean }) =>
        caminoDeSello({
          redDeLaLlave: "mainnet",
          seOfreceAca: true,
          redDeLaPagina: d.redDeLaPagina,
          ingreso: d.ingreso,
          cuentaEnEsteAparato: hayCuentaGuardada(d.redDeLaPagina, localStorage, deps.persona()),
          aparato: deps.aparato ?? null,
          cuentaDelProveedorActiva: d.cuentaDelProveedorActiva,
          yaSello: d.yaSello,
          ahoraNo: ahoraNoVigente(d.redDeLaPagina, Date.now(), deps.persona(), localStorage),
          bolsaUnica: d.bolsaUnica === true,
        }),
      vigilar: () => undefined,
      estadoDelBoton: () => "listo",
      sinRevision: () => false,
      tocarSellar: (lista: unknown, _alDesbloquear: () => void, _alPreguntar?: () => void, alPedirDesbloqueo?: () => void) => {
        h.lista = lista;
        const pedido = navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32), allowCredentials: [], userVerification: "required" } }).catch(() => null);
        alPedirDesbloqueo?.();
        return pedido.then(() => ({ tipo: "enviado" }));
      },
      // Como la llave de verdad: con la cuenta rechazada por perdida, este aparato la olvida.
      seguirSello: async () => {
        if (h.desenlace.fallo === "F5b-perdida") localStorage.removeItem("tinkazo.llave.mainnet.cuentas");
        return h.desenlace;
      },
      // Preparar el aparato sigue con Google (P0a) y con crear una llave: el simulacro lo anota antes de dibujar su primera pantalla.
      abrirAparato: () => {
        h.guardia?.anotar({ que: "preparar-aparato", detalle: "abrirAparato" });
        ventana(texto("llP0aTitulo"), texto("llP0aLinea"), texto("llP0BotonCompu"));
      },
      mostrarFallo: (f: string) => (f === "F5b-perdida" ? ventana(texto("llF5bTituloCompu"), texto("llF5bPerdidaLinea"), texto("llP0BotonCompu")) : ventana(f, f, texto("llProbarDeNuevo"))),
      recibirRegalo: async () => ({ tipo: "no" }),
      lineaSinResolver: () => "",
      texto,
      meta: (s: string) => s,
      cuentaDeEsteAparato: () => (hayCuentaGuardada("mainnet", localStorage, deps.persona()) ? { cuenta: "CCUENTADEESTEAPARATO", credentialId: "x" } : null),
      refrescarMisCuentas: async () => false,
      buscarMisCuentas: () => h.guardia?.anotar({ que: "proveedor", detalle: "buscarMisCuentas" }),
      sesionConGoogle: async () => {
        h.guardia?.anotar({ que: "proveedor", detalle: "sesionConGoogle" });
        return null;
      },
      reintentarLaUnion: async () => false,
      panel: () => undefined,
    }),
  };
}

const PAGINA = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

function armarPagina(): void {
  document.body.innerHTML = new DOMParser().parseFromString(PAGINA, "text/html").body.innerHTML;
  ($("prize") as HTMLInputElement).value = "Una pizza";
  ($("nw") as HTMLInputElement).value = "1";
  Element.prototype.scrollIntoView = () => undefined;
}

/** Este aparato guarda la cuenta de sellar de quien está adentro: la llave está preparada. */
async function conLaCuentaDeEsteAparato(): Promise<void> {
  const { marcaPara } = await import("../llave/dueno");
  localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ dueno: marcaPara(h.sesion.address), cuenta: "CCUENTADEESTEAPARATO", credentialId: "x" }]));
}

/**
 * La página quieta: el botón de sellar ya se pintó, lo de la llave bajó y ya leyó lo de fondo (el aparato, Mis sorteos y la cuenta
 * del proveedor). Espera a que el botón diga el camino que se espera, sin un tiempo fijo.
 */
async function paginaQuieta(camino: "pedir-aparato" | "llave"): Promise<void> {
  const f = await import("./freeze");
  await vi.waitFor(
    () => {
      f.refreshFreezeLabel();
      expect($("btn-freeze").dataset.llaveCamino).toBe(camino);
      expect(($("btn-freeze") as HTMLButtonElement).disabled).toBe(false);
    },
    { timeout: 20_000, interval: 20 },
  );
}

/** El toque de Sellar la lista con la guardia abierta, mirando todo el tramo hasta un estado final (`recorrerElToque`). */
async function tocarSellar(o: { llavePreparada: boolean }): Promise<{ apariciones: Aparicion[]; sellada: boolean }> {
  const { freeze } = await import("./freeze");
  const { app } = await import("../state");
  const guardia = abrirGuardia({ llavePreparada: o.llavePreparada, teclas: true });
  h.guardia = guardia;
  const estado = (): string => `Sellar dice ${$("btn-freeze").textContent?.trim() ?? ""}${($("btn-freeze") as HTMLButtonElement).disabled ? " (apagado)" : ""}`;
  try {
    const tramo = await recorrerElToque(() => freeze(), { motivo: estado });
    if (tramo.error) throw tramo.error;
    return { apariciones: guardia.soltar(), sellada: app.frozen !== null };
  } finally {
    h.guardia = null;
    guardia.soltar();
  }
}

sinIntervalosSueltos();

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_ALTA", "1");
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", "https://pm.ejemplo");
  vi.stubEnv("VITE_RAMPA", "pollar");
  vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  // Un navegador con WebAuthn.
  vi.stubGlobal("PublicKeyCredential", function PublicKeyCredential() {});
  localStorage.clear();
  sessionStorage.clear();
  // Ya confirmó Este sorteo cuenta: lo que se mira es lo de la llave.
  localStorage.setItem("tinkazo.oficial.confirmado", "1");
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  h.pantallas = [];
  h.vistos = [];
  h.sesion = { address: "GAAA", label: "Google", mail: "ana@example.org" };
  h.cargado = null;
  h.modulo = await moduloDeLaLlave();
  armarPagina();
  vi.spyOn(performance, "now").mockReturnValue(10_000);
  const { app } = await import("../state");
  app.frozen = null;
  app.drawn = null;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.querySelectorAll(".modal-back").forEach((e) => e.remove());
  delete document.body.dataset.ficha;
  delete document.body.dataset.vista;
});

describe("el toque de Sellar la lista con la llave de quien organiza", () => {
  it("con la llave preparada, solo el desbloqueo, y la lista se sella", async () => {
    await conLaCuentaDeEsteAparato();
    h.desenlace = { tipo: "sellado", raffleId: 7n, hash: "ab".repeat(32), sello: { ronda: 123, cuenta: "CCUENTADEESTEAPARATO" } };
    await paginaQuieta("llave");
    const r = await tocarSellar({ llavePreparada: true });
    comprobarElMomento("sellar con la llave preparada", r.apariciones);
    expect(r.sellada).toBe(true);
    expect(h.pantallas).toEqual([]);
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("con la llave sin preparar", async () => {
    await paginaQuieta("pedir-aparato");
    const r = await tocarSellar({ llavePreparada: false });
    comprobarElMomento("sellar con la llave sin preparar", r.apariciones);
    expect(r.sellada).toBe(false);
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("con la llave sin preparar y la mesa por momentos: el toque no ofrece preparar nada", async () => {
    document.body.dataset.ficha = "momentos";
    const mesa = document.createElement("section");
    mesa.id = "momento-mesa";
    $("btn-freeze").before(mesa);
    mesa.append($("btn-freeze"));
    await paginaQuieta("pedir-aparato");
    const r = await tocarSellar({ llavePreparada: false });
    comprobarElMomento("sellar con la llave sin preparar", r.apariciones, LO_QUE_NO_CUMPLE_CON_LA_MESA);
    expect(h.pantallas).toEqual([]);
    delete document.body.dataset.ficha;
  });

  /** La mesa por momentos armada, con la herramienta abierta y esa lista en la hoja desde antes. */
  function conLaMesa(lista: string): HTMLTextAreaElement {
    document.body.dataset.ficha = "momentos";
    document.body.dataset.vista = "app";
    const mesa = document.createElement("section");
    mesa.id = "momento-mesa";
    $("btn-freeze").before(mesa);
    mesa.append($("btn-freeze"));
    const ta = $("ta") as HTMLTextAreaElement;
    ta.value = lista;
    return ta;
  }

  /** Lo que se ofrece va en el turno siguiente a la pintada. */
  const otroTurno = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  it("con la mesa por momentos, preparar el aparato se ofrece una sola vez, con la hoja vacía y la página quieta", async () => {
    const ta = conLaMesa("");
    // El cursor está en la hoja mientras se lee lo de su cuenta: espera.
    ta.focus();
    await paginaQuieta("pedir-aparato");
    await otroTurno();
    expect(h.pantallas).toEqual([]);
    ta.blur();
    await paginaQuieta("pedir-aparato");
    await vi.waitFor(() => expect(h.pantallas).toHaveLength(1));
    document.querySelectorAll(".modal-back").forEach((e) => e.remove());
    await paginaQuieta("pedir-aparato");
    await otroTurno();
    expect(h.pantallas).toHaveLength(1);
  });

  it.each([
    ["sin el ingreso propio", ""],
    ["con el ingreso propio y la cuenta del proveedor", "1"],
  ])("con la mesa por momentos, a quien ya armó la lista no se le ofrece más en esa página, tampoco al borrarla o con Otro sorteo, %s", async (_, ingreso) => {
    vi.stubEnv("VITE_INGRESO_PROPIO", ingreso);
    const ta = conLaMesa("");
    ta.focus();
    await paginaQuieta("pedir-aparato");
    ta.value = "Ana\nBeto";
    ta.blur();
    await paginaQuieta("pedir-aparato");
    await otroTurno();
    expect(h.pantallas).toEqual([]);
    ta.value = "";
    await paginaQuieta("pedir-aparato");
    await otroTurno();
    expect(h.pantallas).toEqual([]);
  });

  it.each([
    ["sin el ingreso propio", ""],
    ["con el ingreso propio y la cuenta del proveedor", "1"],
  ])("con la mesa por momentos, a quien entra con la lista ya puesta también se le ofrece, antes de sellar, %s", async (_, ingreso) => {
    vi.stubEnv("VITE_INGRESO_PROPIO", ingreso);
    conLaMesa("Ana\nBeto\nNora");
    await paginaQuieta("pedir-aparato");
    await vi.waitFor(() => expect(h.pantallas).toHaveLength(1));
  });

  it("sin la mesa y con el ingreso propio, con nombres en la lista no se ofrece, como siempre", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    conLaMesa("Ana\nBeto\nNora");
    delete document.body.dataset.ficha;
    await paginaQuieta("pedir-aparato");
    await otroTurno();
    expect(h.pantallas).toEqual([]);
  });

  it("con la llave perdida", async () => {
    // Este aparato todavía guarda su cuenta, que se marcó perdida desde otro: el portero la rechaza después del desbloqueo.
    await conLaCuentaDeEsteAparato();
    h.desenlace = { tipo: "fallo", fallo: "F5b-perdida" };
    await paginaQuieta("llave");
    const guardiaDeLaPrueba = await tocarSellar({ llavePreparada: true });
    comprobarElMomento("sellar con la llave perdida", guardiaDeLaPrueba.apariciones);
    expect(guardiaDeLaPrueba.sellada).toBe(false);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    // Ninguna pantalla encima: el motivo va en la línea de arriba de la tecla, con Preparar esta compu.
    expect(h.pantallas).toEqual([]);
    expect(document.querySelector(".modal-back")).toBeNull();
    const linea = $("seal-status");
    expect(linea.style.display).toBe("block");
    // Dice en qué quedó la lista, como la pantalla de antes, y por qué.
    expect(linea.textContent?.startsWith("La lista no se selló. Esta compu ya no puede sellar.")).toBe(true);
    const botones = [...linea.querySelectorAll("button")].map((b) => b.textContent);
    expect(botones).toEqual(["Preparar esta compu", "Sellar de otra forma"]);
    const preparar = linea.querySelector("button");
    // Quien usa lector de pantalla lo oye: la línea describe la tecla, se anuncia en la región viva y el foco va a su acción.
    expect($("btn-freeze").getAttribute("aria-describedby")?.split(" ")).toContain("seal-status-motivo");
    // Lo que describe la tecla es solo el motivo, sin el texto de los botones de la línea.
    expect($("seal-status-motivo").textContent).toBe("La lista no se selló. Esta compu ya no puede sellar.");
    expect($("btn-freeze").getAttribute("aria-describedby")?.split(" ")).not.toContain("seal-status");
    expect(document.activeElement).toBe(preparar);
    await vi.waitFor(() => expect($("cuenta-aviso").textContent).toBe("La lista no se selló. Esta compu ya no puede sellar."));
    // Y quien selló desde la barra de lo que sigue la ve: se lleva a la vista como los demás errores del sello.
    await vi.waitFor(() => expect(h.vistos).toContain("seal-status"));
    // Su toque abre la misma parte del aparato que ofrecía la pantalla de antes, ya con la sala sin esperar.
    preparar?.click();
    expect(h.pantallas).toEqual(["Confirmá que sos vos"]);
    expect($("btn-freeze").getAttribute("aria-describedby")?.split(" ")).not.toContain("seal-status-motivo");
  });
});

describe("con el foco en la tecla, que mientras está apagada lo guarda el lugar donde vive", () => {
  it("con la llave perdida, el foco va a Preparar esta compu, que es lo que lo resuelve", async () => {
    await conLaCuentaDeEsteAparato();
    h.desenlace = { tipo: "fallo", fallo: "F5b-perdida" };
    await paginaQuieta("llave");
    const { queSeOiga } = await import("./se-oye");
    const soltar = queSeOiga();
    try {
      $("btn-freeze").focus();
      const pasos: string[] = [];
      $("tecla").addEventListener("focus", () => pasos.push("tecla"));
      await tocarSellar({ llavePreparada: true });
      expect(pasos, "mientras estuvo apagada, el foco lo guardó su lugar").toEqual(["tecla"]);
      // El lugar deja de recibir el foco cuando el toque terminó de verdad.
      await vi.waitFor(() => expect($("tecla").hasAttribute("tabindex")).toBe(false));
      expect(document.activeElement?.textContent).toBe("Preparar esta compu");
    } finally {
      soltar();
    }
  });
});

describe("con el ingreso propio y la sesión propia, como en producción", () => {
  const PROPIA = { address: `tk:${"a".repeat(64)}`, label: "Tinkazo" };

  /** Lo que el ingreso leyó con la página quieta, y las acciones de la tecla: si una se abre después del toque, la guardia la ve. */
  async function conElIngreso(): Promise<void> {
    const tecla = await import("../ingreso/tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "compu", quedan: 4, delMes: false, ahoraNo: false, redCaida: false, leida: true, de: PROPIA.address });
    tecla.ponerAcciones({
      "abrir-preparar": () => h.guardia?.anotar({ que: "preparar-aparato", detalle: "abrir-preparar" }),
      "abrir-proveedor": () => h.guardia?.anotar({ que: "proveedor", detalle: "abrir-proveedor" }),
      "ofrecer-otra-forma": () => void h.pantallas.push("Otra forma de sellar"),
    });
  }

  beforeEach(() => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    h.sesion = { ...PROPIA };
  });

  it("con la llave perdida: nada aparece después del toque, la tecla queda en Preparar y la línea dice por qué hasta que el aparato vuelve a estar listo", async () => {
    await conLaCuentaDeEsteAparato();
    h.desenlace = { tipo: "fallo", fallo: "F5b-perdida" };
    await conElIngreso();
    await paginaQuieta("llave");
    const r = await tocarSellar({ llavePreparada: true });
    comprobarElMomento("sellar con la llave perdida y la sesión propia", r.apariciones);
    expect(r.sellada).toBe(false);
    expect(h.pantallas).toEqual([]);
    const btn = $("btn-freeze");
    expect(btn.dataset.momento).toBe("preparar");
    expect(btn.textContent).toBe("Preparar esta compu");
    const linea = $("seal-status");
    expect(linea.textContent?.startsWith("La lista no se selló. Esta compu ya no puede sellar.")).toBe(true);
    // La tecla ya ofrece preparar: la línea no repite ese botón, y ofrece la salida rápida de la pantalla de antes.
    expect([...linea.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Sellar de otra forma"]);
    expect(document.activeElement).toBe(btn);
    expect(btn.getAttribute("aria-describedby")?.split(" ")).toContain("seal-status-motivo");
    await vi.waitFor(() => expect($("cuenta-aviso").textContent).toBe("La lista no se selló. Esta compu ya no puede sellar."));
    // Sellar de otra forma abre su ventana, que dice a dónde va antes de ir (#792).
    linea.querySelector("button")?.click();
    expect(h.pantallas).toEqual(["Otra forma de sellar"]);
    // Se prepara el aparato por la tecla (o por cualquier camino): la línea vieja se va y la tecla vuelve a sellar.
    await conLaCuentaDeEsteAparato();
    const { refreshFreezeLabel } = await import("./freeze");
    refreshFreezeLabel();
    expect(linea.style.display).toBe("none");
    expect(btn.getAttribute("aria-describedby")?.split(" ")).not.toContain("seal-status-motivo");
    expect(btn.dataset.momento).toBeUndefined();
  });

  it("con el tope de la persona lleno desde otro aparato: su cuenta se vuelve a leer cuando el sello ya terminó, no en el medio", async () => {
    await conLaCuentaDeEsteAparato();
    h.desenlace = { tipo: "fallo", fallo: "F4b-mes", hasta: Date.now() + 3_600_000 };
    await conElIngreso();
    const tecla = await import("../ingreso/tecla");
    // La lectura de verdad (`entrada.ts`) no hace nada en el momento del sorteo: se anota en cuál se pidió.
    const enElMomento: boolean[] = [];
    tecla.ponerAcciones({ releer: () => void enElMomento.push(tecla.enElMomento()) });
    await paginaQuieta("llave");
    const r = await tocarSellar({ llavePreparada: true });
    expect(r.sellada).toBe(false);
    expect(h.pantallas).toEqual(["F4b-mes"]);
    expect(enElMomento).toEqual([false]);
  });

  it("la tecla decía Sellar y la llave se olvidó en otra pestaña justo antes del toque: el toque no abre preparar, la tecla cambia y dice por qué", async () => {
    await conLaCuentaDeEsteAparato();
    await conElIngreso();
    await paginaQuieta("llave");
    expect($("btn-freeze").dataset.momento).toBeUndefined();
    // Otra pestaña leyó el estado y la olvidó: esta todavía no se enteró.
    localStorage.removeItem("tinkazo.llave.mainnet.cuentas");
    const r = await tocarSellar({ llavePreparada: false });
    comprobarElMomento("sellar con la llave olvidada en otra pestaña", r.apariciones);
    expect(r.sellada).toBe(false);
    expect(h.pantallas).toEqual([]);
    expect($("btn-freeze").textContent).toBe("Preparar esta compu");
    expect(document.getElementById("llave-espera")?.textContent).toBe("Esta compu ya no puede sellar. Podés prepararla otra vez.");
  });

  it("la línea sigue a la tecla: con Ahora no deja de ofrecer preparar, y cuando el aparato vuelve a estar listo se va", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    const { refreshFreezeLabel } = await import("./freeze");
    await conLaCuentaDeEsteAparato();
    await conElIngreso();
    await paginaQuieta("llave");
    localStorage.removeItem("tinkazo.llave.mainnet.cuentas");
    await tocarSellar({ llavePreparada: false });
    const btn = $("btn-freeze");
    expect(document.getElementById("llave-espera")?.textContent).toBe("Esta compu ya no puede sellar. Podés prepararla otra vez.");
    // Eligió Ahora no en la pantalla de preparar: la tecla ofrece otra cosa, y la línea ya no ofrece prepararla.
    anotarAhoraNo("mainnet", Date.now(), h.sesion.address, localStorage);
    refreshFreezeLabel();
    expect(btn.dataset.momento).not.toBe("preparar");
    expect(document.getElementById("llave-espera")?.textContent).toBe("Esta compu ya no puede sellar.");
    // El aparato quedó listo otra vez (en otra pestaña, o desde Tu cuenta): la línea se va y la tecla vuelve a sellar.
    await conLaCuentaDeEsteAparato();
    refreshFreezeLabel();
    expect(btn.dataset.momento).toBeUndefined();
    expect(document.getElementById("llave-espera")).toBeNull();
    expect(btn.getAttribute("aria-describedby")?.split(" ") ?? []).not.toContain("llave-espera");
  });

  it("la tecla decía Sellar, la llave se fue y la tecla de verdad es otra que preparar: el toque tampoco abre nada", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    await conLaCuentaDeEsteAparato();
    await conElIngreso();
    await paginaQuieta("llave");
    expect($("btn-freeze").dataset.momento).toBeUndefined();
    // Otra pestaña la olvidó, y esta persona había elegido Ahora no: sin la llave, la tecla de verdad es la del proveedor.
    localStorage.removeItem("tinkazo.llave.mainnet.cuentas");
    anotarAhoraNo("mainnet", Date.now(), h.sesion.address, localStorage);
    const r = await tocarSellar({ llavePreparada: false });
    comprobarElMomento("sellar con la llave olvidada y Ahora no", r.apariciones);
    expect(r.sellada).toBe(false);
    expect(h.pantallas).toEqual([]);
    expect($("btn-freeze").dataset.momento).toBe("proveedor");
    expect(document.getElementById("llave-espera")?.textContent).toBe("Esta compu ya no puede sellar.");
  });

  it("un toque que espera para seguir solo y pierde la llave mientras tanto: ninguna pantalla después, la línea dice por qué", async () => {
    const tecla = await import("../ingreso/tecla");
    await conLaCuentaDeEsteAparato();
    await conElIngreso();
    await paginaQuieta("llave");
    // El toque de Sellar esperaba (al aparato, a la revisión) y otra pestaña olvidó la cuenta por perdida mientras tanto.
    tecla.anotarToqueQueEspera(Date.now() + 5_000);
    localStorage.removeItem("tinkazo.llave.mainnet.cuentas");
    const r = await tocarSellar({ llavePreparada: false });
    comprobarElMomento("un toque que esperaba y perdió la llave", r.apariciones);
    expect(r.sellada).toBe(false);
    expect(h.pantallas).toEqual([]);
    expect(document.querySelector(".modal-back")).toBeNull();
    expect($("btn-freeze").textContent).toBe("Preparar esta compu");
    expect(document.getElementById("llave-espera")?.textContent).toBe("Esta compu ya no puede sellar. Podés prepararla otra vez.");
  });
});

/**
 * La lista de una empresa que organiza con su cuenta de Tinkazo (#557): la cierra con la misma llave, y entre el toque y el sello no aparece
 * nada más que su desbloqueo. Si algo falta se dijo antes, en su panel, y acá tampoco se ofrece la cuenta del proveedor.
 */
describe("la lista de una campaña que se cierra con la cuenta de Tinkazo", () => {
  const ANA = `tk:${"a".repeat(64)}`;

  async function conLaCampana(premios: number): Promise<void> {
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    const huella = bytesToHex(listHash(h.nombres));
    localStorage.setItem("tinkazo.campana.org", JSON.stringify({ mainnet: { sala: { id: "AbCd1234", evento: "cafe-nora-k3f9", vence: Date.now() + 3_600_000 }, fase: "cerrada", cuenta: ANA } }));
    localStorage.setItem("tinkazo.campana.sorteos", JSON.stringify([{ evento: "cafe-nora-k3f9", red: "mainnet", contrato: "CREAL", huella, premios, organizadora: ANA, pasadaEn: Date.now() }]));
  }

  async function conLaPersona(aparato: "sirve" | "sin-bloqueo"): Promise<void> {
    const tecla = await import("../ingreso/tecla");
    // Sin ningún evento propio y con el tope del mes lleno: cerrar su campaña no sale de ahí.
    tecla.anotarDelMomento({ aparato, tipo: "compu", quedan: 0, delMes: true, ahoraNo: true, redCaida: false, leida: true, de: ANA });
    const anotar = (que: "preparar-aparato" | "proveedor", detalle: string) => () => h.guardia?.anotar({ que, detalle });
    tecla.ponerAcciones({
      "abrir-preparar": anotar("preparar-aparato", "abrir-preparar"),
      "preparar-empresa": () => void h.pantallas.push("preparar-empresa"),
      "abrir-proveedor": anotar("proveedor", "abrir-proveedor"),
      "ofrecer-proveedor": anotar("proveedor", "ofrecer-proveedor"),
      "ofrecer-campana": anotar("proveedor", "ofrecer-campana"),
    });
  }

  /** La bandera se lee al cargar los módulos: con ella puesta se cargan de nuevo, también los que otra prueba dejó bajando. */
  async function conLaBandera(valor: "1" | ""): Promise<void> {
    vi.stubEnv("VITE_EMPRESA_PROPIA", valor);
    vi.resetModules();
    h.cargado = null;
    h.modulo = await moduloDeLaLlave();
  }

  beforeEach(async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    vi.stubEnv("VITE_CAMPANAS", "1");
    h.sesion = { address: ANA, label: "Tinkazo" };
    h.lista = null;
    await conLaBandera("1");
  });

  it("solo su desbloqueo: se sella con los premios de la campaña y dice de qué evento es", async () => {
    await conLaCuentaDeEsteAparato();
    await conLaCampana(2);
    await conLaPersona("sirve");
    h.desenlace = { tipo: "sellado", raffleId: 7n, hash: "ab".repeat(32), sello: { ronda: 123, cuenta: "CCUENTADEESTEAPARATO" } };
    await paginaQuieta("llave");
    expect($("btn-freeze").dataset.momento).toBeUndefined();
    const r = await tocarSellar({ llavePreparada: true });
    comprobarElMomento("cerrar la lista de una empresa con su cuenta", r.apariciones);
    expect(r.sellada).toBe(true);
    expect(h.pantallas).toEqual([]);
    expect(h.lista).toMatchObject({ ganadores: 2, evento: "cafe-nora-k3f9" });
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("sin la bandera esa lista no va por la llave, como antes", async () => {
    await conLaBandera("");
    await conLaCuentaDeEsteAparato();
    await conLaCampana(2);
    await conLaPersona("sirve");
    const f = await import("./freeze");
    await vi.waitFor(() => {
      f.refreshFreezeLabel();
      expect($("btn-freeze").dataset.momento).toBe("campana");
    }, { timeout: 20_000, interval: 20 });
    expect(h.lista).toBeNull();
  });

  it("con el aparato sin preparar la tecla lleva a prepararlo, nunca a la cuenta del proveedor", async () => {
    await conLaCampana(2);
    await conLaPersona("sin-bloqueo");
    const f = await import("./freeze");
    await vi.waitFor(() => {
      f.refreshFreezeLabel();
      expect($("btn-freeze").dataset.momento).toBe("preparar");
    }, { timeout: 20_000, interval: 20 });
    const r = await tocarSellar({ llavePreparada: false });
    expect(r.apariciones).toEqual([]);
    expect(r.sellada).toBe(false);
    expect(h.pantallas).toEqual(["preparar-empresa"]);
  });
});
