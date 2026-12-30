// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { JUEGOS } from "./paginas/portada";
import { TEXTOS_COSTOS } from "../costos-textos";
import { TEXTOS_DE_LOS_TERMINOS } from "../confirmado/textos-terminos";
import { origenDe } from "../contar";
import { T } from "../i18n";
import { paginaNueva, PAGINAS } from "./en-el-build";
import { juegoPedido } from "./juego-pedido";
import type { Entorno } from "./prendido";
import { sinFlecha, TEXTOS_SITIO } from "./textos";

/**
 * Las páginas que quedaban con la cara de antes. Lo que más importa: que ninguna pierda una palabra de las de hoy sin que se note, que
 * lo que hay que tocar esté primero, y que lo que su código busca siga en su lugar.
 */
const ENV: Entorno = { VITE_SITIO_NUEVO: "1" };
const es: Record<string, unknown> = { ...T.es, ...TEXTOS_COSTOS.es, ...TEXTOS_DE_LOS_TERMINOS.es, ...TEXTOS_SITIO.es }, en: Record<string, unknown> = { ...T.en, ...TEXTOS_COSTOS.en, ...TEXTOS_DE_LOS_TERMINOS.en, ...TEXTOS_SITIO.en };
const deHoy = (archivo: string): string => readFileSync(resolve(archivo === "404.html" ? "public/404.html" : archivo), "utf8");
const leer = (html: string): Document => new DOMParser().parseFromString(html, "text/html");
const nueva = (archivo: string): Document => {
  const html = paginaNueva(archivo, deHoy(archivo), ENV, es);
  if (html === null) throw new Error(`${archivo} no tiene su cara nueva`);
  return leer(html);
};
const claveDe = (x: Element): string => x.getAttribute("data-i") ?? x.getAttribute("data-i-html") ?? "";
const claves = (d: ParentNode): string[] => [...d.querySelectorAll("[data-i], [data-i-html]")].map(claveDe);
const llano = (v: string): string => sinFlecha(v.replace(/\s+/g, " ").trim());

const PUERTAS = ["sorteo-para-eventos.html", "sorteo-en-clase.html", "sorteo-para-meetup.html", "ruleta-de-nombres.html", "sorteo-verificable.html"];

it.each(["anterior", "nueva"])("la tarjeta de exposiciones abre Turnos en la cara %s", (cara) => {
  const archivo = "sorteo-en-clase.html";
  const d = cara === "nueva" ? nueva(archivo) : leer(deHoy(archivo));
  const enlace = d.querySelector('[data-i="claseU1T"]')?.closest("a");
  expect(enlace?.getAttribute("href")).toBe("/?modo=turnos&o=aula#sortear");
  expect(enlace?.querySelector('[data-i="claseU1B"]')).toBeTruthy();
  expect(enlace?.tabIndex).toBe(0);
  expect(d.querySelectorAll('a[href*="modo=turnos"]')).toHaveLength(1);
  // Que se toca se nota por la tarjeta, sin sumar ningún signo: es una tecla, con su canto, y se hunde al apretar.
  const hoja = document.createElement("style");
  hoja.textContent = readFileSync(resolve(cara === "nueva" ? "src/sitio/puertas.css" : "src/styles.css"), "utf8");
  document.head.replaceChildren(hoja);
  const suyas = [...(hoja.sheet as CSSStyleSheet).cssRules].filter((r): r is CSSStyleRule => r instanceof CSSStyleRule && r.selectorText.includes("ir-a-turnos"));
  expect(suyas.length).toBeGreaterThan(0);
  expect(suyas.filter((r) => r.style.getPropertyValue("content"))).toEqual([]);
  const de = (estado: string): CSSStyleDeclaration | undefined => suyas.find((r) => r.selectorText.includes(estado) && r.style.getPropertyValue("box-shadow"))?.style;
  expect(new Set([de(":hover"), de(":active")].map((s) => s?.getPropertyValue("box-shadow"))).size).toBe(2);
  for (const estado of [":hover", ":focus-visible", ":active"]) expect(de(estado)?.getPropertyValue("transform"), estado).toBeTruthy();
  // En las dos caras es una tarjeta como sus vecinas, no un botón.
  expect(enlace?.classList.contains("ghost")).toBe(false);
  if (cara === "nueva") expect(enlace?.classList.contains("s-carta")).toBe(true);
});

