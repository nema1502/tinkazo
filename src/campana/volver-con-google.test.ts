// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hayLlaveDelCelular, llaveDelCelular } from "../equipos/celular";
import { guardarSesionPropia, sesionPropia } from "../ingreso/sesion-propia";
import type { EstadoPropio, EstadoPublico } from "./celular";
import { loadSessionKind, saveSessionKind } from "../stellar/session-store";
import { cobraEnEsteCelular } from "../ui/cobro-prestado";
import { elPaseDe, guardarElPase } from "../ui/premio-esperando-guardado";
import { depsDePersona } from "./conectar-persona";
import { campanaDeEjemplo } from "./ejemplo";
import { ANUNCIO_MS, MIRAR_EL_SELLO_MS } from "./en-vivo";
import { DURA_EL_ANUNCIO_MS } from "./ganaste-dolares";
import { pintarTermino } from "./despues";
import { claveDeMemoria, leerMemoria } from "./memoria";
import { TEXTOS_CAMPANA } from "./textos";
import { TEXTOS_DE_VOLVER } from "./volver-con-google";

/**
 * Con la lista cerrada, quien se anotó vuelve a lo suyo entrando con su Google desde cualquier celular (issue 848). La conexión de verdad
 * de una campaña de personas, con la sala y el botón de Google de mentira. Lo que hace la sala está en `premio-de-la-persona.test.ts`.
 */
const SALA = "ABCDEFGH";
const AHORA = 1_800_000_000_000;
const token = `x.${btoa(JSON.stringify({ name: "Ana" }))}.y`;

let pedidos: { url: string; cuerpo: Record<string, unknown> }[] = [];
let alta: () => Response = () => new Response(JSON.stringify({ anotada: true, ya: true }));
let vuelve: boolean | "premio" = true;
let yo: Record<string, unknown> = {};
let comprobante = "";
let fase = "sorteada";
/** La sala no contesta. */
let sinRed = false;
/** Si la página está a la vista, y lo que corre cuando la persona vuelve a ella. */
let aLaVista = true;
let vueltas: (() => void)[] = [];
let raiz: HTMLElement;

