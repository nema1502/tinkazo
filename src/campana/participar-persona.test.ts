// @vitest-environment jsdom
/**
 * participar.html con una campaña de personas (anotarse sin billetera): lo que carga, lo que pide y lo que no. Con la sala,
 * Google y el reloj de mentira. Lo central: con una campaña de siempre, o con el sitio construido sin la entrada nueva, la
 * página es la de hoy y nunca se pide el guion de Google.
 */

import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { todoQuieto } from "../prueba-todo-quieto";
import { fetchFalso, type Llamada, type Paso } from "../sala/fetch-falso";

const CLAVE = "abcdefghijklmnopqrstuv";
const PASE = "ABCDEFGHIJKL";
const ENLACE = `?c=evento-ejemplo&s=ABCDEFGH&p=${PASE}#${CLAVE}`;
const CLIENTE = "cliente-de-prueba.apps.example.org";
const SALA = "ABCDEFGH";

const h = vi.hoisted(() => ({
  lang: "es" as "es" | "en",
  enApp: false,
  hayPollar: true,
  /** Cuántas veces se evaluó el módulo de la billetera: con una campaña de personas, ninguna. */
  billeteraCargada: 0,
  precargar: vi.fn(),
}));

vi.mock("../pagina", () => ({}));
vi.mock("../version-nueva", () => ({}));
vi.mock("./campana.css", () => ({}));
vi.mock("./vista-previa.css", () => ({}));
vi.mock("../navegador", () => ({ enNavegadorDeApp: () => h.enApp }));
vi.mock("./bandera", () => ({ campanasActivo: () => true }));
vi.mock("../stellar/wallet-pollar", () => {
  h.billeteraCargada += 1;
  return {
    ENTRADA_BLOQUEADA: "popup-blocked",
    ENTRADA_CERRADA: "popup-closed",
    ENTRADA_SIN_SESION: "popup-nosession",
    pollarWallet: { address: null, label: "Google", restore: vi.fn(async () => null), profile: vi.fn(() => null), connect: vi.fn() },
    precargarSdk: h.precargar,
  };
});
vi.mock("../stellar/pollar-config", async (importarOriginal) => ({
  ...(await importarOriginal<typeof import("../stellar/pollar-config")>()),
  hasPollarKey: () => h.hayPollar,
}));
vi.mock("../idioma", async () => {
  const { TEXTOS_CAMPANA } = await import("./textos");
  // El pie de participar.html trae el texto de Términos (data-i="navTerminos"), y el armado del sitio lo mete en los textos de
  // la página: es el que usa el enlace a los Términos junto al botón de Google.
  const DEL_PIE: Record<"es" | "en", Record<string, string>> = { es: { navTerminos: "Términos" }, en: { navTerminos: "Terms" } };
  return {
    getLang: () => h.lang,
    initialLang: () => h.lang,
    onLangChange: () => undefined,
    setLang: (lang: "es" | "en") => {
      h.lang = lang;
    },
    texto: (clave: string) => TEXTOS_CAMPANA[h.lang][clave] ?? DEL_PIE[h.lang][clave] ?? clave,
  };
});

const html = readFileSync("participar.html", "utf8");
const main = (/<header[\s\S]*<\/header>/.exec(html)?.[0] ?? "") + (/<main[\s\S]*<\/main>/.exec(html)?.[0] ?? "");
const AHORA = Date.UTC(2026, 10, 15, 18, 0);
const esperaReal = globalThis.setTimeout;

const campanaCruda = (cambios: Record<string, unknown> = {}): Record<string, unknown> => ({
  v: 1,
  evento: "evento-ejemplo",
  red: "testnet",
  estado: "abierta",
  empresa: { nombre: "Alcancía Andina", logo: null, color: "verde" },
  lugar: { es: "Hackathon", en: "Hackathon" },
  zona: "America/La_Paz",
  premios: ["400000000"],
  abre_ms: 1,
  cierra_ms: 2,
  sorteo_ms: 3,
  recibir_hasta_ms: 4,
  entrada: "google",
  pasos: [],
  bases: { es: "Bases", en: "Rules" },
  anotadas: 0,
  contrato: null,
  promo: null,
  comprobante: null,
  ...cambios,
});
const envuelta = (c: unknown): Paso => ({ estado: 200, cuerpo: { texto: JSON.stringify(c), firma: "f" } });
const estadoDeSala = (): Paso => ({
  estado: 200,
  cuerpo: { fase: "abierta", total: 37, cierraMs: AHORA + 3_600_000, pase: "vale", quitadas: {}, correo: false },
});
const yoDeSala = (anotada: boolean): Paso => ({ estado: 200, cuerpo: { fase: "abierta", total: 37, cierraMs: AHORA + 3_600_000, anotada } });
const noEsta: Paso = { estado: 404, cuerpo: { error: "no-existe" } };

