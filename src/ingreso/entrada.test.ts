// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El ingreso propio en la página (`entrada.ts`, #557), con la llave, el aparato y la ventana de mentira: lo que se lee con la página
 * quieta es de quien está adentro y se vuelve a leer cuando hace falta, quien ya tenía su llave en este aparato no recibe la oferta de
 * preparar otra, las pantallas de la llave abiertas fuera del toque no ofrecen un Sellar que no sella, y la ventana no se abre dos veces.
 */

const G = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const C = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";
const SUJETO = "a".repeat(64);
const TK = `tk:${SUJETO}`;

type Acciones = import("../llave/pagina").AccionesDeLaPagina;

const h = vi.hoisted(() => ({
  estado: { quedan: 3, antes: undefined as undefined | { cuentas: string[]; porUnir: boolean }, llaves: [] as string[], perdidas: [] as string[] },
  lecturas: 0,
  aparato: { enApp: false, puedeSellar: true, tipo: "celular" },
  ventanas: [] as string[],
  opciones: null as null | { alEntrar: (e: unknown) => void; alSaltear?: () => void; alProveedor?: () => void; correoDeLaSesion?: () => string | null; sujetoDeLaSesion?: string; llave?: unknown },
  preparar: vi.fn(),
  abrirAparato: vi.fn(),
  /** Lo que dicen los packs que lo esperan. */
  espera: null as null | { titulo: string; linea: string },
  fallos: [] as string[],
  historia: vi.fn(),
  primerOficial: vi.fn(),
  practicar: vi.fn(() => true),
  /** El almacén de la pestaña no deja guardar la sesión de la llave. */
  pestanaBloqueada: false,
  /** La sesión de la llave en el almacén de la pestaña. */
  enLaPestana: null as string | null,
  /** El servicio dice que la sesión venció. */
  vencida: false,
  cortada: false,
  /** El servicio no contesta nada firme. */
  sinRespuesta: false,
  /** Lo que pasa mientras se lee: recibe el número de la lectura. */
  alLeer: null as null | ((n: number) => void),
  /** Lo de la llave no termina de bajar nunca (datos móviles flojos). */
  llaveColgada: false,
  /** El servicio atiende el cupón con la llave. */
  atiendeCupon: true,
  /** Las ventanas del cupón con la llave que se abrieron, y cuántas veces se había ofrecido preparar antes de cada una. */
  cupones: [] as number[],
  /** Lo de la llave espera a que esto se cumpla (una red lenta que después contesta). */
  pausa: null as Promise<void> | null,
  /** El estado espera a que esto se cumpla antes de contestar. */
  estadoTarda: null as Promise<void> | null,
  /** Lo de la llave del botón todavía no tiene su llave (`laLlave` da null). */
  sinLlave: false,
  /** Lo que contesta pedir los sorteos del mes, y cuántas veces se pidieron. */
  regalo: (async () => "dado") as () => Promise<string>,
  regalos: 0,
  /** Lo comprado con la llave espera a que esto se cumpla antes de contestar. */
  cuponTarda: null as Promise<void> | null,
  /** Cuántas veces se le pidió el estado al servicio, contesten o no. */
  pedidas: 0,
  /** Lo que contesta el servicio sobre el permiso por horas, y cuántas veces se le preguntó. */
  atiende: "no-se-sabe" as boolean | "sin-lugar" | "no-se-sabe",
  preguntas: 0,
  /** Lo que se contó: que tocó Entrar (y si fue en la tecla) y que entró. */
  contado: [] as string[],
}));

/** Lo de la llave, cuando baja: con `llaveColgada`, nunca. */
const cuandoBaje = vi.hoisted(() => async <T>(m: T): Promise<T> => {
  if (h.llaveColgada) await new Promise<void>(() => undefined);
  if (h.pausa) await h.pausa;
  return m;
});

vi.mock("../packs/arranque", () => ({ loQueLoEspera: async () => h.espera }));
vi.mock("../llave/carga", () => ({
  cargarLlave: async () => cuandoBaje({
    contextoDelArmado: () => ({ cliente: { atiendeElPermiso: async () => (h.preguntas++, h.atiende) }, clienteDeGoogle: "cliente" }),
    // Como el de verdad: lee la sesión del almacén que se le pasa, o del de la pestaña, y sin ella pide entrar sin preguntar nada.
    estadoConSesion: async (_c: unknown, _r: unknown, _a: unknown, _s: unknown, pestana?: { getItem(k: string): string | null }) => {
      const sesion = pestana ? pestana.getItem("sesion") : h.enLaPestana;
      h.pedidas++;
      if (!sesion) return { tipo: "entrar" };
      if (h.estadoTarda) await h.estadoTarda;
      h.lecturas++;
      h.alLeer?.(h.lecturas);
      if (h.vencida) return { tipo: "entrar", ...(h.cortada ? { cortada: SESION.vence } : {}) };
      if (h.sinRespuesta) return { tipo: "sin-respuesta" };
      return {
        tipo: "estado",
        estado: {
          llaves: [...h.estado.llaves.map((cuenta) => ({ cuenta })), ...h.estado.perdidas.map((cuenta) => ({ cuenta, estado: "perdida" }))],
          sorteos: { quedan: h.estado.quedan, venceProximo: null },
          regalo: { estado: "no" },
          ...(h.estado.antes ? { antes: h.estado.antes } : {}),
        },
      };
    },
    guardarSesion: (_r: unknown, x: { sesion: string }, _s: unknown, _d: unknown, pestana?: { setItem(k: string, v: string): void }) => {
      if (pestana) {
        pestana.setItem("sesion", x.sesion);
        return true;
      }
      if (h.pestanaBloqueada) return false;
      h.enLaPestana = x.sesion;
      return true;
    },
    sesionGuardada: () => (h.enLaPestana ? { sesion: h.enLaPestana, vence: Date.now() + 86_400_000, sujeto: null } : null),
    olvidarSesion: () => void (h.enLaPestana = null),
    cierreDeAhora: () => 0,
    montarIngreso: () => undefined,
  }),
}));
vi.mock("./contar-la-entrada", () => ({
  contarQueAbrio: (tecla: boolean) => void h.contado.push(tecla ? "abrió en la tecla" : "abrió"),
  contarQueEntro: (con: string, red: string) => void h.contado.push(`entró con ${con} en ${red}`),
}));
vi.mock("../llave/dispositivo", () => ({ revisarAparato: async () => h.aparato }));
vi.mock("../ui/modo-ui", () => ({ marcarPrimerOficial: () => h.primerOficial(), practicarEnPrueba: () => h.practicar() }));
vi.mock("../ui/history", () => ({ renderHistory: (q: string) => h.historia(q) }));
vi.mock("../ui/llave-sello", () => ({
  laLlave: () =>
    h.sinLlave
      ? null
      : {
          prepararConSesion: (a: Acciones, x?: unknown) => h.preparar(a, x),
          abrirAparato: (a: Acciones) => h.abrirAparato(a),
          mostrarFallo: (f: string, _a: unknown, o?: { sumar?: true }) => void h.fallos.push(o?.sumar ? `${f} por sumar` : f),
          recibirRegalo: () => {
            h.regalos++;
            return h.regalo();
          },
          refrescarMisCuentas: () => undefined,
        },
  accionesSinLista: (volverA: HTMLElement | null) => ({ sellar: () => undefined, otraForma: () => undefined, volverA, modo: "main", salidas: {} }),
}));
vi.mock("../ui/llave-comprado", () => ({
  loCompradoConLaLlave: async () => {
    if (h.cuponTarda) await h.cuponTarda;
    return h.atiendeCupon ? { ofrece: { cupon: true, venta: false } } : null;
  },
  abrirCuponConLaLlave: async () => {
    h.cupones.push(h.preparar.mock.calls.length);
    // Como la de verdad: canjeado, el cupón se olvida.
    sessionStorage.removeItem("tinkazo.cupon");
    return true;
  },
}));
vi.mock("./ventana", () => ({
  abrirVentanaDeEntrar: (o: { modo: string; alEntrar: (e: unknown) => void; alSaltear?: () => void; alProveedor?: () => void; correoDeLaSesion?: () => string | null; sujetoDeLaSesion?: string; llave?: unknown }) => {
    h.ventanas.push(o.modo);
    h.opciones = o;
    const d = document.createElement("div");
    d.className = "in-ventana";
    document.body.append(d);
    return { cerrar: () => d.remove() };
  },
}));

type Entrada = typeof import("./entrada");
type Puente = import("./entrada").PuenteDelSitio;

/** El puente de cada prueba: el de una prueba anterior ya no tiene a nadie adentro. */
let actual = 0;
function puente(): Puente & { sesion: unknown; repintadas: number; proveedor: number } {
  const id = ++actual;
  const p = {
    sesion: null as null | { sujeto: string },
    repintadas: 0,
    proveedor: 0,
    red: () => "mainnet" as const,
    ponerSesion: (s: { sujeto: string } | null) => void (p.sesion = s),
    persona: () => (actual === id && p.sesion ? `tk:${p.sesion.sujeto}` : null),
    repintar: () => void p.repintadas++,
    entrarConElProveedor: () => void p.proveedor++,
    entrarConLaDeSiempre: () => undefined,
    formas: () => ({}),
    anotarTerminos: () => undefined,
    enApp: () => false,
  };
  return p as unknown as ReturnType<typeof puente>;
}

const SESION = { sesion: "tk1.Y2FyZ2E.bWFj", vence: Date.now() + 20 * 86_400_000, sujeto: SUJETO, google: Date.now(), acepto: Date.now(), nombre: "Ana", foto: "", correo: "ana@example.org" };
const ENTRADA = { sesion: SESION.sesion, vence: SESION.vence, sujeto: SUJETO, perfil: { nombre: "Ana", foto: "", correo: "ana@example.org" } };

const calma = async (): Promise<void> => {
  for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
};

let e: Entrada;
let tecla: typeof import("./tecla");

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  document.body.innerHTML = '<div class="sellar-acciones"><button id="btn-freeze" aria-describedby="sellar-resumen">Sellar</button></div><span id="cuenta-aviso" role="status"></span>';
  // La herramienta a la vista, como al abrirla: la portada la ponen las pruebas que la miran.
  document.body.dataset.vista = "app";
  h.estado = { quedan: 3, antes: undefined, llaves: [], perdidas: [] };
  h.lecturas = 0;
  h.aparato = { enApp: false, puedeSellar: true, tipo: "celular" };
  h.ventanas = [];
  h.opciones = null;
  h.preparar.mockReset();
  h.abrirAparato.mockReset();
  h.fallos = [];
  h.historia.mockReset();
  h.primerOficial.mockReset();
  h.practicar.mockReset().mockReturnValue(true);
  h.pestanaBloqueada = false;
  h.enLaPestana = null;
  h.vencida = false;
  h.cortada = false;
  h.sinRespuesta = false;
  h.alLeer = null;
  h.llaveColgada = false;
  h.atiendeCupon = true;
  h.cupones = [];
  h.pausa = null;
  h.estadoTarda = null;
  h.sinLlave = false;
  h.regalo = async () => "dado";
  h.regalos = 0;
  h.cuponTarda = null;
  h.pedidas = 0;
  h.contado = [];
  h.atiende = "no-se-sabe";
  h.preguntas = 0;
  sessionStorage.removeItem("tinkazo.cupon");
  e = await import("./entrada");
  tecla = await import("./tecla");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** Lo que dice la tecla para quien está adentro, con la llave en este aparato. */
const teclaDe = (llave = true): ReturnType<typeof tecla.teclaDe> => tecla.teclaDe({ red: "mainnet", sesion: { label: "Tinkazo", address: TK }, retomando: false, llave, ganadores: 1 });

/**
 * Una cuenta de sellar de otra cuenta guardada en este aparato: puede ser de una cuenta de antes de quien entra, y entonces preparar
 * espera la respuesta del estado. Sin ninguna, no hay nada que reconocer y no espera.
 */
async function otraCuentaEnElAparato(): Promise<void> {
  const { marcaPara } = await import("../llave/dueno");
  localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: C, dueno: marcaPara(G) }]));
}

async function entrar(p: Puente): Promise<void> {
  e.abrirLaVentana(p);
  await calma();
  // Como la de verdad: la ventana se cierra y entrega la entrada.
  document.querySelector(".in-ventana")?.remove();
  h.opciones?.alEntrar(ENTRADA);
  await calma();
}

