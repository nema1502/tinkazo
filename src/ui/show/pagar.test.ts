// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../qr", () => ({ pintarQrDelComprobante: vi.fn(async () => true) }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: vi.fn(async () => null) }));

import { setLang } from "../../i18n";
import { app, type Beacon } from "../../state";
import { pantallaDelShow, type ResultadoParaVer, type ShowQueEmpieza } from "./enganche";
import { montarElShow } from "./show";

/** El panel para pagar los premios queda debajo de la escena de quien ganó: con algo para pagar, un botón lleva a él. */
const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina"];
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const escena = (): HTMLElement | null => document.querySelector(".sg");
const pagar = (): HTMLButtonElement | null => document.querySelector("#sg-pagar");
const seVe = (): boolean => pagar()?.hidden === false;
const enMas = (): boolean => pagar()?.closest("#mas-resultado .row") != null;
const show = (mas: Partial<ShowQueEmpieza> = {}): ShowQueEmpieza => ({ nombres: NOMBRES, ganadores: [1], premio: "50 USDC", vistos: [], total: 1, turnos: false, stand: false, ...mas });
const resultado = (mas: Partial<ResultadoParaVer> = {}): ResultadoParaVer => ({ enlace: Promise.resolve(""), corto: false, volverA: $("btn-proof") as HTMLButtonElement, vistos: [0], recien: 0, noEsta: null, ...mas });
const paso = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** El panel como lo deja `pagos-resultado.ts`, con cómo está cada premio. */
async function panel(...estados: string[]): Promise<void> {
  $("pagos-box").innerHTML = `<h3>Ganadores y premios</h3><ol>${estados.map((e) => `<li><span class="gan-est ${e}"></span><button class="gan-pagar">Pagar premio</button></li>`).join("")}</ol>`;
  $("pagos-box").style.display = "block";
  await paso();
}
let grande: Element | null = null;
async function pantallaCompleta(si: boolean): Promise<void> {
  grande = si ? document.documentElement : null;
  document.dispatchEvent(new Event("fullscreenchange"));
  await paso();
}

beforeEach(async () => {
  document.body.innerHTML = `<div id="winner-box"><div id="winner-cards"></div><p id="grab-estado" style="display:none"></p>
    <div class="row" id="again-acciones"><button class="primary" id="btn-proof">Compartir</button><button class="ghost" id="btn-again-sin">Otro premio</button></div>
    <section id="pagos-box" style="display:none"></section>
    <details id="mas-resultado"><summary>Más</summary><div class="row"><button id="btn-again-nueva">Cambiar lista</button></div></details></div>`;
  document.body.dataset.mundo = "1";
  grande = null;
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => grande });
  document.exitFullscreen = vi.fn(async () => void (await pantallaCompleta(false)));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  app.frozen = { names: NOMBRES, listHash: "ab", ts: 0, at: "-", prize: "50 USDC", round: 7 } as unknown as typeof app.frozen;
  app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon, winners: [1] };
  montarElShow();
  // Pagar y ¿Quién falta? bajan al montar el show, aparte.
  await vi.dynamicImportSettled();
});
afterEach(() => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  vi.restoreAllMocks();
  delete (document as { fullscreenElement?: unknown }).fullscreenElement;
  delete document.body.dataset.demo;
  sessionStorage.clear();
  setLang("es");
  app.frozen = null;
  app.drawn = null;
});

