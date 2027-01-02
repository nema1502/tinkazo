// @vitest-environment jsdom
/**
 * La página del celular en una campaña de personas (anotarse sin billetera): entra con el botón de Google, ve su nombre y los
 * pedidos de quien organiza en Hola, se anota con un toque en Acepto y vuelve a estar adentro por la llave del celular. Con un
 * Google de mentira: nada llama a ningún servicio.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { premioDeQuienGano, premioRecordado } from "./adentro";
import { asentar, prepararCelular, propio, publico, type Mundo } from "./celular-falso";
import { campanaDeEjemplo } from "./ejemplo";
import { INTENTOS_POR_LA_LLAVE, type BotonDeGoogle, type DepsDelCelular, type EstadoPropio, type ResultadoDelAlta, type SesionDelCelular } from "./celular";
import { guardarMemoria, leerMemoria, SIN_CUENTA } from "./memoria";
import type { ParaComprobar } from "./comprobar-panel";
import { TEXTOS_CAMPANA } from "./textos";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";

/**
 * Abrir en el navegador. Con `ua`, un navegador de una app de Android de mentira que anota a dónde fue. Sin `ua`, el de verdad de
 * la prueba, que no tiene otro camino que copiar.
 */
const afuera = vi.hoisted(() => ({ ua: "", idas: [] as string[] }));
vi.mock("../ui/abrir-afuera", async (orig) => {
  const o = await orig<typeof import("../ui/abrir-afuera")>();
  return {
    ...o,
    entornoDelNavegador: () => ({
      ...o.entornoDelNavegador(),
      ...(afuera.ua ? { ua: afuera.ua, ir: (enlace: string) => void afuera.idas.push(enlace), seFue: async () => true } : {}),
    }),
  };
});

const AHORA = Date.UTC(2026, 10, 21, 18);
const SALA = "evento-ejemplo";
const LINEA = "p1:aaaaaaaaaaaaaaaaaaaaaaaaaa";
const ANA: SesionDelCelular = { cuenta: SIN_CUENTA, nombre: "Ana P." };

function almacenFalso(): Storage {
  const datos = new Map<string, string>();
  return {
    get length() {
      return datos.size;
    },
    clear: () => datos.clear(),
    getItem: (clave) => datos.get(clave) ?? null,
    key: (n) => [...datos.keys()][n] ?? null,
    removeItem: (clave) => {
      datos.delete(clave);
    },
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
  };
}

/** El botón de Google de mentira: un botón común que, al tocarlo, entrega la sesión de quien entró (o la falla que se le diga). */
function googleFalso() {
  const montajes: HTMLElement[] = [];
  const sacados: HTMLElement[] = [];
  const esperas: (string | undefined)[] = [];
  let entrada: (sesion: SesionDelCelular) => void = () => undefined;
  let falla: (motivo: "ventana" | "cerrada" | "google" | "cuentas" | "limite") => void = () => undefined;
  const google: BotonDeGoogle = {
    montar: (contenedor, alEntrar, alFallar, espera) => {
      esperas.push(espera);
      const boton = document.createElement("button");
      boton.type = "button";
      boton.className = "google-falso";
      boton.textContent = "Continuar con Google";
      boton.addEventListener("click", () => alEntrar(ANA));
      contenedor.append(boton);
      montajes.push(contenedor);
      entrada = alEntrar;
      falla = alFallar;
      return () => {
        sacados.push(contenedor);
        contenedor.replaceChildren();
      };
    },
  };
  return {
    google,
    montajes,
    sacados,
    esperas,
    entrar: () => entrada(ANA),
    fallar: (motivo: "ventana" | "cerrada" | "google" | "cuentas" | "limite") => falla(motivo),
  };
}

const texto = (mundo: Mundo, selector: string): string | undefined => mundo.raiz.querySelector(selector)?.textContent ?? undefined;

/** Entra con Google y toca Acepto y me anoto en Hola. */
async function entrarYAceptar(mundo: Mundo, g: ReturnType<typeof googleFalso>): Promise<void> {
  g.entrar();
  await asentar();
  mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion .primary")?.click();
  await asentar();
}

async function montarPersona(cambios: Partial<DepsDelCelular> = {}, memoria: Storage | null = almacenFalso()) {
  const g = googleFalso();
  const anotar = vi.fn(async (): Promise<ResultadoDelAlta> => ({ ok: true, ya: false }));
  const entrar = vi.fn(async (): Promise<SesionDelCelular> => {
    throw new Error("no se usa");
  });
  const mundo = await prepararCelular({ persona: { google: g.google, pantallas: PANTALLAS_DE_PERSONA }, anotar, entrar, memoria, ...cambios });
  return { mundo, g, anotar, entrar, memoria };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});

