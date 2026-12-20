// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Más opciones, en la ficha, no se abre solo: el premio y cuántos ganan están siempre a la vista. El pliegue del resultado se
 * arma en el navegador (`plegarElResultado`): se cuida que cada id que busca esté en `index.html` y su texto en los dos idiomas.
 */
describe("Más opciones", () => {
  it("no se abre por un premio escrito ni por cuántos ganan, que están afuera", async () => {
    vi.resetModules();
    document.body.innerHTML = new DOMParser().parseFromString(readFileSync(join(process.cwd(), "index.html"), "utf8"), "text/html").body.innerHTML;
    const { initPlegables } = await import("./plegable");
    initPlegables();
    const mas = document.getElementById("mas-opciones") as HTMLDetailsElement;
    const prize = document.getElementById("prize") as HTMLInputElement;
    expect(mas.contains(prize)).toBe(false);
    expect(mas.contains(document.getElementById("ganadores-control"))).toBe(false);
    prize.value = "Termo";
    prize.dispatchEvent(new Event("input", { bubbles: true }));
    expect(mas.open).toBe(false);
  });
});

describe("el pliegue del resultado", () => {
  // Con jsdom, import.meta.url no es una URL de archivo: las rutas salen de la raíz del proyecto.
  const fuente = readFileSync(join(process.cwd(), "src", "ui", "plegable.ts"), "utf8");
  const html = readFileSync(join(process.cwd(), "index.html"), "utf8");
  const creados = new Set(["mas-resultado"]);
  const buscados = [...fuente.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1] as string).filter((id) => !creados.has(id));

  it("busca solo ids que están en index.html", () => {
    expect(buscados).toEqual(expect.arrayContaining(["again-acciones", "btn-again-nueva", "btn-copy", "btn-email", "btn-whatsapp", "btn-registro", "btn-ver-en-vivo", "btn-pasar-oficial"]));
    const faltan = buscados.filter((id) => !new RegExp(`\\bid="${id}"`).test(html));
    expect(faltan).toEqual([]);
  });

  it("la línea de debajo de Cambiar lista se ve antes del toque, y en pocas palabras (#644)", () => {
    // El resultado con Más abierto tiene tope de palabras (docs/ux.md): la línea se ve, pero corta.
    const linea = new DOMParser().parseFromString(html, "text/html").getElementById("again-nueva-dice");
    expect(linea?.classList.contains("sr-only")).toBe(false);
    for (const l of ["es", "en"] as const) {
      expect(String(T[l].againNuevaDice).split(/\s+/).length, l).toBeLessThanOrEqual(4);
      expect(String(T[l].againNuevaDiceVacia).split(/\s+/).length, l).toBeLessThanOrEqual(4);
    }
    // Quién queda afuera con Otro premio es para el lector: a la vista pasaba el tope de palabras del resultado.
    const afuera = new DOMParser().parseFromString(html, "text/html").getElementById("again-afuera");
    expect(afuera?.classList.contains("sr-only")).toBe(true);
  });

  it("la línea de Cambiar lista ocupa la fila entera, pegada debajo del botón: no es un cuadro más de la grilla de Más (#644)", () => {
    const css = readFileSync(join(process.cwd(), "src", "ficha.css"), "utf8");
    const reglas = css.split("}").filter((r) => r.includes("#again-nueva-dice"));
    expect(reglas.some((r) => r.includes("details.mas .row") && r.includes("grid-column: 1 / -1"))).toBe(true);
    // Con dos columnas, Cambiar lista toma su fila: la línea queda debajo de él, y los demás siguen de a pares.
    expect(css.split("}").some((r) => r.includes("details.mas .row > #btn-again-nueva") && r.includes("grid-column: 1 / -1"))).toBe(true);
  });

  it("el título del pliegue está en español y en inglés", () => {
    for (const l of ["es", "en"] as const) expect(typeof T[l].masResultado, l).toBe("string");
  });

  it("lo que se usa poco va en Más, como botones con su ícono: otra lista, copiar, correo, ver el registro, el QR para ver en vivo, pasar a Oficial y opinar", async () => {
    vi.resetModules();
    document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
    const { initPlegables } = await import("./plegable");
    initPlegables();
    const mas = document.getElementById("mas-resultado") as HTMLDetailsElement;
    const botones = ["btn-again-nueva", "btn-copy", "btn-email", "btn-registro", "btn-ver-en-vivo", "btn-pasar-oficial", "feedback-fin"];
    for (const id of [...botones, "again-sigue"]) expect(mas.contains(document.getElementById(id)), id).toBe(true);
    // Ningún enlace suelto: cada uno es un botón de la fila, con su ícono de la familia.
    for (const id of botones) {
      const el = document.getElementById(id) as HTMLElement;
      expect(el.parentElement?.classList.contains("row"), id).toBe(true);
      expect(el.classList.contains("ghost"), id).toBe(true);
      expect(el.dataset.ico, id).toBeTruthy();
    }
    // Debajo de Cambiar lista, la línea que dice qué hace (issue 624), a la vista (#644).
    const dice = document.getElementById("again-nueva-dice") as HTMLElement;
    expect(document.getElementById("btn-again-nueva")?.nextElementSibling).toBe(dice);
    expect(dice.textContent).toBe(T.es.againNuevaDice);
    expect(dice.classList.contains("sr-only")).toBe(false);
    // La historia del nombre no va en el resultado de la herramienta: tiene su página.
    for (const id of ["lore-box", "leyenda-box"]) expect(mas.contains(document.getElementById(id)), id).toBe(false);
    // La acción principal y lo de todos los días no se pliegan: Compartir, Otro premio, En grande, Otro juego y WhatsApp.
    for (const id of ["btn-proof", "btn-again-sin", "btn-grande", "btn-otro-juego", "btn-whatsapp"]) expect(mas.contains(document.getElementById(id)), id).toBe(false);
    expect(document.getElementById("btn-whatsapp")?.closest(".grande-row")).not.toBeNull();
    expect(mas.open).toBe(false);
    // Con su ícono, como Más opciones de la ficha.
    expect(mas.querySelector("summary")?.dataset.ico).toBe("formas");
  });

  it("en el ensayo, que esconde Más, Opinar queda a la vista en su lugar, y al salir vuelve a Más", async () => {
    vi.resetModules();
    document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
    delete document.body.dataset.ensayo;
    const { initPlegables } = await import("./plegable");
    initPlegables();
    const mas = document.getElementById("mas-resultado") as HTMLDetailsElement;
    const opinar = document.getElementById("feedback-fin") as HTMLElement;
    const leyenda = document.getElementById("leyenda-box") as HTMLElement;
    expect(mas.contains(opinar)).toBe(true);
    // ficha.css esconde Más con el ensayo (body[data-ensayo="1"] #mas-resultado): lo que queda adentro no tiene entrada.
    document.body.dataset.ensayo = "1";
    await new Promise((r) => setTimeout(r, 0));
    expect(mas.contains(opinar)).toBe(false);
    expect(opinar.nextElementSibling).toBe(leyenda);
    delete document.body.dataset.ensayo;
    await new Promise((r) => setTimeout(r, 0));
    expect(mas.contains(opinar)).toBe(true);
    expect(opinar.parentElement?.classList.contains("row")).toBe(true);
  });

  it("si el ensayo ya estaba puesto al armar el pliegue, Opinar no entra en Más", async () => {
    vi.resetModules();
    document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
    document.body.dataset.ensayo = "1";
    const { initPlegables } = await import("./plegable");
    initPlegables();
    const mas = document.getElementById("mas-resultado") as HTMLDetailsElement;
    expect(mas.contains(document.getElementById("feedback-fin"))).toBe(false);
    delete document.body.dataset.ensayo;
  });
});
