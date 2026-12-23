// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_PASO_CUPON } from "../stellar/cupon-paso-guardado";

/**
 * Cuándo se abre «Dejá tu cuenta lista» (`cuenta-lista-flujo.ts`). En Prueba, con Freighter, en la demo y en el ensayo,
 * nada cambia: todo sigue sin bajar la pantalla del paso. En modo Oficial con una cuenta de Google o de correo, el paso
 * se abre al entrar si falta algo, el sello revisa con tope y el sorteo mira solo la memoria.
 */

type Local = { activacion: "lista" | "falta" | "no-se-sabe"; proteccion: "lista" | "no-se-sabe" };

const h = vi.hoisted(() => ({
  red: "mainnet" as "mainnet" | "testnet",
  sinGrabar: false,
  practica: false,
  app: { frozen: null as unknown, drawn: null as unknown },
  nombres: [] as string[],
  cargoPaso: false,
  /** La descarga del paso falla: la importación se rechaza, como con el wifi de un evento cortado. */
  pasoRoto: false,
  modo: { sale: true, puede: true, real: false } as { sale: boolean; puede: boolean; real: boolean },
  abrir: vi.fn(),
  billetera: null as unknown,
  /** El correo de la sesión: una sesión retomada de Google lo trae después de la dirección. */
  mail: "ana@mail.com" as string | undefined,
  local: { activacion: "lista", proteccion: "lista" } as { activacion: string; proteccion: string },
  estado: vi.fn(),
  soltar: vi.fn(),
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return { ...o.network, name: h.red };
    },
  };
});
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => h.sinGrabar, enPractica: () => h.practica }));
vi.mock("../state", () => ({ app: h.app }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => h.billetera }));
/**
 * El paso. La descarga fallida no se arma con `vi.doMock`, porque eso solo deja el cambio en una cola que aplica la
 * próxima descarga de cualquier módulo: si otra importación suelta se la lleva y no terminó de registrarla, el caso ve el
 * simulacro viejo (la falla de a ratos, solo con la máquina cargada). Acá lo decide `h.pasoRoto`, leído en el momento. Al
 * resolver `await import()` el motor lee `then` del módulo: ahí se anota que se bajó (en cada importación) y, si el paso
 * está roto, se lanza y la importación se rechaza igual que una descarga cortada.
 */
vi.mock("./cuenta-lista", () => ({
  get then() {
    h.cargoPaso = true;
    if (h.pasoRoto) throw new TypeError("Failed to fetch dynamically imported module");
    return undefined;
  },
  abrirCuentaLista: (...a: unknown[]) => h.abrir(...a),
}));
vi.mock("../stellar/wallet-pollar", () => ({ pollarWallet: { label: "Google" }, puedeUsarDesbloqueo: async () => false }));
vi.mock("./wallet-ui", () => ({
  currentSession: () => ({ address: "GAAA", ...(h.mail ? { mail: h.mail } : {}) }),
  estadoDeLaCuenta: () => ({ estado: "dentro", via: "google", nombre: "Ana", inicial: "A", foto: "", direccion: "GAAA" }),
  cerrarSesion: async () => undefined,
  entrar: async () => undefined,
  openPicker: async () => undefined,
}));
vi.mock("./modo-ui", async (orig) => {
  const real = await orig<typeof import("./modo-ui")>();
  return {
    pasarAModo: (...args: Parameters<typeof real.pasarAModo>) => (h.modo.real ? real.pasarAModo(...args) : h.modo.sale),
    puedeCambiarDeModo: () => h.modo.puede,
    haceFaltaConfirmar: () => false,
    yaConfirmoPrimerOficial: () => true,
    marcarPrimerOficial: () => undefined,
  };
});
vi.mock("./participants", () => ({ parseNames: () => h.nombres }));
vi.mock("./freeze", () => ({ freeze: async () => undefined }));
vi.mock("@stellar/stellar-sdk", () => ({}));
vi.mock("./pantalla-completa", () => ({ soltarPantallaCompleta: () => h.soltar() }));

const pollar = (local: Local) => ({ submitsItself: true, address: "GAAA", label: "Google", estadoOficialLocal: () => local, estadoOficial: (...a: unknown[]) => h.estado(...a) });
const freighter = { submitsItself: false, address: "GAAA" };
const TODO = { activacion: "lista", proteccion: "lista", correoConfirmado: false, tieneLlaves: false, unicoNavegador: false, correoDeLaCuenta: null };

beforeEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  h.red = "mainnet";
  h.sinGrabar = false;
  h.practica = false;
  h.app.frozen = null;
  h.app.drawn = null;
  h.nombres = [];
  h.cargoPaso = false;
  h.pasoRoto = false;
  h.abrir.mockReset();
  h.abrir.mockResolvedValue(true);
  h.estado.mockReset();
  h.estado.mockResolvedValue({ ...TODO });
  h.billetera = pollar({ activacion: "lista", proteccion: "lista" });
  h.mail = "ana@mail.com";
  h.modo.sale = true;
  h.modo.puede = true;
  h.modo.real = false;
  document.body.innerHTML = "";
  sessionStorage.clear();
});

const flujo = () => import("./cuenta-lista-flujo");

describe("donde no aplica, nada cambia", () => {
  it.each([
    ["en Prueba", () => (h.red = "testnet")],
    ["con Freighter", () => (h.billetera = freighter)],
    ["en la demo o el ensayo", () => (h.sinGrabar = true)],
    ["sin sesión", () => (h.billetera = null)],
  ])("%s: sellar y sortear siguen, al entrar no se abre nada, y no se baja la pantalla del paso", async (_, armar) => {
    armar();
    h.billetera = h.billetera === freighter || h.billetera === null ? h.billetera : pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    const f = await flujo();
    expect(f.aplica()).toBe(false);
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(await f.cuentaListaParaGrabar("sorteo")).toBe(true);
    expect(await f.revisarCuentaOficial("entrada")).toBe(false);
    expect(f.faltaEnLaMemoria()).toBe(false);
    expect(await f.abrirParaElError("sello", null)).toBe(false);
    expect(h.estado).not.toHaveBeenCalled();
    expect(h.abrir).not.toHaveBeenCalled();
    expect(h.cargoPaso).toBe(false);
  });
});

