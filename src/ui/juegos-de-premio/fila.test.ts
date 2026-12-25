// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../../state";
import type { QuienLosAbre } from "./puerta";

/**
 * La fila de los juegos que se abren al verificar la cuenta (#849), sola: qué muestra según quién mira y en qué momento está. Con la ventana de
 * verdad se prueba en `en-la-ventana.test.ts`.
 */
/** Lo que la fila de cada prueba oye en la página se va con ella: si no, la de antes seguiría dibujando en la que sigue. */
const oidos: Array<() => void> = [], oir = document.addEventListener.bind(document);
document.addEventListener = ((tipo: string, f: EventListener, o?: AddEventListenerOptions) => {
  if (tipo.startsWith("tinkazo:")) oidos.push(() => document.removeEventListener(tipo, f));
  oir(tipo, f, o);
}) as typeof document.addEventListener;
const dejarDeOir = (): void => oidos.splice(0).forEach((f) => f());
let cuerpo: HTMLElement;
const $$ = <E extends Element = HTMLElement>(q: string): E[] => [...cuerpo.querySelectorAll<E>(q)];
const titulo = (): string => cuerpo.querySelector(".jp-fila h3")?.textContent ?? "";
const teclas = (): string[] => $$(".jp-tecla").map((x) => x.textContent ?? "");
const abrirVentana = (elegido: Game | null = "race", motivo: (g: Game) => string | null = () => null): void => void document.dispatchEvent(new CustomEvent("tinkazo:las-cartas", { detail: { cuerpo, elegido, motivo } }));

async function poner(quien: QuienLosAbre | null = null, lang: "es" | "en" = "es") {
  (await import("../../i18n")).setLang(lang);
  const m = await import("./fila");
  m.ponerLaFila(quien);
  return { app: (await import("../../state")).app, puerta: await import("./puerta") };
}

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
  document.body.innerHTML = "";
  cuerpo = document.body.appendChild(document.createElement("div"));
});
afterEach(() => {
  dejarDeOir();
  vi.restoreAllMocks();
});

describe("cerrada", () => {
  it("invita a verificar la cuenta, a todo color, con Probarla y Abrirla", async () => {
    await poner({ tiene: () => false, abrir: () => undefined });
    abrirVentana();
    expect(titulo()).toBe("Verificá tu cuenta y abrilo");
    expect(teclas()).toEqual(["Probarla", "Abrirla"]);
    expect(cuerpo.querySelector(".jp-nombre")?.textContent).toBe("Carrera de noche Estrellas arriba y abajo");
    // No parece roto ni apagado, y tocar la foto no la elige: eso es de la que ya se abrió.
    expect($$("[aria-disabled], [data-juego]")).toHaveLength(0);
    expect($$(".jp-cinta svg")).toHaveLength(1);
  });

  it("Probarla y la foto van a la demostración, que no graba nada, en el idioma de la página", async () => {
    await poner(null, "en");
    abrirVentana();
    expect($$<HTMLAnchorElement>("a").map((a) => a.getAttribute("href"))).toEqual(["/?demo=salar&lead=3&lang=en", "/?demo=salar&lead=3&lang=en"]);
    // Con el teclado y el lector hay una sola, con su nombre.
    expect($$("a:not([tabindex='-1']):not([aria-hidden])").map((a) => a.getAttribute("aria-label"))).toEqual(["Try it, Night race"]);
  });

  it("sin nadie que la abra se prueba y nada más: no promete lo que no hay", async () => {
    await poner();
    abrirVentana();
    expect(titulo()).toBe("Un juego nuevo");
    expect(teclas()).toEqual(["Probarla"]);
    expect(cuerpo.textContent).not.toMatch(/verific/i);
  });

  it("Abrirla llama una sola vez aunque se toque dos, y vuelve a servir si no salió", async () => {
    let falla = (): void => undefined;
    const abrir = vi.fn(() => new Promise<void>((_, mal) => { falla = () => mal(new Error("sin red")); }));
    await poner({ tiene: () => false, abrir });
    abrirVentana();
    const b = cuerpo.querySelector<HTMLButtonElement>(".jp-si") as HTMLButtonElement;
    b.click();
    b.click();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(b.getAttribute("aria-busy")).toBe("true");
    falla();
    await vi.waitFor(() => expect(b.hasAttribute("aria-busy")).toBe(false));
    b.click();
    expect(abrir).toHaveBeenCalledTimes(2);
  });

  it("no invita a nada con la lista sellada, con el resultado, ni en la demostración, el ensayo o el stand", async () => {
    const { app } = await poner({ tiene: () => false, abrir: () => undefined });
    const hay = (): boolean => {
      abrirVentana();
      expect(cuerpo.classList.contains("jp-con")).toBe($$(".jp-fila").length === 1);
      return $$(".jp-fila").length === 1;
    };
    expect(hay()).toBe(true);
    app.frozen = {} as never;
    expect(hay()).toBe(false);
    app.frozen = null;
    app.drawn = {} as never;
    expect(hay()).toBe(false);
    app.drawn = null;
    history.replaceState(null, "", "/?demo=race");
    expect(hay()).toBe(false);
    history.replaceState(null, "", "/#sortear");
    sessionStorage.setItem("tinkazo.stand", "1");
    expect(hay()).toBe(false);
    sessionStorage.clear();
    expect(hay()).toBe(true);
  });
});

