import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RPC_LISTAS } from "../stellar/config";
import { type RpcDeMentira, redFalsa } from "../stellar/rpc-falso";

/**
 * La pantalla de la red (`red.ts`) con un documento de mentira mínimo y la red de
 * mentira con las respuestas reales del 25 de octubre de 2026: lo que no se puede
 * mirar con Chrome esta noche se mira acá. Se comprueba qué dice la caja, qué
 * dice el botón de sellar, qué hace cada toque y que "Seguir sin sello" pide confirmar.
 */

const DIR = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const SDF = RPC_LISTAS.testnet[0];
const ANKR = RPC_LISTAS.testnet[1] as string;

/* ------------------------------------------------------- un documento mínimo */

class El {
  id = "";
  className = "";
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  hijos: El[] = [];
  disabled = false;
  texto = "";
  oyentes: Record<string, Array<(e: unknown) => void>> = {};
  constructor(public tag = "div") {}
  /** Con `replaceChildren(a, b, c)` el orden de los pedazos importa (texto, <span>, texto). */
  partes: Array<El | string> | null = null;
  classList = {
    toggle: (clase: string, forzar?: boolean): boolean => {
      const resto = this.className.split(" ").filter((c) => c && c !== clase);
      const poner = forzar ?? !this.className.split(" ").includes(clase);
      this.className = (poner ? [...resto, clase] : resto).join(" ");
      return poner;
    },
    add: (clase: string): void => void this.classList.toggle(clase, true),
    remove: (clase: string): void => void this.classList.toggle(clase, false),
  };
  get textContent(): string {
    if (this.partes) return this.partes.map((p) => (typeof p === "string" ? p : p.textContent)).join("");
    return this.texto + this.hijos.map((h) => h.textContent).join("");
  }
  set textContent(v: string) {
    this.texto = v;
    this.hijos = [];
    this.partes = null;
  }
  get childElementCount(): number {
    return this.hijos.length;
  }
  append(...xs: Array<El | string>): void {
    for (const x of xs) {
      if (typeof x === "string") this.texto += x;
      else this.hijos.push(x);
    }
  }
  replaceChildren(...xs: Array<El | string>): void {
    this.hijos = xs.filter((x): x is El => typeof x !== "string");
    this.texto = "";
    this.partes = xs.length ? xs : null;
  }
  addEventListener(tipo: string, f: (e: unknown) => void): void {
    (this.oyentes[tipo] ??= []).push(f);
  }
  click(): void {
    for (const f of this.oyentes.click ?? []) f({});
  }
  setAttribute(): void {}
  focus(): void {}
  remove(): void {}
  insertAdjacentElement(): void {}
  /** Solo lo que usa red.ts: un descendiente por clase. */
  buscar(clase: string): El | null {
    for (const h of this.hijos) {
      if (h.className.split(" ").includes(clase)) return h;
      const d = h.buscar(clase);
      if (d) return d;
    }
    return null;
  }
  /** Los botones de adentro, con su texto. */
  botones(): El[] {
    return this.hijos.flatMap((h) => (h.tag === "button" ? [h] : h.botones()));
  }
}

const h = vi.hoisted(() => ({
  red: { name: "testnet" as "testnet" | "mainnet" },
  wallet: null as null | Record<string, unknown>,
  xlmBalance: vi.fn(),
  fund: vi.fn(),
  existe: vi.fn(),
  puede: true,
  /** La sesión de la página, si no es la de siempre (la del ingreso propio). */
  sesion: null as null | { label: string; address: string },
  /** Cómo está la conexión de este aparato, cuando ningún servidor contesta. */
  internet: "bien" as "bien" | "lento" | "mudo" | "sin",
  /** Lo que se avisó, con su clave. */
  avisos: [] as string[],
  /** Si a cada uno se le vio el código. */
  seVe: [] as boolean[],
  /** Cuántas veces se puso el detalle plegado. */
  detalles: 0,
  /** Cuántas veces se llevó la caja a la pantalla. */
  aLaVista: 0,
}));

vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: async () => h.internet }));
vi.mock("../errores/aviso", () => ({
  avisarError: (clave: string, _paso: string, _error: unknown, donde: unknown) => {
    h.avisos.push(clave);
    h.seVe.push(!!donde);
  },
}));

vi.mock("./wallet-ui", () => ({ canAnchor: () => h.puede, claveDeSellar: () => "freeze", currentSession: () => (h.puede ? (h.sesion ?? { address: DIR }) : null) }));
vi.mock("./anchor", () => ({ limpiarDetalle: () => undefined }));
vi.mock("./detalle-error", () => ({ ponerDetalle: () => void h.detalles++ }));
vi.mock("./siguiente", () => ({ verError: () => void h.aLaVista++ }));
// Sin grifo en mainnet.
vi.mock("../stellar/grifo", () => ({ grifoDisponible: () => h.red.name === "testnet" }));
vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return {
    ...real,
    get network() {
      const m = h.red.name === "mainnet";
      // Mainnet de mentira: el contrato de testnet (una dirección válida), y la passphrase de mainnet.
      return {
        ...real.network,
        name: h.red.name,
        rpcUrl: m ? real.RPC_LISTAS.mainnet[0] : real.network.rpcUrl,
        networkPassphrase: m ? "Public Global Stellar Network ; September 2015" : real.network.networkPassphrase,
        friendbotUrl: m ? null : real.network.friendbotUrl,
      };
    },
  };
});
vi.mock("../stellar/wallet-lite", async (orig) => {
  const real = await orig<typeof import("../stellar/wallet-lite")>();
  return { ...real, activeWallet: () => h.wallet, xlmBalance: h.xlmBalance, fundWithFriendbot: h.fund, cuentaExiste: h.existe };
});

let els: Record<string, El>;
let oyentesDoc: Record<string, Array<(e: unknown) => void>>;

function montar(): void {
  els = {};
  for (const [id, tag] of [["btn-freeze", "button"], ["red-estado", "aside"], ["red-fila", "div"], ["btn-red", "button"], ["btn-red-txt", "span"], ["names", "div"]] as const) {
    const e = new El(tag);
    e.id = id;
    els[id] = e;
  }
  (els["red-estado"] as El).style.display = "none";
  (els["btn-freeze"] as El).textContent = "Sellar la lista";
  oyentesDoc = {};
  vi.stubGlobal("document", {
    // `setLang` actualiza el idioma de la raíz también en esta prueba bilingüe.
    documentElement: { lang: "", dataset: {} },
    getElementById: (id: string) => els[id] ?? null,
    createElement: (tag: string) => new El(tag),
    querySelector: (sel: string) =>
      sel === "#red-estado .red-texto" ? (els["red-estado"] as El).buscar("red-texto") : sel === "#red-estado .red-cuenta" ? (els["red-estado"] as El).buscar("red-cuenta") : null,
    // Lo único que la herramienta tiene y este documento no: los atajos de "Cuántos ganan" (siempre ninguno).
    querySelectorAll: (): El[] => [],
    addEventListener: (tipo: string, f: (e: unknown) => void) => void (oyentesDoc[tipo] ??= []).push(f),
    dispatchEvent: (e: Event) => (oyentesDoc[e.type] ?? []).forEach((f) => f(e)),
    visibilityState: "visible",
  });
  vi.stubGlobal("MutationObserver", class { observe() {} });
  vi.stubGlobal("location", { search: "" });
}

const caja = (): El => els["red-estado"] as El;
const boton = (): El => els["btn-freeze"] as El;
const frase = (): string => caja().buscar("red-texto")?.textContent ?? "";
const visible = (): boolean => caja().style.display === "block";

/** Pone dos nombres en la lista y avisa que hay cuenta: lo que dispara el chequeo de segundo plano. */
function hayLista(n = 2): void {
  (els["names"] as El).hijos = Array.from({ length: n }, () => new El());
  for (const f of oyentesDoc["tinkazo:sesion"] ?? []) f({ detail: DIR });
}

let falsa: ReturnType<typeof redFalsa>;
function red(rpcs: Record<string, RpcDeMentira>): void {
  falsa = redFalsa(rpcs, Date.now);
  vi.stubGlobal("fetch", falsa.fetch);
}
const bien = (o: RpcDeMentira = {}): Record<string, RpcDeMentira> => ({ [SDF as string]: o, [ANKR]: {} });
const pollar = () => ({ kind: "external", address: DIR, submitsItself: true });

async function cargar(firmaSola?: () => boolean, selloEnDuda?: () => boolean) {
  vi.resetModules();
  const r = await import("./red");
  const { app } = await import("../state");
  const sellar = vi.fn(async () => undefined);
  r.iniciarRed({ sellar, ...(firmaSola ? { firmaSola } : {}), ...(selloEnDuda ? { selloEnDuda } : {}) });
  return { r, app, sellar };
}

/**
 * Los temporizadores de verdad que dejó cada prueba (el chequeo de fondo a los 900 ms, la vigilancia de
 * 60 s): el módulo se vuelve a cargar en cada prueba, pero el documento de mentira es el mismo, y un
 * temporizador viejo que se dispara a mitad de otra prueba le borra la caja. Se cancelan al terminar, y también antes de empezar: uno
 * armado entre una prueba y la otra quedaba sin anotar, y segundos después volvía a mirar la red con la de otra prueba.
 */
const sueltos: Array<{ t: ReturnType<typeof setTimeout>; i: boolean }> = [];
const setTimeoutReal = globalThis.setTimeout;
const setIntervalReal = globalThis.setInterval;

globalThis.setTimeout = ((...a: Parameters<typeof setTimeout>) => {
  const t = setTimeoutReal(...a);
  sueltos.push({ t, i: false });
  return t;
}) as typeof setTimeout;
globalThis.setInterval = ((...a: Parameters<typeof setInterval>) => {
  const t = setIntervalReal(...a);
  sueltos.push({ t, i: true });
  return t;
}) as typeof setInterval;
const cancelarSueltos = (): void => sueltos.splice(0).forEach(({ t, i }) => (i ? clearInterval : clearTimeout)(t));
afterAll(() => void Object.assign(globalThis, { setTimeout: setTimeoutReal, setInterval: setIntervalReal }));

const volverALaPestana = (): void => {
  (document as unknown as { visibilityState: string }).visibilityState = "visible";
  for (const f of oyentesDoc["visibilitychange"] ?? []) f({});
};

beforeEach(() => {
  cancelarSueltos();
  montar();
  h.red.name = "testnet";
  h.wallet = pollar();
  h.puede = true;
  h.sesion = null;
  h.internet = "bien";
  h.avisos = [];
  h.seVe = [];
  h.detalles = 0;
  h.aLaVista = 0;
  h.xlmBalance.mockReset().mockResolvedValue(0);
  // El grifo anda: la cuenta de Google ya está en la red y, al cargarla, el saldo aparece. Así la carga de fondo de antes
  // del toque no deja ningún aviso en las pruebas que no la miran; las que sí, lo cambian.
  h.fund.mockReset().mockImplementation(async () => void h.xlmBalance.mockResolvedValue(10_000));
  h.existe.mockReset().mockResolvedValue(true);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
});
afterEach(() => {
  vi.useRealTimers();
  cancelarSueltos();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const esperar = (f: () => void) => vi.waitFor(f, { timeout: 8000, interval: 20 });

describe("la red está bien", () => {
  it("verde no dice nada y el botón sigue siendo 'Sellar la lista'", async () => {
    red(bien());
    const { r } = await cargar();
    hayLista();
    // Se mira un momento después de que la lista y la cuenta están a la vista.
    await esperar(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await new Promise((x) => setTimeout(x, 100));
    expect(visible()).toBe(false);
    expect(boton().textContent).toBe("Sellar la lista");
    expect(r.hayAccionDeRed()).toBe(false);
    expect(r.alApretarSellar()).toBe(false);
  });

  it("al repintar en el stand conserva Empezar la ronda en español y en inglés", async () => {
    red(bien());
    const { r } = await cargar();
    const modo = await import("../ensayo-modo");
    const i18n = await import("../i18n");
    modo.marcarStand(true);
    try {
      i18n.setLang("es");
      r.limpiarRed();
      expect(boton().textContent).toBe("Empezar la ronda");
      i18n.setLang("en");
      r.limpiarRed();
      expect(boton().textContent).toBe("Start the round");
    } finally {
      modo.marcarStand(false);
      i18n.setLang("es");
    }
  });

  it("con una lista de un solo nombre no mira nada", async () => {
    red(bien());
    await cargar();
    hayLista(1);
    await new Promise((x) => setTimeout(x, 1200));
    expect(falsa.pedidos).toHaveLength(0);
  });

  it("sin cuenta que selle (modo libre, la demo) no mira ni muestra el botón", async () => {
    red(bien());
    h.puede = false;
    await cargar();
    hayLista();
    await new Promise((x) => setTimeout(x, 1200));
    expect(falsa.pedidos).toHaveLength(0);
    expect((els["red-fila"] as El).style.display).toBe("none");
  });

  it("con cuenta y lista la caja no dice nada, y Revisar la red está en Más opciones", async () => {
    red(bien());
    await cargar();
    hayLista();
    await esperar(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    expect((els["red-fila"] as El).style.display).toBe("");
    expect(visible()).toBe(false);
  });

  it("el botón de un toque dice 'La red está bien: podés sellar.' y se va solo", async () => {
    red(bien());
    await cargar();
    hayLista();
    (els["btn-red"] as El).click();
    await esperar(() => expect(frase()).toBe("La red está bien: podés sellar."));
    expect(caja().className).toContain("verde");
    expect(visible()).toBe(true);
  });
});

describe("la red se vigila sola mientras hay lista para sellar", () => {
  it("con la red verde se vuelve a mirar cada minuto, y un corte de después se dice en la tecla antes del toque (#576)", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(bien());
    await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(visible()).toBe(false);
    // El wifi del evento se cayó después de armar la lista, sin que nadie la tocara.
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    await vi.advanceTimersByTimeAsync(61_000);
    await vi.waitFor(() => expect(visible()).toBe(true));
    expect(boton().textContent).toBe("Probar ahora");
  });

  it("con la pestaña escondida no pregunta nada, y al volver mide enseguida", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(bien());
    await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await vi.advanceTimersByTimeAsync(1_000);
    const doc = document as unknown as { visibilityState: string };
    doc.visibilityState = "hidden";
    const n = falsa.pedidos.length;
    await vi.advanceTimersByTimeAsync(180_000);
    expect(falsa.pedidos).toHaveLength(n);
    doc.visibilityState = "visible";
    for (const f of oyentesDoc["visibilitychange"] ?? []) f({});
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(n));
  });

  it("con la caja a la vista por un problema, se vuelve a mirar y se va sola cuando la red mejora", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(visible()).toBe(true));
    red(bien());
    await vi.advanceTimersByTimeAsync(61_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
  });

  it.each(["sin-patrocinio", "sin-saldo", "costo-alto"] as const)("la vigilancia no borra ni pisa el motivo de un sello que no entró: %s", async (caso) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    const { r } = await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(visible()).toBe(true));
    if (caso === "sin-patrocinio") await r.mostrarSinPatrocinio({ motivo: "cerrado" });
    else if (caso === "sin-saldo") await r.mostrarSinSaldo();
    else await r.mostrarCostoAlto(69.2, false);
    const motivo = frase();
    const accion = boton().textContent;
    // La red sigue mal: la vigilancia no pone el corte encima del motivo.
    await vi.advanceTimersByTimeAsync(61_000);
    expect(visible(), caso).toBe(true);
    expect(frase(), caso).toBe(motivo);
    expect(boton().textContent, caso).toBe(accion);
    // La red vuelve: tampoco lo borra.
    red(bien());
    await vi.advanceTimersByTimeAsync(61_000);
    expect(visible(), caso).toBe(true);
    expect(frase(), caso).toBe(motivo);
  });
});

