import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * La marca del modo en la cabecera. Sin modo Oficial es un `span.netbadge` y se esconde donde no entra
 * (celular y la fila de una línea entre 1101 y 1439 px). Con modo Oficial, `src/ui/wallet-ui.ts` la crea como
 * `button.netbadge` y tiene que verse en todos los anchos: confundir Prueba con Oficial es lo peor que puede pasar.
 */

interface Regla {
  medias: string[];
  selector: string;
  cuerpo: string;
}

/** Las reglas del archivo con las `@media` que las envuelven, sin comentarios. */
function reglas(css: string): Regla[] {
  const limpio = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const salida: Regla[] = [];
  const pila: string[] = [];
  let desde = 0;
  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i];
    if (c === "{") {
      // Lo que viene antes de un `;` suelto (un `@import`, por ejemplo) no es parte de la cabeza.
      const cabeza = (limpio.slice(desde, i).split(";").pop() ?? "").trim();
      if (cabeza.startsWith("@")) {
        pila.push(cabeza);
        desde = i + 1;
      } else {
        const fin = limpio.indexOf("}", i);
        salida.push({ medias: pila.filter((p) => p.startsWith("@media")), selector: cabeza, cuerpo: limpio.slice(i + 1, fin) });
        i = fin;
        desde = fin + 1;
      }
    } else if (c === "}") {
      pila.pop();
      desde = i + 1;
    }
  }
  return salida;
}

const normal = (s: string) => s.replace(/\s+/g, " ").trim();
const esconde = (cuerpo: string) => /display\s*:\s*none/.test(cuerpo);
const MEDIA_ESCONDE = "@media (max-width: 760px), (min-width: 1101px) and (max-width: 1439.98px)";

