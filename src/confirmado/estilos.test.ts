// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import { cascada, type Pantalla } from "../ui/ventanas/cascada-prueba";

/**
 * Lo que esta ventana le cambia a la cabeza de las ventanas de la casa (#849) tiene que ganar por peso. La hoja de la casa va última, que es lo
 * más difícil: así una regla que gana solo por el orden en que bajó no pasa.
 */
const HOJAS = ["src/styles.css", "src/confirmado/tarjeta.css", "src/confirmado/confirmado.css", "src/confirmado/momento.css", "src/ui/ventanas/ventanas.css"];
const ALTO: Pantalla = { ancho: 390, alto: 844 }, BAJO: Pantalla = { ancho: 320, alto: 568 }, ACOSTADO: Pantalla = { ancho: 800, alto: 360 }, COMPU: Pantalla = { ancho: 1366, alto: 768 };
/** Un celular con el zoom al 200 %. */
const ZOOM: Pantalla = { ancho: 206, alto: 392 };
const poner = (clase: string): { cabeza: Element; equis: Element } => {
  document.body.innerHTML = `<div class="modal-back acct-back cf-atras"><div class="modal-card acct-card dlg-card cf ${clase}"><div class="acct-head"><h2 class="dlg-h">Título</h2><button class="acct-x"></button></div><div class="acct-body dlg-cuerpo"></div><div class="dlg-pie"></div></div></div>`;
  return { cabeza: document.querySelector(".acct-head") as Element, equis: document.querySelector(".acct-x") as Element };
};
beforeEach(() => {
  document.body.dataset.ventanas = "noche";
});

it("en la fiesta la equis no está: tapada por la escena, no puede recibir el foco", () => {
  for (const p of [ALTO, BAJO, ACOSTADO, COMPU, ZOOM]) {
    expect(cascada(HOJAS, p)(poner("cf-fiesta").equis, "display")).toBe("none");
    expect(cascada(HOJAS, p)(poner("cf-que").equis, "display")).toBe("grid");
  }
});

it.each([["alto", ALTO, "64px"], ["la compu", COMPU, "64px"], ["bajo", BAJO, "56px"], ["acostado", ACOSTADO, "52px"]] as const)("la cabeza mide lo suyo: %s", (_, p, alto) => {
  const { cabeza } = poner("cf-que");
  expect(cascada(HOJAS, p)(cabeza, "min-height")).toBe(alto);
});

it("la equis entra en el alto de la cabeza, también donde mide menos", () => {
  const { cabeza, equis } = poner("cf-que");
  for (const p of [ALTO, BAJO, ACOSTADO]) {
    const de = cascada(HOJAS, p), [arriba = 0, , abajo = arriba] = (de(cabeza, "padding") ?? "").split(" ").map(Number.parseFloat);
    const bloque = p === ALTO ? [arriba, abajo] : (de(cabeza, "padding-block") ?? "").split(" ").map(Number.parseFloat), [a = 0, b = a] = bloque;
    expect(Number.parseFloat(de(equis, "height") ?? "") + a + b).toBeLessThanOrEqual(Number.parseFloat(de(cabeza, "min-height") ?? ""));
  }
});

it("con el zoom, la cabeza de un aviso no ocupa lugar, y la de lo demás queda pegada arriba con su fondo", () => {
  const de = cascada(HOJAS, ZOOM), { cabeza } = poner("cf-aviso");
  expect(["min-height", "height", "padding-block", "position"].map((x) => de(cabeza, x))).toEqual(["0", "0", "0", "sticky"]);
  // La equis cuelga de arriba. Centrada en un alto de cero, la mitad quedaba afuera.
  for (const hojas of [HOJAS, HOJAS.slice(0, -1)]) expect([cascada(hojas, ZOOM)(cabeza, "align-items"), cascada(hojas, ZOOM)(cabeza.lastElementChild as Element, "align-self") ?? "flex-start"]).toEqual(["flex-start", "flex-start"]);
  const otra = poner("cf-que").cabeza;
  expect(["position", "background"].map((x) => de(otra, x))).toEqual(["sticky", "var(--cf-panel)"]);
});

it("acostado, los tres botones de la casilla van en una fila: Los términos no empuja a Ahora no más abajo", () => {
  poner("cf-que");
  (document.querySelector(".dlg-pie") as Element).innerHTML = '<label class="cf-casilla"></label><button class="cf-tecla"></button><button class="cf-chata"></button><button class="cf-suelto"></button>';
  const de = cascada(HOJAS, ACOSTADO);
  expect(de(document.querySelector(".cf-chata") as Element, "margin")).toBe("0");
  expect(de(document.querySelector(".dlg-pie") as Element, "grid-template-columns")).toBe("minmax(230px, 1fr) auto auto");
});
