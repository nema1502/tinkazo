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

/** Una hora del mismo día, lejos de la medianoche: pasadas las 23:45, un cuarto de hora antes. Si no, la misma. */
function lejosDeLaMedianoche(d: Date): Date {
  const r = new Date(d.getTime());
  if (r.getHours() === 23 && r.getMinutes() >= 45) r.setMinutes(r.getMinutes() - 15);
  return r;
}

const h = vi.hoisted(() => ({
  estado: { quedan: 3, antes: undefined as undefined | { cuentas: string[]; porUnir: boolean }, llaves: [] as string[], perdidas: [] as string[] },
  lecturas: 0,
  aparato: { enApp: false, puedeSellar: true, tipo: "celular" },
  ventanas: [] as string[],
  opciones: null as null | { alEntrar: (e: unknown) => void; alSaltear?: () => void; alProveedor?: () => void; correoDeLaSesion?: () => string | null; sujetoDeLaSesion?: string; llave?: unknown },
  preparar: vi.fn(),
  abrirAparato: vi.fn(),
  fallos: [] as string[],
  historia: vi.fn(),
  primerOficial: vi.fn(),
  /** Se puede pasar de Oficial a Prueba ahora (`puedeCambiarDeModo`), y a qué modo se pidió pasar. */
  puedeCambiar: true,
  pasos: [] as string[],
  /** El almacén de la pestaña no deja guardar la sesión de la llave. */
  pestanaBloqueada: false,
  /** La sesión de la llave en el almacén de la pestaña. */
  enLaPestana: null as string | null,
  /** El servicio dice que la sesión venció. */
  vencida: false,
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
}));

/** Lo de la llave, cuando baja: con `llaveColgada`, nunca. */
const cuandoBaje = vi.hoisted(() => async <T>(m: T): Promise<T> => {
  if (h.llaveColgada) await new Promise<void>(() => undefined);
  if (h.pausa) await h.pausa;
  return m;
});