describe("al entrar", () => {
  it("quien ya tenía su llave en este aparato con su cuenta de antes no recibe la oferta de preparar otra", async () => {
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: C, dueno: marcaPara(G) }]));
    h.estado.antes = { cuentas: [G], porUnir: false };
    const p = puente();
    await entrar(p);
    expect(h.preparar).not.toHaveBeenCalled();
    expect(p.proveedor).toBe(0);
    // Y Mis sorteos se vuelve a pintar con lo de antes.
    expect(h.historia).toHaveBeenCalledWith(TK);
  });

  it("sin llave en este aparato, se ofrece preparar al entrar; listo, la pantalla se cierra y la tecla lo dice", async () => {
    const p = puente();
    await entrar(p);
    expect(h.preparar).toHaveBeenCalledTimes(1);
    const acciones = h.preparar.mock.calls[0]?.[0] as Acciones;
    expect(acciones.alQuedarListo).toBeTypeOf("function");
    acciones.alQuedarListo?.(5);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Listo. Ya podés sellar con este celular.");
    expect(document.activeElement?.id).toBe("btn-freeze");
  });

  it("en una compu, la tecla y la línea de Listo dicen compu, como la pantalla que se abre", async () => {
    h.aparato = { enApp: false, puedeSellar: true, tipo: "compu" };
    const p = puente();
    await entrar(p);
    const acciones = h.preparar.mock.calls[0]?.[0] as Acciones;
    acciones.alQuedarListo?.(5);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Listo. Ya podés sellar con esta compu.");
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
    tecla.pintarLaTecla(btn, "preparar", "es");
    expect(btn.textContent).toBe("Preparar esta compu");
    tecla.pintarLaTecla(btn, "preparar", "en");
    expect(btn.textContent).toBe("Set up this computer");
  });

  it("la línea de Listo la oye un lector de pantalla: queda unida a la tecla y se anuncia en la región que ya estaba", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const p = puente();
      await entrar(p);
      const acciones = h.preparar.mock.calls[0]?.[0] as Acciones;
      acciones.alQuedarListo?.(5);
      const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
      // La descripción de la tecla suma la línea, sin perder la que ya tenía.
      expect(btn.getAttribute("aria-describedby")?.split(" ")).toEqual(["sellar-resumen", "llave-espera"]);
      await vi.advanceTimersByTimeAsync(500);
      expect(document.getElementById("cuenta-aviso")?.textContent).toBe("Listo. Ya podés sellar con este celular.");
      // Sin línea, la tecla vuelve a su descripción de siempre.
      tecla.decirJuntoALaTecla(null, "es");
      expect(btn.getAttribute("aria-describedby")).toBe("sellar-resumen");
    } finally {
      vi.useRealTimers();
    }
  });

  it("quien pegó la lista antes de entrar recibe Preparar enseguida: es el mismo camino", async () => {
    document.body.insertAdjacentHTML("beforeend", '<textarea id="ta">Ana\nBeto</textarea>');
    const p = puente();
    await entrar(p);
    expect(h.preparar).toHaveBeenCalledTimes(1);
  });

  it("quien se puso a escribir la lista mientras se leía su cuenta no recibe una pantalla encima: la tecla lo dice", async () => {
    document.body.insertAdjacentHTML("beforeend", '<textarea id="ta"></textarea>');
    h.alLeer = () => {
      const ta = document.getElementById("ta") as HTMLTextAreaElement;
      ta.value = "Ana";
      ta.focus();
    };
    const p = puente();
    await entrar(p);
    expect(h.preparar).not.toHaveBeenCalled();
    expect(h.ventanas).toEqual(["entrar"]);
    expect(teclaDe(false)).toBe("preparar");
  });

  it("con alguien ya adentro, la ventana de entrar no se abre: la retoma llegó antes", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    e.abrirLaVentana(p);
    await calma();
    expect(h.ventanas).not.toContain("entrar");
  });

  it("el toque de Entrar abre la ventana en el acto, aunque lo de la llave tarde: nadie toca un botón que no hace nada", async () => {
    let soltar: () => void = () => undefined;
    h.pausa = new Promise<void>((r) => (soltar = r));
    e.abrirLaVentana(puente());
    await calma();
    expect(h.ventanas).toEqual(["entrar"]);
    // Lo de la llave llega después: la ventana lo recibe para montar el botón de Google.
    expect(h.opciones?.llave).toBeInstanceOf(Promise);
    soltar();
    await expect(h.opciones?.llave as Promise<unknown>).resolves.toMatchObject({ red: "mainnet" });
  });

  it("si lo de la llave no termina de bajar, pasado el tope la ventana abierta dice No pudimos entrar y deja Más formas", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      h.llaveColgada = true;
      e.abrirLaVentana(puente());
      await vi.advanceTimersByTimeAsync(1_000);
      expect(h.ventanas).toEqual(["entrar"]);
      const llave = h.opciones?.llave as Promise<unknown>;
      await vi.advanceTimersByTimeAsync(e.TOPE_DE_LA_VENTANA_MS);
      // Sin el módulo, la ventana dice que no se pudo y deja Más formas (`ventana.ts`).
      await expect(llave).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("si otra pestaña entra (o la retoma llega tarde) con la ventana de entrar abierta, la ventana se cierra", async () => {
    const p = puente();
    e.abrirLaVentana(p);
    await calma();
    expect(document.querySelector(".in-ventana")).not.toBeNull();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    expect(e.retomar(p)).toBe(true);
    expect(document.querySelector(".in-ventana")).toBeNull();
  });

  it("dos toques rápidos abren una sola ventana", async () => {
    const p = puente();
    e.abrirLaVentana(p);
    e.abrirLaVentana(p);
    await calma();
    expect(h.ventanas).toEqual(["entrar"]);
  });
});

describe("lo que se abre sin un toque vuelve a mirar antes de abrirse", () => {
  /** La sesión por vencer, retomada con la portada a la vista: renovar espera a que se abra la herramienta. */
  async function hastaRenovar(): Promise<{ p: ReturnType<typeof puente>; soltar: () => void }> {
    document.body.dataset.vista = "portada";
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    const p = puente();
    e.retomar(p);
    await calma();
    // Lo de la llave tarda justo cuando se va a abrir la ventana de renovar.
    let soltar: () => void = () => undefined;
    h.pausa = new Promise<void>((r) => (soltar = r));
    document.body.dataset.vista = "app";
    await calma();
    return { p, soltar };
  }

  it("renovar no se abre si mientras bajaba lo de la llave la persona salió", async () => {
    const { p, soltar } = await hastaRenovar();
    localStorage.removeItem("tinkazo.ingreso.sesion.mainnet");
    p.ponerSesion(null);
    soltar();
    await calma();
    expect(h.ventanas).toEqual([]);
  });

  it("renovar no se abre si mientras bajaba lo de la llave entró otra persona", async () => {
    const { p, soltar } = await hastaRenovar();
    const otra = { ...SESION, sujeto: "b".repeat(64), vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(otra));
    p.ponerSesion(otra);
    soltar();
    await calma();
    expect(h.ventanas).toEqual([]);
  });

  it("renovar no tapa la lista que la persona empezó a armar mientras bajaba lo de la llave", async () => {
    const { soltar } = await hastaRenovar();
    document.body.insertAdjacentHTML("beforeend", '<textarea id="ta"></textarea>');
    (document.getElementById("ta") as HTMLTextAreaElement).value = "Ana\nBeto";
    soltar();
    await calma();
    expect(h.ventanas).toEqual([]);
  });

  it("la ventana del navegador de una app se abre al entrar sin esperar lo de la llave, que no usa", async () => {
    h.aparato = { enApp: true, puedeSellar: false, tipo: "celular" };
    const p = puente();
    await entrar(p);
    // La que se abrió al entrar ya se cerró.
    document.querySelector(".in-ventana")?.remove();
    let soltar: () => void = () => undefined;
    h.pausa = new Promise<void>((r) => (soltar = r));
    h.ventanas = [];
    tecla.hacerDeLaTecla("abrir-navegador");
    await calma();
    expect(h.ventanas).toEqual(["app"]);
    soltar();
  });
});

describe("el permiso por horas, mientras la persona elige su cuenta (issue 850)", () => {
  const anotado = (): string | null => localStorage.getItem("tinkazo.llave.mainnet.permiso-atiende");

  it.each([
    [true, "1"],
    [false, "0"],
    ["sin-lugar", "sin-lugar"],
    ["no-se-sabe", null],
  ] as const)("al abrir la ventana de entrar se le pregunta al servicio, así Preparar ya dice la verdad (%s)", async (contesta, queda) => {
    vi.stubEnv("VITE_PERMISO", "1");
    h.atiende = contesta;
    e.abrirLaVentana(puente());
    await calma();
    expect(h.preguntas).toBe(1);
    expect(anotado()).toBe(queda);
  });

  it("con la bandera apagada, o en otra ventana, no se pregunta nada", async () => {
    e.abrirLaVentana(puente());
    await calma();
    document.querySelector(".in-ventana")?.remove();
    vi.stubEnv("VITE_PERMISO", "1");
    e.abrirLaVentana(puente(), "proveedor");
    await calma();
    expect(h.preguntas).toBe(0);
  });
});

describe("lo que se cuenta, sin decir de quién", () => {
  it("tocar Entrar y entrar, cada uno una vez. Dos toques con la ventana abierta son uno solo", async () => {
    const p = puente();
    e.abrirLaVentana(p);
    e.abrirLaVentana(p);
    expect(h.contado).toEqual(["abrió"]);
    document.querySelector(".in-ventana")?.remove();
    h.opciones?.alEntrar(ENTRADA);
    await calma();
    expect(h.contado).toEqual(["abrió", "entró con google en mainnet"]);
  });

  it("desde la tecla se sabe que fue ahí, y con el correo se cuenta el correo", async () => {
    const p = puente();
    await entrar(p);
    p.ponerSesion(null);
    document.querySelector(".in-ventana")?.remove();
    h.contado = [];
    tecla.hacerDeLaTecla("abrir-entrar");
    await calma();
    h.opciones?.alEntrar({ ...ENTRADA, con: "email" });
    await calma();
    expect(h.contado).toEqual(["abrió en la tecla", "entró con email en mainnet"]);
  });

  it("renovar la sesión, volver con la sesión guardada y las demás ventanas no son entrar", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify({ ...SESION, vence: Date.now() + 86_400_000 }));
    const p = puente();
    e.retomar(p);
    await calma();
    expect(h.ventanas).toEqual(["renovar"]);
    document.querySelector(".in-ventana")?.remove();
    h.opciones?.alEntrar(ENTRADA);
    await calma();
    document.querySelector(".in-ventana")?.remove();
    e.abrirLaVentana(p, "proveedor");
    expect(h.ventanas).toContain("proveedor");
    expect(h.contado).toEqual([]);
  });
});

describe("la cuenta de siempre se abre con todas sus formas", () => {
  it("Elegir mi cuenta de siempre abre la ventana con Google y el correo: esa cuenta pudo ser de correo", async () => {
    const p = puente();
    let otras = 0;
    (p as { entrarConLaDeSiempre: () => void }).entrarConLaDeSiempre = () => void otras++;
    await entrar(p);
    tecla.hacerDeLaTecla("abrir-de-siempre");
    expect(otras).toBe(1);
    expect(p.proveedor).toBe(0);
  });

  it("desde la tecla la ventana dice para qué, con el correo y la billetera del aparato, y el foco vuelve a la tecla", async () => {
    document.body.innerHTML = '<button id="btn-freeze"></button>';
    const p = puente(), formas = { correo: { mandar: async () => "mandado", verificar: async () => "entro" } };
    (p as unknown as { formas: () => unknown }).formas = () => formas;
    await entrar(p);
    p.ponerSesion(null);
    document.querySelector(".in-ventana")?.remove();
    tecla.hacerDeLaTecla("abrir-entrar");
    await calma();
    const o = h.opciones as unknown as { motivo?: string; volverA?: HTMLElement; formas?: { correo?: unknown } };
    expect(o.motivo).toBe("Entrá para sellar tu lista");
    expect(o.volverA?.id).toBe("btn-freeze");
    expect(o.formas?.correo).toBeDefined();
  });
});

describe("el piloto dura lo que la sesión que se abrió con él", () => {
  it("al entrar en el piloto, la marca del piloto vuelve a valer 30 días desde ahora", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    const { CLAVE_DEL_PILOTO_DEL_INGRESO } = await import("./bandera");
    const hace20 = Date.now() - 20 * 86_400_000;
    localStorage.setItem(CLAVE_DEL_PILOTO_DEL_INGRESO, String(hace20));
    await entrar(puente());
    expect(Number(localStorage.getItem(CLAVE_DEL_PILOTO_DEL_INGRESO))).toBeGreaterThan(hace20 + 19 * 86_400_000);
  });

  it("sin la marca, entrar no la pone: el piloto no se prende solo", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    const { CLAVE_DEL_PILOTO_DEL_INGRESO } = await import("./bandera");
    await entrar(puente());
    expect(localStorage.getItem(CLAVE_DEL_PILOTO_DEL_INGRESO)).toBeNull();
  });
});

describe("al volver de Google, Preparar no espera de más", () => {
  it("sin ninguna llave guardada en este aparato, Preparar sale enseguida aunque el estado tarde: no hay nada de antes que reconocer", async () => {
    let soltar: () => void = () => undefined;
    h.estadoTarda = new Promise<void>((r) => (soltar = r));
    const p = puente();
    await entrar(p);
    expect(h.preparar).toHaveBeenCalledTimes(1);
    expect(tecla.teclaDe({ red: "mainnet", sesion: { label: "Tinkazo", address: TK }, retomando: false, llave: false, ganadores: 1 })).toBe("preparar");
    soltar();
    await calma();
    expect(h.preparar).toHaveBeenCalledTimes(1);
  });

  it("con una llave de otra cuenta guardada en este aparato, sí espera al estado: puede ser de su cuenta de antes", async () => {
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: C, dueno: marcaPara(G) }]));
    let soltar: () => void = () => undefined;
    h.estadoTarda = new Promise<void>((r) => (soltar = r));
    h.estado.antes = { cuentas: [G], porUnir: false };
    const p = puente();
    await entrar(p);
    expect(h.preparar).not.toHaveBeenCalled();
    soltar();
    await calma();
    // Era suya: no se le ofrece preparar otra.
    expect(h.preparar).not.toHaveBeenCalled();
  });
});

