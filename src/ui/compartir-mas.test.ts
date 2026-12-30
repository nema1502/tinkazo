// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { sumarCopiarYCorreo } from "./compartir-mas";

/** Copiar el mensaje y Correo en la pantalla de compartir (#854): lo mismo que los de siempre, que en el mundo no se ven. */
const MENSAJE = "Mirá cómo salió el sorteo\nhttps://example.org/c/1";
/** Por dónde se compartió, para el contador. */
const compartido = vi.fn();
let correos: string[] = [];
let escrito: string[] = [];
const dlg = (): HTMLElement => document.querySelector(".cmp-dlg") as HTMLElement;
const sumar = (mensaje = MENSAJE): void => sumarCopiarYCorreo(dlg(), () => mensaje, compartido);
const poner = (copiar = "", correo = 'href="mailto:?subject=Termo"', mensaje = MENSAJE): HTMLElement[] => {
  document.body.innerHTML = `<button id="btn-copy" ${copiar}>Copiar</button><a id="btn-email" ${correo}>Correo</a><dialog class="cmp-dlg" open><div class="pco-acciones"></div></dialog>`;
  sumar(mensaje);
  return [...document.querySelectorAll<HTMLElement>(".pco-dos button")];
};
const dicen = (bs: readonly HTMLElement[]): string[] => bs.map((b) => b.textContent ?? "");
const portapapeles = (writeText: ((t: string) => Promise<void>) | undefined): void => {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: writeText && { writeText } });
};
const aMano = (): HTMLTextAreaElement | null => document.querySelector("textarea.pco-a-mano");

describe("Compartir en el mundo", () => {
  beforeEach(() => {
    setLang("es");
    compartido.mockClear();
    escrito = [];
    correos = [];
    // Un enlace de correo que se toca: jsdom no navega.
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      correos.push(this.href);
    });
    portapapeles(async (t) => void escrito.push(t));
    document.execCommand = () => false;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    portapapeles(undefined);
  });

  it("suma los dos y dice qué se copia. Correo manda el mismo mensaje, y no el aviso que nombra a quien ganó", () => {
    const botones = poner("", 'href="mailto:?subject=Ana&body=Ana"');
    expect(dicen(botones)).toEqual(["Copiar el mensaje", "Correo"]);
    botones[1]?.click();
    expect(correos).toEqual([`mailto:?subject=${encodeURIComponent("Mirá cómo salió el sorteo")}&body=${encodeURIComponent(MENSAJE)}`]);
    expect(compartido.mock.calls).toEqual([["email"]]);
    // Abierta dos veces seguidas no se repiten.
    sumar();
    expect(document.querySelectorAll(".pco-dos button")).toHaveLength(2);
  });

  it("copia el mensaje, se lee en el botón que se tocó, y vuelve", async () => {
    vi.useFakeTimers();
    const [copiar] = poner();
    copiar?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect([copiar?.textContent, escrito, compartido.mock.calls, aMano()]).toEqual(["¡Copiado!", [MENSAJE], [["copy"]], null]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(copiar?.textContent).toBe("Copiar el mensaje");
  });

  it.each([["no tiene portapapeles", undefined], ["no deja usarlo", () => Promise.reject(new Error("no"))]] as const)("si el navegador %s, el mensaje queda a la vista, elegido, para copiarlo a mano", async (_, como) => {
    portapapeles(como);
    const [copiar] = poner();
    copiar?.click();
    await vi.waitFor(() => expect(aMano()?.value).toBe(MENSAJE));
    const campo = aMano() as HTMLTextAreaElement;
    expect(dlg().contains(campo)).toBe(true);
    expect(document.activeElement).toBe(campo);
    expect([campo.selectionStart, campo.selectionEnd, campo.readOnly, campo.getAttribute("aria-label")]).toEqual([0, MENSAJE.length, true, "Copiar el mensaje"]);
    expect(copiar?.textContent).toBe("Copiar el mensaje");
    expect(compartido).not.toHaveBeenCalled();
    // Otro toque no suma otro cuadro.
    copiar?.click();
    await vi.waitFor(() => expect(document.querySelectorAll("textarea.pco-a-mano")).toHaveLength(1));
  });

  it("sin nada que compartir no copia ni manda nada", async () => {
    for (const b of poner("", undefined, "")) b.click();
    await Promise.resolve();
    expect([escrito, aMano(), correos, compartido.mock.calls.length]).toEqual([[], null, [], 0]);
  });

  it("lo que la página no ofrece acá tampoco: en duda, con premios por mostrar o sin a quién escribirle", () => {
    expect(dicen(poner("disabled", 'aria-disabled="true"'))).toEqual([]);
    expect(dicen(poner('style="display:none"'))).toEqual(["Correo"]);
    expect(dicen(poner("", "hidden"))).toEqual(["Copiar el mensaje"]);
  });

  it("en inglés también", () => {
    setLang("en");
    expect(dicen(poner())).toEqual(["Copy the message", "Email"]);
  });
});
