// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

/**
 * En la ficha, la línea de estado del sello queda solo para el lector de pantalla mientras dice un paso del sello: ese paso ya
 * lo dice la tecla. Todo lo demás que se escribe ahí (que todavía no se sabe si se selló, que la lista ya se sorteó, que hay que
 * tocar otra vez) es un aviso y se ve. Se comprueba con los selectores de verdad de la hoja contra el markup de verdad.
 */
const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const css = leer("src/ficha.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** Los selectores de las reglas que recortan a 1 px algo de la línea de estado. */
const recortan = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
  .filter((m) => /clip: rect\(0 0 0 0\)|clip-path: inset\(50%\)/.test(m[2] ?? "") && /txstatus|llave-espera|seal-status/.test(m[1] ?? ""))
  .flatMap((m) => (m[1] ?? "").split(/,(?![^(]*\))/).map((s) => s.trim()))
  .filter(Boolean);

const escondida = (el: Element): boolean => recortan.some((s) => el.matches(s));

beforeEach(() => {
  document.body.innerHTML = new DOMParser().parseFromString(leer("index.html"), "text/html").body.innerHTML;
  document.body.dataset.vista = "app";
  document.body.dataset.tab = "nuevo";
});

describe("la línea de estado del sello en la ficha", () => {
  it("hay una regla que la recorta, y es la de los pasos", () => {
    expect(recortan.length).toBeGreaterThan(0);
  });

  it("un paso del sello queda para el lector de pantalla, y el costo antes de aprobar se ve", async () => {
    const { showTxStatus } = await import("./anchor");
    const linea = document.getElementById("seal-status") as HTMLElement;
    showTxStatus("seal-status", "sending");
    expect(escondida(linea)).toBe(true);
    showTxStatus("seal-status", "signing", "0,01");
    expect(escondida(linea)).toBe(false);
  });

  it("los avisos que se escriben a mano en la línea se ven", () => {
    const linea = document.getElementById("seal-status") as HTMLElement;
    linea.className = "txstatus";
    linea.textContent = "Todavía no sabemos si se selló. Probá de nuevo en un momento.";
    expect(escondida(linea)).toBe(false);
  });

  it("la línea de la llave, pegada a la tecla, se ve", async () => {
    const { lineaDeLaEspera } = await import("../llave/espera");
    lineaDeLaEspera("otraVez", "es");
    const linea = document.getElementById("llave-espera") as HTMLElement;
    expect(linea.parentElement?.classList.contains("tecla")).toBe(true);
    expect(escondida(linea)).toBe(false);
  });
});