afterEach(async () => {
  // Lo que la página baja con import() y termina tarde corre acá, con la página y el reloj falso todavía puestos.
  await vi.dynamicImportSettled();
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("una campaña de personas: la previa", () => {
  it("ofrece el botón de Google y no el de Entrar de siempre", async () => {
    const { mundo, g, entrar } = await montarPersona();
    expect(g.montajes).toHaveLength(1);
    expect(mundo.raiz.querySelector("#cmp-saber .cmp-google .google-falso")).not.toBeNull();
    expect(mundo.raiz.querySelector("#cmp-saber button.primary")).toBeNull();
    expect(entrar).not.toHaveBeenCalled();
  });

  it("le pide al botón una línea provisoria, en el idioma de la página, para que el lugar no quede en blanco mientras Google baja", async () => {
    const { g } = await montarPersona();
    expect(g.esperas).toEqual(["Un momento…"]);
    // Y la línea existe en las dos lenguas.
    expect(TEXTOS_CAMPANA.en.cpCargando).toBe("One moment…");
  });

  it("dice con palabras simples que no se crea ninguna cuenta", async () => {
    const { mundo } = await montarPersona();
    expect(texto(mundo, "#cmp-saber .cmp-apoyo")).toBe("Con Google confirmamos que sos vos. No te creamos ninguna cuenta.");
    const reglas = texto(mundo, "#cmp-saber .cmp-reglas") ?? "";
    expect(reglas).toContain("un código que no dice quién sos");
    expect(reglas).not.toContain("tu cuenta de Tinkazo");
  });

  it("con premio en dólares, las reglas dicen al anotarse que se cobra después, con lo que diga esta misma página", async () => {
    const { mundo } = await montarPersona();
    const reglas = texto(mundo, "#cmp-saber .cmp-reglas") ?? "";
    expect(reglas).toContain(
      "Si ganás, Alcancía Andina te manda los dólares digitales después del sorteo. Esta misma página te dice cómo recibirlos gratis.",
    );
    expect(reglas).not.toContain("te entrega el premio después del sorteo");
    // Nadie pasa una dirección: su cuenta llega sola a la fila de quien organiza (#584).
    expect(reglas).not.toContain("dirección");
    expect(TEXTOS_CAMPANA.en.cpSiGanasDolares).toBe("If you win, {empresa} sends you the digital dollars after the draw. This same page shows you how to receive them for free.");
  });

  it("con premio en mano, las reglas dicen que quien organiza lo entrega después del sorteo", async () => {
    const enMano = { ...campanaDeEjemplo(AHORA), identidad: "persona" as const, premios: [0n], premioEnMano: { es: "Auriculares", en: "Headphones" } };
    const { mundo } = await montarPersona({ campana: enMano });
    const reglas = texto(mundo, "#cmp-saber .cmp-reglas") ?? "";
    expect(reglas).toContain("Si ganás, Alcancía Andina te entrega el premio después del sorteo. Recibirlo es gratis.");
    expect(reglas).not.toContain("te manda los dólares digitales");
  });

  it("al entrar con Google muestra Hola con el nombre y no anota hasta que toca Acepto y me anoto", async () => {
    const { mundo, g, anotar } = await montarPersona();
    g.entrar();
    await asentar();
    expect(anotar).not.toHaveBeenCalled();
    expect(texto(mundo, "#cmp-hola h1")).toBe("Hola, Ana P.");
    expect(texto(mundo, "#cmp-hola .cmp-izq .cmp-apoyo")).toBe("Así salís en la pantalla del stand.");
    expect(texto(mundo, "#cmp-hola .cmp-accion .primary")).toBe("Acepto y me anoto");
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion .primary")?.click();
    await asentar();
    expect(anotar).toHaveBeenCalledTimes(1);
    expect(anotar.mock.calls[0]).toEqual(["Ana P.", expect.any(Function)]);
    expect(texto(mundo, "#cmp-adentro h1")).toBe("Ya estás adentro");
  });

  it("los pedidos de quien organiza se ven en Hola antes de anotarse", async () => {
    const { mundo, g, anotar } = await montarPersona();
    g.entrar();
    await asentar();
    expect(texto(mundo, "#cmp-hola .cmp-der h2")).toBe("Lo que pide Alcancía Andina");
    expect(mundo.raiz.querySelectorAll("#cmp-hola .cmp-paso")).toHaveLength(3);
    expect(anotar).not.toHaveBeenCalled();
  });

  it("No soy Ana vuelve a la previa con el botón de Google, sin anotar a nadie", async () => {
    const { mundo, g, anotar } = await montarPersona();
    g.entrar();
    await asentar();
    const otra = mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-otra-cuenta");
    expect(otra?.textContent).toBe("No soy Ana P.");
    otra?.click();
    await asentar();
    expect(anotar).not.toHaveBeenCalled();
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-hola")?.hidden).toBe(true);
    expect(mundo.raiz.querySelector("#cmp-saber .cmp-google .google-falso")).not.toBeNull();
    expect(g.montajes).toHaveLength(2);
  });

  it("recuerda que está adentro sin guardar ninguna cuenta", async () => {
    const { mundo, g, memoria } = await montarPersona({ sala: SALA });
    await entrarYAceptar(mundo, g);
    const recuerdo = leerMemoria(memoria, SALA, AHORA);
    expect(recuerdo?.cuenta).toBe(SIN_CUENTA);
    expect(recuerdo?.fase).toBe("abierta");
    expect(memoria?.getItem(`tinkazo.campana.${SALA}`) ?? "").not.toMatch(/G[A-Z2-7]{55}/u);
  });

  it("recuerda el premio escrito, que lee también la página anterior, y sus datos para armarlo en el idioma de quien mira", async () => {
    const { mundo, g, memoria } = await montarPersona({ sala: SALA });
    await entrarYAceptar(mundo, g);
    const recuerdo = leerMemoria(memoria, SALA, AHORA);
    expect(recuerdo?.premio).toBe(premioDeQuienGano(mundo.deps));
    expect(recuerdo?.premioDatos).toEqual(premioRecordado(mundo.deps));
    expect(recuerdo?.premioDatos).toMatchObject({ empresa: mundo.deps.campana.empresa.nombre, monto: "400000000" });
  });

  it("mientras se anota muestra Anotando y el botón no responde", async () => {
    let terminar: (r: ResultadoDelAlta) => void = () => undefined;
    const anotar = vi.fn(() => new Promise<ResultadoDelAlta>((resolver) => {
      terminar = resolver;
    }));
    const { mundo, g } = await montarPersona({ anotar });
    await entrarYAceptar(mundo, g);
    const boton = mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion .primary");
    expect(boton?.textContent).toBe("Anotando…");
    expect(boton?.disabled).toBe(true);
    terminar({ ok: true, ya: false });
    await asentar();
    expect(texto(mundo, "#cmp-adentro h1")).toBe("Ya estás adentro");
  });

  it("quien ya estaba en la lista (otro celular) ve Ya estabas en la lista", async () => {
    const { mundo, g } = await montarPersona({ anotar: vi.fn(async () => ({ ok: true, ya: true }) as const) });
    await entrarYAceptar(mundo, g);
    expect(texto(mundo, "#cmp-adentro h1")).toBe("Ya estabas en la lista");
  });

  it("si el alta falla, lo dice en Hola y el mismo botón sirve para probar de nuevo", async () => {
    const anotar = vi.fn()
      .mockResolvedValueOnce({ ok: false, motivo: "wifi" } satisfies ResultadoDelAlta)
      .mockResolvedValueOnce({ ok: true, ya: false } satisfies ResultadoDelAlta);
    const { mundo, g } = await montarPersona({ anotar });
    await entrarYAceptar(mundo, g);
    // El tope de quien vuelve a entrar es de la persona y no de la wifi: no se la manda a cambiar de red.
    expect(texto(mundo, "#cmp-hola .cmp-error")).toBe("Hubo demasiados intentos desde acá. Probá de nuevo en un rato.");
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion .primary")?.click();
    await asentar();
    expect(anotar).toHaveBeenCalledTimes(2);
    expect(texto(mundo, "#cmp-adentro h1")).toBe("Ya estás adentro");
  });

  it("si la sala dice que el tope fue el de la conexión, sí aconseja probar con los datos del celular", async () => {
    const anotar = vi.fn(async () => ({ ok: false, motivo: "wifi-conexion" }) as const);
    const { mundo, g } = await montarPersona({ anotar });
    await entrarYAceptar(mundo, g);
    expect(texto(mundo, "#cmp-hola .cmp-error")).toBe("No pudimos anotarte por la wifi del lugar. Probá con los datos del celular.");
  });

  it("un token que la sala rechaza dice que hay que entrar de nuevo y el botón principal lleva a Google", async () => {
    const { mundo, g } = await montarPersona({ anotar: vi.fn(async () => ({ ok: false, motivo: "sesion" }) as const) });
    await entrarYAceptar(mundo, g);
    expect(texto(mundo, "#cmp-hola .cmp-error")).toBe("No pudimos confirmar tu entrada con Google. Entrá de nuevo.");
    const otra = mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion .primary");
    expect(otra?.textContent).toBe("Usar otra cuenta");
    otra?.click();
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-saber .cmp-google .google-falso")).not.toBeNull();
  });

  it("con la sala sin el modo prendido lo dice en una pantalla final, sin Acepto, y no repite el pedido", async () => {
    const anotar = vi.fn(async () => ({ ok: false, motivo: "apagada" }) as const);
    const { mundo, g } = await montarPersona({ anotar });
    await entrarYAceptar(mundo, g);
    expect(texto(mundo, "#cmp-estado")).toContain("Este sorteo todavía no se puede abrir desde acá. Avisale a quien atiende el stand.");
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-hola")?.hidden).toBe(true);
    expect(anotar).toHaveBeenCalledTimes(1);
  });

  it("cuando Google no entrega la identidad, lo dice y deja un solo botón: probar de nuevo, que arma el de Google otra vez", async () => {
    const { mundo, g } = await montarPersona();
    g.fallar("google");
    await asentar();
    expect(texto(mundo, "#cmp-saber .cmp-error")).toBe("No pudimos entrar con Google. Probá de nuevo en un momento.");
    expect(mundo.raiz.querySelector(".google-falso")).toBeNull();
    const otra = mundo.raiz.querySelector<HTMLButtonElement>("#cmp-saber .cmp-google button.primary");
    expect(otra?.textContent).toBe("Probar de nuevo");
    otra?.click();
    await asentar();
    expect(g.montajes).toHaveLength(2);
    expect(mundo.raiz.querySelector(".google-falso")).not.toBeNull();
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-saber .cmp-error")?.hidden).toBe(true);
    expect(mundo.raiz.querySelector("#cmp-saber .cmp-google button.primary")).toBeNull();
  });

  it("si el botón de Google falla dentro de una app que no se reconoció, además de probar de nuevo ofrece Abrir en el navegador", async () => {
    afuera.ua = "Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36";
    afuera.idas.length = 0;
    try {
      const { mundo, g } = await montarPersona();
      g.fallar("google");
      await asentar();
      const botones = [...mundo.raiz.querySelectorAll<HTMLButtonElement>("#cmp-saber .cmp-google button")];
      expect(botones.map((b) => b.textContent)).toEqual(["Probar de nuevo", "Abrir en el navegador"]);
      expect(botones.filter((b) => b.classList.contains("primary"))).toHaveLength(1);
      expect(botones[1]?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      // La línea que dice qué pasó al tocar se anuncia sola, como en las otras entradas.
      const aviso = mundo.raiz.querySelector("#cmp-saber .cmp-google .cmp-en-app");
      expect(aviso?.getAttribute("role")).toBe("status");
      expect(aviso?.getAttribute("aria-live")).toBe("polite");
      botones[1]?.click();
      expect(afuera.idas).toEqual([
        `intent://tinkazo.app/participar.html?demo=campana#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent("https://tinkazo.app/participar.html?demo=campana")};end`,
      ]);
    } finally {
      afuera.ua = "";
    }
  });

  it("si el botón de Google falla, además de probar de nuevo ofrece copiar el enlace y dice que se abra en el navegador", async () => {
    const copiado: string[] = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void copiado.push(t) }, configurable: true });
    const { mundo, g } = await montarPersona();
    g.fallar("google");
    await asentar();
    const botones = [...mundo.raiz.querySelectorAll<HTMLButtonElement>("#cmp-saber .cmp-google button")];
    expect(botones.map((b) => b.textContent)).toEqual(["Probar de nuevo", "Copiar el enlace"]);
    expect(botones.filter((b) => b.classList.contains("primary"))).toHaveLength(1);
    expect(texto(mundo, "#cmp-saber .cmp-google .cmp-en-app")).toBe("Para entrar con Google, abrí este enlace en Chrome o Safari.");
    botones[1]?.click();
    await asentar();
    expect(copiado).toEqual(["https://tinkazo.app/participar.html?demo=campana"]);
    expect(texto(mundo, "#cmp-saber .cmp-google .cmp-en-app")).toBe("Listo, copiado. Pegalo en Chrome o Safari.");
    // Probar de nuevo deja el botón de Google y saca los dos.
    botones[0]?.click();
    await asentar();
    expect(mundo.raiz.querySelector(".google-falso")).not.toBeNull();
    expect(mundo.raiz.querySelector("#cmp-saber .cmp-google .cmp-en-app")).toBeNull();
  });

  it("un pase vencido o la lista cerrada llevan a su pantalla, como siempre", async () => {
    const pase = await montarPersona({ anotar: vi.fn(async () => ({ ok: false, motivo: "pase" }) as const) });
    await entrarYAceptar(pase.mundo, pase.g);
    expect(texto(pase.mundo, "#cmp-estado")).toContain("Este QR ya cambió");
    document.body.innerHTML = "";
    const cerrada = await montarPersona({ anotar: vi.fn(async () => ({ ok: false, motivo: "cerro" }) as const) });
    await entrarYAceptar(cerrada.mundo, cerrada.g);
    expect(texto(cerrada.mundo, "#cmp-estado")).toContain("La inscripción ya cerró");
  });

  it("el botón de Google no se arma de nuevo cuando solo cambia el número de personas", async () => {
    let total = 37;
    const { mundo, g } = await montarPersona({ publico: async () => ({ ...publico(), total }) });
    expect(g.montajes).toHaveLength(1);
    total = 52;
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(1);
    expect(g.sacados).toHaveLength(0);
    expect(texto(mundo, "#cmp-saber .cmp-contador")).toBe("52 personas ya se anotaron");
  });

  it("con la previa a la vista, si la sala empieza o deja de guardar el perfil, la previa se pinta de nuevo y dice lo que se guarda", async () => {
    let perfil = true;
    // Los dos textos los cambia el celular de personas según lo que dijo la sala (conectar-persona.ts): acá, según el estado público.
    const DEL_PERFIL: Record<string, string> = { cpEntrarNotaPersona: "nota del perfil", cpQueGuardamosPersona: "guardamos el perfil" };
    const { mundo, g } = await montarPersona({
      publico: async () => ({ ...publico(), ...(perfil ? { perfil: true } : {}) }),
      tx: (clave) => (perfil ? DEL_PERFIL[clave] : undefined) ?? TEXTOS_CAMPANA.es[clave] ?? clave,
    });
    const nota = (): string | undefined => texto(mundo, "#cmp-saber .cmp-accion > .cmp-apoyo");
    const reglas = (): string => texto(mundo, "#cmp-saber .cmp-reglas") ?? "";
    expect(nota()).toBe("nota del perfil");
    expect(reglas()).toContain("guardamos el perfil");
    perfil = false;
    await mundo.disparar(15_000);
    expect(nota()).toBe(TEXTOS_CAMPANA.es.cpEntrarNotaPersona);
    expect(reglas()).toContain(TEXTOS_CAMPANA.es.cpQueGuardamosPersona);
    expect(reglas()).not.toContain("guardamos el perfil");
    expect(g.montajes).toHaveLength(2);
    perfil = true;
    await mundo.disparar(15_000);
    expect(nota()).toBe("nota del perfil");
    expect(g.montajes).toHaveLength(3);
    // Sin cambio en lo que dice la sala, el botón de Google no se vuelve a armar.
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(3);
  });

  it("no repinta la previa por el cambio de perfil mientras hay una entrada con Google en curso, y la pone al día al entrar", async () => {
    let perfil = true;
    let enCurso = false;
    const DEL_PERFIL: Record<string, string> = { cpEntrarNotaPersona: "nota del perfil" };
    const { mundo, g } = await montarPersona({
      publico: async () => ({ ...publico(), ...(perfil ? { perfil: true } : {}) }),
      tx: (clave) => (perfil ? DEL_PERFIL[clave] : undefined) ?? TEXTOS_CAMPANA.es[clave] ?? clave,
      entradaEnCurso: () => enCurso,
    });
    const nota = (): string | undefined => texto(mundo, "#cmp-saber .cmp-accion > .cmp-apoyo");
    expect(nota()).toBe("nota del perfil");
    expect(g.montajes).toHaveLength(1);
    // La persona toca el botón de Google: la entrada queda en curso, con la ventana abierta.
    enCurso = true;
    // Mientras tanto, la sala deja de guardar el perfil.
    perfil = false;
    await mundo.disparar(15_000);
    // La previa no se repinta: el botón de Google no se vuelve a armar ni se saca.
    expect(g.montajes).toHaveLength(1);
    expect(g.sacados).toHaveLength(0);
    expect(nota()).toBe("nota del perfil");
    // Llega el token: la entrada termina y la pantalla sigue a Hola.
    enCurso = false;
    g.entrar();
    await asentar();
    expect(texto(mundo, "#cmp-hola h1")).toBe("Hola, Ana P.");
    // La próxima previa se arma con lo último que dijo la sala, ya sin guardar el perfil.
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-otra-cuenta")?.click();
    await asentar();
    expect(g.montajes).toHaveLength(2);
    expect(texto(mundo, "#cmp-saber .cmp-accion > .cmp-apoyo")).toBe(TEXTOS_CAMPANA.es.cpEntrarNotaPersona);
  });

  it("si la entrada con Google se abandona, la previa se pone al día en la consulta siguiente, una sola vez", async () => {
    let perfil = true;
    let enCurso = false;
    const DEL_PERFIL: Record<string, string> = { cpEntrarNotaPersona: "nota del perfil" };
    const { mundo, g } = await montarPersona({
      publico: async () => ({ ...publico(), ...(perfil ? { perfil: true } : {}) }),
      tx: (clave) => (perfil ? DEL_PERFIL[clave] : undefined) ?? TEXTOS_CAMPANA.es[clave] ?? clave,
      entradaEnCurso: () => enCurso,
    });
    const nota = (): string | undefined => texto(mundo, "#cmp-saber .cmp-accion > .cmp-apoyo");
    // La persona toca el botón de Google y, con su ventana abierta, la sala deja de guardar el perfil.
    enCurso = true;
    perfil = false;
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(1);
    expect(nota()).toBe("nota del perfil");
    // Otra consulta con la ventana todavía abierta no cambia nada, aunque la sala ya conteste lo mismo que la vez anterior.
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(1);
    expect(nota()).toBe("nota del perfil");
    // La persona cierra la ventana sin entrar y el toque queda viejo: la previa dice lo que la sala dice ahora.
    enCurso = false;
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(2);
    expect(nota()).toBe(TEXTOS_CAMPANA.es.cpEntrarNotaPersona);
    // Ya al día, las consultas siguientes no vuelven a armar el botón.
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(2);
  });

  it("con una entrada en curso no repinta la previa por el cierre que se mueve, y la pone al día al terminar la entrada", async () => {
    let cierra = publico().cierraMs;
    let enCurso = false;
    const { mundo, g } = await montarPersona({
      publico: async () => ({ ...publico(), cierraMs: cierra }),
      entradaEnCurso: () => enCurso,
    });
    expect(g.montajes).toHaveLength(1);
    // La persona toca el botón de Google y, con su ventana abierta, quien organiza suma 15 minutos.
    enCurso = true;
    cierra += 900_000;
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(1);
    expect(g.sacados).toHaveLength(0);
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(1);
    // Terminó la entrada: la previa se pone al día una sola vez.
    enCurso = false;
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(2);
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(2);
  });

  it("con una entrada en curso tampoco repinta la previa si el contador no se pudo poner al día", async () => {
    let enCurso = true;
    const { mundo, g } = await montarPersona({ entradaEnCurso: () => enCurso });
    mundo.raiz.querySelector("#cmp-saber .cmp-contador")?.remove();
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(1);
    expect(g.sacados).toHaveLength(0);
    enCurso = false;
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(2);
  });

  it("un repintado pedido por la persona, como el cambio de idioma, pinta aunque haya una entrada en curso, y deja la previa al día", async () => {
    let cierra = publico().cierraMs;
    let enCurso = true;
    const { mundo, g } = await montarPersona({
      publico: async () => ({ ...publico(), cierraMs: cierra }),
      entradaEnCurso: () => enCurso,
    });
    cierra += 900_000;
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(1);
    mundo.vista.pintar();
    expect(g.montajes).toHaveLength(2);
    // Esa pintura ya trae lo último que dijo la sala: al terminar la entrada no hace falta otra.
    enCurso = false;
    await mundo.disparar(15_000);
    expect(g.montajes).toHaveLength(2);
  });

  it("al volver a abrir el enlace ya anotada no pide Google: la reconoce la llave del celular", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
    const yo = vi.fn(async () => propio());
    const { mundo, g } = await montarPersona({ yo, sala: SALA }, memoria);
    expect(g.montajes).toHaveLength(0);
    expect(texto(mundo, "#cmp-adentro h1")).toBe("Ya estabas en la lista");
    expect(yo).toHaveBeenCalled();
  });
});