describe("el sello en modo Oficial", () => {
  it("con todo listo en memoria, sigue sin preguntar nada", async () => {
    const f = await flujo();
    const alRevisar = vi.fn();
    expect(await f.cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
    expect(alRevisar).not.toHaveBeenCalled();
  });

  it("sin memoria, revisa (el botón dice «Revisando…») y sigue si está lista", async () => {
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    const f = await flujo();
    const alRevisar = vi.fn();
    expect(await f.cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    expect(alRevisar.mock.calls).toEqual([[true], [false]]);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("si falta algo, abre el paso para el sello y devuelve lo que la persona eligió", async () => {
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    h.abrir.mockResolvedValue(false);
    const f = await flujo();
    const volverA = document.createElement("button");
    expect(await f.cuentaListaParaGrabar("sello", { volverA })).toBe(false);
    expect(h.abrir).toHaveBeenCalledTimes(1);
    const op = h.abrir.mock.calls[0]?.[2] as { para: string; inicial: { proteccion: string }; volverA: unknown };
    expect(op.para).toBe("sello");
    expect(op.inicial.proteccion).toBe("falta");
    expect(op.volverA).toBe(volverA);
  });

  it("Volver a cargar del paso deja la herramienta abierta antes de recargar", async () => {
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    h.abrir.mockResolvedValue(false);
    const f = await flujo();
    await f.cuentaListaParaGrabar("sello");
    const salidas = h.abrir.mock.calls[0]?.[1] as { recargar?: () => void };
    expect(typeof salidas.recargar).toBe("function");
    document.body.dataset.vista = "app";
    document.body.dataset.tab = "nuevo";
    history.replaceState(null, "", "/");
    // jsdom no navega: avisa que no está implementado, y lo que importa es la dirección que queda.
    const aviso = vi.spyOn(console, "error").mockImplementation(() => undefined);
    salidas.recargar?.();
    aviso.mockRestore();
    expect(location.hash).toBe("#sortear");
    history.replaceState(null, "", "/");
  });

  it("las salidas a Prueba del paso devuelven lo que contesta el módulo del modo", async () => {
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    h.abrir.mockResolvedValue(false);
    const f = await flujo();
    await f.cuentaListaParaGrabar("sello");
    const salidas = h.abrir.mock.calls[0]?.[1] as { pasarAPrueba: () => boolean; puedePasarAPrueba: () => boolean };
    h.modo.sale = false;
    expect(salidas.pasarAPrueba()).toBe(false);
    h.modo.sale = true;
    expect(salidas.pasarAPrueba()).toBe(true);
    h.modo.puede = false;
    expect(salidas.puedePasarAPrueba()).toBe(false);
    h.modo.puede = true;
    expect(salidas.puedePasarAPrueba()).toBe(true);
  });

  it("la salida delegada con la guarda cerrada devuelve falso", async () => {
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    h.abrir.mockResolvedValue(false);
    const f = await flujo();
    await f.cuentaListaParaGrabar("sello");
    const salidas = h.abrir.mock.calls[0]?.[1] as { pasarAPrueba: () => boolean };
    // La guarda de verdad cierra con un sorteo sellado sin sortear. Que un `false` no cuente la etapa de Prueba lo prueba
    // `cuenta-lista.test.ts`, que es donde está el clic que cuenta.
    h.modo.real = true;
    h.app.frozen = { round: 1 };
    h.app.drawn = null;
    expect(salidas.pasarAPrueba()).toBe(false);
  });

  it("el correo de la sesión se lee cuando el paso lo necesita: una sesión retomada lo trae después de abrirse", async () => {
    h.mail = undefined;
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    h.abrir.mockResolvedValue(false);
    const f = await flujo();
    await f.cuentaListaParaGrabar("sello");
    const op = h.abrir.mock.calls[0]?.[2] as { correo?: unknown };
    const leer = (): unknown => (typeof op.correo === "function" ? (op.correo as () => unknown)() : op.correo);
    expect(leer()).toBeUndefined();
    // Llegó el perfil de la cuenta: el paso ya abierto tiene que ver el correo, sin que nadie lo escriba.
    h.mail = "ana@mail.com";
    expect(leer()).toBe("ana@mail.com");
  });

  it("si no se pudo saber en 4 segundos, abre el paso igual", async () => {
    vi.useFakeTimers();
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    h.estado.mockReturnValue(new Promise(() => undefined));
    const f = await flujo();
    const p = f.cuentaListaParaGrabar("sello");
    await vi.advanceTimersByTimeAsync(4_100);
    await p;
    expect(h.abrir).toHaveBeenCalledTimes(1);
    expect((h.abrir.mock.calls[0]?.[2] as { inicial: unknown }).inicial).toBeNull();
  });
});

describe("el sorteo en modo Oficial", () => {
  it("sin memoria, sigue sin preguntar: puede lanzarse solo desde la espera", async () => {
    h.billetera = pollar({ activacion: "no-se-sabe", proteccion: "no-se-sabe" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sorteo")).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
  });

  it("si la memoria dice que falta activar, abre el paso para el sorteo", async () => {
    h.billetera = pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    const f = await flujo();
    expect(f.faltaEnLaMemoria()).toBe(true);
    expect(await f.cuentaListaParaGrabar("sorteo")).toBe(true);
    expect((h.abrir.mock.calls[0]?.[2] as { para: string }).para).toBe("sorteo");
    expect(h.estado).not.toHaveBeenCalled();
  });
});

describe("al entrar y al retomar", () => {
  it("una cuenta nueva: abre enseguida, sin esperar la red", async () => {
    h.billetera = pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    const f = await flujo();
    expect(await f.revisarCuentaOficial("entrada")).toBe(true);
    await vi.waitFor(() => expect(h.abrir).toHaveBeenCalledTimes(1));
    expect(h.estado).not.toHaveBeenCalled();
    expect((h.abrir.mock.calls[0]?.[2] as { para: string }).para).toBe("entrada");
    expect(f.vaAAbrirseAlEntrar()).toBe(true);
  });

  it("con una lista lista, el final del paso sella", async () => {
    h.billetera = pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    h.nombres = ["Ana", "Beto"];
    const f = await flujo();
    await f.revisarCuentaOficial("entrada");
    await vi.waitFor(() => expect(h.abrir).toHaveBeenCalledTimes(1));
    const op = h.abrir.mock.calls[0]?.[2] as { para: string; alSeguir: unknown };
    expect(op.para).toBe("entrada-con-lista");
    expect(typeof op.alSeguir).toBe("function");
  });

  it("al retomar, nunca con la lista: el final solo cierra", async () => {
    h.billetera = pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    h.nombres = ["Ana", "Beto"];
    const f = await flujo();
    await f.revisarCuentaOficial("retomar");
    await vi.waitFor(() => expect(h.abrir).toHaveBeenCalledTimes(1));
    expect((h.abrir.mock.calls[0]?.[2] as { para: string }).para).toBe("entrada");
  });

  it("tras elegir Tengo un cupón y cambiar de modo, abre directo en el campo y consume el pedido", async () => {
    sessionStorage.setItem(CLAVE_PASO_CUPON, "1");
    const f = await flujo();
    expect(await f.revisarCuentaOficial("retomar")).toBe(true);
    await vi.waitFor(() => expect(h.abrir).toHaveBeenCalledTimes(1));
    const op = h.abrir.mock.calls[0]?.[2] as { para: string; cupon: unknown };
    expect(op.para).toBe("entrada");
    expect(op.cupon).toBe("escribir");
    expect(h.estado).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(CLAVE_PASO_CUPON)).toBeNull();
    expect(await f.revisarCuentaOficial("retomar")).toBe(false);
    expect(h.abrir).toHaveBeenCalledTimes(1);
  });

  it("con la cuenta activada: revisa de fondo y abre solo si falta algo", async () => {
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    const f = await flujo();
    expect(await f.revisarCuentaOficial("entrada")).toBe(false);
    expect(h.estado).toHaveBeenCalledTimes(1);
    h.estado.mockResolvedValue({ ...TODO, proteccion: "aparato-nuevo" });
    expect(await f.revisarCuentaOficial("entrada")).toBe(true);
    // Si no se pudo saber, no se abre: se mira al sellar.
    h.abrir.mockClear();
    h.estado.mockResolvedValue({ ...TODO, activacion: "no-se-sabe", proteccion: "no-se-sabe" });
    expect(await f.revisarCuentaOficial("retomar")).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("no se abre solo con un sorteo sellado sin sortear, ni con la espera a la vista", async () => {
    h.billetera = pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    const f = await flujo();
    h.app.frozen = { round: 1 };
    expect(await f.revisarCuentaOficial("retomar")).toBe(false);
    h.app.frozen = null;
    document.body.innerHTML = `<div class="espera"></div>`;
    expect(await f.revisarCuentaOficial("retomar")).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
  });
});

describe("cuando el sello o el sorteo fallan por la cuenta", () => {
  it("protegerLaCuenta (proteger-flujo.ts) suelta la pantalla completa y abre el paso para el sello o el sorteo", async () => {
    h.soltar.mockReset();
    const { protegerLaCuenta } = await import("./proteger-flujo");
    expect(await protegerLaCuenta(null, "draw-status")).toBe(true);
    expect(h.soltar).toHaveBeenCalledTimes(1);
    expect((h.abrir.mock.calls[0]?.[2] as { para: string }).para).toBe("sorteo");
    expect(await protegerLaCuenta(null, "seal-status")).toBe(true);
    expect((h.abrir.mock.calls[1]?.[2] as { para: string }).para).toBe("sello");
  });

  it("protegerLaCuenta con `sigue` que dice que no (arrancó otro sorteo mientras bajaba): no suelta la pantalla completa ni abre nada", async () => {
    h.soltar.mockReset();
    const { protegerLaCuenta } = await import("./proteger-flujo");
    expect(await protegerLaCuenta(null, "draw-status", () => false)).toBe(false);
    expect(h.soltar).not.toHaveBeenCalled();
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("abrirParaElError con `sigue` que dice que no: el paso ya bajado no se abre, y no avisa nada", async () => {
    const f = await flujo();
    expect(await f.abrirParaElError("sorteo", null, { sigue: () => false })).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
    expect(document.querySelector(".cl-no-cargo")).toBeNull();
  });

  it("el sorteo con `sigue` que dice que no: el paso de activar la cuenta no se abre", async () => {
    h.billetera = pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sorteo", { sigue: () => false })).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("protegerLaCuenta en Prueba no abre nada", async () => {
    h.red = "testnet";
    const { protegerLaCuenta } = await import("./proteger-flujo");
    expect(await protegerLaCuenta(null, "seal-status")).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("con la cuenta de quien ya salió en otra pestaña, el paso no se abre para sellar, el cupón ni los dólares, y cada toque lo dice. Para el sorteo ya sellado sí", async () => {
    const f = await flujo();
    const { alTocarLaCuentaQueSalio, mirarSiLaCuentaYaSalio } = await import("./cuenta-tapada");
    let dicho = 0;
    alTocarLaCuentaQueSalio(() => void dicho++);
    mirarSiLaCuentaYaSalio(() => true);
    expect(await f.abrirParaElError("sello", null)).toBe(false);
    expect(await f.abrirParaElError("sello", null, { cupon: "escribir" })).toBe(false);
    expect(await f.abrirDesdeTusDolares()).toBe(false);
    expect(await f.abrirElCupon("cuenta")).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
    expect(dicho).toBe(4);
    expect(await f.abrirParaElError("sorteo", null)).toBe(true);
    expect(h.abrir).toHaveBeenCalledTimes(1);
    expect(dicho).toBe(4);
  });

  it("abre el paso con el motivo y el botón a donde volver", async () => {
    const f = await flujo();
    const b = document.createElement("button");
    expect(await f.abrirParaElError("sorteo", b)).toBe(true);
    const op = h.abrir.mock.calls[0]?.[2] as { para: string; volverA: unknown };
    expect(op.para).toBe("sorteo");
    expect(op.volverA).toBe(b);
  });
});

describe("si el paso no se puede bajar", () => {
  const aviso = (): HTMLElement | null => document.querySelector(".cl-no-cargo");
  /** La descarga del paso falla, como en el wifi de un evento: el `import()` se rechaza. */
  /**
   * El paso no se puede bajar: la llamada de `abrirCuentaLista` falla (antes se lanzaba desde la fábrica del doMock,
   * pero una fábrica que lanza no rige igual en cada descarga repetida y bajo la carga de la batería completa el flujo
   * seguía a veces como si nada). El comportamiento cuidado no cambia: el flujo avisa con el aviso de volver a cargar y
   * devuelve false, sin abrir el paso ni seguir callado.
   */
  const romperPaso = (): void => {
    h.pasoRoto = true;
  };

  it("al sellar no sigue, pero lo dice con el aviso de volver a cargar la página", async () => {
    romperPaso();
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const f = await flujo();
    const { t } = await import("../i18n");
    expect(await f.cuentaListaParaGrabar("sello")).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
    const el = aviso();
    expect(el?.getAttribute("role")).toBe("alert");
    expect(el?.textContent).toContain(t("clNoCargo"));
    expect([...(el?.querySelectorAll("button") ?? [])].map((b) => b.textContent)).toContain(t("loginRecargar"));
  });

  it("al entrar, revisarCuentaOficial devuelve false (así la página anuncia la entrada) y deja el aviso", async () => {
    romperPaso();
    h.billetera = pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const f = await flujo();
    expect(await f.revisarCuentaOficial("entrada")).toBe(false);
    expect(aviso()).not.toBeNull();
  });

  it("si el paso del cupón no abre, conserva el pedido para la próxima carga", async () => {
    romperPaso();
    sessionStorage.setItem(CLAVE_PASO_CUPON, "1");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const f = await flujo();
    expect(await f.revisarCuentaOficial("retomar")).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(CLAVE_PASO_CUPON)).toBe("1");
    expect(aviso()).not.toBeNull();
  });

  it("al sortear, tampoco sigue en silencio", async () => {
    romperPaso();
    h.billetera = pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sorteo")).toBe(false);
    expect(aviso()).not.toBeNull();
  });

  it("el botón vuelve a cargar la página, y «Cerrar» saca el aviso", async () => {
    const { avisarQueNoCargo } = await import("./aviso-no-cargo");
    const { t } = await import("../i18n");
    const recargar = vi.fn();
    avisarQueNoCargo(recargar);
    avisarQueNoCargo(recargar);
    expect(document.querySelectorAll(".cl-no-cargo")).toHaveLength(1);
    const botones = [...(aviso()?.querySelectorAll("button") ?? [])];
    botones.find((b) => b.textContent === t("loginRecargar"))?.click();
    expect(recargar).toHaveBeenCalledTimes(1);
    botones.find((b) => b.textContent === t("loginClose"))?.click();
    expect(aviso()).toBeNull();
  });
});

describe("el acceso al modo Oficial que recibe el paso (W3)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sin el acceso por cupón en el build, cerrado: el paso no activa", async () => {
    vi.stubEnv("VITE_ALTA", "");
    vi.stubEnv("VITE_ALTA_LIBRE", "");
    const f = await flujo();
    await f.abrirParaElError("sello", null);
    expect((h.abrir.mock.calls[0]?.[2] as { acceso: unknown }).acceso).toBe("cerrado");
  });

  it("con el acceso por cupón y el portero en el build, el servidor; y «Usar un cupón» abre en el campo", async () => {
    vi.stubEnv("VITE_ALTA", "1");
    vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", "https://pm.prueba.invalid");
    const f = await flujo();
    await f.abrirParaElError("sello", null, { cupon: "escribir" });
    const op = h.abrir.mock.calls[0]?.[2] as { acceso: unknown; cupon: unknown };
    expect(typeof op.acceso).toBe("object");
    // `reclamar`: el regalo de quien entra con su cuenta, que el paso pide solo si el estado lo ofrece.
    const claves = ["canjear", "cuenta", "cuponGuardado", "estado", "guardarCupon", "olvidarCupon", "reclamar", "refrescarCupo"];
    expect(Object.keys(op.acceso as object).sort()).toEqual(claves);
    expect(op.cupon).toBe("escribir");
  });

  it("el plan B1 (VITE_ALTA_LIBRE=1): libre, como antes", async () => {
    vi.stubEnv("VITE_ALTA_LIBRE", "1");
    const f = await flujo();
    await f.abrirParaElError("sorteo", null);
    expect((h.abrir.mock.calls[0]?.[2] as { acceso: unknown }).acceso).toBe("libre");
  });
});

describe("el pago del servicio de una campaña en modo Oficial", () => {
  it("con todo listo en memoria, sigue sin preguntar nada ni abrir el paso", async () => {
    const f = await flujo();
    const alAbrir = vi.fn();
    expect(await f.cuentaListaParaGrabar("pago", { alAbrir })).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
    expect(h.abrir).not.toHaveBeenCalled();
    expect(alAbrir).not.toHaveBeenCalled();
  });

  it("sin memoria, revisa y sigue si la cuenta está lista", async () => {
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("pago")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(1);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it.each(["falta", "aparato-nuevo", "sin-forma"])("con la protección en %s abre el paso para el pago y devuelve lo que la persona eligió", async (proteccion) => {
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    h.estado.mockResolvedValue({ ...TODO, proteccion });
    h.abrir.mockResolvedValue(true);
    const f = await flujo();
    const alAbrir = vi.fn();
    expect(await f.cuentaListaParaGrabar("pago", { alAbrir })).toBe(true);
    expect(h.abrir).toHaveBeenCalledTimes(1);
    const op = h.abrir.mock.calls[0]?.[2] as { para: string; inicial: { proteccion: string }; alAbrir: unknown };
    expect(op.para).toBe("pago");
    expect(op.inicial.proteccion).toBe(proteccion);
    expect(op.alAbrir).toBe(alAbrir);
  });

  it("con la cuenta sin activar abre el paso, y si la persona lo deja, devuelve falso", async () => {
    h.billetera = pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta", proteccion: "falta" });
    h.abrir.mockResolvedValue(false);
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("pago")).toBe(false);
    expect((h.abrir.mock.calls[0]?.[2] as { para: string }).para).toBe("pago");
  });

  it("si no se pudo saber en 4 segundos, abre el paso igual", async () => {
    vi.useFakeTimers();
    h.billetera = pollar({ activacion: "lista", proteccion: "no-se-sabe" });
    h.estado.mockReturnValue(new Promise(() => undefined));
    const f = await flujo();
    const p = f.cuentaListaParaGrabar("pago");
    await vi.advanceTimersByTimeAsync(4_100);
    await p;
    expect(h.abrir).toHaveBeenCalledTimes(1);
    expect((h.abrir.mock.calls[0]?.[2] as { para: string; inicial: unknown }).para).toBe("pago");
  });

  it.each([
    ["en Prueba", () => (h.red = "testnet")],
    ["con Freighter", () => (h.billetera = freighter)],
    ["en la demo o el ensayo", () => (h.sinGrabar = true)],
    ["sin sesión", () => (h.billetera = null)],
  ])("%s: sigue sin preguntar nada y sin bajar el paso", async (_, armar) => {
    armar();
    h.billetera = h.billetera === freighter || h.billetera === null ? h.billetera : pollar({ activacion: "falta", proteccion: "no-se-sabe" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("pago")).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
    expect(h.abrir).not.toHaveBeenCalled();
    expect(h.cargoPaso).toBe(false);
  });
});