describe("caso 1: el sello cuesta más de lo que el patrocinador paga", () => {
  it("antes de sellar lo dice y 'Sellar con saldo de prueba' reemplaza a 'Sellar la lista'", async () => {
    red(bien({ simulacion: "caro" }));
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(visible()).toBe(true);
    expect(frase()).toBe("Hoy sellar cuesta más de lo que Tinkazo puede pagar.");
    expect(caja().className).toContain("rojo");
    expect(boton().textContent).toBe("Sellar con saldo de prueba");
    expect(boton().disabled).toBe(false);
    expect(r.hayAccionDeRed()).toBe(true);
    // 'Seguir sin sello' es secundaria, y es la única otra cosa.
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Seguir sin sello"]);
  });

  it("tocar la acción carga saldo de prueba y sella pagando con la cuenta", async () => {
    red(bien({ simulacion: "caro" }));
    // El saldo aparece cuando el grifo contesta.
    h.fund.mockImplementation(async () => void h.xlmBalance.mockResolvedValue(10_000));
    const { r, sellar } = await cargar();
    await r.chequearAntesDeSellar();
    expect(r.alApretarSellar()).toBe(true);
    await esperar(() => expect(sellar).toHaveBeenCalled());
    expect(h.fund).toHaveBeenCalledWith(DIR);
    expect(sellar).toHaveBeenCalledWith({ saltarChequeo: true, pagarConMiCuenta: true });
  });

  it("si el grifo no contesta, vuelve la caja con el motivo y no sella", async () => {
    red(bien({ simulacion: "caro" }));
    h.fund.mockRejectedValue(new Error("friendbot-failed"));
    const { r, sellar } = await cargar();
    await r.chequearAntesDeSellar();
    r.alApretarSellar();
    await esperar(() => expect(frase()).toContain("No pudimos preparar tu cuenta de prueba"));
    expect(sellar).not.toHaveBeenCalled();
    expect(boton().textContent).toBe("Sellar con saldo de prueba");
  });

  it("con la cuenta de prueba (paga ella) un costo alto solo avisa: se puede sellar", async () => {
    h.wallet = { kind: "guest", address: DIR };
    h.xlmBalance.mockResolvedValue(10_000);
    red(bien({ simulacion: "caro" }));
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(caja().className).toContain("amarillo");
    expect(frase()).toBe("Hoy sellar cuesta más de lo normal, pero se puede.");
    expect(r.hayAccionDeRed()).toBe(false);
  });

  it("el costo del sello de verdad (ya simulado) también arma el caso, con el costo que pasó", async () => {
    red(bien());
    const { r } = await cargar();
    await r.mostrarCostoAlto(69.2, false);
    expect(frase()).toBe("Hoy sellar cuesta más de lo que Tinkazo puede pagar.");
    expect(boton().textContent).toBe("Sellar con saldo de prueba");
  });
});

/**
 * Mainnet: no hay grifo. Con una cuenta de Google o de correo (Pollar) tampoco hay "Sellar pagando con mi
 * cuenta", tenga el saldo que tenga y con o sin `VITE_ALTA` (cada firma de esa cuenta le cuesta a Tinkazo y,
 * sin el portero, nadie la cuenta): la salida es "Seguir sin sello", siempre con la confirmación. El umbral
 * del saldo (el doble de lo que cuesta sellar) sigue en `red-acciones.test.ts`, donde todavía decide.
 */
describe("mainnet: sin grifo, y con Pollar sin pagar con mi cuenta", () => {
  const MAINNET = "Public Global Stellar Network ; September 2015";
  const principal = (o: RpcDeMentira = {}): Record<string, RpcDeMentira> => ({
    [RPC_LISTAS.mainnet[0]]: { passphrase: MAINNET, ...o },
    [RPC_LISTAS.mainnet[1] as string]: { passphrase: MAINNET },
  });
  beforeEach(() => {
    h.red.name = "mainnet";
  });

  it("caso 1 con saldo de sobra y la bandera apagada: ni 'Sellar pagando con mi cuenta' ni grifo, 'Seguir sin sello' y confirmar", async () => {
    h.xlmBalance.mockResolvedValue(50);
    // 5 XLM de recurso: muy por encima de 0,33.
    red(principal({ minResourceFee: "50000000" }));
    const { r, sellar } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(frase()).toBe("Hoy sellar cuesta más de lo que Tinkazo puede pagar.");
    expect(boton().textContent).toBe("Seguir sin sello");
    expect(caja().botones()).toHaveLength(0);
    r.alApretarSellar();
    // Pide confirmar y no sella pagando con la cuenta.
    expect(boton().textContent).toBe("Esperar");
    expect(sellar).not.toHaveBeenCalled();
    // Nada de grifo: en mainnet no existe.
    expect(h.fund).not.toHaveBeenCalled();
  });

  it("caso 1 sin saldo: 'Seguir sin sello' es la única acción, y pide confirmar", async () => {
    h.xlmBalance.mockResolvedValue(0);
    red(principal({ minResourceFee: "50000000" }));
    const { r, sellar } = await cargar();
    await r.chequearAntesDeSellar();
    expect(boton().textContent).toBe("Seguir sin sello");
    expect(caja().botones()).toHaveLength(0);
    r.alApretarSellar();
    expect(sellar).not.toHaveBeenCalled();
    expect(boton().textContent).toBe("Esperar");
    // Pasada la guarda de la pregunta (un doble toque no la contesta), Seguir igual sigue.
    const reloj = vi.spyOn(performance, "now");
    try {
      reloj.mockReturnValue(performance.now() + r.GUARDA_DE_LA_PREGUNTA_MS + 500);
      caja().botones()[0]?.click();
    } finally {
      reloj.mockRestore();
    }
    await esperar(() => expect(sellar).toHaveBeenCalledWith({ sinSello: true, saltarChequeo: true, sinLlave: true }));
  });

  it("con la llave en el botón, si el toque fue por el camino de hoy, Seguir sin sello sigue intentando con esa cuenta", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    h.xlmBalance.mockResolvedValue(0);
    red(principal({ minResourceFee: "50000000" }));
    const { r, sellar } = await cargar();
    boton().dataset.llaveCamino = "llave";
    await r.chequearAntesDeSellar();
    r.alApretarSellar();
    const reloj = vi.spyOn(performance, "now");
    try {
      reloj.mockReturnValue(performance.now() + r.GUARDA_DE_LA_PREGUNTA_MS + 500);
      caja().botones()[0]?.click();
    } finally {
      reloj.mockRestore();
    }
    await esperar(() => expect(sellar).toHaveBeenCalledWith({ sinSello: true, saltarChequeo: true, sinLlave: true }));
  });

  it("caso 1: con Pollar el saldo no abre ninguna salida de pago propio, ni con el doble ni con menos", async () => {
    // 5 XLM de recurso: el doble son 10 XLM. Antes 10,1 alcanzaba para "Sellar pagando con mi cuenta".
    red(principal({ minResourceFee: "50000000" }));
    for (const saldo of [10.1, 9]) {
      h.xlmBalance.mockResolvedValue(saldo);
      const { r } = await cargar();
      await r.chequearAntesDeSellar();
      expect(boton().textContent, String(saldo)).toBe("Seguir sin sello");
      expect(caja().botones()).toHaveLength(0);
    }
  });

  it("caso 4, el patrocinador no tiene con qué pagar y la cuenta tiene saldo: igual no es su cuenta, probar de nuevo o seguir sin sello", async () => {
    h.xlmBalance.mockResolvedValue(5);
    red(principal());
    const { r } = await cargar();
    await r.mostrarSinSaldo();
    expect(frase()).toContain("no es por tu cuenta");
    expect(boton().textContent).toBe("Probar ahora");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Seguir sin sello"]);
  });

  it("con VITE_ALTA apagada, en ningún caso de la caja aparece 'Sellar pagando con mi cuenta'", async () => {
    h.xlmBalance.mockResolvedValue(1_000);
    for (const [rpcs, mirar] of [
      [principal({ minResourceFee: "50000000" }), "chequeo"],
      [principal(), "sin-saldo"],
      [principal({ minResourceFee: "50000000" }), "costo"],
      [principal(), "ajena"],
      [principal(), "fondo"],
    ] as const) {
      red(rpcs);
      const { r } = await cargar();
      if (mirar === "chequeo") await r.chequearAntesDeSellar();
      else if (mirar === "sin-saldo") await r.mostrarSinSaldo();
      else if (mirar === "costo") await r.mostrarCostoAlto(5, false);
      else await r.mostrarSinPatrocinio({ motivo: mirar });
      const textos = [boton().textContent, ...caja().botones().map((b) => b.textContent)];
      expect(textos, mirar).not.toContain("Sellar pagando con mi cuenta");
      expect(frase(), mirar).not.toContain("pagando con tu cuenta");
    }
  });

  it("caso 4 sin saldo propio: no es su cuenta, se puede volver a probar o seguir sin sello", async () => {
    h.xlmBalance.mockResolvedValue(0);
    red(principal());
    const { r } = await cargar();
    await r.mostrarSinSaldo();
    expect(frase()).toContain("no es por tu cuenta");
    expect(boton().textContent).toBe("Probar ahora");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Seguir sin sello"]);
  });

  it("caso 4 con Freighter y sin saldo: tampoco hay grifo, 'Seguir sin sello'", async () => {
    h.wallet = { kind: "external", address: DIR };
    h.xlmBalance.mockResolvedValue(0.01);
    red(principal());
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(frase()).toBe("A tu cuenta le faltan 1,1 lumens para sellar y guardar el sorteo.");
    expect(boton().textContent).toBe("Volver a mirar el saldo");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Copiar dirección", "Seguir sin sello"]);
  });

  it("caso 4 con Varial: muestra la dirección para cargarla, y al volver a mirar con saldo queda Sellar la lista, sin sellar sola (#703)", async () => {
    h.wallet = { kind: "external", address: DIR };
    h.xlmBalance.mockResolvedValue(0.5);
    red(principal());
    const { r, sellar } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(caja().textContent).toContain(DIR);
    // Todavía no llegó todo: sigue diciendo cuánto falta, ahora menos.
    h.xlmBalance.mockResolvedValue(0.9);
    expect(r.alApretarSellar()).toBe(true);
    await esperar(() => expect(frase()).toBe("A tu cuenta le faltan 0,2 lumens para sellar y guardar el sorteo."));
    h.xlmBalance.mockResolvedValue(3);
    expect(r.alApretarSellar()).toBe(true);
    await esperar(() => expect(boton().textContent).toBe("Sellar la lista"));
    expect(visible()).toBe(false);
    expect(sellar).not.toHaveBeenCalled();
  });

  it("caso 4 con Varial: en inglés dice lo mismo, y con la caja de fondos a la vista la dirección no se repite (#703)", async () => {
    const fondos = new El("aside");
    fondos.style.display = "block";
    els["fund-box"] = fondos;
    h.wallet = { kind: "external", address: DIR };
    h.xlmBalance.mockResolvedValue(0.01);
    red(principal());
    const { r } = await cargar();
    const { setLang } = await import("../i18n");
    setLang("en");
    try {
      await r.chequearAntesDeSellar();
      expect(frase()).toBe("Your account needs 1.1 more lumens to seal and save the draw.");
      expect(boton().textContent).toBe("Check the balance again");
      expect(caja().botones().map((b) => b.textContent)).toEqual(["Continue without a seal"]);
      expect(caja().textContent).not.toContain(DIR);
    } finally {
      setLang("es");
    }
  });

  it("caso 1 con Varial: Sellar pagando con mi cuenta cuenta también la reserva de esa cuenta, leída con el saldo (#703)", async () => {
    h.wallet = { kind: "external", address: DIR };
    red(principal());
    const { r } = await cargar();
    // Cuatro cosas anotadas: 3 de reserva. Con 5 de costo hacen falta 13.
    for (const [saldo, dice] of [[12.9, "Seguir sin sello"], [13, "Sellar pagando con mi cuenta"]] as const) {
      h.xlmBalance.mockImplementation(async (_g: string, alLeer?: (c: object) => void) => (alLeer?.({ subentry_count: 4, balances: [] }), saldo));
      await r.mostrarCostoAlto(5, false);
      expect(boton().textContent, String(saldo)).toBe(dice);
    }
  });

  it("caso 4 con Varial: lo dice antes del toque, contando la reserva, y se va solo cuando la cuenta ya tiene saldo", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.wallet = { kind: "external", address: DIR };
    // El sello de muestra cuesta 0,0064: con 1 XLM alcanzaba para la vara de antes, y la red no deja gastar la reserva.
    h.xlmBalance.mockResolvedValue(1);
    red(principal());
    const { sellar } = await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(frase()).toBe("A tu cuenta le faltan 0,1 lumens para sellar y guardar el sorteo."));
    expect(boton().textContent).toBe("Volver a mirar el saldo");
    // Le puso saldo desde su billetera: la vigilancia lo ve sola.
    h.xlmBalance.mockResolvedValue(5);
    await vi.advanceTimersByTimeAsync(61_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    expect(boton().textContent).toBe("Sellar la lista");
    expect(sellar).not.toHaveBeenCalled();
  });

  it("con saldo para el costo pero no para la reserva, en Prueba también lo dice y lo carga: la misma vara que la carga", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.red.name = "testnet";
    h.wallet = { kind: "external", address: DIR };
    // Cuatro cosas anotadas: 3 XLM de reserva, justo lo que tiene. Con la reserva de una cuenta común parecía alcanzar.
    h.xlmBalance.mockImplementation(async (_g: string, alLeer?: (c: object) => void) => (alLeer?.({ subentry_count: 4, balances: [] }), 3));
    let soltar: () => void = () => undefined;
    h.fund.mockImplementation(() => new Promise<void>((ok) => (soltar = () => (h.xlmBalance.mockResolvedValue(10_000), ok()))));
    red(bien());
    const { sellar } = await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(h.fund).toHaveBeenCalledTimes(1));
    expect(boton().textContent).toBe("Cargando saldo de prueba…");
    soltar();
    await vi.waitFor(() => expect(boton().textContent).toBe("Sellar la lista"));
    expect(sellar).not.toHaveBeenCalled();
  });

  it("caso 4 con Varial: sin cambios en el saldo, la vigilancia no vuelve a escribir la caja", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.wallet = { kind: "external", address: DIR };
    h.xlmBalance.mockResolvedValue(1);
    red(principal());
    await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(visible()).toBe(true));
    const linea = caja().buscar("red-texto");
    const lecturas = h.xlmBalance.mock.calls.length;
    await vi.advanceTimersByTimeAsync(61_000);
    await vi.waitFor(() => expect(h.xlmBalance.mock.calls.length).toBeGreaterThan(lecturas));
    await vi.advanceTimersByTimeAsync(100);
    expect(caja().buscar("red-texto")).toBe(linea);
    // Si cambió lo que falta, sí: la cantidad que se lee es la de ahora (#703).
    h.xlmBalance.mockResolvedValue(0.5);
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(frase()).toBe("A tu cuenta le faltan 0,6 lumens para sellar y guardar el sorteo."));
  });

  it("el textos de lo que se lee no habla de XLM, fee ni RPC", async () => {
    h.xlmBalance.mockResolvedValue(50);
    red(principal({ minResourceFee: "50000000" }));
    const { r } = await cargar();
    await r.chequearAntesDeSellar();
    expect(frase() + boton().textContent + caja().botones().map((b) => b.textContent).join(" ")).not.toMatch(/XLM|\bfee\b|RPC|stroop|verific/i);
  });
});