describe("una campaña de personas: el resultado", () => {
  const sorteada = (gano: boolean): Partial<DepsDelCelular> => ({
    sala: SALA,
    publico: async () => ({ ...publico(), fase: "sorteada" }),
    yo: async () => ({ ...propio("sorteada"), gano }),
    resultado: async () => ({ ganadoras: [LINEA], comprobante: "/verificar.html?demo=1" }),
  });
  const adentro = (): Storage => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
    return memoria;
  };

  it("quien ganó ve Ganaste con su premio y dónde se lo entregan, sin botón de recibir ni otra pantalla", async () => {
    const recibir = vi.fn();
    const { mundo } = await montarPersona({ ...sorteada(true), recibir }, adentro());
    expect(texto(mundo, "#cmp-estado h1")).toBe("Ganaste");
    expect(texto(mundo, "#cmp-estado .cmp-apoyo")).toBe("Acercate a quien atiende el stand y mostrale esta pantalla.");
    // Sin ningún botón: ni Recibir mi premio ni, después del cierre, No soy yo (la sala no deja volver a entrar).
    expect(mundo.raiz.querySelectorAll("#cmp-estado button")).toHaveLength(0);
    expect(texto(mundo, "#cmp-estado") ?? "").not.toContain("Recibir mi premio");
    expect(recibir).not.toHaveBeenCalled();
  });

  it("puede cotejar las líneas publicadas sin revelar una cuenta ni cambiar el código", async () => {
    const abrirPanel = vi.fn((_: ParaComprobar) => () => undefined);
    const { mundo } = await montarPersona({
      ...sorteada(true),
      yo: async () => ({ ...propio("sorteada"), gano: true, codigo: "1234", sorteo: "7", ronda: 1000 }),
      resultado: async () => ({ ganadoras: [LINEA], comprobante: "/verificar.html#abc" }),
      bajarComprobacion: async () => ({ abrirPanel }),
    }, adentro());
    const boton = () => mundo.raiz.querySelector<HTMLButtonElement>("[data-comprobar]");
    await mundo.volver();
    expect(abrirPanel).not.toHaveBeenCalled();
    boton()!.click();
    await asentar();
    const para = abrirPanel.mock.calls[0]?.[0];
    expect(para?.quien).toBe("anonima");
    expect(para?.consulta()).toMatchObject({ persona: null, ganadoras: [LINEA] });
    expect(texto(mundo, "#cmp-estado")).toContain("1234");
    expect(texto(mundo, "#cmp-estado")).not.toContain(LINEA);
  });

  it.each(["red", null] as const)("si el pedido del resultado falla (%s) coteja con la lista de antes, y sin ninguna queda el enlace", async (falla) => {
    const abrirPanel = vi.fn((_: ParaComprobar) => () => undefined);
    const comprobante = "/verificar.html#abc";
    const resultado = vi.fn(async (): ReturnType<DepsDelCelular["resultado"]> => ({ ganadoras: [LINEA], comprobante }));
    const montar = (memoria: Storage) => montarPersona({ ...sorteada(false), resultado, bajarComprobacion: async () => ({ abrirPanel }) }, memoria);
    const { mundo } = await montar(adentro());
    const boton = () => mundo.raiz.querySelector<HTMLButtonElement>("[data-comprobar]");
    expect(boton()).not.toBeNull();
    resultado.mockResolvedValue(falla);
    const antes = resultado.mock.calls.length;
    await mundo.volver();
    await mundo.disparar(15_000);
    expect(resultado.mock.calls.length).toBeGreaterThan(antes);
    boton()!.click();
    await asentar();
    expect(abrirPanel.mock.calls[0]?.[0].consulta()).toMatchObject({ ganadoras: [LINEA] });

    // Al recargar, el recuerdo trae el comprobante y nunca se leyó quiénes salieron.
    const memoria = adentro();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "sorteada", resultado: "otra", comprobante, guardado: AHORA });
    const otra = (await montar(memoria)).mundo;
    expect(texto(otra, "#cmp-estado h1")).toBe("Salió otra persona.");
    expect(otra.raiz.querySelector("[data-comprobar]")).toBeNull();
    expect(otra.raiz.querySelector(`#cmp-estado a[href="${comprobante}"]`)).not.toBeNull();
  });

  it("quien no ganó ve que salió otra persona, con la forma de siempre", async () => {
    const { mundo } = await montarPersona(sorteada(false), adentro());
    expect(texto(mundo, "#cmp-estado h1")).toBe("Salió otra persona.");
    expect(texto(mundo, "#cmp-estado .cmp-apoyo")).toBe("Gracias por participar.");
  });

  it("si la llave de este celular ya no es la de la fila, no dice que salió otra persona ni lo recuerda", async () => {
    // La misma persona se anotó desde otro celular y la sala le dio ese lugar: este celular no sabe si ganó.
    const memoria = adentro();
    const { mundo, g } = await montarPersona(
      { ...sorteada(false), yo: async () => ({ ...propio("sorteada"), anotada: false }) },
      memoria,
    );
    const pantalla = texto(mundo, "#cmp-estado") ?? "";
    expect(pantalla).toContain(TEXTOS_CAMPANA.es.cpSorteado);
    expect(pantalla).not.toContain("otra persona");
    expect(pantalla).not.toContain("Ganaste");
    expect(g.montajes).toHaveLength(0);
    // Lo que queda recordado no es un resultado: al volver a abrir el enlace tampoco dice que no ganó.
    expect(leerMemoria(memoria, SALA, AHORA)?.resultado ?? null).toBeNull();
  });

  it("si la sala no dice si ganó, aunque la llave sea la de la fila, tampoco dice que salió otra persona", async () => {
    const { mundo } = await montarPersona({ ...sorteada(false), yo: async () => ({ ...propio("sorteada"), anotada: true }) }, adentro());
    expect(texto(mundo, "#cmp-estado") ?? "").not.toContain("otra persona");
    expect(texto(mundo, "#cmp-estado") ?? "").toContain(TEXTOS_CAMPANA.es.cpSorteado);
  });

  it("quien ya vio Ganaste no pierde su pantalla porque la llave de este celular dejó de ser la de la fila", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "sorteada", resultado: "gano", comprobante: null, guardado: AHORA });
    const { mundo } = await montarPersona(
      { ...sorteada(true), yo: async () => ({ ...propio("sorteada"), anotada: false }) },
      memoria,
    );
    expect(texto(mundo, "#cmp-estado h1")).toBe("Ganaste");
    expect(leerMemoria(memoria, SALA, AHORA)?.resultado).toBe("gano");
  });

  it("quien ganó y vuelve a la pestaña más de un día después conserva el enlace para comprobar, aunque la sala ya no lo tenga", async () => {
    for (const gano of [true, false]) {
      const memoria = almacenFalso();
      let comprobante: string | null = "/verificar.html?demo=1";
      guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "abierta", resultado: null, comprobante: null, guardado: Date.now() });
      const { mundo } = await montarPersona({ ...sorteada(gano), ahora: () => Date.now(), resultado: async () => ({ ganadoras: [], comprobante }) }, memoria);
      const enlace = (): string | null | undefined => mundo.raiz.querySelector("#cmp-estado a")?.getAttribute("href");
      expect(enlace()).toBe(comprobante);
      comprobante = null;
      vi.setSystemTime(Date.now() + 25 * 3_600_000);
      await mundo.volver();
      expect(enlace(), String(gano)).toBe("/verificar.html?demo=1");
      if (gano) expect(leerMemoria(memoria, SALA, Date.now())?.comprobante).toBe("/verificar.html?demo=1");
    }
  });

  it("quien ganó y vuelve a abrir el enlace ve de nuevo Ganaste por lo que recuerda, sin pedir Google", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "sorteada", resultado: "gano", comprobante: null, guardado: AHORA });
    const { mundo, g } = await montarPersona({ ...sorteada(true) }, memoria);
    expect(g.montajes).toHaveLength(0);
    expect(texto(mundo, "#cmp-estado h1")).toBe("Ganaste");
  });
});

