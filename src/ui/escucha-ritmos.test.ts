// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RITMOS } from "../ritmos/elegidos";
import { muestraDe } from "../ritmos/estilos";
import { RITMOS_ESCUCHA, TEXTOS_ESCUCHA } from "./escucha-textos";

/** Los ocho ritmos en la página de escucha, como los usa una persona: escuchar, votar, decir por qué no va y mandar los votos. */
const es = TEXTOS_ESCUCHA.es;
/** Lo que se pidió tocar, en orden, con cómo avisa el parlante de cada uno y si ya se cortó. */
let tocados: { ritmo: string; como: { trim: number; desde: number }; ctx: Parlante; avisar: (a: "suena" | "termino" | "mudo") => void; cortado: boolean }[] = [];
let falla = false;
const sesion = { type: "auto" };

class Parlante {
  static todos: Parlante[] = [];
  state = "suspended";
  destination = {};
  currentTime = 0;
  /** Cómo estaba el pedido de sonar en silencio cuando nació: después ya no sirve. */
  readonly conSilencio = sesion.type;
  resume = vi.fn((): Promise<void> => Promise.resolve());
  close = vi.fn((): Promise<void> => Promise.resolve());
  constructor(readonly opciones?: { latencyHint?: string }) {
    Parlante.todos.push(this);
  }
}
vi.mock("../ritmos/en-vivo", () => ({
  // Un compás por segundo, para que la cuenta se lea.
  compasQueVa: (_: string, t: number, desde: number) => (desde + Math.floor(t)) % 20,
  tocarEnVivo: (ctx: Parlante, ritmo: string, avisar: (a: "suena" | "termino" | "mudo") => void, como: { trim: number; desde: number }) => {
    if (falla) throw new Error("sin memoria");
    const t = { ritmo, como, ctx, avisar, cortado: false };
    tocados.push(t);
    return () => void (t.cortado = true);
  },
}));

const boton = (r: string, clase: string): HTMLButtonElement => document.querySelector<HTMLButtonElement>(`.ritmo[data-ritmo="${r}"] .${clase}`)!;
const cuenta = (r: string): string => document.querySelector(`.ritmo[data-ritmo="${r}"] .cuenta`)!.textContent!;
const barra = (): HTMLElement => document.querySelector<HTMLElement>(".barra")!;

const estilo = (cual: string): HTMLButtonElement => document.querySelector<HTMLButtonElement>(`.estilos [data-estilo="${cual}"]`)!;
const guardados = (donde = "tinkazo.escucha.ritmos"): { ritmo: string; va: boolean; estilo?: string }[] => JSON.parse(localStorage.getItem(donde)!) as { ritmo: string; va: boolean; estilo?: string }[];
/** El texto del voto en un estilo. */
const voto = (dice: string, cual: string = es.estiloTambores): string => dice.replace("{estilo}", cual.toLowerCase());

async function abrir(lang = "es", mesa = ""): Promise<void> {
  vi.resetModules();
  window.history.replaceState(null, "", `/escucha.html?escucha=1${mesa}&lang=${lang}`);
  document.body.innerHTML = '<main><div id="escucha"></div></main>';
  await import("./escucha");
}

beforeEach(() => {
  tocados = [];
  Parlante.todos = [];
  falla = false;
  sesion.type = "auto";
  Object.assign(window, { AudioContext: Parlante, OfflineAudioContext: class {} });
  Object.defineProperty(navigator, "audioSession", { value: sesion, configurable: true });
});
afterEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  for (const k of ["AudioContext", "OfflineAudioContext"]) delete (window as unknown as Record<string, unknown>)[k];
  delete (navigator as unknown as Record<string, unknown>)["audioSession"];
});