describe("abierta", () => {
  const ABIERTA: QuienLosAbre = { tiene: () => true, abrir: () => undefined };

  it("es una carta más, que se elige como las otras, también con el resultado puesto", async () => {
    const { app } = await poner(ABIERTA);
    abrirVentana();
    expect(titulo()).toBe("Tu juego nuevo");
    expect(teclas()).toEqual([]);
    const carta = cuerpo.querySelector<HTMLButtonElement>("button.mu-carta") as HTMLButtonElement;
    expect([carta.dataset.juego, carta.querySelector("em")?.textContent, carta.getAttribute("aria-current")]).toEqual(["salar", "Nueva", null]);
    app.drawn = {} as never;
    abrirVentana("salar");
    expect($$("button.mu-carta")).toHaveLength(1);
    // La que ya está elegida se marca, y no hace falta decirle que es nueva.
    expect([cuerpo.querySelector("[aria-current]")?.getAttribute("data-juego"), $$("em").length]).toEqual(["salar", 0]);
  });

  it("si no va con esta lista dice por qué", async () => {
    await poner(ABIERTA);
    abrirVentana("wheel", () => "Hasta 200");
    expect([cuerpo.querySelector("em")?.textContent, cuerpo.querySelector("button")?.getAttribute("aria-disabled")]).toEqual(["Hasta 200", "true"]);
  });

  it("la que vuelve elegida con la lista guardada se ve abierta, aunque todavía no se sepa de la cuenta", async () => {
    await poner({ tiene: () => false, abrir: () => undefined });
    abrirVentana("salar");
    expect([titulo(), teclas(), $$("button[data-juego='salar'][aria-current]").length]).toEqual(["Tu juego nuevo", [], 1]);
  });

  it("al verificarse la cuenta se abre ahí mismo, con el foco adentro, y con la ventana cerrada no trabaja", async () => {
    let tiene = false;
    const { puerta } = await poner({ tiene: () => tiene, abrir: () => undefined });
    expect(puerta.tieneLosDePremio()).toBe(false);
    abrirVentana();
    cuerpo.querySelector<HTMLElement>(".jp-si")?.focus();
    tiene = true;
    document.dispatchEvent(new Event("tinkazo:confirmado"));
    expect([titulo(), $$(".jp-fila").length]).toEqual(["Tu juego nuevo", 1]);
    expect((document.activeElement as HTMLElement).dataset.juego).toBe("salar");
    const antes = cuerpo.querySelector(".jp-fila");
    cuerpo.hidden = true;
    document.dispatchEvent(new Event("tinkazo:confirmado"));
    expect(cuerpo.querySelector(".jp-fila")).toBe(antes);
  });

  it("cambia de idioma con la ventana abierta", async () => {
    await poner(ABIERTA);
    abrirVentana();
    (await import("../../i18n")).setLang("en");
    expect([titulo(), cuerpo.querySelector(".jp-nombre")?.textContent]).toEqual(["Your new game", "Night race Stars above and below"]);
  });
});

