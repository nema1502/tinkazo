// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Antes de sellar, quien ya ganó en un sorteo anterior de esta pestaña y volvió a la lista (issue 624), con el markup de
 * verdad de `index.html`: una línea junto al cuadro lo dice, con la acción para sacarlo. Antes del toque, nunca después:
 * con la lista cerrada no se ve. Sin nadie anotado no sale nada.
 */

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const ta = (): HTMLTextAreaElement => $("ta") as HTMLTextAreaElement;
/** Lo que dice la línea de junto al cuadro, o vacío si no se ve. */
const linea = (): string => ($("ya-ganaron").style.display === "none" ? "" : ($("ya-ganaron-texto").textContent ?? ""));

async function montar(): Promise<{ p: typeof import("./participants"); yg: typeof import("./ya-ganaron"); g: typeof import("./ganadores"); turnos: typeof import("./turnos") }> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  const p = await import("./participants");
  const g = await import("./ganadores");
  const turnos = await import("./turnos");
  const yg = await import("./ya-ganaron");
  p.bindParticipants();
  g.montarGanadores();
  turnos.montarTurnos();
  p.renderNames();
  // jsdom no lo trae: sin él, lo pegado se escribe a mano en el cuadro.
  document.execCommand = () => false;
  Element.prototype.scrollIntoView = () => undefined;
  vi.useFakeTimers();
  return { p, yg, g, turnos };
}

/** Escribir a mano: el cuadro con el foco, y el aviso que manda el navegador. */
const escribir = (valor: string): void => {
  ta().focus();
  ta().value = valor;
  ta().dispatchEvent(new Event("input", { bubbles: true }));
};

