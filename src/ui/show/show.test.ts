// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../qr", () => ({ pintarQrDelComprobante: vi.fn(async (img: HTMLImageElement, enlace: string) => {
  img.dataset.enlace = enlace;
  return true;
}) }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: vi.fn(async () => null) }));
vi.mock("../../games/overlay", async (de) => ({ ...(await de<object>()), skipGame: vi.fn() }));

import { caraDelShow } from "../../games/cara";
import { skipGame } from "../../games/overlay";
import { app, type Beacon } from "../../state";
import { alTocarAusente } from "../resultado-ganadores";
import { pantallaDelShow, type ResultadoParaVer, type ShowQueEmpieza } from "./enganche";
import { cualDeLosIguales, montarElShow } from "./show";
import type { AvisoDelShow } from "./momentos";

/**
 * La pantalla del show con la cara nueva: nada delata a nadie antes del golpe, los botones son los de la página y vuelven a su
 * lugar, y con lugares por mostrar no sale nada que nombre a los que faltan.
 */
const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina"];
const baliza = { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon;
const POR_LUGAR = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Termo";
let avisos: AvisoDelShow[] = [];

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const escena = (): HTMLElement | null => document.querySelector(".sg");
const paso = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function pagina(): void {
  document.body.innerHTML = `<div id="stadium"></div><div id="winner-box">
    <div id="winner-cards"></div><p id="grab-estado" style="display:none"></p>
    <section id="again-row"><div class="row" id="again-acciones"><button class="primary" id="btn-again-sin">Siguiente: Termo</button><button class="ghost" id="btn-proof">Compartir</button></div></section>
    <div class="row grande-row"><button id="btn-grande">En grande</button><button id="btn-otro-juego">Otro juego</button><a id="btn-whatsapp">WhatsApp</a></div>
    <details id="mas-resultado"><summary>Más</summary><div class="row"><button id="btn-again-nueva">Cambiar lista</button><button id="btn-copy">Copiar</button></div></details></div>`;
  document.body.dataset.mundo = "1";
}
function sortear(premio: string, winners: number[], revelados?: number): void {
  app.frozen = { names: NOMBRES, listHash: "ab", ts: 0, at: "-", prize: premio, round: 7 } as unknown as typeof app.frozen;
  app.drawn = { beacon: baliza, winners, ...(revelados ? { revelados } : {}) } as typeof app.drawn;
}
const show = (mas: Partial<ShowQueEmpieza> = {}): ShowQueEmpieza => ({ nombres: NOMBRES, ganadores: [1], premio: "Termo", vistos: [], total: 1, turnos: false, stand: false, ...mas });
const resultado = (mas: Partial<ResultadoParaVer> = {}): ResultadoParaVer => ({ enlace: Promise.resolve("https://tinkazo.app/verificar.html#x"), corto: false, volverA: $("btn-proof") as HTMLButtonElement, vistos: [0], recien: 0, noEsta: null, ...mas });
const golpe = (): void => caraDelShow()?.corona({ nombres: ["Beto Ríos"], personas: [1], desde: null, hace: 0 });

const oir = (e: Event): void => void avisos.push((e as CustomEvent<AvisoDelShow>).detail);
beforeEach(() => {
  pagina();
  avisos = [];
  document.addEventListener("tinkazo:show", oir);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  HTMLElement.prototype.scrollTo ??= () => undefined;
  montarElShow();
});
afterEach(async () => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  pantallaDelShow()?.termina();
  await paso();
  pantallaDelShow()?.noEstaba(null);
  document.removeEventListener("tinkazo:show", oir);
  vi.restoreAllMocks();
  app.frozen = null;
  app.drawn = null;
});

describe("el golpe", () => {
  it("antes no hay nada de quien ganó en la página, y en el golpe está su nombre entero", () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    expect(escena()).toBeNull();
    expect(document.body.textContent).not.toContain("Beto");
    expect(avisos).toEqual([]);
    golpe();
    expect(escena()?.querySelector("h2")?.textContent).toBe("Beto Ríos");
    expect(escena()?.getAttribute("aria-label")).toBe("Ganó Beto Ríos");
    expect(avisos).toEqual([{ momento: "golpe", nombres: ["Beto Ríos"] }]);
  });

  it("mientras no está el resultado, un toque adelanta el final y no hay botones que apretar por error", () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    golpe();
    expect(escena()?.querySelector("button")).toBeNull();
    escena()?.click();
    expect(skipGame).toHaveBeenCalledTimes(1);
  });

  it("si nadie pide el resultado (una repetición, el celular de quien mira), se va sola al terminar", async () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    golpe();
    pantallaDelShow()?.termina();
    await paso();
    expect(escena()).toBeNull();
  });
});

