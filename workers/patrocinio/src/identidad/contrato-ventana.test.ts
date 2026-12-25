// @vitest-environment jsdom
import { expect, it } from "vitest";
import { TEXTOS_ACEPTADOS } from "./textos";
import { vueltaLimpia } from "./servicio-identidad";
import { V } from "../../../../src/confirmado/textos-ventana";
import { TEXTO_ACEPTADO, vueltaDe } from "../../../../src/confirmado/ventana";

/**
 * Lo que la ventana le manda al servicio y él tiene escrito de su lado. Las respuestas, con el servicio entero, están en
 * `contrato-pantalla.test.ts`.
 */
it("la casilla dice, tal cual, lo que el servicio anota que se aceptó", () => {
  const { es, en } = TEXTOS_ACEPTADOS[TEXTO_ACEPTADO] ?? {};
  expect([es, en]).toEqual([...V.acepto]);
});

it("la página a la que pide volver es siempre una que el servicio acepta", () => {
  const origen = "https://tinkazo.app", rutas = ["/", "/en/", "/index.html", "/sorteo-para-eventos.html", "/devfest", "/devfest-2026", "/pt/", "/en/noche/larga", "/Ñandú"];
  for (const r of rutas) expect(vueltaLimpia(vueltaDe(r), origen), r).not.toBeNull();
  expect([vueltaDe("/en/"), vueltaDe("/devfest-2026")]).toEqual(["/en/", "/"]);
});
