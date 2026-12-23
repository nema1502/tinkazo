// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { vestir } from "./cara";
import { abrirVestibulo } from "./vestibulo";

/** Con la cara del mundo, quien entró por el nombre del enlace se busca escribiendo su nombre entero (#535). */
const NOMBRES = ["Ana Quispe", "Ana Rojas", "Beto Flores"];
const PAGINA = readFileSync("vivo.html", "utf8");

const abrir = (entero: boolean): { campo: HTMLInputElement; escribir: (x: string) => void; ofrecidos: () => number; dice: () => string } => {
  const soy = vestir(abrirVestibulo(), { irse: () => undefined }).soy("Noche001", () => undefined, () => false, entero);
  soy.poner(NOMBRES);
  (soy as unknown as { hayLista: (si: boolean) => void }).hayLista(true);
  const campo = document.querySelector<HTMLInputElement>("#jv-soy-q") as HTMLInputElement;
  return {
    campo,
    escribir: (x) => {
      campo.value = x;
      campo.dispatchEvent(new Event("input"));
    },
    ofrecidos: () => document.querySelectorAll(".jv-soy-op").length,
    dice: () => document.querySelector(".jv-soy-linea")?.textContent ?? "",
  };
};

beforeEach(() => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener: () => undefined, removeEventListener: () => undefined }));
  localStorage.clear();
  const pagina = new DOMParser().parseFromString(PAGINA, "text/html");
  document.body.replaceChildren(...[...pagina.body.children].filter((x) => x.tagName !== "SCRIPT").map((x) => document.importNode(x, true)));
});

describe("¿Quién sos?, con la cara del mundo", () => {
  it("con el QR, una parte del nombre ya ofrece a quienes coinciden", () => {
    const s = abrir(false);
    s.escribir("Ana");
    expect(s.ofrecidos()).toBe(2);
  });

  it("por el nombre del enlace, un nombre suelto no muestra a nadie de la lista", () => {
    const s = abrir(true);
    s.escribir("Ana");
    expect(s.ofrecidos()).toBe(0);
    expect(s.dice()).toBe("Escribí tu nombre y tu apellido.");
    s.escribir("Ana Quispe");
    expect(s.ofrecidos()).toBe(1);
    expect(s.campo.placeholder).toBe("Tu nombre y tu apellido");
  });
});