describe("el resultado se queda en la escena", () => {
  it("los botones son los de la página, con sus ids, y al cerrar vuelven a su lugar", async () => {
    const antes = document.body.innerHTML;
    sortear("Termo", [1]);
    pantallaDelShow()?.empieza(show());
    golpe();
    const boton = $("btn-proof"), alTocar = vi.fn();
    boton.addEventListener("click", alTocar);
    pantallaDelShow()?.termina();
    expect(pantallaDelShow()?.resultado(show(), resultado())).toBe(true);
    await paso();
    expect(document.querySelectorAll(".sg")).toHaveLength(1);
    expect(escena()?.contains(boton)).toBe(true);
    expect($("btn-proof")).toBe(boton);
    boton.click();
    expect(alTocar).toHaveBeenCalledTimes(1);
    for (const id of ["btn-otro-juego", "btn-whatsapp", "btn-again-nueva"]) expect(escena()?.querySelector("#mas-resultado")?.contains($(id)), id).toBe(true);
    escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    expect(escena()).toBeNull();
    expect(document.body.innerHTML).toBe(antes);
    expect(avisos.map((a) => a.momento)).toEqual(["golpe", "gano", "fuera"]);
  });

  it("con Escape se vuelve a la página, y no si hay una ventana encima", () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.resultado(show(), resultado());
    const ventana = document.createElement("dialog");
    ventana.setAttribute("open", "");
    document.body.append(ventana);
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(escena()).not.toBeNull();
    ventana.remove();
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(escena()).toBeNull();
  });

  it("un ejemplo lo dice, ofrece lo suyo y no lleva ningún QR, que no hay nada que comprobar", async () => {
    const casos = [
      ["stand", "stand-otra", "Ronda de ejemplo: no se puede comprobar", `<div id="stand-fin"><div class="row"><button class="primary" id="stand-otra">Otra ronda</button></div><button id="stand-salir">Salir</button></div>`],
      ["ensayo", "ens-otro", "Era un ejemplo. Quien salió no vale.", `<div id="ensayo-fin"><div class="row"><button class="primary" id="ens-otro">Otro juego</button></div></div>`],
    ] as const;
    for (const [modo, id, dice, html] of casos) {
      $("winner-box").insertAdjacentHTML("beforeend", html);
      document.body.dataset[modo] = "1";
      sessionStorage.setItem(`tinkazo.${modo}`, "1");
      sortear("Termo", [1]);
      pantallaDelShow()?.resultado(show({ stand: modo === "stand" }), resultado());
      await paso();
      expect(escena()?.querySelector(".sg-nota")?.textContent, modo).toBe(dice);
      expect(escena()?.contains($(id)), modo).toBe(true);
      expect(escena()?.contains($("btn-proof")), modo).toBe(false);
      expect(escena()?.querySelector(".sg-qr"), modo).toBeNull();
      escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
      expect($(`${modo}-fin`).contains($(id)), modo).toBe(true);
      delete document.body.dataset[modo];
      sessionStorage.clear();
    }
  });

  it("dice entre cuántos salió, al lado del QR y para el lector", async () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.resultado(show(), resultado());
    expect(escena()?.querySelector(".sg-qr-letra")?.textContent).toBe("Salió entre 5 personasComprobalo");
    expect(escena()?.querySelector("p.sr-only")?.textContent).toBe("Ganó, Termo, Salió entre 5 personas");
  });

  it("el QR sale con el comprobante y un toque lo agranda", async () => {
    sortear("Termo", [1]);
    pantallaDelShow()?.resultado(show(), resultado());
    await vi.waitFor(() => expect(escena()?.querySelector<HTMLImageElement>(".sg-qr:not([hidden]) img")?.dataset.enlace).toContain("verificar"));
    const qr = escena()?.querySelector<HTMLButtonElement>(".sg-qr") as HTMLButtonElement;
    qr.click();
    expect(qr.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("varios premios", () => {
  it("con lugares por mostrar no hay QR ni nada que nombre a quienes faltan, y lo que sigue lleva su premio dibujado", async () => {
    sortear(POR_LUGAR, [1, 3, 4], 1);
    const s = show({ premio: POR_LUGAR, ganadores: [4], lugar: 3, total: 3 });
    pantallaDelShow()?.empieza(s);
    golpe();
    pantallaDelShow()?.termina();
    pantallaDelShow()?.resultado(s, resultado({ volverA: $("btn-again-sin") as HTMLButtonElement, vistos: [2], recien: 2 }));
    await paso();
    expect(escena()?.querySelector(".sg-qr")).toBeNull();
    expect(escena()?.textContent).toContain("Eva Nina");
    for (const falta of ["Beto", "Diego"]) expect(escena()?.textContent).not.toContain(falta);
    expect(escena()?.querySelector("#btn-again-sin .sg-cosa svg")).not.toBeNull();
    expect($("btn-again-sin").textContent).toBe("Siguiente: Termo 2 de 3");
    escena()?.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    expect($("btn-again-sin").innerHTML).toBe("Siguiente: Termo");
    pantallaDelShow()?.resultado(s, resultado({ volverA: $("btn-again-sin") as HTMLButtonElement, vistos: [2], recien: 2 }));
    $("btn-again-sin").click();
    // La escena sigue hasta que la tapa lo que viene: no se ve la página en el medio.
    expect(escena()).not.toBeNull();
    expect(avisos.at(-1)?.momento).toBe("sigue");
  });

  it("dice 1 de 2 solo entre los premios iguales, en el orden en que se ven", () => {
    const s = { premio: POR_LUGAR, total: 3 };
    expect(cualDeLosIguales({ ...s, vistos: [] }, 2)).toBe("1 de 2");
    expect(cualDeLosIguales({ ...s, vistos: [2] }, 1)).toBe("2 de 2");
    expect(cualDeLosIguales({ ...s, vistos: [2, 1] }, 0)).toBe("");
    expect(cualDeLosIguales({ premio: "Termo", total: 3, vistos: [0] }, 1)).toBe("2 de 3");
    expect(cualDeLosIguales({ premio: "", total: 3, vistos: [] }, 0)).toBe("");
  });

  it("con el último, Ver a todos: cada quien con su premio, y ahí está compartir", async () => {
    sortear(POR_LUGAR, [1, 3, 4], 3);
    const s = show({ premio: POR_LUGAR, ganadores: [1], lugar: 1, total: 3, vistos: [2, 1] });
    pantallaDelShow()?.resultado(s, resultado({ vistos: [0, 1, 2], recien: 0 }));
    expect(escena()?.contains($("btn-proof"))).toBe(false);
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(escena()?.querySelector(".sg-tabla")).not.toBeNull());
    expect([...(escena()?.querySelectorAll("li") ?? [])].map((li) => li.textContent)).toEqual(["Beto RíosBici", "Diego LunaTermo", "Eva NinaTermo"]);
    expect(escena()?.contains($("btn-proof"))).toBe(true);
    expect(avisos.at(-1)).toEqual({ momento: "ganaron", nombres: ["Beto Ríos", "Diego Luna", "Eva Nina"] });
  });

  it("No está pide confirmar, y después se ve a quién reemplazó", async () => {
    sortear(POR_LUGAR, [1, 3, 4], 3);
    const noEsta = vi.fn();
    pantallaDelShow()?.resultado(show({ premio: POR_LUGAR, lugar: 1, total: 3 }), resultado({ vistos: [0, 1, 2], recien: 0, noEsta }));
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(escena()?.querySelector(".sg-tabla")).not.toBeNull());
    const caja = escena()?.querySelector<HTMLElement>("li .ausente") as HTMLElement;
    caja.querySelector<HTMLButtonElement>("button")?.click();
    expect(noEsta).not.toHaveBeenCalled();
    pantallaDelShow()?.noEstaba({ nombre: "Beto Ríos", premio: POR_LUGAR });
    caja.querySelector<HTMLButtonElement>("[data-ausente-si]")?.click();
    expect(noEsta).toHaveBeenCalledWith(0);
    expect(escena()).toBeNull();
    // El sello nuevo, solo para la bici.
    sortear("Bici", [2]);
    pantallaDelShow()?.resultado(show({ premio: "Bici", ganadores: [2] }), resultado());
    escena()?.querySelector<HTMLButtonElement>("#sg-ver-todos")?.click();
    await vi.waitFor(() => expect(escena()?.querySelector(".sg-tabla")).not.toBeNull());
    expect(escena()?.querySelector("em")?.textContent).toBe("En lugar de Beto Ríos");
    expect(escena()?.querySelectorAll("li")).toHaveLength(3);
    expect(alTocarAusente).toBeTypeOf("function");
  });
});

describe("los turnos y el amigo secreto", () => {
  it("los turnos van en fila con su número, sin premios y sin el amarillo de quien gana", () => {
    sortear("Turnos", [2, 0, 1, 4, 3]);
    const s = show({ premio: "Turnos", ganadores: [2, 0, 1, 4, 3], total: 5, turnos: true });
    pantallaDelShow()?.empieza(s);
    golpe();
    expect([...(escena()?.querySelectorAll(".sg-n") ?? [])].map((n) => n.textContent)).toEqual(["1", "2", "3", "4", "5"]);
    expect(escena()?.querySelector("li .pantalla-nombre")?.textContent).toBe("Carla Soto");
    expect(escena()?.querySelector(".sg-turnos")).not.toBeNull();
    expect(escena()?.querySelector("li .sg-cosa")).toBeNull();
  });

  it("el amigo secreto muestra a cada persona con su enlace, y nunca a quién le toca", () => {
    sortear("Amigo secreto", [1, 2, 3, 4, 0]);
    $("winner-cards").innerHTML = `<ul class="amigo-lista">${NOMBRES.map((n) => `<li><span class="winner-name">${n}</span><button data-amigo-mandar>Mandar</button></li>`).join("")}</ul>`;
    expect(pantallaDelShow()?.amigo($("btn-again-nueva") as HTMLButtonElement)).toBe(true);
    const filas = [...(escena()?.querySelectorAll(".amigo-lista > li") ?? [])];
    expect(filas.map((li) => li.querySelector(".winner-name")?.textContent)).toEqual(NOMBRES);
    for (const li of filas) {
      expect(li.querySelector(".sg-quien svg")).not.toBeNull();
      expect(NOMBRES.filter((n) => li.textContent?.includes(n))).toHaveLength(1);
    }
    expect(escena()?.querySelector(".sg-tabla, .sg-n, canvas")).toBeNull();
  });
});
