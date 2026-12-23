// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADORNOS, TECLAS, medirElMundo, type Medida } from "../scripts/lib/flujo-mundo.mjs";

/**
 * Lo que el auditor de flujo mide adentro de la pantalla del mundo (`medirElMundo`, #626), con páginas de mentira: jsdom no acomoda nada,
 * así que cada cosa trae su lugar escrito en `data-en` (izquierda, arriba, ancho, alto) y lo último de la página queda por delante. El
 * desborde va por eje: jsdom no reparte `overflow` entre los dos.
 */
const ANCHO = 390, ALTO = 844;

const numeros = (texto = ""): number[] => texto.split(",").map(Number);
const caja = (e: Element): DOMRect => {
  const [x = 0, y = 0, w = 0, h = 0] = e instanceof HTMLElement && e.dataset.en ? numeros(e.dataset.en) : e === document.body ? [0, 0, ANCHO, ALTO] : [];
  return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) } as DOMRect;
};
/** Lo que mide por dentro una caja que se desliza: `data-dentro` (ancho, alto). */
const dentro = (e: HTMLElement, i: 0 | 1): number => numeros(e.dataset.dentro)[i] || (i ? caja(e).height : caja(e).width);

beforeEach(() => {
  document.head.innerHTML = "<style>* { opacity: 1; background-color: transparent; overflow-x: visible; overflow-y: visible; }</style>";
  Object.assign(window, { innerWidth: ANCHO, innerHeight: ALTO });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) { return caja(this); });
  // La letra ocupa la caja de su elemento, o la que diga `data-letra`.
  const deLaLetra = (r: Range): DOMRect => {
    const e = r.startContainer.parentElement as HTMLElement;
    if (!e.dataset.letra) return caja(e);
    const falsa = document.createElement("i");
    falsa.dataset.en = e.dataset.letra;
    return caja(falsa);
  };
  Object.assign(Range.prototype, { getBoundingClientRect(this: Range) { return deLaLetra(this); }, getClientRects(this: Range) { return [deLaLetra(this)]; } });
  Object.assign(Element.prototype, { checkVisibility(this: Element) { return getComputedStyle(this).display !== "none"; } });
  Object.assign(document, {
    elementFromPoint: (x: number, y: number) => [...document.querySelectorAll<HTMLElement>("body [data-en]")].filter((e) => { const c = caja(e); return x >= c.left && x <= c.right && y >= c.top && y <= c.bottom && getComputedStyle(e).pointerEvents !== "none"; }).pop() ?? null,
  });
  for (const [prop, i] of [["Width", 0], ["Height", 1]] as const) {
    vi.spyOn(HTMLElement.prototype, `client${prop}` as "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return i ? caja(this).height : caja(this).width; });
    vi.spyOn(Element.prototype, `scroll${prop}` as "scrollWidth", "get").mockImplementation(function (this: Element) { return this instanceof HTMLElement ? dentro(this, i) : 0; });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = document.head.innerHTML = "";
});

const medir = (html: string): Medida => {
  document.body.innerHTML = html;
  return medirElMundo(TECLAS, ADORNOS);
};

