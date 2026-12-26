// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { T } from "./i18n";
import { TEXTOS_DE_LA_NOCHE } from "./noche-textos";
import { conLaNocheApagada, nocheALaVista, sinLaNoche, textosConLaNoche } from "./noche-bandera";

/**
 * La noche completa a la vista está prendida para todos, y `?noche=0` la apaga. Apagada, todo queda como antes de la noche:
 * los enlaces que se arman, lo que pide y pinta la página del evento, lo que hace Comprobar y los textos. Los enlaces de
 * Verificarlo de la página del evento, con la noche o sin ella, se prueban en `evento-verificar.test.ts`: arman
 * comprobantes, y eso pide el entorno de Node.
 */

const BASE = "https://tinkazo.app";
/** Una fuente del código con los saltos de línea de Linux: en la copia de Windows los archivos llegan con \r\n. */
const fuente = (f: string): string => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

afterEach(() => {
  history.replaceState(null, "", "/");
  document.body.innerHTML = "";
});

describe("la bandera", () => {
  it("está prendida para todos, y solo `?noche=0` la apaga", () => {
    for (const si of ["", "?noche=1", "?lang=en&noche=1&theme=dark", "?noche=si", "?noche=", "?noche", "?noches=0", "?NOCHE=0", "?lang=en", "?noche=1&noche=0"]) {
      expect(nocheALaVista(si), si).toBe(true);
    }
    for (const no of ["?noche=0", "?lang=en&noche=0&theme=dark", "?noche=%30"]) expect(nocheALaVista(no), no).toBe(false);
  });

  it("sin argumento, la lee de la dirección de la página", () => {
    history.replaceState(null, "", "/evento.html#zABC");
    expect(nocheALaVista()).toBe(true);
    history.replaceState(null, "", "/evento.html?noche=0#zABC");
    expect(nocheALaVista()).toBe(false);
  });

  it("un enlace con la noche apagada lo dice antes del fragmento, una sola vez", () => {
    expect(conLaNocheApagada(`${BASE}/verificar.html#zABC`)).toBe(`${BASE}/verificar.html?noche=0#zABC`);
    expect(conLaNocheApagada(`${BASE}/verificar.html?modo=turnos#zABC`)).toBe(`${BASE}/verificar.html?modo=turnos&noche=0#zABC`);
    expect(conLaNocheApagada(`${BASE}/evento.html`)).toBe(`${BASE}/evento.html?noche=0`);
    const una = conLaNocheApagada(`${BASE}/verificar.html#zABC`);
    expect(conLaNocheApagada(una)).toBe(una);
  });

  it("sinLaNoche: lo que se manda a otra persona va sin el parámetro, y un enlace que no lo trae queda igual letra por letra", () => {
    expect(sinLaNoche(`${BASE}/evento.html?noche=0#zABC`)).toBe(`${BASE}/evento.html#zABC`);
    expect(sinLaNoche(`${BASE}/evento.html?lang=en&noche=0&theme=dark#zABC`)).toBe(`${BASE}/evento.html?lang=en&theme=dark#zABC`);
    expect(sinLaNoche(conLaNocheApagada(`${BASE}/evento.html#zABC`))).toBe(`${BASE}/evento.html#zABC`);
    // Sin el parámetro no se vuelve a armar nada: ni un signo cambia, tampoco lo que el navegador escribiría de otra forma.
    for (const igual of [`${BASE}/evento.html#zABC`, `${BASE}/evento.html?a=1%20b&c#zA?noche=0`, `${BASE}/evento.html`]) expect(sinLaNoche(igual)).toBe(igual);
  });

  it("sinLaNoche: lo saca valga lo que valga, y deja los demás parámetros como estaban escritos", () => {
    for (const trae of ["?noche=1", "?noche=true", "?noche", "?noche=0&noche=0"]) expect(sinLaNoche(`${BASE}/evento.html${trae}#zABC`), trae).toBe(`${BASE}/evento.html#zABC`);
    expect(sinLaNoche(`${BASE}/evento.html?a=1%20b&noche=0&c#zABC`)).toBe(`${BASE}/evento.html?a=1%20b&c#zABC`);
    expect(sinLaNoche(`${BASE}/evento.html?x=%2F&noche=%30`)).toBe(`${BASE}/evento.html?x=%2F`);
  });
});

