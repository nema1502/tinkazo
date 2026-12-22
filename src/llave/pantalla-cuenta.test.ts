// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Accion, Pantalla } from "./vista";

/**
 * El armazón de la llave con el piloto de la cuenta (#662): las ofertas (A4, A5, A6 y A7) van sin Volver, sin Pasar a Prueba y sin
 * Cerrar sesión, con la llama y su camino, el ícono de la llave de acceso en Crear y el festejo en Listo. Ahora no y Escape solo
 * cierran. Mientras guarda, la x solo esconde. Los fallos y todo sin el piloto, como en main.
 */

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = '<main id="pagina"><button id="btn-freeze">Sellar</button></main>';
  document.documentElement.classList.remove("con-cuenta-lista");
});

async function abrir(inicial: Pantalla, piloto: boolean) {
  const { abrirPantalla } = await import("./pantalla");
  // Lo del piloto baja aparte (`piloto-bajado.ts`): ya bajado, como cuando el módulo de la llave lo pide con la página quieta.
  if (piloto) await (await import("./piloto-bajado")).bajarLoDelPiloto();
  const acciones: Accion[] = [];
  const volver = vi.fn();
  const esconder = vi.fn();
  const m = abrirPantalla(inicial, {
    aparato: "celular",
    modo: "main",
    salidas: { pasarAPrueba: () => true, cerrarSesion: () => undefined },
    montarGoogle: () => ({ titulo: null, sacar: () => undefined, repintar: () => undefined, reintentar: () => undefined }),
    alAccion: (a) => void acciones.push(a),
    alVolver: volver,
    confiar: () => true,
    ...(piloto ? { piloto: true, alEsconder: esconder } : {}),
  });
  return { m, acciones, volver, esconder };
}

const visible = (el: Element | null): boolean => !!el && !(el as HTMLElement).hidden && !el.closest("[hidden]");
const salidas = (raiz: HTMLElement) => ({
  volver: visible(raiz.querySelector(".cl-volver")),
  prueba: visible(raiz.querySelector('[data-salida="pasar-a-prueba"]')),
  cerrar: visible(raiz.querySelector('[data-salida="cerrar-sesion"]')),
});