describe("lo que trae cada juego de la fila", () => {
  it("su foto en los dos temas y en los dos tamaños, su nombre, su regla y su frase en los dos idiomas", async () => {
    vi.stubEnv("VITE_JUEGOS_DE_PREMIO", "1");
    const { LOS_DE_PREMIO } = await import("./textos"), { T } = await import("../../i18n"), { claveNombre, claveRegla } = await import("../gamecard");
    const { SIN_CAPTURA } = await import("../ficha"), { cargaDeLaLargada } = await import("../../games/largadas/indice"), { figurasPara } = await import("../../games/largadas/topes");
    const { SELECTOR } = await import("../recomendar"), { PISOS } = await import("../mundo/escenario"), { juegoBase } = await import("../../games/ediciones");
    expect(LOS_DE_PREMIO.length).toBeGreaterThan(0);
    for (const { juego, frase } of LOS_DE_PREMIO) {
      for (const f of ["", "-light", "-360", "-360-light"]) expect(existsSync(join(process.cwd(), `public/juegos/portada/${juego}${f}.webp`)), juego + f).toBe(true);
      for (const l of ["es", "en"] as const) for (const texto of [T[l][claveNombre(juego)], T[l][claveRegla(juego)], frase[l]]) expect(String(texto ?? "").length, `${juego} ${l}`).toBeGreaterThan(5);
      expect(SIN_CAPTURA.has(juego)).toBe(false);
      expect(typeof cargaDeLaLargada(juego)).toBe("function");
      expect(figurasPara(juego, 40)).toBe(figurasPara(juegoBase(juego), 40));
      expect(PISOS[juego]).toHaveLength(2);
      // Es una edición de un juego y no uno más: los ocho siguen siendo ocho.
      expect(SELECTOR).not.toContain(juego);
      expect(SELECTOR).toContain(juegoBase(juego));
    }
    vi.unstubAllEnvs();
  });

  it("los textos se leen enteros en los dos idiomas, sin signos ni palabras que asusten", async () => {
    const { TEXTOS, LOS_DE_PREMIO } = await import("./textos");
    const plano = (o: object): string[] => Object.values(o).flat() as string[];
    expect(Object.keys(TEXTOS.es)).toEqual(Object.keys(TEXTOS.en));
    for (const x of [...plano(TEXTOS.es), ...plano(TEXTOS.en), ...LOS_DE_PREMIO.flatMap((j) => plano(j.frase))]) expect(x).not.toMatch(/[;«»·→]|carnet|cara\b|identidad|identity|face|KYC/i);
    for (const x of [...plano(TEXTOS.en), ...LOS_DE_PREMIO.map((j) => j.frase.en)]) expect(x).toMatch(/^[\x20-\x7e]+$/);
  });
});

describe("con la llave apagada", () => {
  it("nadie la baja: el único que la nombra es main.ts, detrás de la llave escrita entera", () => {
    const src = join(process.cwd(), "src");
    const la = readdirSync(src, { recursive: true, encoding: "utf8" }).map((f) => f.split("\\").join("/")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.startsWith("ui/juegos-de-premio/"));
    const nombran = la.flatMap((f) => readFileSync(join(src, f), "utf8").split("\n").filter((l) => /import\([^)]*juegos-de-premio|from "[^"]*juegos-de-premio/.test(l)).map((l) => [f, l.trim()] as const));
    expect(nombran.map(([f]) => f)).toEqual(["main.ts"]);
    expect(nombran[0]?.[1]).toMatch(/^if \(import\.meta\.env\.VITE_JUEGOS_DE_PREMIO === "1"\) void [^;]*cargaOpcional\(import\(/);
  });
});