describe("Mis sorteos en el segundo aparato (#792)", () => {
  it("lo que el servicio dice de sus llaves queda anotado y Mis sorteos se vuelve a pintar, sin esperar a otra visita", async () => {
    h.estado.llaves = [C];
    const p = puente();
    await entrar(p);
    const { misCuentas } = await import("../llave/sin-resolver");
    expect(misCuentas("mainnet", TK, localStorage).cuentas).toEqual([C]);
    expect(h.historia).toHaveBeenCalledWith(TK);
    // Con lo mismo, las lecturas siguientes no la vuelven a pintar: la persona puede estar escribiendo ahí.
    const veces = h.historia.mock.calls.length;
    await e.releer(p, true);
    await calma();
    expect(h.historia).toHaveBeenCalledTimes(veces);
  });

  it("si el servicio no contesta, Mis sorteos también se entera: no queda buscando para siempre", async () => {
    h.sinRespuesta = true;
    await entrar(puente());
    expect(h.historia).toHaveBeenCalledWith(TK);
    const { buscandoLoDe } = await import("./las-de-antes");
    expect(buscandoLoDe(TK)).toBe(false);
  });

  it("si la respuesta llega y algo falla al anotarla, tampoco: la lectura terminó y Mis sorteos se vuelve a pintar", async () => {
    // Una respuesta con una parte que no es lo que tenía que ser: lo que sigue a leerla lanza.
    (h.estado as { antes: unknown }).antes = { cuentas: 5, porUnir: false };
    const p = puente();
    await entrar(p);
    expect(h.lecturas).toBeGreaterThan(0);
    const { buscandoLoDe } = await import("./las-de-antes");
    expect(buscandoLoDe(TK)).toBe(false);
    expect(h.historia).toHaveBeenCalledWith(TK);
  });

  it("si empezó un sorteo mientras se leía, deja de decir que los busca sin pintar nada en ese momento, y la lectura siguiente los trae", async () => {
    h.estado.llaves = [C];
    let soltar: () => void = () => undefined;
    h.estadoTarda = new Promise<void>((r) => (soltar = r));
    const p = puente();
    await entrar(p);
    const { buscandoLoDe } = await import("./las-de-antes");
    expect(buscandoLoDe(TK)).toBe(true);
    tecla.anotarSelloEnCurso(true);
    soltar();
    await calma();
    expect(buscandoLoDe(TK)).toBe(false);
    expect(h.historia).not.toHaveBeenCalled();
    tecla.anotarSelloEnCurso(false);
    await e.releer(p, true);
    await calma();
    expect(h.historia).toHaveBeenCalledWith(TK);
  });
});

describe("celular o compu, antes de mirar el aparato", () => {
  it("la tecla dice lo mismo que la pantalla que abre, también en una iPad que se presenta como una Mac", async () => {
    const { tipoDeAparato } = await vi.importActual<typeof import("../llave/dispositivo")>("../llave/dispositivo");
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
    try {
      for (const [ua, toques, es] of [
        [MAC, 5, "celular"],
        [MAC, 0, "compu"],
        ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", 5, "celular"],
        ["Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36", 5, "celular"],
        // Una compu con pantalla táctil sigue siendo una compu.
        ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36", 10, "compu"],
      ] as const) {
        Object.defineProperty(nav, "userAgent", { value: ua, configurable: true });
        Object.defineProperty(nav, "maxTouchPoints", { value: toques, configurable: true });
        expect(tecla.tipoDelAparato(), ua).toBe(es);
        expect(tipoDeAparato(ua, toques), ua).toBe(es);
      }
    } finally {
      delete nav.userAgent;
      delete nav.maxTouchPoints;
    }
  });
});

describe("lo que se lee con la página quieta", () => {
  it("es de quien está adentro, y Salir lo olvida", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    h.estado.quedan = 0;
    await e.releer(p, true);
    expect(teclaDe()).toBe("sumar");
    e.salir();
    expect(teclaDe()).toBeNull();
  });

  it("se vuelve a leer al armar la lista siguiente, y un sello descuenta uno enseguida", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    expect(teclaDe()).toBeNull();
    // Le quedaba uno: el sello lo gasta, y la tecla lo sabe antes del toque siguiente.
    h.estado.quedan = 1;
    await e.releer(p, true);
    // Sellada con la llave, como la deja `freeze.ts` antes del aviso.
    const { app } = await import("../state");
    app.frozen = { selladaConLlave: true } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    app.frozen = null;
    expect(teclaDe()).toBe("sumar");
    // Sumó sorteos en otra pantalla: la lista siguiente, pasado el sorteo, lo lee.
    h.estado.quedan = 4;
    const reloj = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 6_000);
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    await calma();
    expect(teclaDe()).toBeNull();
    // Mientras escribe la lista el aviso vuelve a llegar, y no se lee otra vez enseguida.
    const lecturas = h.lecturas;
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    await calma();
    expect(h.lecturas).toBe(lecturas);
    reloj.mockRestore();
  });

  it("seguir sin sello no gasta un sorteo oficial: la tecla no descuenta", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    h.estado.quedan = 1;
    await e.releer(p, true);
    // El camino sin sello (o sin cuenta) también avisa que se selló, sin la llave de por medio.
    const { app } = await import("../state");
    app.frozen = { sinSello: true } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    app.frozen = null;
    expect(teclaDe()).toBeNull();
  });

  it("al volver a la tecla (al cerrar Sumar sorteos) se vuelve a leer, no más de una vez cada 5 segundos", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    const antes = h.lecturas;
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(ahora + 6_000);
    document.getElementById("btn-freeze")?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await calma();
    expect(h.lecturas).toBe(antes + 1);
    document.getElementById("btn-freeze")?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await calma();
    expect(h.lecturas).toBe(antes + 1);
    reloj.mockRestore();
  });

  it("sin conexión según el navegador, la tecla sigue sellando y una línea junto a ella avisa, que se va sola", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    const linea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    dispatchEvent(new Event("offline"));
    expect(teclaDe()).toBeNull();
    expect(document.getElementById("llave-espera")?.textContent).toBe("Parece que no hay conexión. Podés probar igual.");
    linea.mockReturnValue(true);
    dispatchEvent(new Event("online"));
    expect(teclaDe()).toBeNull();
    expect(document.getElementById("llave-espera")).toBeNull();
  });
});

describe("las pantallas de la llave abiertas fuera del toque", () => {
  it("Sellar la lista es el toque de la tecla cuando la tecla sella; si no, solo vuelve a ella", async () => {
    const p = puente();
    await entrar(p);
    const acciones = h.preparar.mock.calls[0]?.[0] as Acciones;
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
    const clic = vi.fn();
    btn.addEventListener("click", clic);
    acciones.sellar();
    expect(clic).toHaveBeenCalledTimes(1);
    btn.dataset.momento = "sumar";
    acciones.sellar();
    expect(clic).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(btn);
  });
});

describe("renovar la sesión", () => {
  it("Ahora no se recuerda: recargar no la vuelve a ofrecer por esa misma sesión", async () => {
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    const p = puente();
    e.retomar(p);
    await calma();
    expect(h.ventanas).toEqual(["renovar"]);
    document.querySelector(".in-ventana")?.remove();
    h.opciones?.alSaltear?.();
    // Otra carga de la página.
    vi.resetModules();
    const otra = await import("./entrada");
    otra.retomar(puente());
    await calma();
    expect(h.ventanas).toEqual(["renovar"]);
  });

  it("la vuelta a la sesión propia después de pagar un premio no la ofrece: es de cuando se abre la herramienta (#647)", async () => {
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    const p = puente();
    expect(e.retomar(p, { sinOfrecer: true })).toBe(true);
    await calma();
    expect(h.ventanas).toEqual([]);
    expect(p.persona()).not.toBeNull();
  });
});

describe("la sesión de 30 días no se pierde por un almacén de la pestaña", () => {
  it("si la sesión no se pudo poner en la pestaña, leer no saca a la persona", async () => {
    h.pestanaBloqueada = true;
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    await e.releer(p, true);
    expect(p.sesion).not.toBeNull();
    expect(localStorage.getItem("tinkazo.ingreso.sesion.mainnet")).not.toBeNull();
    expect(h.lecturas).toBeGreaterThan(0);
  });

  it("si la de la pestaña se perdió, se vuelve a poner antes de leer", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    h.enLaPestana = null;
    await e.releer(p, true);
    expect(h.enLaPestana).toBe(SESION.sesion);
    expect(p.sesion).not.toBeNull();
  });

  it("cuando el servicio dice que venció, sí sale", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    h.vencida = true;
    await e.releer(p, true);
    expect(p.sesion).toBeNull();
    expect(localStorage.getItem("tinkazo.ingreso.sesion.mainnet")).toBeNull();
  });
});

describe("la sesión propia vence con la página abierta", () => {
  it("con la página quieta, la persona sale y la línea dice por qué: la tecla pide entrar antes del toque", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(SESION.vence + 1_000);
    try {
      await e.releer(p, true);
      expect(p.sesion).toBeNull();
      expect(document.getElementById("llave-espera")?.textContent).toBe("Tu sesión terminó. Entrá de nuevo para sellar.");
      // Solo esta página: la guardada no se borra desde acá (las otras pestañas pueden estar en medio de un sorteo).
      expect(localStorage.getItem("tinkazo.ingreso.sesion.mainnet")).not.toBeNull();
    } finally {
      reloj.mockRestore();
    }
  });

  it("al volver a la pestaña también se nota", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(SESION.vence + 1_000);
    try {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
      document.dispatchEvent(new Event("visibilitychange"));
      await calma();
      expect(p.sesion).toBeNull();
    } finally {
      reloj.mockRestore();
    }
  });

  it("durante el sorteo nada cambia: sale con la lista siguiente", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(SESION.vence + 1_000);
    try {
      tecla.anotarSelloEnCurso(true);
      await e.releer(p, true);
      expect(p.sesion).not.toBeNull();
      expect(document.getElementById("llave-espera")?.textContent ?? "").not.toContain("Tu sesión terminó");
      tecla.anotarSelloEnCurso(false);
      reloj.mockReturnValue(SESION.vence + 10_000);
      document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
      await calma();
      expect(p.sesion).toBeNull();
    } finally {
      reloj.mockRestore();
    }
  });
});

describe("en otra pestaña se tocó Salir y falta guardar un sorteo de esa cuenta (#718)", () => {
  /** La página con Ana adentro, su sorteo por guardar y, desde `salir`, su Salir en otra pestaña. */
  async function conAnaPorGuardar() {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    const g = await import("../ui/grabacion-en-curso");
    const tapada = await import("../ui/cuenta-tapada");
    g.esperaGuardarse(7n, TK);
    const salir = (): void => {
      localStorage.removeItem("tinkazo.ingreso.sesion.mainnet");
      tapada.mirarSiLaCuentaYaSalio(() => true);
    };
    return { p, g, salir };
  }
  const linea = (): string => document.getElementById("llave-espera")?.textContent ?? "";

  it("volver a la pestaña, a la tecla o a la lista no saca a esa cuenta, y con el sorteo guardado sí", async () => {
    const { p, g, salir } = await conAnaPorGuardar();
    salir();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    document.getElementById("btn-freeze")?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await e.releer(p, true);
    await calma();
    expect(p.sesion).not.toBeNull();
    expect(linea()).not.toContain("Tu sesión terminó");
    g.yaNoEsperaGuardarse(7n);
    await e.releer(p, true);
    expect(p.sesion).toBeNull();
  });

  it("si el Salir llega mientras se lee su estado y el servicio ya no la reconoce, tampoco", async () => {
    const { p, salir } = await conAnaPorGuardar();
    h.vencida = true;
    h.alLeer = salir;
    await e.releer(p, true);
    expect(h.lecturas).toBeGreaterThan(1);
    expect(p.sesion).not.toBeNull();
    expect(linea()).not.toContain("Tu sesión terminó");
  });

  it("si nadie tocó Salir y la sesión venció, sale como siempre: con ella ya no se guarda nada", async () => {
    const { p } = await conAnaPorGuardar();
    vi.spyOn(Date, "now").mockReturnValue(SESION.vence + 1_000);
    (await import("../ui/grabacion-en-curso")).esperaGuardarse(7n, TK);
    await e.releer(p, true);
    expect(p.sesion).toBeNull();
    expect(linea()).toContain("Tu sesión terminó");
  });
});