describe("los textos que prometen la noche", () => {
  // Los textos de siempre, tal como están en main.
  const ES_N1 =
    "Quien organiza podría sellar la misma lista varias veces y publicar solo el resultado que le conviene. Por eso los sellos son públicos: " +
    "la página de verificación muestra los de esa cuenta y marca los que repiten la misma lista. " +
    "Eso no lo impide del todo: se ve, pero no se evita.";
  const EN_N1 =
    "Whoever runs a draw could seal the same list several times and publish only the result that suits them. That's why seals are public: " +
    "the verification page shows that account's seals and flags the ones that repeat the same list. " +
    "It doesn't fully prevent it: it makes it visible, but doesn't stop it.";
  const ES_WHY =
    "Un organizador podría sellar la misma lista varias veces y publicar solo el resultado que le conviene. " +
    "Todos los sellos son públicos, así que acá están los suyos, todos los que siguen en la cadena. " +
    "Ninguno repite la lista de este sorteo ni su cantidad de gente.";
  const EN_WHY =
    "An organizer could seal the same list several times and publish only the result that suits them. Every seal is public, so here are all of " +
    "theirs that are still on chain. None of them repeats this draw's list or its head count.";

  it("con la noche apagada dicen lo de siempre, en los dos idiomas", () => {
    expect(T.es.verifN1).toBe(ES_N1);
    expect(T.en.verifN1).toBe(EN_N1);
    expect(T.es.vSealsWhy).toBe(ES_WHY);
    expect(T.en.vSealsWhy).toBe(EN_WHY);
  });

  it("lo que promete la noche va en sus propias claves, en los dos idiomas y con las reglas de escritura", () => {
    for (const l of ["es", "en"] as const) {
      for (const k of ["verifN1Noche", "vSealsWhyNoche"]) {
        // En su propio archivo: la herramienta no los tiene en su diccionario (`i18n.ts`), bajan con el código de la noche.
        expect(T[l][k], `${l}.${k}`).toBeUndefined();
        const v = TEXTOS_DE_LA_NOCHE[l][k];
        expect(typeof v, `${l}.${k}`).toBe("string");
        const s = v as string;
        expect(s, `${l}.${k}`).toMatch(l === "es" ? /en las 12 horas de antes o de después/ : /in the 12 hours before or after/);
        expect(s, `${l}.${k}`).not.toMatch(/[;«»·—→]/);
        // eslint-disable-next-line no-control-regex
        if (l === "en") expect(s, `${l}.${k}`).toMatch(/^[\x20-\x7e]*$/);
      }
    }
  });

  it("el HTML de las páginas trae el texto de siempre", () => {
    expect(readFileSync("sorteo-verificable.html", "utf8")).toContain(`<li data-i="verifN1">${ES_N1}</li>`);
    // El del comprobante nace vacío: dice que ninguno repite la lista, y eso se sabe recién después de mirar.
    expect(readFileSync("verificar.html", "utf8")).toContain('<p class="note" id="v-seals-why"></p>');
  });

  it("en Sorteo verificable, con la bandera el texto pasa al de la noche, también al cambiar de idioma, y sin ella no", () => {
    const texto = (k: string): string => String(TEXTOS_DE_LA_NOCHE.es[k] ?? T.es[k]);
    const claves = new Map([["verifN1", "verifN1Noche"]]);
    const pintar = (): void => {
      document.body.innerHTML = `<ul><li data-i="verifN1">${ES_N1}</li><li data-i="verifN2">otro</li></ul>`;
    };
    pintar();
    textosConLaNoche(document, claves, texto, false);
    expect(document.querySelector<HTMLElement>("li")?.dataset.i).toBe("verifN1");
    expect(document.querySelector("li")?.textContent).toBe(ES_N1);
    // La bandera de la dirección: el cambio de idioma pinta lo que diga data-i, que ya es la clave de la noche.
    history.replaceState(null, "", "/sorteo-verificable.html");
    textosConLaNoche(document, claves, texto);
    const [n1, n2] = [...document.querySelectorAll<HTMLElement>("li")];
    expect(n1?.dataset.i).toBe("verifN1Noche");
    expect(n1?.textContent).toBe(TEXTOS_DE_LA_NOCHE.es.verifN1Noche);
    expect(n2?.dataset.i).toBe("verifN2");
    expect(n2?.textContent).toBe("otro");
  });

  it("Sorteo verificable carga su propia entrada, que baja el texto de la noche solo con la bandera, sin tocar lo que carga el celular", () => {
    expect(readFileSync("sorteo-verificable.html", "utf8")).toContain('<script type="module" src="/src/sorteo-verificable.ts"></script>');
    const entrada = fuente("src/sorteo-verificable.ts");
    expect(entrada).toContain('import "./pagina";');
    // El texto de la noche no va en la página: baja con import(), y solo si la bandera está prendida.
    expect(entrada).toContain('nocheALaVista()\n  ? import("./noche-textos")');
    // `pagina.ts` también lo carga la página del celular de quien se anota, que tiene tope de peso.
    expect(readFileSync("src/pagina.ts", "utf8")).not.toContain("noche");
  });

  it("Comprobar usa el texto de la noche solo con la bandera, escrito entero para que llegue a la página", () => {
    expect(fuente("src/verify.ts")).toContain('const porQue = laNoche ? "vSealsWhyNoche" : "vSealsWhy";');
  });
});

describe("las páginas del evento y de Comprobar sin la bandera", () => {
  // Lo que hacen sin ella (no buscar la noche, no pintarla, dar el veredicto de siempre y los enlaces de siempre) se prueba
  // con las páginas abiertas de verdad en `evento-noche-pagina.test.ts`, `verify-noche-pagina.test.ts` y
  // `evento-verificar.test.ts`, con un vigía en todo pedido a la red. Acá solo, qué pide cada entrada y qué trae su página.
  it.each(["src/evento.ts", "src/verify.ts"])("%s pide el código de la noche una sola vez, con import()", (f) => {
    expect(fuente(f).match(/import\("\.\/noche-pagina"\)/g)).toHaveLength(1);
  });

  it("las páginas traen escondido el lugar donde se pinta la noche", () => {
    expect(readFileSync("evento.html", "utf8")).toContain('<div id="ev-noche" role="status" aria-live="polite" hidden></div>');
    expect(readFileSync("verificar.html", "utf8")).toContain('<div id="v-noche" role="status" aria-live="polite" hidden></div>');
  });
});
