// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setLang } from "../i18n";
import { abrirPantalla } from "./pantalla";
import { bajarLoDelPiloto } from "./piloto-bajado";
import type { Pantalla } from "./vista";

/**
 * Sellar de otra forma durante un sello, con el ingreso propio, sigue por la cuenta del proveedor en su propia ventana de Google (#694).
 * Con el piloto de la cuenta (#662), la pantalla del fallo lo dice antes del toque, en una línea con su nombre, como la ventana de seguir
 * sin llave. Sin ese camino, sin Sellar de otra forma a la vista o sin el piloto, no dice nada.
 */

const ES = "Seguís con tu cuenta de Pollar, en su propia ventana de Google.";
const EN = "You continue with your Pollar account, in its own Google window.";

beforeAll(async () => {
  await bajarLoDelPiloto();
});

beforeEach(() => {
  document.body.innerHTML = "";
  setLang("es");
});

function abrir(p: Pantalla, conElProveedor?: boolean, piloto = true) {
  return abrirPantalla(p, {
    piloto,
    aparato: "celular",
    modo: "main",
    salidas: { cerrarSesion: () => undefined },
    montarGoogle: () => ({ titulo: null, sacar: () => undefined, repintar: () => undefined, reintentar: () => undefined }),
    alAccion: () => undefined,
    alVolver: () => undefined,
    ...(conElProveedor === undefined ? {} : { otraFormaConElProveedor: () => conElProveedor }),
  });
}

const linea = (raiz: HTMLElement): string | null => raiz.querySelector(".ll-con-el-proveedor")?.textContent ?? null;

describe("la línea del proveedor en los fallos del sello", () => {
  it("un fallo con Sellar de otra forma como principal la dice, con el nombre del proveedor, en los dos idiomas", () => {
    const m = abrir({ p: "fallo", fallo: "F4c", repetido: false }, true);
    expect(m.raiz.querySelector<HTMLButtonElement>(".cl-principal")?.dataset.accion).toBe("otra-forma");
    expect(linea(m.raiz)).toBe(ES);
    m.cerrar();
    setLang("en");
    const en = abrir({ p: "fallo", fallo: "F4c", repetido: false }, true);
    expect(linea(en.raiz)).toBe(EN);
    expect(linea(en.raiz)).toMatch(/^[\x20-\x7e]+$/u);
    en.cerrar();
  });

  it("al segundo seguido, con Sellar de otra forma como principal, también", () => {
    const m = abrir({ p: "fallo", fallo: "F1", repetido: true }, true);
    expect([...m.raiz.querySelectorAll<HTMLButtonElement>("button")].some((b) => b.dataset.accion === "otra-forma" && !b.hidden)).toBe(true);
    expect(linea(m.raiz)).toBe(ES);
    m.cerrar();
  });

  it("sin el camino del proveedor, o sin Sellar de otra forma a la vista, no la dice", () => {
    const sinProveedor = abrir({ p: "fallo", fallo: "F4c", repetido: false }, false);
    expect(linea(sinProveedor.raiz)).toBeNull();
    sinProveedor.cerrar();
    const sinDecir = abrir({ p: "fallo", fallo: "F4c", repetido: false });
    expect(linea(sinDecir.raiz)).toBeNull();
    sinDecir.cerrar();
    // Al guardar la llave, cancelar el aviso no ofrece otra forma de sellar: nada del proveedor.
    const alGuardar = abrir({ p: "fallo", fallo: "F1", repetido: true, sinLista: true }, true);
    expect(linea(alGuardar.raiz)).toBeNull();
    alGuardar.cerrar();
  });

  it("sin el piloto no la dice: la pantalla queda como siempre", () => {
    const m = abrir({ p: "fallo", fallo: "F4c", repetido: false }, true, false);
    expect(m.raiz.querySelector<HTMLButtonElement>(".cl-principal")?.dataset.accion).toBe("otra-forma");
    expect(linea(m.raiz)).toBeNull();
    m.cerrar();
  });

  it("al pasar a una pantalla sin Sellar de otra forma, la línea se va", () => {
    const m = abrir({ p: "fallo", fallo: "F4c", repetido: false }, true);
    m.pintar({ p: "fallo", fallo: "F1", repetido: true, sinLista: true });
    expect(linea(m.raiz)).toBeNull();
    m.cerrar();
  });
});