describe("una campaña de siempre, sin la entrada de personas, es la de siempre", () => {
  it("la previa ofrece Entrar con Google, con la nota de la cuenta y sin ningún lugar para el botón de Google del sitio", async () => {
    const mundo = await prepararCelular();
    expect(texto(mundo, "#cmp-saber button.primary")).toBe("Entrar con Google");
    expect(texto(mundo, "#cmp-saber .cmp-apoyo")).toBe("Te creamos una cuenta de Tinkazo.");
    expect(mundo.raiz.querySelector(".cmp-google")).toBeNull();
    const reglas = texto(mundo, "#cmp-saber .cmp-reglas") ?? "";
    expect(reglas).toContain("te manda el premio a tu cuenta de Tinkazo");
    expect(reglas).not.toContain("un código que no dice quién sos");
  });

  it("entrar lleva a Hola y el alta espera el toque en Acepto, como siempre", async () => {
    const anotar = vi.fn(async (): Promise<ResultadoDelAlta> => ({ ok: true, ya: false }));
    const mundo = await prepararCelular({ anotar });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-saber button.primary")?.click();
    await asentar();
    expect(texto(mundo, "#cmp-hola h1")).toContain("Hola");
    expect(anotar).not.toHaveBeenCalled();
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion .primary")?.click();
    await asentar();
    expect(anotar).toHaveBeenCalledTimes(1);
  });

  it("Ganaste dice lo de siempre y Recibir mi premio va a recibir", async () => {
    const recibir = vi.fn();
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: `G${"A".repeat(55)}`, fase: "sorteada", resultado: "gano", comprobante: null, guardado: AHORA });
    const mundo = await prepararCelular({
      memoria,
      recibir,
      sala: SALA,
      publico: async () => ({ ...publico(), fase: "sorteada" }),
      yo: async () => ({ ...propio("sorteada"), gano: true }),
    });
    expect(texto(mundo, "#cmp-estado .cmp-apoyo")).toBe("Para recibirlo, dejá tu cuenta lista. Vas a necesitar abrir tu correo.");
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-estado .primary")?.click();
    await asentar();
    expect(recibir).toHaveBeenCalledTimes(1);
    expect(texto(mundo, "#cmp-estado h1")).toBe("Ganaste");
  });
});

