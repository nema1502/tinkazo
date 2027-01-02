// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La pantalla parada con la dirección puesta: debajo del QR van la placa y cuántos entraron, y en algunos celulares todo eso caía encima de la
 * gente. jsdom no mide, así que acá cada cosa mide lo que en un celular de verdad, y lo escondido mide cero. Con el navegador lo mira
 * `scripts/probar-se-toca.mjs`.
 */
const ENLACE = "https://tinkazo.example.org/v/Abcd1234#clave";
const h = vi.hoisted(() => ({ cambiar: null as ((dir: string | null) => void) | null, pintar: vi.fn(), alto: 0, dibujados: 0, lista: [] as string[] }));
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
    const medir = (): void => {
      if (caja.clientHeight < 20) return;
      h.dibujados = gente;
      h.alto = caja.clientHeight;
    };
    return { poner: (g: readonly unknown[]) => ((gente = g.length), medir()), medir };
  },
}));

import { abrirPantalla } from "./pantalla";
import { app } from "../../state";
import { cascada } from "../../ui/ventanas/cascada-prueba";

const $ = <T extends HTMLElement>(sel: string): T => document.querySelector<T>(sel) as T;
/** Lo que mide el celular de la prueba: el alto de la pantalla, lo de arriba sin los premios, los premios y lo que va debajo del QR. Lo que se
 *  gana en cada paso es lo que ganan las hojas: la placa en el primero, el lema en el segundo, los premios en el tercero, la gente después. */
const m = { alto: 844, dice: 150, premios: 120, gente: 110, nombre: 120, nota: 67 };
const paso = (): string => $(".vp").dataset.apretada ?? "";
const va = (n: number): boolean => innerWidth <= innerHeight && paso().includes(String(n));
const puesta = (): boolean => !!document.querySelector('.vp-nom [data-paso="puesto"]');
const sobra = (de: string): number => Number.parseFloat($(".vp").style.getPropertyValue(`--vp-sobra-${de}`)) || 0;
const altoDeLaGente = (): number => (va(5) ? 24 : va(4) ? Math.min(m.gente, 72 + sobra("gente")) : m.gente);
const altoDelPremio = (): number => (va(3) ? Math.min(m.premios - 20, 50 + sobra("premio")) : m.premios);
const PIE = 160, LEMA = 36;
const mide = (e: HTMLElement): number =>
  e.matches(".vp-dice") ? m.dice + altoDelPremio() : e.matches(".vp-gente") ? altoDeLaGente() : e.matches(".vp-nom") ? (e.childElementCount ? m.nombre - (va(1) ? 20 : 0) : 0) : e.matches(".vp-lema") ? (va(2) && puesta() ? 0 : LEMA) : e.matches(".vp-nota") ? m.nota : 0;
const arranca = (e: HTMLElement): number => (e.matches(".vp-dice") ? (va(1) ? 62 : 72) : e.matches(".vp-gente") ? m.alto - PIE - altoDeLaGente() : 0);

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
  expect(arriba, dice).toBeGreaterThan(arranca($(".vp-dice")) + mide($(".vp-dice")));
  expect(arriba + ladoDelQr() + mide($(".vp-nom")) + mide($(".vp-lema")), dice).toBeLessThanOrEqual(arranca($(".vp-gente")));
};

const espias: { mockRestore: () => void }[] = [];
beforeEach(() => {
  vi.stubEnv("VITE_NOMBRES", "1");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener: () => undefined, removeEventListener: () => undefined }));
  localStorage.clear();
  document.body.innerHTML = '<button id="abre"></button><div id="names"></div><input id="prize" value="Una bici"><input id="nw" value="1"><div id="stadium" style="display:none"></div>';
  Object.assign(h, { cambiar: null, alto: 0, dibujados: 0, lista: ["Ana Quispe", "Beto Rojas", "Nora Vargas"] });
  Object.assign(m, { dice: 150, premios: 120, gente: 110, nombre: 120, nota: 67 });
  h.pintar.mockReset();
  app.frozen = null;
  app.drawn = null;
  espias.push(
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return mide(this); }),
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) { return arranca(this); }),
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) { return this.matches(".vp-grupo") && !va(5) ? altoDeLaGente() : 0; }),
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