describe("el momento del sorteo no se interrumpe", () => {
  it("entrar avisa para el saludo, y con un sorteo en marcha no: nada se pone encima", async () => {
    let avisos = 0;
    const oir = (): void => void avisos++;
    document.addEventListener("tinkazo:entro", oir);
    try {
      await entrar(puente());
      expect(avisos).toBe(1);
      document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
      const p = puente();
      e.abrirLaVentana(p);
      await calma();
      document.querySelector(".in-ventana")?.remove();
      tecla.anotarSelloEnCurso(true);
      h.opciones?.alEntrar(ENTRADA);
      await calma();
      expect(p.sesion).not.toBeNull();
      expect(avisos).toBe(1);
    } finally {
      tecla.anotarSelloEnCurso(false);
      document.removeEventListener("tinkazo:entro", oir);
    }
  });

  it.each([["VITE_PRECIO_EMPRESA", "1"], ["VITE_PACKS_QR", "1"], ["VITE_PACKS_QR", "piloto"]])("anota que ya ofreció lo que va al entrar recién después de ofrecerlo, y solo con la página de precios nueva o con los packs: %s en %s", async (bandera, valor) => {
    const { yaSeOfrecio } = await import("../ui/ya-se-ofrecio");
    await entrar(puente());
    expect(h.preparar).toHaveBeenCalledTimes(1);
    expect(yaSeOfrecio()).toBe(false);
    document.querySelectorAll(".in-ventana, .modal-back").forEach((x) => x.remove());
    vi.stubEnv("VITE_PRECIO_EMPRESA", "");
    vi.stubEnv(bandera, valor);
    const alPreparar: boolean[] = [];
    h.preparar.mockImplementation(() => void alPreparar.push(yaSeOfrecio()));
    await entrar(puente());
    await vi.waitFor(() => expect(yaSeOfrecio()).toBe(true));
    expect(alPreparar).toEqual([false]);
  });

  it("a quien entra sin este aparato preparado le dice cuántos sorteos de sus packs lo esperan, y sin los packs, lo de siempre", async () => {
    const espera = { titulo: "Tenés 40 sorteos esperándote", linea: "Prepará este celular." };
    for (const [bandera, dice] of [["", undefined], ["1", espera]] as const) {
      vi.stubEnv("VITE_PACKS_QR", bandera);
      h.espera = espera;
      h.preparar.mockClear();
      await entrar(puente());
      await vi.waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
      expect((h.preparar.mock.calls[0]?.[0] as { para?: unknown }).para).toEqual(dice);
      document.querySelectorAll(".in-ventana, .modal-back").forEach((x) => x.remove());
    }
    h.espera = null;
  });

  it.each(["VITE_PRECIO_EMPRESA", "VITE_PACKS_QR"])("con la sesión guardada también: empieza al retomarla y termina cuando ofreció lo que va al abrir la herramienta, con %s", async (bandera) => {
    const { yaSeOfrecio } = await import("../ui/ya-se-ofrecio");
    vi.stubEnv(bandera, "1");
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    expect(e.retomar(puente())).toBe(true);
    expect(yaSeOfrecio()).toBe(false);
    await vi.waitFor(() => expect(yaSeOfrecio()).toBe(true));
  });

  it("una lectura durante el sello no saca ni repinta: espera a la lista siguiente", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    tecla.anotarSelloEnCurso(true);
    h.vencida = true;
    const repintadas = p.repintadas;
    await e.releer(p, true);
    expect(p.sesion).not.toBeNull();
    expect(p.repintadas).toBe(repintadas);
    tecla.anotarSelloEnCurso(false);
    const reloj = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 6_000);
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    await calma();
    expect(p.sesion).toBeNull();
    reloj.mockRestore();
  });

  it("preparar el aparato al abrir la herramienta no cae encima de un sello en curso: se ofrece al armar la lista siguiente", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    tecla.anotarSelloEnCurso(true);
    await calma();
    expect(h.abrirAparato).not.toHaveBeenCalled();
    tecla.anotarSelloEnCurso(false);
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
  });

  it("quien llega a traer el archivo de Luma recibe primero preparar el aparato, y los pasos esperan a que se cierre", async () => {
    const { cuandoTermineLaOferta } = await import("../ui/oferta-de-entrada");
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const archivo = Object.assign(document.createElement("input"), { type: "file" });
    document.body.append(archivo);
    const ventana = Object.assign(document.createElement("div"), { className: "modal-back" });
    h.abrirAparato.mockImplementation(() => document.body.append(ventana));
    e.retomar(puente());
    const siguio = vi.fn(() => archivo.focus());
    void cuandoTermineLaOferta().then(siguio);
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
    expect(siguio).not.toHaveBeenCalled();
    ventana.remove();
    await calma();
    expect(siguio).toHaveBeenCalledTimes(1);
  });

  it("y renovar la sesión también va primero, aunque lo de la llave tarde en bajar", async () => {
    const { cuandoTermineLaOferta } = await import("../ui/oferta-de-entrada");
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify({ ...SESION, vence: Date.now() + 86_400_000 }));
    let baja = (): void => undefined;
    e.retomar(puente());
    h.pausa = new Promise<void>((r) => (baja = r));
    const siguio = vi.fn();
    void cuandoTermineLaOferta().then(siguio);
    await calma();
    expect(siguio).not.toHaveBeenCalled();
    baja();
    await calma();
    expect(h.ventanas).toEqual(["renovar"]);
    expect(siguio).not.toHaveBeenCalled();
    document.querySelector(".in-ventana")?.remove();
    await calma();
    expect(siguio).toHaveBeenCalledTimes(1);
  });

  it("renovar la sesión no cae durante el show", async () => {
    const { app } = await import("../state");
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    const p = puente();
    e.retomar(p);
    app.frozen = { names: ["Ana"], listHash: "aa", ts: 0, at: "-", prize: "", round: 1 } as unknown as typeof app.frozen;
    try {
      await calma();
      expect(h.ventanas).toEqual([]);
    } finally {
      app.frozen = null;
    }
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    await calma();
    expect(h.ventanas).toEqual(["renovar"]);
  });
});

describe("al entrar, nada se abre sin un toque", () => {
  it("en un aparato sin bloqueo no se abre la cuenta del proveedor sola: se ofrece al entrar, con su propio toque", async () => {
    h.aparato = { enApp: false, puedeSellar: false, tipo: "celular" };
    const p = puente();
    await entrar(p);
    expect(p.proveedor).toBe(0);
    expect(h.ventanas).toEqual(["entrar", "proveedor"]);
    // Su botón, con su propio gesto, abre la cuenta del proveedor: al entrar, nunca al tocar Sellar.
    h.opciones?.alProveedor?.();
    expect(p.proveedor).toBe(1);
  });

  it("si dice Ahora no, la tecla lo dice antes de armar la lista, y no se vuelve a abrir sola", async () => {
    h.aparato = { enApp: false, puedeSellar: false, tipo: "celular" };
    const p = puente();
    await entrar(p);
    document.querySelector(".in-ventana")?.remove();
    h.opciones?.alSaltear?.();
    expect(p.proveedor).toBe(0);
    expect(teclaDe(false)).toBe("proveedor");
    // Al abrir la herramienta otra vez no se ofrece: es de una sola vez, al entrar.
    vi.resetModules();
    const otra = await import("./entrada");
    otra.retomar(puente());
    await calma();
    expect(h.ventanas).toEqual(["entrar", "proveedor"]);
  });

  it("quien ya eligió Ahora no tampoco recibe la cuenta del proveedor sola: se le ofrece al entrar", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
    const p = puente();
    await entrar(p);
    expect(p.proveedor).toBe(0);
    expect(h.preparar).not.toHaveBeenCalled();
    expect(h.ventanas).toEqual(["entrar", "proveedor"]);
  });

  it("Ahora no en Preparar, al entrar, solo cierra: no abre la ventana del proveedor, y la tecla se vuelve a pintar (#792)", async () => {
    const p = puente();
    await entrar(p);
    const acciones = h.preparar.mock.calls[0]?.[0] as Acciones;
    const repintadas = p.repintadas;
    acciones.ahoraNo?.();
    await calma();
    expect(h.ventanas).toEqual(["entrar"]);
    expect(p.proveedor).toBe(0);
    expect(p.repintadas).toBeGreaterThan(repintadas);
  });

  it("Sellar de otra forma, después de fallar, abre su ventana desde donde se haya abierto la pantalla: al entrar o desde la tecla (#792)", async () => {
    const p = puente();
    await entrar(p);
    (h.preparar.mock.calls[0]?.[0] as Acciones).otraForma();
    await calma();
    expect(h.ventanas).toEqual(["entrar", "proveedor"]);
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    h.ventanas = [];
    tecla.hacerDeLaTecla("abrir-preparar");
    await calma();
    (h.abrirAparato.mock.calls[0]?.[0] as Acciones).otraForma();
    await calma();
    expect(h.ventanas).toEqual(["proveedor"]);
    expect(p.proveedor).toBe(0);
  });

  it("Sellar de otra forma después de un sello que no salió abre la misma ventana, aunque este aparato tenga la llave (#792)", async () => {
    const p = puente();
    await entrar(p);
    h.ventanas = [];
    tecla.hacerDeLaTecla("ofrecer-otra-forma");
    await calma();
    expect(h.ventanas).toEqual(["proveedor"]);
    expect(p.proveedor).toBe(0);
    h.opciones?.alProveedor?.();
    expect(p.proveedor).toBe(1);
  });

  it("sin el Google del proveedor en este armado, la ventana no promete lo que no hay: el toque abre las otras formas (#737)", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
    const p = puente();
    p.hayCorreo = () => false;
    await entrar(p);
    expect(h.ventanas).toEqual(["entrar"]);
    expect(tecla.tocarLaTecla({ red: "mainnet", sesion: { label: "Tinkazo", address: TK }, retomando: false, llave: false, ganadores: 1 })).toBe(true);
    await calma();
    expect(h.ventanas).toEqual(["entrar"]);
    expect(p.proveedor).toBe(1);
  });

  it("sin una respuesta firme del estado no se ofrece preparar: la tecla espera, y ofrece cuando contesta", async () => {
    await otraCuentaEnElAparato();
    h.sinRespuesta = true;
    const p = puente();
    await entrar(p);
    expect(h.preparar).not.toHaveBeenCalled();
    expect(teclaDe(false)).toBe("reintentar");
    h.sinRespuesta = false;
    await e.releer(p, true);
    expect(teclaDe(false)).toBe("preparar");
  });
});

describe("la tecla nunca queda muda", () => {
  it("retomando, el toque dice por qué junto a la tecla", async () => {
    expect(tecla.tocarLaTecla({ red: "mainnet", sesion: null, retomando: true, llave: false, ganadores: 1 })).toBe(true);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Estamos retomando tu cuenta. Un momento.");
  });

  it("retomando, la tecla dice que espera también a quien no la ve, y deja de decirlo al cambiar", () => {
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
    tecla.pintarLaTecla(btn, "retomando", "es");
    expect(btn.getAttribute("aria-busy")).toBe("true");
    tecla.pintarLaTecla(btn, "preparar", "es");
    expect(btn.hasAttribute("aria-busy")).toBe(false);
    tecla.pintarLaTecla(btn, "retomando", "es");
    tecla.pintarLaTecla(btn, null, "es");
    expect(btn.hasAttribute("aria-busy")).toBe(false);
  });
});

/** Lo que la página sabe para la tecla de quien está adentro. */
const datos = (llave = false): import("./tecla").DatosDeLaTecla => ({ red: "mainnet", sesion: { label: "Tinkazo", address: TK }, retomando: false, llave, ganadores: 1 });

describe("si el navegador no deja guardar la sesión", () => {
  it("vale para esta página: la lectura corre y la tecla no queda en Retomando", async () => {
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.startsWith("tinkazo.ingreso.sesion.")) throw new DOMException("lleno", "QuotaExceededError");
      original.call(this, k, v);
    });
    const p = puente();
    await entrar(p);
    expect(localStorage.getItem("tinkazo.ingreso.sesion.mainnet")).toBeNull();
    expect(h.lecturas).toBeGreaterThan(0);
    expect(teclaDe(false)).toBe("preparar");
    // Salir la olvida también en la página.
    const leidas = h.lecturas;
    e.salir();
    await e.releer(p, true);
    expect(h.lecturas).toBe(leidas);
  });
});

describe("cuando la lectura no contesta", () => {
  it("la tecla ofrece probar de nuevo, y su toque vuelve a leer", async () => {
    await otraCuentaEnElAparato();
    h.sinRespuesta = true;
    const p = puente();
    await entrar(p);
    expect(teclaDe(false)).toBe("reintentar");
    expect(document.getElementById("llave-espera")?.textContent).toBe("No pudimos retomar tu cuenta. Revisá tu conexión y probá de nuevo.");
    const antes = h.lecturas;
    h.sinRespuesta = false;
    expect(tecla.tocarLaTecla(datos(false))).toBe(true);
    await calma();
    expect(h.lecturas).toBe(antes + 1);
    expect(teclaDe(false)).toBe("preparar");
  });

  it("el toque de Retomando tu cuenta también vuelve a leer, y dice la línea", async () => {
    await otraCuentaEnElAparato();
    h.sinRespuesta = true;
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    h.sinRespuesta = false;
    // Como con una lectura todavía en camino: la tecla dice Retomando.
    tecla.anotarDelMomento({ fallo: null });
    expect(teclaDe(false)).toBe("retomando");
    const antes = h.lecturas;
    expect(tecla.tocarLaTecla(datos(false))).toBe(true);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Estamos retomando tu cuenta. Un momento.");
    await calma();
    expect(h.lecturas).toBe(antes + 1);
    expect(teclaDe(false)).toBe("preparar");
  });
});

describe("nada de la sesión cae encima de un sello", () => {
  it("si se toca Sellar mientras se espera la segunda lectura, renovar espera a la lista siguiente", async () => {
    await otraCuentaEnElAparato();
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    h.sinRespuesta = true;
    // La segunda lectura empieza con la página quieta y, mientras vuelve, la persona toca Sellar.
    h.alLeer = (n) => {
      if (n === 2) tecla.anotarSelloEnCurso(true);
    };
    const p = puente();
    e.retomar(p);
    await calma();
    expect(h.lecturas).toBe(2);
    expect(h.ventanas).toEqual([]);
    tecla.anotarSelloEnCurso(false);
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    await calma();
    expect(h.ventanas).toEqual(["renovar"]);
  });

  it("la ventana de renovar o la de la app no se abren durante el sorteo", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const p = puente();
    e.retomar(p);
    await calma();
    tecla.anotarSelloEnCurso(true);
    e.abrirLaVentana(p, "renovar");
    e.abrirLaVentana(p, "app");
    await calma();
    expect(h.ventanas).toEqual([]);
    tecla.anotarSelloEnCurso(false);
  });
});