describe("los ocho ritmos en la página de escucha", () => {
  it("arriba de todo dice qué es y para qué, y abajo a quién mandar los votos", async () => {
    for (const lang of ["es", "en"] as const) {
      await abrir(lang);
      const cabeza = document.querySelector("#escucha > header")!;
      expect(cabeza.querySelector("h1")!.textContent).toBe({ es: "Elegí la música de Tinkazo", en: "Choose the music of Tinkazo" }[lang]);
      expect(cabeza.querySelector("h1 + p")!.textContent).toBe(TEXTOS_ESCUCHA[lang].ritmosPara);
      expect(document.querySelector(".ritmos-pie p")!.textContent).toBe(TEXTOS_ESCUCHA[lang].mandarA);
      expect(document.querySelector(".ritmos-pie p + .mandar")).not.toBeNull();
    }
    expect(es.mandarA).toBe("Mandáselos a quien te pasó este enlace.");
  });

  it("quien vino a votar ve solo los ocho: la mesa por juego va con &mesa=1, y sigue al cambiar de idioma", async () => {
    await abrir();
    expect(document.querySelectorAll(".ritmo")).toHaveLength(8);
    expect(document.querySelector(".tarjeta, .por-juego, .grupo, .ruleta")).toBeNull();
    expect(document.querySelector(".idioma")!.getAttribute("href")).toBe("?escucha=1&lang=en");
    await abrir("es", "&mesa=1");
    expect(document.querySelectorAll(".tarjeta").length).toBeGreaterThan(8);
    expect(document.querySelector(".idioma")!.getAttribute("href")).toBe("?escucha=1&mesa=1&lang=en");
  });

  it("van arriba de todo, antes que los juegos, cada uno con su nombre, su botón y su voto", async () => {
    await abrir("es", "&mesa=1");
    const orden = [...document.querySelectorAll("#escucha .ritmo, #escucha .tarjeta")].map((e) => (e as HTMLElement).dataset["ritmo"] ?? "juego");
    expect(orden.slice(0, 8)).toEqual([...RITMOS]);
    expect(orden.slice(8).every((x) => x === "juego")).toBe(true);
    for (const r of RITMOS) {
      expect(document.getElementById(`ritmo-${r}`)?.textContent).toBe(RITMOS_ESCUCHA[r].nombre);
      expect(boton(r, "escuchar").getAttribute("aria-label")).toBe(`Escuchar ${RITMOS_ESCUCHA[r].nombre}`);
      expect(document.querySelector<HTMLAnchorElement>(`.ritmo[data-ritmo="${r}"] .en-juego`)?.getAttribute("href")).toBe(`/?demo=race&lead=3&ritmo=${r}`);
      expect(cuenta(r)).toBe("Sin tu voto todavía");
    }
  });

  it("al tocar Escuchar suena en ese mismo toque, y la barra dice qué suena y qué hacer si no se oye", async () => {
    await abrir();
    boton("saya", "escuchar").click();
    // Sin esperar nada: un iPhone deja sonar solo lo que nace adentro del toque, y con el silencio puesto, solo si se pidió antes.
    expect(tocados.map((t) => t.ritmo)).toEqual(["saya"]);
    const [p] = Parlante.todos;
    expect([p!.conSilencio, p!.resume.mock.calls.length, p!.opciones?.latencyHint]).toEqual(["playback", 1, "playback"]);
    expect(barra().textContent).toContain("Armando Saya");
    expect(barra().querySelector<HTMLButtonElement>(".parar")!.disabled).toBe(false);
    tocados[0]!.avisar("suena");
    expect(barra().dataset["estado"]).toBe("listo");
    expect(barra().querySelector(".estado")!.textContent).toBe(`Suena Saya, con tambores. ${es.noSeOye}`);
    tocados[0]!.avisar("termino");
    expect(barra().dataset["estado"]).toBe("nada");
    expect(barra().querySelector(".estado")!.textContent).toBe("");
  });

  it("al pasar a otro ritmo el anterior se corta, y lo que diga después no cambia la barra", async () => {
    await abrir();
    boton("saya", "escuchar").click();
    tocados[0]!.avisar("suena");
    boton("cumbia", "escuchar").click();
    expect(tocados.map((t) => t.cortado)).toEqual([true, false]);
    // Cada ritmo empieza en cero, en su propio contexto.
    expect(tocados[0]!.ctx).not.toBe(tocados[1]!.ctx);
    tocados[1]!.avisar("suena");
    tocados[0]!.avisar("termino");
    expect(barra().textContent).toContain("Suena Cumbia");
    barra().querySelector<HTMLButtonElement>(".parar")!.click();
    expect(tocados[1]!.cortado).toBe(true);
    expect(barra().dataset["estado"]).toBe("nada");
  });

  it("si el celular corta el sonido, al volver a la página sigue", async () => {
    await abrir();
    boton("saya", "escuchar").click();
    const p = Parlante.todos[0]!;
    p.state = "interrupted";
    p.resume.mockClear();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(p.resume).toHaveBeenCalledTimes(1);
  });

  it("si no arranca lo dice, y no se queda esperando", async () => {
    await abrir();
    boton("cueca", "escuchar").click();
    tocados[0]!.avisar("mudo");
    expect(barra().dataset["estado"]).toBe("fallo");
    expect(barra().textContent).toContain(`Cueca, con tambores: ${es.escuchaNoArmo}`);
    expect(barra().querySelector<HTMLButtonElement>(".parar")!.disabled).toBe(true);
    // Tampoco si falla al armarlo: lo dice, y suelta el parlante que había abierto.
    falla = true;
    boton("saya", "escuchar").click();
    expect(barra().textContent).toContain(`Saya, con tambores: ${es.escuchaNoArmo}`);
    expect(Parlante.todos.at(-1)!.close).toHaveBeenCalled();
  });

  it("un voto queda anotado, tocar dos veces no suma otro, y sigue ahí al volver a abrir la página", async () => {
    await abrir();
    boton("caporal", "va").click();
    boton("caporal", "va").click();
    expect(cuenta("caporal")).toBe("Tu voto, con tambores: va. Falta mandarlo.");
    await abrir();
    expect(cuenta("caporal")).toBe("Tu voto, con tambores: va. Falta mandarlo.");
    // Nada parece un conteo de mucha gente.
    for (const caja of document.querySelectorAll(".ritmo")) expect(caja.textContent).not.toMatch(/\d/);
    boton("caporal", "no-va").click();
    expect(cuenta("caporal")).toBe("Tu voto, con tambores: no va. Falta mandarlo.");
  });

  it("quien ya votó el caporal y la morenada los vuelve a votar, y los otros votos quedan", async () => {
    const cuando = new Date().toISOString();
    for (const lang of ["es", "en"] as const) {
      localStorage.setItem("tinkazo.escucha.ritmos", JSON.stringify([{ ritmo: "caporal", va: false, cuando }, { ritmo: "morenada", va: false, cuando }, { ritmo: "saya", va: true, cuando, mandado: true }]));
      await abrir(lang);
      const dice = TEXTOS_ESCUCHA[lang];
      expect([cuenta("caporal"), cuenta("morenada"), cuenta("saya"), cuenta("cueca")]).toEqual([dice.ritmoOtraVez, dice.ritmoOtraVez, voto(dice.ritmoVotoVa, dice.estiloTambores), dice.ritmoSinVoto]);
      expect(document.querySelector('.ritmo[data-ritmo="caporal"]')!.classList.contains("con-un-no")).toBe(false);
      expect(boton("caporal", "deshacer").hidden).toBe(true);
      boton("caporal", "va").click();
      await abrir(lang);
      expect([cuenta("caporal"), cuenta("morenada")]).toEqual([`${voto(dice.ritmoVotoVa, dice.estiloTambores)} ${dice.ritmoFalta}`, dice.ritmoOtraVez]);
    }
  });

  it("No va cuenta con el primer toque, y el motivo es opcional y se suma a ese voto", async () => {
    await abrir();
    boton("saya", "va").click();
    const motivos = document.querySelector<HTMLElement>('.ritmo[data-ritmo="morenada"] .motivos')!;
    expect(motivos.hidden).toBe(true);
    boton("morenada", "no-va").click();
    expect(motivos.hidden).toBe(false);
    // Ya está anotado y guardado, aunque la persona se vaya sin decir por qué.
    const guardado = (): { va: boolean; motivo?: string; cuando: string }[] => JSON.parse(localStorage.getItem("tinkazo.escucha.ritmos")!) as { va: boolean; motivo?: string; cuando: string }[];
    expect(cuenta("morenada")).toBe("Tu voto, con tambores: no va. Falta mandarlo.");
    expect(guardado().map((v) => [v.va, v.motivo])).toEqual([[true, undefined], [false, undefined]]);
    // Hay uno neutro, para quien no encuentra el suyo.
    const otra = [...motivos.querySelectorAll<HTMLButtonElement>(".motivo")].find((b) => b.textContent === "Otra cosa")!;
    otra.click();
    expect(cuenta("morenada")).toBe("Tu voto, con tambores: no va. Falta mandarlo.");
    expect(motivos.hidden).toBe(true);
    expect(guardado().map((v) => [v.va, v.motivo])).toEqual([[true, undefined], [false, "cosa"]]);
    expect(Number.isNaN(Date.parse(guardado()[1]!.cuando))).toBe(false);
    // Un toque sin querer se deshace.
    boton("morenada", "deshacer").click();
    expect(cuenta("morenada")).toBe(es.ritmoSinVoto);
    expect(guardado().map((v) => v.va)).toEqual([true]);
  });

  it("el botón de mandar se prende con el primer voto, y si el navegador no deja anotar lo dice", async () => {
    await abrir();
    const mandar = document.querySelector<HTMLButtonElement>(".mandar")!, aviso = (): string => document.querySelector(".aviso-registro")!.textContent!;
    expect(mandar.disabled).toBe(true);
    expect(aviso()).toBe("");
    const anota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("sin lugar"); });
    boton("cumbia", "va").click();
    expect(mandar.disabled).toBe(false);
    expect(aviso()).toBe(es.votosSinGuardar);
    expect(cuenta("cumbia")).toBe("Tu voto, con tambores: va. Falta mandarlo.");
    anota.mockRestore();
    boton("cumbia", "va").click();
    expect(aviso()).toBe("");
  });

  it("Mandar los votos abre WhatsApp con el mensaje escrito, y no dice que se mandó", async () => {
    await abrir();
    const abre = vi.spyOn(window, "open").mockReturnValue({ opener: null } as unknown as Window);
    boton("saya", "va").click();
    boton("cumbia", "no-va").click();
    document.querySelector<HTMLButtonElement>(".mandar")!.click();
    // En el mismo toque, sin esperar nada: después el navegador frena la pestaña.
    expect(abre).toHaveBeenCalledTimes(1);
    const a = new URL(String(abre.mock.calls[0]![0]));
    expect(a.host).toBe("web.whatsapp.com");
    expect(a.searchParams.get("text")).toContain("Saya: Sí va\nCumbia: No va");
    // Lo que ya salió no dice que falta mandarlo, tampoco al volver. Lo que se vota después, sí.
    await vi.waitFor(() => expect(cuenta("saya")).toBe("Tu voto, con tambores: va."));
    expect(document.querySelector(".aviso-registro")!.textContent).toBe("");
    await abrir();
    expect([cuenta("cumbia"), cuenta("cueca")]).toEqual(["Tu voto, con tambores: no va.", es.ritmoSinVoto]);
    boton("cumbia", "va").click();
    expect(cuenta("cumbia")).toBe("Tu voto, con tambores: va. Falta mandarlo.");
    // Si WhatsApp no se abre ni se puede copiar, lo dice.
    abre.mockReturnValue(null);
    document.querySelector<HTMLButtonElement>(".mandar")!.click();
    await vi.waitFor(() => expect(document.querySelector(".aviso-registro")!.textContent).toBe(es.registroNoSalio));
    expect(cuenta("cumbia")).toBe("Tu voto, con tambores: va. Falta mandarlo.");
    abre.mockRestore();
  });

  it("quien vuelve de escuchar uno en un juego cae en ese ritmo", async () => {
    const baja = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) { baja(this.id); };
    vi.resetModules();
    window.history.replaceState(null, "", "/escucha.html?escucha=1#ritmo-cueca");
    document.body.innerHTML = '<main><div id="escucha"></div></main>';
    await import("./escucha");
    expect(baja).toHaveBeenCalledWith("ritmo-cueca");
  });

  it("arriba de los ritmos se elige el estilo con tres botones, y empieza en el que suena hoy", async () => {
    for (const lang of ["es", "en"] as const) {
      await abrir(lang);
      const botones = [...document.querySelectorAll<HTMLButtonElement>(".ritmos > .estilos button")], dice = TEXTOS_ESCUCHA[lang];
      expect(botones.map((b) => b.textContent)).toEqual([dice.estiloTambores, dice.estilo8bits, dice.estiloMezcla]);
      expect(botones.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
      expect(document.querySelector(".estilos")!.getAttribute("aria-label")).toBe(dice.estiloElegir);
      expect(document.querySelector(".ritmos")!.firstElementChild!.className).toBe("estilos");
    }
    expect([es.estiloTambores, es.estilo8bits, es.estiloMezcla]).toEqual(["Con tambores", "En 8 bits", "Mezcla"]);
  });

  it("cada botón hace sonar ese estilo, y cambiar mientras suena sigue en el mismo compás", async () => {
    await abrir();
    boton("saya", "escuchar").click();
    expect(tocados[0]!.como).toMatchObject({ trim: muestraDe("tambores", "saya").trim, desde: 0 });
    tocados[0]!.avisar("suena");
    tocados[0]!.ctx.currentTime = 6.4;
    estilo("8bits").click();
    expect(estilo("8bits").getAttribute("aria-pressed")).toBe("true");
    expect(estilo("tambores").getAttribute("aria-pressed")).toBe("false");
    expect(tocados.map((t) => [t.ritmo, t.como.desde, t.cortado])).toEqual([["saya", 0, true], ["saya", 6, false]]);
    expect(tocados[1]!.como.trim).toBe(muestraDe("8bits", "saya").trim);
    // Otra vez, antes de que arranque: sigue en el mismo lugar y no vuelve al principio.
    estilo("mezcla").click();
    expect(tocados[2]!.como).toMatchObject({ trim: muestraDe("mezcla", "saya").trim, desde: 6 });
    // Tocar el que ya está no corta nada.
    estilo("mezcla").click();
    expect(tocados).toHaveLength(3);
    // Otro ritmo empieza desde el principio, en el estilo elegido.
    boton("cueca", "escuchar").click();
    expect(tocados[3]!.como).toMatchObject({ trim: muestraDe("mezcla", "cueca").trim, desde: 0 });
  });

  it("sin nada sonando, cambiar de estilo no hace sonar nada, tampoco después de parar o de terminar", async () => {
    await abrir();
    estilo("8bits").click();
    expect(tocados).toEqual([]);
    boton("saya", "escuchar").click();
    tocados[0]!.avisar("suena");
    barra().querySelector<HTMLButtonElement>(".parar")!.click();
    estilo("mezcla").click();
    expect(tocados).toHaveLength(1);
    boton("saya", "escuchar").click();
    tocados[1]!.avisar("suena");
    tocados[1]!.avisar("termino");
    estilo("tambores").click();
    expect(tocados).toHaveLength(2);
  });

  it("el voto es del estilo elegido, y los que ya había siguen siendo de los tambores", async () => {
    const cuando = new Date().toISOString();
    localStorage.setItem("tinkazo.escucha.ritmos", JSON.stringify([{ ritmo: "saya", va: true, cuando, mandado: true }, { ritmo: "caporal", va: true, cuando }]));
    await abrir();
    expect([cuenta("saya"), cuenta("caporal")]).toEqual([voto(es.ritmoVotoVa), es.ritmoOtraVez]);
    estilo("8bits").click();
    // En este estilo nadie votó todavía, tampoco el que se hizo de nuevo.
    expect([cuenta("saya"), cuenta("caporal")]).toEqual([es.ritmoSinVoto, es.ritmoSinVoto]);
    boton("saya", "no-va").click();
    [...document.querySelectorAll<HTMLButtonElement>('.ritmo[data-ritmo="saya"] .motivo')].find((b) => b.textContent === es.motivoMelodia)!.click();
    expect(cuenta("saya")).toBe("Tu voto, en 8 bits: no va. Falta mandarlo.");
    expect(guardados().filter((v) => v.ritmo === "saya")).toEqual([{ ritmo: "saya", va: true, cuando, mandado: true }]);
    expect(guardados("tinkazo.escucha.ritmos.estilos")).toEqual([expect.objectContaining({ ritmo: "saya", va: false, estilo: "8bits", motivo: "melodia" })]);
    estilo("tambores").click();
    expect([cuenta("saya"), cuenta("caporal")]).toEqual([voto(es.ritmoVotoVa), es.ritmoOtraVez]);
    // Quitar uno no quita el otro.
    estilo("8bits").click();
    boton("saya", "deshacer").click();
    expect(cuenta("saya")).toBe(es.ritmoSinVoto);
    estilo("tambores").click();
    expect(cuenta("saya")).toBe(voto(es.ritmoVotoVa));
  });

  it("Escucharlo en un juego lleva el estilo, y al volver la página abre en ese", async () => {
    await abrir();
    const juego = (): string | null => document.querySelector('.ritmo[data-ritmo="saya"] .en-juego')!.getAttribute("href"), idioma = (): string | null => document.querySelector(".idioma")!.getAttribute("href");
    estilo("8bits").click();
    expect(juego()).toBe("/?demo=race&lead=3&ritmo=saya&estilo=8bits");
    expect(idioma()).toBe("?escucha=1&lang=en&estilo=8bits");
    estilo("tambores").click();
    expect(juego()).toBe("/?demo=race&lead=3&ritmo=saya");
    expect(idioma()).toBe("?escucha=1&lang=en");
    await abrir("es", "&estilo=mezcla");
    expect(estilo("mezcla").getAttribute("aria-pressed")).toBe("true");
    expect(juego()).toBe("/?demo=race&lead=3&ritmo=saya&estilo=mezcla");
    expect(idioma()).toBe("?escucha=1&lang=en&estilo=mezcla");
  });

  it("la barra y los botones del voto dicen el estilo, también al cambiarlo mientras suena", async () => {
    for (const [lang, dice] of [["es", ["Suena Cumbia, en 8 bits.", "Suena Cumbia, mezcla.", "Cumbia, mezcla: Sí va", "Cumbia, mezcla: No va", "Tu voto, mezcla: va."]], ["en", ["Playing Cumbia, in 8 bits.", "Playing Cumbia, mix.", "Cumbia, mix: It is good", "Cumbia, mix: Not this one", "Your vote, mix: it is good."]]] as const) {
      tocados = [];
      await abrir(lang, "&estilo=8bits");
      boton("cumbia", "escuchar").click();
      tocados[0]!.avisar("suena");
      expect(barra().textContent).toContain(dice[0]);
      estilo("mezcla").click();
      tocados[1]!.avisar("suena");
      expect(barra().textContent).toContain(dice[1]);
      expect([boton("cumbia", "va").getAttribute("aria-label"), boton("cumbia", "no-va").getAttribute("aria-label")]).toEqual([dice[2], dice[3]]);
      boton("cumbia", "va").click();
      expect(cuenta("cumbia")).toContain(dice[4]);
    }
  });

  it("el estilo elegido queda en la dirección: al recargar la página abre en ese, en el mismo ritmo", async () => {
    await abrir("es", "&mesa=1");
    window.history.replaceState({ x: 1 }, "", `${location.search}#ritmo-cueca`);
    const pasos = window.history.length;
    estilo("8bits").click();
    expect(location.search + location.hash).toBe("?escucha=1&mesa=1&lang=es&estilo=8bits#ritmo-cueca");
    estilo("mezcla").click();
    expect(new URLSearchParams(location.search).getAll("estilo")).toEqual(["mezcla"]);
    estilo("tambores").click();
    expect(location.search + location.hash).toBe("?escucha=1&mesa=1&lang=es#ritmo-cueca");
    // El botón Atrás sigue sacando de la página, no pasa por cada estilo.
    expect([window.history.length, window.history.state]).toEqual([pasos, { x: 1 }]);
  });

  it("al cambiar de estilo las ocho tarjetas no se anuncian, y al votar sí", async () => {
    await abrir();
    boton("saya", "va").click();
    const caja = (r: string): Element => document.querySelector(`.ritmo[data-ritmo="${r}"] .cuenta`)!, cambios: string[] = [];
    const mira = new MutationObserver(() => undefined);
    for (const r of RITMOS) mira.observe(caja(r), { childList: true });
    const anotar = (): void => void cambios.splice(0, Infinity, ...mira.takeRecords().map((m) => (m.target as Element).closest<HTMLElement>(".ritmo")!.dataset["ritmo"]!));
    estilo("8bits").click();
    anotar();
    // Solo cambia el texto de la que tenía un voto.
    expect(cambios).toEqual(["saya"]);
    for (const r of RITMOS) expect(caja(r).getAttribute("aria-live"), r).toBe("off");
    boton("cueca", "va").click();
    anotar();
    expect(cambios).toEqual(["cueca"]);
    expect([caja("cueca").getAttribute("role"), caja("cueca").getAttribute("aria-live")]).toEqual(["status", "polite"]);
    mira.disconnect();
  });

  it("en inglés dice todo en inglés, sin letras con tilde fuera de los nombres", async () => {
    await abrir("en");
    const t = document.querySelector("#escucha > header > .para")!.textContent! + document.querySelector(".ritmos")!.textContent!;
    expect(t).toContain("the eight rhythms");
    expect(t).toMatch(/^[\x20-\x7e]+$/);
    expect(document.querySelector<HTMLAnchorElement>(".en-juego")!.getAttribute("href")).toContain("&lang=en");
  });
});