const LARGA = "https://tinkazo.example.org/un-nombre-bien-largo-de-verdad";
describe("la pantalla parada con la dirección puesta", () => {
  it("donde entra todo, no se va nada", async () => {
    await abrir(412, 1100);
    await ponerle("https://tinkazo.example.org/devfest");
    expect(paso()).toBe("");
    expect(ladoDelQr()).toBeGreaterThanOrEqual(150);
    nadaSeEncima();
  });

  it("con el QR en 135, que ya se lee, no se toca nada más", async () => {
    await abrir(412, 966);
    await ponerle("https://tinkazo.example.org/devfest");
    expect(ladoDelQr()).toBeGreaterThanOrEqual(135);
    expect(ladoDelQr()).toBeLessThan(150);
    expect(paso()).toBe("");
    nadaSeEncima();
  });

  it.each([
    ["primero se junta lo que se lee, y nadie se achica", 935, "1", 120, 110],
    ["después se va el lema, que dice lo mismo que Entrá en, y nadie se achica", 910, "1 2", 120, 110],
    ["después se achica el premio, lo justo, y la gente sigue de su tamaño", 815, "1 2 3", 56, 110],
    ["y recién después la gente, lo justo", 790, "1 2 3 4", 50, 92],
  ])("si no entra, %s, y el QR se lee", async (_, alto, llega, premio, gente) => {
    await abrir(390, alto);
    await ponerle(LARGA);
    expect(paso()).toBe(llega);
    expect(ladoDelQr()).toBeGreaterThanOrEqual(135);
    expect([altoDelPremio(), altoDeLaGente()]).toEqual([premio, gente]);
    nadaSeEncima();
  });

  it("lo que le sobra al QR vuelve primero a la gente y después al premio: con alguien achicado, no mide más de lo que hace falta para leerse", async () => {
    for (let alto = 1000; alto >= 720; alto -= 1) {
      girar(390, alto);
      if (alto === 1000) await abrir(390, alto);
      await ponerle(LARGA);
      const dice = `${alto} de alto, paso ${paso()}`;
      // El premio puede volver hasta donde deja su nombre al lado.
      if (altoDeLaGente() < m.gente && !va(5)) expect(altoDelPremio(), dice).toBe(50);
      if (altoDeLaGente() < m.gente || altoDelPremio() < m.premios - 20) expect(ladoDelQr(), dice).toBeLessThanOrEqual(137);
      if (ladoDelQr() > 110) nadaSeEncima();
    }
  });

  it("sin una dirección puesta no se achica a nadie por el QR: solo si algo se encima, y ahí el lema se queda, que nada más dice qué hacer", async () => {
    m.nombre = 60;
    await abrir(390, 890);
    await ponerle(null);
    expect(ladoDelQr()).toBeLessThan(135);
    expect(paso()).toBe("");
    nadaSeEncima();
    girar(390, 790);
    await ponerle(null);
    expect(paso()).toBe("1 2 3");
    expect(altoDeLaGente()).toBe(m.gente);
    nadaSeEncima();
  });

  it("los muñecos no se van por un QR un poco más chico: solo si algo les caería encima", async () => {
    await abrir(360, 760);
    await ponerle(LARGA);
    expect(paso()).toBe("1 2 3 4");
    expect(ladoDelQr()).toBeLessThan(135);
    nadaSeEncima();
    girar(360, 735);
    await ponerle(LARGA);
    expect(paso()).toBe("1 2 3 4 5");
    nadaSeEncima();
  });

  it("la gente se acomoda al lugar que le queda, y otra vez al de antes cuando vuelve", async () => {
    await abrir(390, 790);
    await ponerle(LARGA);
    expect(h.alto).toBe(92);
    girar(412, 1100);
    window.dispatchEvent(new Event("resize"));
    await vuelve();
    expect(paso()).toBe("");
    expect(h.alto).toBe(m.gente);
  });

  /** La pantalla quieta, para preguntarles a las hojas. */
  const armar = (premios: number, dir: "puesto" | "nada" = "puesto"): void => {
    document.body.innerHTML = `<div class="vp"><div class="vp-dice"><h2></h2><ul class="vp-premios" data-n="${premios}"><li><span class="vp-cosa"></span><span class="vp-premio-n">Bici</span></li>${premios > 4 ? '<li class="vp-mas"></li>' : ""}</ul></div>
      <div class="vp-qr"><p class="vp-lema">x</p><div class="sala-nom vp-nom"><section class="nom" data-paso="${dir}"><p class="nom-placa"></p></section></div></div><p class="vp-nota">x</p><div class="vp-gente"><p class="vp-cuantos"><b>12</b></p><div class="vp-grupo"></div></div></div>`;
  };
  const HOJAS = ["src/nombre/nombre.css", "src/juntos/mundo/pantalla.css"], PASOS = ["", "1", "1 2", "1 2 3", "1 2 3 4", "1 2 3 4 5"];

  it.each([1, 2, 6])("en ningún paso se van el premio ni cuántos son, y los muñecos solo en el último (con %i premios)", (premios) => {
    armar(premios);
    const de = cascada(HOJAS, { ancho: 360, alto: 740 }), seVe = (sel: string): boolean => de($(sel), "display") !== "none";
    const GENTE = ["13vh", "13vh", "13vh", "13vh", "min(13vh, 9vh + var(--vp-sobra-gente, 0px))", "24px"];
    const ENTERO = premios === 1 ? "min(26vw, 11vh)" : premios === 2 ? "min(17vw, 8.4vh)" : "min(14vw, 7.5vh)", CHICO = ENTERO.replace(")", ", 5.6vh + var(--vp-sobra-premio, 0px))");
    for (const [i, cual] of PASOS.entries()) {
      if (cual) $(".vp").dataset.apretada = cual;
      expect([seVe(".vp-premios"), seVe(".vp-cosa"), seVe(".vp-premio-n"), seVe(".vp-cuantos"), seVe(".vp-cuantos b"), seVe(".vp-gente")], `paso ${cual}`).toEqual(Array(6).fill(true));
      expect(de($(".vp-gente"), "height"), `paso ${cual}`).toBe(GENTE[i]);
      expect(de($(".vp-premios"), "--vp-lado"), `paso ${cual}`).toBe(i < 3 ? ENTERO : CHICO);
      expect(seVe(".vp-grupo"), `paso ${cual}`).toBe(i < 5);
      expect(seVe(".vp-lema"), `paso ${cual}`).toBe(i < 2);
    }
    // El número va en su renglón de 24 px, con la letra de los demás.
    expect([de($(".vp-cuantos b"), "font-size"), de($(".vp-cuantos"), "font-size", "font"), de($(".vp-cuantos"), "line-height")]).toEqual(["inherit", "18px", "24px"]);
  });

  it("sin la dirección, Escaneá y miralo se queda en todos los pasos", () => {
    armar(1, "nada");
    for (const cual of PASOS) {
      $(".vp").dataset.apretada = cual;
      expect(cascada(HOJAS, { ancho: 360, alto: 740 })($(".vp-lema"), "display"), `paso ${cual}`).not.toBe("none");
    }
  });

  it.each([[375, 667], [360, 640], [320, 640], [375, 560]])("en uno de %i por %i la gente ya le dejó su lugar al QR, y ningún paso se lo saca", (ancho, alto) => {
    armar(1);
    for (const cual of PASOS) {
      $(".vp").dataset.apretada = cual;
      expect(cascada(HOJAS, { ancho, alto })($(".vp-gente"), "height"), `paso ${cual}`).toBe("0");
    }
  });

  it("quien llega mientras su lugar está tomado se dibuja al volver: al sacar la dirección y al girar el celular", async () => {
    await abrir(360, 720);
    for (const [vueltas, volver] of ([["sacar", async () => { m.nombre = 20; await ponerle(null); }], ["girar", async () => { girar(720, 360); window.dispatchEvent(new Event("resize")); await vuelve(); }]] as const).entries()) {
      m.nombre = 120;
      girar(360, 720);
      await ponerle("https://tinkazo.example.org/un-nombre-bien-largo-de-verdad");
      expect(paso(), volver[0]).toBe("1 2 3 4 5");
      const antes = h.dibujados;
      h.lista = [...h.lista, `Persona ${vueltas}`];
      $("#names").append(document.createElement("i"));
      await vi.waitFor(() => expect($(".vp-cuantos b").textContent).toBe(String(h.lista.length)));
      expect(h.dibujados, "con su lugar tomado no se dibuja").toBe(antes);
      await volver[1]();
      expect(altoDeLaGente(), volver[0]).toBe(m.gente);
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
    await abrir(390, 910);
    await ponerle("https://tinkazo.example.org/devfest");
    girar(910, 390);
    window.dispatchEvent(new Event("resize"));
    await vuelve();
    expect(paso()).toBe("");
    girar(390, 910);
    window.dispatchEvent(new Event("resize"));
    await vuelve();
    expect(paso()).toBe("1 2");
    nadaSeEncima();
  });
});