describe("renovar es con la misma cuenta", () => {
  it("la ventana de renovar sabe con qué cuenta entró la persona", async () => {
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    e.retomar(puente());
    await calma();
    expect(h.ventanas).toEqual(["renovar"]);
    expect(h.opciones?.correoDeLaSesion?.()).toBe("ana@example.org");
    expect(h.opciones?.sujetoDeLaSesion).toBe(SUJETO);
  });

  it("una entrada de otra cuenta al renovar no reemplaza la sesión", async () => {
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    const p = puente();
    e.retomar(p);
    await calma();
    document.querySelector(".in-ventana")?.remove();
    h.opciones?.alEntrar({ ...ENTRADA, sujeto: "b".repeat(64), vence: Date.now() + 30 * 86_400_000 });
    await calma();
    expect((p.sesion as { sujeto: string }).sujeto).toBe(SUJETO);
    expect(JSON.parse(localStorage.getItem("tinkazo.ingreso.sesion.mainnet") ?? "null")?.sujeto).toBe(SUJETO);
  });
});

describe("al abrir la herramienta, nada tapa la lista que se está armando", () => {
  it("con nombres en la lista no se abre preparar el aparato: la tecla lo dice", async () => {
    document.body.insertAdjacentHTML("beforeend", '<textarea id="ta">Ana\nBeto</textarea>');
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puente());
    await calma();
    expect(h.abrirAparato).not.toHaveBeenCalled();
    expect(teclaDe(false)).toBe("preparar");
  });

  it("escribiendo en la lista tampoco, y renovar tampoco", async () => {
    document.body.insertAdjacentHTML("beforeend", '<textarea id="ta"></textarea>');
    (document.getElementById("ta") as HTMLTextAreaElement).focus();
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    e.retomar(puente());
    await calma();
    expect(h.ventanas).toEqual([]);
    expect(h.abrirAparato).not.toHaveBeenCalled();
  });

  it("con la lista vacía y sin escribir, se ofrece como siempre", async () => {
    document.body.insertAdjacentHTML("beforeend", '<textarea id="ta"></textarea>');
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puente());
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
  });
});

describe("la llave de este aparato marcada perdida se dice al abrir la herramienta, antes del toque (#608)", () => {
  /** Como en freeze.ts, la línea encuentra la tecla ya pintada. */
  function puenteConTecla(): Puente {
    const p = puente();
    p.repintar = () => {
      const btn = document.getElementById("btn-freeze");
      if (btn) tecla.pintarLaTecla(btn, teclaDe(false), "es");
    };
    return p;
  }

  /** La cuenta de sellar de quien entra, guardada en este aparato. */
  async function suCuentaEnElAparato(): Promise<void> {
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: C, dueno: marcaPara(TK) }]));
  }

  it("se olvida, la línea junto a la tecla lo dice, la tecla dice Preparar este celular, y la pantalla no se abre sola encima del motivo", async () => {
    const { hayCuentaGuardada } = await import("../llave/sin-resolver");
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puenteConTecla());
    await calma();
    expect(hayCuentaGuardada("mainnet", localStorage, TK)).toBe(false);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Este celular ya no puede sellar. Podés prepararlo otra vez.");
    expect(teclaDe(false)).toBe("preparar");
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
    tecla.pintarLaTecla(btn, teclaDe(false), "es");
    expect(btn.textContent).toBe("Preparar este celular");
    // La tecla ofrece prepararlo: la pantalla de preparar no tapa la línea que dice por qué, y el lector oye el motivo.
    expect(h.abrirAparato).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 200));
    expect(document.getElementById("cuenta-aviso")?.textContent).toBe("Este celular ya no puede sellar. Podés prepararlo otra vez.");
    expect(btn.getAttribute("aria-describedby")?.split(" ")).toContain("llave-espera");
  });

  it("con Ahora no vigente la tecla ofrece otra cosa, y la línea no ofrece preparar", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    await suCuentaEnElAparato();
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
    h.estado.perdidas = [C];
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puenteConTecla());
    await calma();
    expect(teclaDe(false)).not.toBe("preparar");
    expect(document.getElementById("llave-espera")?.textContent).toBe("Este celular ya no puede sellar.");
  });

  it("si la cuenta ya se había olvidado (otra pestaña, o antes de recargar), la línea lo dice igual, una vez", async () => {
    const { olvidarLasPerdidas } = await import("../llave/sin-resolver");
    await suCuentaEnElAparato();
    // Otra pestaña ya leyó el estado y la olvidó.
    expect(olvidarLasPerdidas("mainnet", TK, [{ cuenta: C, estado: "perdida" }], localStorage)).toBe(true);
    h.estado.perdidas = [C];
    const p = puenteConTecla();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    expect(document.getElementById("llave-espera")?.textContent).toBe("Este celular ya no puede sellar. Podés prepararlo otra vez.");
    // Una lectura siguiente no la vuelve a decir: la línea que sacó el toque de la tecla no vuelve sola.
    tecla.decirJuntoALaTecla(null, "es");
    await e.releer(p, true);
    expect(document.getElementById("llave-espera")).toBeNull();
  });

  it("sin tecla no se da por dicha la línea ni se cancela la oferta por la marca sola", async () => {
    const btn = document.getElementById("btn-freeze")!;
    btn.remove();
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    const p = puenteConTecla();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
    document.body.append(btn);
    await e.releer(p, true);
    expect(document.getElementById("llave-espera")?.textContent).toContain("Podés prepararlo otra vez.");
  });

  it("mientras escribe la lista no la interrumpe: la dice en la primera pausa, una sola vez y sin abrir nada", async () => {
    const lista = document.createElement("textarea");
    lista.id = "ta";
    document.body.append(lista);
    lista.focus();
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    const p = puenteConTecla();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const sumar = vi.spyOn(document, "addEventListener");
      e.retomar(p);
      await vi.advanceTimersByTimeAsync(100);
      for (let i = 0; i < 4; i++) {
        lista.value += "Ana\n";
        lista.dispatchEvent(new Event("input", { bubbles: true }));
        await e.releer(p, true);
        await vi.advanceTimersByTimeAsync(1_000);
      }
      expect(document.getElementById("llave-espera")).toBeNull();
      expect(document.getElementById("cuenta-aviso")?.textContent).toBe("");
      // Cuatro lecturas más, y una sola espera.
      expect(sumar.mock.calls.filter(([t]) => t === "input")).toHaveLength(1);
      const soltar = vi.spyOn(document, "removeEventListener");
      await vi.advanceTimersByTimeAsync(tecla.PAUSA_AL_ESCRIBIR_MS);
      expect(document.getElementById("llave-espera")?.textContent).toBe("Este celular ya no puede sellar. Podés prepararlo otra vez.");
      expect(soltar.mock.calls.map(([t]) => t)).toEqual(expect.arrayContaining(["input", "focusout"]));
      await vi.advanceTimersByTimeAsync(200);
      expect(document.getElementById("cuenta-aviso")?.textContent).toContain("ya no puede sellar");
      expect(document.activeElement).toBe(lista);
      expect(h.abrirAparato).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("con la tecla apagada porque faltan nombres, la línea también dice que se puede preparar otra vez", async () => {
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
    btn.disabled = true;
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    // La tecla apagada dice qué falta, y no se pinta otra cosa encima (`freeze.ts`).
    e.retomar(puente());
    await calma();
    expect(document.getElementById("llave-espera")?.textContent).toBe("Este celular ya no puede sellar. Podés prepararlo otra vez.");
  });

  it("con la lista a medio escribir y sin el foco en ella, la dice enseguida", async () => {
    const lista = document.createElement("textarea");
    lista.id = "ta";
    lista.value = "Ana\nBeto";
    document.body.append(lista);
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puenteConTecla());
    await calma();
    expect(document.getElementById("btn-freeze")?.dataset.momento).toBe("preparar");
    expect(document.getElementById("llave-espera")?.textContent).toContain("Podés prepararlo otra vez.");
    expect(h.abrirAparato).not.toHaveBeenCalled();
  });

  it("si el sello rechazado ya dice el motivo arriba de la tecla, otra lectura no lo repite abajo", async () => {
    const { olvidarLasPerdidas } = await import("../llave/sin-resolver");
    await suCuentaEnElAparato();
    const p = puenteConTecla();
    h.estado.llaves = [C];
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    // Lo que deja el rechazo (`llave-sello.ts`): la cuenta olvidada con su marca, y el motivo en la línea de arriba.
    olvidarLasPerdidas("mainnet", TK, [{ cuenta: C, estado: "perdida" }], localStorage);
    const arriba = document.createElement("div");
    arriba.id = "seal-status";
    arriba.innerHTML = '<span id="seal-status-motivo" data-perdida="">No se selló.</span>';
    document.body.append(arriba);
    h.estado.llaves = [];
    h.estado.perdidas = [C];
    await e.releer(p, true);
    await calma();
    expect(document.getElementById("llave-espera")).toBeNull();
    // Tampoco después, cuando la persona ya usó esa línea.
    arriba.remove();
    await e.releer(p, true);
    await calma();
    expect(document.getElementById("llave-espera")).toBeNull();
  });

  it("si otra pestaña está sellando con ella no cambia nada, y cuando termina se vuelve a leer una sola vez (#663)", async () => {
    const { claveDeLaMarca, hayCuentaGuardada } = await import("../llave/sin-resolver");
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    localStorage.setItem(claveDeLaMarca("mainnet"), JSON.stringify([{ cuenta: C, huella: "ab", desde: Date.now(), pestana: "otra-pestana" }]));
    const p = puenteConTecla();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const sumar = vi.spyOn(window, "addEventListener");
    const soltar = vi.spyOn(window, "removeEventListener");
    e.retomar(p);
    await calma();
    for (let i = 0; i < 3; i++) await e.releer(p, true);
    await calma();
    expect(hayCuentaGuardada("mainnet", localStorage, TK)).toBe(true);
    expect(document.getElementById("llave-espera")).toBeNull();
    expect(h.abrirAparato).not.toHaveBeenCalled();
    // Cuatro lecturas, y una sola espera.
    const esperas = sumar.mock.calls.filter(([t, f]) => t === "storage" && (f as { name?: string }).name === "alCambiar");
    expect(esperas).toHaveLength(1);
    const lecturas = h.lecturas;
    localStorage.removeItem(claveDeLaMarca("mainnet"));
    window.dispatchEvent(new StorageEvent("storage", { key: claveDeLaMarca("mainnet") }));
    await calma();
    expect(h.lecturas - lecturas).toBe(1);
    expect(soltar).toHaveBeenCalledWith("storage", esperas[0]?.[1]);
    expect(hayCuentaGuardada("mainnet", localStorage, TK)).toBe(false);
    expect(document.getElementById("llave-espera")?.textContent).toContain("Podés prepararlo otra vez.");
  });

  it("al recuperar la llave borra la marca y puede avisar otra pérdida en la misma página", async () => {
    const { llavePerdidaEnEsteAparato } = await import("../llave/sin-resolver");
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    const p = puenteConTecla();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    expect(document.getElementById("llave-espera")).not.toBeNull();
    tecla.decirJuntoALaTecla(null, "es");
    await suCuentaEnElAparato();
    h.estado.perdidas = [];
    h.estado.llaves = [C];
    await e.releer(p, true);
    localStorage.removeItem("tinkazo.llave.mainnet.cuentas");
    expect(llavePerdidaEnEsteAparato("mainnet", TK, Date.now(), localStorage)).toBe(false);
    await suCuentaEnElAparato();
    h.estado.llaves = [];
    h.estado.perdidas = [C];
    await e.releer(p, true);
    expect(document.getElementById("llave-espera")?.textContent).toContain("Podés prepararlo otra vez.");
  });

  it.each(["foco", "nombres"])("si la edición empieza durante la pausa del anuncio (%s), solo se calla la pérdida", (modo) => {
    vi.useFakeTimers();
    try {
      const lista = document.createElement("textarea");
      lista.id = "ta";
      document.body.append(lista);
      tecla.decirJuntoALaTecla("inPerdidaCelular", "es");
      vi.advanceTimersByTime(149);
      if (modo === "foco") lista.focus();
      else lista.value = "Ana";
      vi.advanceTimersByTime(1);
      const aviso = document.getElementById("cuenta-aviso")!;
      expect(aviso.textContent).toBe("");
      tecla.anunciar("Otro aviso");
      vi.advanceTimersByTime(150);
      expect(aviso.textContent).toBe("Otro aviso");
    } finally {
      vi.useRealTimers();
    }
  });

  it("en una compu, la línea dice compu, y en inglés también", async () => {
    h.aparato = { enApp: false, puedeSellar: true, tipo: "compu" };
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puenteConTecla());
    await calma();
    expect(document.getElementById("llave-espera")?.textContent).toBe("Esta compu ya no puede sellar. Podés prepararla otra vez.");
    tecla.decirJuntoALaTecla("inPerdidaCompu", "en");
    expect(document.getElementById("llave-espera")?.textContent).toBe("This computer can no longer seal. You can set it up again.");
  });

  it("con la llave que sigue valiendo no se olvida nada ni se dice nada: la tecla sella", async () => {
    const { hayCuentaGuardada } = await import("../llave/sin-resolver");
    await suCuentaEnElAparato();
    h.estado.llaves = [C];
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puenteConTecla());
    await calma();
    expect(hayCuentaGuardada("mainnet", localStorage, TK)).toBe(true);
    expect(document.getElementById("llave-espera")).toBeNull();
    expect(teclaDe(true)).toBeNull();
    expect(h.abrirAparato).not.toHaveBeenCalled();
  });

  it("si a este aparato le queda otra cuenta suya que sella, no dice que no puede sellar", async () => {
    const { marcaPara } = await import("../llave/dueno");
    const { hayCuentaGuardada } = await import("../llave/sin-resolver");
    const otra = "CCZNUD7NMEAHHI7HV6KYSCLOB5GBP2TRTLXSP2W7QZUQY4TPXAF5WF64";
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: C, dueno: marcaPara(TK) }, { cuenta: otra, dueno: marcaPara(TK) }]));
    h.estado.perdidas = [C];
    h.estado.llaves = [otra];
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puenteConTecla());
    await calma();
    expect(hayCuentaGuardada("mainnet", localStorage, TK)).toBe(true);
    expect(document.getElementById("llave-espera")).toBeNull();
  });

  it("con la portada a la vista no se dice ni se anuncia: se dice una vez, al abrir la herramienta", async () => {
    document.body.dataset.vista = "portada";
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puenteConTecla());
    await calma();
    await new Promise((r) => setTimeout(r, 200));
    expect(document.getElementById("llave-espera")).toBeNull();
    expect(document.getElementById("cuenta-aviso")?.textContent).toBe("");
    document.body.dataset.vista = "app";
    await calma();
    expect(document.getElementById("llave-espera")?.textContent).toBe("Este celular ya no puede sellar. Podés prepararlo otra vez.");
    await vi.waitFor(() => expect(document.getElementById("cuenta-aviso")?.textContent).toBe("Este celular ya no puede sellar. Podés prepararlo otra vez."));
    expect(h.abrirAparato).not.toHaveBeenCalled();
  });

  it.each(["toque", "espera", "red", "resultado"])("no olvida por una lectura que vuelve durante %s", async (fase) => {
    const { app } = await import("../state");
    const { marcarTocoSellar } = await import("../ui/logo-a-tiempo");
    const { marcarQueEsperaALaRed, marcarToqueQueEspera } = await import("../ui/toque-que-espera");
    const { hayCuentaGuardada } = await import("../llave/sin-resolver");
    await suCuentaEnElAparato();
    const p = puenteConTecla();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    h.estado.perdidas = [C];
    h.alLeer = () => {
      if (fase === "toque") marcarTocoSellar(true);
      if (fase === "espera") marcarToqueQueEspera(Date.now() + 5000);
      if (fase === "red") marcarQueEsperaALaRed(true);
      if (fase === "resultado") {
        app.frozen = {} as NonNullable<typeof app.frozen>;
        app.drawn = {} as NonNullable<typeof app.drawn>;
      }
    };
    try {
      await e.releer(p, true);
      expect(hayCuentaGuardada("mainnet", localStorage, TK)).toBe(true);
      expect(document.getElementById("llave-espera")).toBeNull();
    } finally {
      marcarTocoSellar(false);
      marcarToqueQueEspera(null);
      marcarQueEsperaALaRed(false);
      app.frozen = app.drawn = null;
    }
  });

  it("si la marcan perdida durante un sorteo, nada cambia hasta que la página queda quieta", async () => {
    const { hayCuentaGuardada } = await import("../llave/sin-resolver");
    await suCuentaEnElAparato();
    h.estado.llaves = [C];
    const p = puenteConTecla();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    h.estado.llaves = [];
    h.estado.perdidas = [C];
    tecla.anotarSelloEnCurso(true);
    await e.releer(p, true);
    expect(hayCuentaGuardada("mainnet", localStorage, TK)).toBe(true);
    expect(document.getElementById("llave-espera")).toBeNull();
    tecla.anotarSelloEnCurso(false);
    await e.releer(p, true);
    expect(hayCuentaGuardada("mainnet", localStorage, TK)).toBe(false);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Este celular ya no puede sellar. Podés prepararlo otra vez.");
  });
});