vi.mock("../llave/carga", () => ({
  cargarLlave: async () => cuandoBaje({
    contextoDelArmado: () => ({ cliente: {}, clienteDeGoogle: "cliente" }),
    // Como el de verdad: lee la sesión del almacén que se le pasa, o del de la pestaña, y sin ella pide entrar sin preguntar nada.
    estadoConSesion: async (_c: unknown, _r: unknown, _a: unknown, _s: unknown, pestana?: { getItem(k: string): string | null }) => {
      const sesion = pestana ? pestana.getItem("sesion") : h.enLaPestana;
      h.pedidas++;
      if (!sesion) return { tipo: "entrar" };
      if (h.estadoTarda) await h.estadoTarda;
      h.lecturas++;
      h.alLeer?.(h.lecturas);
      if (h.vencida) return { tipo: "entrar" };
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
vi.mock("../llave/dispositivo", () => ({ revisarAparato: async () => h.aparato }));
vi.mock("../ui/modo-ui", () => ({ marcarPrimerOficial: () => h.primerOficial(), puedeCambiarDeModo: () => h.puedeCambiar, pasarAModo: (m: string) => (h.pasos.push(m), true) }));
vi.mock("../ui/history", () => ({ renderHistory: (q: string) => h.historia(q) }));
vi.mock("../ui/llave-sello", () => ({
  laLlave: () =>
    h.sinLlave
      ? null
      : {
          prepararConSesion: (a: Acciones, x?: unknown) => h.preparar(a, x),
          abrirAparato: (a: Acciones) => h.abrirAparato(a),
          mostrarFallo: (f: string) => void h.fallos.push(f),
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
    otrasFormas: () => undefined,
    anotarTerminos: () => undefined,
    enApp: () => false,
    oscuro: () => false,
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
  h.puedeCambiar = true;
  h.pasos = [];
  h.pestanaBloqueada = false;
  h.enLaPestana = null;
  h.vencida = false;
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

describe("la cuenta de siempre se abre con todas sus formas", () => {
  it("Elegir mi cuenta de siempre abre la ventana con Google y el correo: esa cuenta pudo ser de correo", async () => {
    const p = puente();
    let otras = 0;
    (p as { otrasFormas: () => void }).otrasFormas = () => void otras++;
    await entrar(p);
    tecla.hacerDeLaTecla("abrir-de-siempre");
    expect(otras).toBe(1);
    expect(p.proveedor).toBe(0);
  });

  it("con todas sus formas, también Google; Más formas desde la ventana de entrar, sin otro Google ni otra línea legal", async () => {
    const p = puente();
    const pedidos: unknown[] = [];
    (p as { otrasFormas: (desde?: boolean) => void }).otrasFormas = (desde?: boolean) => void pedidos.push(desde ?? false);
    await entrar(p);
    tecla.hacerDeLaTecla("abrir-de-siempre");
    expect(pedidos).toEqual([false]);
    const q = puente();
    (q as { otrasFormas: (desde?: boolean) => void }).otrasFormas = (desde?: boolean) => void pedidos.push(desde ?? false);
    e.abrirLaVentana(q);
    await calma();
    (h.opciones as unknown as { otrasFormas: () => void }).otrasFormas();
    expect(pedidos).toEqual([false, true]);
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

describe("el momento del sorteo no se interrumpe", () => {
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

  it("Ahora no en Preparar, al entrar, lleva a la cuenta del proveedor con su toque, en ese mismo momento", async () => {
    const p = puente();
    await entrar(p);
    const acciones = h.preparar.mock.calls[0]?.[0] as Acciones;
    acciones.otraForma();
    await calma();
    expect(h.ventanas).toEqual(["entrar", "proveedor"]);
    expect(p.proveedor).toBe(0);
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
    e.retomar(puente());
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
    e.retomar(puente());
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
    const p = puente();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(p);
    await calma();
    expect(document.getElementById("llave-espera")?.textContent).toBe("Este celular ya no puede sellar. Podés prepararlo otra vez.");
    // Una lectura siguiente no la vuelve a decir: la línea que sacó el toque de la tecla no vuelve sola.
    tecla.decirJuntoALaTecla(null, "es");
    await e.releer(p, true);
    expect(document.getElementById("llave-espera")).toBeNull();
  });

  it("en una compu, la línea dice compu, y en inglés también", async () => {
    h.aparato = { enApp: false, puedeSellar: true, tipo: "compu" };
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puente());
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
    e.retomar(puente());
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
    e.retomar(puente());
    await calma();
    expect(hayCuentaGuardada("mainnet", localStorage, TK)).toBe(true);
    expect(document.getElementById("llave-espera")).toBeNull();
  });

  it("con la portada a la vista no se dice ni se anuncia: se dice una vez, al abrir la herramienta", async () => {
    document.body.dataset.vista = "portada";
    await suCuentaEnElAparato();
    h.estado.perdidas = [C];
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    e.retomar(puente());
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

  it("si la marcan perdida durante un sorteo, nada cambia hasta que la página queda quieta", async () => {
    const { hayCuentaGuardada } = await import("../llave/sin-resolver");
    await suCuentaEnElAparato();
    h.estado.llaves = [C];
    const p = puente();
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
  it("quien sigue por Más formas desde la ventana de entrar ya leyó que el sorteo cuenta: no se le pregunta al sellar", async () => {
    const p = puente();
    e.abrirLaVentana(p);
    await calma();
    expect(h.primerOficial).not.toHaveBeenCalled();
    (h.opciones as unknown as { otrasFormas: () => void }).otrasFormas();
    expect(h.primerOficial).toHaveBeenCalledTimes(1);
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
  const tocar = (toque: "recibir-del-mes" | "abrir-preparar" | "abrir-sumar"): void => tecla.hacerDeLaTecla(toque);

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

  it.each(["recibir-del-mes", "abrir-preparar", "abrir-sumar"] as const)("si lo de la llave no está, %s no queda mudo: la línea dice que no se pudo", async (toque) => {
    await entrar(puente());
    h.sinLlave = true;
    tocar(toque);
    await calma();
    expect(linea()).toBe("No pudimos abrir esto. Revisá tu conexión y probá de nuevo.");
    expect(h.abrirAparato).not.toHaveBeenCalled();
    expect(h.fallos).toEqual([]);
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

describe("con el piloto de la cuenta (#662)", () => {
  const conPiloto = async (): Promise<void> => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    // Lo del piloto baja aparte (`piloto-bajado.ts`): con la marca, el ingreso lo pide al bajar, mucho antes de cualquier toque.
    await (await import("./piloto-bajado")).bajarElPiloto();
  };
  afterEach(() => sessionStorage.clear());

  it("si lo del piloto todavía no bajó, la ventana de entrar lo espera y se abre con el piloto, una sola vez", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    const bajado = await import("./piloto-bajado");
    const p = puente();
    e.abrirLaVentana({ ...p, correo: { mandar: async () => undefined, entrar: async () => undefined } });
    // Un segundo toque mientras baja no abre otra.
    e.abrirLaVentana(p);
    await bajado.bajarElPiloto();
    // La espera tiene tope (`TOPE_DEL_PILOTO_MS`): la ventana se abre un instante después de que baja, sin esperar el tope.
    await vi.waitFor(() => expect(h.ventanas).toEqual(["entrar"]), { timeout: e.TOPE_DEL_PILOTO_MS / 2 });
    const o = h.opciones as unknown as { piloto?: boolean } | null;
    expect(o?.piloto).toBe(true);
  });

  it("mientras baja lo del piloto, el toque responde en el acto con Un momento…, y la ventana lo reemplaza al llegar", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    let soltar: () => void = () => undefined;
    const llega = new Promise<void>((r) => {
      soltar = r;
    });
    vi.doMock("./piezas-del-piloto", async (original) => {
      await llega;
      return original();
    });
    try {
      // La de dentro de una app: el mismo camino que la de entrar.
      e.abrirLaVentana(puente(), "app");
      // En el mismo toque: una ventana ocupada que dice Un momento…
      const espera = document.querySelector<HTMLElement>(".in-esperando");
      expect(espera?.querySelector(".dlg-h")?.textContent).toBe("Un momento…");
      expect(espera?.getAttribute("aria-busy")).toBe("true");
      // Otro toque mientras tanto no abre otra.
      e.abrirLaVentana(puente(), "app");
      expect(document.querySelectorAll(".modal-back")).toHaveLength(1);
      expect(h.ventanas).toEqual([]);
      soltar();
      // Lo del piloto tarda lo que tarda en bajar: se espera a que llegue, con un tope holgado.
      await vi.waitFor(() => expect(h.ventanas).toEqual(["app"]), { timeout: 15_000 });
      expect(document.querySelector(".in-esperando")).toBeNull();
      expect((h.opciones as unknown as { piloto?: boolean }).piloto).toBe(true);
    } finally {
      soltar();
      vi.doUnmock("./piezas-del-piloto");
    }
  });

  it("si la persona cierra Un momento…, lo que llega después no abre nada, y otro toque vuelve a empezar", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    vi.doMock("./piezas-del-piloto", () => new Promise(() => undefined));
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const p = puente();
      e.abrirLaVentana(p);
      document.querySelector<HTMLButtonElement>(".in-esperando .acct-x")?.click();
      expect(document.querySelector(".modal-back")).toBeNull();
      await vi.advanceTimersByTimeAsync(e.TOPE_DEL_PILOTO_MS);
      expect(h.ventanas).toEqual([]);
      expect(document.querySelector(".modal-back")).toBeNull();
      // Otro toque: Un momento… otra vez, y pasado el tope, la de siempre.
      e.abrirLaVentana(p);
      expect(document.querySelector(".in-esperando")).not.toBeNull();
      await vi.advanceTimersByTimeAsync(e.TOPE_DEL_PILOTO_MS);
      expect(h.ventanas).toEqual(["entrar"]);
      expect(document.querySelector(".in-esperando")).toBeNull();
    } finally {
      vi.useRealTimers();
      vi.doUnmock("./piezas-del-piloto");
    }
  });

  it("si lo del piloto no contesta, pasado su tope la ventana de entrar se abre como siempre: el toque nunca queda sin respuesta", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    // El trozo del piloto queda colgado (wifi de evento saturado): ni llega ni falla.
    vi.doMock("./piezas-del-piloto", () => new Promise(() => undefined));
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const p = puente();
      e.abrirLaVentana(p);
      await vi.advanceTimersByTimeAsync(e.TOPE_DEL_PILOTO_MS - 1);
      expect(h.ventanas).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(h.ventanas).toEqual(["entrar"]);
    } finally {
      vi.useRealTimers();
      vi.doUnmock("./piezas-del-piloto");
    }
  });

  it("la ventana de la otra forma de sellar no espera lo del piloto: se abre en el acto, con Crear llave de acceso a mano (#694)", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    const { anotarAhoraNoDeHoy } = await import("./piloto-cuenta");
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    anotarAhoraNoDeHoy("mainnet", TK, Date.now(), localStorage);
    // El trozo del piloto queda colgado: ni llega ni falla.
    vi.doMock("./piezas-del-piloto", () => new Promise(() => undefined));
    try {
      const p = puente();
      e.retomar(p);
      await calma();
      const datos = { red: "mainnet", sesion: { label: "Tinkazo", address: TK }, retomando: false, llave: false, ganadores: 1 };
      expect(teclaDe(false)).toBe("proveedor");
      expect(tecla.tocarLaTecla(datos)).toBe(true);
      // En el mismo toque, sin Un momento… por el medio.
      expect(h.ventanas).toEqual(["proveedor"]);
      expect(document.querySelector(".in-esperando")).toBeNull();
      expect((h.opciones as unknown as { preparar?: { aparato: string } }).preparar?.aparato).toBe("celular");
      expect(p.proveedor).toBe(0);
    } finally {
      vi.doUnmock("./piezas-del-piloto");
    }
  });

  it("la ventana de entrar se abre con el piloto, el correo en la misma ventana y Seguir en Prueba", async () => {
    await conPiloto();
    const p = puente();
    const correo = { mandar: async () => undefined, entrar: async () => undefined };
    e.abrirLaVentana({ ...p, correo });
    await calma();
    const o = h.opciones as unknown as { piloto?: boolean; correo?: unknown; alPrueba?: unknown };
    expect(o.piloto).toBe(true);
    expect(typeof o.alPrueba).toBe("function");
    expect(o.correo).toBeTruthy();
  });

  it("entrar con el correo desde la ventana cuenta el primer sorteo oficial, como Más formas, recién cuando entró", async () => {
    await conPiloto();
    const entradas: string[] = [];
    let falla = true;
    const fallos: string[] = [];
    const intentos: HTMLElement[] = [];
    const correo = {
      mandar: async () => undefined,
      entrar: async (c: string) => {
        if (falla) throw new Error("código mal");
        entradas.push(c);
      },
      alIntentar: (el: HTMLElement) => void intentos.push(el),
      alFallar: (_el: HTMLElement, _e: unknown, paso: "enviar" | "verificar") => void fallos.push(paso),
    };
    e.abrirLaVentana({ ...puente(), correo });
    await calma();
    type Correo = { entrar: (c: string, cerrar: () => void, fondo: HTMLElement) => Promise<void>; alIntentar?: (el: HTMLElement) => void; alFallar?: (el: HTMLElement, e: unknown, paso: "enviar" | "verificar", cerrar: () => void) => void };
    const o = h.opciones as unknown as { correo: Correo };
    // Un código mal escrito no deja nada aceptado.
    await expect(o.correo.entrar("111111", () => undefined, document.body)).rejects.toThrow();
    expect(h.primerOficial).not.toHaveBeenCalled();
    falla = false;
    await o.correo.entrar("123456", () => undefined, document.body);
    expect(entradas).toEqual(["123456"]);
    expect(h.primerOficial).toHaveBeenCalledTimes(1);
    // La salida sin internet de la ventana de siempre llega a la página.
    o.correo.alIntentar?.(document.body);
    o.correo.alFallar?.(document.body, new Error("x"), "verificar", () => undefined);
    expect(intentos).toEqual([document.body]);
    expect(fallos).toEqual(["verificar"]);
  });

  it("al entrar ofrece crear la llave aunque haya un Ahora no de los 30 días de antes, sin abrir la ventana de la otra forma", async () => {
    await conPiloto();
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    anotarAhoraNo("mainnet", Date.now(), TK, localStorage);
    const p = puente();
    await entrar(p);
    expect(h.preparar).toHaveBeenCalledTimes(1);
    expect(h.ventanas).toEqual(["entrar"]);
    expect(teclaDe(false)).toBe("preparar");
  });

  it("con el Ahora no de hoy, al entrar no vuelve la oferta de la llave: se ofrece la otra forma de sellar, al entrar y no en el toque", async () => {
    await conPiloto();
    // La fecha de mentira, lejos de la medianoche: nunca cae entre anotar y leer. Los temporizadores siguen siendo los de verdad, y las
    // sesiones de la prueba siguen vigentes (la hora se mueve, como mucho, un cuarto de hora para atrás).
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(lejosDeLaMedianoche(new Date()));
    try {
      const { anotarAhoraNoDeHoy } = await import("./piloto-cuenta");
      anotarAhoraNoDeHoy("mainnet", TK, Date.now(), localStorage);
      const p = puente();
      await entrar(p);
      expect(h.preparar).not.toHaveBeenCalled();
      // Su ventana, con su botón: nada se abre solo.
      expect(p.proveedor).toBe(0);
      expect(h.ventanas).toEqual(["entrar", "proveedor"]);
      // La oferta vuelve mañana, al abrir la herramienta.
      expect(teclaDe(false)).toBe("proveedor");
    } finally {
      vi.useRealTimers();
    }
  });

  it("Seguir en Prueba cierra la ventana antes de cambiar, y solo se ofrece en Oficial cuando se puede cambiar", async () => {
    await conPiloto();
    e.abrirLaVentana(puente());
    await calma();
    const o = h.opciones as unknown as { alPrueba?: () => void };
    expect(document.querySelector(".in-ventana")).not.toBeNull();
    o.alPrueba?.();
    expect(document.querySelector(".in-ventana")).toBeNull();
    expect(h.pasos).toEqual(["testnet"]);
    // Con un sorteo a medias no se puede cambiar de modo: no se ofrece.
    h.puedeCambiar = false;
    e.abrirLaVentana(puente());
    await calma();
    expect((h.opciones as unknown as { alPrueba?: unknown }).alPrueba).toBeUndefined();
    document.querySelector(".in-ventana")?.remove();
    // Ya en Prueba, no hay a dónde pasar.
    h.puedeCambiar = true;
    e.abrirLaVentana({ ...puente(), red: () => "testnet" as const });
    await calma();
    expect((h.opciones as unknown as { alPrueba?: unknown }).alPrueba).toBeUndefined();
  });

  it("las salidas de la oferta: Ahora no al entrar vuelve a pintar la tecla y no abre ninguna otra ventana, y esconder lo dice junto a la tecla", async () => {
    await conPiloto();
    const p = puente();
    await entrar(p);
    const acciones = h.preparar.mock.calls[0]?.[0] as Acciones;
    const antes = p.repintadas;
    acciones.alAhoraNo?.();
    await calma();
    expect(p.repintadas).toBeGreaterThan(antes);
    // Una salida limpia: ninguna ventana encadenada. La otra forma la abre el toque de Seguir sin llave, que la dice antes.
    expect(h.ventanas).toEqual(["entrar"]);
    expect(p.proveedor).toBe(0);
    document.querySelector(".in-ventana")?.remove();
    acciones.alEsconder?.();
    expect(document.getElementById("llave-espera")?.textContent).toBe("Guardando tu llave…");
    acciones.alQuedarListo?.(4);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Listo. Tu llave quedó guardada.");
  });

  it("Crear llave de acceso (de la tecla o de Tu cuenta) no abre nada en el momento del sorteo, y al pasar sí", async () => {
    await conPiloto();
    const p = puente();
    await entrar(p);
    tecla.anotarSelloEnCurso(true);
    tecla.hacerDeLaTecla("abrir-preparar");
    await calma();
    expect(h.abrirAparato).not.toHaveBeenCalled();
    tecla.anotarSelloEnCurso(false);
    tecla.hacerDeLaTecla("abrir-preparar");
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
  });

  it("Ahora no en la oferta que abre la tecla solo cierra y repinta la tecla: la otra forma queda para el toque de Seguir sin llave", async () => {
    await conPiloto();
    const p = puente();
    await entrar(p);
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    h.ventanas = [];
    tecla.hacerDeLaTecla("abrir-preparar");
    await calma();
    const acciones = h.abrirAparato.mock.calls[0]?.[0] as Acciones;
    const antes = p.repintadas;
    acciones.alAhoraNo?.();
    await calma();
    // El toque de la tecla está cerca del de Sellar: ninguna ventana nueva encadenada.
    expect(p.repintadas).toBeGreaterThan(antes);
    expect(h.ventanas).toEqual([]);
    expect(p.proveedor).toBe(0);
  });

  it("Ahora no en la oferta de al abrir la herramienta solo cierra: ninguna ventana se encadena", async () => {
    await conPiloto();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const p = puente();
    e.retomar(p);
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
    h.ventanas = [];
    (h.abrirAparato.mock.calls[0]?.[0] as Acciones).alAhoraNo?.();
    await calma();
    // Quien dijo que no, no recibe otra ventana: la tecla dice Seguir sin llave y su toque la abre.
    expect(h.ventanas).toEqual([]);
    expect(p.proveedor).toBe(0);
  });

  it("Ahora no en la oferta que abre Crear llave de acceso de Tu cuenta solo cierra, y desde la tecla sigue ofreciendo la otra forma", async () => {
    await conPiloto();
    const p = puente();
    await entrar(p);
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    h.ventanas = [];
    // Desde Tu cuenta: la persona fue a crear su llave, no a sellar de otra forma.
    const { abrirTuCuenta } = await import("./cuenta");
    const ana = { nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined };
    abrirTuCuenta({ ...ana, persona: TK, red: "mainnet", llave: false, aparato: "sirve" });
    document.querySelector<HTMLButtonElement>(".cu-crear")?.click();
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(1);
    const desdeTuCuenta = h.abrirAparato.mock.calls[0]?.[0] as Acciones;
    // La pantalla de la llave no anota el Ahora no desde Tu cuenta (#694): la tecla sigue en Crear llave de acceso.
    expect((desdeTuCuenta as { soloCerrarAlAhoraNo?: boolean }).soloCerrarAlAhoraNo).toBe(true);
    const antes = p.repintadas;
    desdeTuCuenta.alAhoraNo?.();
    await calma();
    expect(p.repintadas).toBeGreaterThan(antes);
    expect(h.ventanas).toEqual([]);
    expect(p.proveedor).toBe(0);
    // Sin lista de por medio: su Listo solo cierra, sin llevar a armar el sorteo.
    expect((desdeTuCuenta as { sinLista?: boolean }).sinLista).toBe(true);
    // Desde la tecla, Ahora no anota (la tecla pasa a Seguir sin llave) y tampoco abre otra ventana.
    tecla.hacerDeLaTecla("abrir-preparar");
    await calma();
    expect(h.abrirAparato).toHaveBeenCalledTimes(2);
    const desdeLaTecla = h.abrirAparato.mock.calls[1]?.[0] as Acciones;
    expect((desdeLaTecla as { soloCerrarAlAhoraNo?: boolean }).soloCerrarAlAhoraNo).toBeUndefined();
    expect((desdeLaTecla as { sinLista?: boolean }).sinLista).toBeUndefined();
    desdeLaTecla.alAhoraNo?.();
    await calma();
    expect(h.ventanas).toEqual([]);
    expect(p.proveedor).toBe(0);
  });

  it("Sellar de otra forma en un fallo de la oferta: desde la tecla solo repinta, y al entrar ofrece la ventana de seguir sin llave una vez (#694)", async () => {
    await conPiloto();
    const p = puente();
    await entrar(p);
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    h.ventanas = [];
    tecla.hacerDeLaTecla("abrir-preparar");
    await calma();
    (h.abrirAparato.mock.calls[0]?.[0] as Acciones).otraForma();
    await calma();
    // Desde la tecla, ninguna ventana encadenada: la tecla dice Seguir sin llave y su toque la abre.
    expect(h.ventanas).toEqual([]);
    expect(p.proveedor).toBe(0);
    // La de al entrar la ofrece, sin abrir la ventana dos veces.
    document.querySelectorAll(".in-ventana").forEach((x) => x.remove());
    h.ventanas = [];
    (h.preparar.mock.calls[0]?.[0] as Acciones).otraForma();
    await calma();
    expect(h.ventanas).toEqual(["proveedor"]);
  });

  it("con la pantalla de guardar escondida y la lista a medio armar, lo que falta se dice junto a la tecla", async () => {
    await conPiloto();
    const p = puente();
    await entrar(p);
    const acciones = h.preparar.mock.calls[0]?.[0] as Acciones & { seEstaArmando?: () => boolean; alFalloEscondida?: () => void };
    expect(acciones.seEstaArmando?.()).toBe(false);
    const ta = document.createElement("textarea");
    ta.id = "ta";
    ta.value = "Ana";
    document.body.append(ta);
    expect(acciones.seEstaArmando?.()).toBe(true);
    acciones.alFalloEscondida?.();
    expect(document.getElementById("llave-espera")?.textContent).toBe("Falta un paso para tu llave. Tocá Crear llave de acceso.");
    // Al quedar guardada, lo dice junto a la tecla y el foco se queda en la lista: un espacio no aprieta Sellar.
    ta.focus();
    acciones.alQuedarListo?.(3);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Listo. Tu llave quedó guardada.");
    expect(document.activeElement).toBe(ta);
  });

  it("el Listo ofrece sellar solo si la tecla ya sella una lista, con lo que dice la tecla", async () => {
    await conPiloto();
    const p = puente();
    await entrar(p);
    const acciones = h.preparar.mock.calls[0]?.[0] as Acciones;
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
    expect(acciones.textoDeSellar?.()).toBeNull();
    const ta = document.createElement("textarea");
    ta.id = "ta";
    ta.value = "Ana\nBeto";
    document.body.append(ta);
    delete btn.dataset.momento;
    btn.textContent = "Sellar los 2 nombres";
    expect(acciones.textoDeSellar?.()).toBe("Sellar los 2 nombres");
    btn.dataset.momento = "preparar";
    expect(acciones.textoDeSellar?.()).toBeNull();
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

  it("recién dicho Ahora no en Preparar, la ventana del proveedor no vuelve a ofrecer preparar", async () => {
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
