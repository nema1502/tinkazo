import { describe, expect, it } from "vitest";
import { adondeLleva } from "./enlace-pegado";

/** Lo que se pega en Comprobar: el enlace solo, el mensaje entero, uno cortado y lo que no es de Tinkazo. */
const CORTO = `/c/Abcd1234#${"k".repeat(22)}`, LARGO = `/verificar.html#z${"LY5NbtswEIW_-9".repeat(9)}`;
const de = (x: string): ReturnType<typeof adondeLleva> => adondeLleva(x, "localhost:4173");

describe("lo que alguien pega para comprobar", () => {
  it("abre el corto, el largo, el de un evento, el de la noche y el que tiene nombre", () => {
    for (const [pegado, va] of [
      [`https://tinkazo.app${CORTO}`, CORTO],
      [`https://tinkazo.app${LARGO}`, LARGO],
      [`https://tinkazo.app/verificar${LARGO.slice(LARGO.indexOf("#"))}`, LARGO],
      [`https://tinkazo.app/verificar.html?modo=varias&juego=race&o=qr${LARGO.slice(LARGO.indexOf("#"))}`, LARGO.replace("#", "?modo=varias&juego=race#")],
      [`https://tinkazo.app/evento.html#z${"a".repeat(40)}`, `/evento.html#z${"a".repeat(40)}`],
      [`https://tinkazo.app/v/Abcd1234#${"k".repeat(22)}.n`, `/v/Abcd1234#${"k".repeat(22)}.n`],
      ["https://tinkazo.app/Mi-Fiesta/", "/mi-fiesta"],
      [`http://localhost:4173${CORTO}`, CORTO],
    ] as const) expect(de(pegado), pegado).toEqual({ ir: va });
  });

  it("vale el mensaje entero, sin https y con lo que el chat le pega al enlace", () => {
    for (const x of [`Ganó Ana Quispe. Se lleva: Termo.\n\nComprobalo acá:\nhttps://tinkazo.app${CORTO}\n`, `tinkazo.app${CORTO}`, `Mirá (https://tinkazo.app${CORTO}).`, `Hecho con https://tinkazo.app/ y se comprueba en https://tinkazo.app${CORTO}`, `Comprobalo:https://tinkazo.app${CORTO}`]) {
      expect(de(x), x).toEqual({ ir: CORTO });
    }
  });

  it("dice qué pasó cuando no abre nada", () => {
    for (const [x, mal] of [
      ["", "vacio"], ["   ", "vacio"],
      ["1672", "numero"], ["#1672", "numero"], ["Sorteo #1672", "numero"],
      ["hola", "ajeno"], ["https://otro.example.org/c/Abcd1234#kkkkkkkkkkkkkkkkkkkkkk", "ajeno"], ["https://tinkazo.app.otro.example.org/verificar.html#zabcdefghij", "ajeno"], ["javascript:alert(1)", "ajeno"],
      ["https://tinkazo.app/c/Abcd1234", "cortado"], [`https://tinkazo.app${CORTO.slice(0, -4)}`, "cortado"], ["https://tinkazo.app/c/Abcd", "cortado"], ["https://tinkazo.app/verificar.html", "cortado"], ["https://tinkazo.app/evento.html#", "cortado"],
      ["https://tinkazo.app", "otra"], ["https://tinkazo.app/precios.html", "otra"], ["tinkazo.app/precios", "otra"], ["https://tinkazo.app/participar.html?c=cafe#x", "otra"],
    ] as const) expect(de(x), x).toEqual({ mal });
  });

  it("nunca sale de este sitio", () => {
    for (const x of ["https://tinkazo.app//otro.example.org", "https://tinkazo.app/\\otro.example.org", "https://yo@otro.example.org/tinkazo.app/c/Abcd1234", `https://tinkazo.app@otro.example.org${CORTO}`]) {
      const r = de(x);
      if ("ir" in r) expect(new URL(r.ir, "https://tinkazo.app").host, x).toBe("tinkazo.app");
    }
  });
});