describe("lo que se ofrece al abrir la herramienta, nunca en la portada", () => {
  it("con la portada a la vista no se ofrece renovar: espera a que se abra la herramienta", async () => {
    document.body.dataset.vista = "portada";
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    e.retomar(puente());
    await calma();
    expect(h.ventanas).toEqual([]);
    document.body.dataset.vista = "app";
    await calma();
    expect(h.ventanas).toEqual(["renovar"]);
  });

  it("con la portada a la vista no se ofrece preparar el aparato: espera a que se abra la herramienta", async () => {
    document.body.dataset.vista = "portada";
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puente());
    await calma();
    expect(h.abrirAparato).not.toHaveBeenCalled();
    document.body.dataset.vista = "app";
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
  });

  it("en el navegador de una app no se ofrece renovar al abrir: ahí Google no deja entrar", async () => {
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    const p = puente();
    (p as { enApp: () => boolean }).enApp = () => true;
    e.retomar(p);
    await calma();
    expect(h.ventanas).toEqual([]);
  });
});

describe("la demo, el ensayo y el stand no graban nada", () => {
  it("con la sesión propia y sin la llave, la tecla es la de siempre y su toque no se desvía", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    expect(tecla.teclaDe(datos(false))).toBe("preparar");
    expect(tecla.teclaDe({ ...datos(false), sinGrabar: true })).toBeNull();
    expect(tecla.tocarLaTecla({ ...datos(false), sinGrabar: true })).toBe(false);
    tecla.anotarDelMomento({ fallo: TK, leida: false });
    expect(tecla.teclaDe({ ...datos(false), sinGrabar: true })).toBeNull();
  });
});

describe("la vuelta de la revisión de la segunda etapa", () => {
  it("preparar al entrar sabe hasta cuándo puede crear con la sesión recién hecha", async () => {
    const antes = Date.now();
    await entrar(puente());
    expect(h.preparar).toHaveBeenCalledTimes(1);
    const x = h.preparar.mock.calls[0]?.[1] as { sirveHasta?: number };
    expect(x.sirveHasta).toBeGreaterThanOrEqual(antes + 135_000);
    expect(x.sirveHasta).toBeLessThanOrEqual(Date.now() + 135_000);
  });

  it("al entrar no se abre Preparar encima de otra ventana, como Tu cuenta", async () => {
    const p = puente();
    e.abrirLaVentana(p);
    await calma();
    document.querySelector(".in-ventana")?.remove();
    document.body.insertAdjacentHTML("beforeend", '<div class="modal-back" id="otra"></div>');
    h.opciones?.alEntrar(ENTRADA);
    await calma();
    expect(h.preparar).not.toHaveBeenCalled();
  });

  it("al abrir la herramienta no se abre preparar el aparato ni renovar encima de otra ventana", async () => {
    document.body.insertAdjacentHTML("beforeend", '<div class="cuenta-lista" id="otra"></div>');
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puente());
    await calma();
    expect(h.abrirAparato).not.toHaveBeenCalled();
    vi.resetModules();
    const otra = await import("./entrada");
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify({ ...SESION, vence: Date.now() + 86_400_000 }));
    otra.retomar(puente());
    await calma();
    expect(h.ventanas).toEqual([]);
  });

  it("renovar la sesión no es entrar: no repite la cuenta del proveedor a quien dijo Ahora no, y la cabecera no late", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    const pronto = { ...SESION, vence: Date.now() + 86_400_000 };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(pronto));
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
    const p = puente();
    const recientes: boolean[] = [];
    const poner = p.ponerSesion.bind(p);
    p.ponerSesion = (s, recien) => {
      recientes.push(recien === true);
      poner(s, recien);
    };
    e.retomar(p);
    await calma();
    expect(h.ventanas).toEqual(["renovar"]);
    document.querySelector(".in-ventana")?.remove();
    h.opciones?.alEntrar({ ...ENTRADA, vence: Date.now() + 30 * 86_400_000 });
    await calma();
    expect(h.ventanas).toEqual(["renovar"]);
    expect(p.proveedor).toBe(0);
    expect(h.preparar).not.toHaveBeenCalled();
    expect(recientes).not.toContain(true);
    expect(JSON.parse(localStorage.getItem("tinkazo.ingreso.sesion.mainnet") ?? "null")?.vence).toBeGreaterThan(pronto.vence);
  });

  it("si el sello no sale, lo que se ofrece al abrir la herramienta no queda esperando una lista que no se arma", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    tecla.anotarSelloEnCurso(true);
    await calma();
    expect(h.abrirAparato).not.toHaveBeenCalled();
    // El sello falla: no hay aviso de paso, la lista sigue igual.
    tecla.anotarSelloEnCurso(false);
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
  });

  it("entrar con el Google de Tinkazo olvida que había seguido por la cuenta del proveedor", async () => {
    localStorage.setItem("tinkazo.ingreso.por-el-proveedor.mainnet", "1");
    await entrar(puente());
    expect(localStorage.getItem("tinkazo.ingreso.por-el-proveedor.mainnet")).toBeNull();
  });
});

describe("las cuentas de antes sin unir", () => {
  it("si el estado dice que hay otra cuenta de antes sin unir, queda anotado para Mis sorteos y Tu cuenta, y se va cuando ya no hay", async () => {
    const { hayPorUnir } = await import("./por-unir");
    h.estado.antes = { cuentas: [], porUnir: true };
    const p = puente();
    await entrar(p);
    expect(hayPorUnir("mainnet", TK, localStorage)).toBe(true);
    // Mis sorteos se vuelve a pintar para decirlo.
    expect(h.historia).toHaveBeenCalledWith(TK);
    h.estado.antes = { cuentas: [G], porUnir: false };
    await e.releer(p, true);
    expect(hayPorUnir("mainnet", TK, localStorage)).toBe(false);
  });
});

describe("Este sorteo cuenta no se pregunta al sellar", () => {
  it("quien entra con su correo o su billetera ya leyó que el sorteo se guarda: no se le pregunta al sellar", async () => {
    const p = puente();
    let entra = false;
    const salio = async (): Promise<string> => (entra ? "entro" : "codigo-mal");
    (p as unknown as { formas: () => unknown }).formas = () => ({ correo: { mandar: async () => "mandado", verificar: salio }, billeteras: async () => [{ nombre: "Varial", entrar: salio }] });
    e.abrirLaVentana(p);
    await calma();
    const { formas } = h.opciones as unknown as { formas: { correo: { verificar: () => Promise<string> }; billeteras: () => Promise<{ entrar: () => Promise<string> }[]> } };
    expect(await formas.correo.verificar()).toBe("codigo-mal");
    expect(h.primerOficial).not.toHaveBeenCalled();
    entra = true;
    expect(await formas.correo.verificar()).toBe("entro");
    expect(h.primerOficial).toHaveBeenCalledTimes(1);
    expect(await (await formas.billeteras())[0]?.entrar()).toBe("entro");
    expect(h.primerOficial).toHaveBeenCalledTimes(2);
  });

  it("quien entra con Google ya lo aceptó, y también vale si después sigue por la cuenta del proveedor", async () => {
    const p = puente();
    await entrar(p);
    expect(h.primerOficial).toHaveBeenCalledTimes(1);
  });
});

describe("el cupón del enlace con la sesión propia", () => {
  const CUPON = "K7M29QXA4HTR";

  it("al entrar con un cupón guardado en la pestaña, se ofrece usarlo con la llave, ya escrito, y después preparar el aparato", async () => {
    sessionStorage.setItem("tinkazo.cupon", CUPON);
    const p = puente();
    await entrar(p);
    // Una vez, antes de preparar.
    expect(h.cupones).toEqual([0]);
    expect(h.preparar).toHaveBeenCalledTimes(1);
  });

  it("al abrir la herramienta con la sesión guardada y un cupón en la pestaña, también se ofrece usarlo", async () => {
    // Su llave ya está en este aparato: no hay nada que preparar.
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: C, dueno: marcaPara(TK) }]));
    sessionStorage.setItem("tinkazo.cupon", CUPON);
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puente());
    await calma();
    expect(h.cupones).toEqual([0]);
  });

  it("si el servicio no atiende el cupón ahora, lo dice junto a la tecla y el cupón queda guardado", async () => {
    h.atiendeCupon = false;
    sessionStorage.setItem("tinkazo.cupon", CUPON);
    await entrar(puente());
    expect(h.cupones).toEqual([]);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Ahora no se puede usar un cupón. Probá de nuevo más tarde.");
    expect(sessionStorage.getItem("tinkazo.cupon")).toBe(CUPON);
    expect(h.preparar).toHaveBeenCalledTimes(1);
  });

  it("sin cupón guardado no se ofrece nada del cupón", async () => {
    await entrar(puente());
    expect(h.cupones).toEqual([]);
  });

  it("quien tocó Tengo un cupón en Prueba llega a Oficial con la caja abierta, una sola vez, y el pedido no vuelve", async () => {
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: C, dueno: marcaPara(TK) }]));
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const { hayPedidoDePasoDelCupon, pedirPasoDelCupon } = await import("../ui/cupon-paso");
    pedirPasoDelCupon(false);
    e.retomar(puente());
    await calma();
    expect(h.cupones).toEqual([0]);
    expect(hayPedidoDePasoDelCupon()).toBe(false);
  });

  it("con la lista ya escrita, que pasa a Oficial con quien la armó, la caja del cupón se abre igual y nada más se ofrece encima", async () => {
    document.body.insertAdjacentHTML("beforeend", '<textarea id="ta">Ana\nBeto</textarea>');
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const { hayPedidoDePasoDelCupon, pedirPasoDelCupon } = await import("../ui/cupon-paso");
    pedirPasoDelCupon(false);
    e.retomar(puente());
    await calma();
    expect(h.cupones).toEqual([0]);
    expect(hayPedidoDePasoDelCupon()).toBe(false);
    // Preparar el aparato no lo pidió nadie: con la lista a medio armar sigue esperando.
    expect(h.preparar).not.toHaveBeenCalled();
  });

  it("un cupón que llegó en el enlace, sin que nadie lo haya tocado, no se abre encima de la lista que se está armando", async () => {
    document.body.insertAdjacentHTML("beforeend", '<textarea id="ta">Ana\nBeto</textarea>');
    sessionStorage.setItem("tinkazo.cupon", CUPON);
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puente());
    await calma();
    expect(h.cupones).toEqual([]);
  });

  it("si lo pidió en Prueba y el servicio no atiende el cupón ahora, lo dice una vez y el pedido no vuelve en cada carga", async () => {
    h.atiendeCupon = false;
    const { hayPedidoDePasoDelCupon, pedirPasoDelCupon } = await import("../ui/cupon-paso");
    pedirPasoDelCupon(false);
    await entrar(puente());
    expect(h.cupones).toEqual([]);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Ahora no se puede usar un cupón. Probá de nuevo más tarde.");
    expect(hayPedidoDePasoDelCupon()).toBe(false);
  });

  it("Tengo un cupón de la ventana del modo abre la caja, y si el servicio no lo atiende lo dice", async () => {
    await entrar(puente());
    tecla.hacerDeLaTecla("abrir-cupon");
    await calma();
    expect(h.cupones).toEqual([1]);
    h.atiendeCupon = false;
    tecla.hacerDeLaTecla("abrir-cupon");
    await calma();
    expect(h.cupones).toEqual([1]);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Ahora no se puede usar un cupón. Probá de nuevo más tarde.");
  });

  it("Tengo un cupón nunca se abre en el momento del sorteo", async () => {
    await entrar(puente());
    tecla.anotarSelloEnCurso(true);
    tecla.hacerDeLaTecla("abrir-cupon");
    await calma();
    expect(h.cupones).toEqual([]);
    tecla.anotarSelloEnCurso(false);
  });

  it("con Quiero más eventos, Usar un cupón de Tu cuenta abre su caja apenas se cierra el resultado, con la lista sellada todavía a la vista (#775)", async () => {
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    const { app } = await import("../state");
    await entrar(puente());
    app.frozen = { names: ["Ana"], listHash: "aa", ts: 0, at: "-", prize: "", round: 1 } as unknown as typeof app.frozen;
    try {
      // Sellada y sin sortear, o con premios sin mostrar: sigue siendo el momento.
      for (const drawn of [null, { winners: [{}, {}], revelados: 1 }]) {
        app.drawn = drawn as unknown as typeof app.drawn;
        tecla.hacerDeLaTecla("abrir-cupon");
        await calma();
        expect(h.cupones).toEqual([]);
      }
      app.drawn = { winners: [{}] } as unknown as typeof app.drawn;
      expect(tecla.enElMomento()).toBe(true);
      tecla.hacerDeLaTecla("abrir-cupon");
      await calma();
      expect(h.cupones).toEqual([1]);
    } finally {
      app.frozen = null;
      app.drawn = null;
      vi.stubEnv("VITE_PEDIR_EVENTOS", "");
    }
  });

  it("nunca en el momento del sorteo: con un sello en curso, espera a la lista siguiente", async () => {
    sessionStorage.setItem("tinkazo.cupon", CUPON);
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    tecla.anotarSelloEnCurso(true);
    e.retomar(puente());
    await calma();
    expect(h.cupones).toEqual([]);
    tecla.anotarSelloEnCurso(false);
    await calma();
    expect(h.cupones).toEqual([0]);
  });
});