describe("las ofertas de la llave con el piloto", () => {
  it("A4: sin Volver, sin Pasar a Prueba y sin Cerrar sesión, con la llama en su camino y la llave de acceso en Crear", async () => {
    const { m } = await abrir({ p: "P0" }, true);
    expect(salidas(m.raiz)).toEqual({ volver: false, prueba: false, cerrar: false });
    expect(m.raiz.classList.contains("ll-cuenta")).toBe(true);
    const llama = m.raiz.querySelector<HTMLElement>(".llg");
    expect(llama?.dataset.pose).toBe("anima");
    // El camino de dos paradas, la segunda donde está: para el lector de pantalla, Paso 2 de 2.
    expect(llama?.querySelector(".llg-paso")?.getAttribute("aria-valuenow")).toBe("2");
    expect(llama?.querySelector(".llg-paso")?.getAttribute("aria-valuemax")).toBe("2");
    const principal = m.raiz.querySelector<HTMLButtonElement>(".cl-principal");
    expect(principal?.textContent).toBe("Crear llave de acceso");
    expect(principal?.querySelector("svg.ll-icono-llave")?.getAttribute("aria-hidden")).toBe("true");
    m.cerrar();
  });

  it("Ahora no y Escape hacen lo mismo: el toque de Ahora no, que solo cierra", async () => {
    const { m, acciones, volver } = await abrir({ p: "P0" }, true);
    m.raiz.querySelector<HTMLButtonElement>(".ll-secundario")?.click();
    expect(acciones).toEqual(["ahora-no"]);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(acciones).toEqual(["ahora-no", "ahora-no"]);
    expect(volver).not.toHaveBeenCalled();
    m.cerrar();
  });

  it("A6: la x solo esconde la pantalla, y Escape también; al mostrarla vuelve igual", async () => {
    const { m, esconder, volver } = await abrir({ p: "P2", fase: "corre" }, true);
    const x = m.raiz.querySelector<HTMLButtonElement>(".ll-esconder");
    expect(visible(x)).toBe(true);
    expect(x?.getAttribute("aria-label")).toBe("Cerrar");
    x?.click();
    expect(esconder).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(esconder).toHaveBeenCalledTimes(2);
    expect(volver).not.toHaveBeenCalled();
    m.esconder();
    expect(m.escondida).toBe(true);
    expect(m.raiz.hidden).toBe(true);
    expect(document.getElementById("pagina")?.hasAttribute("inert")).toBe(false);
    expect(m.abierta).toBe(true);
    m.mostrar();
    expect(m.escondida).toBe(false);
    expect(m.raiz.hidden).toBe(false);
    expect(document.getElementById("pagina")?.hasAttribute("inert")).toBe(true);
    m.cerrar();
  });

  it("escondida, al cerrarse no le saca el foco a quien escribe la lista: solo lo mueve si no estaba en ningún lado", async () => {
    const { abrirPantalla } = await import("./pantalla");
    const tecla = document.getElementById("btn-freeze");
    const opciones = {
      aparato: "celular" as const,
      modo: "main" as const,
      salidas: { cerrarSesion: () => undefined },
      montarGoogle: () => ({ titulo: null, sacar: () => undefined, repintar: () => undefined, reintentar: () => undefined }),
      alAccion: () => undefined,
      alVolver: () => undefined,
      volverA: tecla,
      confiar: () => true,
      piloto: true,
      alEsconder: () => undefined,
    };
    const lista = document.createElement("textarea");
    document.getElementById("pagina")?.append(lista);
    const m = abrirPantalla({ p: "P2", fase: "corre" }, opciones);
    m.esconder();
    lista.focus();
    m.cerrar();
    expect(document.activeElement).toBe(lista);
    // Sin el foco en ningún lado, va a la tecla, como siempre.
    const otra = abrirPantalla({ p: "P2", fase: "corre" }, opciones);
    otra.esconder();
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    otra.cerrar();
    expect(document.activeElement).toBe(tecla);
  });

  it("Guardando sin correr, Ya se está guardando en otra pestaña, Está tardando y Revisando también tienen la x, y Escape hace lo mismo", async () => {
    const casos: Pantalla[] = [
      { p: "P2", fase: "casi-listo" },
      { p: "P2", fase: "otra-pestana" },
      { p: "P2", fase: "probar" },
      { p: "P3", sorteos: 3, revision: "revisando" },
    ];
    for (const caso of casos) {
      const { m, esconder, volver } = await abrir(caso, true);
      const x = m.raiz.querySelector<HTMLButtonElement>(".ll-esconder");
      expect(visible(x), JSON.stringify(caso)).toBe(true);
      x?.click();
      expect(esconder, JSON.stringify(caso)).toHaveBeenCalledTimes(1);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(esconder, JSON.stringify(caso)).toHaveBeenCalledTimes(2);
      expect(volver, JSON.stringify(caso)).not.toHaveBeenCalled();
      m.cerrar();
    }
  });

  it("de Guardando a Listo el foco vuelve a llegar al título, así el lector de pantalla anuncia el Listo", async () => {
    const { m } = await abrir({ p: "P2", fase: "corre" }, true);
    const titulo = m.raiz.querySelector<HTMLElement>(".cl-titulo");
    expect(document.activeElement).toBe(titulo);
    let llegadas = 0;
    titulo?.addEventListener("focus", () => void llegadas++);
    m.pintar({ p: "P3", sorteos: 3, revision: "revisando" });
    // Revisando se lee igual que Guardando: no se anuncia otra vez.
    expect(llegadas).toBe(0);
    m.pintar({ p: "P3", sorteos: 3, revision: "listo", nombre: "Ana" });
    expect(titulo?.textContent).toBe("Listo, Ana");
    expect(document.activeElement).toBe(titulo);
    expect(llegadas).toBe(1);
    m.cerrar();
  });

  it("Ya se está guardando en otra pestaña: Entendido cierra esta pantalla y no empieza otro guardado", async () => {
    const { m, acciones, volver } = await abrir({ p: "P2", fase: "otra-pestana" }, true);
    const principal = m.raiz.querySelector<HTMLButtonElement>(".cl-principal");
    expect(principal?.textContent).toBe("Entendido");
    principal?.click();
    // Por la misma acción que Ahora no después de cancelar (`cerrar`): la página cierra, sin empezar nada.
    expect(acciones).toEqual(["cerrar"]);
    expect(volver).not.toHaveBeenCalled();
    m.cerrar();
  });

  it("escondida, la pantalla no se ve: la regla de la raíz le gana a su display", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const css = readFileSync(resolve(process.cwd(), "src/llave/pantalla-cuenta.css"), "utf8");
    // La raíz es .cuenta-lista, con display:flex en la hoja del sitio: el [hidden] del navegador solo no la esconde.
    const regla = [...css.matchAll(/([^{}]*)\{([^}]*)\}/gu)].find(([, sel]) => /\.cuenta-lista\.ll-aparato\[hidden\]|\.ll-aparato\.cuenta-lista\[hidden\]/u.test(sel ?? ""));
    expect(regla?.[2]).toMatch(/display:\s*none\s*!important/u);
  });

  it("Listo con Sellar: Escape cierra por el mismo camino que la principal, y la página se entera", async () => {
    const { m, acciones, volver } = await abrir({ p: "P3", sorteos: 3, revision: "listo", nombre: "Ana", sellar: "Sellar los 12 nombres" }, true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(acciones).toEqual(["armar"]);
    expect(volver).not.toHaveBeenCalled();
    m.cerrar();
  });

  it("A7: la llama festeja en la bandera, sin salidas de más", async () => {
    const { m } = await abrir({ p: "P3", sorteos: 3, revision: "listo", nombre: "Ana" }, true);
    expect(m.raiz.querySelector(".cl-titulo")?.textContent).toBe("Listo, Ana");
    expect(m.raiz.querySelector<HTMLElement>(".llg")?.dataset.pose).toBe("festeja");
    expect(m.raiz.querySelector<HTMLElement>(".llg")?.hasAttribute("data-fin")).toBe(true);
    expect(salidas(m.raiz)).toEqual({ volver: false, prueba: false, cerrar: false });
    m.cerrar();
  });

  it("un fallo con el piloto queda como en main: con Volver, Pasar a Prueba y Cerrar sesión, y sin la llama", async () => {
    const { m } = await abrir({ p: "P0" }, true);
    m.pintar({ p: "fallo", fallo: "F3", repetido: false });
    expect(salidas(m.raiz)).toEqual({ volver: true, prueba: true, cerrar: true });
    expect(m.raiz.querySelector(".llg")).toBeNull();
    expect(m.raiz.classList.contains("ll-cuenta")).toBe(false);
    m.cerrar();
  });
});

describe("sin el piloto, el armazón de main", () => {
  it("A4 de siempre: Preparar, con Volver, Pasar a Prueba y Cerrar sesión, sin llama ni ícono", async () => {
    const { m, volver, acciones } = await abrir({ p: "P0" }, false);
    expect(m.raiz.querySelector(".cl-titulo")?.textContent).toBe("Prepará este celular para sellar");
    expect(salidas(m.raiz)).toEqual({ volver: true, prueba: true, cerrar: true });
    expect(m.raiz.querySelector(".llg")).toBeNull();
    expect(m.raiz.querySelector(".ll-esconder")).toBeNull();
    expect(m.raiz.querySelector(".cl-principal svg")).toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(volver).toHaveBeenCalledTimes(1);
    expect(acciones).toEqual([]);
    m.cerrar();
  });
});
