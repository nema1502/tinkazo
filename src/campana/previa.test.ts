// @vitest-environment jsdom
/** Pruebas de las pantallas públicas con el marcado real de participar.html. */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLang, initialLang, setLang, texto, usarTextos } from "../idioma";
import type { BotonDeGoogle, DepsDelCelular, EstadoPublico, FallaDeEntrada } from "./celular";
import { fetchFalso } from "../sala/fetch-falso";
import { depsDePersona } from "./conectar-persona";
import { depsDeDemostracion } from "./demostracion";
import { campanaDeEjemplo } from "./ejemplo";
import { pintarEstadoDeCarga, pintarLaCampana, pintarReglas, sustituir, type EstadoDeCarga } from "./previa";
import { TEXTOS_CAMPANA } from "./textos";
import { TEXTOS_DEL_PERFIL, terminosDelPerfil } from "./textos-perfil";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";

/** Abrir en el navegador, con un navegador de una app de Android de mentira: anota a dónde fue y contesta lo que se le pide. */
const afuera = vi.hoisted(() => ({ idas: [] as string[], copias: [] as string[], salio: true, copia: true }));
vi.mock("../ui/abrir-afuera", async (orig) => ({
  ...(await orig<typeof import("../ui/abrir-afuera")>()),
  entornoDelNavegador: () => ({
    ua: "Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android",
    ir: (enlace: string) => void afuera.idas.push(enlace),
    copiar: async (texto: string) => {
      afuera.copias.push(texto);
      return afuera.copia;
    },
    seFue: async () => afuera.salio,
  }),
}));
const ENLACE = "https://tinkazo.app/participar.html?c=feria-23&s=AbCd1234&p=pase_123-abc#clave_de_22_letras_ab";

const html = readFileSync("participar.html", "utf8");
const main = /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? "";
const AHORA = Date.UTC(2026, 10, 15, 18, 0);
usarTextos(TEXTOS_CAMPANA);

async function asentar(): Promise<void> {
  for (let vuelta = 0; vuelta < 10; vuelta += 1) await Promise.resolve();
}