describe("caso 2: el registro no contesta", () => {
  const caidos = (): Record<string, RpcDeMentira> => ({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });

  it("después del toque lo dice en una frase, 'Probar ahora' es la acción, y vuelve a probar solo", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(caidos());
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(frase()).toBe("El registro no contesta. Sigo solo.");
    expect(boton().textContent).toBe("Probar ahora");
    // Con un toque esperando, una frase y un botón: con más, en un celular la caja tapaba a la gente. Tampoco el detalle plegado.
    expect(caja().botones().map((b) => b.textContent)).toEqual(["No sortear ahora"]);
    expect(h.detalles).toBe(0);
    const antes = falsa.pedidos.length;
    await vi.advanceTimersByTimeAsync(15_000);
    // Llegó a cero: volvió a mirar solo.
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
    await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Sigo solo."));
  });

  it("con el toque esperando y el registro caído, a la tercera vuelta suma 'Seguir sin sello' en chico, y la grande sigue siendo 'Probar ahora'", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(caidos());
    const { r } = await cargar();
    await r.chequearAntesDeSellar();
    const vistos = [caja().botones()];
    for (let i = 0; i < 6; i++) {
      const antes = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(15_000);
      // Mientras vuelve a probar sola, la tecla no cambia.
      expect(boton().textContent).toBe("Probar ahora");
      expect(boton().disabled).toBe(false);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Sigo solo."));
      await vi.advanceTimersByTimeAsync(0);
      vistos.push(caja().botones());
    }
    expect(boton().textContent).toBe("Probar ahora");
    const no = ["No sortear ahora"], las2 = ["No sortear ahora", "Seguir sin sello"];
    expect(vistos.map((v) => v.map((x) => x.textContent))).toEqual([no, no, no, las2, las2, las2, las2]);
    // La caja se dibuja otra vez solo cuando aparece esa salida: en cada vuelta le sacaría el foco a quien está en ella.
    expect(vistos[2]?.[0]).toBe(vistos[0]?.[0]);
    expect(vistos[6]?.[0]).toBe(vistos[3]?.[0]);
    expect(h.detalles).toBe(0);
    // Insistir con la grande no esconde la salida.
    r.alApretarSellar();
    await vi.waitFor(() => expect(caja().botones().map((x) => x.textContent)).toEqual(las2));
    const i18n = await import("../i18n");
    i18n.setLang("en");
    i18n.setLang("es");
    expect(caja().botones().map((x) => x.textContent)).toEqual(las2);
    caja().botones()[0]?.click();
    expect(caja().botones().map((x) => x.textContent)).toEqual(["Seguir sin sello"]);
    expect(h.detalles).toBeGreaterThan(0);
  });

  it("si faltó una parte de la página al sellar, la tecla sigue en Recargar y seguir aunque la red se vuelva a mirar", async () => {
    red(bien());
    const { r } = await cargar(), { pedirRecargar } = await import("./tecla-de-recargar");
    pedirRecargar();
    r.limpiarRed();
    expect([boton().textContent, boton().disabled]).toEqual(["Recargar y seguir", false]);
    // Su toque no es de la red: lo atiende `freeze.ts`.
    expect(r.alApretarSellar()).toBe(false);
  });

  it("con el toque esperando, 'Seguir sin sello' pregunta antes, y mientras se lee la pregunta el sorteo sigue en marcha", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(caidos());
    const { r, sellar } = await cargar(), { esperaALaRed } = await import("./toque-que-espera"), ahora = vi.spyOn(performance, "now").mockReturnValue(10_000);
    try {
      await r.chequearAntesDeSellar();
      for (let i = 0; i < 3; i++) {
        const antes = falsa.pedidos.length;
        await vi.advanceTimersByTimeAsync(15_000);
        await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      }
      await vi.waitFor(() => expect(caja().botones()).toHaveLength(2));
      caja().botones()[1]?.click();
      expect(frase()).toContain("¿Seguir igual?");
      expect(boton().textContent).toBe("Esperar");
      // Ni la cinta de versión nueva ni otro aviso se meten acá.
      expect(esperaALaRed()).toBe(true);
      expect(sellar).not.toHaveBeenCalled();
      ahora.mockReturnValue(12_000);
      caja().botones()[0]?.click();
      await vi.waitFor(() => expect(sellar).toHaveBeenCalledWith({ sinSello: true, saltarChequeo: true, sinLlave: true }));
      expect(sellar).toHaveBeenCalledTimes(1);
    } finally {
      ahora.mockRestore();
    }
  });

  it("sin haber tocado Sortear, 'Seguir sin sello' aparece recién a la tercera vuelta: antes la caja dice qué pasa y nada más", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(caidos());
    await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Vuelvo a probar en 0:15."));
    const cuales: string[][] = [caja().botones().map((x) => x.textContent)];
    for (let i = 0; i < 3; i++) {
      const antes = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(15_000);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Vuelvo a probar en 0:15."));
      cuales.push(caja().botones().map((x) => x.textContent));
    }
    expect(cuales).toEqual([[], [], [], ["Seguir sin sello"]]);
  });

  it.each(["con un toque que ya siguió", "la vigilancia de cada minuto", "volver a la pestaña"])("tras un corte ya recuperado (%s), el siguiente empieza de cero: ni 'Seguir sin sello' ni el código salen enseguida", async (como) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(caidos());
    const { r } = await cargar();
    const vuelta = async (ms: number): Promise<void> => {
      const antes = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(ms);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      await vi.advanceTimersByTimeAsync(0);
    };
    if (como === "con un toque que ya siguió") await r.chequearAntesDeSellar();
    else hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(visible()).toBe(true));
    const salida = (): boolean => caja().botones().some((b) => b.textContent === "Seguir sin sello");
    // Tres vueltas más: la caja ofrece su salida.
    for (let i = 0; i < 3; i++) await vuelta(15_000);
    await vi.waitFor(() => expect(salida()).toBe(true));
    // El reloj de la caja mira cada 15 segundos y la vigilancia cada 60: insistir corre el primero, y le toca a ella.
    if (como === "la vigilancia de cada minuto") {
      await vi.advanceTimersByTimeAsync(5_000);
      r.alApretarSellar();
      await vi.waitFor(() => expect(boton().disabled).toBe(false));
      await vi.advanceTimersByTimeAsync(2_000);
    }
    red(bien());
    if (como === "volver a la pestaña") volverALaPestana();
    for (let s = 0; s < 70 && visible(); s++) await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    // Otro corte.
    red(caidos());
    h.avisos.length = 0;
    hayLista();
    volverALaPestana();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(visible()).toBe(true));
    expect([salida(), h.avisos.includes("rpcDown")]).toEqual([false, false]);
  });

  it("con la conexión lenta lo dice, sin culpar al registro, y vuelve a probar más seguido", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    h.internet = "lento";
    // Los dos se cortan por tiempo: nadie contestó, ni bien ni mal.
    vi.stubGlobal("fetch", () => new Promise((_, no) => setTimeout(() => no(new DOMException("The operation timed out.", "TimeoutError")), 4000)));
    const { r } = await cargar();
    const toque = r.chequearAntesDeSellar();
    await vi.advanceTimersByTimeAsync(8000);
    expect(await toque).toBe(false);
    expect(frase()).toBe("Tu conexión está lenta. Sigo solo.");
    expect(boton().textContent).toBe("Probar ahora");
  });

  it("una vuelta que culpa a la conexión no borra las anteriores: el registro caído se avisa igual", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    vi.stubGlobal("fetch", () => new Promise((_, no) => setTimeout(() => no(new DOMException("The operation timed out.", "TimeoutError")), 4000)));
    // La demora del propio sitio va y viene alrededor del límite.
    let vuelta = 0;
    Object.defineProperty(h, "internet", { configurable: true, get: () => (vuelta++ % 2 ? "lento" : "bien") });
    try {
      const { r } = await cargar();
      const toque = r.chequearAntesDeSellar();
      await vi.advanceTimersByTimeAsync(8_000);
      expect(await toque).toBe(false);
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(vuelta).toBeGreaterThan(6);
      expect(h.avisos).toContain("rpcDown");
    } finally {
      Object.defineProperty(h, "internet", { configurable: true, writable: true, value: "bien" });
    }
  });

  it("un registro caído de verdad se dice igual con la conexión lenta: contestó enseguida que no puede", async () => {
    h.internet = "lento";
    red(caidos());
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(frase()).toContain("El registro no contesta");
  });

  it.each([
    ["sin", "No tenés internet."],
    ["mudo", "Internet no contesta."],
  ] as const)("un wifi sin internet (%s) no es el registro caído: lo dice, y no se sella hasta que vuelva", async (como, dice) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.internet = como;
    red(caidos());
    const { r, sellar } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(frase()).toBe(`${dice} Sigo solo.`);
    expect(boton().textContent).toBe("Probar ahora");
    expect(caja().botones().map((x) => x.textContent)).toEqual(["No sortear ahora"]);
    for (let i = 0; i < 2; i++) {
      const antes = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(5_000);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      await vi.waitFor(() => expect(frase()).toBe(`${dice} Sigo solo.`));
    }
    expect(sellar).not.toHaveBeenCalled();
    // No es una falla de nadie: no lleva código.
    expect(h.avisos).not.toContain("rpcDown");
    h.internet = "bien";
    red(bien());
    await vi.advanceTimersByTimeAsync(5_000);
    await vi.waitFor(() => expect(sellar).toHaveBeenCalledWith({ saltarChequeo: true, tocadoEn: expect.any(Number) }));
    expect(visible()).toBe(false);
  });

  it("si el navegador se entera del corte con la caja a la vista, la caja se queda y el toque que esperaba no sale sin internet", async () => {
    red(caidos());
    const { r, sellar } = await cargar();
    await r.chequearAntesDeSellar();
    vi.stubGlobal("navigator", { onLine: false });
    h.internet = "sin";
    r.alApretarSellar();
    await esperar(() => expect(frase()).toBe("No tenés internet. Sigo solo."));
    expect(boton().textContent).toBe("Probar ahora");
    expect(sellar).not.toHaveBeenCalled();
  });

  it("el toque vale dos minutos: si la red vuelve mucho después, la caja se va y la tecla vuelve a decir Sellar, sin sellar sola", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    red(caidos());
    const linea = (els["seal-status"] = new El("div"));
    const { r, sellar } = await cargar();
    await r.chequearAntesDeSellar();
    vi.setSystemTime(Date.now() + 121_000);
    const antes = falsa.pedidos.length;
    await vi.advanceTimersByTimeAsync(15_000);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
    // Venció y la red sigue igual: la caja deja de decir que sigue sola.
    await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Vuelvo a probar en 0:15."));
    expect(caja().botones()).toEqual([]);
    expect(linea.textContent).toBe("");
    red(bien());
    await vi.advanceTimersByTimeAsync(15_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    expect(boton().textContent).toBe("Sellar la lista");
    expect(boton().disabled).toBe(false);
    expect(sellar).not.toHaveBeenCalled();
    expect(linea.textContent).toBe("La lista no se cerró. Ya podés probar de nuevo.");
  });

  it("No sortear ahora: la caja se queda sin prometer nada, y cuando la red vuelve no sella sola", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.internet = "sin";
    red(caidos());
    const { r, sellar } = await cargar();
    await r.chequearAntesDeSellar();
    caja().botones()[0]?.click();
    expect(frase()).toBe("No tenés internet. Vuelvo a probar en 0:05.");
    expect(caja().botones()).toEqual([]);
    // Ni el detalle técnico: no hay nada que contar.
    expect(h.detalles).toBe(0);
    expect(boton().textContent).toBe("Probar ahora");
    h.internet = "bien";
    red(bien());
    await vi.advanceTimersByTimeAsync(5_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    expect(sellar).not.toHaveBeenCalled();
    expect(boton().textContent).toBe("Sellar la lista");
  });

  it("quien dejó de esperar en la línea del sello tampoco sella después desde la caja", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(bien());
    const { r, sellar } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    // El sello se cortó, y tocó No sortear ahora (`freeze.ts`).
    r.soltarElToque();
    red(caidos());
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Vuelvo a probar en 0:15."));
    red(bien());
    await vi.advanceTimersByTimeAsync(15_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    expect(sellar).not.toHaveBeenCalled();
  });

  it("con una billetera que se aprueba a mano no sigue sola ni lo promete: la caja se va, dice que la lista no se cerró y la tecla queda para tocarla", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(caidos());
    const linea = (els["seal-status"] = new El("div")), { r, sellar } = await cargar(() => false);
    await r.chequearAntesDeSellar();
    expect(frase()).toBe("El registro no contesta. Vuelvo a probar en 0:15.");
    expect(caja().botones()).toEqual([]);
    red(bien());
    await vi.advanceTimersByTimeAsync(15_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    // Sin esto la caja se iba callada, y quien tocó Sortear creía que seguía.
    await vi.waitFor(() => expect(linea.textContent).toBe("La lista no se cerró. Ya podés probar de nuevo."));
    expect(sellar).not.toHaveBeenCalled();
    expect(boton().textContent).toBe("Sellar la lista");
  });

  it("el intento que salió solo no estira el toque: si la red se corta otra vez, vence contado desde que la persona tocó", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    red(caidos());
    els["seal-status"] = new El("div");
    const { r, sellar } = await cargar();
    const toco = Date.now();
    await r.chequearAntesDeSellar();
    vi.setSystemTime(toco + 100_000);
    red(bien());
    await vi.advanceTimersByTimeAsync(15_000);
    await vi.waitFor(() => expect(sellar).toHaveBeenCalledTimes(1));
    const [{ tocadoEn }] = sellar.mock.calls[0] as unknown as [{ tocadoEn: number }];
    expect(tocadoEn - toco).toBeLessThan(5_000);
    // Ese sello volvió a chocar con la red (`freeze.ts` pasa la hora que recibió).
    red(caidos());
    expect(await r.verLaRedTrasFallar(tocadoEn)).toBe(true);
    red(bien());
    await vi.advanceTimersByTimeAsync(16_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    expect(sellar).toHaveBeenCalledTimes(1);
    expect((els["seal-status"] as El).textContent).toBe("La lista no se cerró. Ya podés probar de nuevo.");
  });

  it("mientras promete seguir sola la página lo sabe, y deja de saberlo con No sortear ahora", async () => {
    red(caidos());
    const { r } = await cargar(), { esperaALaRed } = await import("./toque-que-espera");
    hayLista();
    await esperar(() => expect(frase()).toContain("El registro no contesta"));
    expect(esperaALaRed()).toBe(false);
    await r.chequearAntesDeSellar();
    expect(esperaALaRed()).toBe(true);
    // Probar ahora mira otra vez: sigue siendo el mismo toque.
    r.alApretarSellar();
    expect(esperaALaRed()).toBe(true);
    await esperar(() => expect(frase()).toContain("Sigo solo."));
    caja().botones()[0]?.click();
    expect(esperaALaRed()).toBe(false);
  });

  it("a la tercera vuelta sin que el registro conteste se avisa con su código, una sola vez, y repintar no lo pierde", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(caidos());
    const { r } = await cargar();
    await r.chequearAntesDeSellar();
    const suyos = (): number => h.avisos.filter((k) => k === "rpcDown").length, cuantos: number[] = [];
    for (let i = 0; i < 5; i++) {
      const antes = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(15_000);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Sigo solo."));
      cuantos.push(suyos());
    }
    expect(cuantos).toEqual([0, 0, 1, 1, 1]);
    // Mientras espera para seguir sola, el código viaja y no se ve: era otro renglón encima de la gente. Al dejarlo, se ve.
    expect(h.seVe).not.toContain(true);
    caja().botones()[0]?.click();
    expect(h.seVe.at(-1)).toBe(true);
    const i18n = await import("../i18n");
    i18n.setLang("en");
    i18n.setLang("es");
    expect(suyos()).toBe(4);
  });

  it("la pregunta de Seguir sin sello no se le va a quien la está leyendo cuando termina una vuelta sola", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(caidos());
    await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(frase()).toContain("El registro no contesta"));
    for (let i = 0; i < 3; i++) {
      const antes = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(15_000);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Vuelvo a probar en 0:15."));
    }
    // La vuelta que sigue está mirando cuando la persona pasa a la pregunta.
    const pedidos = falsa.pedidos.length;
    for (let i = 0; i < 200 && !frase().includes("un momento"); i++) vi.advanceTimersByTime(100);
    expect(frase()).toContain("un momento");
    caja().botones()[0]?.click();
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(pedidos));
    await vi.advanceTimersByTimeAsync(10);
    expect(frase()).toContain("¿Seguir igual?");
    expect(boton().textContent).toBe("Esperar");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Seguir igual"]);
  });

  it("'Probar ahora' con la red de vuelta: la caja se va, y si venía de 'Sellar la lista' se sigue sellando", async () => {
    red(caidos());
    const { r, sellar } = await cargar();
    await r.chequearAntesDeSellar();
    red(bien());
    expect(r.alApretarSellar()).toBe(true);
    await esperar(() => expect(sellar).toHaveBeenCalledWith({ saltarChequeo: true, tocadoEn: expect.any(Number) }));
    expect(visible()).toBe(false);
    expect(boton().textContent).toBe("Sellar la lista");
  });

  it("si venía de un chequeo de fondo (sin apretar nada), al volver la red solo se va la caja", async () => {
    red(caidos());
    const { r, sellar } = await cargar();
    hayLista();
    await esperar(() => expect(frase()).toContain("El registro no contesta"));
    red(bien());
    expect(r.alApretarSellar()).toBe(true);
    await esperar(() => expect(visible()).toBe(false));
    expect(sellar).not.toHaveBeenCalled();
    expect(boton().textContent).toBe("Sellar la lista");
  });

  it("la caja que puso sola la revisión previa se distingue de la que salió después de un toque", async () => {
    red(caidos());
    const { r } = await cargar();
    expect(r.cajaDeLaRevisionPrevia()).toBe(false);
    hayLista();
    await esperar(() => expect(frase()).toContain("El registro no contesta"));
    expect(r.hayAccionDeRed()).toBe(true);
    expect(r.cajaDeLaRevisionPrevia()).toBe(true);
    r.limpiarRed();
    // Tocó Sellar la lista y la red no dejó: esa caja contesta su toque.
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(r.hayAccionDeRed()).toBe(true);
    expect(r.cajaDeLaRevisionPrevia()).toBe(false);
  });

  it("la caja de un sello que no entró nunca es de la revisión previa: ni por el costo, ni sin saldo, ni sin quien pague", async () => {
    red(bien());
    const { r } = await cargar();
    for (const mostrar of [() => r.mostrarCostoAlto(69.2, false), () => r.mostrarSinSaldo(), () => r.mostrarSinPatrocinio({ motivo: "cerrado" })]) {
      r.limpiarRed();
      await mostrar();
      expect(visible()).toBe(true);
      expect(r.hayAccionDeRed()).toBe(true);
      expect(r.cajaDeLaRevisionPrevia()).toBe(false);
    }
  });

  it("un sello que falla por un corte, con la red 'bien' de hace un momento: se mira de nuevo y se dice con su acción", async () => {
    red(bien());
    const { r } = await cargar();
    // Lo último que se midió decía que la red andaba bien (la caché de 60 s)...
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(visible()).toBe(false);
    // ...y después se cortó: el sello falla, y en vez de un error genérico se ve el caso 2.
    red(caidos());
    expect(await r.verLaRedTrasFallar()).toBe(true);
    expect(frase()).toBe("El registro no contesta. Sigo solo.");
    expect(boton().textContent).toBe("Probar ahora");
  });

  it("si al mirar de nuevo la red está bien, el error era otra cosa: no se dice nada de la red", async () => {
    red(bien());
    const { r } = await cargar();
    expect(await r.verLaRedTrasFallar()).toBe(false);
    expect(visible()).toBe(false);
    expect(boton().textContent).toBe("Sellar la lista");
  });

  it("si falla uno solo de los dos RPC no se entera nadie", async () => {
    red({ [SDF as string]: { anda: "503" }, [ANKR]: {} });
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(visible()).toBe(false);
  });
});

