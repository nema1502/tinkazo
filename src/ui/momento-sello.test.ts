// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Aparicion, type Guardia, LO_QUE_NO_CUMPLE_CON_LA_MESA, abrirGuardia, comprobarElMomento, recorrerElToque } from "./ayuda-de-pruebas-momento";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * El momento del sorteo no se interrumpe (`docs/ux.md`, principio 9): el toque de Sellar la lista en el modo Oficial, por el camino
 * de la cuenta de Google o de una billetera propia, en cada estado de la cuenta. Corre el sello de verdad (`freeze.ts`) con sus
 * compuertas de verdad: el paso de la cuenta (`cuenta-lista-flujo.ts`), Protegé tu cuenta cuando el sello falla por la cuenta
 * (`proteger-flujo.ts`), el acceso y Se te acabaron (`sin-sorteos.ts`) y Este sorteo cuenta (`modo-ui.ts`). De mentira quedan
 * solo los bordes: el portero (un `fetch` que contesta `/cupo`), la billetera, la red de Stellar (`anchor.ts`), el ingreso del
 * proveedor (que avisa a la guardia si se lo abre) y el dibujo de la pantalla del paso, que abre una ventana con su título como
 * la de verdad. El camino de la llave lo recorre `momento-llave.test.ts`.
 *
 * Con la guardia abierta justo antes del toque (`ayuda-de-pruebas-momento.ts`), mira todo el tramo hasta un estado final: cada
 * ventana que espera a la persona se cierra como lo haría quien no quiere seguir por ahí, y se sigue mirando lo que viene. Falla
 * si aparece algo nuevo que no está anotado en `LO_QUE_HOY_NO_CUMPLE`, si algo anotado dejó de aparecer y si el toque se cuelga.
 */

const URL_DEL_PORTERO = "https://pm.ejemplo";
type Local = { activacion: "lista" | "falta" | "no-se-sabe"; proteccion: "lista" | "falta" | "no-se-sabe" | "aparato-nuevo" };

const h = vi.hoisted(() => ({
  sealOnChain: vi.fn(),
  sinPatrocinio: vi.fn(),
  sesion: { address: "GAAA", label: "Google", aMano: false } as { address: string; label: string; aMano: boolean } | null,
  billetera: null as unknown,
  nombres: ["Ana", "Beto", "Nora"] as string[],
  /** La guardia de turno: la ventana de la billetera propia y el ingreso del proveedor le avisan. */
  guardia: null as null | { anotar: Guardia["anotar"] },
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, hayModoOficial: true, network: { ...o.network, name: "mainnet", contractId: "CREAL" } };
});
vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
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
vi.mock("./sello-seguro", async (orig) => ({
  ...(await orig<typeof import("./sello-seguro")>()),
  leerPendiente: () => null,
  guardarPendiente: () => undefined,
  sellarSinDuplicar: async (inicial: { round: number; ts: number }, o: { sellar: (r: number) => Promise<unknown> }) => {
    await o.sellar(inicial.round);
    return { raffleId: 1n, txHash: "H", round: inicial.round, ts: inicial.ts };
  },
}));
// El dibujo del paso de la cuenta: una ventana con su título, como la de verdad. Qué decide abrirlo es de `cuenta-lista-flujo.ts`.
vi.mock("./cuenta-lista", async () => {
  const { abrirDialogo } = await import("./dialogo");
  const { t } = await import("../i18n");
  return { abrirCuentaLista: () => new Promise<boolean>((r) => void abrirDialogo({ titulo: t("clTitulo"), onCerrar: () => r(false) })) };
});
vi.mock("./cuenta-lista-acceso", () => ({ fuenteDelAcceso: () => "cerrado" }));
vi.mock("../stellar/wallet-pollar", () => ({
  pollarWallet: { label: "Google", tokenDeSesion: async () => null, sesionViva: () => true, pagarOrden: async () => undefined },
  puedeUsarDesbloqueo: async () => false,
  submitsItself: (w: unknown) => (w as { submitsItself?: boolean } | null)?.submitsItself === true,
}));
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => h.billetera }));
vi.mock("../contar", async (orig) => ({ ...(await orig<typeof import("../contar")>()), contar: () => undefined, contarUnaVez: () => undefined }));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 15, enEnsayo: () => false, enStand: () => false, enPractica: () => false, sinGrabar: () => false }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => h.sesion?.aMano === true,
  canAnchor: () => h.sesion !== null,
  claveDeSellar: () => "freeze",
  currentSession: () => h.sesion,
  billeteraEnOtraRed: () => false,
  frenarPorOtraRed: async () => false,
  cerrarSesion: async () => undefined,
  // Abrir el ingreso (Google o el proveedor) después del toque es algo nuevo: la guardia lo ve.
  openPicker: () => h.guardia?.anotar({ que: "proveedor", detalle: "openPicker" }),
  entrar: () => h.guardia?.anotar({ que: "proveedor", detalle: "entrar" }),
}));
vi.mock("./participants", () => ({ cerrarLista: () => undefined, olvidarBorrador: () => undefined, parseNames: () => h.nombres, setList: () => undefined }));
vi.mock("./red", () => ({
  cajaDeLaRevisionPrevia: () => false,
  chequearAntesDeSellar: async () => true,
  hayAccionDeRed: () => false,
  limpiarRed: () => undefined,
  marcarSellado: () => undefined,
  mostrarCostoAlto: async () => undefined,
  mostrarSinPatrocinio: (...a: unknown[]) => h.sinPatrocinio(...a),
  mostrarSinSaldo: async () => undefined,
  patrocinioDelError: () => null,
  soltarElToque: () => undefined,
  verLaRedTrasFallar: async () => false,
  verSinSello: async () => undefined,
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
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

/** Lo que dice `/cupo` del portero de la red principal con el cobro por uso. */
function cupo(o: { acceso: boolean; quedan?: number; sellosDelMes?: number }): Record<string, unknown> {
  const quedan = o.quedan ?? 5;
  return {
    prendido: true,
    rige: "portero",
    red: "mainnet",
    sellos: { usados: 1, max: 100, quedan: o.sellosDelMes ?? 99 },
    sorteos: { usados: 1, max: 100, quedan: 99 },
    liberaEn: Date.UTC(2027, 0, 1),
    oficial: { acceso: o.acceso, ...(o.acceso ? { sorteos: { quedan, proximoVence: quedan > 0 ? { fecha: Date.UTC(2027, 0, 14), cuantos: quedan } : null } } : {}) },
  };
}

/** El portero de mentira: `/cupo` contesta lo de este caso, y lo demás no existe. */
function portero(respuesta: Record<string, unknown>): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: string) => {
      if (String(u).includes("/v1/patrocinio/cupo")) return new Response(JSON.stringify(respuesta), { status: 200, headers: { "Content-Type": "application/json" } });
      return new Response("{}", { status: 404, headers: { "Content-Type": "application/json" } });
    }),
  );
}

