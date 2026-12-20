// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { avatar, avatarColor, avatarTinta, dibujosGuardados, TOPE_DE_DIBUJOS } from "./avatar";

/**
 * El dibujo de cada persona en la herramienta (#626): el mismo emblema de siempre, en tinta sobre el tono. Sale del nombre, no
 * toca la red ni cambia lo de siempre (`avatar`, `drawAvatar` y `avatarColor` siguen iguales para los juegos, la espera y el
 * resultado). No lleva color: los acentos del emblema (el amarillo es de quien gana) dicen otra cosa en la herramienta.
 */
describe("avatarTinta", () => {
  it("es un SVG con las mismas celdas que el emblema, en el color de la letra y sin los acentos", () => {
    const svg = avatarTinta("Ana Lucía Rojas Condori");
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("viewBox")).toBe("0 0 7 7");
    const celdas = svg.querySelectorAll("rect.avatar-celda");
    const deSiempre = decodeURIComponent(avatar("Ana Lucía Rojas Condori", 22)).match(/<rect x=/g) ?? [];
    expect(celdas.length).toBe(deSiempre.length);
    expect(svg.outerHTML).toContain("currentColor");
    expect(svg.outerHTML).not.toContain(avatarColor("Ana Lucía Rojas Condori"));
  });

  it("el mismo nombre da el mismo dibujo, y dos nombres distintos, dibujos distintos", () => {
    expect(avatarTinta("Nora Beatriz Vargas Apaza").outerHTML).toBe(avatarTinta("Nora Beatriz Vargas Apaza").outerHTML);
    expect(avatarTinta("Nora Beatriz Vargas Apaza").outerHTML).not.toBe(avatarTinta("Beto Andrés Choque Limachi").outerHTML);
  });

  it("los dibujos guardados no crecen sin tope: un nombre a medio escribir por letra no llena la memoria", () => {
    for (let i = 0; i < TOPE_DE_DIBUJOS + 50; i++) avatarColor(`Ana ${i}`);
    expect(dibujosGuardados()).toBeLessThanOrEqual(TOPE_DE_DIBUJOS);
    // Vaciar la caché no cambia ningún dibujo.
    expect(avatarColor("Ana 1")).toBe(avatarColor("Ana 1"));
  });

  it("no cambia lo de siempre", () => {
    const antes = avatar("Beto Andrés Choque Limachi", 40);
    avatarTinta("Beto Andrés Choque Limachi");
    expect(avatar("Beto Andrés Choque Limachi", 40)).toBe(antes);
  });
});
