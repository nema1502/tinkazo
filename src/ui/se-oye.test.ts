/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang, t } from "../i18n";
import { app } from "../state";
import { marcarTocoSellar } from "./logo-a-tiempo";
import { eventoError } from "./error-accion";
import { queSeOiga } from "./se-oye";
import { marcarSellandoAhora } from "./sellando";

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const aviso = (): HTMLElement => $("sig-aviso");
const enLa = (ventana: string): string => $(ventana).querySelector("[data-voz]")?.textContent ?? "";
const abrir = (id: string): void => void $(id).setAttribute("open", "");
const cerrar = (id: string): void => $(id).removeAttribute("open");
/** Lo que se observa llega en la vuelta que sigue. */
const vuelta = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

let soltar = (): void => undefined;
beforeEach(() => {
  setLang("es");
  app.frozen = null;
  document.body.innerHTML =
    `<dialog id="gente"><input id="campo"><p role="status" id="linea"></p></dialog><dialog id="premios"></dialog>` +
    `<div class="tecla" id="tecla"><p class="txstatus" id="seal-status" style="display:none"></p><button id="btn-freeze">Sortear</button></div><aside class="red-estado" id="red-estado" role="status" style="display:none"></aside>` +
    `<p class="txstatus" id="draw-status"></p><button id="btn-draw" disabled>Buscando el número</button>` +
    `<button id="mundo-sigue">Falta un momento</button><p id="sig-aviso" role="status"></p>`;
  soltar = queSeOiga();
});
afterEach(() => {
  marcarTocoSellar(false);
  marcarSellandoAhora(false);
  soltar();
});

describe("lo que se suma en una ventana se oye en esa ventana", () => {
  it("con una ventana abierta, el aviso se escribe también adentro, en una región que ya estaba vacía", async () => {
    abrir("gente");
    await vuelta();
    const region = $("gente").querySelector("[data-voz]");
    expect(region?.getAttribute("role")).toBe("status");
    expect(region?.textContent).toBe("");
    aviso().textContent = "Ana Quispe, 1 persona";
    await vuelta();
    expect(enLa("gente")).toBe("Ana Quispe, 1 persona");
    aviso().textContent = "Beto Rojas, 2 personas";
    await vuelta();
    expect(enLa("gente")).toBe("Beto Rojas, 2 personas");
  });

  it("hay una sola región para todas: va a la última que se abrió y vuelve a la de atrás", async () => {
    abrir("gente");
    await vuelta();
    abrir("premios");
    await vuelta();
    aviso().textContent = "Termo, Gana 1";
    await vuelta();
    expect(enLa("premios")).toBe("Termo, Gana 1");
    expect(document.querySelectorAll("[data-voz]")).toHaveLength(1);
    cerrar("premios");
    await vuelta();
    aviso().textContent = "Ana, 1 persona";
    await vi.waitFor(() => expect(enLa("gente")).toBe("Ana, 1 persona"));
  });

  it("sin ventana abierta no repite nada, y al cerrarla no queda nada escrito", async () => {
    aviso().textContent = "Entraron 8 nombres";
    await vuelta();
    expect(document.querySelector("[data-voz]")?.textContent ?? "").toBe("");
    abrir("gente");
    await vuelta();
    aviso().textContent = "Ana, 1 persona";
    await vuelta();
    cerrar("gente");
    await vuelta();
    expect(enLa("gente")).toBe("");
  });

  it("si la ventana ya lo dice en su propia línea, no se oye dos veces", async () => {
    abrir("gente");
    await vuelta();
    $("linea").textContent = "Entraron 8 nombres";
    aviso().textContent = "Entraron 8 nombres";
    await vuelta();
    expect(enLa("gente")).toBe("");
  });

  it("Deshacer se oye, y si no se pudo no se dice que sí", async () => {
    $("gente").innerHTML = `<button class="mu-cerrar" id="equis">Cerrar</button><p class="mu-linea" role="status"><span>Ana salió de la lista</span><button id="volver">Deshacer</button></p>`;
    abrir("gente");
    await vuelta();
    $("volver").click();
    await vuelta();
    expect(enLa("gente")).toBe("");
    $("volver").addEventListener("click", () => {
      $("volver").hidden = true;
      $("volver").blur();
    });
    $("volver").click();
    await vi.waitFor(() => expect(enLa("gente")).toBe(t("sigDeshecho")));
    expect(document.activeElement, "el foco sigue en la ventana").toBe($("equis"));
  });

  it("si la ventana volvió a dibujar lo suyo y se llevó la región, vuelve a estar", async () => {
    abrir("gente");
    await vuelta();
    $("gente").replaceChildren();
    aviso().textContent = "Ana, 1 persona";
    await vi.waitFor(() => expect(enLa("gente")).toBe("Ana, 1 persona"));
  });
});