/** Deja correr las promesas pendientes (leer el portapapeles), sin el reloj. */
const pendientes = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("la línea de junto al cuadro", () => {
  it("sin nadie que haya ganado recién, no dice nada", async () => {
    await montar();
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect(linea()).toBe("");
  });

  it("si la lista trae a quien ya ganó, lo dice antes del toque, con la acción para sacarlo, fuera de la tecla pegada abajo", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect(linea()).toBe("Ana Rojas ganó en un sorteo anterior y está en la lista.");
    expect($("ya-ganaron-sacar").textContent).toBe("Sacar de la lista");
    // Junto al cuadro, antes de Sellar, y no dentro de la tecla: en el celular va pegada abajo y taparía la lista.
    expect($("tecla").contains($("ya-ganaron"))).toBe(false);
    expect($("ta").compareDocumentPosition($("ya-ganaron")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect($("ya-ganaron").compareDocumentPosition($("btn-freeze")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("el lector de pantalla la oye: va en una región que ya estaba, y Sellar la suma a su descripción mientras se ve", async () => {
    const { yg } = await montar();
    // La región está siempre: un lector anuncia los cambios de una región que ya estaba, no de una que aparece con el texto.
    expect($("ya-ganaron-voz").getAttribute("role")).toBe("status");
    expect($("ya-ganaron-voz").contains($("ya-ganaron"))).toBe(true);
    expect($("ya-ganaron").hasAttribute("role")).toBe(false);
    expect($("btn-freeze").getAttribute("aria-describedby")).toBe("sellar-resumen");
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect($("btn-freeze").getAttribute("aria-describedby")).toBe("sellar-resumen ya-ganaron-texto");
    $("ya-ganaron-sacar").click();
    expect($("btn-freeze").getAttribute("aria-describedby")).toBe("sellar-resumen");
    // El foco salta a Sellar: el lector oye a quién se sacó.
    expect($("ya-ganaron-dicho").textContent).toBe("Ana Rojas salió de la lista.");
  });

  it("Sacar de la lista saca a quien ganó, con todas sus participaciones, y deja a los demás como estaban", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    escribir("Beto Paz\nAna Rojas, 2\nNora Gil\nAna Rojas (2/2)");
    expect(linea()).toBe("Ana Rojas ganó en un sorteo anterior y está en la lista.");
    $("ya-ganaron-sacar").click();
    expect(ta().value).toBe("Beto Paz\nNora Gil");
    expect(linea()).toBe("");
    expect(document.activeElement).toBe($("btn-freeze"));
  });

  it("con varias personas, las nombra a todas, y en inglés también", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"], ["Nora Gil", "Nora Gil"]]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect(linea()).toBe("Ana Rojas y Nora Gil ganaron en un sorteo anterior y están en la lista.");
    const { setLang } = await import("../i18n");
    setLang("en");
    expect(linea()).toBe("Ana Rojas and Nora Gil won an earlier draw and are on the list.");
    setLang("es");
  });

  it("suma a quienes ganan en cada sorteo: el segundo premio no borra a quien ganó el primero", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    yg.anotarQuienesGanaron([["Nora Gil", "Nora Gil"]]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect(linea()).toBe("Ana Rojas y Nora Gil ganaron en un sorteo anterior y están en la lista.");
  });

  it("una recarga no los olvida: quedan en esta pestaña", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    vi.useRealTimers();
    // La página vuelve a cargar: los módulos, de cero.
    await montar();
    escribir("Ana Rojas\nBeto Paz");
    expect(linea()).toBe("Ana Rojas ganó en un sorteo anterior y está en la lista.");
  });

  it("con la lista cerrada no se ve: nunca después del toque", async () => {
    const { p, yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect(linea()).not.toBe("");
    p.cerrarLista(true);
    expect(linea()).toBe("");
    p.cerrarLista(false);
  });

  it("en un orden de turnos no se ve: ahí tienen que estar todos", async () => {
    const { yg, turnos } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect(linea()).not.toBe("");
    turnos.ponerModoTurnos(true);
    expect(linea()).toBe("");
    turnos.ponerModoTurnos(false);
  });

  it("con la cantidad fijada por una campaña no se ve, en el acto: la lista es la de la sala", async () => {
    const { yg, g } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect(linea()).not.toBe("");
    // La campaña pone su lista y después fija la cantidad, sin otro repintado: la línea se calla igual.
    g.fijarPorCampana(true);
    expect(linea()).toBe("");
    g.fijarPorCampana(false);
  });

  it("con una lista de campaña, Sacar de la lista no saca a nadie: cambiaría la lista de la sala", async () => {
    const { yg, g } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    g.fijarPorCampana(true);
    $("ya-ganaron-sacar").click();
    expect(ta().value).toBe("Ana Rojas\nBeto Paz\nNora Gil");
    g.fijarPorCampana(false);
  });

  it("Sacar de la lista dice a quiénes saca, empezando con lo que se lee en el botón", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"], ["Nora Gil", "Nora Gil"]]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect($("ya-ganaron-sacar").getAttribute("aria-label")).toBe("Sacar de la lista: Ana Rojas y Nora Gil");
  });

  it("un toque equivocado en Sacar de la lista se deshace: el Deshacer de debajo del cuadro devuelve la lista", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    $("ya-ganaron-sacar").click();
    expect(ta().value).toBe("Beto Paz\nNora Gil");
    expect($("lista-cuidado-deshacer").hidden).toBe(false);
    $("lista-cuidado-deshacer").click();
    expect(ta().value).toBe("Ana Rojas\nBeto Paz\nNora Gil");
  });

  it("si al sacar queda una sola persona, el foco va al cuadro y el lector oye por qué no se puede sellar", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    escribir("Ana Rojas\nBeto Paz");
    ta().blur();
    $("ya-ganaron-sacar").click();
    const tecla = $("btn-freeze") as HTMLButtonElement;
    expect(tecla.disabled).toBe(true);
    // El foco no se pierde en la página: una tecla apagada no lo recibe.
    expect(document.activeElement).toBe(ta());
    expect($("ya-ganaron-dicho").textContent).toBe(`Ana Rojas salió de la lista. ${tecla.textContent ?? ""}`.trim());
    expect(tecla.textContent).not.toBe("");
  });

  it("mientras se teclea no aparece a mitad de un nombre: sale al dejar de teclear", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Juan Pérez", "Juan Pérez"]]);
    ta().focus();
    ta().value = "Ana Rojas\nJuan Pérez";
    ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    expect(linea()).toBe("");
    vi.advanceTimersByTime(2000);
    expect(linea()).toBe("Juan Pérez ganó en un sorteo anterior y está en la lista.");
    // Si sigue el nombre y ya no es quien ganó, se va en el acto.
    ta().value = "Ana Rojas\nJuan Pérez Soto";
    ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    expect(linea()).toBe("");
  });

  it("lo anotado es de una red y una cuenta: con otra cuenta o en la otra red no se señala a nadie", async () => {
    const { yg } = await montar();
    const { network } = await import("../stellar/config");
    let cuenta = "GAAA";
    yg.cuentaParaYaGanaron(() => cuenta);
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    expect(yg.ganaronYEstan(["Ana Rojas"])).toEqual(["Ana Rojas"]);
    expect(sessionStorage.getItem(`tinkazo.ya-ganaron:${network.name}:GAAA`)).not.toBeNull();
    cuenta = "GBBB";
    expect(yg.ganaronYEstan(["Ana Rojas"])).toEqual([]);
    // Un ensayo en la otra red, con la misma cuenta, no cuenta en esta.
    const otra = network.name === "mainnet" ? "testnet" : "mainnet";
    sessionStorage.setItem(`tinkazo.ya-ganaron:${otra}:GBBB`, JSON.stringify([["Nora Gil", "Nora Gil"]]));
    expect(yg.ganaronYEstan(["Nora Gil"])).toEqual([]);
    cuenta = "GAAA";
    expect(yg.ganaronYEstan(["Ana Rojas"])).toEqual(["Ana Rojas"]);
  });

  it("después de recargar, la línea sale cuando la cuenta termina de volver, sin tocar la lista", async () => {
    const { yg } = await montar();
    let cuenta: string | null = "GAAA";
    yg.cuentaParaYaGanaron(() => cuenta);
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    // Recién recargada, la cuenta todavía no volvió: no hay a quién señalar.
    cuenta = null;
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    vi.runAllTimers();
    expect(linea()).toBe("");
    for (const evento of ["tinkazo:sesion", "tinkazo:cuenta"]) {
      cuenta = "GAAA";
      document.dispatchEvent(new CustomEvent(evento));
      expect(linea(), evento).toBe("Ana Rojas ganó en un sorteo anterior y está en la lista.");
      cuenta = null;
      document.dispatchEvent(new CustomEvent(evento));
      expect(linea(), evento).toBe("");
    }
  });

  it("si se los olvida (los devolvieron a propósito), no los vuelve a señalar, y solo a ellos", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"], ["Nora Gil", "Nora Gil"]]);
    yg.olvidarQuienesGanaron(["Ana Rojas", "Beto Paz"]);
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect(linea()).toBe("Nora Gil ganó en un sorteo anterior y está en la lista.");
    yg.olvidarQuienesGanaron();
    escribir("Ana Rojas\nBeto Paz\nNora Gil");
    expect(linea()).toBe("");
  });

  it("sin la bandera de los modos, quien ganó es el renglón que salió: las otras participaciones no se señalan", async () => {
    vi.stubEnv("VITE_MODOS", "0");
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana (1/2)", "Ana (1/2)"]]);
    expect(yg.ganaronYEstan(["Ana (1/2)", "Ana (2/2)", "Beto"])).toEqual(["Ana (1/2)"]);
    expect(yg.sinQuienesGanaron("Ana (1/2)\nAna (2/2)\nBeto")).toBe("Ana (2/2)\nBeto");
  });
});