describe("caso 3: la red está saturada", () => {
  it("avisa en amarillo, deja el botón como está y se puede sellar", async () => {
    red(bien({ p90: "5000" }));
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(caja().className).toContain("amarillo");
    expect(frase()).toBe("La red está saturada: sellar puede tardar un poco más.");
    expect(boton().textContent).toBe("Sellar la lista");
    expect(r.alApretarSellar()).toBe(false);
  });
});

describe("sellar con mi cuenta: un error que nadie esperaba", () => {
  it("queda en el registro que se copia, no se calla", async () => {
    h.xlmBalance.mockResolvedValue(10_000);
    red(bien({ simulacion: "caro" }));
    const { r, sellar } = await cargar();
    sellar.mockRejectedValue(new Error("algo se rompió"));
    await r.chequearAntesDeSellar();
    expect(boton().textContent).toBe("Sellar con saldo de prueba");
    r.alApretarSellar();
    const { leerRegistro } = await import("../stellar/registro-red");
    await esperar(() => expect(leerRegistro()[0]).toMatchObject({ paso: "pagar-propio", final: "error: algo se rompió" }));
  });
});

describe("caso 4: sin saldo", () => {
  it("cuenta que paga sola y sin saldo: con la lista a la vista, antes del toque, la tecla dice que carga y después queda 'Sellar la lista' (#625)", async () => {
    h.wallet = { kind: "guest", address: DIR };
    h.xlmBalance.mockResolvedValue(0);
    // El grifo tarda hasta que la prueba lo suelta, y entonces el saldo aparece.
    let soltar: () => void = () => undefined;
    h.fund.mockImplementation(
      () =>
        new Promise<void>((ok) => {
          soltar = () => {
            h.xlmBalance.mockResolvedValue(10_000);
            ok();
          };
        }),
    );
    red(bien());
    const { sellar } = await cargar();
    hayLista();
    await esperar(() => expect(boton().textContent).toBe("Cargando saldo de prueba…"));
    expect(boton().disabled).toBe(true);
    expect(h.fund).toHaveBeenCalledWith(DIR);
    soltar();
    await esperar(() => expect(boton().textContent).toBe("Sellar la lista"));
    expect(visible()).toBe(false);
    expect(sellar).not.toHaveBeenCalled();
  });

  it("al pasar el tope, la tecla no ofrece Sellar: dice que falta saldo y que la carga viene, y un toque no carga otra", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.wallet = { kind: "guest", address: DIR };
    h.xlmBalance.mockResolvedValue(0);
    h.fund.mockImplementation(() => new Promise<void>(() => undefined));
    red(bien());
    const { r } = await cargar();
    const { TOPE_DE_LA_RECARGA_MS } = await import("./saldo-de-prueba");
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(boton().textContent).toBe("Cargando saldo de prueba…"));
    expect(boton().disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS + 1);
    await vi.waitFor(() => expect(boton().textContent).toBe("Cargar saldo de prueba"));
    expect(boton().disabled).toBe(false);
    expect(frase()).toBe("Tu cuenta no tiene saldo para sellar. La carga sigue en camino. Puede tardar unos minutos.");
    // El toque contesta enseguida que sigue en camino, sin otra carga encima de la primera.
    r.alApretarSellar();
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(boton().textContent).toBe("Cargar saldo de prueba"));
    expect(frase()).toBe("Tu cuenta no tiene saldo para sellar. La carga sigue en camino. Puede tardar unos minutos.");
    expect(h.fund).toHaveBeenCalledTimes(1);
  });

  it("una carga que salió y no se ve no se repite: de fondo solo se lee el saldo, y al verse la tecla vuelve a Sellar la lista", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date", "performance"] });
    h.wallet = { kind: "guest", address: DIR };
    h.xlmBalance.mockResolvedValue(0);
    // El pago sale, pero el saldo no se ve.
    h.fund.mockResolvedValue(undefined);
    red(bien());
    await cargar();
    // Lo que la carga espera a ver el saldo usa este módulo: se lo trae antes, para no depender de cuánto tarda en cargarse.
    await import("./reintento");
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(h.fund).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(11_000);
    await vi.waitFor(() => expect(frase()).toBe("Tu cuenta no tiene saldo para sellar. La carga sigue en camino. Puede tardar unos minutos."));
    expect(boton().textContent).toBe("Cargar saldo de prueba");
    // Dos minutos más: se mira cada pocos segundos, y nunca se carga otra.
    await vi.advanceTimersByTimeAsync(120_000);
    expect(h.fund).toHaveBeenCalledTimes(1);
    expect(boton().textContent).toBe("Cargar saldo de prueba");
    // Llegó: la lectura siguiente lo ve, y la tecla vuelve a ser la de sellar.
    h.xlmBalance.mockResolvedValue(10_000);
    await vi.advanceTimersByTimeAsync(15_000);
    await vi.waitFor(() => expect(boton().textContent).toBe("Sellar la lista"));
    expect(visible()).toBe(false);
    expect(h.fund).toHaveBeenCalledTimes(1);
  });

  it("cuenta que paga sola y sin saldo, y el grifo no pudo: antes del toque queda 'Cargar saldo de prueba'; al tocarla, carga y queda 'Sellar la lista'", async () => {
    h.wallet = { kind: "guest", address: DIR };
    h.xlmBalance.mockResolvedValue(0);
    h.fund.mockRejectedValueOnce(new Error("friendbot-failed"));
    red(bien());
    const { r, sellar } = await cargar();
    hayLista();
    await esperar(() => expect(boton().textContent).toBe("Cargar saldo de prueba"));
    // La carga sola se intentó una vez, y la pausa no la repite en la mirada que sigue.
    await new Promise((x) => setTimeout(x, 1500));
    expect(h.fund).toHaveBeenCalledTimes(1);
    expect(frase()).toBe("Tu cuenta no tiene saldo para sellar.");
    expect(boton().textContent).toBe("Cargar saldo de prueba");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Seguir sin sello"]);
    // Al cargar, el saldo aparece.
    h.fund.mockImplementation(async () => void h.xlmBalance.mockResolvedValue(10_000));
    r.alApretarSellar();
    await esperar(() => expect(h.fund).toHaveBeenCalledTimes(2));
    await esperar(() => expect(boton().textContent).toBe("Sellar la lista"));
    expect(visible()).toBe(false);
    expect(sellar).not.toHaveBeenCalled();
  });

  it("si el grifo no contestó, dice que no se pudo y no que hay una carga en camino, y un toque enseguida no carga dos veces (#703)", async () => {
    h.wallet = { kind: "guest", address: DIR };
    h.xlmBalance.mockResolvedValue(0);
    h.fund.mockResolvedValue("sin-respuesta");
    red(bien());
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    r.alApretarSellar();
    await vi.waitFor(() => expect(h.fund).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(11_000);
    await vi.waitFor(() => expect(frase()).toContain("No pudimos preparar tu cuenta de prueba."));
    expect(frase()).not.toContain("en camino");
    // Un toque a los pocos segundos: todavía no se ve, y no pide otra.
    r.alApretarSellar();
    await vi.waitFor(() => expect(frase()).toContain("La carga sigue en camino."));
    expect(h.fund).toHaveBeenCalledTimes(1);
    // La que el grifo mandó tarde llega, y el toque siguiente la ve.
    h.xlmBalance.mockResolvedValue(10_000);
    r.alApretarSellar();
    await vi.waitFor(() => expect(boton().textContent).toBe("Sellar la lista"));
    expect(h.fund).toHaveBeenCalledTimes(1);
  });

  it("cuenta que paga sola y sin saldo: después del toque no se carga nada, aunque el grifo esté colgado, y la línea sale enseguida", async () => {
    h.wallet = { kind: "guest", address: DIR };
    h.xlmBalance.mockResolvedValue(0);
    // Un grifo que no contesta nunca: si la revisión del toque lo esperara, esto no terminaría.
    h.fund.mockImplementation(() => new Promise<void>(() => undefined));
    red(bien());
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(h.fund).not.toHaveBeenCalled();
    expect(frase()).toBe("Tu cuenta no tiene saldo para sellar.");
    expect(boton().textContent).toBe("Cargar saldo de prueba");
  });

  it("con una cuenta de Google en Prueba (paga Pollar), la cuenta en cero se carga de fondo antes del toque, sin caja ni freno (#625)", async () => {
    h.xlmBalance.mockResolvedValue(0);
    h.existe.mockResolvedValue(true);
    h.fund.mockImplementation(async () => void h.xlmBalance.mockResolvedValue(10_000));
    red(bien());
    const { r } = await cargar();
    hayLista();
    await esperar(() => expect(h.fund).toHaveBeenCalledWith(DIR));
    await new Promise((x) => setTimeout(x, 1500));
    expect(visible()).toBe(false);
    expect(boton().textContent).toBe("Sellar la lista");
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(h.fund).toHaveBeenCalledTimes(1);
  });

  it("con una cuenta de Google en Prueba, si la carga de fondo no pudo, se avisa en amarillo antes del toque, con 'Cargar saldo de prueba', y se puede sellar", async () => {
    h.xlmBalance.mockResolvedValue(0);
    h.existe.mockResolvedValue(true);
    h.fund.mockRejectedValue(new Error("friendbot-failed"));
    red(bien());
    const { r } = await cargar();
    hayLista();
    await esperar(() => expect(frase()).toBe("A tu cuenta le falta saldo de prueba para guardar el sorteo. Cargalo antes de sellar."));
    expect(caja().className).toContain("amarillo");
    expect(boton().textContent).toBe("Sellar la lista");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Cargar saldo de prueba"]);
    // Un solo intento: la pausa no lo repite en cada mirada.
    expect(h.fund).toHaveBeenCalledTimes(1);
    expect(await r.chequearAntesDeSellar()).toBe(true);
  });

  it("con una cuenta de Google que todavía no existe (la está creando Pollar): no se le pide nada al grifo, se avisa antes del toque y se vuelve a probar a los pocos segundos", async () => {
    // La hora también es de mentira: la pausa entre intentos se cuenta con ella.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    h.xlmBalance.mockResolvedValue(0);
    h.existe.mockResolvedValue(false);
    red(bien());
    await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(h.existe).toHaveBeenCalledWith(DIR));
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(frase()).toBe("A tu cuenta le falta saldo de prueba para guardar el sorteo. Cargalo antes de sellar."));
    expect(caja().className).toContain("amarillo");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Cargar saldo de prueba"]);
    expect(boton().textContent).toBe("Sellar la lista");
    expect(h.fund).not.toHaveBeenCalled();
    // Pollar terminó de crearla: se carga sola en unos segundos, sin esperar dos minutos, y el aviso se va.
    h.existe.mockResolvedValue(true);
    const { PAUSA_SIN_SABER_MS } = await import("./saldo-de-prueba");
    await vi.advanceTimersByTimeAsync(PAUSA_SIN_SABER_MS + 1_000);
    await vi.waitFor(() => expect(h.fund).toHaveBeenCalledWith(DIR));
    await vi.advanceTimersByTimeAsync(2_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
  });

  it("con una cuenta de Google y la red sin contestar el saldo, también se avisa antes del toque", async () => {
    h.xlmBalance.mockResolvedValue(-1);
    red(bien());
    await cargar();
    hayLista();
    await esperar(() => expect(frase()).toBe("A tu cuenta le falta saldo de prueba para guardar el sorteo. Cargalo antes de sellar."));
    expect(h.fund).not.toHaveBeenCalled();
  });

  it("con la red sin contestar el saldo, tocar 'Cargar saldo de prueba' igual intenta la carga", async () => {
    h.xlmBalance.mockResolvedValue(-1);
    h.existe.mockResolvedValue(true);
    h.fund.mockImplementation(async () => void h.xlmBalance.mockResolvedValue(10_000));
    red(bien());
    await cargar();
    hayLista();
    await esperar(() => expect(frase()).toBe("A tu cuenta le falta saldo de prueba para guardar el sorteo. Cargalo antes de sellar."));
    expect(h.fund).not.toHaveBeenCalled();
    caja().botones().find((b) => b.textContent === "Cargar saldo de prueba")?.click();
    await esperar(() => expect(h.fund).toHaveBeenCalledWith(DIR));
  });

  /** Una cuenta de Google con la carga de fondo que pasó su tope y sigue: el aviso amarillo ya se ve. */
  const conLaCargaQueSigue = async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.xlmBalance.mockResolvedValue(0);
    h.existe.mockResolvedValue(true);
    let soltar: () => void = () => undefined;
    h.fund.mockImplementation(() => new Promise<void>((ok) => (soltar = () => ok())));
    red(bien());
    const partes = await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(h.fund).toHaveBeenCalledTimes(1));
    const { TOPE_DE_LA_RECARGA_MS } = await import("./saldo-de-prueba");
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS + 2_000);
    // El aviso no se apaga mientras la carga viene: dice que falta saldo, y que la carga está en camino.
    const aviso = "A tu cuenta le falta saldo de prueba para guardar el sorteo. Cargalo antes de sellar.";
    await vi.waitFor(() => expect(frase()).toBe(`${aviso} La carga sigue en camino. Puede tardar unos minutos.`));
    return { ...partes, soltar: () => soltar() };
  };

  it("si la carga de fondo termina bien después del tope, el aviso se va solo: nadie queda con un no se pudo que ya no es cierto", async () => {
    const { soltar } = await conLaCargaQueSigue();
    h.xlmBalance.mockResolvedValue(10_000);
    soltar();
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    expect(h.fund).toHaveBeenCalledTimes(1);
  });

  it("si termina en el momento del sorteo, no se vuelve a mirar ni se pinta nada", async () => {
    const { app, soltar } = await conLaCargaQueSigue();
    const texto = caja().textContent;
    app.frozen = {} as NonNullable<typeof app.frozen>;
    h.xlmBalance.mockResolvedValue(10_000);
    soltar();
    await vi.advanceTimersByTimeAsync(100);
    const { recargasDePrueba } = await import("./saldo-de-prueba");
    // Se espera lo que de verdad pasa, no un tiempo: la carga ve el saldo cuando su módulo de espera terminó de llegar.
    await vi.waitFor(() => expect(recargasDePrueba.ultimo(DIR)).toBe("recargada"));
    const lecturas = h.xlmBalance.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.xlmBalance.mock.calls.length).toBe(lecturas);
    expect(caja().textContent).toBe(texto);
  });

  it("tocar 'Cargar saldo de prueba' con una carga que sigue contesta enseguida que está en camino, sin otra espera ni otra carga", async () => {
    await conLaCargaQueSigue();
    caja().botones().find((b) => b.textContent === "Cargar saldo de prueba")?.click();
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(frase()).toContain("La carga sigue en camino. Puede tardar unos minutos."));
    expect(h.fund).toHaveBeenCalledTimes(1);
  });

  it("si cargó y el saldo todavía no se ve, lo dice y no lo da por hecho", async () => {
    // La hora también es de mentira: lo que se espera a ver el saldo se cuenta con ella.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date", "performance"] });
    h.xlmBalance.mockResolvedValue(-1);
    h.fund.mockResolvedValue(undefined);
    red(bien());
    await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(2_000);
    await vi.waitFor(() => expect(caja().botones().map((b) => b.textContent)).toEqual(["Cargar saldo de prueba"]));
    caja().botones()[0]?.click();
    await vi.advanceTimersByTimeAsync(11_000);
    await vi.waitFor(() => expect(frase()).toContain("La carga sigue en camino. Puede tardar unos minutos."));
    expect(frase()).not.toContain("Ya se cargó");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Cargar saldo de prueba"]);
    expect(h.fund).toHaveBeenCalledTimes(1);
  });

  it("después de cada sello el saldo se vuelve a mirar: la pausa de una carga que no pudo no pasa al premio siguiente", async () => {
    h.xlmBalance.mockResolvedValue(0);
    h.fund.mockRejectedValue(new Error("friendbot-failed"));
    red(bien());
    const { r } = await cargar();
    hayLista();
    await esperar(() => expect(frase()).toBe("A tu cuenta le falta saldo de prueba para guardar el sorteo. Cargalo antes de sellar."));
    expect(h.fund).toHaveBeenCalledTimes(1);
    // Se selló, y la lista del premio siguiente está a la vista.
    r.limpiarRed();
    hayLista(3);
    await esperar(() => expect(h.fund).toHaveBeenCalledTimes(2));
  });

  it("con una cuenta de Google en Prueba y saldo de sobra, no se carga nada", async () => {
    h.xlmBalance.mockResolvedValue(10_000);
    h.existe.mockResolvedValue(true);
    red(bien());
    await cargar();
    hayLista();
    await esperar(() => expect(h.xlmBalance.mock.calls.map(([g]) => g)).toContain(DIR));
    await new Promise((x) => setTimeout(x, 100));
    expect(h.fund).not.toHaveBeenCalled();
  });

  it("al tocar Sellar con una carga de fondo en camino y una cuenta de Google, el toque no la espera: sigue enseguida", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.xlmBalance.mockResolvedValue(0);
    h.existe.mockResolvedValue(true);
    // El grifo no contesta: la carga queda en camino.
    h.fund.mockImplementation(() => new Promise<void>(() => undefined));
    red(bien());
    const { r } = await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(h.fund).toHaveBeenCalled());
    const textoAntes = caja().textContent;
    let listo: boolean | null = null;
    void r.chequearAntesDeSellar().then((x) => (listo = x));
    // Su saldo no decide el sello: no hay nada que esperar.
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(listo).toBe(true));
    expect(caja().textContent).toBe(textoAntes);
    expect(h.fund).toHaveBeenCalledTimes(1);
  });

  it("el patrocinador sin saldo en testnet (el sello de verdad lo dijo): la salida es cargar saldo de prueba", async () => {
    h.xlmBalance.mockResolvedValue(5);
    red(bien());
    const { r } = await cargar();
    await r.mostrarSinSaldo();
    expect(frase()).toBe("Tu cuenta no tiene saldo para sellar.");
    expect(boton().textContent).toBe("Cargar saldo de prueba");
  });
});