function montar(o: { enApp?: boolean } = {}) {
  const google = { entrega: (_: string): void => undefined, falla: (): void => undefined, toque: (): void => undefined, montados: 0, sacados: 0 };
  const recargar = vi.fn();
  const deps = depsDePersona({
    base: {
      tx: (clave) => TEXTOS_CAMPANA.es[clave] ?? clave,
      idioma: () => "es",
      enApp: o.enApp ?? false,
      ahora: () => Date.now(),
      cada: () => () => undefined,
      visible: () => aLaVista,
      alVolver: (f) => {
        vueltas.push(f);
        return () => undefined;
      },
      vibrar: () => undefined,
      movimientoReducido: () => true,
    },
    campana: campanaDeEjemplo(AHORA),
    servicio: "https://servicio.example.org",
    sala: SALA,
    clave: "abcdefghijklmnopqrstuv",
    pase: null,
    google: {
      montar: (contenedor, alEntrar, alFallar, _espera, alTocar) => {
        const b = document.createElement("button");
        b.className = "google-falso";
        contenedor.append(b);
        google.montados++;
        google.entrega = alEntrar;
        google.falla = () => alFallar("google");
        google.toque = () => alTocar?.();
        return () => {
          google.sacados++;
          contenedor.replaceChildren();
        };
      },
    },
    memoria: localStorage,
    red: "mainnet",
    enLinea: () => true,
    enlace: () => "https://tinkazo.example.org/participar.html",
    recargar,
    dep: {
      azar: () => 0.5,
      fetch: async (url, init) => {
        const cuerpo = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
        pedidos.push({ url: String(url), cuerpo });
        if (sinRed) throw new Error("sin red");
        if (String(url).includes("/estado")) return new Response(JSON.stringify({ fase, total: 3, cierraMs: AHORA, pase: "vencido", perfil: true, ...(vuelve ? { vuelve } : {}) }));
        if (String(url).endsWith("/yo")) return new Response(JSON.stringify({ fase, total: 3, cierraMs: AHORA, anotada: false, ...yo }));
        if (String(url).endsWith("/resultado")) return new Response(JSON.stringify({ sorteo: "1", ganadoras: [], comprobante }));
        return alta();
      },
    },
  });
  const pintar = async (pantalla: string): Promise<void> => {
    deps.persona?.alPintar?.(raiz, pantalla);
    await vi.dynamicImportSettled();
  };
  return { deps, google, recargar, pintar };
}
const barra = (): HTMLElement | null => document.getElementById("cmp-volver");
const dice = (): string => barra()?.querySelector("p")?.textContent ?? "";
const botones = (): HTMLButtonElement[] => [...(barra()?.querySelectorAll("button") ?? [])];
/** No soy yo, sacar de este celular, y que sí a la pregunta. */
const sacarlo = (): void => {
  botones()[0]?.click();
  botones().find((b) => b.textContent === TEXTOS_DE_VOLVER.es.sacarSi)?.click();
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = '<main><section id="cmp-estado"></section></main>';
  raiz = document.querySelector("main") as HTMLElement;
  pedidos = [];
  vuelve = true;
  yo = {};
  comprobante = "";
  fase = "sorteada";
  sinRed = false;
  aLaVista = true;
  vueltas = [];
  alta = () => new Response(JSON.stringify({ anotada: true, ya: true }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("volver a lo suyo con la lista cerrada", () => {
  it("donde la página no sabe quién es, ofrece entrar con Google y vuelve a empezar con lo de esa persona", async () => {
    localStorage.setItem(claveDeMemoria(SALA), JSON.stringify({ cuenta: "persona", fase: "sorteada", resultado: "otra", comprobante: null, guardado: Date.now() }));
    const { deps, google, recargar, pintar } = montar();
    expect(((await deps.publico()) as EstadoPublico).vuelve).toBe(true);
    await pintar("sorteada");
    expect(dice()).toBe("¿Te anotaste? Entrá con la misma cuenta y mirá lo tuyo.");
    expect(barra()?.classList.contains("cmp-volver-abajo")).toBe(true);
    google.entrega(token);
    await vi.waitFor(() => expect(recargar).toHaveBeenCalledOnce());
    const pedido = pedidos.at(-1);
    expect(new URL(pedido?.url ?? "").pathname).toBe(`/v1/sala/${SALA}/campana/alta`);
    // Va con la llave de este celular, que queda guardada, y sin el permiso de guardar nada nuevo de la persona.
    expect(hayLlaveDelCelular(SALA, localStorage)).toBe(true);
    expect(pedido?.cuerpo).toMatchObject({ google: token, llave: llaveDelCelular(SALA, localStorage) });
    expect(pedido?.cuerpo).not.toHaveProperty("perfil");
    // Lo que recordaba de la persona de antes se fue, y el token no quedó en ningún lado.
    expect(localStorage.getItem(claveDeMemoria(SALA))).toBeNull();
    expect(JSON.stringify({ ...localStorage })).not.toContain(token);
  });

  it("con la cara nueva, el muñeco de quien estaba se olvida y el nombre de quien vuelve pasa por la pestaña", async () => {
    for (const [cara, queda] of [["1", "Ana"], ["", null]] as const) {
      vi.stubEnv("VITE_ANOTARSE_NUEVO", cara);
      sessionStorage.setItem(`tinkazo.cara2.${SALA}`, "{}");
      const { deps, google, recargar, pintar } = montar();
      await deps.publico();
      await pintar("sorteada");
      google.entrega(token);
      await vi.waitFor(() => expect(recargar).toHaveBeenCalledOnce());
      expect(sessionStorage.getItem(`tinkazo.cara2.${SALA}.vuelve`)).toBe(queda);
      expect(sessionStorage.getItem(`tinkazo.cara2.${SALA}`)).toBe(cara === "1" ? null : "{}");
      sessionStorage.clear();
      raiz.querySelector("#cmp-volver")?.remove();
    }
  });

  it("pintar de nuevo la misma pantalla no toca el botón de Google: su ventana puede estar abierta", async () => {
    const { deps, google, pintar } = montar();
    await deps.publico();
    await pintar("cerrada");
    const boton = barra()?.querySelector(".google-falso");
    await pintar("cerrada");
    await pintar("sorteada");
    expect(barra()?.querySelector(".google-falso")).toBe(boton);
    expect([google.montados, google.sacados]).toEqual([1, 0]);
    await pintar("termino");
    expect(barra()).toBeNull();
    expect(google.sacados).toBe(1);
  });

  it("si esa cuenta no está en este sorteo lo dice y deja elegir otra", async () => {
    alta = () => new Response(JSON.stringify({ error: "cerrada" }), { status: 409 });
    const { deps, google, recargar, pintar } = montar();
    await deps.publico();
    await pintar("sorteada");
    google.entrega(token);
    await vi.waitFor(() => expect(dice()).toBe(TEXTOS_DE_VOLVER.es.noEsta));
    expect(recargar).not.toHaveBeenCalled();
    expect(barra()?.querySelector(".google-falso")).not.toBeNull();
  });

  it("si Google no abre, Probar de nuevo lo vuelve a armar", async () => {
    const { deps, google, pintar } = montar();
    await deps.publico();
    await pintar("sorteada");
    google.falla();
    expect(dice()).toBe(TEXTOS_CAMPANA.es.cpErrGoogle);
    const otra = barra()?.querySelector("button");
    expect(otra?.textContent).toBe("Probar de nuevo");
    otra?.click();
    expect(google.montados).toBe(2);
    expect(dice()).toBe(TEXTOS_DE_VOLVER.es.titulo);
  });

  it("con el resultado de alguien a la vista, la otra persona del mismo celular entra con un botón al pie", async () => {
    const { deps, google, pintar } = montar();
    await deps.publico();
    await pintar("gano");
    expect(google.montados).toBe(0);
    const boton = barra()?.querySelector("button");
    expect(boton?.textContent).toBe("No soy yo");
    boton?.click();
    expect(dice()).toBe(TEXTOS_DE_VOLVER.es.titulo);
    expect(document.activeElement).toBe(barra()?.querySelector("p"));
    expect(google.montados).toBe(1);
  });

  it("mientras el celular cuenta 3, 2, 1 no aparece nada para tocar, y cuando dice cómo salió sí", async () => {
    for (const [volvio, boton] of [[false, "No soy yo"], [true, TEXTOS_DE_VOLVER.es.sacar]] as const) {
      if (volvio) localStorage.setItem(`tinkazo.volvio.${SALA}`, "");
      for (const pantalla of ["gano", "otra"]) {
        // La campaña se abre por primera vez cuando el sorteo ya se hizo: esta pestaña nunca lo esperó.
        sessionStorage.clear();
        document.body.innerHTML = '<main><section id="cmp-estado" hidden></section><section id="cmp-adentro" class="cmp-adentro cmp-regresiva cmp-momento"></section></main>';
        raiz = document.querySelector("main") as HTMLElement;
        const { deps, pintar } = montar(), cuenta = raiz.querySelector("#cmp-adentro") as HTMLElement;
        await deps.publico();
        await pintar(pantalla);
        expect(raiz.querySelectorAll("button"), pantalla).toHaveLength(0);
        cuenta.hidden = true;
        await pintar(pantalla);
        expect(botones().map((b) => b.textContent), pantalla).toEqual([boton]);
      }
    }
  });

  it("durante el anuncio no aparece nada, tampoco al recargar, y cuando termina sí", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    for (const [antes, pantalla] of [["adentro", "gano"], ["adentro", "otra"], ["previa", "sorteada"]] as const) {
      sessionStorage.clear();
      // La página de antes y la recargada pusieron cada una la suya.
      for (const una of raiz.querySelectorAll("#cmp-volver")) una.remove();
      const m = montar();
      await m.deps.publico();
      await m.pintar(antes);
      await m.pintar(pantalla);
      expect(barra(), pantalla).toBeNull();
      await vi.advanceTimersByTimeAsync(ANUNCIO_MS - 1_000);
      expect(barra(), pantalla).toBeNull();
      // Recarga: es otra página en la misma pestaña.
      const otra = montar();
      await otra.deps.publico();
      await otra.pintar(pantalla);
      expect(barra(), pantalla).toBeNull();
      await vi.advanceTimersByTimeAsync(1_000);
      await vi.dynamicImportSettled();
      expect(barra(), pantalla).not.toBeNull();
    }
    expect(ANUNCIO_MS).toBe(DURA_EL_ANUNCIO_MS);
  });

  it("con la lista sellada no aparece nada: mira sola si el sorteo terminó y lo ofrece después del anuncio", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    fase = "sellada";
    const { deps, pintar } = montar();
    await deps.publico();
    await pintar("cerrada");
    await vi.advanceTimersByTimeAsync(3 * MIRAR_EL_SELLO_MS);
    expect(barra()).toBeNull();
    fase = "sorteada";
    await vi.advanceTimersByTimeAsync(MIRAR_EL_SELLO_MS);
    await vi.dynamicImportSettled();
    expect(barra()).toBeNull();
    await vi.advanceTimersByTimeAsync(ANUNCIO_MS);
    await vi.dynamicImportSettled();
    expect(dice()).toBe(TEXTOS_DE_VOLVER.es.titulo);
  });

  it("con la lista cerrada y sin sellar está, y si se sella con la página abierta se va sola hasta que termine el anuncio", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    fase = "cerrada";
    const { deps, google, pintar } = montar();
    await deps.publico();
    await pintar("cerrada");
    const boton = barra()?.querySelector(".google-falso");
    expect(boton).not.toBeNull();
    // Mientras no se selle, mirar no toca el botón: su ventana puede estar abierta.
    await vi.advanceTimersByTimeAsync(2 * MIRAR_EL_SELLO_MS);
    await vi.dynamicImportSettled();
    expect(barra()?.querySelector(".google-falso")).toBe(boton);
    fase = "sellada";
    await vi.advanceTimersByTimeAsync(MIRAR_EL_SELLO_MS);
    await vi.dynamicImportSettled();
    expect(barra()).toBeNull();
    fase = "sorteada";
    await vi.advanceTimersByTimeAsync(MIRAR_EL_SELLO_MS);
    await vi.dynamicImportSettled();
    expect(barra()).toBeNull();
    expect(google.montados).toBe(1);
    await vi.advanceTimersByTimeAsync(ANUNCIO_MS);
    await vi.dynamicImportSettled();
    expect(dice()).toBe(TEXTOS_DE_VOLVER.es.titulo);
  });

  it("sacar a quien volvió tampoco aparece con la lista sellada ni durante el anuncio", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    llaveDelCelular(SALA, localStorage);
    localStorage.setItem(`tinkazo.volvio.${SALA}`, "");
    fase = "cerrada";
    const { deps, pintar } = montar();
    await deps.publico();
    await pintar("adentro");
    expect(botones().map((b) => b.textContent)).toEqual([TEXTOS_DE_VOLVER.es.sacar]);
    // Que se selló lo dice la consulta de lo propio, que es la que hace esa pantalla.
    fase = "sellada";
    await deps.yo();
    await pintar("adentro");
    expect(barra()).toBeNull();
    fase = "sorteada";
    await deps.yo();
    for (const pantalla of ["gano", "otra"]) {
      await pintar(pantalla);
      expect(barra(), pantalla).toBeNull();
    }
    await vi.advanceTimersByTimeAsync(ANUNCIO_MS);
    await vi.dynamicImportSettled();
    expect(botones().map((b) => b.textContent)).toEqual([TEXTOS_DE_VOLVER.es.sacar]);
  });

  it("con la lista cerrada, si la sala deja de contestar la entrada se va, y vuelve cuando contesta que sigue sin sellar", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    fase = "cerrada";
    const { deps, pintar } = montar();
    await deps.publico();
    await pintar("cerrada");
    expect(barra()).not.toBeNull();
    sinRed = true;
    await vi.advanceTimersByTimeAsync(MIRAR_EL_SELLO_MS);
    await vi.dynamicImportSettled();
    expect(barra()).toBeNull();
    sinRed = false;
    await vi.advanceTimersByTimeAsync(MIRAR_EL_SELLO_MS);
    await vi.dynamicImportSettled();
    expect(barra()).not.toBeNull();
  });

  it("al volver a la página después de un rato, la entrada se va y pregunta en el momento si la lista se selló", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    fase = "cerrada";
    const { deps, google, pintar } = montar();
    await deps.publico();
    await pintar("cerrada");
    const vuelve = (): void => {
      aLaVista = true;
      for (const f of vueltas) f();
    };
    aLaVista = false;
    await vi.advanceTimersByTimeAsync(4 * MIRAR_EL_SELLO_MS);
    const antes = pedidos.length;
    vuelve();
    expect(barra()).toBeNull();
    expect(pedidos.length).toBe(antes + 1);
    await vi.advanceTimersByTimeAsync(0);
    await vi.dynamicImportSettled();
    expect(barra()?.querySelector(".google-falso")).not.toBeNull();
    // Con la ventana de Google abierta la página queda atrás: su botón no se toca, que perdería la respuesta.
    const boton = barra()?.querySelector(".google-falso");
    google.toque();
    aLaVista = false;
    await vi.advanceTimersByTimeAsync(4 * MIRAR_EL_SELLO_MS);
    vuelve();
    expect(barra()?.querySelector(".google-falso")).toBe(boton);
    // Y si mientras tanto se selló, no queda a la vista.
    fase = "sellada";
    aLaVista = false;
    await vi.advanceTimersByTimeAsync(4 * MIRAR_EL_SELLO_MS);
    vuelve();
    await vi.advanceTimersByTimeAsync(0);
    await vi.dynamicImportSettled();
    expect(barra()).toBeNull();
  });

  it("cuando solo quedan los premios, le habla a quien ganó, y a quien no tiene ninguno no le dice que no se anotó", async () => {
    vuelve = "premio";
    alta = () => new Response(JSON.stringify({ error: "cerrada" }), { status: 409 });
    const { deps, google, pintar } = montar();
    await deps.publico();
    await pintar("sorteada");
    expect(dice()).toBe("¿Ganaste y te falta tu premio? Entrá con la misma cuenta.");
    google.entrega(token);
    await vi.waitFor(() => expect(dice()).toBe("Con esa cuenta no hay ningún premio por recibir. Si te anotaste con otra, probá con esa."));
    raiz.querySelector("#cmp-volver")?.remove();
    const app = montar({ enApp: true });
    await app.deps.publico();
    await app.pintar("sorteada");
    expect(dice()).toBe("¿Ganaste y te falta tu premio? Abrí esta página en tu navegador y entrá con la misma cuenta.");
  });

  it("a quien ya sabía que no ganó, cuando la lista se borró le queda su pantalla: el sorteo terminó", async () => {
    const recuerda = (resultado: "gano" | "otra"): void =>
      localStorage.setItem(claveDeMemoria(SALA), JSON.stringify({ cuenta: "persona", fase: "sorteada", resultado, comprobante: null, guardado: Date.now() }));
    recuerda("otra");
    const { deps } = montar();
    // Con la lista todavía guardada, que no la reconozca es otra cosa: la llave pasó a otro celular.
    expect(await deps.yo()).toMatchObject({ anotada: false });
    vuelve = "premio";
    expect(await deps.yo()).toBe("terminada");
    // A quien la sala sigue reconociendo le dice lo suyo.
    yo = { anotada: true, gano: true, puesto: 0 };
    expect((await deps.yo()) as EstadoPropio).toMatchObject({ gano: true });
  });

  it("con la lista borrada y sin saber de quién es el celular, no se lee el premio de nadie y se puede entrar a buscar el propio", async () => {
    const premio = "40 dólares digitales de Alcancía Andina";
    for (const resultado of ["gano", "otra"] as const) {
      localStorage.setItem(claveDeMemoria(SALA), JSON.stringify({ cuenta: "persona", fase: "sorteada", resultado, comprobante: "/verificar.html?x=1", guardado: Date.now(), premio }));
      vuelve = true;
      yo = {};
      const { deps, pintar } = montar();
      const pinta = (): Promise<void> => {
        pintarTermino(raiz, deps, leerMemoria(localStorage, SALA, Date.now()));
        return pintar("termino");
      };
      // Con la lista todavía guardada no se sabe nada: el celular sigue diciendo lo que recuerda.
      expect(await deps.yo()).toMatchObject({ anotada: false });
      await pinta();
      expect(raiz.textContent).toContain(resultado === "gano" ? premio : TEXTOS_CAMPANA.es.cpOtraPersona);
      vuelve = "premio";
      // Antes de mostrar lo que recuerda, la página ya sabe que no: el premio no se ve ni un momento.
      expect(deps.persona?.tapado?.()).toBe(false);
      expect(await deps.publico()).toBe("terminada");
      expect(deps.persona?.tapado?.()).toBe(true);
      expect(await deps.yo()).toBe("terminada");
      expect(deps.persona?.tapado?.()).toBe(true);
      await pinta();
      expect(raiz.querySelector("h1")?.textContent).toBe(TEXTOS_CAMPANA.es.cpTermino);
      expect(raiz.textContent).not.toMatch(/Ganaste\b(?! y)|dólares|Salió otra/u);
      expect(raiz.querySelector("a")?.getAttribute("href")).toBe("/verificar.html?x=1");
      expect(dice()).toBe(TEXTOS_DE_VOLVER.es.premioTitulo);
      expect(barra()?.querySelector(".google-falso")).not.toBeNull();
      raiz.querySelector("#cmp-volver")?.remove();
      // Mientras su premio espera, la sala la reconoce y sigue todo igual.
      yo = { anotada: true, gano: true, puesto: 0 };
      expect(await deps.publico()).toMatchObject({ vuelve: "premio" });
      expect(deps.persona?.tapado?.()).toBe(false);
      expect((await deps.yo()) as EstadoPropio).toMatchObject({ gano: true });
      await pinta();
      expect(raiz.textContent).toContain(resultado === "gano" ? premio : TEXTOS_CAMPANA.es.cpOtraPersona);
      expect(barra()).toBeNull();
    }
  });

  it("con la sala terminada, el texto de quien ganó no manda a reclamar a quien ya cobró", () => {
    expect(TEXTOS_CAMPANA.es.cpTerminoGanaste).toBe("Este sorteo ya terminó. Si tu premio no te llegó, hablá con quien organiza.");
    expect(TEXTOS_CAMPANA.en.cpTerminoGanaste).toBe("This draw is over. If you did not get your prize, talk to the organizer.");
  });

  it("mientras haya entrado otra persona, sacarla está en todas las pantallas, también con el sorteo terminado", async () => {
    localStorage.setItem(`tinkazo.volvio.${SALA}`, "");
    const t = TEXTOS_DE_VOLVER.es;
    const { deps, recargar, pintar } = montar();
    await deps.publico();
    for (const [pantalla, boton] of [
      ["adentro", t.sacar], ["gano", t.sacar], ["otra", t.sacar], ["salio", t.sacar],
      ["lista", t.sacarOtra], ["previa", t.sacarOtra], ["hola", t.sacarOtra], ["cerrada", t.sacarOtra], ["sorteada", t.sacarOtra],
      ["termino", t.sacarOtra], ["sin-red", t.sacarOtra], ["pase", t.sacarOtra], ["llena", t.sacarOtra], ["apagada", t.sacarOtra],
    ] as const) {
      sessionStorage.clear();
      const m = montar();
      await m.deps.publico();
      await m.pintar(pantalla);
      expect(botones().at(-1)?.textContent, pantalla).toBe(boton);
      raiz.querySelector("#cmp-volver")?.remove();
    }
    // Donde además se puede entrar van las dos cosas, y la pregunta no toca el botón de Google.
    sessionStorage.clear();
    localStorage.setItem(claveDeMemoria(SALA), JSON.stringify({ cuenta: "persona", fase: "sorteada", resultado: "gano", comprobante: null, guardado: Date.now() }));
    vuelve = "premio";
    expect(await deps.yo()).toBe("terminada");
    await pintar("termino");
    expect(dice()).toBe(t.premioTitulo);
    const google = barra()?.querySelector(".google-falso");
    botones().at(-1)?.click();
    expect(document.activeElement?.textContent).toBe(t.sacarOtraPregunta);
    expect(barra()?.querySelector(".google-falso")).toBe(google);
    botones().find((b) => b.textContent === "Cancelar")?.click();
    expect(document.activeElement?.textContent).toBe(t.sacarOtra);
    botones().at(-1)?.click();
    botones().find((b) => b.textContent === t.sacarSi)?.click();
    expect(recargar).toHaveBeenCalledOnce();
    expect(localStorage.getItem(`tinkazo.volvio.${SALA}`)).toBe("nadie");
  });

  it("sacar a quien volvió espera a que termine el anuncio también con el sorteo terminado o sin conexión", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    localStorage.setItem(`tinkazo.volvio.${SALA}`, "");
    const { deps, pintar } = montar();
    fase = "cerrada";
    await deps.publico();
    await pintar("adentro");
    expect(barra()).not.toBeNull();
    // Se cortó la conexión con el sorteo por pasar: no se sabe si está pasando, y eso no gasta el rato del anuncio.
    await pintar("sin-red");
    expect(barra()).toBeNull();
    fase = "sorteada";
    await deps.yo();
    await vi.advanceTimersByTimeAsync(2 * ANUNCIO_MS);
    for (const pantalla of ["sorteada", "salio", "termino"]) {
      await pintar(pantalla);
      expect(barra(), pantalla).toBeNull();
    }
    await vi.advanceTimersByTimeAsync(ANUNCIO_MS);
    await vi.dynamicImportSettled();
    expect(botones().at(-1)?.textContent).toBe("Sacar a quien entró en este celular");
    await pintar("sin-red");
    expect(botones().at(-1)?.textContent).toBe("Sacar a quien entró en este celular");
  });

  it("si la sala ya no tiene el comprobante, vale el que este celular recuerda", async () => {
    const { deps } = montar();
    expect(await deps.resultado()).toEqual({ ganadoras: [], comprobante: null });
    localStorage.setItem(claveDeMemoria(SALA), JSON.stringify({ cuenta: "persona", fase: "sorteada", resultado: "gano", comprobante: "/verificar.html?x=1", guardado: Date.now() }));
    expect(await deps.resultado()).toEqual({ ganadoras: [], comprobante: "/verificar.html?x=1" });
    comprobante = "/verificar.html?x=2";
    expect(await deps.resultado()).toEqual({ ganadoras: [], comprobante: "/verificar.html?x=2" });
  });

  it("con la lista cerrada, un pase vencido no manda a escanear el QR de nuevo, y antes del cierre sí", async () => {
    for (const [f, pase] of [["abierta", "vencido"], ["cerrada", "sin"], ["sellada", "sin"], ["sorteada", "sin"]] as const) {
      fase = f;
      expect(((await montar().deps.publico()) as EstadoPublico).pase, f).toBe(pase);
    }
    // Donde la sala no deja volver, escanear es lo único que queda: como siempre.
    vuelve = false;
    expect(((await montar().deps.publico()) as EstadoPublico).pase).toBe("vencido");
  });

  it("en un celular prestado, quien volvió se saca después de una pregunta corta y el celular vuelve a ser de quien era", async () => {
    const deEste = llaveDelCelular(SALA, localStorage);
    localStorage.setItem("tinkazo.equipo.llaves", JSON.stringify([["OTRASALA", "llave-de-otra-sala"], [SALA, deEste]]));
    const { deps, google, recargar, pintar } = montar();
    await deps.publico();
    await pintar("sorteada");
    google.entrega(token);
    await vi.waitFor(() => expect(recargar).toHaveBeenCalledOnce());
    const suya = llaveDelCelular(SALA, localStorage);
    expect(suya).not.toBe(deEste);
    expect(pedidos.at(-1)?.cuerpo.llave).toBe(suya);
    raiz.querySelector("#cmp-volver")?.remove();
    // La página recargada dice lo de quien volvió, y al pie cómo sacarlo: también antes del sorteo y en el navegador de una app.
    const despues = montar({ enApp: true });
    await despues.deps.publico();
    for (const pantalla of ["gano", "otra", "adentro"]) {
      await despues.pintar(pantalla);
      expect(barra()?.querySelector("button")?.textContent, pantalla).toBe("No soy yo, sacar de este celular");
    }
    localStorage.setItem(claveDeMemoria(SALA), "{}");
    // Un toque sin querer no saca nada: pregunta, y Cancelar, que va primero, deja todo como estaba.
    botones()[0]?.click();
    expect(dice()).toBe(TEXTOS_DE_VOLVER.es.sacarPregunta);
    expect(document.activeElement).toBe(barra()?.querySelector("p"));
    expect(botones().map((b) => b.textContent)).toEqual(["Cancelar", "Sí, sacar"]);
    botones()[0]?.click();
    expect(botones().map((b) => b.textContent)).toEqual(["No soy yo, sacar de este celular"]);
    expect(document.activeElement).toBe(botones()[0]);
    expect(despues.recargar).not.toHaveBeenCalled();
    expect(llaveDelCelular(SALA, localStorage)).toBe(suya);
    sacarlo();
    expect(despues.recargar).toHaveBeenCalledOnce();
    expect(JSON.parse(localStorage.getItem("tinkazo.equipo.llaves") as string)).toEqual([["OTRASALA", "llave-de-otra-sala"], [SALA, deEste]]);
    expect(localStorage.getItem(claveDeMemoria(SALA))).toBeNull();
    expect(JSON.stringify({ ...localStorage })).not.toContain(suya);
    // Ya no ofrece sacar a nadie. En otra pestaña, para no esperar el anuncio.
    raiz.querySelector("#cmp-volver")?.remove();
    sessionStorage.clear();
    const otraVez = montar();
    await otraVez.deps.publico();
    await otraVez.pintar("otra");
    expect(barra()?.querySelector("button")?.textContent).toBe("No soy yo");
  });

  it("quien volvió en un celular prestado y entró a recibir su premio, al sacarlo se lleva también su cuenta", async () => {
    const deEste = llaveDelCelular(SALA, localStorage);
    const cuenta = { sesion: "tk1.a.b", vence: Date.now() + 9_000_000, sujeto: "a".repeat(64), google: 1, acepto: 1, nombre: "Ana", foto: "", correo: "ana@example.org" };
    const adentro = (): void => {
      guardarSesionPropia("mainnet", cuenta);
      localStorage.setItem("pollar:abc:session", JSON.stringify({ id: "s1" }));
      saveSessionKind("google", "mainnet");
      guardarElPase("tk:ana", "su-pase");
    };
    const sigue = (): boolean[] => [sesionPropia("mainnet", Date.now()) !== null, localStorage.getItem("pollar:abc:session") !== null, loadSessionKind("mainnet") !== null, elPaseDe("tk:ana") !== null];
    for (const cobro of [false, true]) {
      adentro();
      const { deps, google, recargar, pintar } = montar();
      await deps.publico();
      await pintar("sorteada");
      google.entrega(token);
      await vi.waitFor(() => expect(recargar).toHaveBeenCalledOnce());
      if (cobro) cobraEnEsteCelular(localStorage, SALA);
      raiz.querySelector("#cmp-volver")?.remove();
      const despues = montar();
      await despues.deps.publico();
      await despues.pintar("gano");
      sacarlo();
      await vi.waitFor(() => expect(despues.recargar).toHaveBeenCalledOnce());
      // La cuenta de quien presta el celular, si nadie cobró ahí, no se toca.
      expect(sigue(), String(cobro)).toEqual(cobro ? [false, false, false, false] : [true, true, true, true]);
      expect(llaveDelCelular(SALA, localStorage)).toBe(deEste);
      raiz.querySelector("#cmp-volver")?.remove();
    }
    // Quien recibe su premio en su propio celular no volvió a entrar en ninguno: no queda nada anotado.
    cobraEnEsteCelular(localStorage, SALA);
    adentro();
    montar();
    await vi.dynamicImportSettled();
    expect(sigue()).toEqual([true, true, true, true]);
  });

  it("si la sala no la reconoce, la llave de este celular queda como estaba", async () => {
    const deEste = llaveDelCelular(SALA, localStorage);
    alta = () => new Response(JSON.stringify({ error: "cerrada" }), { status: 409 });
    const { deps, google, pintar } = montar();
    await deps.publico();
    await pintar("sorteada");
    google.entrega(token);
    await vi.waitFor(() => expect(dice()).toBe(TEXTOS_DE_VOLVER.es.noEsta));
    expect(llaveDelCelular(SALA, localStorage)).toBe(deEste);
  });

  it("adentro de una app, donde Google no deja entrar, ofrece abrir la página en el navegador", async () => {
    const { deps, google, pintar } = montar({ enApp: true });
    await deps.publico();
    await pintar("sorteada");
    await vi.dynamicImportSettled();
    expect(dice()).toBe(TEXTOS_DE_VOLVER.es.enApp);
    expect(barra()?.querySelector("button.primary")?.textContent).not.toBe("");
    expect(google.montados).toBe(0);
    await pintar("gano");
    expect(barra()).toBeNull();
  });

  it("no se ofrece si la sala no lo dice, ni antes del cierre", async () => {
    vuelve = false;
    const sin = montar();
    await sin.deps.publico();
    await sin.pintar("sorteada");
    expect(barra()).toBeNull();
    vuelve = true;
    const antes = montar();
    await antes.deps.publico();
    for (const pantalla of ["lista", "previa", "hola", "adentro"]) await antes.pintar(pantalla);
    expect(barra()).toBeNull();
  });

  it("los dos idiomas, y el inglés solo con letras simples", () => {
    expect(Object.keys(TEXTOS_DE_VOLVER.en)).toEqual(Object.keys(TEXTOS_DE_VOLVER.es));
    for (const t of Object.values(TEXTOS_DE_VOLVER.en)) expect(t).toMatch(/^[\x20-\x7e]+$/);
  });
});
