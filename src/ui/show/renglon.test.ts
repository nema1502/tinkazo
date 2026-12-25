// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../qr", () => ({ pintarQrDelComprobante: vi.fn(async () => true) }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: vi.fn(async () => null) }));

import { setLang, T } from "../../i18n";
import { app, type Beacon } from "../../state";
import { disponer } from "./disposicion";
import { pantallaDelShow, type ResultadoParaVer, type ShowQueEmpieza } from "./enganche";
import { AIRE_DEL_RENGLON, PISO_DE_QUIEN_GANA, guardarElRenglon } from "./renglon";
import { montarElShow } from "./show";
import { bajarLoDeVarios } from "./varios";

await bajarLoDeVarios();

/**
 * La línea que dice cómo quedó guardado el sorteo, con una sola persona que ganó: tiene su renglón entre el nombre y los botones. El
 * alto del texto lo da la prueba, porque jsdom no dibuja: 24 px por renglón y nueve por letra, más que la letra de verdad.
 */
const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina"];
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const escena = (): HTMLElement => document.querySelector(".sg") as HTMLElement;
const linea = (): HTMLElement => escena().querySelector(".sg-grab") as HTMLElement;
const show: ShowQueEmpieza = { nombres: NOMBRES, ganadores: [1], premio: "Termo", vistos: [], total: 1, turnos: false, stand: false };
const resultado = (): ResultadoParaVer => ({ enlace: Promise.resolve(""), corto: false, volverA: $("btn-proof") as HTMLButtonElement, vistos: [0], recien: 0, noEsta: null });
const alAzar = async (): Promise<void> => void (await new Promise((r) => setTimeout(r, 0)));

function pantalla(w: number, h: number): void {
  vi.stubGlobal("innerWidth", w);
  vi.stubGlobal("innerHeight", h);
}
function grabar(estado: string, texto: string): void {
  const g = $("grab-estado");
  g.style.display = "block";
  g.dataset.grabacion = estado;
  g.textContent = texto;
}
/** Dónde quedó cada cosa: el pie de la placa con el nombre, la línea entera y el primer botón. */
function lugares(): { placa: number; arriba: number; abajo: number; botones: number } {
  const lienzo = escena().querySelector("canvas") as HTMLCanvasElement, [, y = 0, , h = 0] = (lienzo.dataset.cartel ?? "").split(",").map(Number);
  const dpr = lienzo.width / innerWidth, botones = parseFloat(escena().style.getPropertyValue("--sg-y")), abajo = botones - AIRE_DEL_RENGLON;
  return { placa: (y + h) / dpr, arriba: abajo - linea().offsetHeight, abajo, botones };
}

beforeEach(() => {
  document.body.innerHTML = `<div id="winner-box"><div id="winner-cards"></div><p id="grab-estado" style="display:none"></p>
    <div class="row" id="again-acciones"><button class="ghost" id="btn-again-sin">Otro sorteo</button><button class="primary" id="btn-proof">Compartir</button></div>
    <details id="mas-resultado"><summary>Más</summary><div class="row"></div></details></div>`;
  document.body.dataset.mundo = "1";
  history.replaceState(null, "", "/?instant=1");
  const lienzo = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => o[k] ?? (k === "measureText" ? (s: string) => ({ width: s.length * 12 }) : () => ({ addColorStop: () => undefined })),
    set: (o, k: string, v) => ((o[k] = v), true),
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(lienzo as never);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    if (!this.classList.contains("sg-grab")) return 0;
    const lado = parseFloat(this.parentElement?.style.getPropertyValue("--sg-lado") || "14");
    return Math.ceil(((this.textContent ?? "").length * 9) / (innerWidth - 2 * lado - 24)) * 24 + 10;
  });
  app.frozen = { names: NOMBRES, listHash: "ab", ts: 0, at: "-", prize: "Termo", round: 7 } as unknown as typeof app.frozen;
  app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon, winners: [1] };
  montarElShow();
});
afterEach(() => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setLang("es");
  app.frozen = null;
  app.drawn = null;
  history.replaceState(null, "", "/");
});

const PANTALLAS = [[1366, 768], [1920, 1080], [390, 844], [320, 568], [683, 384]] as const;

