// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `/?traer=archivo#sortear`, el botón de la guía del blog: si la página se recarga antes de elegir el archivo (al entrar con la
 * cuenta, al cambiar de modo o al salir del ensayo), los pasos de Luma siguen a la vista. Terminan cuando la persona elige el
 * archivo, los cierra o ya tiene una lista.
 */
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined }));

const pagina = readFileSync("index.html", "utf8");
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Una carga de la página en la misma pestaña: el documento y los módulos nacen de nuevo, y lo guardado en la pestaña queda. */
async function cargar({ lista = "", practica = false, mismaCarga = false } = {}): Promise<void> {
  if (!mismaCarga) vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  document.body.dataset.vista = "app";
  $<HTMLTextAreaElement>("ta").value = lista;
  (await import("../ensayo-modo")).marcarEnsayo(practica);
  await (await import("./luma-carga")).iniciarLuma();
}
const llegarDeLaGuia = async (o?: Parameters<typeof cargar>[0]): Promise<void> => {
  history.replaceState(null, "", "/?lang=es&traer=archivo#sortear");
  await cargar(o);
};
const aLaVista = (): boolean => !$("mas-formas").hidden && !$("luma-ayuda").hidden;

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
});

describe("traer el archivo desde la guía", () => {
  it("si la página se recarga antes de elegir el archivo, los pasos vuelven con el foco en Elegir el archivo", async () => {
    await llegarDeLaGuia();
    expect(aLaVista()).toBe(true);
    expect(location.search).toBe("?lang=es");
    await cargar();
    expect(aLaVista()).toBe(true);
    await vi.waitFor(() => expect(document.activeElement).toBe($("csv-luma")));
  });

  it.each<[string, () => void]>([
    ["elegir el archivo", () => $("csv-luma").dispatchEvent(new Event("change", { bubbles: true }))],
    ["la X", () => $("luma-cerrar").click()],
    ["Luma otra vez", () => $("luma-q").click()],
    ["Escape", () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))],
    ["sellar", () => document.dispatchEvent(new CustomEvent("tinkazo:sellado"))],
  ])("después de %s, recargar no los vuelve a abrir", async (_como, cerrar) => {
    await llegarDeLaGuia();
    cerrar();
    expect($("luma-ayuda").hidden).toBe(true);
    await cargar();
    expect(aLaVista()).toBe(false);
  });

  it("quien ya armó su lista de otra manera no los vuelve a ver al recargar, ni después", async () => {
    await llegarDeLaGuia();
    await cargar({ lista: "Ana\nBeto" });
    expect(aLaVista()).toBe(false);
    await cargar();
    expect(aLaVista()).toBe(false);
  });

  it("en el ensayo no se abren, y al salir sí", async () => {
    await llegarDeLaGuia({ practica: true });
    expect(aLaVista()).toBe(false);
    await cargar();
    expect(aLaVista()).toBe(true);
  });

  it("en un ejemplo abierto en la misma pestaña no se abren", async () => {
    await llegarDeLaGuia();
    history.replaceState(null, "", "/?demo=race#sortear");
    await cargar();
    expect(aLaVista()).toBe(false);
  });

  it("al volver, si el foco ya está en otra cosa, no se lo saca", async () => {
    await llegarDeLaGuia();
    await cargar();
    const otro = $("btn-mas-formas");
    otro.focus();
    // Las hojas de la herramienta terminan de bajar, y recién ahí se decidía el foco.
    await (await import("../herramienta-carga")).cargarEstilosDeLaHerramienta().catch(() => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(document.activeElement).toBe(otro);
  });

  describe("si al entrar hay algo de una sola vez, como preparar el aparato, eso va primero", () => {
    const calma = async (): Promise<void> => {
      await (await import("../herramienta-carga")).cargarEstilosDeLaHerramienta().catch(() => undefined);
      for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    };
    /** Llega de la guía con la sesión guardada: lo que se ofrece al entrar se está decidiendo. Devuelve cómo terminar de decidirlo. */
    const llegarConSesion = async (): Promise<() => void> => {
      history.replaceState(null, "", "/?traer=archivo#sortear");
      let decidir = (): void => undefined;
      vi.resetModules();
      (await import("./oferta-de-entrada")).anotarLaOferta(new Promise<void>((r) => (decidir = r)));
      await cargar({ mismaCarga: true });
      await calma();
      return decidir;
    };
    const oferta = (): HTMLElement => {
      const v = document.createElement("div");
      v.className = "modal-back";
      document.body.append(v);
      return v;
    };

    it("el foco no va al archivo hasta que se decide: con el foco ahí, preparar no se ofrecía", async () => {
      const decidir = await llegarConSesion();
      expect(document.activeElement).toBe(document.body);
      decidir();
      await vi.waitFor(() => expect(document.activeElement).toBe($("csv-luma")));
    });

    it("con la ventana abierta espera a que se cierre, y recién ahí sigue con el archivo", async () => {
      const decidir = await llegarConSesion();
      const v = oferta();
      decidir();
      await calma();
      expect(document.activeElement).toBe(document.body);
      v.remove();
      await vi.waitFor(() => expect(document.activeElement).toBe($("csv-luma")));
    });

    it("si mientras tanto la persona empezó la lista, no se le pone nada encima", async () => {
      const decidir = await llegarConSesion();
      $<HTMLTextAreaElement>("ta").value = "Ana";
      decidir();
      await calma();
      expect(document.activeElement).toBe(document.body);
    });

    /** La página recargada con la sesión guardada y los pasos sin terminar. Mientras se decide qué ofrecer, el foco pasa a otro botón. */
    const recargarConSesion = async (): Promise<{ decidir: () => void; otro: HTMLElement }> => {
      await llegarDeLaGuia();
      let decidir = (): void => undefined;
      vi.resetModules();
      (await import("./oferta-de-entrada")).anotarLaOferta(new Promise<void>((r) => (decidir = r)));
      await cargar({ mismaCarga: true });
      await calma();
      const otro = $("btn-mas-formas");
      otro.focus();
      return { decidir, otro };
    };

    it("al recargar, si no se ofreció nada y la persona ya tocó otra cosa, los pasos no se le ponen encima", async () => {
      const { decidir, otro } = await recargarConSesion();
      decidir();
      await calma();
      expect(document.activeElement).toBe(otro);
      expect(aLaVista()).toBe(true);
    });

    it("al recargar, si hubo una ventana, el foco lo dejó ella al cerrarse y los pasos salen", async () => {
      const { decidir } = await recargarConSesion();
      const v = oferta();
      decidir();
      await calma();
      v.remove();
      await vi.waitFor(() => expect(document.activeElement).toBe($("csv-luma")));
    });

    it("al recargar, si la ventana la abrió la persona con un toque, al cerrarla los pasos no se le ponen encima", async () => {
      const { decidir, otro } = await recargarConSesion();
      otro.addEventListener("click", oferta, { once: true });
      otro.click();
      const v = document.querySelector<HTMLElement>(".modal-back");
      decidir();
      await calma();
      // Cierra con un toque adentro, y la ventana devuelve el foco al botón que la abrió.
      v?.click();
      v?.remove();
      await calma();
      expect(document.activeElement).toBe(otro);
      expect(aLaVista()).toBe(true);
    });

    it("al recargar, tocar adentro de la ventana que se ofreció no cuenta como haber tocado otra cosa", async () => {
      const { decidir } = await recargarConSesion();
      const v = oferta();
      decidir();
      await calma();
      v.click();
      v.remove();
      await vi.waitFor(() => expect(document.activeElement).toBe($("csv-luma")));
    });

    it("si no llegó a decidirse, los pasos quedan en su lugar y nada se abre ni toma el foco: la oferta todavía puede llegar", async () => {
      vi.doMock("./oferta-de-entrada", async (original) => ({ ...(await original<typeof import("./oferta-de-entrada")>()), cuandoTermineLaOferta: () => Promise.resolve(false) }));
      try {
        history.replaceState(null, "", "/?traer=archivo#sortear");
        await cargar();
        await calma();
        expect(aLaVista()).toBe(true);
        expect(document.activeElement).toBe(document.body);
      } finally {
        vi.doUnmock("./oferta-de-entrada");
      }
    });

    it("si decidir tarda demasiado, no se queda esperando para siempre", async () => {
      vi.useFakeTimers();
      try {
        const { anotarLaOferta, cuandoTermineLaOferta, TOPE_DE_LA_OFERTA_MS } = await import("./oferta-de-entrada");
        anotarLaOferta(new Promise<void>(() => undefined));
        const siguio = vi.fn();
        void cuandoTermineLaOferta().then(siguio);
        await vi.advanceTimersByTimeAsync(TOPE_DE_LA_OFERTA_MS - 1);
        expect(siguio).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        // Y dice que no llegó a decidirse: lo que se abre solo no se abre, porque la oferta todavía puede llegar.
        expect(siguio).toHaveBeenCalledWith(false);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it("sin haber pasado por la guía, no se abren", async () => {
    await cargar();
    expect(aLaVista()).toBe(false);
  });
});

it("Ver la guía abre la del idioma en que se usa la herramienta, y cambia con él", async () => {
  await cargar();
  const { setLang } = await import("../idioma");
  const guia = $<HTMLAnchorElement>("luma-guia");
  setLang("en");
  expect(guia.getAttribute("href")).toBe("/en/blog/luma");
  setLang("es");
  expect(guia.getAttribute("href")).toBe("/blog/luma");
});
