// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { sumarCopiarYCorreo } from "./compartir-mas";

/** Copiar el mensaje y Correo en la pantalla de compartir (#854): los de siempre, que en el mundo no se ven. */
const poner = (copiar = "", correo = 'href="mailto:?subject=Termo"'): HTMLElement[] => {
  document.body.innerHTML = `<button id="btn-copy" ${copiar}>Copiar</button><a id="btn-email" ${correo}>Correo</a><dialog class="cmp-dlg" open><div class="pco-acciones"></div></dialog>`;
  sumarCopiarYCorreo();
  return [...document.querySelectorAll<HTMLElement>(".pco-dos button")];
};
const dicen = (bs: readonly HTMLElement[]): string[] => bs.map((b) => b.textContent ?? "");

describe("Compartir en el mundo", () => {
  beforeEach(() => setLang("es"));

  it("suma los dos, dice qué se copia y cada uno toca el de siempre", () => {
    const botones = poner();
    expect(dicen(botones)).toEqual(["Copiar el mensaje", "Correo"]);
    for (const [i, id] of ["btn-copy", "btn-email"].entries()) {
      const toque = vi.fn((e: Event) => e.preventDefault());
      document.getElementById(id)?.addEventListener("click", toque);
      botones[i]?.click();
      expect(toque, id).toHaveBeenCalledTimes(1);
    }
    // Abierta dos veces seguidas no se repiten.
    sumarCopiarYCorreo();
    expect(document.querySelectorAll(".pco-dos button")).toHaveLength(2);
  });

  it("copiado se lee en el botón que se tocó, y vuelve", async () => {
    const [copiar] = poner(), suyo = document.getElementById("btn-copy") as HTMLElement;
    suyo.textContent = "¡Copiado!";
    await vi.waitFor(() => expect(copiar?.textContent).toBe("¡Copiado!"));
    suyo.textContent = "Copiar";
    await vi.waitFor(() => expect(copiar?.textContent).toBe("Copiar el mensaje"));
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