describe("pagar los premios desde la escena de quien ganó", () => {
  it("sin premios para una cuenta no hay botón, y llega con el panel, adentro de Más", async () => {
    pantallaDelShow()?.resultado(show(), resultado());
    expect(seVe()).toBe(false);
    await panel("pendiente");
    expect(seVe()).toBe(true);
    expect(pagar()?.textContent).toBe("Pagar el premio");
    expect(enMas()).toBe(true);
    // Primero en la lista: es larga, y su final queda debajo del borde.
    expect($("mas-resultado").querySelector("button")).toBe(pagar());
    // La acción principal sigue siendo una sola.
    expect(escena()?.querySelectorAll(".sg-abajo .primary")).toHaveLength(1);
    expect(pagar()?.classList.contains("primary")).toBe(false);
    await panel("en-mano", "en-mano");
    expect(seVe()).toBe(false);
  });

  it("solo invita a pagar lo que falta pagar, y nunca dice que se pagó algo que no sabe", async () => {
    pantallaDelShow()?.resultado(show(), resultado());
    for (const [estados, dice] of [
      [["pendiente", "pagado"], "Pagar el premio"],
      [["en-mano", "vencido"], "Pagar el premio"],
      [["sin-consulta", "pendiente"], "Pagar el premio"],
      [["cargando"], "Ver los premios"],
      [["sin-consulta"], "Ver los premios"],
      [["pagado", "sin-consulta"], "Ver los premios"],
      [["pagado", "pagado"], "Ver los premios"],
    ] as const) {
      await panel(...estados);
      expect([estados, seVe(), pagar()?.textContent]).toEqual([estados, true, dice]);
    }
  });

  it("con la escena abierta la fila de botones no cambia al llegar el panel, con y sin pantalla completa, con uno o con todos", async () => {
    app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon, winners: [1, 3], revelados: 2 } as typeof app.drawn;
    const todos = [show({ ganadores: [1, 3], total: 2, vistos: [0, 1] }), resultado({ vistos: [0, 1] })] as const;
    // Quien organiza puede proyectar sin la pantalla completa de la página: la sala mira igual.
    for (const completa of [false, true]) for (const [s, r] of [[show(), resultado()], todos] as const) {
      $("pagos-box").innerHTML = "";
      grande = completa ? document.documentElement : null;
      pantallaDelShow()?.resultado(s, r);
      const fila = escena()?.querySelector(".sg-abajo") as HTMLElement, aLaVista = (): Element[] => [...fila.querySelectorAll("*")].filter((e) => !e.closest("#mas-resultado .row"));
      const antes = aLaVista();
      expect(antes.length).toBeGreaterThan(2);
      for (const e of ["cargando", "pendiente", "sin-consulta", "pagado"]) {
        await panel(e, e);
        expect(seVe() && enMas()).toBe(true);
        expect(aLaVista()).toEqual(antes);
      }
      document.querySelector<HTMLButtonElement>(".sg-x")?.click();
      expect(escena()).toBeNull();
    }
  });

  it("un toque cierra la escena y deja el panel a la vista, con el foco adentro", async () => {
    await panel("pendiente");
    const antes = document.body.innerHTML;
    pantallaDelShow()?.resultado(show(), resultado());
    pagar()?.click();
    expect(escena()).toBeNull();
    const caja = $("pagos-box");
    expect(document.activeElement).toBe(caja);
    expect(caja.scrollIntoView).toHaveBeenCalled();
    // El foco va al panel y no a Pagar premio: un Enter de más no abre un pago.
    expect(caja.getAttribute("tabindex")).toBe("-1");
    // En la página no queda nada de la escena.
    expect(pagar()).toBeNull();
    caja.removeAttribute("tabindex");
    expect(document.body.innerHTML).toBe(antes);
  });

  it("si el panel vive en su propia ventana, la abre", async () => {
    pantallaDelShow()?.resultado(show(), resultado());
    await panel("pendiente");
    const ventana = document.createElement("dialog"), abrir = document.createElement("button"), alAbrir = vi.fn();
    abrir.id = "mundo-ver-pagos";
    abrir.addEventListener("click", alAbrir);
    document.body.append(abrir, ventana);
    ventana.append($("pagos-box"));
    pagar()?.click();
    expect(escena()).toBeNull();
    expect(alAbrir).toHaveBeenCalledTimes(1);
  });

  it("en pantalla completa el toque la suelta y se llega igual al panel", async () => {
    grande = document.documentElement;
    pantallaDelShow()?.resultado(show(), resultado());
    await panel("pendiente");
    $("mas-resultado").setAttribute("open", "");
    pagar()?.click();
    await paso();
    expect(escena()).toBeNull();
    expect(document.activeElement).toBe($("pagos-box"));
    // Más vuelve a la página cerrado y sin el botón.
    expect($("mas-resultado").querySelectorAll("button")).toHaveLength(1);
    expect($("mas-resultado").hasAttribute("open")).toBe(false);
  });

  it("con varios premios está cuando se ve a todos, y no antes", async () => {
    app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon, winners: [1, 3], revelados: 2 } as typeof app.drawn;
    await panel("pendiente", "pendiente");
    pantallaDelShow()?.resultado(show({ lugar: 1, total: 2, vistos: [1] }), resultado({ vistos: [0, 1] }));
    expect(pagar()).toBeNull();
    document.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(escena()?.querySelector(".sg-tabla")).not.toBeNull());
    expect(seVe()).toBe(true);
  });

  it("en el golpe, sin el resultado, y en la demo no existe", async () => {
    await panel("pendiente");
    pantallaDelShow()?.empieza(show());
    const { caraDelShow } = await import("../../games/cara");
    caraDelShow()?.corona({ nombres: ["Beto Ríos"], personas: [1], desde: null, hace: 0 });
    expect(escena()).not.toBeNull();
    expect(pagar()).toBeNull();
    pantallaDelShow()?.termina();
    await paso();
    expect(escena()).toBeNull();
    $("winner-box").insertAdjacentHTML("beforeend", `<div class="demo-fin"><div class="hero-ctas"><a class="primary">Entrar</a></div></div>`);
    document.body.dataset.demo = "1";
    pantallaDelShow()?.resultado(show(), resultado());
    await paso();
    expect(escena()).not.toBeNull();
    expect(pagar()).toBeNull();
  });

  it("en inglés dice lo mismo", async () => {
    setLang("en");
    pantallaDelShow()?.resultado(show(), resultado());
    await panel("pendiente");
    expect(pagar()?.textContent).toBe("Pay the prize");
    await panel("sin-consulta");
    expect(pagar()?.textContent).toBe("See the prizes");
  });
});