describe("una campaña de personas: olvidar a la persona en este celular", () => {
  const anotada = (): Storage => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
    return memoria;
  };
  const olvidar = (mundo: Mundo): HTMLButtonElement | null => mundo.raiz.querySelector<HTMLButtonElement>(".cmp-olvidar");
  const confirmarOlvido = (mundo: Mundo): HTMLButtonElement | null => mundo.raiz.querySelector<HTMLButtonElement>(".cmp-olvidar-si");
  const cancelarOlvido = (mundo: Mundo): HTMLButtonElement | null => mundo.raiz.querySelector<HTMLButtonElement>(".cmp-olvidar-no");
  const avisoDeOlvido = (mundo: Mundo): string => texto(mundo, "#cmp-saber .cmp-olvidar-aviso") ?? "";

  it("No soy yo pide confirmación y, al confirmar, sale de la sesión, borra el recuerdo y avisa que la anotación sigue", async () => {
    const memoria = anotada();
    const salir = vi.fn(async () => undefined);
    const { mundo } = await montarPersona({ sala: SALA, salir }, memoria);
    expect(texto(mundo, "#cmp-adentro h1")).toBe("Ya estabas en la lista");
    expect(olvidar(mundo)?.textContent).toBe("No soy yo");
    olvidar(mundo)?.click();
    await asentar();
    // El primer toque no suelta nada: pregunta.
    expect(salir).not.toHaveBeenCalled();
    expect(leerMemoria(memoria, SALA, AHORA)).not.toBeNull();
    expect(confirmarOlvido(mundo)?.textContent).toBe("Usar otra cuenta");
    confirmarOlvido(mundo)?.click();
    await asentar();
    expect(salir).toHaveBeenCalledTimes(1);
    expect(leerMemoria(memoria, SALA, AHORA)).toBeNull();
    expect(mundo.raiz.querySelector("#cmp-saber .cmp-google")).not.toBeNull();
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).toBe(true);
    expect(avisoDeOlvido(mundo)).toBe(TEXTOS_CAMPANA.es.cpOlvidarAviso);
  });

  it("Cancelar deja todo como estaba: no suelta la sesión ni borra el recuerdo", async () => {
    const memoria = anotada();
    const salir = vi.fn(async () => undefined);
    const { mundo } = await montarPersona({ sala: SALA, salir }, memoria);
    olvidar(mundo)?.click();
    await asentar();
    expect(cancelarOlvido(mundo)?.textContent).toBe("Cancelar");
    cancelarOlvido(mundo)?.click();
    await asentar();
    expect(salir).not.toHaveBeenCalled();
    expect(leerMemoria(memoria, SALA, AHORA)).not.toBeNull();
    expect(olvidar(mundo)?.textContent).toBe("No soy yo");
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).toBe(false);
  });

  it("después de usar otra cuenta, si la sala dice que esa persona ya estaba, la pantalla dice Ya estabas en la lista", async () => {
    const memoria = anotada();
    const anotar = vi.fn(async (): Promise<ResultadoDelAlta> => ({ ok: true, ya: true }));
    const { mundo, g } = await montarPersona({ sala: SALA, anotar }, memoria);
    olvidar(mundo)?.click();
    await asentar();
    confirmarOlvido(mundo)?.click();
    await asentar();
    expect(avisoDeOlvido(mundo)).toBe("Listo. Quien ya se anotó sigue en la lista y puede volver a entrar con su cuenta.");
    expect(TEXTOS_CAMPANA.en.cpOlvidarAviso).toBe("Done. Whoever signed up stays on the list and can sign in again with that account.");
    // Con la misma cuenta de Google la sala la reconoce y la pantalla dice que ya estaba.
    await entrarYAceptar(mundo, g);
    expect(anotar).toHaveBeenCalledTimes(1);
    expect(texto(mundo, "#cmp-adentro h1")).toBe("Ya estabas en la lista");
  });

  it("Cancelar va primero y Usar otra cuenta después, también al tabular", async () => {
    const { mundo } = await montarPersona({ sala: SALA }, anotada());
    olvidar(mundo)?.click();
    await asentar();
    const botones = [...mundo.raiz.querySelectorAll<HTMLButtonElement>(".cmp-olvidar-pregunta button")];
    expect(botones.map((b) => b.textContent)).toEqual(["Cancelar", "Usar otra cuenta"]);
    expect(botones.every((b) => b.tabIndex === 0)).toBe(true);
  });

  it("Cancelar y volver a pedir: la segunda pregunta también recibe el foco", async () => {
    const { mundo } = await montarPersona({ sala: SALA }, anotada());
    olvidar(mundo)?.click();
    await asentar();
    cancelarOlvido(mundo)?.click();
    await asentar();
    olvidar(mundo)?.click();
    await asentar();
    const pregunta = mundo.raiz.querySelector<HTMLElement>(".cmp-olvidar-pregunta");
    expect(pregunta).not.toBeNull();
    expect(document.activeElement).toBe(pregunta);
  });

  it("con la pregunta abierta, una consulta que repinta la pantalla de anotada no la cierra ni le saca el foco", async () => {
    let cierra = propio().cierraMs;
    const { mundo } = await montarPersona({ sala: SALA, yo: async () => ({ ...propio(), cierraMs: cierra }) }, anotada());
    olvidar(mundo)?.click();
    await asentar();
    const pregunta = (): HTMLElement | null => mundo.raiz.querySelector<HTMLElement>(".cmp-olvidar-pregunta");
    const antes = pregunta();
    expect(document.activeElement).toBe(antes);
    // Quien organiza mueve el cierre: la pantalla se pinta de nuevo, y la pregunta sigue donde estaba.
    cierra += 900_000;
    await mundo.disparar(15_000);
    expect(pregunta()).not.toBeNull();
    expect(pregunta()).not.toBe(antes);
    expect(document.activeElement).toBe(pregunta());
    // Con el foco en una de las dos acciones, el repintado lo deja en la pregunta, un paso antes de Cancelar.
    cancelarOlvido(mundo)?.focus();
    expect(document.activeElement).toBe(cancelarOlvido(mundo));
    cierra += 900_000;
    await mundo.disparar(15_000);
    expect(document.activeElement).toBe(pregunta());
  });

  it("el foco sigue a lo que aparece: la pregunta al pedir, No soy yo al cancelar y el aviso al confirmar", async () => {
    const { mundo } = await montarPersona({ sala: SALA }, anotada());
    olvidar(mundo)?.click();
    await asentar();
    // La pregunta es un grupo con nombre que recibe el foco: así la lee un lector de pantalla.
    const pregunta = mundo.raiz.querySelector<HTMLElement>(".cmp-olvidar-pregunta");
    expect(pregunta?.getAttribute("role")).toBe("group");
    expect(pregunta?.getAttribute("aria-labelledby")).toBe(pregunta?.querySelector("p")?.id);
    expect(document.activeElement).toBe(pregunta);
    cancelarOlvido(mundo)?.click();
    await asentar();
    expect(document.activeElement).toBe(olvidar(mundo));
    olvidar(mundo)?.click();
    await asentar();
    confirmarOlvido(mundo)?.click();
    await asentar();
    const aviso = mundo.raiz.querySelector<HTMLElement>("#cmp-saber .cmp-olvidar-aviso");
    expect(aviso).not.toBeNull();
    expect(document.activeElement).toBe(aviso);
  });

  it("Usar otra cuenta vale una sola vez: mientras sale la sesión, ni otro toque ni Cancelar cambian nada", async () => {
    const memoria = anotada();
    let terminar: () => void = () => undefined;
    const salir = vi.fn(
      () =>
        new Promise<void>((resolver) => {
          terminar = resolver;
        }),
    );
    const { mundo } = await montarPersona({ sala: SALA, salir }, memoria);
    olvidar(mundo)?.click();
    await asentar();
    confirmarOlvido(mundo)?.click();
    await asentar();
    // La sesión todavía está saliendo: las dos acciones siguen a la vista, apagadas.
    expect(confirmarOlvido(mundo)?.disabled).toBe(true);
    expect(cancelarOlvido(mundo)?.disabled).toBe(true);
    confirmarOlvido(mundo)?.click();
    cancelarOlvido(mundo)?.click();
    await asentar();
    expect(salir).toHaveBeenCalledTimes(1);
    expect(olvidar(mundo)).toBeNull();
    terminar();
    await asentar();
    expect(leerMemoria(memoria, SALA, AHORA)).toBeNull();
    expect(avisoDeOlvido(mundo)).toBe(TEXTOS_CAMPANA.es.cpOlvidarAviso);
  });

  it("después del cierre ninguna pantalla lo ofrece: ni la lista cerrada, ni Ganaste, ni Salió otra persona", async () => {
    // La sala no deja entrar de nuevo con la lista cerrada: quien olvidara su celular perdería su código para siempre.
    const cerrada = await montarPersona({ sala: SALA, yo: async () => propio("cerrada"), publico: async () => ({ ...publico(), fase: "cerrada" }) }, anotada());
    expect(texto(cerrada.mundo, "#cmp-adentro h1")).toBe("Ya estabas en la lista");
    expect(olvidar(cerrada.mundo)).toBeNull();
    document.body.innerHTML = "";
    const sellada = await montarPersona({ sala: SALA, yo: async () => propio("sellada"), publico: async () => ({ ...publico(), fase: "sellada" }) }, anotada());
    expect(olvidar(sellada.mundo)).toBeNull();
    for (const gano of [true, false]) {
      document.body.innerHTML = "";
      const memoria = almacenFalso();
      guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "sorteada", resultado: gano ? "gano" : "otra", comprobante: null, guardado: AHORA });
      const { mundo } = await montarPersona({
        sala: SALA,
        publico: async () => ({ ...publico(), fase: "sorteada" }),
        yo: async () => ({ ...propio("sorteada"), gano }),
        resultado: async () => ({ ganadoras: [LINEA], comprobante: "/verificar.html?demo=1" }),
      }, memoria);
      expect(texto(mundo, "#cmp-estado h1")).toBe(gano ? "Ganaste" : "Salió otra persona.");
      expect(olvidar(mundo)).toBeNull();
    }
  });

  it("en inglés la confirmación, sus acciones y el aviso están traducidos", async () => {
    const { mundo } = await montarPersona({
      sala: SALA,
      idioma: () => "en",
      tx: (clave) => TEXTOS_CAMPANA.en[clave as keyof typeof TEXTOS_CAMPANA.en] ?? clave,
    }, anotada());
    expect(olvidar(mundo)?.textContent).toBe("Not me");
    olvidar(mundo)?.click();
    await asentar();
    expect(texto(mundo, "#cmp-adentro .cmp-olvidar-pregunta > p")).toBe(TEXTOS_CAMPANA.en.cpOlvidarPregunta);
    expect(confirmarOlvido(mundo)?.textContent).toBe(TEXTOS_CAMPANA.en.cpOtraCuenta);
    expect(cancelarOlvido(mundo)?.textContent).toBe(TEXTOS_CAMPANA.en.cpOlvidarNo);
    confirmarOlvido(mundo)?.click();
    await asentar();
    expect(avisoDeOlvido(mundo)).toBe(TEXTOS_CAMPANA.en.cpOlvidarAviso);
  });

  it("una campaña de cuentas no ofrece olvidar a nadie", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: `G${"A".repeat(55)}`, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
    const mundo = await prepararCelular({ sala: SALA, memoria });
    expect(texto(mundo, "#cmp-adentro h1")).toBe("Ya estabas en la lista");
    expect(olvidar(mundo)).toBeNull();
  });
});

