// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { T } from "./i18n";
import { TEXTOS_DE_LA_NOCHE } from "./noche-textos";
import { conLaNoche, nocheALaVista, sinLaNoche, textosConLaNoche } from "./noche-bandera";

/**
 * La noche completa a la vista va detrás de `?noche=1` hasta que se prenda para todos. Sin la bandera, todo queda como
 * antes de la noche: los enlaces que se arman, lo que pide y pinta la página del evento, lo que hace Comprobar y los
 * textos. Con ella, lo de la noche. Los enlaces de Verificarlo de la página del evento, con la noche o sin ella, se
 * prueban en `evento-verificar.test.ts`: arman comprobantes, y eso pide el entorno de Node.
 */

const BASE = "https://tinkazo.app";
/** Una fuente del código con los saltos de línea de Linux: en la copia de Windows los archivos llegan con \r\n. */
const fuente = (f: string): string => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

afterEach(() => {
  history.replaceState(null, "", "/");
  document.body.innerHTML = "";
});

describe("la bandera", () => {
  it("solo `?noche=1` la prende: sin el parámetro o con otro valor queda apagada", () => {
    expect(nocheALaVista("")).toBe(false);
    expect(nocheALaVista("?noche=1")).toBe(true);
    expect(nocheALaVista("?lang=en&noche=1&theme=dark")).toBe(true);
    for (const otro of ["?noche=0", "?noche=si", "?noche=", "?noche", "?noches=1", "?NOCHE=1", "?lang=en"]) {
      expect(nocheALaVista(otro), otro).toBe(false);
    }
  });

  it("sin argumento, la lee de la dirección de la página", () => {
    history.replaceState(null, "", "/evento.html?noche=1#zABC");
    expect(nocheALaVista()).toBe(true);
    history.replaceState(null, "", "/evento.html#zABC");
    expect(nocheALaVista()).toBe(false);
  });

  it("un enlace con la bandera la lleva antes del fragmento, una sola vez", () => {
    expect(conLaNoche(`${BASE}/verificar.html#zABC`)).toBe(`${BASE}/verificar.html?noche=1#zABC`);
    expect(conLaNoche(`${BASE}/verificar.html?modo=turnos#zABC`)).toBe(`${BASE}/verificar.html?modo=turnos&noche=1#zABC`);
    expect(conLaNoche(`${BASE}/evento.html`)).toBe(`${BASE}/evento.html?noche=1`);
    const una = conLaNoche(`${BASE}/verificar.html#zABC`);
    expect(conLaNoche(una)).toBe(una);
  });

  it("sinLaNoche: saca solo la bandera, y un enlace que no la tiene queda igual letra por letra", () => {
    expect(sinLaNoche(`${BASE}/evento.html?noche=1#zABC`)).toBe(`${BASE}/evento.html#zABC`);
    expect(sinLaNoche(`${BASE}/evento.html?lang=en&noche=1&theme=dark#zABC`)).toBe(`${BASE}/evento.html?lang=en&theme=dark#zABC`);
    expect(sinLaNoche(conLaNoche(`${BASE}/evento.html#zABC`))).toBe(`${BASE}/evento.html#zABC`);
    // Sin la bandera no se vuelve a armar nada: ni un signo cambia, tampoco lo que el navegador escribiría de otra forma.
    for (const igual of [`${BASE}/evento.html#zABC`, `${BASE}/evento.html?a=1%20b&c#zA?noche=1`, `${BASE}/evento.html`]) expect(sinLaNoche(igual)).toBe(igual);
  });

  it("sinLaNoche: con la bandera apagada por otro valor no toca nada, y con ella deja los demás parámetros como estaban escritos", () => {
    for (const apagada of ["?noche=0", "?noche=true", "?noche", "?lang=en&noche=&a=1%20b"]) {
      const enlace = `${BASE}/evento.html${apagada}#zABC`;
      expect(sinLaNoche(enlace), apagada).toBe(enlace);
    }
    expect(sinLaNoche(`${BASE}/evento.html?a=1%20b&noche=1&c#zABC`)).toBe(`${BASE}/evento.html?a=1%20b&c#zABC`);
    expect(sinLaNoche(`${BASE}/evento.html?x=%2F&noche=%31`)).toBe(`${BASE}/evento.html?x=%2F`);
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

  it("sin la bandera dicen lo de siempre, en los dos idiomas", () => {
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
        expect(s, `${l}.${k}`).toMatch(l === "es" ? /esa noche/ : /that night/);
        expect(s, `${l}.${k}`).not.toMatch(/[;«»·—→]/);
        // eslint-disable-next-line no-control-regex
        if (l === "en") expect(s, `${l}.${k}`).toMatch(/^[\x20-\x7e]*$/);
      }
    }
  });

  it("el HTML de las páginas trae el texto de siempre", () => {
    expect(readFileSync("sorteo-verificable.html", "utf8")).toContain(`<li data-i="verifN1">${ES_N1}</li>`);
    expect(readFileSync("verificar.html", "utf8")).toContain(`<p class="note" id="v-seals-why">${ES_WHY}</p>`);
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
    history.replaceState(null, "", "/sorteo-verificable.html?noche=1");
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

describe("la página del evento sin la bandera", () => {
  const evento = fuente("src/evento.ts");
  const inicioMain = evento.indexOf("async function main()");
  const main = evento.slice(inicioMain);
  const sale = main.indexOf("const N = laNoche;\n  if (!N) {\n    revisando = false;\n    pintar();\n    return;\n  }");

  it("lee la bandera de la dirección y solo con ella baja el código de la noche, antes de pintar nada", () => {
    expect(evento).toContain("const conNoche = nocheALaVista();");
    const baja = main.indexOf('if (conNoche) laNoche = await import("./noche-pagina")');
    expect(baja).toBeGreaterThan(-1);
    expect(baja).toBeLessThan(main.indexOf("pintar();"));
    // Ese es el único lugar que lo pide.
    expect(evento.match(/import\("\.\/noche-pagina"\)/g)).toHaveLength(1);
  });

  it("sin el código de la noche da el veredicto como siempre y no busca la noche", () => {
    expect(sale).toBeGreaterThan(-1);
    // Lo único que lee la noche de la red es buscarLaNoche, y solo se le pasa a laNocheDespues después de esa salida.
    expect(evento.match(/buscarLaNoche\(/g)).toHaveLength(2);
    expect(main.indexOf("buscar: () => buscarLaNoche(N)")).toBeGreaterThan(sale);
    // La tanda de cada sorteo sale de calcularTandas, que se llama una sola vez, también después de esa salida.
    expect(evento.match(/calcularTandas\(N\);/g)).toHaveLength(1);
    expect(main.indexOf("calcularTandas(N);")).toBeGreaterThan(sale);
  });

  it("sin la bandera no pinta Esa noche y el nombre del evento va como lo escribieron", () => {
    const pintar = evento.slice(evento.indexOf("function pintarNoche()"));
    const sinNoche = "const N = laNoche;\n  if (!N) return;";
    expect(pintar.indexOf(sinNoche)).toBeGreaterThan(-1);
    expect(pintar.indexOf(sinNoche)).toBeLessThan(pintar.indexOf('document.getElementById("ev-noche")'));
    expect(evento).toContain("const nombre = laNoche ? laNoche.limpiarNombreDelEvento(evento.titulo) : evento.titulo.trim();");
    expect(readFileSync("evento.html", "utf8")).toContain('<div id="ev-noche" role="status" aria-live="polite" hidden></div>');
  });

  it("los enlaces de Verificarlo salen de enlacesParaVerificar, con la noche solo si se bajó", () => {
    expect(main).toContain("await enlacesParaVerificar(entran, laNoche !== null);");
  });
});

describe("Comprobar sin la bandera", () => {
  const verify = fuente("src/verify.ts");
  /** El cuerpo de una función de `verify.ts`, hasta su llave de cierre. */
  const cuerpo = (firma: string): string => {
    const i = verify.indexOf(firma);
    return i < 0 ? "" : verify.slice(i, verify.indexOf("\n}\n", i));
  };

  it("lee la bandera de la dirección y, sin ella, no baja la noche, no la lee, no la pinta ni dice qué tanda es", () => {
    expect(verify).toContain("const conNoche = nocheALaVista();");
    // El código de la noche baja solo con la bandera, y ese es el único lugar que lo pide.
    expect(verify).toContain('const cargaDeLaNoche: Promise<LaNoche | null> | null = conNoche\n  ? import("./noche-pagina")');
    expect(verify.match(/import\("\.\/noche-pagina"\)/g)).toHaveLength(1);
    const primeras: Record<string, string> = {
      "async function cargarNoche(": "const N = cargaDeLaNoche ? await cargaDeLaNoche : null;",
      "function nocheSinMirar(): void {": "if (!cargaDeLaNoche) return;",
      "function pintarNoche(): void {": "const N = laNoche;",
    };
    for (const [firma, primeraEsperada] of Object.entries(primeras)) {
      const f = cuerpo(firma);
      // Lo primero que hace, antes de leer o de escribir nada.
      const primera = f.split("\n").find((l, i) => i > 0 && l.trim() !== "");
      expect(primera?.trim(), firma).toBe(primeraEsperada);
    }
    expect(readFileSync("verificar.html", "utf8")).toContain('<div id="v-noche" role="status" aria-live="polite" hidden></div>');
  });

  it("el veredicto no depende de la noche: las tandas hermanas solo deciden si se lee la noche", () => {
    const contar = cuerpo("function contar(proof: Proof, r: Revision): void {");
    expect(contar.length).toBeGreaterThan(500);
    const nombranLaNoche = contar.split("\n").filter((l) => /noche/i.test(l) && !l.trim().startsWith("//"));
    expect(nombranLaNoche.map((l) => l.trim())).toEqual(["if (atestiguado && delHistorial && proof.noche) void cargarNoche(proof, r, null);"]);
    expect(cuerpo("function verdict(")).not.toMatch(/\b(noche|tanda)/i);
  });
});