describe.each(PUERTAS)("%s, la puerta de quien busca", (archivo) => {
  it("dice todo lo de hoy, con las mismas palabras y en el mismo orden", () => {
    const hoy = leer(deHoy(archivo)).querySelector("main") as Element, ahora = nueva(archivo).querySelector("main") as Element;
    // Volver a sortear era un renglón al pie que llevaba a la portada: ahí va ahora el botón de sortear.
    // La foto de eventos cambió, y lo que decía de la de antes ya no se ve en la nueva.
    const esperadas = claves(hoy).filter((k) => k !== "backHome" && k !== "sorEvImgCap");
    expect(esperadas.length).toBeGreaterThan(20);
    expect(esperadas.filter((k) => !claves(ahora).includes(k))).toEqual([]);
    for (const k of esperadas) {
      const de = (raiz: Element): string => llano(raiz.querySelector(`[data-i="${k}"], [data-i-html="${k}"]`)?.textContent ?? "");
      expect(de(ahora), k).toBe(de(hoy));
    }
    const orden = (raiz: Element): string[] => [...raiz.querySelectorAll("h2[data-i], h3[data-i]")].map(claveDe).filter((k) => esperadas.includes(k));
    expect(orden(ahora)).toEqual(orden(hoy));
  });

  it("lleva a todos los lugares a los que llevaba, con sus mismas anclas", () => {
    const hoy = leer(deHoy(archivo)), ahora = nueva(archivo), destinos = (d: Document): Set<string | null> => new Set([...d.querySelectorAll("main a")].map((a) => a.getAttribute("href")));
    const sigue = destinos(ahora);
    expect([...destinos(hoy)].filter((h) => h !== "/" && h !== "/#sortear" && !sigue.has(h))).toEqual([]);
    expect([...hoy.querySelectorAll("main [id]")].map((x) => x.id).filter((id) => !ahora.getElementById(id))).toEqual([]);
  });

  it("arriba va lo que vino a buscar, su botón antes que ninguno y su juego", () => {
    const doc = nueva(archivo), entrada = doc.querySelector(".s-puerta") as Element, teclas = entrada.querySelectorAll(".s-tecla");
    expect(entrada.querySelector("h1")?.textContent).toBe(leer(deHoy(archivo)).querySelector("h1")?.textContent);
    expect(teclas).toHaveLength(1);
    // En la de comprobar, lo que se viene a hacer se hace ahí: el campo para pegar el enlace, con su botón. Sortear queda al final.
    const comprobar = archivo === "sorteo-verificable.html", tecla = comprobar ? doc.querySelector(".s-fin .s-tecla") : teclas[0];
    if (comprobar) {
      expect(entrada.querySelector("label")?.getAttribute("for")).toBe(entrada.querySelector("input")?.id);
      expect([teclas[0]?.getAttribute("type"), teclas[0]?.closest("form")?.id]).toEqual(["submit", "comprobar"]);
      expect(entrada.querySelector("form")?.compareDocumentPosition(entrada.querySelector("a") as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    } else expect(entrada.querySelector("a")).toBe(tecla);
    const foto = entrada.querySelector<HTMLImageElement>(".s-ventana img");
    expect(foto?.getAttribute("fetchpriority")).toBe("high");
    expect(foto?.alt.length).toBeGreaterThan(5);
    // El botón abre la herramienta, y si elige un juego es el de la foto y uno de los que se ofrecen.
    const adonde = new URL(tecla?.getAttribute("href") ?? "", "https://sitio.example.org"), juego = adonde.searchParams.get("juego");
    expect([adonde.pathname, adonde.hash]).toEqual(["/", "#sortear"]);
    if (juego !== null) {
      expect(JUEGOS.map(([id]) => id)).toContain(juego);
      expect(foto?.getAttribute("src")).toBe(`/mundos/${juego}.webp`);
    }
    // El de abajo hace lo mismo.
    expect(new Set([...doc.querySelectorAll("main a.s-tecla")].map((a) => a.getAttribute("href"))).size).toBe(1);
  });

  it("la foto dice lo que se ve en ella, en los dos idiomas, y no solo el nombre del juego", () => {
    const foto = nueva(archivo).querySelector<HTMLImageElement>(".s-ventana img"), k = foto?.getAttribute("data-i-alt") ?? "";
    expect(foto?.alt).toBe(es[k]);
    for (const dice of [es[k], en[k]]) expect(String(dice).split(" ").length, k).toBeGreaterThan(5);
    // Las llamas esperan la largada: ni pantalla, ni sala, ni nombres.
    if (foto?.getAttribute("src") === "/mundos/race.webp") expect(`${foto.alt} ${nueva(archivo).querySelector("figcaption")?.textContent ?? ""}`).not.toMatch(/pantalla|sala/i);
  });

  it("en el celular el fondo, que no se ve, no se baja ni le gana el turno a la foto", () => {
    const fondo = nueva(archivo).querySelector(".s-puerta > .s-atras picture") as Element, primera = fondo.querySelector("source");
    expect([primera?.getAttribute("media"), primera?.getAttribute("srcset")?.slice(0, 15)]).toEqual(["(max-width: 759px)", "data:image/gif;"]);
    expect(fondo.querySelector("img")?.hasAttribute("fetchpriority")).toBe(false);
  });

  it("su lugar en el pie queda marcado y a la vista", () => {
    const aca = nueva(archivo).querySelectorAll('.s-pie a[aria-current="page"]');
    expect([...aca].map((a) => a.getAttribute("href"))).toEqual([`/${archivo}`]);
    expect(aca[0]?.closest("details")?.hasAttribute("open")).toBe(true);
  });
});

it("cada una abre la herramienta con su juego y dice de qué página viene quien sortea, arriba y abajo", () => {
  const van: Readonly<Record<string, string>> = {
    "ruleta-de-nombres.html": "/?juego=wheel&o=ruleta#sortear", "sorteo-en-clase.html": "/?juego=wheel&o=aula#sortear", "sorteo-para-eventos.html": "/?o=eventos#sortear",
    "sorteo-para-meetup.html": "/?juego=toborochi&o=meetup#sortear",
    // Para la de comprobar no hay una palabra en la lista que se cuenta.
    "sorteo-verificable.html": "/#sortear",
  };
  expect(Object.keys(van).sort()).toEqual([...PUERTAS].sort());
  for (const [archivo, va] of Object.entries(van)) {
    const teclas = [...nueva(archivo).querySelectorAll("main a.s-tecla")].map((a) => a.getAttribute("href"));
    expect(teclas, archivo).toEqual(archivo === "sorteo-verificable.html" ? [va] : [va, va]);
    // La marca es de las que se cuentan y el juego no se lleva puesta la otra.
    const busca = new URL(va, "https://sitio.example.org").search;
    expect(origenDe(busca), archivo).toBe(new URLSearchParams(busca).get("o"));
    expect(juegoPedido(busca), archivo).toBe(new URLSearchParams(busca).get("juego"));
  }
});

it("la de comprobar avisa primero cómo es una estafa, antes de explicar nada", () => {
  const doc = nueva("sorteo-verificable.html"), primera = doc.querySelector(".s-contenido > section") as Element;
  expect(claves(primera)).toEqual(["verifEstafaT", "verifEstafaB"]);
  expect(primera.querySelector(".nota h2")?.textContent).toBe(es.verifEstafaT);
});

it("lo que contesta la ruleta sobre el azar es lo mismo en la página y en los datos para los buscadores", () => {
  const doc = leer(deHoy("ruleta-de-nombres.html")), datos = doc.querySelector('script[type="application/ld+json"]')?.textContent ?? "";
  const { "@graph": partes } = JSON.parse(datos) as { "@graph": { "@type": string; mainEntity?: { acceptedAnswer: { text: string } }[] }[] };
  expect(partes.find((p) => p["@type"] === "FAQPage")?.mainEntity?.[0]?.acceptedAnswer.text).toBe(es.rulF1B);
});

it("en Juegos, la ruleta y la carrera llevan a su página al lado de su botón, y las demás solo se miran", () => {
  const doc = nueva("juegos.html"), de = (id: string): (string | null)[][] => [...(doc.querySelector(`.s-ver a[href="/?demo=${id}"]`)?.parentElement?.children ?? [])].map((a) => [a.getAttribute("data-i"), a.getAttribute("href"), a.getAttribute("hreflang")]);
  expect(de("wheel").slice(1)).toEqual([["navRuleta", "/ruleta-de-nombres.html", null]]);
  expect(de("race").slice(1)).toEqual([["sCarreraNombres", "/blog/carrera-con-nombres", "es"], ["sCarreraNombres", "/en/blog/llama-race-name-picker", "en"]]);
  for (const [id] of JUEGOS) if (id !== "wheel" && id !== "race") expect(de(id), id).toHaveLength(1);
});

it("la de comprobar lleva al mismo sorteo de verdad que la portada", () => {
  const real = leer(deHoy("index.html")).querySelector('[data-i="confReal"]')?.getAttribute("href");
  expect(real).toMatch(/^\/verificar\.html#/);
  expect([...nueva("sorteo-verificable.html").querySelectorAll(".s-puerta a")].map((a) => a.getAttribute("href"))).toContain(real);
});

it("en el celular y en una tablet parada, lo de arriba de la foto se ve: el puntero de la rueda debajo de los botones de la cabecera, y la copa del toborochi", () => {
  const css = readFileSync(resolve("src/sitio/puertas.css"), "utf8"), num = (de: string, que: RegExp): number[] => (que.exec(de) ?? expect.fail(`falta ${que}`)).slice(1).map(Number);
  const tablet = css.slice(css.indexOf("@media screen and (min-width: 480px) and (max-width: 759px)"));
  const cel = num(css, /--pie: min\((\d+)svh, (\d+)px\)/), rueda = num(css, /--pie: max\(min\(33svh, 285px\), min\((\d+)svh, ([\d.]+)vw \+ (\d+)px\)\)/), ancha = num(tablet, /--pie: min\((\d+)svh, (\d+)vw\); --ancho: min\(100vw, calc\(var\(--pie\) \* ([\d.]+)\)\)/);
  // El texto empieza donde termina la foto, también en la tablet.
  expect(num(tablet, /padding-top: min\((\d+)svh, (\d+)vw\)/)).toEqual(ancha.slice(0, 2));
  // Los botones de la cabecera terminan a los 56 px, y en el celular Más cae justo encima del puntero.
  for (const [nombre, medidas, primero, enCelular, enTablet] of [
    // En el celular, el puntero entero debajo de los botones. En la tablet, por lo menos la mitad. La primera flor, sin cortarse más que sus pétalos.
    ["el puntero", /s-clase\) \.s-ventana \{ --minimo: ([\d.]+); --donde: ([\d.]+)/, 0.2, 56, 44],
    ["la primera flor", /\.s-meetup \.s-ventana \{ --minimo: ([\d.]+); --donde: ([\d.]+)/, 0.04, -10, -10],
  ] as const) {
    const [minimo = 0, donde = 0] = num(css, medidas);
    for (const [w, h] of [[320, 481], [320, 568], [360, 481], [360, 512], [360, 560], [375, 548], [390, 540], [414, 560], [360, 640], [360, 800], [375, 667], [390, 844], [414, 896], [430, 932], [480, 900], [600, 960], [744, 1133], [759, 1100], [700, 600]] as const) {
      // La copa entera no entra en un celular tan bajo: ahí manda que el botón se vea.
      if (h < 568 && nombre !== "el puntero") continue;
      const comun = Math.min((h * (cel[0] ?? 0)) / 100, cel[1] ?? 0), suyo = nombre === "el puntero" ? Math.min((h * (rueda[0] ?? 0)) / 100, (w * (rueda[1] ?? 0)) / 100 + (rueda[2] ?? 0)) : 0;
      const pie = w < 480 ? Math.max(comun, suyo) : Math.min((h * (ancha[0] ?? 0)) / 100, (w * (ancha[1] ?? 0)) / 100);
      const ancho = w < 480 ? Math.max(w, pie * minimo) : Math.min(w, pie * (ancha[2] ?? 0)), arriba = Math.min(0, pie * 0.96 - ancho * donde);
      expect(arriba + ancho * primero, `${nombre}, ${w}x${h}`).toBeGreaterThanOrEqual(w < 480 ? enCelular : enTablet);
    }
  }
});

it("lo que acomoda la foto en la pantalla no llega al papel: ahí corría el titular hasta la mitad de la hoja", () => {
  const css = readFileSync(resolve("src/sitio/puertas.css"), "utf8"), medios = css.split("@media ").slice(1).filter((m) => m.slice(m.indexOf("{")).trimStart().includes(":is(.s-ruleta, .s-clase"));
  expect(medios.length).toBeGreaterThanOrEqual(3);
  for (const m of medios) expect(m.slice(0, m.indexOf("{"))).toMatch(/^screen and /);
});

it("al imprimir, cada una dice de qué página es: solo la del meetup sale sin su entrada, porque ahí se imprime la guía o las tarjetas", () => {
  const css = readFileSync(resolve("src/sitio/puertas.css"), "utf8"), papel = css.slice(css.indexOf("@media print")), escondido = /^\s*([^{}]*)\{ display: none !important; \}/m.exec(papel.slice(papel.indexOf("{") + 1))?.[1] ?? "";
  for (const archivo of PUERTAS) {
    const doc = nueva(archivo), sale = (que: string): boolean => !(doc.querySelector(`.s-puerta ${que}`) as Element).closest(escondido);
    const conEntrada = archivo !== "sorteo-para-meetup.html";
    expect([sale("h1"), sale(".s-rotulo"), sale(".s-bajada")], archivo).toEqual([conEntrada, conEntrada, conEntrada]);
    for (const que of ["img", ".s-tecla", ".s-encima", ".s-atras"]) expect(sale(que), `${archivo} ${que}`).toBe(false);
  }
});

it("al imprimir, las guías del blog no salen: en el papel son botones que no se pueden tocar", () => {
  const css = readFileSync(resolve("src/sitio/guias.css"), "utf8"), papel = css.slice(css.indexOf("@media print"));
  expect(css).toContain("@media print");
  expect(papel).toMatch(/^@media print \{ \.s-guias \{ display: none !important; \} \}/);
});

it("si una de esas páginas cambia de forma, el armado se frena en vez de perder algo", () => {
  const armar = (archivo: string, de: string, a: string): (() => unknown) => () => paginaNueva(archivo, deHoy(archivo).replace(de, a), ENV, es);
  expect(armar("sorteo-en-clase.html", "<article><h3", "<div><h3")).toThrow("tarjetas");
  expect(armar("sorteo-en-clase.html", 'data-i="backHome"', 'data-i="otra"')).toThrow("vuelta a la portada");
});

it("la llama que se repite en las tarjetas de mesa no ocupa lugar: con un renglón de más se imprimían en dos hojas", () => {
  const molde = nueva("sorteo-para-meetup.html").querySelector(".s-contenido symbol#kit-llama")?.closest("svg");
  expect(molde?.getAttribute("style")).toBe("position:absolute");
  // Los demás estilos escritos a mano eran del aspecto de antes.
  for (const archivo of [...PUERTAS, "seguridad.html"]) expect(nueva(archivo).querySelectorAll(".s-contenido > section[style], .s-contenido :is(p, ul, .row, .notas)[style]").length, archivo).toBe(0);
});

describe("lo que se abre desde el celular", () => {
  it.each(["equipos.html", "confirmar.html", "costos.html", "marca.html", "escucha.html"])("%s conserva cada lugar donde escribe su código y cada texto de hoy", (archivo) => {
    const hoy = leer(deHoy(archivo)), ahora = nueva(archivo), ids = [...hoy.querySelectorAll("main [id]")].map((x) => x.id);
    expect(ids.length).toBeGreaterThan(0);
    // Del kit de marca sale lo que ya pasó o tiene fotos de juegos de antes. Nada más.
    const sale = (x: string): boolean => archivo === "marca.html" && /^(?:sp-(?:zip-nota|post\d|img\d|jg\d)|df-|qr-devfest$|imp-|ma(?:Intro|IrImp|SpB|SpZip|SpPost|SpImg|SpEst|Df|Imp|EvB|Sa|QrBaja$))|^(?:sa-titulo|qr-space-apps)$/.test(x);
    expect(ids.filter((id) => ahora.querySelectorAll(`[id="${id}"]`).length !== 1 && !sale(id))).toEqual([]);
    expect(claves(hoy.querySelector("main") as Element).filter((k) => !claves(ahora).includes(k) && !sale(k))).toEqual([]);
    // Su código es el de hoy y va primero.
    const guion = hoy.querySelector("script[type=module]")?.getAttribute("src");
    expect(ahora.querySelector("script[type=module]")?.getAttribute("src")).toBe(guion);
  });

  it("el registro de un equipo es el de hoy, con sus campos en el mismo orden y nada escondido de más", () => {
    const forma = (d: Document): string[] => [...d.querySelectorAll("main :is(section, form, input, button, label, small, a, h1, h2, p)[id], main label")].map((x) => `${x.tagName} ${x.id || x.getAttribute("for") || ""} ${String(x.hasAttribute("hidden"))}`);
    expect(forma(nueva("equipos.html"))).toEqual(forma(leer(deHoy("equipos.html"))));
  });

  it("el aviso del registro está siempre para el lector de pantalla: escondido mientras no dice nada, no se anunciaba", () => {
    expect(nueva("equipos.html").getElementById("eqp-msg")?.getAttribute("aria-live")).toBe("polite");
    expect(readFileSync(resolve("src/sitio/desde-un-enlace.css"), "utf8")).not.toMatch(/eqp-msg[^{]*\{[^}]*(?:display:\s*none|visibility:\s*hidden)/);
  });

  it("en el Amigo secreto las dos partes nacen escondidas, y cada una tiene su titular", () => {
    const doc = nueva("confirmar.html");
    for (const id of ["c-error", "c-ok"]) {
      const parte = doc.getElementById(id) as HTMLElement;
      expect(parte.hidden, id).toBe(true);
      expect(parte.querySelectorAll('h1, [role="heading"][aria-level="1"]'), id).toHaveLength(1);
    }
  });

  it("la página que no existe dice qué pasó y lleva a sortear, a comprobar y a la portada", () => {
    const doc = nueva("404.html"), salidas = [...doc.querySelectorAll("main a")].map((a) => a.getAttribute("href"));
    expect(salidas).toEqual(["/#sortear", "/sorteo-verificable.html", "/"]);
    // Lo que decía y a dónde llevaba sigue estando: el aviso del enlace cortado, y las tres páginas en el menú y en el pie.
    for (const l of ["es", "en"] as const) expect(llano(deHoy("404.html"))).toContain(TEXTOS_SITIO[l].sNoEstaB);
    for (const p of ["juegos", "como-funciona", "precios"]) expect(doc.querySelector(`.s-pie a[href="/${p}.html"]`), p).not.toBeNull();
    // De los estilos de antes no queda ninguno: el único es el que dice dónde está el dibujo del grupo.
    expect([...doc.head.querySelectorAll("style")].map((e) => e.textContent)).toEqual([':root{--grupo:url("/gente/grupo.webp")}']);
    expect(doc.documentElement.dataset.tituloClave).toBe("sNoEstaT");
    // En inglés también, sin esperar a ningún código: el idioma del navegador puede ser cualquiera.
    const ingles = doc.querySelector('main [lang="en"]');
    expect(ingles?.textContent).toMatch(/^This page doesn't exist\..*full link\.$/);
    expect(ingles?.closest("[data-i], [hidden]")).toBeNull();
    // Debajo de la tecla: arriba la empujaba fuera de la pantalla en un celular bajo.
    expect(ingles?.previousElementSibling?.className).toBe("s-tecla");
    // Una dirección mal escrita puede decir cualquier cosa: su código no la cuenta ni lee la cuenta de nadie.
    expect(readFileSync(resolve("src/sitio/no-esta.ts"), "utf8")).not.toMatch(/analytics|"\.\.\/pagina"/);
  });

  it("la mesa de la música sigue suelta: sin menú, sin pie y sin nada que la muestre en un buscador", () => {
    const doc = nueva("escucha.html");
    expect([...doc.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/"]);
    expect(doc.querySelector("footer, .s-pie, .topnav")).toBeNull();
    expect(doc.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex, nofollow");
  });

  it("a los costos y a la mesa de la música no lleva ninguna página, y los costos siguen fuera de los buscadores", () => {
    expect(nueva("costos.html").head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex, nofollow");
    for (const archivo of ["index.html", ...Object.keys(PAGINAS)]) expect([...nueva(archivo).querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "").filter((h) => /costos|escucha/.test(h)), archivo).toEqual([]);
  });

  it("el kit de marca lleva a las mismas descargas, con el mismo nombre de archivo y en el mismo orden, menos lo que ya pasó", () => {
    const quedan = (x: string): boolean => !/devfest|space-apps|redes-sponsor|kit-sponsor|rollup|banner-mesa|kit-impresos/.test(x);
    const bajan = (d: Document): string[] => [...d.querySelectorAll("main a[download]")].map((a) => ["href", "download", "data-href", "data-download"].map((x) => a.getAttribute(x) ?? "").join(" "));
    expect(bajan(nueva("marca.html")).length).toBeGreaterThan(100);
    expect(bajan(nueva("marca.html"))).toEqual(bajan(leer(deHoy("marca.html"))).filter(quedan));
    const fotos = (d: Document): string[] => [...d.querySelectorAll("main img")].map((i) => i.getAttribute("src") ?? "").filter((s) => !/^\/(mundos|gente)\//.test(s));
    expect(fotos(nueva("marca.html"))).toEqual(fotos(leer(deHoy("marca.html"))).filter(quedan));
  });

  it("el kit de marca no invita a los eventos que ya pasaron ni ofrece piezas con juegos de antes, y sus enlaces directos siguen abriendo", () => {
    const doc = nueva("marca.html"), main = doc.querySelector("main") as Element;
    for (const [de, a] of [["#devfest", "#eventos"], ["#space-apps", "#eventos"], ["#impresos", "#kit"]] as const) {
      const lugar = doc.querySelector(de);
      expect(lugar?.textContent, de).toBe("");
      expect(lugar?.closest("section")?.matches(a), de).toBe(true);
    }
    // El índice no lleva a un lugar vacío, y lo primero es bajar el logo.
    const indice = [...doc.querySelectorAll(".s-indice a")].map((a) => a.getAttribute("href") ?? "");
    expect(indice).not.toContain("#impresos");
    expect(indice.filter((h) => !doc.querySelector(`${h} :is(h2, h3), h3${h}`))).toEqual([]);
    expect([...doc.querySelectorAll(".s-acciones .s-tecla")].map((a) => a.getAttribute("href"))).toEqual(["/marca/tinkazo-logos.zip"]);
    // Quien llega por esos enlaces ve primero el título.
    for (const id of ["devfest", "space-apps"]) expect(doc.querySelector(`#${id} ~ h2`)?.id).toBe("ev-titulo");
    // Eventos no queda como un título sin nada: dice para qué sirve y lleva a hacerlo. Los archivos de la tarjeta siguen en su lugar.
    const eventos = main.querySelector("#eventos");
    expect(eventos?.querySelector("p")?.textContent).toBe(TEXTOS_SITIO.es.sMarcaEventoB);
    expect([...(eventos?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"))).toEqual(["/#sortear"]);
    expect(main.textContent).not.toMatch(/space apps|NASA/i);
    expect(existsSync(resolve("public/marca/space-apps/qr-space-apps-santa-cruz-2026.svg"))).toBe(true);
    // Los stickers de la colección quedan como están: el especial de Tarija dice para qué se hizo.
    const devfest = [...main.querySelectorAll("*")].filter((x) => x.childElementCount === 0 && /devfest/i.test(`${x.textContent} ${x.getAttribute("src")} ${x.getAttribute("href")}`));
    expect(devfest.map((x) => x.getAttribute("data-i"))).toEqual(["maColTarijaNota", "maColTarijaLaptop"]);
    // El kit que baja con ella tampoco se nombra.
    for (const l of [es, en]) expect(`${l.sMarcaB} ${l.sMarcaSponsorB}`).not.toMatch(/roll-?up|redes|social|anunci|announce/i);
  });
});