/** La billetera de la cuenta de Google, con lo que guarda este aparato y lo que contesta el proveedor. */
function cuentaDeGoogle(local: Local, remoto: Local = local): void {
  h.sesion = { address: "GAAA", label: "Google", aMano: false };
  h.billetera = { address: "GAAA", kind: "pollar", submitsItself: true, estadoOficialLocal: () => local, estadoOficial: async () => remoto };
}

const PAGINA = readFileSync(join(process.cwd(), "index.html"), "utf8");

/** La herramienta de verdad (`index.html`), con el premio y un ganador. */
function armarPagina(): void {
  document.body.innerHTML = new DOMParser().parseFromString(PAGINA, "text/html").body.innerHTML;
  ($("prize") as HTMLInputElement).value = "Una pizza";
  ($("nw") as HTMLInputElement).value = "1";
  Element.prototype.scrollIntoView = () => undefined;
}
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

/** Ya confirmó Este sorteo cuenta en este navegador. */
const yaConfirmo = (): void => localStorage.setItem("tinkazo.oficial.confirmado", "1");

/** Cómo quedó el tramo: sellada y esperando, o frenada con el motivo que se ve. */
type Final = { tipo: "sellada" } | { tipo: "frenada"; motivo: string };

/**
 * El toque de Sellar la lista con la guardia abierta, mirando todo el tramo hasta un estado final (`recorrerElToque`). Nunca espera
 * un tiempo fijo: si el toque se cuelga, la prueba lo dice con lo que quedó a la vista.
 */