describe("lo anotado, por sorteo y con vencimiento", () => {
  it("olvidar a quienes salieron en un sorteo no olvida lo que ganaron en otro", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]], "primero");
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"], ["Nora Gil", "Nora Gil"]], "segundo");
    // Los dos que salieron en el segundo vuelven a la lista a propósito: Ana Rojas sigue señalada por el primero.
    yg.olvidarQuienesGanaron(["Ana Rojas", "Nora Gil"], "segundo");
    expect(yg.ganaronYEstan(["Ana Rojas", "Nora Gil"])).toEqual(["Ana Rojas"]);
    yg.olvidarQuienesGanaron(["Ana Rojas"], "primero");
    expect(yg.ganaronYEstan(["Ana Rojas", "Nora Gil"])).toEqual([]);
  });

  it("con lo que ganó en cada sorteo, también después de recargar", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]], "primero");
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]], "segundo");
    const otra = await montar();
    otra.yg.olvidarQuienesGanaron(["Ana Rojas"], "segundo");
    expect(otra.yg.ganaronYEstan(["Ana Rojas"])).toEqual(["Ana Rojas"]);
  });

  it("vence: en otro evento de otro día, un nombre igual no se señala ni se saca", async () => {
    const { yg } = await montar();
    vi.setSystemTime(new Date("2026-12-20T10:00:00Z"));
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]], "primero");
    vi.setSystemTime(new Date(Date.parse("2026-12-20T10:00:00Z") + yg.VENCE_MS - 60_000));
    expect(yg.ganaronYEstan(["Ana Rojas"])).toEqual(["Ana Rojas"]);
    vi.setSystemTime(new Date(Date.parse("2026-12-20T10:00:00Z") + yg.VENCE_MS + 60_000));
    expect(yg.ganaronYEstan(["Ana Rojas"])).toEqual([]);
    expect(yg.sinQuienesGanaron("Ana Rojas\nBeto Paz")).toBe("Ana Rojas\nBeto Paz");
    escribir("Ana Rojas\nBeto Paz");
    vi.advanceTimersByTime(2000);
    expect(linea()).toBe("");
  });

  it("un evento largo no lo pierde: vale medio día desde que ganó", async () => {
    const { yg } = await montar();
    expect(yg.VENCE_MS).toBeGreaterThanOrEqual(10 * 60 * 60 * 1000);
  });
});