describe("desde el toque de Sellar no aparece nada nuevo (docs/ux.md, principio 9)", () => {
  it("si se toca Sellar mientras la vigilancia de cada minuto está midiendo, lo que encuentre no se pinta", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(bien());
    const { r } = await cargar();
    hayLista();
    // El botón de un toque deja la red vigilada cada minuto. Su "está bien" se va solo.
    (els["btn-red"] as El).click();
    await vi.advanceTimersByTimeAsync(10_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    // La red se llenó, y la medición de la vigilancia tarda.
    red(bien({ p90: "5000" }));
    const aTiempo = falsa.fetch;
    const enEspera: Array<() => void> = [];
    vi.stubGlobal("fetch", ((...a: Parameters<typeof fetch>) => new Promise<Response>((ok, mal) => void enEspera.push(() => void aTiempo(...a).then(ok, mal)))) as typeof fetch);
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(enEspera.length).toBeGreaterThan(0));
    // Se tocó Sellar: el botón es del sello.
    r.marcarSellado(true);
    vi.stubGlobal("fetch", aTiempo);
    for (const f of enEspera.splice(0)) f();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(visible()).toBe(false);
    expect(frase()).toBe("");
  });

  it("entre el toque y el sello (la cuenta, el acceso, la confirmación), una medición que vuelve en rojo no se pinta y no arranca otra", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    // Con saldo de sobra: antes del toque no hay carga de fondo ni aviso de saldo, solo la red.
    h.xlmBalance.mockResolvedValue(10_000);
    red(bien());
    await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(visible()).toBe(false);
    // La red se cae y la medición de la vigilancia de cada minuto tarda en volver.
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    const aTiempo = falsa.fetch;
    const enEspera: Array<() => void> = [];
    vi.stubGlobal("fetch", ((...a: Parameters<typeof fetch>) => new Promise<Response>((ok, mal) => void enEspera.push(() => void aTiempo(...a).then(ok, mal)))) as typeof fetch);
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(enEspera.length).toBeGreaterThan(0));
    // Se tocó Sellar: el toque todavía revisa la cuenta y el acceso, y el sello no se marcó.
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    marcarTocoSellar(true);
    try {
      vi.stubGlobal("fetch", aTiempo);
      for (const f of enEspera.splice(0)) f();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(visible()).toBe(false);
      expect(boton().textContent).toBe("Sellar la lista");
      // Mientras el toque sigue, la vigilancia no mide otra vez.
      const n = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(130_000);
      expect(falsa.pedidos).toHaveLength(n);
      expect(visible()).toBe(false);
    } finally {
      marcarTocoSellar(false);
    }
  });
});

describe("sin sorteos del mes: nunca un sello que no se graba (#625)", () => {
  const LIBERA = Date.UTC(2026, 11, 1);

  it("'Sellar con saldo de prueba' deja elegido pagar también la grabación con la cuenta, que el portero ya no cubre", async () => {
    h.xlmBalance.mockResolvedValue(0);
    h.fund.mockImplementation(async () => void h.xlmBalance.mockResolvedValue(10_000));
    red(bien());
    const { r, app, sellar } = await cargar();
    // El sello entra: la lista queda sellada.
    sellar.mockImplementation(async () => {
      app.frozen = {} as NonNullable<typeof app.frozen>;
    });
    await r.mostrarSinPatrocinio({ motivo: "cupo-cuenta", que: "sorteos", liberaEn: LIBERA });
    expect(boton().textContent).toBe("Sellar con saldo de prueba");
    r.alApretarSellar();
    await esperar(() => expect(sellar).toHaveBeenCalledWith({ saltarChequeo: true, pagarConMiCuenta: true }));
    await new Promise((x) => setTimeout(x, 50));
    // Lo que `draw.ts` lee al sortear: la grabación de ese sorteo va pagada por la cuenta, no por el portero.
    const { tomarLaEleccion } = await import("./sortear-propio");
    expect(tomarLaEleccion()).toBe(true);
  });

  /** El sello terminó, bien o mal, y ya corrió lo que la acción hace después. Sin esperar un tiempo fijo. */
  const terminoElSello = async (sellar: { mock: { settledResults: { type: string }[] } }): Promise<void> => {
    await vi.waitFor(() => expect(sellar.mock.settledResults[0]?.type).toMatch(/^(fulfilled|rejected)$/));
    await new Promise((x) => setImmediate(x));
  };

  it("si ese sello no entra, la elección se apaga: otro sello que el portero sí cubre no graba pagando la cuenta", async () => {
    h.xlmBalance.mockResolvedValue(0);
    h.fund.mockImplementation(async () => void h.xlmBalance.mockResolvedValue(10_000));
    red(bien());
    const { r, sellar } = await cargar();
    await r.mostrarSinPatrocinio({ motivo: "cupo-cuenta", que: "sorteos", liberaEn: LIBERA });
    r.alApretarSellar();
    await esperar(() => expect(sellar).toHaveBeenCalled());
    await terminoElSello(sellar);
    const { tomarLaEleccion } = await import("./sortear-propio");
    expect(tomarLaEleccion()).toBe(false);
  });

  it("si el sello ya entró y después lanza, la elección sigue puesta", async () => {
    h.xlmBalance.mockResolvedValue(0);
    h.fund.mockImplementation(async () => void h.xlmBalance.mockResolvedValue(10_000));
    red(bien());
    const { r, app, sellar } = await cargar();
    sellar.mockImplementation(async () => {
      app.frozen = {} as NonNullable<typeof app.frozen>;
      throw new Error("se soltó");
    });
    await r.mostrarSinPatrocinio({ motivo: "cupo-cuenta", que: "sorteos", liberaEn: LIBERA });
    r.alApretarSellar();
    await esperar(() => expect(sellar).toHaveBeenCalled());
    await terminoElSello(sellar);
    const { tomarLaEleccion } = await import("./sortear-propio");
    expect(tomarLaEleccion()).toBe(true);
  });

  it("con el tope de sellos, el sorteo sigue yendo por el portero como siempre", async () => {
    h.xlmBalance.mockResolvedValue(0);
    h.fund.mockImplementation(async () => void h.xlmBalance.mockResolvedValue(10_000));
    red(bien());
    const { r, sellar } = await cargar();
    await r.mostrarSinPatrocinio({ motivo: "cupo-cuenta", que: "sellos", liberaEn: LIBERA });
    r.alApretarSellar();
    await esperar(() => expect(sellar).toHaveBeenCalledWith({ saltarChequeo: true, pagarConMiCuenta: true }));
    const { tomarLaEleccion } = await import("./sortear-propio");
    expect(tomarLaEleccion()).toBe(false);
  });
});