async function tocarSellar(o: { billeteraPermitida?: boolean } = {}): Promise<{ apariciones: Aparicion[]; final: Final; cerradas: string[] }> {
  const { freeze } = await import("./freeze");
  const { app } = await import("../state");
  const guardia = abrirGuardia({ billeteraPermitida: o.billeteraPermitida === true, teclas: true });
  h.guardia = guardia;
  const estado = (): string => `Sellar dice ${$("btn-freeze").textContent?.trim() ?? ""}${($("btn-freeze") as HTMLButtonElement).disabled ? " (apagado)" : ""}. La línea del sello: ${$("seal-status").textContent?.replace(/\s+/g, " ").trim() || "vacía"}`;
  try {
    const tramo = await recorrerElToque(() => freeze(), { motivo: estado });
    if (tramo.error) throw tramo.error;
    const final: Final = app.frozen ? { tipo: "sellada" } : { tipo: "frenada", motivo: [...tramo.cerradas, $("seal-status").textContent?.replace(/\s+/g, " ").trim() ?? ""].filter(Boolean).join(" | ") };
    return { apariciones: guardia.soltar(), final, cerradas: tramo.cerradas };
  } finally {
    h.guardia = null;
    guardia.soltar();
  }
}

sinIntervalosSueltos();

const almacenes = ["localStorage", "sessionStorage"] as const;
const almacenesDeVerdad = almacenes.map((n) => [n, Object.getOwnPropertyDescriptor(window, n)] as const);

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_ALTA", "1");
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", URL_DEL_PORTERO);
  vi.stubEnv("VITE_RAMPA", "pollar");
  vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
  localStorage.clear();
  sessionStorage.clear();
  h.sealOnChain.mockReset();
  h.sealOnChain.mockImplementation(async () => {
    // Una billetera propia pide aprobar el sello en su ventana: vale antes del show.
    if (h.sesion?.aMano) h.guardia?.anotar({ que: "billetera", detalle: "aprobar el sello" });
    return { raffleId: 1n, txHash: "H" };
  });
  h.sinPatrocinio.mockReset();
  h.sinPatrocinio.mockResolvedValue(undefined);
  h.nombres = ["Ana", "Beto", "Nora"];
  armarPagina();
  vi.spyOn(performance, "now").mockReturnValue(10_000);
  const { app } = await import("../state");
  app.frozen = null;
  app.drawn = null;
});

afterEach(() => {
  delete document.body.dataset.ficha;
  for (const [n, d] of almacenesDeVerdad) if (d) Object.defineProperty(window, n, d);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.querySelectorAll(".modal-back").forEach((e) => e.remove());
});