describe("la vuelta 1 de la tercera tanda de la revisión", () => {
  const linea = (): string | null | undefined => document.getElementById("llave-espera")?.textContent;
  const tocar = (toque: "recibir-del-mes" | "abrir-preparar" | "abrir-sumar" | "abrir-cupon"): void => tecla.hacerDeLaTecla(toque);

  it("Recibir mis sorteos del mes dice que espera, no pide dos veces, y al volver dice cómo salió", async () => {
    let soltar: (r: string) => void = () => undefined;
    h.regalo = () => new Promise<string>((r) => (soltar = r));
    const p = puente();
    await entrar(p);
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
    tocar("recibir-del-mes");
    await calma();
    expect(btn.getAttribute("aria-busy")).toBe("true");
    expect(linea()).toBe("Pidiendo tus sorteos del mes…");
    // Un segundo toque mientras se piden no pide otra vez.
    tocar("recibir-del-mes");
    await calma();
    expect(h.regalos).toBe(1);
    soltar("dado");
    await calma();
    expect(btn.hasAttribute("aria-busy")).toBe(false);
    expect(linea()).toBe("Listo. Ya tenés tus sorteos del mes.");
  });

  it.each([
    ["ya", "Los sorteos de este mes ya los recibiste."],
    ["lleno", "Ahora no hay sorteos del mes para dar. Probá más tarde."],
    ["error", "No pudimos pedir tus sorteos del mes. Revisá tu conexión y probá de nuevo."],
    ["ya-con-sorteos", "Listo. Ya tenés tus sorteos del mes."],
  ])("si contesta %s, la línea junto a la tecla lo dice", async (recibo, texto) => {
    h.regalo = async () => recibo;
    await entrar(puente());
    tocar("recibir-del-mes");
    await calma();
    expect(linea()).toBe(texto);
  });

  it("con el tope de sorteos lleno la tecla dice Sortear en Prueba y su toque pasa a Prueba. Si no se puede, no queda muda", async () => {
    await entrar(puente());
    const evento = { prendida: true, horas: 12, tandas: 8, premios: 50, lugar: true, abierto: null, usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], cortesia: 0, tope: { quedan: 0, max: 12, vuelve: Date.now() + 3_600_000 } };
    tecla.anotarDelMomento({ quedan: 4, evento, leida: true, de: TK });
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
    const datos = { red: "mainnet", sesion: { label: "Tinkazo", address: TK }, retomando: false, llave: true, ganadores: 1 };
    expect(tecla.teclaDe(datos)).toBe("en-prueba");
    tecla.pintarLaTecla(btn, "en-prueba", "es");
    expect(btn.textContent).toBe("Sortear en Prueba");
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    expect(h.practicar).toHaveBeenCalledTimes(1);
    expect(linea()).toBeUndefined();
    h.practicar.mockReturnValue(false);
    tecla.tocarLaTecla(datos);
    expect(linea()).toBe("No pudimos abrir esto. Revisá tu conexión y probá de nuevo.");
  });

  it.each(["recibir-del-mes", "abrir-preparar", "abrir-sumar", "abrir-cupon"] as const)("si lo de la llave no está, %s no queda mudo: la línea dice que no se pudo", async (toque) => {
    await entrar(puente());
    h.sinLlave = true;
    tocar(toque);
    await calma();
    expect(linea()).toBe("No pudimos abrir esto. Revisá tu conexión y probá de nuevo.");
    expect(h.abrirAparato).not.toHaveBeenCalled();
    expect(h.fallos).toEqual([]);
  });

  it("Sumar sorteos dice que es para sumar: nadie intentó sellar", async () => {
    await entrar(puente());
    tocar("abrir-sumar");
    await vi.waitFor(() => expect(h.fallos).toEqual(["F8 por sumar"]));
  });

  it("si el servicio dice que la sesión terminó, la página lo dice junto a la tecla al sacarla", async () => {
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    h.vencida = true;
    await e.releer(p, true);
    expect(p.sesion).toBeNull();
    expect(linea()).toBe("Tu sesión terminó. Entrá de nuevo para sellar.");
  });

  it.each([true, false])("si la cortaron desde otro aparato, lo que confirmó para todo el evento se va con ella; si solo se venció, no (%s)", async (cortada) => {
    vi.stubEnv("VITE_LLAVE", "1");
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    h.vencida = true;
    h.cortada = cortada;
    await e.releer(p, true);
    expect(p.sesion).toBeNull();
    expect(localStorage.getItem("tinkazo.llave.mainnet.permiso-cerrado") !== null).toBe(cortada);
  });

  it("si mientras se leía ya volvió a entrar en otra pestaña, se va solo lo confirmado antes de esa sesión", async () => {
    vi.stubEnv("VITE_LLAVE", "1");
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    h.vencida = true;
    h.cortada = true;
    h.alLeer = () => localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify({ ...SESION, vence: SESION.vence + 5_000 }));
    await e.releer(p, true);
    expect(localStorage.getItem("tinkazo.llave.mainnet.permiso-sesion-cortada")).toBe(String(SESION.vence + 4_999));
    expect(localStorage.getItem("tinkazo.llave.mainnet.permiso-cerrado")).toBeNull();
  });

  it("si la primera lectura tarda, la línea junto a la tecla dice que puede ir armando la lista, y se va cuando contesta", async () => {
    await otraCuentaEnElAparato();
    let soltar: () => void = () => undefined;
    h.estadoTarda = new Promise<void>((r) => (soltar = r));
    const p = puente();
    await entrar(p);
    await vi.waitFor(() => expect(linea()).toBe("Tu cuenta tarda en volver. Podés probar de nuevo o armar la lista mientras tanto."), { timeout: 8_000 });
    soltar();
    await calma();
    expect(linea()).toBeUndefined();
  }, 15_000);

  it("si la primera lectura tarda, la tecla pasa a Probar de nuevo, y su toque pide otra lectura sin esperar a la que tarda", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await otraCuentaEnElAparato();
      let soltar: () => void = () => undefined;
      h.estadoTarda = new Promise<void>((r) => (soltar = r));
      const p = puente();
      await entrar(p);
      expect(teclaDe(false)).toBe("retomando");
      await vi.advanceTimersByTimeAsync(e.LECTURA_LENTA_MS + 100);
      expect(teclaDe(false)).toBe("reintentar");
      expect(linea()).toBe("Tu cuenta tarda en volver. Podés probar de nuevo o armar la lista mientras tanto.");
      const pedidas = h.pedidas;
      expect(tecla.tocarLaTecla(datos(false))).toBe(true);
      await calma();
      expect(h.pedidas).toBe(pedidas + 1);
      expect(teclaDe(false)).toBe("retomando");
      // Las lecturas que vuelven después no la dejan en otro lado: contestó, y la línea se va.
      soltar();
      await calma();
      expect(teclaDe(false)).toBe("preparar");
      expect(linea()).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("si mientras se esperaba al cupón la persona tocó la lista, la cuenta del proveedor no se abre encima", async () => {
    sessionStorage.setItem("tinkazo.cupon", "K7M29QXA4HTR");
    h.atiendeCupon = false;
    h.aparato = { enApp: false, puedeSellar: false, tipo: "celular" };
    let soltar: () => void = () => undefined;
    h.cuponTarda = new Promise<void>((r) => (soltar = r));
    document.body.insertAdjacentHTML("beforeend", '<textarea id="ta"></textarea>');
    const p = puente();
    await entrar(p);
    (document.getElementById("ta") as HTMLTextAreaElement).value = "Ana\nBeto";
    soltar();
    await calma();
    expect(h.ventanas).toEqual(["entrar"]);
  });

  it("una creación de la llave a medias en este aparato hace esperar al estado: puede ser de su cuenta de antes", async () => {
    localStorage.setItem("tinkazo.llave.mainnet.creacion", JSON.stringify([{ sujeto: "b".repeat(64) }]));
    let soltar: () => void = () => undefined;
    h.estadoTarda = new Promise<void>((r) => (soltar = r));
    await entrar(puente());
    expect(h.preparar).not.toHaveBeenCalled();
    soltar();
    await calma();
  });
});

describe("Ahora no tiene vuelta, y la cuenta del proveedor se dice antes (#694)", () => {
  /** Lo que la ventana del proveedor ofrece para preparar este aparato, si lo ofrece. */
  const preparar = (): { aparato: string; alTocar: () => void } | undefined => (h.opciones as { preparar?: { aparato: string; alTocar: () => void } } | null)?.preparar;
  const datos = { red: "mainnet", sesion: { label: "Tinkazo", address: TK }, retomando: false, llave: false, ganadores: 1 };

  it("el toque de Elegir tu cuenta para sellar abre su ventana, que dice con qué cuenta se sigue, y no el Google del proveedor", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
    const p = puente();
    await entrar(p);
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    h.ventanas = [];
    expect(teclaDe(false)).toBe("proveedor");
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    await calma();
    expect(h.ventanas).toEqual(["proveedor"]);
    expect(p.proveedor).toBe(0);
    // Su botón, con su propio gesto, abre la cuenta del proveedor.
    h.opciones?.alProveedor?.();
    expect(p.proveedor).toBe(1);
  });

  it("con un Ahora no de antes, la ventana del proveedor al entrar ofrece preparar este celular, y su toque abre la pantalla de preparar", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
    const p = puente();
    await entrar(p);
    expect(h.ventanas).toEqual(["entrar", "proveedor"]);
    expect(preparar()?.aparato).toBe("celular");
    expect(h.abrirAparato).not.toHaveBeenCalled();
    preparar()?.alTocar();
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
    // Las de la tecla: listo, la tecla lo dice.
    const acciones = h.abrirAparato.mock.calls[0]?.[0] as Acciones;
    expect(acciones.alQuedarListo).toBeTypeOf("function");
    expect(p.proveedor).toBe(0);
  });

  it("al abrir la herramienta, con el Ahora no vigente, el toque de la tecla también deja preparar este aparato", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puente());
    await calma();
    // Al abrir la herramienta no se abre nada solo: Ahora no se respeta.
    expect(h.ventanas).toEqual([]);
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    await calma();
    expect(h.ventanas).toEqual(["proveedor"]);
    preparar()?.alTocar();
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
  });

  it("recién fallado Preparar, la ventana de Sellar de otra forma no vuelve a ofrecer preparar", async () => {
    const p = puente();
    await entrar(p);
    (h.preparar.mock.calls[0]?.[0] as Acciones).otraForma();
    await calma();
    expect(h.ventanas).toEqual(["entrar", "proveedor"]);
    expect(preparar()).toBeUndefined();
  });

  it("el toque de Elegir tu cuenta para sellar esta lista, de una campaña, abre la misma ventana antes del Google del proveedor", async () => {
    const p = puente();
    await entrar(p);
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    h.ventanas = [];
    expect(tecla.teclaDe({ ...datos, campana: true })).toBe("campana");
    expect(tecla.tocarLaTecla({ ...datos, campana: true })).toBe(true);
    await calma();
    expect(h.ventanas).toEqual(["proveedor"]);
    expect(p.proveedor).toBe(0);
    // La llave no sella una lista de campaña: aunque este aparato la pueda guardar, prepararlo no serviría para esta lista.
    expect(preparar()).toBeUndefined();
    h.opciones?.alProveedor?.();
    expect(p.proveedor).toBe(1);
  });

  it("en un aparato que no puede guardar la llave, la ventana del proveedor no ofrece prepararlo", async () => {
    h.aparato = { enApp: false, puedeSellar: false, tipo: "celular" };
    const p = puente();
    await entrar(p);
    expect(h.ventanas).toEqual(["entrar", "proveedor"]);
    expect(preparar()).toBeUndefined();
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    await calma();
    expect(preparar()).toBeUndefined();
  });
});

