// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { setLang, t } from "../i18n";
import { abrirDialogo } from "./dialogo";

/**
 * La forma de hoja de los diálogos (`forma: "hoja"`): sin ella, el HTML sale idéntico al de siempre. Con ella, solo suma la
 * clase `hoja` a la tarjeta, de la que cuelgan los estilos de `hoja.css`.
 */

const sinId = (html: string): string => html.replace(/dlg-\d+/gu, "dlg-N");

beforeEach(() => {
  setLang("es");
  document.body.innerHTML = "";
});

describe("la forma de hoja", () => {
  it("sin la forma, el HTML de siempre, letra por letra", () => {
    const d = abrirDialogo({ titulo: "Sumar <sorteos>" });
    const back = d.card.parentElement as HTMLElement;
    const x = d.card.querySelector('[data-dlg="x"]')?.innerHTML ?? "";
    expect(x).toContain("<svg");
    expect(sinId(back.outerHTML)).toBe(
      '<div class="modal-back acct-back"><div class="modal-card acct-card dlg-card" role="dialog" aria-modal="true" aria-labelledby="dlg-N" tabindex="-1">' +
        '<div class="acct-head"><h2 class="dlg-h" id="dlg-N">Sumar &lt;sorteos&gt;</h2>' +
        `<button type="button" class="acct-x" data-dlg="x" aria-label="${t("acctClose")}">${x}</button></div>` +
        '<div class="acct-body dlg-cuerpo"></div><div class="dlg-pie"></div></div></div>',
    );
    d.cerrar();
  });

  it("con la forma, lo mismo con la clase hoja en la tarjeta, y nada más", () => {
    const comun = abrirDialogo({ titulo: "A" });
    const html = sinId((comun.card.parentElement as HTMLElement).outerHTML);
    comun.cerrar();
    const hoja = abrirDialogo({ titulo: "A", forma: "hoja" });
    expect(hoja.card.className).toBe("modal-card acct-card dlg-card hoja");
    expect(sinId((hoja.card.parentElement as HTMLElement).outerHTML)).toBe(html.replace('dlg-card"', 'dlg-card hoja"'));
    hoja.cerrar();
  });
});