describe("el toque de Sellar la lista, con la cuenta de Google", () => {
  it("con todo en regla, nada aparece y la lista se sella", async () => {
    cuentaDeGoogle({ activacion: "lista", proteccion: "lista" });
    portero(cupo({ acceso: true }));
    yaConfirmo();
    const r = await tocarSellar();
    comprobarElMomento("sellar con todo en regla", r.apariciones);
    expect(r.final).toEqual({ tipo: "sellada" });
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("con una cuenta nueva", async () => {
    cuentaDeGoogle({ activacion: "falta", proteccion: "falta" });
    portero(cupo({ acceso: false }));
    yaConfirmo();
    const r = await tocarSellar();
    comprobarElMomento("sellar con una cuenta nueva", r.apariciones);
    expect(r.final.tipo).toBe("frenada");
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("con la cuenta de antes en un aparato nuevo", async () => {
    // El aparato no sabe nada de la cuenta, y el proveedor pide confirmar este navegador. Tampoco recuerda Este sorteo cuenta.
    cuentaDeGoogle({ activacion: "no-se-sabe", proteccion: "no-se-sabe" }, { activacion: "lista", proteccion: "aparato-nuevo" });
    portero(cupo({ acceso: true }));
    const r = await tocarSellar();
    comprobarElMomento("sellar con la cuenta de antes en un aparato nuevo", r.apariciones);
    expect(r.final.tipo).toBe("frenada");
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("en un navegador sin almacenamiento", async () => {
    cuentaDeGoogle({ activacion: "lista", proteccion: "lista" });
    portero(cupo({ acceso: true }));
    for (const n of almacenes) {
      Object.defineProperty(window, n, {
        configurable: true,
        get() {
          throw new DOMException("El navegador no deja guardar nada", "SecurityError");
        },
      });
    }
    const r = await tocarSellar();
    comprobarElMomento("sellar en un navegador sin almacenamiento", r.apariciones);
    expect(r.final.tipo).toBe("frenada");
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("sin sorteos", async () => {
    cuentaDeGoogle({ activacion: "lista", proteccion: "lista" });
    portero(cupo({ acceso: true, quedan: 0 }));
    yaConfirmo();
    const r = await tocarSellar();
    comprobarElMomento("sellar sin sorteos", r.apariciones);
    expect(r.final.tipo).toBe("frenada");
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("sin acceso", async () => {
    cuentaDeGoogle({ activacion: "lista", proteccion: "lista" });
    portero(cupo({ acceso: false }));
    yaConfirmo();
    const r = await tocarSellar();
    comprobarElMomento("sellar sin acceso", r.apariciones);
    expect(r.final.tipo).toBe("frenada");
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("con el tope del mes: un error que frena, en la caja de la red", async () => {
    cuentaDeGoogle({ activacion: "lista", proteccion: "lista" });
    portero(cupo({ acceso: true, sellosDelMes: 0 }));
    yaConfirmo();
    const r = await tocarSellar();
    comprobarElMomento("sellar con el tope del mes", r.apariciones);
    expect(r.final.tipo).toBe("frenada");
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.sinPatrocinio).toHaveBeenCalledWith(expect.objectContaining({ motivo: "cupo-cuenta" }));
  });

  it("el sello falla porque a la cuenta le falta un paso: Protegé tu cuenta se abre después del toque", async () => {
    // La cuenta parecía lista, y el proveedor contesta al firmar que le falta una forma de recuperarla (`proteger-flujo.ts`).
    cuentaDeGoogle({ activacion: "lista", proteccion: "lista" });
    portero(cupo({ acceso: true }));
    yaConfirmo();
    h.sealOnChain.mockRejectedValue(new Error("SDK_WALLET_RECOVERY_REQUIRED"));
    const r = await tocarSellar();
    comprobarElMomento("sellar y el sello pide proteger la cuenta", r.apariciones);
    expect(r.final.tipo).toBe("frenada");
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });
});

describe("el toque de Sellar con la mesa por momentos (?ficha=momentos)", () => {
  /** La mesa armada: la sección que pone `momentos.ts`, con la tecla de siempre adentro. */
  const conLaMesa = (): void => {
    document.body.dataset.ficha = "momentos";
    const mesa = document.createElement("section");
    mesa.id = "momento-mesa";
    $("tecla").before(mesa);
    mesa.append($("tecla"));
  };

  it("la primera vez en Oficial, sin poder recordar nada: Este sorteo cuenta no se abre y la lista se sella", async () => {
    conLaMesa();
    cuentaDeGoogle({ activacion: "lista", proteccion: "lista" });
    portero(cupo({ acceso: true }));
    for (const n of almacenes) {
      Object.defineProperty(window, n, {
        configurable: true,
        get() {
          throw new DOMException("El navegador no deja guardar nada", "SecurityError");
        },
      });
    }
    const r = await tocarSellar();
    comprobarElMomento("sellar en un navegador sin almacenamiento", r.apariciones, LO_QUE_NO_CUMPLE_CON_LA_MESA);
    expect(r.cerradas).toEqual([]);
    expect(r.final).toEqual({ tipo: "sellada" });
  });

  it("sin sorteos, y sin que se supiera: ninguna ventana, una línea junto a la tecla que dice que no se selló", async () => {
    conLaMesa();
    cuentaDeGoogle({ activacion: "lista", proteccion: "lista" });
    portero(cupo({ acceso: true, quedan: 0 }));
    const r = await tocarSellar();
    comprobarElMomento("sellar sin sorteos", r.apariciones, LO_QUE_NO_CUMPLE_CON_LA_MESA);
    expect(r.cerradas).toEqual([]);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect($("mesa-linea").textContent).toBe("No te alcanzan los sorteos. Este todavía no se selló.");
    expect($("mesa-linea").getAttribute("role")).toBe("status");
  });
});

describe("el toque de Sellar la lista, con una billetera propia", () => {
  it("solo aparece la aprobación de la billetera ya conectada, que vale antes del show", async () => {
    h.sesion = { address: "GPROPIA", label: "Varial", aMano: true };
    h.billetera = { address: "GPROPIA", kind: "freighter", submitsItself: false };
    portero(cupo({ acceso: true }));
    yaConfirmo();
    const r = await tocarSellar({ billeteraPermitida: true });
    comprobarElMomento("sellar con una billetera propia", r.apariciones);
    expect(r.final).toEqual({ tipo: "sellada" });
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("la guardia la ve: sin permiso, la misma aprobación cuenta como algo nuevo", async () => {
    h.sesion = { address: "GPROPIA", label: "Varial", aMano: true };
    h.billetera = { address: "GPROPIA", kind: "freighter", submitsItself: false };
    portero(cupo({ acceso: true }));
    yaConfirmo();
    const r = await tocarSellar();
    expect(r.apariciones.map((a) => a.que)).toEqual(["billetera"]);
  });
});