describe("la línea que dice cómo quedó guardado, con una sola persona", () => {
  for (const idioma of ["es", "en"] as const) {
    for (const [w, h] of PANTALLAS) {
      it(`a ${w}x${h} en ${idioma}, ni el texto más largo pisa el nombre ni los botones`, async () => {
        setLang(idioma);
        pantalla(w, h);
        pantallaDelShow()?.resultado(show, resultado());
        const sola = lugares();
        for (const [estado, clave] of [["pendiente", "grabPendiente"], ["error", "grabEnLaPagina"], ["no-coincide", "grabNoCoincide"]] as const) {
          grabar(estado, String(T[idioma][clave]));
          await alAzar();
          expect(linea().textContent, estado).toBe(T[idioma][clave]);
          const { placa, arriba, abajo, botones } = lugares();
          expect(placa, estado).toBeGreaterThan(0);
          expect(placa, estado).toBeLessThanOrEqual(arriba);
          expect(abajo, estado).toBeLessThan(botones);
          // Los botones no se corren: solo sube la escena.
          expect(botones, estado).toBe(sola.botones);
        }
      });
    }
  }

  it("guardado no ocupa lugar: la escena vuelve a su medida", async () => {
    pantalla(1366, 768);
    pantallaDelShow()?.resultado(show, resultado());
    const { placa } = lugares();
    grabar("pendiente", "Se guarda solo en cuanto se pueda.");
    await alAzar();
    expect(lugares().placa).toBeLessThan(placa);
    grabar("guardado", "Guardado");
    await alAzar();
    expect(lugares().placa).toBe(placa);
  });

  it("si ya estaba al abrir la escena, tiene su renglón desde el principio", () => {
    pantalla(390, 844);
    grabar("pendiente", String(T.es.grabPendiente));
    pantallaDelShow()?.resultado(show, resultado());
    const { placa, arriba } = lugares();
    expect(placa).toBeLessThanOrEqual(arriba);
  });

  it("al achicar la ventana el texto se parte en más renglones, y el lugar crece con él", async () => {
    pantalla(1366, 768);
    pantallaDelShow()?.resultado(show, resultado());
    grabar("no-coincide", String(T.es.grabNoCoincide));
    await alAzar();
    const antes = linea().offsetHeight;
    pantalla(390, 844);
    dispatchEvent(new Event("resize"));
    await vi.waitFor(() => expect(linea().offsetHeight).toBeGreaterThan(antes));
    await vi.waitFor(() => expect(lugares().placa).toBeLessThanOrEqual(lugares().arriba));
  });

  it("va arriba de los botones y no contra el borde", () => {
    const css = readFileSync("src/ui/show/show.css", "utf8");
    const regla = /\n\.sg-gano \.sg-grab \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(regla).toContain(`top: calc(var(--sg-y) - var(--sg-encima, 0px) - ${AIRE_DEL_RENGLON}px)`);
    expect(regla).toContain("bottom: auto");
    expect(regla).toContain("transform: translateY(-100%)");
    expect(css.indexOf("\n.sg-gano .sg-grab {")).toBeGreaterThan(css.indexOf("\n.sg-grab { position: absolute;"));
  });
});

describe("la línea con la tira de juegos abierta, y en una pantalla muy baja", () => {
  /** Una escena de mentira: a quien ganó le quedan `alto` píxeles si no se corre, y la línea ocupa `linea`. */
  function conEscena(alto: number, mide: number, clases = "sg sg-gano"): { linea: HTMLElement; medir: () => void; hueco: number; queda: number; pieCon: (h: number) => number } {
    document.body.innerHTML = `<div class="${clases}"><p class="sg-grab"></p></div>`;
    const raiz = document.body.firstElementChild as HTMLElement, l = raiz.firstElementChild as HTMLElement;
    vi.spyOn(l, "offsetHeight", "get").mockReturnValue(mide);
    const c = { raiz, hueco: 0, pieCon: (h: number) => 300 - h, tarimaCon: (h: number) => alto - h, medir: (): void => undefined };
    const de = { linea: l, hueco: 0, queda: alto, pieCon: c.pieCon, medir: (): void => undefined };
    c.medir = () => {
      de.hueco = c.hueco;
      de.queda = c.tarimaCon(c.hueco);
      c.pieCon = (h) => 300 - h;
    };
    guardarElRenglon(c, l);
    de.medir = () => {
      c.medir();
      de.pieCon = c.pieCon;
    };
    return de;
  }

  it("lo que no coincide y lo que hay que hacer se leen también con la tira abierta. Lo que se arregla solo espera", () => {
    for (const [estado, lugar] of [["no-coincide", 70], ["en-la-pagina", 70], ["pendiente", 0], ["guardado", 0]] as const) {
      const de = conEscena(500, 60, "sg sg-gano sg-con-tira");
      de.linea.dataset.grabacion = estado;
      de.medir();
      expect(de.hueco, estado).toBe(lugar);
      expect(de.pieCon(0), estado).toBe(300);
    }
    const css = readFileSync("src/ui/show/show.css", "utf8");
    expect(css).toContain('.sg-con-tira .sg-grab:not([data-grabacion="no-coincide"], [data-grabacion="en-la-pagina"]) { clip-path: inset(50%); }');
    expect(css).not.toMatch(/\.sg-con-tira \.sg-grab \{/);
  });

  it("en una pantalla baja no le saca todo el lugar a quien ganó: el texto se corre con el dedo", () => {
    for (const alto of [140, 160, 180, 220, 300]) {
      const de = conEscena(alto, 210);
      de.linea.dataset.grabacion = "en-la-pagina";
      de.medir();
      expect(de.queda, String(alto)).toBeGreaterThanOrEqual(Math.min(PISO_DE_QUIEN_GANA, alto - 78));
      const tope = parseFloat(de.linea.style.maxHeight);
      expect(tope, String(alto)).toBe(de.hueco - AIRE_DEL_RENGLON);
      expect(tope, String(alto)).toBeGreaterThan(30);
    }
    // Donde entra entera, nada cambia.
    const de = conEscena(600, 210);
    de.linea.dataset.grabacion = "en-la-pagina";
    de.medir();
    expect([de.hueco, de.linea.style.maxHeight]).toEqual([210 + AIRE_DEL_RENGLON, ""]);
  });

  it("en el celular más bajo, con el aviso más largo, quien ganó sigue a la vista", async () => {
    for (const idioma of ["es", "en"] as const) {
      setLang(idioma);
      pantalla(320, 480);
      pantallaDelShow()?.resultado(show, resultado());
      grabar("no-coincide", String(T[idioma].grabNoCoincide));
      await alAzar();
      const medir = (texto: string, px: number): number => texto.length * px * 0.5, hueco = (parseFloat(linea().style.maxHeight) || linea().offsetHeight) + AIRE_DEL_RENGLON;
      const suya = disponer({ nombre: "Beto Ríos", conQr: false, retrato: true }, 320, 480 - hueco, medir);
      expect(suya.tarima.h, idioma).toBeGreaterThan(40);
      document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    }
  });
});