describe("sellar se oye", () => {
  const tecla = (): HTMLButtonElement => $("btn-freeze") as HTMLButtonElement;
  const apagar = (texto: string): void => {
    tecla().disabled = true;
    tecla().textContent = texto;
  };

  it("dice una sola vez que se está guardando, aunque la tecla cambie de paso", async () => {
    const dichos: string[] = [];
    new MutationObserver(() => dichos.push(aviso().textContent ?? "")).observe(aviso(), { childList: true });
    marcarTocoSellar(true);
    tecla().disabled = true;
    await vuelta();
    apagar(t("txStarting"));
    marcarSellandoAhora(true);
    await vuelta();
    apagar(t("txSimulating"));
    await vuelta();
    apagar(t("txSending"));
    await vuelta();
    apagar(t("txConfirmed"));
    await vuelta();
    expect(dichos).toEqual([t("txSending")]);
  });

  it("con una billetera que pide aprobar, también dice eso", async () => {
    marcarTocoSellar(true);
    apagar(t("txStarting"));
    await vuelta();
    apagar(t("txSigning"));
    await vuelta();
    expect(aviso().textContent).toBe(t("txSigning"));
  });

  it("si no se pudo guardar, dice por qué", async () => {
    marcarTocoSellar(true);
    apagar(t("txStarting"));
    await vuelta();
    $("seal-status").className = "txstatus bad";
    $("seal-status").style.display = "block";
    $("seal-status").textContent = "No pude hablar con la red. Probá otra vez.";
    tecla().disabled = false;
    marcarTocoSellar(false);
    await vuelta();
    expect(aviso().textContent).toBe("No pude hablar con la red. Probá otra vez.");
  });

  /** Lo que escribe el sellado cuando no sigue. */
  const motivo = (texto: string): void => {
    $("seal-status").className = "txstatus bad";
    $("seal-status").style.display = "block";
    $("seal-status").textContent = texto;
  };

  it("el motivo se oye sin el nombre del botón que lo arregla", async () => {
    marcarTocoSellar(true);
    apagar(t("txStarting"));
    await vuelta();
    motivo("Todavía no se selló nada. Falta entrar.");
    const boton = document.createElement("button");
    boton.textContent = "Entrar con Google";
    $("seal-status").append(boton);
    tecla().disabled = false;
    marcarTocoSellar(false);
    await vuelta();
    expect(aviso().textContent).toBe("Todavía no se selló nada. Falta entrar.");
    expect($("seal-status").querySelector("button"), "a la vista sigue estando").toBe(boton);
  });

  /** Lo que escribe la caja de la red cuando es ella la que frena: esconde la línea de la tecla. */
  const laCajaDeLaRed = (texto: string, nivel = "rojo"): void => {
    $("seal-status").style.display = "none";
    $("seal-status").className = "txstatus";
    const caja = $("red-estado"), frase = document.createElement("span"), boton = document.createElement("button");
    frase.className = "red-texto";
    frase.textContent = texto;
    boton.textContent = "Probar ahora";
    caja.className = `red-estado ${nivel}`;
    caja.replaceChildren(frase, boton);
    caja.style.display = "block";
  };

  it.each([["con la tecla ya apagada", true], ["antes de apagarla", false]])("si el que frena es la caja de la red, %s, también dice por qué", async (_caso, apagada) => {
    marcarTocoSellar(true);
    if (apagada) apagar(t("txStarting"));
    await vuelta();
    laCajaDeLaRed("A tu cuenta le falta saldo.");
    tecla().disabled = false;
    marcarTocoSellar(false);
    await vi.waitFor(() => expect(aviso().textContent).toBe("A tu cuenta le falta saldo."));
  });

  it("la caja de la red que no frena, o que ya se fue, no es el motivo", async () => {
    for (const [nivel, display] of [["amarillo", "block"], ["rojo", "none"]] as const) {
      marcarTocoSellar(true);
      apagar(t("txStarting"));
      await vuelta();
      laCajaDeLaRed("La red anda lenta.", nivel);
      $("red-estado").style.display = display;
      tecla().disabled = false;
      marcarTocoSellar(false);
      await vuelta();
      expect(aviso().textContent).toBe(t("txSending"));
    }
  });

  it("si se frena antes de apagar la tecla, también dice por qué, y la segunda vez también", async () => {
    const dichos: string[] = [];
    const mo = new MutationObserver(() => dichos.push(aviso().textContent ?? ""));
    mo.observe(aviso(), { childList: true });
    for (const veces of [1, 2]) {
      marcarTocoSellar(true);
      motivo("La lista cambió después de pasarla.");
      marcarTocoSellar(false);
      await vi.waitFor(() => expect(dichos.filter((d) => d !== "")).toHaveLength(veces));
      expect(aviso().textContent).toBe("La lista cambió después de pasarla.");
    }
    mo.disconnect();
  });

  it("un motivo que ya estaba de otro toque no se repite si este no escribió ninguno", async () => {
    motivo("No pude hablar con la red. Probá otra vez.");
    await vuelta();
    marcarTocoSellar(true);
    await vuelta();
    marcarTocoSellar(false);
    await vuelta();
    await vuelta();
    expect(aviso().textContent).toBe("");
  });

  it("el foco queda en la misma tecla mientras está apagada, y pasa a la que sigue cuando quedó cerrada", async () => {
    tecla().focus();
    marcarTocoSellar(true);
    apagar(t("txSending"));
    await vuelta();
    expect(document.activeElement).toBe($("tecla"));
    app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
    marcarTocoSellar(false);
    await vi.waitFor(() => expect(document.activeElement).toBe($("mundo-sigue")));
    expect($("tecla").hasAttribute("tabindex")).toBe(false);
  });

  it("si no se selló, el foco vuelve a la tecla", async () => {
    tecla().focus();
    marcarTocoSellar(true);
    apagar(t("txSending"));
    await vuelta();
    tecla().disabled = false;
    marcarTocoSellar(false);
    await vi.waitFor(() => expect(document.activeElement).toBe(tecla()));
  });

  it("quien tocó con el foco en otro lado lo conserva", async () => {
    abrir("gente");
    $("campo").focus();
    marcarTocoSellar(true);
    apagar(t("txSending"));
    await vuelta();
    expect(document.activeElement).toBe($("campo"));
  });

  it("una tecla apagada sin que nadie la toque no dice nada", async () => {
    apagar("Faltan nombres");
    await vuelta();
    expect(aviso().textContent).toBe("");
  });
});