describe("la vuelta 1 de la revisión de #694", () => {
  const datos = { red: "mainnet", sesion: { label: "Tinkazo", address: TK }, retomando: false, llave: false, ganadores: 1 };

  it("en el momento del sorteo, Preparar de Tu cuenta no abre la pantalla de preparar", async () => {
    const p = puente();
    await entrar(p);
    h.abrirAparato.mockReset();
    tecla.anotarSelloEnCurso(true);
    try {
      tecla.hacerDeLaTecla("abrir-preparar");
      await calma();
      expect(h.abrirAparato).not.toHaveBeenCalled();
    } finally {
      tecla.anotarSelloEnCurso(false);
    }
    // Fuera del momento, el mismo toque la abre.
    tecla.hacerDeLaTecla("abrir-preparar");
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
  });

  it("si otra ventana no deja abrir la del proveedor, el toque de Elegir tu cuenta para sellar no queda mudo: abre esa cuenta", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
    const p = puente();
    await entrar(p);
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    h.ventanas = [];
    expect(teclaDe(false)).toBe("proveedor");
    // La lista de cuentas abierta, que no tapa la tecla.
    document.body.insertAdjacentHTML("beforeend", '<div class="cuenta-lista"></div>');
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    await calma();
    expect(h.ventanas).toEqual([]);
    expect(p.proveedor).toBe(1);
  });

  it("con su propia ventana ya a la vista, el toque no abre otra cosa encima", async () => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
    const p = puente();
    await entrar(p);
    expect(document.querySelector(".in-ventana")).not.toBeNull();
    h.ventanas = [];
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    await calma();
    expect(h.ventanas).toEqual([]);
    expect(p.proveedor).toBe(0);
  });

  it("después de cancelar el aviso del sistema y tocar Ahora no, la pantalla de preparar no vuelve a abrirse sola en esta pestaña, y la tecla la sigue ofreciendo", async () => {
    const { anotarDescanso } = await import("../llave/sin-resolver");
    anotarDescanso("mainnet", TK, sessionStorage);
    try {
      localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
      e.retomar(puente());
      await calma();
      expect(h.abrirAparato).not.toHaveBeenCalled();
      expect(teclaDe(false)).toBe("preparar");
    } finally {
      sessionStorage.removeItem("tinkazo.llave.mainnet.descanso");
    }
  });

  it("el descanso también vale en una pestaña nueva, unas horas y no más (#737)", async () => {
    const { DESCANSO_MS, anotarDescanso } = await import("../llave/sin-resolver");
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    // Otra pestaña lo anotó: el almacén de esta está vacío.
    anotarDescanso("mainnet", TK, null, localStorage, Date.now());
    e.retomar(puente());
    await calma();
    expect(h.abrirAparato).not.toHaveBeenCalled();
    anotarDescanso("mainnet", TK, null, localStorage, Date.now() - DESCANSO_MS - 1);
    vi.resetModules();
    const otra = await import("./entrada");
    otra.retomar(puente());
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
  });

  it("el descanso es de quien lo eligió: con otra persona adentro, la pantalla se ofrece como siempre", async () => {
    const { anotarDescanso } = await import("../llave/sin-resolver");
    anotarDescanso("mainnet", `tk:${"b".repeat(64)}`, sessionStorage);
    try {
      localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
      e.retomar(puente());
      await calma();
      expect(h.abrirAparato).toHaveBeenCalledTimes(1);
    } finally {
      sessionStorage.removeItem("tinkazo.llave.mainnet.descanso");
    }
  });
});

describe("la ventana de la otra forma de sellar, siempre a un toque (#694)", () => {
  const datos = { red: "mainnet", sesion: { label: "Tinkazo", address: TK }, retomando: false, llave: false, ganadores: 1 };
  const preparar = (): { aparato: string } | undefined => (h.opciones as { preparar?: { aparato: string } } | null)?.preparar;
  const linea = (): string | null => document.getElementById("llave-espera")?.textContent ?? null;
  const cerrarLasVentanas = (): void => {
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    h.ventanas = [];
    h.opciones = null;
  };
  const decirAhoraNo = async (): Promise<void> => {
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
  };

  /** Ahora no vigente, un aparato que guarda la llave y una cuenta guardada que reconocer: la lectura del estado queda en camino. */
  async function conLaLecturaEnCamino(): Promise<{ p: ReturnType<typeof puente>; contestar: () => void }> {
    await decirAhoraNo();
    await otraCuentaEnElAparato();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    let contestar: () => void = () => undefined;
    h.estadoTarda = new Promise<void>((r) => (contestar = r));
    const p = puente();
    e.retomar(p);
    await calma();
    expect(teclaDe(false)).toBe("proveedor");
    return { p, contestar };
  }

  it("recién dicho Ahora no, la ventana que sigue no repite Preparar, y el toque de la tecla sí lo ofrece", async () => {
    const p = puente();
    await entrar(p);
    await decirAhoraNo();
    (h.preparar.mock.calls[0]?.[0] as Acciones).otraForma();
    await calma();
    expect(h.ventanas).toEqual(["entrar", "proveedor"]);
    expect(preparar()).toBeUndefined();
    cerrarLasVentanas();
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    await calma();
    expect(h.ventanas).toEqual(["proveedor"]);
    expect(preparar()?.aparato).toBe("celular");
  });

  it("con la lectura de la cuenta en camino, el toque la espera y lo dice, y la ventana trae Preparar", async () => {
    const { p, contestar } = await conLaLecturaEnCamino();
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    await calma();
    expect(h.ventanas).toEqual([]);
    expect(linea()).toBe("Estamos retomando tu cuenta. Un momento.");
    // Otro toque mientras espera no abre otra ventana ni la cuenta del proveedor.
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    contestar();
    await calma();
    expect(h.ventanas).toEqual(["proveedor"]);
    expect(preparar()?.aparato).toBe("celular");
    expect(linea()).toBeNull();
    expect(p.proveedor).toBe(0);
  });

  it("si la lectura no contesta a tiempo, el toque no queda mudo: la ventana se abre sin Preparar", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { p } = await conLaLecturaEnCamino();
      expect(tecla.tocarLaTecla(datos)).toBe(true);
      await vi.advanceTimersByTimeAsync(e.LECTURA_LENTA_MS + 100);
      expect(h.ventanas).toEqual(["proveedor"]);
      expect(preparar()).toBeUndefined();
      expect(p.proveedor).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si la lectura reconoce la llave de antes de este aparato, no abre nada: dice que ya puede sellar", async () => {
    const { contestar } = await conLaLecturaEnCamino();
    h.estado.antes = { cuentas: [G], porUnir: false };
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    contestar();
    await calma();
    expect(h.ventanas).toEqual([]);
    expect(linea()).toBe("Listo. Ya podés sellar con este celular.");
  });

  it("si empezó un sorteo mientras el toque esperaba la lectura, no abre nada", async () => {
    const { p, contestar } = await conLaLecturaEnCamino();
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    tecla.anotarSelloEnCurso(true);
    try {
      contestar();
      await calma();
      expect(h.ventanas).toEqual([]);
      expect(p.proveedor).toBe(0);
    } finally {
      tecla.anotarSelloEnCurso(false);
    }
  });

  it("en el momento del sorteo, ninguno de los dos toques abre la ventana ni la cuenta del proveedor", async () => {
    const p = puente();
    await entrar(p);
    cerrarLasVentanas();
    tecla.anotarSelloEnCurso(true);
    try {
      tecla.hacerDeLaTecla("ofrecer-proveedor");
      tecla.hacerDeLaTecla("ofrecer-campana");
      await calma();
      expect(h.ventanas).toEqual([]);
      expect(p.proveedor).toBe(0);
    } finally {
      tecla.anotarSelloEnCurso(false);
    }
  });

  it("mientras baja lo de renovar, el toque abre su ventana y renovar no se abre después encima", async () => {
    await decirAhoraNo();
    document.body.dataset.vista = "portada";
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify({ ...SESION, vence: Date.now() + 86_400_000 }));
    const p = puente();
    e.retomar(p);
    await calma();
    let soltar: () => void = () => undefined;
    h.pausa = new Promise<void>((r) => (soltar = r));
    document.body.dataset.vista = "app";
    await calma();
    expect(h.ventanas).toEqual([]);
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    expect(h.ventanas).toEqual(["proveedor"]);
    // La cierra (con Preparar o Seguir con Pollar también se cierra) y recién ahí baja lo de renovar: no se abre nada nuevo encima.
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    soltar();
    await calma();
    expect(h.ventanas).toEqual(["proveedor"]);
    expect(p.proveedor).toBe(0);
  });
});

describe("quien llega desde la guía de Luma (?traer=archivo) con su sesión guardada", () => {
  /** La página ya retomó la sesión: lo que el ingreso ofrezca queda anotado desde ahí. */
  let retomada: () => void = () => undefined;
  const retomar = (p: ReturnType<typeof puente>): void => {
    e.retomar(p);
    retomada();
  };
  /** La herramienta de verdad, con la dirección de la guía. Con una sesión guardada, lo que se abre solo espera al ingreso. */
  const llegar = async (sesion: object | null = SESION): Promise<ReturnType<typeof puente>> => {
    // La red se elige al cargar los módulos: se cargan otra vez, en Oficial.
    vi.stubEnv("VITE_STELLAR_NETWORK", "mainnet");
    vi.resetModules();
    e = await import("./entrada");
    tecla = await import("./tecla");
    vi.doMock("../ui/siguiente", () => ({ actualizarPaso: () => undefined }));
    const { readFileSync } = await import("node:fs");
    document.body.innerHTML = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html").body.innerHTML;
    if (sesion) localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(sesion));
    history.replaceState(null, "", "/?traer=archivo#sortear");
    if (sesion) (await import("../ui/oferta-de-entrada")).anotarLaOferta(new Promise<void>((r) => (retomada = r)));
    (await import("../ui/luma-ayuda")).initLumaAyuda();
    await (await import("../herramienta-carga")).cargarEstilosDeLaHerramienta().catch(() => undefined);
    await calma();
    return puente();
  };
  const archivo = (): HTMLElement => document.getElementById("csv-luma") as HTMLElement;
  /** La pantalla de preparar, como la de verdad: una ventana encima de la página. */
  const conPantallaDePreparar = (): void => {
    h.abrirAparato.mockImplementation(() => {
      const d = document.createElement("div");
      d.className = "modal-back";
      document.body.append(d);
    });
  };
  afterEach(() => {
    vi.doUnmock("../ui/siguiente");
    history.replaceState(null, "", "/");
  });

  it("primero se le ofrece preparar el aparato, y los pasos de Luma toman el foco al cerrar esa ventana", async () => {
    conPantallaDePreparar();
    const p = await llegar();
    expect(document.activeElement).not.toBe(archivo());
    retomar(p);
    await vi.waitFor(() => expect(h.abrirAparato).toHaveBeenCalledTimes(1));
    await calma();
    expect(document.activeElement).not.toBe(archivo());
    document.querySelector(".modal-back")?.remove();
    await vi.waitFor(() => expect(document.activeElement).toBe(archivo()));
  });

  it("renovar la sesión que vence también va primero, aunque lo de la llave tarde en bajar", async () => {
    let soltar: () => void = () => undefined;
    h.pausa = new Promise<void>((r) => (soltar = r));
    const p = await llegar({ ...SESION, vence: Date.now() + 86_400_000 });
    retomar(p);
    await calma();
    expect(document.activeElement).not.toBe(archivo());
    soltar();
    await vi.waitFor(() => expect(h.ventanas).toEqual(["renovar"]));
    await calma();
    expect(document.activeElement).not.toBe(archivo());
    document.querySelector(".in-ventana")?.remove();
    await vi.waitFor(() => expect(document.activeElement).toBe(archivo()));
  });

  it("si no hay nada que ofrecerle, los pasos salen igual", async () => {
    h.aparato = { enApp: false, puedeSellar: false, tipo: "compu" };
    const p = await llegar();
    retomar(p);
    await vi.waitFor(() => expect(document.activeElement).toBe(archivo()));
    expect(h.abrirAparato).not.toHaveBeenCalled();
  });

  it("si ya se sabe que no hay nada que ofrecerle, los pasos no esperan a que conteste el servicio", async () => {
    // Con su llave en el aparato y la sesión lejos de vencer. La lectura de su cuenta no contesta nunca.
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: C, dueno: marcaPara(TK) }]));
    h.estadoTarda = new Promise<void>(() => undefined);
    const p = await llegar();
    retomar(p);
    await calma();
    expect(document.activeElement).toBe(archivo());
  });

  it("sin una sesión guardada no espera a nadie", async () => {
    await llegar(null);
    await vi.waitFor(() => expect(document.activeElement).toBe(archivo()));
  });
});