describe("la marca del modo en la cabecera", () => {
  const todas = reglas(readFileSync(new URL("./styles.css", import.meta.url), "utf8"));

  it("en celular y de 1101 a 1439 px se esconde solo la marca de siempre, que es un span", () => {
    const enLaMedia = todas.filter((r) => r.medias.some((m) => normal(m) === MEDIA_ESCONDE));
    expect(enLaMedia.length).toBeGreaterThan(0);
    const escondidas = enLaMedia.filter((r) => esconde(r.cuerpo)).flatMap((r) => r.selector.split(",").map(normal));
    expect(escondidas).toContain(".auth span.netbadge:not(.bad)");
    expect(escondidas).not.toContain(".auth .netbadge:not(.bad)");
  });

  it("ninguna regla esconde un button.netbadge que no sea el de la otra red", () => {
    const culpables = todas
      .filter((r) => esconde(r.cuerpo))
      .flatMap((r) => r.selector.split(",").map(normal))
      .filter((sel) => {
        const ultimo = sel.split(/[\s>+~]+/).pop() ?? "";
        if (!/\.netbadge(?![\w-])/.test(ultimo)) return false;
        if (/(?:^|[^:])\.bad(?![\w-])/.test(ultimo.replace(/:not\([^)]*\)/g, ""))) return false;
        // Alcanza a un botón si no exige otro elemento (span, a, div…) que no sea button.
        const elemento = /^([a-z][a-z0-9-]*)/i.exec(ultimo)?.[1];
        return elemento === undefined || elemento === "button";
      });
    expect(culpables).toEqual([]);
  });

  const enMedia = (media: string, selector: string) =>
    todas.filter((r) => r.medias.some((m) => normal(m) === media) && r.selector.split(",").map(normal).includes(selector));

  it("en 460 px o menos el botón de la marca tiene su versión compacta, sin bajar del piso de 14 px de letra", () => {
    const compacta = enMedia("@media (max-width: 460px)", "header .auth button.netbadge")[0];
    expect(compacta).toBeDefined();
    const cuerpo = normal(compacta!.cuerpo);
    const letra = /font-size:\s*([\d.]+)px/.exec(cuerpo);
    expect(letra).not.toBeNull();
    // docs/ux.md: 14 px en todo texto, también a 320 px, y las mayúsculas no cuentan doble.
    expect(Number(letra![1])).toBeGreaterThanOrEqual(14);
    expect(cuerpo).toMatch(/padding:\s*0 4px/);
    expect(esconde(cuerpo)).toBe(false);
    // Con el botón, la cuenta se arrima: la fila del logo es la que no se puede partir.
    expect(enMedia("@media (max-width: 460px)", "header .auth:has(> button.netbadge)").map((r) => normal(r.cuerpo))).toContain("gap: 4px;");
  });

  // Medido con scripts/medir-cabecera-oficial.mjs sobre el build del ensayo: sin estas reglas, con el botón la cuenta caía a
  // una segunda fila entre 320 y 374 px y entre 461 y 560 px. La medida de verdad es la del navegador; esto cuida que no se borren.
  it("con el botón, la fila del logo se angosta: la cuenta en su cara, sin borde repetido y la llama sola debajo de 360 px", () => {
    const cuerpos = (media: string, selector: string) => enMedia(media, selector).map((r) => normal(r.cuerpo)).join(" ");
    expect(esconde(cuerpos("@media (min-width: 461px) and (max-width: 700px)", "header .auth:has(> button.netbadge) .cuenta-chip.dentro .cc-txt"))).toBe(true);
    expect(cuerpos("@media (min-width: 461px) and (max-width: 700px)", "header .auth:has(> button.netbadge) .cuenta-chip.fuera .cc-t")).toMatch(/clip: rect\(0 0 0 0\)/);
    expect(cuerpos(MEDIA_ESCONDE, "header .auth:has(> button.netbadge:not(.bad)) .netbadge + .hello")).toMatch(/border-left: 2px solid/);
    expect(esconde(cuerpos("@media (max-width: 359px)", "header .bar:has(button.netbadge) .wm-text"))).toBe(true);
    // El logo sin la palabra se sigue llamando Tinkazo para el lector de pantalla.
    expect(readFileSync(new URL("../index.html", import.meta.url), "utf8")).toMatch(/<a class="wordmark" href="\/" aria-label="Tinkazo">/);
  });

  // El idioma en el celular (issue 265): por debajo de 700 px, un solo botón, el del otro idioma, con un globo, en todas las
  // páginas y con o sin el botón del modo. Antes se escondía el elegido solo con el botón del modo, y la portada y las demás
  // páginas no se veían iguales; después, un ::after invisible del botón EN se montaba sobre el borde del botón del modo.
  it("en el celular el idioma es un solo botón con su globo, igual en todas las páginas y sin nada encima del botón del modo", () => {
    const MEDIA_CELULAR = "@media (max-width: 699.98px)";
    // Un selector que alcanza al idioma de la cabecera: el nav .langs entero, sus botones o #l-es y #l-en, escrito como sea
    // (también nav.langs, pegado). El panel de la cuenta tiene su propio par, .acct-langs, que no entra: ahí el punto no va
    // pegado a langs.
    const delIdioma = (sel: string) => /\.langs(?![\w-])|#l-(?:es|en)(?![\w-])/.test(sel);
    expect(["nav.langs button.on", "header .langs", "header .langs::after", "#l-en::after", ".langs > button"].every(delIdioma)).toBe(true);
    expect([".acct-langs button.on", ".acct-langs", ".langs-algo button", "#l-esto"].some(delIdioma)).toBe(false);
    // Todas las hojas de src/, no solo styles.css: la de la campaña, la de equipos, la de la marca…
    const carpeta = fileURLToPath(new URL("./", import.meta.url));
    const hojas = readdirSync(carpeta, { recursive: true })
      .map(String)
      .filter((f) => f.endsWith(".css"))
      .map((f) => f.replace(/\\/g, "/"));
    expect(hojas).toContain("styles.css");
    expect(hojas).toContain("campana/vista-previa.css");
    const deTodas = hojas.flatMap((archivo) => reglas(readFileSync(new URL(`./${archivo}`, import.meta.url), "utf8")).map((r) => ({ ...r, archivo })));
    const reglasDelIdioma = deTodas.filter((r) => r.selector.split(",").map(normal).some(delIdioma));
    expect(reglasDelIdioma.length).toBeGreaterThan(0);
    // Por debajo de 700 px se esconde el elegido, sin preguntar por el botón del modo.
    expect(esconde(enMedia(MEDIA_CELULAR, "header .langs button.on").map((r) => r.cuerpo).join(" "))).toBe(true);
    // Y es lo único que esconde algo del idioma: ni el nav entero, ni por id, ni con :not(.on), ni con visibility, clip u
    // opacidad. La otra excepción es la vista previa de una campaña, que muestra la página de la gente sin su idioma.
    const ocultan = (cuerpo: string) => esconde(cuerpo) || /visibility\s*:\s*hidden|\bclip\s*:|opacity\s*:\s*0(?![.\d])/.test(cuerpo);
    const escondidos = reglasDelIdioma
      .filter((r) => ocultan(r.cuerpo))
      .flatMap((r) => r.selector.split(",").map(normal).filter(delIdioma).map((sel) => normal(`${r.archivo}: ${r.medias.join(" ")} ${sel}`)));
    // La tercera es la herramienta por momentos (detrás de su bandera, #626): ahí el idioma pasa al menú Más, en un renglón.
    expect(escondidos.sort()).toEqual([
      `campana/vista-previa.css: body.cmp-vista .langs`,
      `ficha.css: body[data-ficha="momentos"][data-vista="app"][data-tab="nuevo"] header .langs`,
      `styles.css: ${MEDIA_CELULAR} header .langs button.on`,
    ]);
    // Ninguna regla del idioma depende del botón del modo: la cabecera se ve igual en todas las páginas.
    const selectoresDelIdioma = reglasDelIdioma.flatMap((r) => r.selector.split(",").map(normal).filter(delIdioma));
    expect(selectoresDelIdioma.filter((sel) => sel.includes("netbadge"))).toEqual([]);
    // El globo va dentro del botón, al lado de las letras, con el color del texto y en las dos sintaxis de la máscara.
    const globo = normal(enMedia(MEDIA_CELULAR, "header .langs button::before").map((r) => r.cuerpo).join(" "));
    expect(globo).toMatch(/content:\s*""/);
    expect(globo).toMatch(/background:\s*currentColor/);
    expect(globo).toMatch(/-webkit-mask:\s*var\(--globo\)/);
    expect(globo).toMatch(/(?:^|[;\s])mask:\s*var\(--globo\)/);
    expect(globo).toMatch(/--globo:\s*url\("data:image\/svg\+xml,[^"]*circle/);
    // Con los colores forzados del sistema el globo toma el color del texto de los botones.
    expect(normal(enMedia(`${MEDIA_CELULAR} and (forced-colors: active)`, "header .langs button::before").map((r) => r.cuerpo).join(" "))).toMatch(/background:\s*ButtonText/);
    // Nada invisible encima de otro control: el blanco de toque lo da el botón mismo, sin ::after, sin posición absoluta y
    // sin medidas negativas que lo saquen de su caja.
    expect(selectoresDelIdioma.filter((sel) => /::?after\b/.test(sel))).toEqual([]);
    for (const r of reglasDelIdioma) expect(normal(r.cuerpo), r.selector).not.toMatch(/position:\s*absolute|:\s*-\d/);
    // El blanco de toque: 44 px de ancho como mínimo en el celular y 48 de alto en las pantallas táctiles.
    expect(enMedia("@media (max-width: 460px)", ".langs button").map((r) => normal(r.cuerpo)).join(" ")).toMatch(/min-width:\s*44px/);
    expect(
      todas.some((r) => r.medias.some((m) => normal(m) === "@media (pointer: coarse), (max-width: 760px)") && r.selector.split(",").map(normal).includes(".langs button") && /min-height:\s*48px/.test(r.cuerpo)),
    ).toBe(true);
  });

  it("el lector de pantalla oye la palabra que se ve: el botón no pisa su nombre con la pista", () => {
    const ui = readFileSync(new URL("./ui/wallet-ui.ts", import.meta.url), "utf8");
    const desde = ui.indexOf('const net = document.createElement("button")');
    expect(desde).toBeGreaterThan(0);
    const bloque = ui.slice(desde, ui.indexOf("box.appendChild(net)", desde));
    expect(bloque).toContain("net.textContent = t(modeNameKey(network.name))");
    expect(bloque).not.toMatch(/setAttribute\(\s*["']aria-label["']/);
  });

  it("el botón de la marca es un blanco de toque de 44 px, y de 48 en las pantallas táctiles", () => {
    const fuera = todas.filter((r) => r.medias.length === 0 && r.selector.split(",").map(normal).includes("button.netbadge"));
    expect(fuera.some((r) => /min-height:\s*44px/.test(r.cuerpo))).toBe(true);
    const tactil = enMedia("@media (pointer: coarse), (max-width: 760px)", "button.netbadge");
    expect(tactil.some((r) => /min-height:\s*48px/.test(r.cuerpo))).toBe(true);
    // Ninguna regla que alcance al botón le baja el alto, salvo la que lo saca de la vista con la otra red.
    const bajan = todas
      .filter((r) => /min-height:\s*(?:0|[1-3]?\d)px|min-height:\s*0\b|(?:^|[;\s])height:/.test(r.cuerpo))
      .flatMap((r) => r.selector.split(",").map(normal))
      .filter((sel) => /\.netbadge(?![\w-])/.test(sel.split(/[\s>+~]+/).pop() ?? "") && !/\.bad\b/.test(sel));
    expect(bajan).toEqual([]);
  });
});