describe("caso 5: el protocolo cambió", () => {
  it("una versión nueva con la simulación bien: amarillo y se sella igual", async () => {
    red(bien({ protocolo: 31 }));
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(caja().className).toContain("amarillo");
    expect(frase()).toBe("La red cambió algo y Tinkazo todavía no se puso al día. Se puede sellar igual.");
    expect(boton().textContent).toBe("Sellar la lista");
  });

  it("el Protocolo 30 (Bell) ya es conocido: no avisa", async () => {
    red(bien({ protocolo: 30 }));
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(visible()).toBe(false);
  });

  it("solo frena si la simulación falla, con 'Seguir sin sello' como principal", async () => {
    red(bien({ protocolo: 31, simulacion: "error" }));
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(caja().className).toContain("rojo");
    expect(boton().textContent).toBe("Seguir sin sello");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Probar ahora"]);
  });
});

describe("'Seguir sin sello' pide confirmar y desalienta", () => {
  async function enRojo() {
    red(bien({ protocolo: 31, simulacion: "error" }));
    const c = await cargar();
    await c.r.chequearAntesDeSellar();
    return c;
  }

  it("el primer toque no sigue: pregunta, y la acción principal es 'Esperar', con 'Seguir igual' en chiquito", async () => {
    const { r, sellar } = await enRojo();
    expect(r.alApretarSellar()).toBe(true);
    expect(sellar).not.toHaveBeenCalled();
    expect(frase()).toBe("Sin sello, nadie va a poder comprobar este sorteo después. ¿Seguir igual?");
    expect(boton().textContent).toBe("Esperar");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["Seguir igual"]);
    // Nada de lo que se lee dice "verificable" ni habla de XLM.
    expect(frase() + boton().textContent).not.toMatch(/verific|XLM/i);
  });

  it("'Seguir igual' sigue sin sello, sin volver a frenar por el chequeo", async () => {
    const { r, sellar } = await enRojo();
    const reloj = vi.spyOn(performance, "now");
    try {
      reloj.mockReturnValue(10_000);
      r.alApretarSellar();
      reloj.mockReturnValue(10_000 + r.GUARDA_DE_LA_PREGUNTA_MS + 100);
      caja().botones()[0]?.click();
    } finally {
      reloj.mockRestore();
    }
    await esperar(() => expect(sellar).toHaveBeenCalledWith({ sinSello: true, saltarChequeo: true, sinLlave: true }));
    expect(visible()).toBe(false);
  });

  it("un doble toque no atraviesa la pregunta: el segundo, dentro de la guarda, no hace nada", async () => {
    const { r, sellar } = await enRojo();
    const reloj = vi.spyOn(performance, "now");
    try {
      reloj.mockReturnValue(10_000);
      expect(r.alApretarSellar()).toBe(true);
      reloj.mockReturnValue(10_000 + r.GUARDA_DE_LA_PREGUNTA_MS - 100);
      // Se atiende (el clic no cae en "Sellar la lista" de siempre) pero no contesta la pregunta.
      expect(r.alApretarSellar()).toBe(true);
      caja().botones()[0]?.click();
      await new Promise((ok) => setTimeout(ok, 50));
      expect(sellar).not.toHaveBeenCalled();
      expect(boton().textContent).toBe("Esperar");
    } finally {
      reloj.mockRestore();
    }
  });

  it("'Esperar' vuelve a mirar y no sigue", async () => {
    const { r, sellar } = await enRojo();
    const reloj = vi.spyOn(performance, "now");
    try {
      reloj.mockReturnValue(10_000);
      r.alApretarSellar();
      reloj.mockReturnValue(10_000 + r.GUARDA_DE_LA_PREGUNTA_MS + 100);
      r.alApretarSellar();
    } finally {
      reloj.mockRestore();
    }
    await esperar(() => expect(boton().textContent).toBe("Seguir sin sello"));
    expect(sellar).not.toHaveBeenCalled();
  });

  it("en el medio de la confirmación 'refreshFreezeLabel' no pisa el botón", async () => {
    const { r } = await enRojo();
    r.alApretarSellar();
    expect(r.hayAccionDeRed()).toBe(true);
  });

  it("con un orden de turnos que no entra en la red, ni 'Seguir sin sello' ni 'Seguir igual' se aprietan", async () => {
    const { r, sellar } = await enRojo();
    // El documento de mentira no tiene las clases del DOM: con que existan, `instanceof` dice que no son campos.
    vi.stubGlobal("HTMLInputElement", class {});
    vi.stubGlobal("HTMLButtonElement", class {});
    // El modo «Orden de turnos» con una lista que pasa del tope de la red: no se puede sellar (turnos.ts).
    const { ponerModoTurnos, seguirLaLista } = await import("./turnos");
    const { topeDeGanadores } = await import("../stellar/config");
    seguirLaLista(topeDeGanadores() + 8);
    ponerModoTurnos(true);
    // La red vuelve a pintar su caso (como el chequeo de fondo cuando la lista cambia): la acción queda apagada.
    await r.chequearAntesDeSellar();
    expect(boton().textContent).toBe("Seguir sin sello");
    expect(boton().disabled).toBe(true);
    // La pregunta de la confirmación tampoco: un orden incompleto no se sigue sin sello.
    r.alApretarSellar();
    expect(boton().textContent).toBe("Esperar");
    expect(caja().botones().find((b) => b.textContent === "Seguir igual")?.disabled).toBe(true);
    expect(sellar).not.toHaveBeenCalled();
    // Apagado el modo, la acción de la red vuelve a poderse apretar.
    ponerModoTurnos(false);
    await r.chequearAntesDeSellar();
    expect(boton().textContent).toBe("Seguir sin sello");
    expect(boton().disabled).toBe(false);
  });

  it("con un Amigo secreto con alguien dos veces, 'Seguir sin sello' queda apagado al repintar", async () => {
    const { r, sellar } = await enRojo();
    await amigoConRepetido();
    await r.chequearAntesDeSellar();
    expect(boton().textContent).toBe("Seguir sin sello");
    expect(boton().disabled).toBe(true);
    r.alApretarSellar();
    expect(boton().textContent).toBe("Esperar");
    expect(caja().botones().find((b) => b.textContent === "Seguir igual")?.disabled).toBe(true);
    expect(sellar).not.toHaveBeenCalled();
  });
});

/**
 * Un Amigo secreto con Ana dos veces en el cuadro: la lista de `participants.ts` deja Sellar apagado, y la red, que no
 * tiene la lista a mano, la lee del mismo cuadro al repintar el botón.
 */
async function amigoConRepetido(): Promise<void> {
  // El documento de mentira no tiene las clases del DOM: con que existan, `instanceof` dice que no son campos.
  vi.stubGlobal("HTMLInputElement", class {});
  vi.stubGlobal("HTMLButtonElement", class {});
  els["ta"] = Object.assign(new El("textarea"), { value: "Ana\nBeto\nana\nCarla" });
  const { ponerModoAmigo, seguirLaLista } = await import("./turnos");
  seguirLaLista(4);
  ponerModoAmigo(true);
  boton().disabled = true;
}

describe("un Amigo secreto con alguien dos veces en la lista", () => {
  it("la red bien, al repintar 'Sellar la lista', no lo vuelve a prender", async () => {
    red(bien());
    const { r } = await cargar();
    await amigoConRepetido();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(boton().textContent).toBe("Sellar la lista");
    expect(boton().disabled).toBe(true);
  });

  it("sin repetidos, el repintado lo deja prendido como siempre", async () => {
    red(bien());
    const { r } = await cargar();
    await amigoConRepetido();
    (els["ta"] as El & { value: string }).value = "Ana\nBeto\nCarla\nDiego";
    await r.chequearAntesDeSellar();
    expect(boton().disabled).toBe(false);
  });
});

describe("después de sellar", () => {
  it("la caja y el botón de un toque se van, y 'Seguir sin sello' deja la caja con su estado", async () => {
    red(bien({ simulacion: "caro" }));
    const { r, app } = await cargar();
    await r.chequearAntesDeSellar();
    expect(visible()).toBe(true);
    r.marcarSellado(true);
    app.frozen = { names: ["a", "b"], listHash: "x", ts: 1, at: "", prize: "", round: 5 };
    r.limpiarRed();
    expect(visible()).toBe(false);
    expect((els["red-fila"] as El).style.display).toBe("none");
    // Sellada la lista, el botón ya no es de la red.
    expect(r.alApretarSellar()).toBe(false);
  });

  it("con quien ganó a la vista, la caja de sin sello se va: lo dice el resultado, y acá tapaba su nombre", async () => {
    red(bien());
    let cambia: () => unknown = () => undefined;
    vi.stubGlobal("MutationObserver", class { constructor(private f: () => unknown) {} observe(el: El) { if (el.id === "winner-box") cambia = this.f; } });
    els["winner-box"] = Object.assign(new El(), { id: "winner-box" });
    const { r, app } = await cargar();
    r.verSinSello("vencio");
    cambia();
    expect(visible()).toBe(true);
    app.drawn = { winners: [0] } as never;
    cambia();
    expect(visible()).toBe(false);
  });

  it("sin sello: la caja dice que sigue intentando, con Reintentar al lado de la frase", async () => {
    red(bien());
    const { r } = await cargar();
    const reintentar = vi.fn();
    r.verSinSello("esperando", reintentar);
    expect(frase()).toBe("Sin sello. Sigo intentando.");
    const [b] = caja().botones();
    expect(b?.textContent).toBe("Reintentar");
    // Los dos en un renglón: con el botón debajo, la caja tapaba a la gente toda la espera.
    expect(caja().hijos).toHaveLength(1);
    b?.click();
    expect(reintentar).toHaveBeenCalledTimes(1);
    r.verSinSello("entro");
    expect(frase()).toBe("Entró el sello: este sorteo sí se puede comprobar.");
    r.verSinSello("vencio");
    expect(frase()).toBe("El sello no entró a tiempo. Este sorteo queda sin sello: no se puede comprobar.");
    expect(caja().botones()).toHaveLength(0);
  });
});

describe("el reloj del aparato corrido (issue 529)", () => {
  /** La red va `s` segundos por delante del aparato, y el contrato mira la ronda de la muestra con su hora. */
  async function redAdelante(s: number, conHora = true): Promise<void> {
    const ahora = (): number => Date.now() + s * 1000;
    falsa = redFalsa(bien(), ahora);
    const [{ TransactionBuilder, Networks, scValToNative }, { roundTime }] = await Promise.all([import("@stellar/stellar-sdk"), import("../protocol/quicknet")]);
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      const pedido = JSON.parse(init.body) as { method: string; params: { transaction: string } };
      const r = await falsa.fetch(url, init);
      const cuerpo = (await r.json()) as { result: Record<string, unknown> };
      if (pedido.method === "getLatestLedger" && !conHora) delete cuerpo.result.closeTime;
      if (pedido.method === "simulateTransaction") {
        const tx = TransactionBuilder.fromXDR(pedido.params.transaction, Networks.TESTNET) as unknown as { operations: { func: { invokeContract: { args: Parameters<typeof scValToNative>[0][] } } }[] };
        const ronda = Number(scValToNative(tx.operations[0]?.func.invokeContract.args[4] as Parameters<typeof scValToNative>[0]));
        const falta = roundTime(ronda) - ahora() / 1000;
        if (falta < 30) cuerpo.result = { error: "HostError: Error(Contract, #5)" };
        if (falta > 30 * 86_400) cuerpo.result = { error: "HostError: Error(Contract, #6)" };
      }
      return { status: 200, ok: true, json: async () => cuerpo };
    });
  }

  it.each([5, 20, 300, 3 * 3600, 2 * 365 * 86_400])("atrasado %i segundos: el chequeo deja sellar y la hora queda sabida", async (s) => {
    await redAdelante(s);
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(visible()).toBe(false);
    const { correccionDelReloj } = await import("../stellar/hora-de-la-red");
    if (s === 5) expect(correccionDelReloj()).toBe(0);
    else expect(Math.abs(correccionDelReloj() - s)).toBeLessThanOrEqual(5);
  });

  it("atrasado y sin que el servicio diga la hora: no culpa a la red, y deja que el sello diga lo suyo", async () => {
    await redAdelante(300, false);
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    const { seSabeLaHora } = await import("../stellar/hora-de-la-red");
    expect(seSabeLaHora()).toBe(false);
  });
});

