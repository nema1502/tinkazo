// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La pantalla parada con la dirección puesta: debajo del QR van la placa y cuántos entraron, y en algunos celulares todo eso caía encima de la
 * gente. jsdom no mide, así que acá cada cosa mide lo que en un celular de verdad, y lo escondido mide cero. Con el navegador lo mira
 * `scripts/probar-se-toca.mjs`.
 */
const ENLACE = "https://tinkazo.example.org/v/Abcd1234#clave";
const h = vi.hoisted(() => ({ cambiar: null as ((dir: string | null) => void) | null, pintar: vi.fn(), medidas: 0, dibujados: 0, lista: [] as string[] }));
vi.mock("../sala", () => ({
  CAMBIO_EL_ENLACE: "tinkazo:juntos-enlace", CAMBIO_EL_AVISO: "tinkazo:juntos-aviso", VIVE_MS: 12 * 60 * 60_000, vanAtrasados: () => false, hoyYaNo: () => false, sePuedeSeguir: () => true, hayQueMandarlo: () => false, yaSeMando: () => undefined,
  enlaceDeLaNoche: () => ENLACE, terminarLaNoche: async () => undefined, esLaDeOtraCuenta: () => false, pedirElEnlace: async () => ENLACE, abrirLaMia: async () => ENLACE, invitarALaNoche: () => ENLACE,
}));
vi.mock("../../nombre/en-la-noche", () => ({
  ponerEnLaLista: (caja: Element, _sigue: () => boolean, alCambiar: (dir: string | null) => void) => {
    if (!caja.childElementCount) caja.innerHTML = '<section class="nom" data-paso="nada"><button></button></section>';
    h.cambiar = alCambiar;
  },
}));
vi.mock("../../ui/show/cuadritos", () => ({ pasarEnCuadritos: async (abrir: () => void) => abrir() }));
vi.mock("../../ui/qr", () => ({ pintarQr: async (...a: unknown[]) => (h.pintar(...a.slice(1)), true) }));
vi.mock("../../ui/participants", async (real) => ({ ...(await real<object>()), parseNames: () => h.lista }));
vi.mock("../../ui/mundo/lista", () => ({ leerPersonas: () => h.lista.map((nombre, i) => ({ linea: i, nombre, clave: null, hay: false, ref: null })) }));
// La gente de verdad solo se dibuja si su lugar se ve (`grupo.ts`): lo mismo acá.
vi.mock("./grupo", () => ({
  crearGrupo: (caja: HTMLElement) => {
    let gente = 0;
    const medir = (): void => void (caja.clientHeight >= 20 && (h.dibujados = gente));
    return { poner: (g: readonly unknown[]) => ((gente = g.length), medir()), medir: () => (h.medidas++, medir()) };
  },
}));

import { abrirPantalla } from "./pantalla";
import { app } from "../../state";
import { cascada } from "../../ui/ventanas/cascada-prueba";

const $ = <T extends HTMLElement>(sel: string): T => document.querySelector<T>(sel) as T;
/** Lo que mide el celular de la prueba: el alto de la pantalla, lo de arriba sin los premios, los premios y lo que va debajo del QR. */
const m = { alto: 844, dice: 150, premios: 120, gente: 110, nombre: 120, nota: 67 };
const paso = (): string => $(".vp").dataset.apretada ?? "";
const altoDeLaGente = (): number => (innerWidth <= innerHeight && paso() === "2" ? 0 : m.gente);
const PIE = 160, LEMA = 24;
const mide = (e: HTMLElement): number =>
  e.matches(".vp-dice") ? m.dice + (innerWidth <= innerHeight && paso() ? 0 : m.premios) : e.matches(".vp-gente") ? altoDeLaGente() : e.matches(".vp-nom") ? (e.childElementCount ? m.nombre : 0) : e.matches(".vp-lema") ? LEMA : e.matches(".vp-nota") ? m.nota : 0;
const arranca = (e: HTMLElement): number => (e.matches(".vp-dice") ? 72 : e.matches(".vp-gente") ? m.alto - PIE - altoDeLaGente() : 0);

const girar = (ancho: number, alto: number): void => {
  m.alto = alto;
  vi.stubGlobal("innerWidth", ancho);
  vi.stubGlobal("innerHeight", alto);
};
const ladoDelQr = (): number => h.pintar.mock.calls.at(-1)?.[1] as number;
const vuelve = (): Promise<void> => new Promise((listo) => setTimeout(listo, 0));
const ponerle = async (dir: string | null): Promise<void> => {
  $(".vp-nom").innerHTML = `<section class="nom" data-paso="${dir ? "puesto" : "nada"}"><button></button></section>`;
  h.cambiar?.(dir);
  await vuelve();
};
/** Nada de lo que va debajo del QR llega a donde empieza la gente, ni el QR sube sobre lo que se lee arriba. */
const nadaSeEncima = (): void => {
  const arriba = Number.parseFloat($(".vp-qr").style.getPropertyValue("--vp-qr-arriba")), dice = JSON.stringify({ m, paso: paso(), arriba, lado: ladoDelQr() });
  expect(arriba, dice).toBeGreaterThan(72 + mide($(".vp-dice")));
  expect(arriba + ladoDelQr() + m.nombre + LEMA, dice).toBeLessThanOrEqual(arranca($(".vp-gente")));
};