describe("una campaña de personas: quien abre el enlace sin recuerdo en este navegador", () => {
  /** El sorteo ya se hizo y este navegador no recuerda nada de la campaña (otro almacenamiento, o el recuerdo venció). */
  const despues = (fase: "cerrada" | "sellada" | "sorteada", cambios: Partial<DepsDelCelular> = {}): Partial<DepsDelCelular> => ({
    sala: SALA,
    publico: async () => ({ ...publico(), fase }),
    resultado: async () => ({ ganadoras: [LINEA], comprobante: "/verificar.html?demo=1" }),
    ...cambios,
  });
  const dice = (mundo: Mundo): string => texto(mundo, "#cmp-estado") ?? "";

  it("con la llave de este celular consulta lo propio aunque no haya sesión, y quien ganó ve Ganaste con su código", async () => {
    const yo = vi.fn(async () => ({ ...propio("sorteada"), gano: true, codigo: "4821" }));
    const { mundo } = await montarPersona(despues("sorteada", { llaveGuardada: () => true, yo }));
    expect(yo).toHaveBeenCalled();
    expect(texto(mundo, "#cmp-estado h1")).toBe("Ganaste");
    expect(texto(mundo, "#cmp-estado .cmp-codigo")).toBe("4821");
  });

  it("con Ganaste a la vista, si la sala dice que ese celular quedó atrás, se van el festejo y el código en esa misma consulta", async () => {
    let yo: EstadoPropio = { ...propio("sorteada"), gano: true, codigo: "4821" };
    const { mundo } = await montarPersona(despues("sorteada", { llaveGuardada: () => true, yo: async () => yo }));
    expect(dice(mundo)).toContain("4821");
    yo = { ...propio("sorteada"), gano: true, mira: true };
    await mundo.volver();
    expect(dice(mundo)).not.toMatch(/Ganaste|4821/u);
    expect(dice(mundo)).toContain(TEXTOS_CAMPANA.es.cpPreguntaEnStand);
  });

  it("si el código pasa a estar en otro celular, o se pide verlo acá, Ganaste se pinta de nuevo. Con lo mismo, no", async () => {
    const yo = async (): Promise<EstadoPropio> => ({ ...propio("sorteada"), gano: true, codigo: "4821" });
    const { mundo } = await montarPersona(despues("sorteada", { llaveGuardada: () => true, yo }));
    const persona = mundo.deps.persona as NonNullable<DepsDelCelular["persona"]>;
    const pintado = (): Element | null | undefined => mundo.raiz.querySelector("#cmp-estado")?.firstElementChild;
    let enOtro = false;
    persona.codigoEnOtro = () => enOtro;
    await mundo.volver();
    const antes = pintado();
    await mundo.volver();
    expect(pintado()).toBe(antes);
    enOtro = true;
    await mundo.volver();
    expect(texto(mundo, "#cmp-estado h1")).toBe("Ganaste");
    expect(pintado()).not.toBe(antes);
  });

  it("con el pase del enlace vencido, la llave igual lo reconoce: el pase es para anotarse", async () => {
    const yo = async () => ({ ...propio("sorteada"), gano: true, codigo: "4821" });
    const { mundo } = await montarPersona(despues("sorteada", { llaveGuardada: () => true, yo, publico: async () => ({ ...publico(), fase: "sorteada", pase: "vencido" }) }));
    expect(texto(mundo, "#cmp-estado h1")).toBe("Ganaste");
  });

  it("sin la llave no consulta nada: dice que el sorteo ya se hizo y manda a preguntar en el stand", async () => {
    const yo = vi.fn(async () => ({ ...propio("sorteada"), gano: true }));
    const { mundo } = await montarPersona(despues("sorteada", { yo }));
    expect(yo).not.toHaveBeenCalled();
    expect(dice(mundo)).toContain(TEXTOS_CAMPANA.es.cpSorteado);
    expect(dice(mundo)).toContain(TEXTOS_CAMPANA.es.cpPreguntaEnStand);
    expect(dice(mundo)).not.toContain("Ganaste");
    expect(dice(mundo)).not.toContain("otra persona");
    expect(mundo.raiz.querySelector("#cmp-estado a")?.getAttribute("href")).toBe("/verificar.html?demo=1");
  });

  it("la línea del stand sale también en inglés", async () => {
    const { mundo } = await montarPersona(despues("sorteada", {
      idioma: () => "en",
      tx: (clave) => TEXTOS_CAMPANA.en[clave as keyof typeof TEXTOS_CAMPANA.en] ?? clave,
    }));
    expect(dice(mundo)).toContain(TEXTOS_CAMPANA.en.cpPreguntaEnStand);
  });

  it("con la llave de otra persona, o sin respuesta de la sala, cae en la misma pantalla y nunca dice que salió otra persona", async () => {
    const otra = await montarPersona(despues("sorteada", { llaveGuardada: () => true, yo: async () => ({ ...propio("sorteada"), anotada: false }) }));
    expect(dice(otra.mundo)).toContain(TEXTOS_CAMPANA.es.cpPreguntaEnStand);
    expect(dice(otra.mundo)).not.toContain("otra persona");
    // Sin respuesta, la página repite la consulta con tope antes de pintar esa pantalla (`celular-llave.test.ts`).
    const caida = await montarPersona(despues("sorteada", { llaveGuardada: () => true, yo: async () => "red" }));
    expect(dice(caida.mundo)).toBe("");
    for (let intento = 1; intento < INTENTOS_POR_LA_LLAVE; intento += 1) {
      await caida.mundo.disparar(15_000);
      await asentar();
    }
    expect(dice(caida.mundo)).toContain(TEXTOS_CAMPANA.es.cpPreguntaEnStand);
    expect(dice(caida.mundo)).not.toContain("otra persona");
  });

  it("si la lista de elegidas no llega, quien ganó igual ve Ganaste con su código: la sala ya dijo que ganó", async () => {
    const yo = async () => ({ ...propio("sorteada"), gano: true, codigo: "4821" });
    for (const resultado of [
      async (): Promise<null> => null,
      async (): Promise<never> => {
        throw new Error("red");
      },
    ]) {
      document.body.innerHTML = "";
      const { mundo } = await montarPersona(despues("sorteada", { llaveGuardada: () => true, yo, resultado }));
      expect(texto(mundo, "#cmp-estado h1")).toBe("Ganaste");
      expect(texto(mundo, "#cmp-estado .cmp-codigo")).toBe("4821");
    }
  });

  it("si la lista de elegidas no llega, quien no ganó ve que salió otra persona y nunca queda en Cargando", async () => {
    const yo = async () => ({ ...propio("sorteada"), gano: false });
    const { mundo } = await montarPersona(despues("sorteada", { llaveGuardada: () => true, yo, resultado: async () => null }));
    expect(texto(mundo, "#cmp-estado h1")).toBe("Salió otra persona.");
  });

  it("si la lista de elegidas no llega y la sala no sabe de quién es la llave, dice que el sorteo ya se hizo", async () => {
    const yo = async () => ({ ...propio("sorteada"), anotada: false });
    const { mundo } = await montarPersona(despues("sorteada", { llaveGuardada: () => true, yo, resultado: async () => null }));
    expect(dice(mundo)).toContain(TEXTOS_CAMPANA.es.cpPreguntaEnStand);
    expect(dice(mundo)).not.toContain("otra persona");
  });

  it("con la lista cerrada y la llave, quien ya estaba anotada ve que sigue en la lista y no que se cerró", async () => {
    const { mundo } = await montarPersona(despues("cerrada", { llaveGuardada: () => true, yo: async () => propio("cerrada") }));
    expect(texto(mundo, "#cmp-adentro h1")).toBe("Ya estabas en la lista");
  });

  it("con la inscripción abierta no consulta por la llave: sigue la previa de siempre", async () => {
    const yo = vi.fn(async () => propio("abierta"));
    const { mundo } = await montarPersona({ sala: SALA, llaveGuardada: () => true, yo });
    expect(yo).not.toHaveBeenCalled();
    expect(mundo.raiz.querySelector("#cmp-saber .cmp-google")).not.toBeNull();
  });

  it("una campaña de cuentas dice lo de siempre: sin la línea del stand", async () => {
    const mundo = await prepararCelular({ sala: SALA, publico: async () => ({ ...publico(), fase: "sorteada" }), resultado: async () => ({ ganadoras: [], comprobante: null }) });
    expect(texto(mundo, "#cmp-estado")).toContain(TEXTOS_CAMPANA.es.cpSorteado);
    expect(texto(mundo, "#cmp-estado")).not.toContain(TEXTOS_CAMPANA.es.cpPreguntaEnStand);
  });
});
