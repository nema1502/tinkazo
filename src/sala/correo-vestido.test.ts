// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { textoDeBienvenida } from "../../workers/patrocinio/src/correo-bienvenida";
import { textoDeAviso } from "../../workers/patrocinio/src/llave/aviso-correo";
import { textoDelCorreo, textoDelCorreoDeToma } from "../../workers/sala/src/correo";

/**
 * Cómo se ven los correos: con las imágenes bloqueadas, con la hoja de estilos borrada y de noche. Las palabras son las del texto plano, que
 * no cambió: la carta dice lo mismo, en el mismo orden, y la marca arriba.
 */
const ENLACE = "https://tinkazo.app/?red=oficial&premio=1";
const GANO = { nombre: "Quinua", premio: "40 USDC", empresa: "Quinua & Asociados", enlace: ENLACE };
const CARTAS = [
  ...(["es", "en", null] as const).map((i) => [`bienvenida ${i}`, textoDeBienvenida(i, { nombre: "Quinua", sorteos: 3, vence: Date.UTC(2027, 1, 20) })] as const),
  ...(["crear", "perdida"] as const).map((q) => [`aviso ${q}`, textoDeAviso(q)] as const),
  ...(["es", "en"] as const).flatMap((i) => [[`a quien gana ${i}`, textoDelCorreo(i, GANO)] as const, [`en otra compu ${i}`, textoDelCorreoDeToma(i, { nombre: null, empresa: "Quinua", hora: "18:30" })] as const]),
];
/** Lo que rodea a las palabras: la página, su hoja de estilos, la carta y la marca. */
const marco = (html: string): string => {
  const doc = leer(html);
  doc.title = "";
  doc.documentElement.lang = "";
  for (const c of doc.querySelectorAll(".c")) {
    c.setAttribute("lang", "");
    c.querySelector("div")?.replaceChildren();
  }
  return doc.documentElement.outerHTML;
};
const leer = (html: string): Document => new DOMParser().parseFromString(html, "text/html");
const palabras = (t: string): string[] => t.split(/\s+/).filter(Boolean);

describe.each(CARTAS)("%s", (_cual, c) => {
  const doc = leer(c.html);

  it("la carta dice lo mismo que el texto plano", () => {
    const dichas = [...doc.querySelectorAll("p:not(.m)")].map((p) => p.textContent?.trim() ?? "");
    const plano = c.texto.split("\n").map((l) => l.trim()).filter((l) => l && l !== "------");
    // El texto plano escribe la dirección debajo de la tecla. En la carta la tecla ya lleva ahí.
    expect(palabras(plano.filter((l) => !/^https?:/.test(l)).join(" ").replaceAll(":", ""))).toEqual(palabras(dichas.filter((l) => !/^https?:/.test(l) && !(l !== "" && doc.querySelector("p > a[style*='border-bottom']")?.textContent === l && !plano.includes(`${l}:`))).join(" ").replaceAll(":", "")));
    for (const marca of doc.querySelectorAll("p.m")) expect(marca.textContent).toBe("TINKAZO");
  });

  it("se ve entera sin imágenes y sin la hoja de estilos", () => {
    expect(c.html).not.toMatch(/<img|<link|<script|url\(|@import|<svg/i);
    expect(doc.body.getAttribute("style")).toMatch(/background:#fff6e9;.*color:#191919;/);
    for (const carta of doc.querySelectorAll(".c")) expect(carta.getAttribute("style")).toMatch(/background:#ffffff;color:#191919;/);
    // Ningún enlace azul ni subrayado: es la tecla o la dirección escrita, las dos con su fondo.
    for (const a of doc.querySelectorAll("a")) expect(a.getAttribute("style")).toMatch(/background:#(?:ff5cb3|f4ead9);color:#191919;.*text-decoration:none;/);
  });

  it("de noche cambian los colores de cada parte, y ninguno queda a medias", () => {
    expect(doc.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe("light dark");
    const hoja = doc.querySelector("style")?.textContent ?? "";
    expect(hoja.startsWith("@media (prefers-color-scheme: dark) {")).toBe(true);
    for (const clase of new Set([...doc.querySelectorAll("[class]")].map((e) => e.className))) expect(hoja).toContain(`.${clase} {`);
    // Lo que no tiene su color de noche hereda el de la carta: ningún otro párrafo trae uno propio.
    for (const p of doc.querySelectorAll("p:not([class])")) expect(p.getAttribute("style")).not.toMatch(/(?:^|;)color:/);
  });
});

it("los correos de los dos servicios son la misma carta", () => {
  const una = marco(textoDeBienvenida("es", { nombre: "Quinua", sorteos: 3, vence: Date.UTC(2027, 1, 20) }).html);
  expect(una).toContain("TINKA");
  expect(marco(textoDelCorreo("es", GANO).html)).toBe(una);
  expect(marco(textoDelCorreoDeToma("en", { nombre: null, empresa: "Quinua", hora: "18:30" }).html)).toBe(una);
});