function preparar(cambios: Partial<DepsDelCelular> = {}): {
  raiz: HTMLElement;
  deps: DepsDelCelular;
  publico: EstadoPublico;
} {
  document.body.innerHTML = main;
  setLang("es");
  const raiz = document.querySelector<HTMLElement>(".cmp") as HTMLElement;
  const campana = campanaDeEjemplo(AHORA);
  const base = {
    tx: texto,
    idioma: getLang,
    enApp: false,
    ahora: () => AHORA,
    cada: () => () => undefined,
    visible: () => true,
    alVolver: () => () => undefined,
    vibrar: () => undefined,
    movimientoReducido: () => false,
  };
  const deps = { ...depsDeDemostracion(base, campana, null), ...cambios };
  const publico: EstadoPublico = {
    fase: "abierta",
    total: 37,
    cierraMs: campana.cierraMs,
    pase: "vale",
  };
  return { raiz, deps, publico };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  afuera.idas.length = 0;
  afuera.copias.length = 0;
  afuera.salio = true;
  afuera.copia = true;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("la campaña abierta", () => {
  it("muestra título, premio, contador, cierre y una sola acción principal", () => {
    const { raiz, deps, publico } = preparar();
    pintarLaCampana(raiz, deps, publico, () => undefined);
    expect(raiz.querySelector("h1")?.textContent).toBe("Sorteo de Alcancía Andina");
    expect(raiz.querySelector(".cmp-premio-etiqueta")?.textContent).toBe("Premio");
    expect(raiz.querySelector(".cmp-premio-texto")?.textContent).toBe("40 dólares digitales");
    expect(raiz.querySelector(".cmp-contador")?.textContent).toBe("37 personas ya se anotaron");
    expect(raiz.querySelector(".cmp-contador > .cmp-cifra")?.textContent).toBe("37");
    expect(raiz.querySelector(".cmp-cierre")?.textContent).toContain("Cierra a las 17:00");
    expect(raiz.querySelectorAll("#cmp-saber .primary")).toHaveLength(1);
    expect(raiz.querySelector("#cmp-saber .primary")?.textContent).toBe("Entrar con Google");
    expect(raiz.querySelector(".cmp-contador")?.getAttribute("aria-live")).toBeNull();
  });

  it("dice que participar es gratis como rótulo del bloque del premio y no como una caja que parece botón", () => {
    const { raiz, deps, publico } = preparar();
    pintarLaCampana(raiz, deps, publico, () => undefined);
    const premio = raiz.querySelector(".cmp-premio") as HTMLElement;
    expect(premio.lastElementChild?.textContent).toBe("Participar es gratis");
    expect(premio.lastElementChild?.classList.contains("cmp-premio-etiqueta")).toBe(true);
    expect(raiz.querySelector(".cmp-gratis")).toBeNull();
    expect(raiz.querySelector(".cmp-der")?.textContent).not.toContain("Participar es gratis");
    expect(raiz.querySelector(".cmp-accion .cmp-apoyo")?.textContent).toBe("Te creamos una cuenta de Tinkazo.");
  });

  it("con varios premios el texto ya dice cuántos son, sin repetirlo, y achica la letra del premio largo", () => {
    const { raiz, deps, publico } = preparar();
    const campana = { ...deps.campana, premios: [400000000n, 400000000n, 400000000n] };
    pintarLaCampana(raiz, { ...deps, campana }, publico, () => undefined);
    expect(raiz.querySelector(".cmp-premio-texto")?.textContent).toBe("3 premios de 40 dólares digitales");
    expect(raiz.querySelector("#cmp-saber")?.textContent).not.toMatch(/Ganan 3/u);
    expect(raiz.querySelector(".cmp-premio-texto")?.classList.contains("cmp-largo")).toBe(true);
    pintarLaCampana(raiz, deps, publico, () => undefined);
    expect(raiz.querySelector(".cmp-premio-texto")?.classList.contains("cmp-largo")).toBe(false);
  });

  it("deja el bloque del premio a la izquierda y los datos, las reglas y la acción en orden", () => {
    const { raiz, deps, publico } = preparar();
    pintarLaCampana(raiz, deps, publico, () => undefined);
    const seccion = raiz.querySelector("#cmp-saber") as HTMLElement;
    const hijos = [...seccion.children].map((hijo) => hijo.className);
    expect(hijos).toEqual(["cmp-izq", "cmp-der", "cmp-reglas", "cmp-accion"]);
    expect(raiz.querySelector(".cmp-accion")?.lastElementChild?.classList.contains("primary")).toBe(true);
  });

  it("con correo prendido, lo plegado de las reglas dice que avisan por correo", () => {
    const { raiz, deps, publico } = preparar();
    pintarLaCampana(raiz, deps, { ...publico, correo: true }, () => undefined);
    expect(raiz.querySelector(".cmp-reglas")?.textContent).toContain("Si ganás, te avisamos por correo.");
  });

  it("con correo prendido y la interfaz en inglés, la línea sale en inglés", () => {
    const { raiz, deps, publico } = preparar();
    setLang("en");
    pintarLaCampana(raiz, deps, { ...publico, correo: true }, () => undefined);
    expect(raiz.querySelector(".cmp-reglas")?.textContent).toContain("If you win, we email you.");
  });

  it("con correo apagado, la línea del correo no aparece", () => {
    const { raiz, deps, publico } = preparar();
    pintarLaCampana(raiz, deps, { ...publico, correo: false }, () => undefined);
    expect(raiz.querySelector(".cmp-reglas")?.textContent).not.toContain("por correo");
  });

  it("con una sala vieja que no manda el campo, la línea del correo no aparece", () => {
    const { raiz, deps, publico } = preparar();
    pintarLaCampana(raiz, deps, publico, () => undefined);
    expect(raiz.querySelector(".cmp-reglas")?.textContent).not.toContain("por correo");
  });

  it("la hora de cierre y el contador de al lado terminan igual, sin punto", () => {
    const { raiz, deps, publico } = preparar();
    pintarLaCampana(raiz, deps, publico, () => undefined);
    expect(raiz.querySelector(".cmp-cierre")?.textContent?.endsWith(".")).toBe(false);
    expect(raiz.querySelector(".cmp-contador")?.textContent?.endsWith(".")).toBe(false);
  });

  it("usa singular y la invitación cuando todavía no hay nadie", () => {
    const { raiz, deps, publico } = preparar();
    pintarLaCampana(raiz, deps, { ...publico, total: 0 }, () => undefined);
    expect(raiz.querySelector(".cmp-contador")?.textContent).toBe("Sé la primera persona en anotarte");
    pintarLaCampana(raiz, deps, { ...publico, total: 1 }, () => undefined);
    expect(raiz.querySelector(".cmp-contador")?.textContent).toBe("1 persona ya se anotó");
    expect(raiz.querySelector(".cmp-contador > .cmp-cifra")?.textContent).toBe("1");
    expect(raiz.querySelector(".cmp-contador")?.classList.contains("sube")).toBe(true);
    vi.advanceTimersByTime(400);
    expect(raiz.querySelector(".cmp-contador")?.classList.contains("sube")).toBe(false);
  });

  it("en una app la acción principal es Abrir en el navegador, con su icono, en vez de la entrada", async () => {
    const { raiz, deps, publico } = preparar({ enApp: true, enlace: () => ENLACE });
    pintarLaCampana(raiz, deps, publico, () => undefined);
    expect(raiz.querySelector(".cmp-en-app")?.textContent).toContain("abrí este enlace");
    expect(raiz.querySelectorAll(".primary")).toHaveLength(1);
    expect(raiz.querySelector(".primary")?.textContent).toBe("Abrir en el navegador");
    expect(raiz.querySelector("#cmp-saber")?.textContent).not.toContain("Entrar con Google");
    // El ayudante baja aparte: cuando llega, el botón lleva su icono y sigue diciendo lo mismo.
    await vi.waitFor(() => expect(raiz.querySelector(".primary svg")?.getAttribute("aria-hidden")).toBe("true"));
    expect(raiz.querySelector(".primary")?.textContent).toBe("Abrir en el navegador");
    raiz.querySelector<HTMLButtonElement>(".primary")?.click();
    expect(afuera.idas).toEqual([`intent://tinkazo.app/participar.html?c=feria-23&s=AbCd1234&p=pase_123-abc#clave_de_22_letras_ab#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(ENLACE)};end`]);
    expect(afuera.copias).toEqual([]);
  });

  it("si el navegador no se abrió, el botón copia el enlace, y si no copia lo deja en un solo campo de solo lectura", async () => {
    afuera.salio = false;
    afuera.copia = false;
    const { raiz, deps, publico } = preparar({ enApp: true, enlace: () => ENLACE });
    pintarLaCampana(raiz, deps, publico, () => undefined);
    await vi.waitFor(() => expect(raiz.querySelector(".primary svg")).not.toBeNull());
    const boton = raiz.querySelector<HTMLButtonElement>(".primary");
    boton?.click();
    await vi.waitFor(() => expect(boton?.textContent).toBe("Copiar el enlace"));
    expect(raiz.querySelector(".cmp-en-app")?.textContent).toBe(TEXTOS_CAMPANA.es.cpNoSeAbrio);
    boton?.click();
    await asentar();
    boton?.click();
    await asentar();
    expect(afuera.copias).toEqual([ENLACE, ENLACE]);
    expect(raiz.querySelector(".cmp-en-app")?.textContent).toBe(TEXTOS_CAMPANA.es.cpNoSeCopio);
    const campos = raiz.querySelectorAll<HTMLInputElement>("input[data-abrir-enlace]");
    expect(campos).toHaveLength(1);
    expect(campos[0]?.readOnly).toBe(true);
    expect(campos[0]?.value).toBe(ENLACE);
    // El campo se llama por lo que es, no por una acción.
    expect(campos[0]?.getAttribute("aria-label")).toBe(TEXTOS_CAMPANA.es.cpEnlace);
    expect(afuera.idas).toHaveLength(1);
  });

  it("si el navegador no se abrió y el enlace se copió, la línea dice dónde pegarlo", async () => {
    afuera.salio = false;
    const { raiz, deps, publico } = preparar({ enApp: true, enlace: () => ENLACE });
    pintarLaCampana(raiz, deps, publico, () => undefined);
    await vi.waitFor(() => expect(raiz.querySelector(".primary svg")).not.toBeNull());
    const boton = raiz.querySelector<HTMLButtonElement>(".primary");
    boton?.click();
    await vi.waitFor(() => expect(boton?.textContent).toBe("Copiar el enlace"));
    boton?.click();
    await asentar();
    expect(afuera.copias).toEqual([ENLACE]);
    expect(raiz.querySelector(".cmp-en-app")?.textContent).toBe(TEXTOS_CAMPANA.es.cpCopiadoAfuera);
    expect(TEXTOS_CAMPANA.es.cpCopiadoAfuera).toContain("Chrome o Safari");
    expect(TEXTOS_CAMPANA.en.cpCopiadoAfuera).toContain("Chrome or Safari");
  });

  it("fuera de una app no baja ni muestra Abrir en el navegador", () => {
    const { raiz, deps, publico } = preparar({ enlace: () => ENLACE });
    pintarLaCampana(raiz, deps, publico, () => undefined);
    expect(raiz.textContent).not.toContain("Abrir en el navegador");
    expect(raiz.querySelector(".cmp-en-app")).toBeNull();
  });

  it("avisa a los seis segundos si Google sigue abierto y entrega la sesión", async () => {
    let resolver: ((valor: { cuenta: string; nombre: string }) => void) | undefined;
    const entrar = vi.fn(() => new Promise<{ cuenta: string; nombre: string }>((resolve) => {
      resolver = resolve;
    }));
    const alEntrar = vi.fn();
    const { raiz, deps, publico } = preparar({ entrar });
    pintarLaCampana(raiz, deps, publico, alEntrar);
    expect(raiz.querySelector<HTMLElement>(".cmp-vuelve")?.hidden).toBe(true);
    expect(raiz.querySelector(".cmp-vuelve")?.textContent).toBe("Cuando Google termine, volvé a esta pestaña.");
    const boton = raiz.querySelector<HTMLButtonElement>(".primary");
    boton?.click();
    await asentar();
    expect(boton?.textContent).toBe("Entrando…");
    expect(boton?.disabled).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(raiz.querySelector<HTMLElement>(".cmp-vuelve")?.hidden).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(raiz.querySelector<HTMLElement>(".cmp-vuelve")?.hidden).toBe(false);
    resolver?.({ cuenta: `G${"A".repeat(55)}`, nombre: "Ana P." });
    await asentar();
    expect(alEntrar).toHaveBeenCalledWith({ cuenta: `G${"A".repeat(55)}`, nombre: "Ana P." });
  });

  it.each([
    ["ventana", "cpErrVentana"],
    ["cerrada", "cpErrCerrada"],
    ["google", "cpErrGoogle"],
    ["cuentas", "cpErrCuentas"],
  ] as const)("recupera el botón cuando la entrada falla con %s", async (motivo: FallaDeEntrada, clave) => {
    const { raiz, deps, publico } = preparar({ entrar: () => Promise.reject(new Error(motivo)) });
    pintarLaCampana(raiz, deps, publico, () => undefined);
    const boton = raiz.querySelector<HTMLButtonElement>(".primary");
    boton?.click();
    await asentar();
    expect(boton?.disabled).toBe(false);
    expect(boton?.textContent).toBe("Entrar con Google");
    expect(raiz.querySelector(".cmp-error")?.textContent).toBe(TEXTOS_CAMPANA.es[clave]);
  });
});

describe("una campaña de personas: lo que la pantalla dice que se guarda", () => {
  const google: BotonDeGoogle = { montar: () => () => undefined };
  /**
   * Los textos como los pide el celular de una campaña de personas de verdad: los que cambia `depsDePersona` según la bandera y
   * según lo que la sala dijo en su estado público. `salaGuarda` es lo que la sala contesta en esa consulta.
   */
  const txDePersona = async (salaGuarda = true): Promise<DepsDelCelular["tx"]> => (await conexionDePersona(salaGuarda)).tx;
  /** La conexión de personas de verdad, con la sala que contesta su estado público, ya consultada. */
  const conexionDePersona = async (salaGuarda = true): Promise<DepsDelCelular> => {
    const estado = { fase: "abierta", total: 5, cierraMs: AHORA + 3_600_000, pase: "vale", ...(salaGuarda ? { perfil: true } : {}) };
    const deps = depsDePersona({
      base: {
        tx: texto,
        idioma: getLang,
        enApp: false,
        ahora: () => AHORA,
        cada: () => () => undefined,
        visible: () => true,
        alVolver: () => () => undefined,
        vibrar: () => undefined,
        movimientoReducido: () => false,
      },
      campana: campanaDeEjemplo(AHORA),
      servicio: "https://servicio.example.org",
      sala: "ABCDEFGH",
      clave: "abcdefghijklmnopqrstuv",
      pase: null,
      google: { montar: () => () => undefined },
      memoria: null,
      red: "testnet",
      enLinea: () => true,
      enlace: () => "https://tinkazo.example.org/participar.html",
      dep: { fetch: fetchFalso({ estado: [{ estado: 200, cuerpo: estado }] }).f },
    });
    await deps.publico();
    return deps;
  };
  const NOTA_DE_SIEMPRE = "Con Google confirmamos que sos vos. No te creamos ninguna cuenta.";
  const NOTA_CON_PERFIL =
    "Con Google confirmamos que sos vos. Guardamos tu correo, tu nombre y tu foto hasta que pidas borrarlos, para saber quiénes " +
    "usan Tinkazo y escribirte por tus sorteos o novedades.";
  const REGLA_CON_PERFIL =
    "Qué guardamos: tu correo, tu nombre y tu foto de Google, en un registro que no es una cuenta para entrar, hasta que pidas borrarlos. " +
    "Los usamos para saber quiénes usan Tinkazo, para darte tu premio si ganás y para escribirte por tus sorteos o por novedades del servicio. " +
    "Quien organiza no recibe tu correo ni tu foto, y tu nombre sí puede verse en la pantalla del evento. " +
    "En la lista del sorteo queda un código que no dice quién sos. El nombre con que salís en la pantalla queda hasta mañana, " +
    "o hasta 7 días si ganaste un premio en dólares digitales y falta mandártelo.";

  const prender = (): void => {
    vi.stubEnv("VITE_ANOTARSE_SIN_BILLETERA", "1");
    vi.stubEnv("VITE_GUARDAR_PERFIL", "1");
  };

  /** Pinta la previa y devuelve su marcado entero, para comparar una pantalla con otra. */
  async function previa(dePersonas: boolean, idioma: "es" | "en" = "es", salaGuarda = true): Promise<{ raiz: HTMLElement; marcado: string }> {
    const { raiz, deps, publico } = preparar(dePersonas ? { persona: { google, pantallas: PANTALLAS_DE_PERSONA }, tx: await txDePersona(salaGuarda) } : {});
    setLang(idioma);
    pintarLaCampana(raiz, deps, publico, () => undefined);
    return { raiz, marcado: raiz.querySelector("#cmp-saber")?.innerHTML ?? "" };
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("con la bandera apagada dice lo de siempre, arriba del botón y en las reglas, aunque la sala diga que guarda", async () => {
    const { raiz } = await previa(true);
    expect(raiz.querySelector(".cmp-accion .cmp-apoyo")?.textContent).toBe(NOTA_DE_SIEMPRE);
    const reglas = raiz.querySelector(".cmp-reglas")?.textContent ?? "";
    expect(reglas).toContain(TEXTOS_CAMPANA.es.cpQueGuardamosPersona);
    expect(raiz.textContent).not.toContain("Guardamos tu correo");
    expect(raiz.textContent).not.toContain("tu foto");
  });

  it("con la bandera prendida dice que se guardan el correo, el nombre y la foto, antes del botón de Google y en las reglas", async () => {
    prender();
    const { raiz } = await previa(true);
    const accion = raiz.querySelector(".cmp-accion") as HTMLElement;
    expect(accion.querySelector(".cmp-apoyo")?.textContent).toBe(NOTA_CON_PERFIL);
    // La línea va antes del lugar del botón: la persona la lee antes de entrar.
    expect(accion.firstElementChild?.classList.contains("cmp-apoyo")).toBe(true);
    expect(accion.querySelector(".cmp-apoyo ~ .cmp-google")).not.toBeNull();
    const reglas = raiz.querySelector(".cmp-reglas")?.textContent ?? "";
    expect(reglas).toContain(REGLA_CON_PERFIL);
    // Lo de antes ya no se dice: no queda en pantalla una promesa que el permiso del alta contradice.
    expect(raiz.textContent).not.toContain("no guardamos tu correo");
    expect(raiz.textContent).not.toContain("No te creamos ninguna cuenta");
  });

  it("con la bandera prendida y la página en inglés, las dos líneas salen en inglés", async () => {
    prender();
    const { raiz } = await previa(true, "en");
    expect(raiz.querySelector(".cmp-accion .cmp-apoyo")?.textContent).toBe(
      "Google confirms it's you. We keep your email, name and photo until you ask us to delete them, to know who uses Tinkazo and " +
        "to write to you about your draws or news.",
    );
    const reglas = raiz.querySelector(".cmp-reglas")?.textContent ?? "";
    expect(reglas).toContain(
      "What we keep: your Google email, name and photo, in a record that isn't an account you can sign in to, until you ask us to delete them. " +
        "We use them to know who uses Tinkazo, to give you your prize if you win and to write to you about your draws or about news of the service. " +
        "The organizer doesn't get your email or your photo. Your name may show on the event screen. " +
        "The draw list only holds a code that doesn't say who you are. The name you show up with on the screen stays until tomorrow, " +
        "or up to 7 days if you won a prize in digital dollars that is still to be sent.",
    );
    expect(raiz.textContent).not.toContain("we don't keep your email");
    expect(raiz.textContent).not.toContain("We don't create any account");
  });

  it("con la bandera prendida y la sala sin guardar perfiles, la pantalla es idéntica a la de hoy: no promete lo que no se hace", async () => {
    const deHoy = (await previa(true)).marcado;
    prender();
    for (const idioma of ["es", "en"] as const) {
      const { raiz, marcado } = await previa(true, idioma, false);
      expect(raiz.querySelector(".cmp-accion .cmp-apoyo")?.textContent).toBe(TEXTOS_CAMPANA[idioma].cpEntrarNotaPersona);
      expect(raiz.querySelector(".cmp-reglas")?.textContent).toContain(TEXTOS_CAMPANA[idioma].cpQueGuardamosPersona);
      expect(raiz.textContent).not.toMatch(/tu foto|your email, name and photo/u);
      if (idioma === "es") expect(marcado).toBe(deHoy);
    }
  });

  it("con la bandera prendida y la sala que lo confirma, esas dos líneas son lo único que cambia de la pantalla", async () => {
    const apagada = (await previa(true)).marcado;
    prender();
    const prendida = (await previa(true)).marcado;
    expect(prendida).not.toBe(apagada);
    expect(prendida.replace(NOTA_CON_PERFIL, NOTA_DE_SIEMPRE).replace(REGLA_CON_PERFIL, TEXTOS_CAMPANA.es.cpQueGuardamosPersona ?? "")).toBe(apagada);
  });

  const APAGADA: [string, Record<string, string>][] = [
    ["sin anotarse sin billetera", { VITE_ANOTARSE_SIN_BILLETERA: "", VITE_GUARDAR_PERFIL: "1" }],
    ["con la bandera en 0", { VITE_ANOTARSE_SIN_BILLETERA: "1", VITE_GUARDAR_PERFIL: "0" }],
    ["con la bandera en true", { VITE_ANOTARSE_SIN_BILLETERA: "1", VITE_GUARDAR_PERFIL: "true" }],
  ];

  it.each(APAGADA)("%s la pantalla es idéntica a la de hoy, aunque la sala diga que guarda", async (_caso, entorno) => {
    const deHoy = (await previa(true)).marcado;
    for (const [nombre, valor] of Object.entries(entorno)) vi.stubEnv(nombre, valor);
    expect((await previa(true)).marcado).toBe(deHoy);
  });

  it("una campaña de cuentas no cambia en nada con la bandera prendida", async () => {
    const deHoy = (await previa(false)).marcado;
    prender();
    const { raiz, marcado } = await previa(false);
    expect(marcado).toBe(deHoy);
    expect(raiz.querySelector(".cmp-accion .cmp-apoyo")?.textContent).toBe("Te creamos una cuenta de Tinkazo.");
    expect(raiz.querySelector(".cmp-reglas")?.textContent).toContain(TEXTOS_CAMPANA.es.cpQueGuardamos);
    expect(raiz.textContent).not.toContain("tu foto");
  });

  it("las reglas que se repiten en las demás pantallas dicen lo mismo que la previa", async () => {
    const { raiz, deps } = preparar({ persona: { google, pantallas: PANTALLAS_DE_PERSONA }, tx: await txDePersona() });
    const seccion = raiz.querySelector<HTMLElement>("#cmp-saber") as HTMLElement;
    pintarReglas(seccion, deps);
    expect(seccion.textContent).toContain(TEXTOS_CAMPANA.es.cpQueGuardamosPersona);
    seccion.replaceChildren();
    prender();
    pintarReglas(seccion, deps);
    expect(seccion.textContent).toContain(REGLA_CON_PERFIL);
    expect(seccion.textContent).not.toContain("no guardamos tu correo");
  });

  describe("el enlace a los Términos junto al botón de Google", () => {
    const CON_TERMINOS = { es: { ...TEXTOS_CAMPANA.es, navTerminos: "Términos" }, en: { ...TEXTOS_CAMPANA.en, navTerminos: "Terms" } };
    afterEach(() => {
      usarTextos(TEXTOS_CAMPANA);
    });

    /** Pinta la previa con la conexión de personas de verdad, que es la que suma el enlace. */
    async function conLaConexion(idioma: "es" | "en", salaGuarda = true): Promise<HTMLElement> {
      usarTextos(CON_TERMINOS);
      const conexion = await conexionDePersona(salaGuarda);
      const { raiz, deps, publico } = preparar({ persona: conexion.persona, tx: conexion.tx });
      setLang(idioma);
      pintarLaCampana(raiz, deps, publico, () => undefined);
      return raiz.querySelector(".cmp-accion > .cmp-apoyo") as HTMLElement;
    }

    it("la nota que dice qué se guarda termina con el enlace al recuadro de los Términos, que abre en otra pestaña", async () => {
      prender();
      const nota = await conLaConexion("es");
      expect(nota.textContent).toBe(`${NOTA_CON_PERFIL} Términos`);
      const enlace = nota.querySelector("a");
      expect(enlace?.getAttribute("href")).toBe("/terminos.html?lang=es#campana-google");
      expect(enlace?.getAttribute("href")).toBe(terminosDelPerfil("es"));
      expect(enlace?.target).toBe("_blank");
      expect(enlace?.rel).toBe("noopener");
      expect(enlace?.textContent).toBe("Términos");
      // El recuadro existe en la página de los Términos, con ese id, y la página del celular trae el texto del enlace.
      expect(readFileSync("terminos.html", "utf8")).toContain('<article class="nota" id="campana-google">');
      expect(html).toContain('data-i="navTerminos"');
    });

    it("en inglés el enlace dice Terms y abre los Términos en inglés", async () => {
      prender();
      const nota = await conLaConexion("en");
      expect(nota.querySelector("a")?.textContent).toBe("Terms");
      expect(nota.textContent?.endsWith(" Terms")).toBe(true);
      expect(nota.querySelector("a")?.getAttribute("href")).toBe("/terminos.html?lang=en#campana-google");
    });

    it("el enlace sigue al idioma de la pantalla: al cambiarlo, la nota pintada de nuevo lleva el idioma nuevo", async () => {
      prender();
      usarTextos(CON_TERMINOS);
      const conexion = await conexionDePersona();
      const { raiz, deps, publico } = preparar({ persona: conexion.persona, tx: conexion.tx });
      const enlace = (): HTMLAnchorElement | null => raiz.querySelector<HTMLAnchorElement>(".cmp-accion > .cmp-apoyo a");
      pintarLaCampana(raiz, deps, publico, () => undefined);
      expect(enlace()?.getAttribute("href")).toBe("/terminos.html?lang=es#campana-google");
      // Como la página del celular cuando la persona cambia el idioma: pinta la pantalla otra vez.
      setLang("en");
      pintarLaCampana(raiz, deps, publico, () => undefined);
      expect(raiz.querySelectorAll(".cmp-accion > .cmp-apoyo a")).toHaveLength(1);
      expect(enlace()?.textContent).toBe("Terms");
      expect(enlace()?.getAttribute("href")).toBe("/terminos.html?lang=en#campana-google");
    });

    it("la página de los Términos abre en el idioma del enlace, aunque la memoria del navegador diga el otro", () => {
      // terminos.html arranca con la página de lectura, que toma el idioma con initialLang().
      expect(readFileSync("terminos.html", "utf8")).toContain('<script type="module" src="/src/pagina.ts"></script>');
      expect(readFileSync("src/pagina.ts", "utf8")).toContain("setLang(initialLang())");
      try {
        for (const [idioma, otro] of [["en", "es"], ["es", "en"]] as const) {
          localStorage.setItem("tinkazo.lang", otro);
          window.history.replaceState(null, "", terminosDelPerfil(idioma));
          expect(location.hash).toBe("#campana-google");
          expect(initialLang()).toBe(idioma);
        }
      } finally {
        localStorage.removeItem("tinkazo.lang");
        window.history.replaceState(null, "", "/");
      }
    });

    it("la nota de siempre no lleva enlace: sin la bandera, o con la sala que no guarda", async () => {
      const sinBandera = await conLaConexion("es");
      expect(sinBandera.textContent).toBe(NOTA_DE_SIEMPRE);
      expect(sinBandera.querySelector("a")).toBeNull();
      prender();
      const salaQueNoGuarda = await conLaConexion("es", false);
      expect(salaQueNoGuarda.textContent).toBe(NOTA_DE_SIEMPRE);
      expect(salaQueNoGuarda.querySelector("a")).toBeNull();
    });

    it("pintar de nuevo no suma otro enlace: cada nota lleva uno solo", async () => {
      prender();
      usarTextos(CON_TERMINOS);
      const conexion = await conexionDePersona();
      const { raiz, deps, publico } = preparar({ persona: conexion.persona, tx: conexion.tx });
      pintarLaCampana(raiz, deps, publico, () => undefined);
      pintarLaCampana(raiz, deps, publico, () => undefined);
      expect(raiz.querySelectorAll(".cmp-accion > .cmp-apoyo")).toHaveLength(1);
      expect(raiz.querySelectorAll(".cmp-accion > .cmp-apoyo a")).toHaveLength(1);
      // Probar de nuevo arma el botón de Google otra vez junto a la misma nota: el enlace sigue siendo uno.
      const lugar = raiz.querySelector<HTMLElement>(".cmp-accion > .cmp-google") as HTMLElement;
      conexion.persona?.google.montar(lugar, () => undefined, () => undefined);
      expect(raiz.querySelectorAll(".cmp-accion > .cmp-apoyo a")).toHaveLength(1);
    });

    it("la página del celular no suma nada para el enlace: lo arma la conexión de personas, que se baja aparte", () => {
      const pantalla = readFileSync("src/campana/previa.ts", "utf8");
      expect(pantalla).not.toContain("terminos.html");
      expect(pantalla).not.toContain("navTerminos");
    });
  });

  it("la nota dice para qué se guarda el correo y hasta cuándo, y las reglas separan ese plazo del nombre de la pantalla", () => {
    expect(TEXTOS_DEL_PERFIL.es.cpEntrarNotaPerfil).toContain("hasta que pidas borrarlos");
    expect(TEXTOS_DEL_PERFIL.es.cpEntrarNotaPerfil).toContain("para saber quiénes usan Tinkazo y escribirte por tus sorteos o novedades");
    expect(TEXTOS_DEL_PERFIL.en.cpEntrarNotaPerfil).toContain("until you ask us to delete them");
    expect(TEXTOS_DEL_PERFIL.en.cpEntrarNotaPerfil).toContain("to know who uses Tinkazo and to write to you about your draws or news");
    // Hasta mañana va en su propia frase, la del nombre de la pantalla: no queda pegado al correo.
    for (const idioma of ["es", "en"] as const) {
      const frases = (TEXTOS_DEL_PERFIL[idioma].cpQueGuardamosPerfil ?? "").split(". ");
      const conMañana = frases.filter((f) => /hasta mañana|until tomorrow/u.test(f));
      expect(conMañana, idioma).toHaveLength(1);
      expect(conMañana[0], idioma).toMatch(/^(El nombre con que salís en la pantalla|The name you show up with on the screen)/u);
      expect(conMañana[0], idioma).not.toMatch(/correo|email/u);
      const conBorrar = frases.filter((f) => /hasta que pidas borrarlos|until you ask us to delete them/u.test(f));
      expect(conBorrar, idioma).toHaveLength(1);
      expect(conBorrar[0], idioma).toMatch(/correo|email/u);
    }
  });

  it("las dos líneas nuevas existen en los dos idiomas, con Google nombrado y sin prometer que no se guarda nada", () => {
    for (const idioma of ["es", "en"] as const) {
      for (const clave of ["cpEntrarNotaPerfil", "cpQueGuardamosPerfil"]) {
        const dicho = TEXTOS_DEL_PERFIL[idioma][clave] ?? "";
        expect(dicho, `${idioma}.${clave}`).toContain("Google");
        expect(dicho, `${idioma}.${clave}`).not.toMatch(/no guardamos|don't keep|ninguna cuenta|any account/u);
        // Lo que se ve tampoco lleva punto y coma, comillas angulares, rayas largas ni punto medio.
        expect(dicho, `${idioma}.${clave}`).not.toMatch(/[;«»—–·]/u);
        // Viven aparte: el diccionario de la página del celular ya no los trae.
        expect(clave in TEXTOS_CAMPANA[idioma], `${idioma}.${clave}`).toBe(false);
      }
    }
    // El nombre de la cuenta de Google sí llega a quien organiza, en la pantalla del evento: el texto no dice que no recibe nada.
    expect(TEXTOS_DEL_PERFIL.es.cpQueGuardamosPerfil).not.toMatch(/no los recibe/u);
    expect(TEXTOS_DEL_PERFIL.en.cpQueGuardamosPerfil).not.toMatch(/doesn't get them/u);
    // Las de siempre siguen como estaban, para la página construida sin la bandera.
    expect(TEXTOS_CAMPANA.es.cpEntrarNotaPersona).toBe(NOTA_DE_SIEMPRE);
    expect(TEXTOS_CAMPANA.en.cpEntrarNotaPersona).toBe("Google confirms it's you. We don't create any account for you.");
  });
});

describe("los textos con un nombre abreviado", () => {
  it("no repiten el punto cuando el valor ya termina en punto", () => {
    expect(sustituir("Salís como {nombre}.", { nombre: "Ana P." })).toBe("Salís como Ana P.");
    expect(sustituir("Salís como {nombre}.", { nombre: "Ana" })).toBe("Salís como Ana.");
    expect(sustituir("{nombre}, hola", { nombre: "Ana P." })).toBe("Ana P., hola");
    expect(sustituir("Cierra a las {hora}.", { hora: "17:00" })).toBe("Cierra a las 17:00.");
  });
});

describe("las reglas y los estados de carga", () => {
  it("muestra el costo cuando existe y conserva los saltos de las bases", () => {
    const { raiz, deps } = preparar();
    const seccion = raiz.querySelector<HTMLElement>("#cmp-saber") as HTMLElement;
    pintarReglas(seccion, deps);
    expect(seccion.textContent).toContain("cada vez cuesta 0,50 dólares digitales");
    expect(seccion.querySelector(".cmp-bases")?.textContent).toBe(deps.campana.bases.es);
    seccion.replaceChildren();
    pintarReglas(seccion, { ...deps, costoDelRetiro: () => null });
    expect(seccion.textContent).not.toContain("cada vez cuesta");
  });

  it("pinta cada aviso a pantalla completa, con la llama de adorno y el fondo de problema solo si falla algo", () => {
    const { raiz } = preparar();
    const seccion = raiz.querySelector<HTMLElement>("#cmp-estado") as HTMLElement;
    pintarEstadoDeCarga(seccion, texto, "sin-red", () => undefined);
    expect(seccion.className).toBe("cmp-estado cmp-solo");
    expect(seccion.querySelector(".cmp-hero.cmp-alerta .cmp-grande")?.textContent).toBe("No hay conexión.");
    expect(seccion.textContent).not.toContain("Probá de nuevo");
    expect(seccion.querySelector(".cmp-hero > .cmp-llama")?.getAttribute("aria-hidden")).toBe("true");
    // La llama es la de la hoja: ningún dibujo hecho acá.
    expect(seccion.querySelector("svg")).toBeNull();
    expect(seccion.querySelector(":scope > .cmp-accion > .primary")?.textContent).toBe("Probar de nuevo");
    pintarEstadoDeCarga(seccion, texto, "cerrada", () => undefined);
    expect(seccion.querySelector(".cmp-alerta")).toBeNull();
    expect(seccion.querySelectorAll(":scope > .cmp-accion > .primary")).toHaveLength(1);
  });

  it.each([
    ["cerrada", "cpNoAbierta"],
    ["no-esta", "cpNoEsta"],
    ["sin-red", "cpSinRed"],
    ["mal", "cpMal"],
    ["pase-vencido", "cpPaseVencido"],
    ["persona-apagada", "cpPersonaNoAbre"],
  ] as const)("pinta %s con su clave bilingüe", (estado: EstadoDeCarga, clave) => {
    const { raiz } = preparar();
    const seccion = raiz.querySelector<HTMLElement>("#cmp-estado") as HTMLElement;
    const reintentar = vi.fn();
    pintarEstadoDeCarga(seccion, texto, estado, reintentar);
    expect(seccion.textContent).toContain(TEXTOS_CAMPANA.es[clave]);
    const boton = seccion.querySelector<HTMLButtonElement>("button");
    // Sin conexión y cuando la campaña no se pudo leer, Probar de nuevo. Lo demás no se arregla probando otra vez.
    if (estado === "sin-red" || estado === "mal") {
      expect(boton?.textContent).toBe("Probar de nuevo");
      boton?.click();
      expect(reintentar).toHaveBeenCalledOnce();
    } else {
      expect(boton).toBeNull();
    }
    // Una campaña que terminó, un QR que no es o una que no abre dejan una salida (#854). Un QR que ya cambió se arregla escaneando el
    // de la pantalla: un botón que se lleva a la persona a otra página la alejaría de anotarse.
    const salida = seccion.querySelector<HTMLAnchorElement>(".cmp-accion > a.primary");
    if (estado === "cerrada" || estado === "no-esta" || estado === "persona-apagada") {
      expect([salida?.textContent, salida?.getAttribute("href")]).toEqual([texto("navComo"), "/como-funciona.html"]);
    } else {
      expect(salida).toBeNull();
    }
  });

  it("un mal sin nada que reintentar no pinta un Probar de nuevo que no hace nada", () => {
    const { raiz } = preparar();
    const seccion = raiz.querySelector<HTMLElement>("#cmp-estado") as HTMLElement;
    pintarEstadoDeCarga(seccion, texto, "mal");
    expect(seccion.textContent).toContain(TEXTOS_CAMPANA.es.cpMal);
    expect(seccion.querySelector("button")).toBeNull();
    expect(seccion.querySelector(".cmp-accion > a.primary")?.getAttribute("href")).toBe("/como-funciona.html");
  });
});
