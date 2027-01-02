// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { textoDeLaLlave } from "../llave/textos";
import { acompanarLaHuella, anotarHuellaUsada, avisarLaHuella } from "./huella";

const es = (k: Parameters<typeof textoDeLaLlave>[0]): string => textoDeLaLlave(k, "es");
const boton = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
const linea = (): HTMLElement | null => document.getElementById("tecla-huella");
const porQue = (): HTMLElement | null => document.getElementById("huella-antes");
const espera = (): HTMLElement | null => document.getElementById("huella-espera");
/** Lo que oye un lector de pantalla con el foco en la tecla, además de su nombre. */
const seOye = (): string => (boton().getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");

beforeEach(() => {
  localStorage.clear();
  document.body.removeAttribute("data-huella");
  document.body.innerHTML = '<div class="tecla"><p id="seal-status" style="display:none"></p><p id="sellar-resumen">8 personas</p><div class="sellar-acciones"><button id="btn-freeze" aria-describedby="sellar-resumen">Sortear</button></div></div>';
});

describe("la tecla avisa antes que va a pedir la huella", () => {
  it("lleva el dibujo y su línea, sin cambiar lo que dice el botón, y se oye con él", () => {
    avisarLaHuella(boton(), { tecla: es("llHuellaTecla"), porQue: es("llHuellaPorQueCelular") }, localStorage);
    expect(boton().textContent).toBe("Sortear");
    expect(linea()?.hidden).toBe(false);
    expect(linea()?.textContent).toBe("Y confirmás que sos vos");
    expect(linea()?.querySelector("svg")).not.toBeNull();
    expect(seOye()).toContain("8 personas");
    expect(seOye()).toContain("Y confirmás que sos vos");
  });

  it("la primera vez dice además para qué es, y después de usarla ya no", () => {
    const textos = { tecla: es("llHuellaTecla"), porQue: es("llHuellaPorQueCelular") };
    avisarLaHuella(boton(), textos, localStorage);
    expect(porQue()?.hidden).toBe(false);
    // Adentro de la caja de la tecla: donde la página esconde la tecla, se va con ella.
    expect(porQue()?.closest(".sellar-acciones")).toBe(boton().closest(".sellar-acciones"));
    expect(seOye()).toContain("no mueve tu dinero");
    anotarHuellaUsada(localStorage);
    avisarLaHuella(boton(), textos, localStorage);
    expect(porQue()?.hidden).toBe(true);
    expect(seOye()).not.toContain("no mueve tu dinero");
    expect(linea()?.hidden).toBe(false);
  });

  it("cuando el toque no la va a pedir, no la dice ni se oye, y volver a pintarla no suma otra", () => {
    const textos = { tecla: es("llHuellaTecla"), porQue: es("llHuellaPorQueCelular") };
    avisarLaHuella(boton(), textos, localStorage);
    avisarLaHuella(boton(), textos, localStorage);
    expect(document.querySelectorAll(".tecla-huella, .huella-antes")).toHaveLength(2);
    avisarLaHuella(boton(), null, localStorage);
    expect(linea()?.hidden).toBe(true);
    expect(porQue()?.hidden).toBe(true);
    expect(boton().getAttribute("aria-describedby")).toBe("sellar-resumen");
  });

  it("no le promete una huella a quien tiene un aparato que mira la cara", () => {
    for (const l of ["es", "en"] as const) {
      expect(textoDeLaLlave("llHuellaTecla", l)).not.toMatch(/huella|fingerprint/iu);
      for (const k of ["llHuellaPorQueCelular", "llHuellaPorQueCompu"] as const) expect(textoDeLaLlave(k, l), `${l} ${k}`).toMatch(/huella, tu cara o tu clave|fingerprint, face or/u);
    }
  });

  it("al cancelar, lo que sigue habla de lo mismo que se leyó antes, y no de desbloquear", () => {
    for (const k of ["llF1Titulo", "llP2bLinea", "llP2CasiListo"] as const) {
      expect(textoDeLaLlave(k, "es"), k).not.toMatch(/desbloque/iu);
      expect(textoDeLaLlave(k, "en"), k).not.toMatch(/unlock/iu);
    }
  });

  it("sin almacén, igual avisa", () => {
    expect(() => avisarLaHuella(boton(), { tecla: "a", porQue: "b" }, null)).not.toThrow();
    expect(() => anotarHuellaUsada(null)).not.toThrow();
    expect(porQue()?.hidden).toBe(false);
  });
});

describe("mientras la ventana del aparato está abierta", () => {
  it("no pone nada en la página: solo la marca con la que la gente de atrás sigue moviéndose", () => {
    const antes = document.body.innerHTML;
    acompanarLaHuella("espera");
    expect(espera()).toBeNull();
    expect(document.body.innerHTML).toBe(antes);
    expect(document.body.dataset.huella).toBe("espera");
    acompanarLaHuella(null);
    expect(document.body.dataset.huella).toBeUndefined();
  });

  it("al dar el permiso, al abrir la herramienta, lo dice con su dibujo, sin nada que tocar ni que reciba el foco, y se va con el toque", () => {
    boton().focus();
    acompanarLaHuella("lista", { titulo: "Listo, sos vos", linea: "c" });
    expect(espera()?.dataset.huella).toBe("lista");
    expect(espera()?.textContent).toContain("Listo, sos vos");
    expect(espera()?.querySelectorAll("button, a, input, [tabindex]")).toHaveLength(0);
    expect(espera()?.getAttribute("aria-hidden")).toBe("true");
    expect(document.activeElement).toBe(boton());
    acompanarLaHuella("espera");
    expect(espera()).toBeNull();
    acompanarLaHuella(null);
    expect(document.body.dataset.huella).toBeUndefined();
  });
});

describe("la línea de la tecla se lee", () => {
  it("con letra de 16 px o más, el piso de la página", () => {
    const hoja = readFileSync("src/ui/huella.css", "utf8");
    for (const clase of ["tecla-huella", "huella-antes", "sig-huella"]) {
      const px = Number(new RegExp(`^\\.${clase} \\{[^}]*font-size: (\\d+)px`, "mu").exec(hoja)?.[1]);
      expect(px, clase).toBeGreaterThanOrEqual(16);
    }
  });
});

describe("la pantalla que la pide una sola vez", () => {
  it("en una compu baja toma también el alto de la cabecera: sin eso, a quien vuelve a entrar no le entran la pregunta, sus tres botones y su personaje", () => {
    const hoja = readFileSync("src/ui/huella.css", "utf8");
    const regla = /@media \(min-width: (\d+)px\) and \(min-height: (\d+)px\) and \(max-height: (\d+)px\) \{ body\[data-ventanas\] \.ll-aparato\[data-pantalla\^="permiso"\] \{ inset-block: (\d+)px; \} \}/u.exec(hoja);
    const [ancho, desde, hasta, borde] = (regla?.slice(1) ?? []).map(Number);
    // Medido en Chrome en 1366 por 600: el personaje no se veía, y así mide 121 px (96 en inglés, que lleva un renglón más).
    expect([ancho! <= 1366, desde! <= 600, hasta! >= 600, borde! <= 12]).toEqual([true, true, true, true]);
  });
});