describe("con la llave de quien organiza", () => {
  afterEach(() => void vi.unstubAllEnvs());

  /**
   * La red tarda hasta que la prueba la suelta. Todos los pedidos esperan lo mismo, también uno que sale después de soltarlos: si no, ese
   * quedaba colgado hasta vencer, y su mirada terminaba en el medio de la prueba siguiente.
   */
  const redQueEspera = (deVerdad: typeof fetch): { cuantos: number; soltar(): void } => {
    let soltar: () => void = () => undefined;
    const sueltos = new Promise<void>((r) => (soltar = r)), pide = { cuantos: 0, soltar: () => soltar() };
    vi.stubGlobal("fetch", (async (...a: Parameters<typeof fetch>) => {
      pide.cuantos++;
      await sueltos;
      return deVerdad(...a);
    }) as typeof fetch);
    return pide;
  };

  it("con la sesión del ingreso propio y Stellar caído, la caja lo dice antes del toque con lo que es de la red, sin lo del camino de hoy", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    h.sesion = { label: "Tinkazo", address: `tk:${"a".repeat(64)}` };
    h.wallet = null;
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    await cargar();
    hayLista();
    await esperar(() => expect(visible()).toBe(true));
    expect(frase()).toBe("El registro no contesta. Vuelvo a probar en 0:15.");
    expect(boton().textContent).toBe("Probar ahora");
    // Nada del camino de hoy (pagar con la cuenta, cargar saldo): esta cuenta sella con su llave.
    expect(caja().botones().map((b) => b.textContent)).toEqual([]);
  });

  it("con Stellar caído y la cuenta que sella con su llave, la caja lo dice antes de tocar Sortear: Probar ahora, y a la tercera vuelta Seguir sin sello", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    const { r, sellar } = await cargar();
    boton().dataset.llaveCamino = "llave";
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Vuelvo a probar en 0:15."));
    expect(visible()).toBe(true);
    expect(boton().textContent).toBe("Probar ahora");
    expect(caja().className).toContain("rojo");
    expect(caja().botones()).toEqual([]);
    // Una frase y nada más encima de la gente: tampoco Ver detalle.
    expect(h.detalles).toBe(0);
    const salida = (): El | undefined => caja().botones().find((b) => b.textContent === "Seguir sin sello");
    for (let i = 0; i < 3; i++) {
      const antes = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(15_000);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Vuelvo a probar en 0:15."));
    }
    await vi.waitFor(() => expect(salida()).toBeDefined());
    // Al lado de la frase y no en otra fila: la caja no crece encima de la gente.
    expect(caja().buscar("red-frase")?.botones()).toEqual([salida()]);
    expect(caja().buscar("red-sub")).toBeNull();
    expect(boton().textContent).toBe("Probar ahora");
    // Seguir sin sello: pide confirmar, y sigue por el modo libre de hoy, sin que la llave tome el toque.
    salida()?.click();
    expect(frase()).toBe("Sin sello, nadie va a poder comprobar este sorteo después. ¿Seguir igual?");
    const reloj = vi.spyOn(performance, "now");
    try {
      reloj.mockReturnValue(performance.now() + r.GUARDA_DE_LA_PREGUNTA_MS + 500);
      caja().botones()[0]?.click();
    } finally {
      reloj.mockRestore();
    }
    // Y dice que sella con su llave: el sello no se sigue intentando con la otra cuenta (#593).
    await vi.waitFor(() => expect(sellar).toHaveBeenCalledWith({ sinSello: true, saltarChequeo: true, sinLlave: true, sellaConSuLlave: true }));
    vi.useRealTimers();
  });

  it("con la llave y sin internet, la caja dice que no hay internet antes de tocar Sortear, sin ofrecer Seguir sin sello", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    h.internet = "sin";
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    await cargar();
    boton().dataset.llaveCamino = "llave";
    hayLista();
    await esperar(() => expect(visible()).toBe(true));
    expect(frase()).toBe("No tenés internet. Vuelvo a probar en 0:05.");
    expect(boton().textContent).toBe("Probar ahora");
    expect(caja().botones().map((b) => b.textContent)).toEqual([]);
  });

  it("con la llave y la red bien, la tecla queda como la dejó quien la escribe: puede decir otra cosa que Sortear", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    red(bien());
    await cargar();
    boton().dataset.llaveCamino = "llave";
    hayLista();
    boton().textContent = "Preparar esta compu";
    await esperar(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await new Promise((x) => setTimeout(x, 200));
    expect(visible()).toBe(false);
    expect(boton().textContent).toBe("Preparar esta compu");
  });

  it("con la llave, cuando la red vuelve la caja se va, no se sella sola y se avisa para que la tecla se escriba de nuevo", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    const { sellar } = await cargar();
    boton().dataset.llaveCamino = "llave";
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(visible()).toBe(true));
    const avisos = vi.fn();
    document.addEventListener("tinkazo:alcanzan", avisos);
    red(bien());
    await vi.advanceTimersByTimeAsync(15_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    expect(avisos).toHaveBeenCalledTimes(1);
    expect(sellar).not.toHaveBeenCalled();
  });

  it("con un sello de la llave en duda, la caja no sale: la tecla ya lo cuenta, y Seguir sin sello no se ofrece", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    await cargar(undefined, () => true);
    boton().dataset.llaveCamino = "llave";
    hayLista();
    boton().textContent = "Probar de nuevo";
    await esperar(() => expect(falsa.pedidos.length).toBeGreaterThan(1));
    await new Promise((x) => setTimeout(x, 300));
    expect(visible()).toBe(false);
    expect(boton().textContent).toBe("Probar de nuevo");
  });

  it("si el toque era de la cuenta de siempre y mientras espera a la red el botón pasa a la llave, no se sella sola: el desbloqueo lo pide un toque", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    const { r, sellar } = await cargar();
    hayLista();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(frase()).toContain("Sigo sol");
    boton().dataset.llaveCamino = "llave";
    red(bien());
    await vi.advanceTimersByTimeAsync(16_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sellar).not.toHaveBeenCalled();
  });

  it.each([
    ["la lista de una campaña, o con un sello del camino de siempre en duda", "llave"],
    ["Ahora no al preparar el aparato", "pedir-aparato"],
  ])("el toque que fue por el camino de siempre aunque el botón nombre la llave sigue solo cuando vuelve la red, por ese mismo camino: %s", async (_que, camino) => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    const { r, sellar } = await cargar();
    boton().dataset.llaveCamino = camino;
    hayLista();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(frase()).toBe("El registro no contesta. Sigo solo.");
    expect(caja().botones().map((b) => b.textContent)).toEqual(["No sortear ahora"]);
    red(bien());
    await vi.advanceTimersByTimeAsync(16_000);
    await vi.waitFor(() => expect(sellar).toHaveBeenCalledTimes(1));
    // Sin la llave: es la cuenta que iba a sellar, y sin otro toque no se pide ningún desbloqueo ni se abre preparar el aparato.
    expect(sellar).toHaveBeenCalledWith({ saltarChequeo: true, tocadoEn: expect.any(Number), sinLlave: true });
  });

  it.each([
    ["nada más: sigue intentando con esa cuenta", false],
    ["se va una caja que sobraba", false],
    ["la cuenta cambia y vuelve", true],
    ["otra lista", true],
    ["un toque nuevo por la llave", true],
    ["el sello entró", true],
  ])("vencido el toque del camino de siempre, Seguir sin sello sabe por dónde fue. Pasa esto: %s", async (que, conSuLlave) => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    const caidos = (): void => red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    caidos();
    els["seal-status"] = new El("div");
    const { r, app, sellar } = await cargar();
    boton().dataset.llaveCamino = "llave";
    hayLista();
    const toco = Date.now();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    expect(frase()).toBe("El registro no contesta. Sigo solo.");
    vi.setSystemTime(toco + 121_000);
    const salida = (): El | undefined => caja().botones().find((b) => b.textContent === "Seguir sin sello");
    const sesion = (detail: string): void => (oyentesDoc["tinkazo:sesion"] ?? []).forEach((f) => f({ detail }));
    if (que.startsWith("se va")) r.limpiarRed();
    else if (que.startsWith("la cuenta")) [`${DIR}X`, DIR].forEach(sesion);
    else if (que === "otra lista") (els["names"] as El).textContent = "Ana Beto Nora";
    else if (que.startsWith("un toque")) [true, false].forEach((v) => r.marcarSellado(v, true));
    else if (que.startsWith("el sello")) {
      app.frozen = { names: ["a", "b"], listHash: "x", ts: 1, at: "", prize: "", round: 5 };
      r.limpiarRed();
      app.frozen = null;
    }
    hayLista(3);
    for (let i = 0; i < 8 && !salida(); i++) {
      const antes = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(15_000);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      await vi.advanceTimersByTimeAsync(10);
    }
    await vi.waitFor(() => expect(salida()).toBeDefined());
    salida()?.click();
    const reloj = vi.spyOn(performance, "now");
    try {
      reloj.mockReturnValue(performance.now() + r.GUARDA_DE_LA_PREGUNTA_MS + 500);
      caja().botones()[0]?.click();
    } finally {
      reloj.mockRestore();
    }
    await vi.waitFor(() => expect(sellar).toHaveBeenCalledTimes(1));
    expect(sellar).toHaveBeenCalledWith({ sinSello: true, saltarChequeo: true, sinLlave: true, ...(conSuLlave ? { sellaConSuLlave: true } : {}) });
  });

  it("con la llave y la red solo lenta no sale ninguna caja, y la tecla queda como estaba: se puede sellar igual", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    red({ [SDF as string]: { ledgerHace: 90 }, [ANKR]: { ledgerHace: 90 } });
    await cargar();
    boton().dataset.llaveCamino = "llave";
    hayLista();
    boton().textContent = "Preparar esta compu";
    await esperar(() => expect(falsa.pedidos.length).toBeGreaterThan(1));
    await new Promise((x) => setTimeout(x, 300));
    expect(visible()).toBe(false);
    expect(boton().textContent).toBe("Preparar esta compu");
  });

  it("con la llave y la conexión de la persona muy lenta tampoco sale: la tecla sigue siendo Sortear", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    h.internet = "lento";
    // Los dos se cortan por tiempo: nadie contestó, ni bien ni mal.
    const pide = vi.fn(() => new Promise((_, no) => setTimeout(() => no(new DOMException("The operation timed out.", "TimeoutError")), 4000)));
    vi.stubGlobal("fetch", pide);
    const { r } = await cargar();
    boton().dataset.llaveCamino = "llave";
    hayLista();
    boton().textContent = "Sortear";
    await vi.advanceTimersByTimeAsync(10_000);
    expect(pide.mock.calls.length).toBeGreaterThan(1);
    expect([visible(), r.hayAccionDeRed(), boton().textContent]).toEqual([false, false, "Sortear"]);
  });

  it("la caja de un toque que fue por el camino de siempre no se borra al volver a mirar, si el problema sigue y la lista es la misma", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(bien({ protocolo: 31, simulacion: "error" }));
    const { r } = await cargar();
    boton().dataset.llaveCamino = "llave";
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    // Antes del toque no es de esta cuenta: la caja no sale.
    await vi.advanceTimersByTimeAsync(10);
    expect(visible()).toBe(false);
    expect(await r.chequearAntesDeSellar()).toBe(false);
    const dice = frase();
    expect([visible(), dice !== ""]).toEqual([true, true]);
    for (let i = 0; i < 2; i++) {
      const antes = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(60_000);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      await vi.advanceTimersByTimeAsync(10);
      expect([visible(), frase()]).toEqual([true, dice]);
    }
    // Con otra lista ya no es de ese toque: esta la sella la llave.
    (els["names"] as El).textContent = "Ana Beto Nora";
    hayLista(3);
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
  });

  it("la pregunta de Seguir sin sello no se va mientras la persona la lee, aunque la tecla se vuelva a pintar", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    const { r } = await cargar();
    boton().dataset.llaveCamino = "llave";
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(visible()).toBe(true));
    const salida = (): El | undefined => caja().botones().find((b) => b.textContent === "Seguir sin sello");
    for (let i = 0; i < 5 && !salida(); i++) {
      const antes = falsa.pedidos.length;
      await vi.advanceTimersByTimeAsync(15_000);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(antes));
      await vi.waitFor(() => expect(frase()).toBe("El registro no contesta. Vuelvo a probar en 0:15."));
    }
    salida()?.click();
    expect(frase()).toContain("¿Seguir igual?");
    // Es lo que mira la pintada de la tecla para sacar la caja del camino de hoy.
    expect(r.cajaDeLaRevisionPrevia()).toBe(false);
  });

  it("sin la bandera, la de siempre: la caja sale", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    await cargar();
    hayLista();
    await esperar(() => expect(visible()).toBe(true));
  });

  it("si mientras se miraba la red el botón pasó a la llave, lo que la red dice del camino de hoy no le toma el botón", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    red(bien({ simulacion: "caro" }));
    const aTiempo = falsa.fetch;
    // La red tarda: lo que se pidió queda esperando hasta que la prueba lo suelta.
    const pide = redQueEspera(aTiempo);
    await cargar();
    hayLista();
    await esperar(() => expect(pide.cuantos).toBeGreaterThan(0));
    // Mientras tanto llegó la llave y el botón es suyo (preparar el aparato).
    boton().dataset.llaveCamino = "pedir-aparato";
    pide.soltar();
    await new Promise((x) => setTimeout(x, 300));
    expect(visible()).toBe(false);
    expect(boton().textContent).toBe("Sellar la lista");
  });

  it("si mientras se volvía a mirar la red el botón pasó a la llave, la caja del camino de hoy que había quedado de antes se va", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    // Solo la hora es de mentira: así se puede adelantar y la mirada siguiente no usa la de hace un rato.
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    red(bien({ simulacion: "caro" }));
    const aTiempo = falsa.fetch;
    const { r } = await cargar();
    hayLista();
    // La primera mirada dejó la caja a la vista, y es la de esta página: una mirada que quedó de otra prueba pinta en el mismo lugar.
    await esperar(() => expect([visible(), r.hayAccionDeRed()]).toEqual([true, true]));
    // Pasó el minuto: la mirada siguiente vuelve a preguntar, y la red tarda.
    vi.setSystemTime(Date.now() + 120_000);
    const pide = redQueEspera(aTiempo);
    hayLista();
    await esperar(() => expect(pide.cuantos).toBeGreaterThan(0));
    boton().dataset.llaveCamino = "pedir-aparato";
    pide.soltar();
    await esperar(() => expect(visible()).toBe(false));
    vi.useRealTimers();
  });
});

/**
 * El toque de Sellar (#576): la red se mira con la página quieta, mientras se arma la lista, y el toque usa lo que se midió, sin
 * volver a preguntarle a la red ni esperar una recarga. La hora es de mentira (la del aparato y la del reloj que no salta, juntas):
 * así lo medido queda viejo sin que el reloj parezca haber saltado.
 */
describe("el toque de Sellar usa lo que se midió con la página quieta", () => {
  it("con lo medido al día no vuelve a mirar la red, aunque tenga más de un minuto", async () => {
    vi.useFakeTimers({ toFake: ["Date", "performance"] });
    red(bien());
    const { r } = await cargar();
    // La mirada de antes del toque.
    expect(await r.chequearAntesDeSellar()).toBe(true);
    const n = falsa.pedidos.length;
    expect(n).toBeGreaterThan(0);
    vi.advanceTimersByTime(r.VIDA_DE_LO_MEDIDO_MS - 5_000);
    expect(await r.chequearAntesDeSellar({ conLoSabido: true })).toBe(true);
    expect(falsa.pedidos).toHaveLength(n);
  });

  it("con lo medido vencido vuelve a mirar en el toque: la red que se cayó después frena antes de mandar el sello", async () => {
    vi.useFakeTimers({ toFake: ["Date", "performance"] });
    red(bien());
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    vi.advanceTimersByTime(r.VIDA_DE_LO_MEDIDO_MS + 1_000);
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    expect(await r.chequearAntesDeSellar({ conLoSabido: true })).toBe(false);
    expect(falsa.pedidos.length).toBeGreaterThan(0);
    expect(boton().textContent).toBe("Probar ahora");
  });

  it("sin nada medido mira la red como siempre, y frena antes de mandar con la acción del caso", async () => {
    red(bien({ simulacion: "caro" }));
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar({ conLoSabido: true })).toBe(false);
    expect(falsa.pedidos.length).toBeGreaterThan(0);
    expect(frase()).toBe("Hoy sellar cuesta más de lo que Tinkazo puede pagar.");
    expect(boton().textContent).toBe("Sellar con saldo de prueba");
  });

  it("si lo medido no deja sellar y la tecla lo decía, frena con la acción del caso y sin mirar otra vez", async () => {
    vi.useFakeTimers({ toFake: ["Date", "performance"] });
    red(bien({ simulacion: "caro" }));
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(false);
    const n = falsa.pedidos.length;
    vi.advanceTimersByTime(30_000);
    expect(await r.chequearAntesDeSellar({ conLoSabido: true })).toBe(false);
    expect(falsa.pedidos).toHaveLength(n);
    expect(frase()).toBe("Hoy sellar cuesta más de lo que Tinkazo puede pagar.");
    expect(boton().textContent).toBe("Sellar con saldo de prueba");
  });

  it("un rojo que la tecla ya no decía no frena el toque: se vuelve a mirar", async () => {
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    const { r } = await cargar();
    hayLista();
    await esperar(() => expect(visible()).toBe(true));
    // Se borró un nombre: la caja se va, y lo medido (rojo) queda guardado.
    hayLista(1);
    await esperar(() => expect(visible()).toBe(false));
    // La red volvió y la lista otra vez tiene dos nombres: el toque llega antes de la mirada de fondo.
    red(bien());
    (els["names"] as El).hijos = [new El(), new El()];
    expect(await r.chequearAntesDeSellar({ conLoSabido: true })).toBe(true);
    expect(falsa.pedidos.length).toBeGreaterThan(0);
    expect(visible()).toBe(false);
  });
});

