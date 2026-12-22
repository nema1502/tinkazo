// @vitest-environment jsdom
/** La gente baja recién con la pantalla de verdad a la vista: nunca le gana al botón. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usarTextos } from "../../idioma";
import { cuandoSePuedaTocar, frenarConLaPestanaEscondida, marcarAQuienGano } from "./cuando";

const PAGINA = `<main class="cmp"><section id="cmp-estado"><div class="cmp-hero"><p>Un momento</p></div></section><section id="cmp-saber" hidden></section></main>`;
const raiz = (): HTMLElement => document.querySelector(".cmp") as HTMLElement;
/** Pinta la vista previa como la página: esconde la espera sin borrarla. */
function pintarLaPrevia(mas = ""): void {
  (document.getElementById("cmp-estado") as HTMLElement).hidden = true;
  const saber = document.getElementById("cmp-saber") as HTMLElement;
  saber.hidden = false;
  saber.innerHTML = `<div class="cmp-hero">Premio</div>${mas}`;
}

beforeEach(() => {
  vi.useFakeTimers();
  usarTextos({ es: { cpCargando: "Un momento", cpGanaste: "Ganaste" }, en: {} });
  document.body.innerHTML = PAGINA;
});
afterEach(() => vi.useRealTimers());

describe("cuándo baja la gente", () => {
  it("con la espera de la carga a la vista no baja nada, y con la previa baja una sola vez", async () => {
    const traer = vi.fn();
    cuandoSePuedaTocar(raiz(), traer);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(traer).not.toHaveBeenCalled();
    pintarLaPrevia();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(traer).toHaveBeenCalledTimes(1);
    pintarLaPrevia();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(traer).toHaveBeenCalledTimes(1);
  });

  it("el botón de Google va primero", async () => {
    const traer = vi.fn();
    cuandoSePuedaTocar(raiz(), traer);
    pintarLaPrevia('<div class="cmp-google"></div>');
    await vi.advanceTimersByTimeAsync(1_400);
    expect(traer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(traer).toHaveBeenCalledTimes(1);
  });

  it("si la pantalla ya está pintada, no espera a que cambie", async () => {
    const traer = vi.fn();
    pintarLaPrevia();
    cuandoSePuedaTocar(raiz(), traer);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(traer).toHaveBeenCalledTimes(1);
  });
});

describe("quien ganó y vuelve con la campaña terminada", () => {
  /** Pinta el cierre como la página: la clase de siempre y el cartel, todo en el mismo turno. */
  function pintarElCierre(titulo: string): HTMLElement {
    const seccion = document.getElementById("cmp-estado") as HTMLElement;
    seccion.className = "cmp-estado cmp-termino cmp-solo";
    const cartel = document.createElement("div"), h1 = document.createElement("h1");
    cartel.className = "cmp-hero";
    h1.textContent = titulo;
    cartel.append(h1);
    seccion.replaceChildren(cartel);
    return seccion;
  }

  it("su cartel queda marcado antes de verse, y cada vez que se repinta", async () => {
    marcarAQuienGano(document.getElementById("cmp-estado") as HTMLElement);
    for (let vez = 0; vez < 2; vez++) {
      const seccion = pintarElCierre("Ganaste");
      // Alcanza con terminar el turno: el navegador pinta después, y acá no pasó ni un milisegundo.
      await Promise.resolve();
      expect(seccion.classList.contains("cmp-ganada")).toBe(true);
    }
  });

  it("a quien no ganó no se lo marca", async () => {
    marcarAQuienGano(document.getElementById("cmp-estado") as HTMLElement);
    const seccion = pintarElCierre("El sorteo terminó");
    await Promise.resolve();
    expect(seccion.classList.contains("cmp-ganada")).toBe(false);
  });
});

describe("la pestaña escondida", () => {
  it("frena lo que se mueve, y al volver lo suelta", () => {
    const escondida = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    frenarConLaPestanaEscondida();
    expect(document.documentElement.hasAttribute("data-quieta")).toBe(false);
    escondida.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(document.documentElement.hasAttribute("data-quieta")).toBe(true);
    escondida.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(document.documentElement.hasAttribute("data-quieta")).toBe(false);
    escondida.mockRestore();
  });
});