describe("si el sorteo no pudo seguir, se oye por qué", () => {
  const FALLA = "No pude traer el número. Probá otra vez.";
  const tecla = (): HTMLButtonElement => $("btn-draw") as HTMLButtonElement;
  const falla = (o: { sigueSolo?: boolean } = {}): void => {
    $("draw-status").textContent = FALLA;
    tecla().disabled = o.sigueSolo === true;
    document.dispatchEvent(eventoError(FALLA, undefined, undefined, o));
  };

  it("dice el motivo y el foco va al botón que volvió", async () => {
    falla();
    await vi.waitFor(() => expect(aviso().textContent).toBe(FALLA));
    expect(document.activeElement).toBe(tecla());
  });

  it("la segunda vez con el mismo motivo también se oye", async () => {
    falla();
    await vi.waitFor(() => expect(aviso().textContent).toBe(FALLA));
    const dichos: string[] = [];
    const mo = new MutationObserver(() => dichos.push(aviso().textContent ?? ""));
    mo.observe(aviso(), { childList: true });
    falla();
    await vi.waitFor(() => expect(dichos).toEqual(["", FALLA]));
    mo.disconnect();
  });

  it("si la página sigue probando sola lo dice, y no mueve el foco", async () => {
    $("mundo-sigue").remove();
    falla({ sigueSolo: true });
    await vi.waitFor(() => expect(aviso().textContent).toBe(FALLA));
    expect(document.activeElement).toBe(document.body);
  });

  it("quien está en otra cosa conserva el foco", async () => {
    abrir("gente");
    $("campo").focus();
    falla();
    await vi.waitFor(() => expect(aviso().textContent).toBe(FALLA));
    expect(document.activeElement).toBe($("campo"));
  });

  it("con la espera en grande, que ya lo dice, no se oye dos veces", async () => {
    const enGrande = (e: Event): void => e.preventDefault();
    document.addEventListener("tinkazo:error", enGrande);
    falla();
    await new Promise((r) => setTimeout(r, 200));
    document.removeEventListener("tinkazo:error", enGrande);
    expect(aviso().textContent).toBe("");
  });

  it("lo que no se pudo sellar lo dice el sellado, una sola vez", async () => {
    document.dispatchEvent(eventoError("No se pudo guardar."));
    await new Promise((r) => setTimeout(r, 200));
    expect(aviso().textContent).toBe("");
  });
});