/** Un token de identidad con el nombre de Ana adentro. Solo se lee el nombre: nadie lo verifica acá. */
const tokenDeAna = (): string => {
  const parte = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${parte({ alg: "RS256" })}.${parte({ name: "Ana Pérez", email: "ana@example.org", sub: "123" })}.firma`;
};

let llamadas: Llamada[] = [];
let guiones: HTMLScriptElement[] = [];
let respuestaDeGoogle: ((r: { credential?: string }) => void) | null = null;
const gis = {
  initialize: vi.fn((cfg: { callback: (r: { credential?: string }) => void }) => {
    respuestaDeGoogle = cfg.callback;
  }),
  renderButton: vi.fn((contenedor: HTMLElement) => {
    const boton = document.createElement("div");
    boton.className = "gis-falso";
    contenedor.append(boton);
  }),
};

function ponerSala(guion: Record<string, Paso[]>): void {
  const sala = fetchFalso(guion);
  llamadas = sala.llamadas;
  vi.stubGlobal("fetch", sala.f);
}

/** Intercepta el guion de Google: lo anota y, como un navegador, lo da por bajado dejando la API de Google a mano. */
function ponerGuionDeGoogle(): void {
  vi.spyOn(document.head, "append").mockImplementation((...nodos: (Node | string)[]) => {
    for (const nodo of nodos) {
      if (!(nodo instanceof HTMLScriptElement)) continue;
      guiones.push(nodo);
      queueMicrotask(() => {
        (window as unknown as { google: unknown }).google = { accounts: { id: gis } };
        nodo.dispatchEvent(new Event("load"));
      });
    }
  });
}

async function asentar(ms = 0, vueltas = 6): Promise<void> {
  for (let vuelta = 0; vuelta < vueltas; vuelta += 1) {
    await new Promise<void>((resolver) => {
      esperaReal(resolver, 3);
    });
    await todoQuieto();
    await vi.advanceTimersByTimeAsync(vuelta === 0 ? ms : 0);
  }
}

async function abrir(direccion = ENLACE): Promise<void> {
  window.history.replaceState(null, "", `/participar.html${direccion}`);
  await import("../participar");
  await asentar();
}

/**
 * Sigue dejando pasar el tiempo real de a poco hasta que se cumpla algo. Los módulos de la página se bajan con import() y en
 * una máquina cargada (la primera prueba del archivo, que los transforma en frío) tardan más de lo que dura un solo asentar.
 */
async function hasta(cumple: () => boolean, tope = 60): Promise<void> {
  for (let vuelta = 0; vuelta < tope && !cumple(); vuelta += 1) await asentar();
}

const texto = (selector: string): string | undefined => document.querySelector(selector)?.textContent ?? undefined;
const cuerpoDe = (ruta: string, n = 0): Record<string, unknown> =>
  JSON.parse(String(llamadas.filter((l) => l.ruta === ruta)[n]?.init.body ?? "{}")) as Record<string, unknown>;

const PERSONA = envuelta(campanaCruda({ identidad: "persona" }));

/** Google entrega la identidad y la persona toca Acepto y me anoto en Hola. */
async function entrarYAceptar(token = tokenDeAna()): Promise<void> {
  respuestaDeGoogle?.({ credential: token });
  await asentar();
  document.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion .primary")?.click();
  await asentar();
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  vi.stubGlobal("crypto", webcrypto);
  vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "1");
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", CLIENTE);
  document.body.innerHTML = main;
  h.lang = "es";
  h.enApp = false;
  h.hayPollar = true;
  h.billeteraCargada = 0;
  h.precargar.mockReset();
  gis.initialize.mockClear();
  gis.renderButton.mockClear();
  respuestaDeGoogle = null;
  guiones = [];
  delete (window as unknown as { google?: unknown }).google;
  localStorage.clear();
  sessionStorage.clear();
  ponerGuionDeGoogle();
  ponerSala({
    campana: [PERSONA],
    estado: [estadoDeSala()],
    yo: [yoDeSala(false)],
    alta: [{ estado: 201, cuerpo: { anotada: true } }],
    resultado: [noEsta],
  });
});

afterEach(async () => {
  // Lo que la página baja con import() y termina tarde corre acá, con la página y el reloj falso todavía puestos.
  await vi.dynamicImportSettled();
  vi.restoreAllMocks();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

describe("participar.html: una campaña de personas", () => {
  it("baja el guion oficial de Google, arma el botón con el cliente del sitio y no toca la billetera", async () => {
    await abrir();
    await hasta(() => guiones.length > 0 && gis.renderButton.mock.calls.length > 0);
    expect(guiones.map((g) => g.src)).toEqual(["https://accounts.google.com/gsi/client"]);
    expect(gis.initialize).toHaveBeenCalledTimes(1);
    expect(gis.initialize.mock.calls[0]?.[0]).toMatchObject({ client_id: CLIENTE, auto_select: false });
    expect(gis.renderButton).toHaveBeenCalledTimes(1);
    expect(document.querySelector("#cmp-saber .cmp-google .gis-falso")).not.toBeNull();
    expect(h.billeteraCargada).toBe(0);
    expect(h.precargar).not.toHaveBeenCalled();
    expect(texto("h1")).toBe("Sorteo de Alcancía Andina");
  });

  it("al entrar con Google manda el token a la sala y queda adentro, sin cuenta en ningún lado", async () => {
    await abrir();
    const token = tokenDeAna();
    await entrarYAceptar(token);
    const alta = cuerpoDe("alta");
    expect(alta.google).toBe(token);
    expect(alta).not.toHaveProperty("token");
    expect(alta).not.toHaveProperty("cuenta");
    expect(alta.p).toBe(PASE);
    expect(texto("#cmp-adentro h1")).toBe("Ya estás adentro");
    expect(h.billeteraCargada).toBe(0);
    const recuerdo = JSON.parse(localStorage.getItem(`tinkazo.campana.${SALA}`) ?? "{}") as Record<string, unknown>;
    expect(recuerdo.cuenta).toBe("persona");
    // Del token no queda nada en el navegador.
    const guardado = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
    expect(guardado).not.toContain(token);
    expect(guardado).not.toContain("ana@example.org");
  });

  it("al bajar el guion de Google la página no dice de dónde viene y la dirección queda entera", async () => {
    await abrir();
    expect(guiones).toHaveLength(1);
    expect(document.head.querySelector('meta[name="referrer"]')?.getAttribute("content")).toBe("no-referrer");
    // Copiar la dirección, abrirla en otro navegador o recargar sigue abriendo la misma campaña.
    expect(location.href).toBe(`${location.origin}/participar.html${ENLACE}`);
    expect(location.search).toContain("s=");
    expect(location.hash).not.toBe("");
    vi.resetModules();
    document.body.innerHTML = main;
    guiones = [];
    gis.renderButton.mockClear();
    await import("../participar");
    await asentar();
    expect(gis.renderButton).toHaveBeenCalledTimes(1);
    expect(llamadas.filter((l) => l.ruta === "campana")).toHaveLength(2);
  });

  it("al entrar con Google no anota todavía: Hola muestra el nombre y los pedidos de la empresa", async () => {
    ponerSala({
      campana: [envuelta(campanaCruda({
        identidad: "persona",
        pasos: [
          { tipo: "instagram", url: "https://www.instagram.com/alcancia", texto: { es: "", en: "" } },
          { tipo: "texto", url: null, texto: { es: "Dejá tu nombre en el stand", en: "Leave your name at the booth" } },
        ],
      }))],
      estado: [estadoDeSala()],
      yo: [yoDeSala(false)],
      alta: [{ estado: 201, cuerpo: { anotada: true } }],
      resultado: [noEsta],
    });
    await abrir();
    respuestaDeGoogle?.({ credential: tokenDeAna() });
    await asentar();
    expect(llamadas.some((l) => l.ruta === "alta")).toBe(false);
    expect(texto("#cmp-hola h1")).toBe("Hola, Ana P.");
    expect(texto("#cmp-hola .cmp-der h2")).toBe("Lo que pide Alcancía Andina");
    expect(document.querySelectorAll("#cmp-hola .cmp-paso")).toHaveLength(2);
    expect(texto("#cmp-hola .cmp-otra-cuenta")).toBe("No soy Ana P.");
    document.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion .primary")?.click();
    await asentar();
    expect(llamadas.filter((l) => l.ruta === "alta")).toHaveLength(1);
  });

  it("el nombre cifrado del alta es el del perfil y no sale en claro", async () => {
    await abrir();
    await entrarYAceptar();
    const cuerpo = String(llamadas.find((l) => l.ruta === "alta")?.init.body ?? "");
    // El nombre suelto, como estaría sin cifrar: tres letras pegadas a otras aparecen cada tanto en lo cifrado, que sale al azar.
    expect(cuerpo).not.toMatch(/(^|["\s])Ana($|["\s])/);
    expect(cuerpo).not.toContain(CLAVE);
  });

  it("al recargar ya anotada se reconoce por la llave del celular: ni guion de Google ni billetera", async () => {
    await abrir();
    await entrarYAceptar();
    const llaveDelAlta = cuerpoDe("alta").llave;
    // La página se vuelve a abrir: el navegador conserva su memoria, la sala dice que está anotada.
    vi.resetModules();
    guiones = [];
    gis.initialize.mockClear();
    document.body.innerHTML = main;
    ponerSala({ campana: [PERSONA], estado: [estadoDeSala()], yo: [yoDeSala(true)], resultado: [noEsta] });
    await abrir();
    expect(guiones).toHaveLength(0);
    expect(gis.initialize).not.toHaveBeenCalled();
    expect(texto("#cmp-adentro h1")).toBe("Ya estabas en la lista");
    const yo = cuerpoDe("yo");
    expect(yo).toEqual({ llave: llaveDelAlta });
    expect(h.billeteraCargada).toBe(0);
  });

  it("la consulta propia va con la llave sola, sin cuenta", async () => {
    await abrir();
    await entrarYAceptar();
    await asentar(20_000);
    for (const n of llamadas.filter((l) => l.ruta === "yo").keys()) {
      expect(Object.keys(cuerpoDe("yo", n))).toEqual(["llave"]);
    }
  });

  it("con Google que no entrega nada lo dice y deja probar de nuevo", async () => {
    await abrir();
    respuestaDeGoogle?.({});
    await asentar();
    expect(texto("#cmp-saber .cmp-error")).toBe("No pudimos entrar con Google. Probá de nuevo en un momento.");
    expect(texto("#cmp-saber .cmp-google button.primary")).toBe("Probar de nuevo");
    expect(llamadas.some((l) => l.ruta === "alta")).toBe(false);
  });

  it("sin el guion de Google (bloqueado o sin red) lo dice sin romperse", async () => {
    vi.restoreAllMocks();
    vi.spyOn(document.head, "append").mockImplementation((...nodos: (Node | string)[]) => {
      for (const nodo of nodos) if (nodo instanceof HTMLScriptElement) queueMicrotask(() => nodo.dispatchEvent(new Event("error")));
    });
    await abrir();
    expect(texto("#cmp-saber .cmp-error")).toBe("No pudimos entrar con Google. Probá de nuevo en un momento.");
    expect(texto("#cmp-saber .cmp-google button.primary")).toBe("Probar de nuevo");
  });

  it.each([
    ["un error de la sala", { estado: 500, texto: "caído" } as Paso, false],
    ["una campaña que no servía", envuelta({ v: 1 }), true],
  ])("al probar de nuevo después de %s, si lo de personas no baja lo dice y se puede probar otra vez", async (_que, primera, fijo) => {
    let baja = false;
    vi.doMock("./conectar-persona", async (deVerdad) => {
      if (!baja) throw new Error("no bajó");
      return await deVerdad();
    });
    // Lo que no cambia pidiéndolo de nuevo recarga la página una vez: acá ya se recargó.
    if (fijo) sessionStorage.setItem("tinkazo-recarga", SALA);
    const veces = fijo ? 1 : 2;
    ponerSala({ campana: [...Array.from({ length: veces }, () => primera), PERSONA], estado: [estadoDeSala()], yo: [yoDeSala(false)] });
    const boton = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("#cmp-estado button");
    try {
      await abrir();
      await asentar(3_100);
      await hasta(() => boton() !== null);
      boton()?.click();
      await hasta(() => boton() === null);
      await asentar(3_100);
      await hasta(() => boton() !== null);
      expect(texto("#cmp-estado")).toContain("No hay conexión");
      expect(boton()?.textContent).toBe("Probar de nuevo");
    } finally {
      baja = true;
      vi.doUnmock("./conectar-persona");
    }
  });

  it("en el navegador de una aplicación pide abrir el enlace en otro navegador y no baja el guion de Google", async () => {
    h.enApp = true;
    await abrir();
    expect(texto("#cmp-saber .cmp-en-app")).toBe("Para entrar con Google, abrí este enlace en Chrome o Safari.");
    expect(guiones).toHaveLength(0);
  });

  it("la sala que ya no existe y un recuerdo de que ganó dicen Ganaste, el premio y que hable con quien organiza", async () => {
    ponerSala({ campana: [noEsta] });
    localStorage.setItem(
      `tinkazo.campana.${SALA}`,
      JSON.stringify({ cuenta: "persona", fase: "sorteada", resultado: "gano", comprobante: null, guardado: AHORA, premio: "Auriculares de Alcancía Andina" }),
    );
    await abrir();
    expect(texto("#cmp-estado h1")).toBe("Ganaste");
    const apoyo = [...document.querySelectorAll("#cmp-estado .cmp-apoyo")].map((p) => p.textContent);
    expect(apoyo).toEqual(["Auriculares de Alcancía Andina", "Este sorteo ya terminó. Si tu premio no te llegó, hablá con quien organiza."]);
    // Desde el celular no se recibe nada: no hay ningún botón.
    expect(document.querySelector("#cmp-estado .primary")).toBeNull();
    expect(guiones).toHaveLength(0);
  });

  it("un recuerdo con los datos del premio lo arma en el idioma de quien mira, también en inglés", async () => {
    ponerSala({ campana: [noEsta] });
    localStorage.setItem(
      `tinkazo.campana.${SALA}`,
      JSON.stringify({
        cuenta: "persona",
        fase: "sorteada",
        resultado: "gano",
        comprobante: null,
        guardado: AHORA,
        premio: "Auriculares de Alcancía Andina",
        premioDatos: { empresa: "Alcancía Andina", premioEnMano: { es: "Auriculares", en: "Headphones" } },
      }),
    );
    h.lang = "en";
    await abrir();
    expect(texto("#cmp-estado h1")).toBe("You won");
    const apoyo = [...document.querySelectorAll("#cmp-estado .cmp-apoyo")].map((p) => p.textContent);
    expect(apoyo).toEqual(["Headphones from Alcancía Andina", "This draw is over. If you did not get your prize, talk to the organizer."]);
  });

  it("un recuerdo con los datos del premio mal formados cae al texto ya escrito y sigue diciendo Ganaste", async () => {
    ponerSala({ campana: [noEsta] });
    localStorage.setItem(
      `tinkazo.campana.${SALA}`,
      JSON.stringify({
        cuenta: "persona",
        fase: "sorteada",
        resultado: "gano",
        comprobante: null,
        guardado: AHORA,
        premio: "Auriculares de Alcancía Andina",
        premioDatos: { empresa: "Alcancía Andina", premioEnMano: { es: "Auriculares" } },
      }),
    );
    h.lang = "en";
    await abrir();
    expect(texto("#cmp-estado h1")).toBe("You won");
    const apoyo = [...document.querySelectorAll("#cmp-estado .cmp-apoyo")].map((p) => p.textContent);
    expect(apoyo[0]).toBe("Auriculares de Alcancía Andina");
  });

  it("con un recuerdo de antes, sin el premio, dice igual Ganaste y con quién hablar, y lleva al comprobante si lo recuerda", async () => {
    ponerSala({ campana: [noEsta] });
    localStorage.setItem(
      `tinkazo.campana.${SALA}`,
      JSON.stringify({ cuenta: "persona", fase: "sorteada", resultado: "gano", comprobante: "/verificar.html?x=1", guardado: AHORA }),
    );
    await abrir();
    expect(texto("#cmp-estado h1")).toBe("Ganaste");
    expect([...document.querySelectorAll("#cmp-estado .cmp-apoyo")].map((p) => p.textContent)).toEqual([
      "Este sorteo ya terminó. Si tu premio no te llegó, hablá con quien organiza.",
    ]);
    const enlace = document.querySelector<HTMLAnchorElement>("#cmp-estado a.primary");
    expect(enlace?.textContent).toBe("Ver cómo se eligió");
    expect(enlace?.getAttribute("href")).toBe("/verificar.html?x=1");
  });

  it("la sala que ya no existe y un recuerdo de que no ganó dicen que terminó, sin Ganaste", async () => {
    ponerSala({ campana: [noEsta] });
    localStorage.setItem(
      `tinkazo.campana.${SALA}`,
      JSON.stringify({ cuenta: "persona", fase: "sorteada", resultado: "otra", comprobante: null, guardado: AHORA, premio: "Auriculares de Alcancía Andina" }),
    );
    await abrir();
    expect(texto("#cmp-estado .cmp-grande")).toBe("Este sorteo ya terminó");
    expect(texto("#cmp-estado")).not.toContain("Ganaste");
    expect(document.getElementById("cmp-volver")).toBeNull();
  });

  it("con la sala borrada, en un celular donde alguien volvió a entrar no se lee su premio y se la puede sacar", async () => {
    for (const [resultado, idioma, dice] of [
      ["gano", "es", "Este sorteo ya terminó. Si tu premio no te llegó, hablá con quien organiza."],
      ["gano", "en", "This draw is over. If you did not get your prize, talk to the organizer."],
      [null, "es", "Este sorteo ya terminó. Si tu premio no te llegó, hablá con quien organiza."],
    ] as const) {
      vi.resetModules();
      document.body.innerHTML = main;
      document.getElementById("cmp-volver")?.remove();
      h.lang = idioma;
      ponerSala({ campana: [noEsta] });
      localStorage.setItem("tinkazo.equipo.llaves", JSON.stringify([[SALA, "la-de-quien-volvio"]]));
      localStorage.setItem(`tinkazo.volvio.${SALA}`, "la-de-este-celular");
      localStorage.setItem(`tinkazo.volvio.${SALA}.cuenta`, "1");
      localStorage.setItem("tinkazo.premio-pase", "el-suyo");
      if (resultado) {
        localStorage.setItem(
          `tinkazo.campana.${SALA}`,
          JSON.stringify({ cuenta: "persona", fase: "sorteada", resultado, comprobante: null, guardado: AHORA, premio: "5 dólares digitales de Alcancía Andina" }),
        );
      }
      await abrir();
      await hasta(() => document.getElementById("cmp-volver") !== null);
      expect(texto("#cmp-estado .cmp-grande")).toBe(dice);
      expect(document.body.textContent).not.toMatch(/Ganaste|You won|5 dólares/u);
      const boton = (que: string): void => [...document.querySelectorAll<HTMLButtonElement>("#cmp-volver button")].find((b) => b.textContent === que)?.click();
      boton(idioma === "es" ? "Sacar a quien entró en este celular" : "Remove whoever signed in on this phone");
      boton(idioma === "es" ? "Sí, sacar" : "Yes, remove");
      await hasta(() => localStorage.getItem("tinkazo.premio-pase") === null);
      expect(localStorage.getItem("tinkazo.premio-pase")).toBeNull();
      expect(JSON.parse(localStorage.getItem("tinkazo.equipo.llaves") ?? "")).toEqual([[SALA, "la-de-este-celular"]]);
      expect(localStorage.getItem(`tinkazo.campana.${SALA}`)).toBeNull();
    }
  });

  it("con la sala borrada, a quien ya se había sacado sin conexión se le termina de cerrar la cuenta, y la pantalla es la de siempre", async () => {
    ponerSala({ campana: [noEsta] });
    localStorage.setItem(`tinkazo.volvio.${SALA}`, "nadie");
    localStorage.setItem(`tinkazo.volvio.${SALA}.cuenta`, "1");
    localStorage.setItem("tinkazo.premio-pase", "el-suyo");
    await abrir();
    await hasta(() => localStorage.getItem("tinkazo.premio-pase") === null);
    expect(localStorage.getItem("tinkazo.premio-pase")).toBeNull();
    expect(texto("#cmp-estado")).not.toContain("Este sorteo ya terminó");
    expect(document.getElementById("cmp-volver")).toBeNull();
  });
});

describe("participar.html: el perfil de quien se anota, con la página abierta", () => {
  // La nota del perfil, con el enlace a los Términos que le suma la conexión de personas al final.
  const CON_PERFIL =
    "Con Google confirmamos que sos vos. Guardamos tu correo, tu nombre y tu foto hasta que pidas borrarlos, para saber quiénes " +
    "usan Tinkazo y escribirte por tus sorteos o novedades. Términos";
  const DE_SIEMPRE = "Con Google confirmamos que sos vos. No te creamos ninguna cuenta.";
  const estadoConPerfil = (): Paso => ({
    estado: 200,
    cuerpo: { fase: "abierta", total: 37, cierraMs: AHORA + 3_600_000, pase: "vale", quitadas: {}, correo: false, perfil: true },
  });
  const nota = (): string | undefined => texto("#cmp-saber .cmp-accion > .cmp-apoyo");
  /** La persona toca el último botón de Google armado: el botón avisa del toque antes de abrir la ventana de Google. */
  const tocarElBoton = (): void => {
    const opciones = (gis.renderButton.mock.calls.at(-1) as unknown[] | undefined)?.[1] as { click_listener?: () => void } | undefined;
    expect(typeof opciones?.click_listener).toBe("function");
    opciones?.click_listener?.();
  };
  const conLaSala = (estados: Paso[]): void =>
    ponerSala({ campana: [PERSONA], estado: estados, yo: [yoDeSala(false)], alta: [{ estado: 201, cuerpo: { anotada: true } }], resultado: [noEsta] });

  beforeEach(() => {
    vi.stubEnv("VITE_GUARDAR_PERFIL", "1");
  });

  it("con la pantalla de entrar a la vista, la nota sigue a la sala en la consulta siguiente y el botón de Google vuelve", async () => {
    conLaSala([estadoConPerfil(), estadoDeSala()]);
    await abrir();
    await hasta(() => gis.renderButton.mock.calls.length > 0);
    expect(nota()).toBe(CON_PERFIL);
    expect(document.querySelector("#cmp-saber .cmp-accion > .cmp-apoyo a")?.getAttribute("href")).toBe("/terminos.html?lang=es#campana-google");
    await asentar(40_000);
    await hasta(() => nota() === DE_SIEMPRE);
    expect(nota()).toBe(DE_SIEMPRE);
    // La nota de siempre no lleva el enlace.
    expect(document.querySelector("#cmp-saber .cmp-accion > .cmp-apoyo a")).toBeNull();
    await hasta(() => document.querySelector("#cmp-saber .cmp-google .gis-falso") !== null);
    expect(document.querySelector("#cmp-saber .cmp-google .gis-falso")).not.toBeNull();
  });

  it("en inglés el enlace a los Términos lleva el idioma de la pantalla", async () => {
    h.lang = "en";
    conLaSala([estadoConPerfil()]);
    await abrir();
    await hasta(() => gis.renderButton.mock.calls.length > 0);
    const enlace = document.querySelector("#cmp-saber .cmp-accion > .cmp-apoyo a");
    expect(enlace?.textContent).toBe("Terms");
    expect(enlace?.getAttribute("href")).toBe("/terminos.html?lang=en#campana-google");
  });

  it("el alta lleva el permiso cuando la persona tocó el botón con la nota del perfil a la vista", async () => {
    conLaSala([estadoConPerfil()]);
    await abrir();
    await hasta(() => gis.renderButton.mock.calls.length > 0);
    tocarElBoton();
    await entrarYAceptar();
    expect(cuerpoDe("alta").perfil).toBe(true);
  });

  it("tocó con la nota de siempre y la sala empezó a guardar mientras Google contestaba: el alta no lleva el permiso", async () => {
    conLaSala([estadoDeSala(), estadoConPerfil()]);
    await abrir();
    await hasta(() => gis.renderButton.mock.calls.length > 0);
    expect(nota()).toBe(DE_SIEMPRE);
    tocarElBoton();
    // Con la ventana de Google abierta llega la consulta siguiente: la sala ya guarda y la pantalla se pinta de nuevo.
    await asentar(40_000);
    await hasta(() => nota() === CON_PERFIL);
    await entrarYAceptar();
    expect(llamadas.some((l) => l.ruta === "alta")).toBe(true);
    expect(cuerpoDe("alta")).not.toHaveProperty("perfil");
  });
});

describe("participar.html: una campaña de personas en un sitio sin la entrada nueva", () => {
  it("con el interruptor apagado dice que todavía no se puede abrir, sin guion de Google ni más pedidos que la campaña", async () => {
    vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "");
    await abrir();
    expect(texto("#cmp-estado .cmp-grande")).toBe("Este sorteo todavía no se puede abrir desde acá. Avisale a quien atiende el stand.");
    expect(guiones).toHaveLength(0);
    expect(llamadas.map((l) => l.ruta)).toEqual(["campana"]);
    expect(h.billeteraCargada).toBe(0);
  });

  it("con el interruptor en otro valor que 1 también queda apagado", async () => {
    vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "true");
    await abrir();
    expect(texto("#cmp-estado")).toContain("todavía no se puede abrir");
    expect(guiones).toHaveLength(0);
  });

  it("con el interruptor en 1 pero sin identificador de cliente de Google tampoco abre", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    await abrir();
    expect(texto("#cmp-estado")).toContain("todavía no se puede abrir");
    expect(guiones).toHaveLength(0);
  });

  it("el aviso se traduce al inglés", async () => {
    vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "");
    h.lang = "en";
    await abrir();
    expect(texto("#cmp-estado .cmp-grande")).toBe("This draw can't be opened from here yet. Let the people at the booth know.");
  });
});

describe("participar.html: una campaña de siempre no cambia", () => {
  beforeEach(() => {
    ponerSala({ campana: [envuelta(campanaCruda())], estado: [estadoDeSala()], yo: [yoDeSala(false)], resultado: [noEsta] });
  });

  it("con las banderas nuevas prendidas no pide el guion de Google y ofrece el Entrar de siempre", async () => {
    await abrir();
    expect(guiones).toHaveLength(0);
    expect(gis.initialize).not.toHaveBeenCalled();
    expect(document.querySelector(".cmp-google")).toBeNull();
    expect(texto("#cmp-saber button.primary")).toBe("Entrar con Google");
    expect(texto("#cmp-saber .cmp-apoyo")).toBe("Te creamos una cuenta de Tinkazo.");
    // La billetera se precarga como hoy.
    expect(h.precargar).toHaveBeenCalledTimes(1);
  });

  it("con las banderas apagadas es lo mismo", async () => {
    vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "");
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    await abrir();
    expect(guiones).toHaveLength(0);
    expect(texto("#cmp-saber button.primary")).toBe("Entrar con Google");
    expect(h.precargar).toHaveBeenCalledTimes(1);
  });

  it("una campaña que dice cuenta en su identidad es la de siempre", async () => {
    ponerSala({ campana: [envuelta(campanaCruda({ identidad: "cuenta" }))], estado: [estadoDeSala()], yo: [yoDeSala(false)] });
    await abrir();
    expect(guiones).toHaveLength(0);
    expect(texto("#cmp-saber button.primary")).toBe("Entrar con Google");
  });

  it.each(["otra", null])("un campo de identidad que no es persona (%s) se ignora: es la campaña de siempre", async (valor) => {
    ponerSala({ campana: [envuelta(campanaCruda({ identidad: valor }))], estado: [estadoDeSala()], yo: [yoDeSala(false)] });
    await abrir();
    expect(guiones).toHaveLength(0);
    expect(texto("#cmp-saber button.primary")).toBe("Entrar con Google");
  });
});