describe("tocar Sellar antes de dejar de teclear", () => {
  it("la línea se dice en ese toque y ese toque no sella: se ve antes del sello", async () => {
    const { p, yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    // Una tecla: la línea espera a que se deje de teclear, y Sellar se toca antes.
    ta().focus();
    ta().value = "Beto Paz\nAna Rojas";
    ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    expect(linea()).toBe("");
    expect(p.faltaDecirQuienesYaGanaron()).toBe(true);
    expect(linea()).toBe("Ana Rojas ganó en un sorteo anterior y está en la lista.");
    // Ya está a la vista: el toque siguiente sella, aunque siga en la lista (puede ser a propósito).
    expect(p.faltaDecirQuienesYaGanaron()).toBe(false);
  });

  it("ese toque lleva la línea a la vista: con la tecla pegada abajo podía quedar fuera de la pantalla (#644)", async () => {
    const { p, yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    const llevar = vi.fn();
    $("ya-ganaron").scrollIntoView = llevar;
    ta().focus();
    ta().value = "Beto Paz\nAna Rojas";
    ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    expect(llevar).not.toHaveBeenCalled();
    expect(p.faltaDecirQuienesYaGanaron()).toBe(true);
    expect(llevar).toHaveBeenCalledTimes(1);
    expect(llevar.mock.calls[0]?.[0]).toMatchObject({ block: "center" });
    // Ya estaba a la vista: el toque siguiente sella y no mueve la página.
    expect(p.faltaDecirQuienesYaGanaron()).toBe(false);
    expect(llevar).toHaveBeenCalledTimes(1);
  });

  it("sin nadie que ya ganó en la lista, el toque sella como siempre", async () => {
    const { p, yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    escribir("Beto Paz\nNora Gil");
    expect(p.faltaDecirQuienesYaGanaron()).toBe(false);
    expect(linea()).toBe("");
  });

  it("la tecla lo mira antes de sellar", () => {
    const main = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");
    const tecla = main.slice(main.indexOf('$("btn-freeze").addEventListener("click"'));
    const mira = tecla.indexOf("faltaDecirQuienesYaGanaron()");
    expect(mira).toBeGreaterThan(-1);
    expect(mira).toBeLessThan(tecla.indexOf("void freeze()"));
    // Antes también de la ventana para entrar: lo que hay que ver de la lista va primero.
    expect(mira).toBeLessThan(tecla.indexOf("openPicker"));
  });
});

describe("sumar después de Cambiar lista", () => {
  /**
   * El cuadro como lo deja Cambiar lista (`newDraw`, draw.ts): quienes quedan, con el foco y el cursor al final, nada
   * marcado, y arriba la nota de quiénes salieron con Devolver a la lista y Empezar con otra lista. Sin el aviso de Cambiar
   * lista a `lista-nueva.ts`: es como si ya se hubiera tocado el cuadro, y lo pegado suma. Que una lista de dos nombres o más
   * pegada sin tocar nada la reemplace lo cuidan las pruebas de `cambiar-y-pegar.test.ts`.
   */
  async function cambiada(): Promise<void> {
    const { p } = await montar();
    p.setList("Ana Rojas\nNora Gil\nMesa 4\n");
    $("again-note").textContent = "Beto Paz ya ganó y salió de la lista.";
    $("again-note").style.display = "block";
    $("btn-devolver").style.display = "";
    $("btn-otra-lista").style.display = "";
    ta().setAttribute("aria-describedby", "again-note");
    ta().focus();
    ta().setSelectionRange(ta().value.length, ta().value.length);
  }
  /** La nota y sus dos botones siguen a la vista. */
  const sigueLaNota = (): void => {
    expect($("again-note").style.display).toBe("block");
    expect($("btn-devolver").style.display).toBe("");
    expect($("btn-otra-lista").style.display).toBe("");
    expect(ta().getAttribute("aria-describedby")).toBe("again-note");
  };
  const portapapeles = (texto: string): void => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: async () => texto } });
  };

  it("con el cuadro ya tocado, Pegar lista suma al final y la nota con Devolver a la lista sigue", async () => {
    await cambiada();
    portapapeles("Luis Mamani\nCarla Flores");
    $("btn-pegar").click();
    await pendientes();
    expect(ta().value).toBe("Ana Rojas\nNora Gil\nMesa 4\nLuis Mamani\nCarla Flores");
    sigueLaNota();
  });

  it("un nombre copiado y Pegar lista lo suma: no borra la lista", async () => {
    await cambiada();
    portapapeles("Rosa Quispe");
    $("btn-pegar").click();
    await pendientes();
    expect(ta().value).toBe("Ana Rojas\nNora Gil\nMesa 4\nRosa Quispe");
    sigueLaNota();
  });

  it("escribir un nombre lo suma, y la nota con sus botones no se va", async () => {
    await cambiada();
    ta().setRangeText("Carla", ta().value.length, ta().value.length, "end");
    ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    expect(ta().value).toBe("Ana Rojas\nNora Gil\nMesa 4\nCarla");
    sigueLaNota();
  });

  it("sin Cambiar lista, Pegar lista suma al final, como siempre", async () => {
    const { p } = await montar();
    p.setList("Ana Rojas\nNora Gil");
    ta().setSelectionRange(ta().value.length, ta().value.length);
    portapapeles("Luis Mamani\nCarla Flores");
    $("btn-pegar").click();
    await pendientes();
    expect(ta().value).toBe("Ana Rojas\nNora Gil\nLuis Mamani\nCarla Flores");
  });

  /** Pegar con Ctrl+V: si nadie lo toma, lo escribe el navegador donde está la selección. */
  const pegar = (texto: string): void => {
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: { getData: () => texto } });
    ta().dispatchEvent(e);
    if (!e.defaultPrevented) {
      ta().setRangeText(texto, ta().selectionStart, ta().selectionEnd, "end");
      ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
    }
  };

  it("con el cuadro ya tocado, pegar una lista a mano también suma, y la nota sigue", async () => {
    await cambiada();
    pegar("Luis Mamani\nCarla Flores");
    expect(ta().value).toBe("Ana Rojas\nNora Gil\nMesa 4\nLuis Mamani\nCarla Flores");
    sigueLaNota();
  });

  it("un solo nombre pegado a mano se suma a la lista: es sumar a alguien, no cambiar de lista", async () => {
    await cambiada();
    pegar("Rosa Quispe");
    expect(ta().value).toContain("Ana Rojas");
    expect(ta().value).toContain("Rosa Quispe");
  });

  it("la línea de quien ya ganó sale enseguida con lo pegado: no es una tecla", async () => {
    const { yg } = await montar();
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
    ta().focus();
    pegar("Ana Rojas\nBeto Paz");
    expect(linea()).toBe("Ana Rojas ganó en un sorteo anterior y está en la lista.");
  });
});
