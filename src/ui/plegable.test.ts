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

  it("la línea de debajo de Cambiar lista es para el lector de pantalla: no suma palabras a la vista (issue 624)", () => {
    // El resultado con Más abierto tiene tope de palabras (docs/ux.md): la línea se lee con el botón, no en la pantalla.
    // Issue 644: corta y a la vista, con cuenta en Prueba daba 27, por encima del tope de 25.
    const linea = new DOMParser().parseFromString(html, "text/html").getElementById("again-nueva-dice");
    expect(linea?.classList.contains("sr-only")).toBe(true);
    // Ni una regla de la ficha que le devuelva tamaño o lugar a la vista.
    const css = readFileSync(join(process.cwd(), "src/ficha.css"), "utf8");
    expect(css).not.toContain("#again-nueva-dice");
    // Quién queda afuera con Otro sorteo también es para el lector: a la vista pasaba el tope de palabras del resultado.
    const afuera = new DOMParser().parseFromString(html, "text/html").getElementById("again-afuera");
    expect(afuera?.classList.contains("sr-only")).toBe(true);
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
    // Debajo de Cambiar lista, la línea que dice qué hace (issue 624), para el lector de pantalla.
    const dice = document.getElementById("again-nueva-dice") as HTMLElement;
    expect(document.getElementById("btn-again-nueva")?.nextElementSibling).toBe(dice);
    expect(dice.textContent).toBe(T.es.againNuevaDice);
    expect(dice.classList.contains("sr-only")).toBe(true);
    // La historia del nombre no va en el resultado de la herramienta: tiene su página.
    for (const id of ["lore-box", "leyenda-box"]) expect(mas.contains(document.getElementById(id)), id).toBe(false);
    // La acción principal y lo de todos los días no se pliegan: Compartir, Otro sorteo, En grande, Otro juego y WhatsApp.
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