describe("lo que el auditor mide en la pantalla del mundo", () => {
  it("cuenta la tecla una vez, y cualquier otro botón lleno que quede a la vista", () => {
    const tecla = `<button id="btn-freeze" class="primary mu-tecla" data-en="20,760,350,66">Sortear</button>`;
    expect(medir(tecla).principales.map((p) => p.id)).toEqual(["btn-freeze"]);
    expect(medir(`<button id="btn-proof" class="primary" style="display:none" data-en="20,600,200,50">Compartir</button>${tecla}`).principales).toHaveLength(1);
    expect(medir(`<button id="btn-proof" class="primary" data-en="20,600,200,50">Compartir</button>${tecla}`).principales.map((p) => p.id)).toEqual(["btn-proof", "btn-freeze"]);
  });

  it("encuentra el texto que otra cosa tapa, y no el que tiene al lado un adorno o una caja transparente", () => {
    const nombre = `<p id="nombre" data-en="40,300,300,30">Ana Rojas</p>`;
    expect(medir(nombre).bajoOtro).toEqual([]);
    expect(medir(`${nombre}<div class="linea" style="background-color: rgb(20, 20, 20)" data-en="0,290,200,50"></div>`).bajoOtro).toEqual(["Ana Rojas (lo tapa div.linea)"]);
    // Alcanza con una punta.
    expect(medir(`${nombre}<img data-en="320,290,60,60" />`).bajoOtro).toEqual(["Ana Rojas (lo tapa img)"]);
    // Otra letra encima también, aunque no tenga fondo.
    expect(medir(`${nombre}<p id="otra" data-en="30,300,300,30">Quedó registrado</p>`).bajoOtro).toEqual(["Ana Rojas (lo tapa p#otra)"]);
    expect(medir(`${nombre}<div data-en="0,0,390,844"></div><div class="confetti" style="background-color: red" data-en="0,0,390,844"></div>`).bajoOtro).toEqual([]);
  });

  it("lo que una lista ya deslizó no está tapado, ni lo que pasa por debajo de la tecla pegada al borde", () => {
    const lista = (adentro: string): string => `<div style="overflow-x: hidden; overflow-y: auto" data-en="0,100,390,300" data-dentro="390,900">${adentro}</div>`;
    const tecla = `<div style="background-color: rgb(233, 61, 156)" data-en="0,380,390,80"></div>`;
    expect(medir(lista(`<p data-en="10,390,300,30">Beto Paz</p><button data-en="10,420,300,50">Sacar</button>`) + tecla)).toMatchObject({ bajoOtro: [], tapados: [] });
    const pegada = `<div style="position: sticky; background-color: rgb(233, 61, 156)" data-en="0,320,390,80"><button data-en="0,320,390,80">Listo</button></div>`;
    expect(medir(lista(`<p data-en="10,340,300,30">Beto Paz</p><button data-en="10,330,300,50">Sacar</button>${pegada}`))).toMatchObject({ bajoOtro: [], tapados: [], encimados: [] });
  });

  it("adentro de una lista que baja se mira lo que se sale de costado, se tapa o se monta", () => {
    const lista = (adentro: string, dentroMide = "360,900"): string => `<div style="overflow-x: hidden; overflow-y: auto" data-en="15,100,360,300" data-dentro="${dentroMide}">${adentro}</div>`;
    // Cabe en la pantalla y no en su lista: el borde de la lista lo corta.
    expect(medir(lista(`<button data-en="200,120,182,50">Sumar otro</button>`)).afuera).toEqual(["Sumar otro"]);
    expect(medir(lista(`<p data-en="20,120,362,30">Un premio muy largo</p>`)).salidos).toEqual(["Un premio muy largo"]);
    // Lo que falta deslizar para verlo no está mal.
    expect(medir(lista(`<button data-en="20,900,200,50">Sumar otro</button>`))).toMatchObject({ afuera: [], tapados: [] });
    // Con `auto` para los dos lados, una lista desbordada no pasa por tira.
    expect(medir(`<div style="overflow-x: auto; overflow-y: auto" data-en="15,100,360,300" data-dentro="420,900"><button data-en="200,120,230,50">Sumar otro</button></div>`).afuera).toEqual(["Sumar otro"]);
    expect(medir(lista(`<button data-en="20,120,200,50">Más</button><button data-en="150,130,200,50">Menos</button>`)).encimados).toEqual(["Más y Menos"]);
    expect(medir(lista(`<button data-en="20,120,200,50">Más</button><span style="background-color: red" data-en="10,110,300,80"></span>`)).tapados).toEqual(["Más (lo tapa span)"]);
  });

  it("en una tira que se desliza de costado, lo que sigue afuera se alcanza", () => {
    const tira = `<div style="overflow-x: auto; overflow-y: hidden; display: flex; flex-direction: row; flex-wrap: nowrap" data-en="0,500,390,120" data-dentro="900,120"><button data-en="380,510,90,100">Termo</button></div>`;
    expect(medir(tira)).toMatchObject({ afuera: [], tapados: [], salidos: [] });
  });

  it("el teclado puede quedar en un título escrito para el lector, no en un botón que no se ve", () => {
    const conFoco = (html: string): boolean | undefined => {
      document.body.innerHTML = html;
      document.querySelector<HTMLElement>("[data-foco]")?.focus();
      return medirElMundo(TECLAS, ADORNOS).foco?.seVe;
    };
    expect(conFoco(`<h2 data-foco tabindex="-1" data-en="0,0,1,1">Tu sorteo</h2>`)).toBe(true);
    expect(conFoco(`<h2 data-foco tabindex="-1" style="display: none">Tu sorteo</h2>`)).not.toBe(true);
    expect(conFoco(`<button data-foco data-en="0,0,1,1">Sortear</button>`)).toBe(false);
  });

  it("un nombre largo que se acorta a propósito llega hasta su caja", () => {
    const corto = (en: string): string => `<span style="overflow-x: hidden; overflow-y: hidden; text-overflow: ellipsis" data-en="${en}" data-letra="20,300,700,24">Guadalupe Villarroel Santa Cruz</span>`;
    expect(medir(corto("20,300,200,24")).salidos).toEqual([]);
    expect(medir(corto("20,300,380,24")).salidos).toEqual(["Guadalupe Villarroel Santa Cruz"]);
  });
});

describe("lo que los auditores del mundo no se saltean", () => {
  const leer = (f: string): string => readFileSync(`scripts/${f}`, "utf8");
  it("con dos premios, verlos juntos es obligatorio, y los anchos de celular miran todas las pantallas", () => {
    const flujo = leer("lib/flujo-mundo.mjs"), anchos = flujo.slice(flujo.indexOf("async function anchosDeCelular"), flujo.indexOf("async function sinSello"));
    expect(flujo).toMatch(/"quien ganó el último", \{ dice: DICE\.todos/);
    expect(flujo).not.toMatch(/if \(dos\.principales/);
    for (const donde of ["vacía", "con premios", "sellada y esperando", "número listo", "de vuelta, falta uno", "quien ganó el último", "todo entregado"]) expect(anchos, donde).toContain(`"${donde}"`);
    expect(anchos).toContain("conLaCinta(page, ctx)");
  });

  it("el medidor de palabras cuenta como falla la pantalla del mundo que no pudo abrir", () => {
    const mundo = leer("audit-palabras-a-la-vista.mjs").split("async function medirElMundo")[1]?.split("async function medirMomentos")[0] ?? "";
    expect(mundo).toMatch(/const falta = [^}]*fallas\+\+;[^}]*omitidas\.push/);
    expect(mundo.match(/omitidas\.push/g)).toHaveLength(1);
  });
});
