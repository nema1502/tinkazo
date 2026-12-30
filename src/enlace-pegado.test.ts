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

  it("vale con cualquier signo que el mensaje le pegue, atrás o adelante", () => {
    const signos = ["\u201d", "\u2019", "\u2026", "...", ";", ":", "]", "}", "_", "__", "~", "`", "|", "-", "\u{1f389}", "\u{1f64c}\u{1f3fd}", "\u00bb", "!!", ".)", ";mir\u00e1", ".Suerte"];
    for (const s of signos) {
      expect(de(`https://tinkazo.app${CORTO}${s}`), s).toEqual({ ir: CORTO });
      expect(de(`tinkazo.app/v/Abcd1234#${"k".repeat(22)}.n${s}`), s).toEqual({ ir: `/v/Abcd1234#${"k".repeat(22)}.n` });
    }
    for (const s of signos.filter((x) => !/[\w-]/.test(x))) expect(de(`https://tinkazo.app${LARGO}${s}`), s).toEqual({ ir: LARGO });
    for (const [a, b] of [["\u201c", "\u201d"], ["[", "]"], ["_", "_"], ["*_", "_*"], ["~", "~"], ["`", "`"], ["\u{1f449}", ""]] as const) for (const va of [CORTO, LARGO]) {
      for (const casa of ["https://tinkazo.app", "tinkazo.app"]) expect(de(`${a}${casa}${va}${b}`), `${a}${casa}${b}`).toEqual({ ir: va });
    }
    expect(de("\u201ctinkazo.app/mi-fiesta\u201d")).toEqual({ ir: "/mi-fiesta" });
    expect(de("https://tinkazo.app/caf\u00e9.")).toEqual({ ir: "/cafe" });
  });

  it("el guion bajo que es parte de la clave se queda, y una clave que no mide lo justo sigue cortada", () => {
    const con = `/c/Abcd1234#${"k".repeat(21)}_`;
    for (const x of [con, `${con}_`, `${con}.`, `${con}\u201d`]) expect(de(`https://tinkazo.app${x}`), x).toEqual({ ir: con });
    expect(de(`_https://tinkazo.app${con}_`)).toEqual({ ir: con });
    // Una sola cursiva para toda la frase: el guion bajo del final es de la clave.
    expect(de(`_https://tinkazo.app${con} ya sali\u00f3_`)).toEqual({ ir: con });
    for (const x of ["k".repeat(21), `${"k".repeat(21)}\u201d`, "k".repeat(23), `${"k".repeat(22)}_k`]) expect(de(`https://tinkazo.app/c/Abcd1234#${x}`), x).toEqual({ mal: "cortado" });
    const largo = `/verificar.html#z${"a".repeat(40)}_`;
    expect(de(`https://tinkazo.app${largo}`)).toEqual({ ir: largo });
    expect(de(`_https://tinkazo.app${largo}_`)).toEqual({ ir: largo });
  });

  it("abre el enlace sin nombres, solo o con su mensaje, y cortado lo dice", () => {
    const contrato = `C${"A2".repeat(27)}B`;
    for (const red of ["testnet", "mainnet"]) {
      const va = `/verificar.html#publico/${red}/${contrato}/1672`, enlace = `https://tinkazo.app${va}`;
      for (const x of [enlace, `Salió el lugar 7 de 18. Miralo acá, sin los nombres: ${enlace}`, `${enlace}.`, `(${enlace})`, `${enlace};mirá`]) expect(de(x), x).toEqual({ ir: va });
      for (const x of [enlace.slice(0, -5), enlace.slice(0, -4), enlace.replace(contrato, contrato.slice(1)), enlace.replace("1672", "0"), enlace.replace(red, "otra")]) expect(de(x), x).toEqual({ mal: "cortado" });
      expect(de(enlace.replace("/verificar.html", "/evento.html"))).toEqual({ mal: "cortado" });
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