describe("con el ingreso propio, quien entró con Google y tiene el aparato para ofrecer sella por el camino de hoy", () => {
  afterEach(() => void vi.unstubAllEnvs());

  it("la red se mira antes del toque y la tecla dice el corte", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    await cargar();
    boton().dataset.llaveCamino = "pedir-aparato";
    hayLista();
    await esperar(() => expect(visible()).toBe(true));
    expect(boton().textContent).toBe("Probar ahora");
  });

  it("sin nada medido, el toque mide como siempre y no sella a ciegas", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    const { r } = await cargar();
    boton().dataset.llaveCamino = "pedir-aparato";
    expect(await r.chequearAntesDeSellar({ conLoSabido: true })).toBe(false);
    expect(falsa.pedidos.length).toBeGreaterThan(0);
  });
});

/**
 * Lo que el toque usa de la red sigue al día sin pisar lo que la persona lee (#576): volver a la pestaña o a la conexión mide
 * enseguida, pero no borra el motivo de un sello que no entró; esa medida forzada no se pierde si en ese momento la lista se
 * vuelve a dibujar; el corte de la conexión deja lo medido sin valor para el toque; una recarga en camino se espera; y la
 * vigilancia en verde descansa si la página no cambia.
 */
describe("lo que el toque usa de la red sigue al día sin pisar lo que se lee", () => {
  let oyentesWin: Record<string, Array<(e: unknown) => void>>;
  /** Una ventana de mentira, para los avisos de la conexión. Va antes de `cargar`, que es cuando la pantalla se suscribe. */
  const conVentana = (): void => {
    oyentesWin = {};
    vi.stubGlobal("window", { addEventListener: (tipo: string, f: (e: unknown) => void) => void (oyentesWin[tipo] ??= []).push(f) });
  };
  const avisar = (tipo: "online" | "offline"): void => {
    for (const f of oyentesWin[tipo] ?? []) f({});
  };
  const cortada = (): Record<string, RpcDeMentira> => ({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });

  it.each(["pestaña", "online", "offline"] as const)("volver (%s) mide, pero no borra el motivo de un sello que no entró aunque la red esté en verde", async (como) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    conVentana();
    red(bien());
    const { r } = await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await r.mostrarCostoAlto(69.2, false);
    const motivo = frase();
    const accion = boton().textContent;
    expect(visible()).toBe(true);
    const n = falsa.pedidos.length;
    if (como === "pestaña") volverALaPestana();
    else avisar(como);
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(n));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(visible(), como).toBe(true);
    expect(frase(), como).toBe(motivo);
    expect(boton().textContent, como).toBe(accion);
  });

  it("volver a la pestaña mide aunque en ese momento la lista se vuelva a dibujar, y el corte se dice antes del toque", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(bien());
    await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(visible()).toBe(false);
    red(cortada());
    volverALaPestana();
    // La lista se vuelve a dibujar enseguida: otra mirada, sin forzar, que no se come la de volver a la pestaña.
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(visible()).toBe(true));
    expect(boton().textContent).toBe("Probar ahora");
  });

  it("si internet se corta con la lista armada se dice antes del toque, y al volver la caja se va sola sin sellar nada", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    conVentana();
    red(bien());
    const { sellar } = await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(visible()).toBe(false);
    vi.stubGlobal("navigator", { onLine: false });
    h.internet = "sin";
    avisar("offline");
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(frase()).toBe("No tenés internet. Vuelvo a probar en 0:05."));
    expect(boton().textContent).toBe("Probar ahora");
    // Quien está escribiendo su lista sigue donde estaba.
    expect(h.aLaVista).toBe(0);
    h.internet = "bien";
    vi.stubGlobal("navigator", { onLine: true });
    avisar("online");
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(visible()).toBe(false));
    expect(boton().textContent).toBe("Sellar la lista");
    expect(sellar).not.toHaveBeenCalled();
  });

  it("si el navegador dice que no hay internet por error, la tecla sigue siendo Sellar y el toque sella", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    conVentana();
    red(bien());
    vi.stubGlobal("navigator", { onLine: false });
    const { r } = await cargar();
    hayLista();
    avisar("offline");
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await vi.advanceTimersByTimeAsync(1_000);
    expect([visible(), boton().textContent]).toEqual([false, "Sellar la lista"]);
    expect(r.alApretarSellar()).toBe(false);
    expect(await r.chequearAntesDeSellar({ conLoSabido: true })).toBe(true);
  });

  it("un sello que falló por otra cosa no queda esperando: si después se corta internet la caja no promete seguir sola, y al volver no sella", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    conVentana();
    red(bien());
    const { r, sellar } = await cargar();
    hayLista();
    // La red estaba bien y el sello empezó: el contrato o la firma dijeron que no, y la tecla volvió.
    expect(await r.chequearAntesDeSellar()).toBe(true);
    r.marcarSellado(true);
    r.marcarSellado(false);
    vi.stubGlobal("navigator", { onLine: false });
    h.internet = "sin";
    avisar("offline");
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(frase()).toBe("No tenés internet. Vuelvo a probar en 0:05."));
    h.internet = "bien";
    vi.stubGlobal("navigator", { onLine: true });
    avisar("online");
    await vi.advanceTimersByTimeAsync(20_000);
    await vi.waitFor(() => expect(visible()).toBe(false));
    expect(boton().textContent).toBe("Sellar la lista");
    expect(sellar).not.toHaveBeenCalled();
  });

  describe("con un toque que espera a que la red vuelva, cualquier mirada que la encuentre bien sigue sellando", () => {
    const QUE_SIGUE = "El registro no contesta. Sigo solo.";
    /** La lista que se vuelve a dibujar, como la avisa el navegador. */
    let redibujar: () => void;
    /** Con la lista armada y la red bien, se toca, el sello se corta y la caja promete que sigue sola. */
    const conElToqueEsperando = async (antes = 0) => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
      const oyen: Array<() => void> = [];
      vi.stubGlobal("MutationObserver", class {
        constructor(private f: () => void) {}
        observe(que: unknown) {
          if (que === els["names"]) oyen.push(this.f);
        }
      });
      redibujar = () => oyen.forEach((f) => f());
      red(bien());
      const linea = (els["seal-status"] = new El("div")), c = await cargar();
      hayLista();
      await vi.advanceTimersByTimeAsync(900);
      await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
      await vi.advanceTimersByTimeAsync(antes);
      red(cortada());
      expect(await c.r.verLaRedTrasFallar()).toBe(true);
      expect(frase()).toBe(QUE_SIGUE);
      return { ...c, linea };
    };

    it.each(["volver a la pestaña", "la lista que se vuelve a dibujar"])("%s", async (como) => {
      const { sellar, linea } = await conElToqueEsperando();
      red(bien());
      if (como === "volver a la pestaña") volverALaPestana();
      else redibujar();
      await vi.advanceTimersByTimeAsync(900);
      await vi.waitFor(() => expect(visible()).toBe(false));
      await vi.waitFor(() => expect(sellar).toHaveBeenCalledWith({ saltarChequeo: true, tocadoEn: expect.any(Number) }));
      // Una sola vez, aunque el reloj de la caja también estuviera por mirar.
      await vi.advanceTimersByTimeAsync(20_000);
      expect(sellar).toHaveBeenCalledTimes(1);
      expect(linea.textContent).toBe("");
    });

    it("la vigilancia de cada minuto: la caja nunca se va antes que el sello", async () => {
      // La vigilancia arrancó con la primera mirada y el reloj de la caja unos segundos después: le toca a ella primero.
      const { sellar } = await conElToqueEsperando(5_000);
      for (let s = 0; s < 52; s++) await vi.advanceTimersByTimeAsync(1_000);
      expect([visible(), sellar.mock.calls.length]).toEqual([true, 0]);
      red(bien());
      const huecos: boolean[] = [];
      for (let s = 0; s < 60 && !sellar.mock.calls.length; s++) {
        await vi.advanceTimersByTimeAsync(250);
        huecos.push(!visible() && !sellar.mock.calls.length);
      }
      expect(sellar).toHaveBeenCalledTimes(1);
      expect(huecos).not.toContain(true);
    });

    it("si mientras tanto cambió la lista no se sella otra, y se dice", async () => {
      const { sellar, linea } = await conElToqueEsperando();
      ((els["names"] as El).hijos[0] as El).textContent = "Nora";
      red(bien());
      redibujar();
      await vi.advanceTimersByTimeAsync(900);
      await vi.waitFor(() => expect(visible()).toBe(false));
      expect(linea.textContent).toBe("La lista no se cerró. Ya podés probar de nuevo.");
      await vi.advanceTimersByTimeAsync(20_000);
      expect(sellar).not.toHaveBeenCalled();
    });

    it("si mientras tanto cambió la cuenta tampoco sale con la otra", async () => {
      const { sellar } = await conElToqueEsperando();
      h.sesion = { label: "Otra", address: "GOTRA" };
      red(bien());
      await vi.advanceTimersByTimeAsync(16_000);
      await vi.waitFor(() => expect(visible()).toBe(false));
      expect(sellar).not.toHaveBeenCalled();
    });

    it("si el toque ya venció, volver a la pestaña no sella y lo dice", async () => {
      const { sellar, linea } = await conElToqueEsperando();
      vi.setSystemTime(Date.now() + 121_000);
      red(bien());
      volverALaPestana();
      await vi.advanceTimersByTimeAsync(900);
      await vi.waitFor(() => expect(linea.textContent).toBe("La lista no se cerró. Ya podés probar de nuevo."));
      expect(visible()).toBe(false);
      expect(sellar).not.toHaveBeenCalled();
    });
  });

  it("al cortarse la conexión, el toque que llega antes de la mirada nueva mide y no usa el verde de antes", async () => {
    vi.useFakeTimers({ toFake: ["Date", "performance"] });
    conVentana();
    red(bien());
    const { r } = await cargar();
    expect(await r.chequearAntesDeSellar()).toBe(true);
    red(cortada());
    avisar("offline");
    expect(await r.chequearAntesDeSellar({ conLoSabido: true })).toBe(false);
    expect(boton().textContent).toBe("Probar ahora");
  });

  it("con una carga en camino y la cuenta que paga sola, el toque hace su propia lectura corta del saldo y sigue si alcanza", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.wallet = { kind: "guest", address: DIR };
    h.xlmBalance.mockResolvedValue(0);
    // El grifo no contesta: la carga queda en camino.
    h.fund.mockImplementation(() => new Promise<void>(() => undefined));
    red(bien());
    const { r } = await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(h.fund).toHaveBeenCalled());
    // La carga llegó, pero lo medido todavía dice que no hay saldo: el toque lee el saldo y sigue, sin esperar la carga.
    h.xlmBalance.mockResolvedValue(10_000);
    let listo: boolean | null = null;
    void r.chequearAntesDeSellar({ conLoSabido: true }).then((x) => (listo = x));
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(listo).toBe(true));
    expect(h.fund).toHaveBeenCalledTimes(1);
  });

  it("con una carga en camino y el saldo que no se lee, la lectura del toque tiene un tope corto", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.wallet = { kind: "guest", address: DIR };
    h.xlmBalance.mockResolvedValue(0);
    h.fund.mockImplementation(() => new Promise<void>(() => undefined));
    red(bien());
    const { r } = await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(h.fund).toHaveBeenCalled());
    // La lectura del saldo no contesta nunca.
    h.xlmBalance.mockImplementation(() => new Promise<number>(() => undefined));
    let listo: boolean | null = null;
    void r.chequearAntesDeSellar({ conLoSabido: true }).then((x) => (listo = x));
    await vi.advanceTimersByTimeAsync(r.LECTURA_EN_EL_TOQUE_MS - 100);
    expect(listo).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    await vi.waitFor(() => expect(listo).toBe(false));
    expect(h.fund).toHaveBeenCalledTimes(1);
  });

  it("en verde y sin que la página cambie, la vigilancia descansa después de unas vueltas, y la lista que cambia la vuelve a armar", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    red(bien());
    const { r } = await cargar();
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await vi.advanceTimersByTimeAsync((r.VERDES_ANTES_DE_DESCANSAR + 1) * 61_000);
    const n = falsa.pedidos.length;
    await vi.advanceTimersByTimeAsync(10 * 61_000);
    expect(falsa.pedidos).toHaveLength(n);
    // La persona vuelve a la lista: la vigilancia vuelve y mide en la vuelta siguiente.
    hayLista(3);
    await vi.advanceTimersByTimeAsync(900 + 61_000);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(n));
  });

  it("las mediciones en verde seguidas se anotan una vez: no empujan afuera del registro lo que pasó antes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    h.xlmBalance.mockResolvedValue(10_000);
    red(bien());
    await cargar();
    const { leerRegistro } = await import("../stellar/registro-red");
    const chequeos = (): string[] => leerRegistro().filter((e) => e.paso === "chequeo").map((e) => e.nivel ?? "");
    hayLista();
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect(falsa.pedidos.length).toBeGreaterThan(0));
    await vi.advanceTimersByTimeAsync(5 * 61_000);
    expect(chequeos()).toEqual(["verde"]);
    // Un corte sí se anota, y el verde de cuando vuelve también.
    red({ [SDF as string]: { anda: "cortado" }, [ANKR]: { anda: "503" } });
    await vi.advanceTimersByTimeAsync(61_000);
    await vi.waitFor(() => expect(chequeos()[0]).toBe("rojo"));
    red(bien());
    await vi.advanceTimersByTimeAsync(61_000);
    await vi.waitFor(() => expect(chequeos()[0]).toBe("verde"));
    await vi.advanceTimersByTimeAsync(3 * 61_000);
    // De la más nueva a la más vieja: un verde, el corte (una o más vueltas) y el verde del principio.
    expect(chequeos()[0]).toBe("verde");
    expect(chequeos().at(-1)).toBe("verde");
    expect(chequeos().slice(1, -1).every((n) => n === "rojo")).toBe(true);
    expect(chequeos().length).toBeGreaterThanOrEqual(3);
  });
});