const espias: { mockRestore: () => void }[] = [];
beforeEach(() => {
  vi.stubEnv("VITE_NOMBRES", "1");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener: () => undefined, removeEventListener: () => undefined }));
  localStorage.clear();
  document.body.innerHTML = '<button id="abre"></button><div id="names"></div><input id="prize" value="Una bici"><input id="nw" value="1"><div id="stadium" style="display:none"></div>';
  Object.assign(h, { cambiar: null, medidas: 0, dibujados: 0, lista: ["Ana Quispe", "Beto Rojas", "Nora Vargas"] });
  Object.assign(m, { dice: 150, premios: 120, gente: 110, nombre: 120, nota: 67 });
  h.pintar.mockReset();
  app.frozen = null;
  app.drawn = null;
  espias.push(
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return mide(this); }),
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) { return arranca(this); }),
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) { return this.matches(".vp-grupo") ? altoDeLaGente() : 0; }),
  );
});
afterEach(() => {
  document.querySelector<HTMLElement>(".vp [data-cerrar]")?.click();
  for (const e of espias.splice(0)) e.mockRestore();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const abrir = async (ancho: number, alto: number): Promise<void> => {
  girar(ancho, alto);
  await abrirPantalla($("#abre"));
  await vi.waitFor(() => expect(h.cambiar).not.toBeNull());
  await vuelve();
};

describe("la pantalla parada con la dirección puesta", () => {
  it("donde entra todo, no se va nada", async () => {
    await abrir(412, 1100);
    await ponerle("https://tinkazo.example.org/devfest");
    expect(paso()).toBe("");
    expect(ladoDelQr()).toBeGreaterThanOrEqual(150);
    nadaSeEncima();
  });

  it("si no entra, primero se van los premios: la gente se queda", async () => {
    await abrir(390, 844);
    await ponerle("https://tinkazo.example.org/devfest");
    expect(paso()).toBe("1");
    expect(ladoDelQr()).toBeGreaterThanOrEqual(150);
    nadaSeEncima();
  });

  it("y la gente, solo si todavía no alcanza", async () => {
    m.nombre = 170;
    await abrir(360, 800);
    await ponerle("https://tinkazo.example.org/un-nombre-bien-largo-de-verdad");
    expect(paso()).toBe("2");
    expect(ladoDelQr()).toBeGreaterThanOrEqual(150);
    nadaSeEncima();
  });

  it("quien llega mientras su lugar está tomado se dibuja al volver: al sacar la dirección y al girar el celular", async () => {
    m.nombre = 170;
    await abrir(360, 800);
    for (const [vueltas, volver] of ([["sacar", async () => { m.nombre = 40; await ponerle(null); }], ["girar", async () => { girar(800, 360); window.dispatchEvent(new Event("resize")); await vuelve(); }]] as const).entries()) {
      m.nombre = 170;
      girar(360, 800);
      await ponerle("https://tinkazo.example.org/un-nombre-bien-largo-de-verdad");
      expect(paso(), volver[0]).toBe("2");
      const antes = h.dibujados;
      h.lista = [...h.lista, `Persona ${vueltas}`];
      $("#names").append(document.createElement("i"));
      await vi.waitFor(() => expect($(".vp-cuantos b").textContent).toBe(String(h.lista.length)));
      expect(h.dibujados, "con su lugar tomado no se dibuja").toBe(antes);
      await volver[1]();
      expect(altoDeLaGente(), volver[0]).toBeGreaterThan(0);
      expect(h.dibujados, volver[0]).toBe(h.lista.length);
    }
  });

  it("si la nota lleva un renglón más, la gente sube lo que haga falta: no le cae encima", async () => {
    const nota = cascada(["src/nombre/nombre.css", "src/juntos/mundo/pantalla.css"], { ancho: 360, alto: 800 });
    m.nota = 84;
    await abrir(412, 1100);
    await ponerle("https://tinkazo.example.org/devfest");
    expect($(".vp").style.getPropertyValue("--vp-nota-alto")).toBe("84px");
    expect(nota($(".vp-gente"), "bottom")).toContain("92px + var(--vp-nota-alto, 0px)");
  });

  it("acostada no se va nada, y de vuelta parada se acomoda otra vez", async () => {
    await abrir(390, 844);
    await ponerle("https://tinkazo.example.org/devfest");
    girar(844, 390);
    window.dispatchEvent(new Event("resize"));
    await vuelve();
    expect(paso()).toBe("");
    girar(390, 844);
    window.dispatchEvent(new Event("resize"));
    await vuelve();
    expect(paso()).toBe("1");
    nadaSeEncima();
  });
});
