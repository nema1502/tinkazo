// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { contraste, numero } from "../ayuda-de-pruebas-color";
import { T } from "../i18n";
import { PT } from "../idiomas/pt";
import { cascada, type Pantalla } from "../ui/ventanas/cascada-prueba";
import { ALTA, ANCHO, BAJA, CORTA, LUGAR } from "../ui/vitrina/cuadro";
import { paginaNueva } from "./en-el-build";
import { TEXTOS_SITIO } from "./textos";

/** Lo que se veía mal en las páginas (#773). Se mira qué regla gana con las hojas de verdad, en una compu baja y en un celular. */
const COMPU: Pantalla = { ancho: 1366, alto: 768 }, GRANDE: Pantalla = { ancho: 1440, alto: 1000 }, CELULAR: Pantalla = { ancho: 390, alto: 844 };
const SITIO = ["src/styles.css", "src/sitio/piezas.css", "src/sitio/marco.css", "src/sitio/portada.css"];
/** Las mismas, en el orden en que bajan en el sitio armado. */
const PUBLICADO = ["src/styles.css", "src/sitio/portada.css", "src/sitio/piezas.css", "src/sitio/marco.css"];
const leer = (html: string): Document => new DOMParser().parseFromString(html, "text/html");
const deHoy = (archivo: string): string => readFileSync(resolve(archivo), "utf8");
const armada = (archivo: string): Document => leer(paginaNueva(archivo, deHoy(archivo), { VITE_SITIO_NUEVO: "1" }, { ...T.es, ...TEXTOS_SITIO.es }) ?? "");
const poner = (html: string): Element => {
  document.body.innerHTML = html;
  return document.body.querySelector("[data-este]") as Element;
};
const px = (valor: string | null): number => Number.parseFloat(valor ?? "");

beforeEach(() => {
  for (const cual of Object.keys(document.body.dataset)) delete document.body.dataset[cual];
});

describe("la foto de la portada en un celular", () => {
  /** Ancho y alto, la forma de su foto, hasta dónde llega el texto y desde dónde va la tecla, medidos en un navegador. */
  const MEDIDOS = [
    [390, 664, BAJA, 252, 464], [360, 640, BAJA, 244, 440], [360, 740, BAJA, 301, 531], [412, 785, BAJA, 322, 576],
    [412, 640, CORTA, 258, 440], [430, 670, CORTA, 262, 470], [360, 616, CORTA, 244, 416], [375, 548, CORTA, 248, 348], [360, 560, CORTA, 244, 360], [320, 568, CORTA, 255, 368],
    [390, 844, ALTA, 312, 635], [360, 800, ALTA, 301, 591], [430, 932, ALTA, 331, 723],
  ] as const;
  it.each(MEDIDOS)("%i por %i: se ve la fila de llamas, ni debajo del texto ni detrás de la gente", (ancho, alto, forma, texto, tecla) => {
    const img = poner('<section class="s-esc s-hero"><div class="s-fondo"><picture><img data-este></picture></div><div class="s-gente"><div class="s-fila" data-fila="2"></div><div class="s-fila" data-fila="1"></div><div class="s-fila" data-fila="0"></div></div></section>');
    for (const hojas of [SITIO, PUBLICADO]) {
      const mira = cascada(hojas, { ancho, alto, dppx: 2 }), gente = document.querySelector(".s-gente") as Element;
      const [, fijo = "", vw = ""] = /^calc\((\d+)px - ([\d.]+)vw\)$/.exec(mira(img, "top") ?? "") ?? [], suelta = mira(img, "height") === "auto";
      // La foto a su tamaño y corrida, o cubriendo el lugar que tiene en la herramienta.
      const de = suelta ? ancho / ANCHO : Math.max(ancho / ANCHO, (alto * LUGAR) / forma.h);
      const arriba = suelta ? Number(fijo) - (Number(vw) * ancho) / 100 : (alto * LUGAR - forma.h * de) / 2;
      const desde = arriba + forma.y0 * de, hasta = arriba + forma.y1 * de;
      // Cada fila de atrás asoma 46 centésimos de lo que mide una persona.
      const filas = [...gente.children].filter((f) => mira(f, "display") !== "none").length, cabezas = tecla - px(mira(gente, "--f")) * (1 + 0.46 * (filas - 1));
      expect(texto - desde, "lo que tapa el texto").toBeLessThan(15);
      expect((cabezas - desde) / (hasta - desde), "lo que se ve de ellas").toBeGreaterThan(0.55);
      // Y arriba no queda un hueco.
      expect(arriba).toBeLessThanOrEqual(0);
    }
  });
});

describe("la gente", () => {
  it("cada fila es su propia capa: sin movimiento, el aire de los de atrás no les cae encima a los de adelante", () => {
    const fila = poner('<div class="s-gente"><div class="s-fila"></div><div class="s-fila" data-fila="1" data-este></div></div>');
    expect(cascada(SITIO, COMPU)(fila, "isolation")).toBe("isolate");
  });

  it("al anotarse, la fila sigue centrada, con su lugar vacío en el medio, y los de las puntas se funden en vez de cortarse derecho", () => {
    const gente = poner('<div class="cara"><span class="cara-gente" data-este><span class="cara-fila"></span></span></div>');
    const funde = (p: Pantalla): string | null => cascada(["src/campana/cara/cara.css"], p)(gente, "mask");
    expect(funde(COMPU)).toContain("90deg");
    // En el celular la fila llega hasta el borde de la pantalla, y ahí también se veía media cara cortada.
    expect(funde(CELULAR)).toContain("90deg");
    // Bajar a otro renglón a los que no entran corría a todos: el lugar vacío ya no quedaba en el medio.
    const fila = gente.querySelector(".cara-fila") as Element;
    expect(cascada(["src/campana/cara/cara.css"], COMPU)(fila, "flex-wrap")).toBeNull();
  });

  it("el nombre entra con aire en su placa del celular dibujado", () => {
    const nombre = poner('<div class="s-pantallas"><div class="s-celu"><b data-este>Nora Flores</b></div></div>');
    expect(px(cascada(SITIO, COMPU)(nombre, "font-size"))).toBeLessThanOrEqual(20);
  });
});

describe("la cabecera de Mis sorteos", () => {
  it("ocupa su lugar y lleva su fondo: el título empieza debajo y no queda tapado", () => {
    document.body.dataset.vista = "app";
    document.body.dataset.tab = "historial";
    const cab = poner('<header class="s-cab" data-este><div class="bar"></div></header><main><h2 class="tab-hist">Mis sorteos</h2></main>'), fila = cab.firstElementChild as Element;
    // En el sitio armado, la hoja de la cabecera baja después de la de la portada: tiene que ganar en cualquier orden.
    for (const hojas of [SITIO, PUBLICADO]) {
      for (const p of [COMPU, GRANDE, CELULAR, { ancho: 320, alto: 568 }, { ancho: 844, alto: 390 }]) {
        expect(["position", "background"].map((que) => cascada(hojas, p)(cab, que)), String(p.ancho)).toEqual(["sticky", "rgba(var(--s-velo), .96)"]);
      }
      expect(cascada(hojas, { ancho: 195, alto: 422 })(fila, "flex-wrap")).toBe("wrap");
    }
    // En la portada hay una foto detrás: ahí sigue por encima.
    delete document.body.dataset.vista;
    delete document.body.dataset.tab;
    const deLaPortada = poner('<header class="s-cab" data-este><div class="bar"></div></header>');
    for (const hojas of [SITIO, PUBLICADO]) expect(cascada(hojas, CELULAR)(deLaPortada, "position")).toBe("fixed");
  });
});

describe("la cinta de versión nueva, adentro de la cabecera fija", () => {
  const cinta = "var(--cinta-cabecera-alto, 0px)";
  it.each([[CELULAR, "66px"], [COMPU, "78px"]] as const)("baja a lo que sigue, una sola vez, sea la página o un aviso puesto antes", (p, alto) => {
    for (const hojas of [SITIO, PUBLICADO]) {
      const margen = cascada(hojas, p);
      expect(margen(poner('<header class="s-cab"></header><main data-este></main>'), "margin-top")).toBe(cinta);
      // Un aviso entre la cabecera y la página: baja él, y la página no vuelve a bajar lo mismo.
      expect(margen(poner('<header class="s-cab"></header><div class="wallet-notice" data-este></div><main></main>'), "margin-top")).toBe(`calc(${alto} + ${cinta} + env(safe-area-inset-top, 0px))`);
      expect(margen(poner('<header class="s-cab"></header><div class="wallet-notice"></div><main data-este></main>'), "margin-top")).not.toBe(cinta);
    }
  });
});

describe("la caja de la red en la pantalla del mundo", () => {
  it("no se estira sobre la gente ni pasa por encima del juego, en el celular usa todo el ancho, y en el más angosto también el texto y el botón", () => {
    document.body.dataset.mundoVivo = "";
    const caja = poner('<main><section id="sec-participants" class="mu-hoja"><div id="momento-mesa"><aside class="red-estado rojo" data-este><p class="red-frase"><span class="red-ico"></span>x</p><div class="row red-sub"><button class="ghost mini">No</button></div></aside></div></section></main>');
    const hojas = ["src/styles.css", "src/ui/mundo/mundo.css"], ico = caja.querySelector(".red-ico") as Element, no = caja.querySelector("button") as Element;
    for (const pantalla of [{ ancho: 320, alto: 568 }, CELULAR]) {
      const de = cascada(hojas, pantalla), angosto = pantalla !== CELULAR;
      expect([de(caja, "margin-left", "margin"), de(caja, "z-index") ?? ""]).toEqual(["-102px", ""]);
      expect([de(ico, "display") === "none", de(no, "width") === "100%"]).toEqual([angosto, angosto]);
    }
    // En la compu no hay nada que ganar: queda del ancho de la tecla.
    expect(cascada(hojas, COMPU)(caja, "margin-left", "margin")).toBe("8px 0");
  });

  it("en el celular, No sortear ahora y Seguir sin sello van uno al lado del otro: apilados tapaban a la gente", () => {
    document.body.dataset.mundoVivo = "";
    const seguir = poner('<main><section id="sec-participants" class="mu-hoja"><div id="momento-mesa"><aside class="red-estado rojo"><div class="row red-sub"><button class="ghost mini" data-i="selloNoAhora">No</button><button class="ghost mini" data-i="redAccSinSello" data-este>Seguir</button></div></aside></div></section></main>');
    for (const pantalla of [{ ancho: 320, alto: 568 }, CELULAR]) {
      const de = cascada(["src/styles.css", "src/ui/mundo/mundo.css"], pantalla);
      for (const b of [seguir.previousElementSibling as Element, seguir]) expect([de(b, "width"), de(b, "white-space"), px(de(b, "min-height"))]).toEqual(["auto", "normal", 48]);
    }
  });

  it("con el zoom al doble la caja usa todo el ancho, y sus dos botones van uno debajo del otro", () => {
    document.body.dataset.mundoVivo = "";
    const caja = poner('<main><section id="sec-participants" class="mu-hoja"><div id="momento-mesa"><aside class="red-estado rojo" data-este><div class="row red-sub"><button class="ghost mini" data-i="selloNoAhora">No</button><button class="ghost mini">Seguir</button></div></aside></div></section></main>');
    const de = cascada(["src/styles.css", "src/ui/mundo/mundo.css"], { ancho: 206, alto: 392 });
    expect(px(de(caja, "margin-left"))).toBeLessThan(-90);
    expect(de(caja.querySelector("button") as Element, "width")).toBe("100%");
  });

  it("el aviso de la parte que falta va arriba y no encima de la gente, en el celular y en la compu", () => {
    document.body.dataset.mundoVivo = document.body.dataset.ventanas = "";
    const aviso = poner('<div class="wallet-notice bad falta-una-parte" data-este><p>x</p><div class="wallet-notice-acciones"></div></div>'), hojas = ["src/styles.css", "src/ficha.css"];
    expect([cascada(hojas, CELULAR)(aviso, "top"), cascada(hojas, CELULAR)(aviso, "bottom")]).toEqual(["58px", "auto"]);
    // En la compu, en un renglón y en el medio del mundo: con los botones debajo de la frase llegaba al nombre del juego.
    for (const pantalla of [COMPU, GRANDE, { ancho: 1920, alto: 1080 }, { ancho: 820, alto: 1180 }]) {
      const de = cascada(hojas, pantalla);
      expect([de(aviso, "bottom"), de(aviso, "flex-direction"), de(aviso, "top")?.startsWith("calc(64px +"), de(aviso, "left")?.includes("--mu-lado"), de(aviso.lastElementChild as Element, "flex-wrap")]).toEqual(["auto", "row", true, true, "nowrap"]);
    }
  });

  it("sin sello, en la espera, la frase y Reintentar van en un renglón", () => {
    document.body.dataset.mundoVivo = "";
    document.body.dataset.vista = "app";
    const frase = poner('<main><section id="sec-participants" class="mu-hoja"><div id="momento-mesa"><aside class="red-estado amarillo"><p class="red-frase" data-este><span class="red-ico">!</span><span class="red-texto">x</span><button class="ghost mini">Reintentar</button></p></aside></div></section></main>');
    const ico = frase.firstElementChild as Element, boton = frase.lastElementChild as Element;
    for (const pantalla of [CELULAR, COMPU]) {
      const de = cascada(["src/styles.css", "src/avisos-de-la-herramienta.css", "src/ui/mundo/mundo.css"], pantalla);
      expect([de(frase, "display"), de(frase, "align-items"), px(de(boton, "min-height")), de(ico, "display") === "none"]).toEqual(["flex", "center", 48, pantalla === CELULAR]);
      // En el celular usa también el ancho de al lado: si no, el botón bajaba y la caja volvía a tapar a la gente.
      expect(de(frase.parentElement as Element, "margin-left") === "-102px").toBe(pantalla === CELULAR);
    }
    expect(cascada(["src/styles.css", "src/avisos-de-la-herramienta.css", "src/ui/mundo/mundo.css"], { ancho: 320, alto: 568 })(frase.parentElement as Element, "margin-left")).toBe("-102px");
  });

  it("en el celular más angosto, los dos botones de la parte que falta entran en un renglón", () => {
    document.body.dataset.ventanas = "dia";
    document.body.dataset.vista = "app";
    const b = poner('<div class="wallet-notice bad falta-una-parte"><p>x</p><div class="wallet-notice-acciones"><button class="ghost" data-este>Recargar y seguir</button><button class="ghost">Cerrar</button></div></div>');
    expect(cascada(["src/styles.css", "src/avisos-de-la-herramienta.css", "src/ui/ventanas/contenido.css"], { ancho: 320, alto: 568 })(b, "padding-inline")).toBe("9px");
  });

  it("con el sorteo sin guardar, que el sello quedó registrado no se suma encima de quien ganó", () => {
    document.body.dataset.mundoVivo = document.body.dataset.mundoDespues = document.body.dataset.mundoSalio = "";
    const sello = poner('<main><section id="sec-participants"><div id="tecla"><p id="seal-status" class="txstatus ok" data-este><a href="#x">Quedó registrado</a></p><p id="grab-estado" class="txstatus bad" data-grabacion="error">Falta guardarlo</p></div></section></main>');
    const de = cascada(["src/styles.css", "src/ui/mundo/mundo.css", "src/ui/mundo/despues.css"], CELULAR), grab = document.getElementById("grab-estado") as HTMLElement;
    expect(de(sello, "display")).toBe("none");
    grab.dataset.grabacion = "guardado";
    expect(de(sello, "display")).toBe("flex");
  });

  it("mientras el número no llega, el motivo no se suma encima de la gente: lo dice la tecla, y Quedó registrado espera si hay algo que tocar", () => {
    document.body.dataset.mundoVivo = document.body.dataset.mundoDespues = "";
    const sello = poner('<main><section id="sec-participants"><div id="tecla"><p id="seal-status" class="txstatus ok" data-este><a href="#x">Quedó registrado</a></p><p id="draw-status" class="txstatus sr-only" style="display: block">Tarda un poco más.</p></div></section></main>');
    const linea = document.getElementById("draw-status") as HTMLElement;
    for (const p of [CELULAR, COMPU, { ancho: 320, alto: 568 }]) {
      const de = cascada(["src/styles.css", "src/ui/mundo/mundo.css", "src/ui/mundo/despues.css", "src/ui/mundo/despues-chica.css"], p);
      linea.className = "txstatus sr-only";
      expect([de(linea, "position"), de(linea, "height"), de(linea, "padding"), de(sello, "display")]).toEqual(["absolute", "1px", "0", "flex"]);
      linea.className = "txstatus bad";
      expect([de(linea, "position"), de(sello, "display")]).toEqual([null, "none"]);
      linea.className = "txstatus";
      expect(de(sello, "display")).toBe("flex");
      // Ya se tocó para sortear: la línea se queda a la vista hasta que sale el juego.
      document.body.dataset.mundoSortea = "";
      expect(de(sello, "display")).toBe("none");
      delete document.body.dataset.mundoSortea;
    }
  });

  it("en un celular corto, un aviso de la red cede Ver detalle y no los botones del juego: solo con el toque esperando ceden ellos y el nombre del evento", () => {
    document.body.dataset.mundoVivo = "";
    const cambiar = poner('<main><section id="sec-participants"><div class="mu-hoja"><div class="mu-escena"><div class="ea-lugar"></div><div class="mu-nivel"><div class="mu-abajo" data-este></div></div></div><div id="momento-mesa"><div id="tecla"><p id="seal-status" class="txstatus" style="display: none"></p><div id="red-estado" class="red-estado rojo" style="display: block"><p>x</p></div><details class="txdetalle"></details></div></div></div></section></main>');
    const HOJAS = ["src/styles.css", "src/ui/mundo/mundo.css", "src/evento-ahora/cinta.css"].filter((h) => existsSync(resolve(h)));
    const evento = document.querySelector(".ea-lugar") as Element, caja = document.getElementById("red-estado") as HTMLElement, detalle = document.querySelector(".txdetalle") as Element, sello = document.getElementById("seal-status") as HTMLElement;
    const seVen = (p: { ancho: number; alto: number }): boolean[] => { const de = cascada(HOJAS, p); return [cambiar, evento, detalle].map((e) => de(e, "display") !== "none"); };
    const CORTOS = [{ ancho: 320, alto: 568 }, { ancho: 360, alto: 640 }];
    // En el más angosto y corto no entra todo: cede el nombre del evento, y los dos botones se quedan.
    for (const p of CORTOS) expect(seVen(p)).toEqual([true, p.alto > 630, false]);
    expect(seVen({ ancho: 360, alto: 540 })).toEqual([false, false, false]);
    for (const p of [CELULAR, GRANDE]) expect(seVen(p)).toEqual([true, true, true]);
    for (const boton of ["selloNoAhora", "redAccSinSello", "redAccCargar", "redConfirmaSi"]) {
      caja.innerHTML = `<div class="row red-sub"><button data-i="${boton}" class="mini">x</button></div>`;
      for (const p of CORTOS) expect(seVen(p).slice(0, 2), boton).toEqual([false, false]);
      for (const p of [CELULAR, GRANDE]) expect(seVen(p).slice(0, 2), boton).toEqual([true, true]);
    }
    caja.style.display = "none";
    caja.replaceChildren();
    sello.className = "txstatus bad";
    sello.textContent = "Falta una parte de la página.";
    sello.style.display = "block";
    for (const p of CORTOS) expect(seVen(p).slice(0, 2)).toEqual([true, p.alto > 630]);
    // Internet se cortó con el sello en camino: su línea lleva No sortear ahora debajo, y también ceden.
    sello.insertAdjacentHTML("afterend", '<button data-i="selloNoAhora" class="ghost mini">x</button>');
    for (const p of CORTOS) expect(seVen(p).slice(0, 2)).toEqual([false, false]);
  });

  it("acostado, con un aviso de la red la hoja también cede: el nombre del evento, Cambiar juego, Ver detalle y lo de la escena", () => {
    document.body.dataset.mundoVivo = "";
    document.body.innerHTML = '<main><section id="sec-participants"><div class="mu-hoja"><div class="mu-escena" data-modo="sorteo"><div class="ea-lugar"></div><div class="mu-nivel"><div class="mu-abajo"></div></div><div class="mu-repisa"><button class="mu-premio"><span class="mu-cosa"></span></button><button class="mu-premio mu-mas"><span class="mu-hueco"></span></button></div><div class="mu-salen mu-cortas"><button class="mu-sale"><span class="mu-sale-dibujo"></span></button></div></div><div id="momento-mesa"><div id="tecla"><p id="seal-status" class="txstatus" style="display: none"></p><div id="red-estado" class="red-estado rojo" style="display: block"><p>x</p></div><details class="txdetalle"></details></div></div></div></section></main>';
    const tomar = (q: string): Element => document.querySelector(q) as Element;
    const evento = tomar(".ea-lugar"), cortas = tomar(".mu-cortas"), repisa = tomar(".mu-repisa"), cambiar = tomar(".mu-abajo"), detalle = tomar(".txdetalle");
    const caja = tomar("#red-estado") as HTMLElement;
    const ACOSTADOS = [{ ancho: 667, alto: 375 }, { ancho: 740, alto: 360 }, { ancho: 844, alto: 390 }, { ancho: 932, alto: 430 }];
    const mirar = (p: { ancho: number; alto: number }): boolean[] => {
      const de = cascada(["src/styles.css", "src/avisos-de-la-herramienta.css", "src/ui/mundo/mundo.css", "src/ui/mundo/como-salen.css"], p);
      return [evento, cambiar, detalle, cortas, repisa].map((e) => de(e, "display") !== "none" && de(e, "visibility") !== "hidden");
    };
    // Lo que frena puede durar: Ver detalle, que lleva a pedir ayuda, queda dentro de la caja.
    for (const p of ACOSTADOS) expect(mirar(p), `${p.ancho}x${p.alto}`).toEqual([false, false, true, false, false]);
    for (const p of [{ ancho: 1024, alto: 560 }, CELULAR, GRANDE]) expect(mirar(p), `${p.ancho}x${p.alto}`).toEqual([true, true, true, true, true]);
    // Uno amarillo que solo avisa puede durar todo el día: los premios y cómo salen siguen a la vista, con sus dibujos. Con varios premios cede
    // Cambiar juego, que con las flechas se cambia igual. Con uno solo queda. El nombre del evento cede en el más bajo, o con un botón.
    caja.className = "red-estado amarillo";
    for (const p of ACOSTADOS) expect(mirar(p), `${p.ancho}x${p.alto}`).toEqual([p.ancho >= 700 && p.alto > 380, false, false, true, true]);
    cortas.setAttribute("hidden", "");
    for (const p of ACOSTADOS) expect(mirar(p)[1], `${p.ancho}x${p.alto}`).toBe(p.ancho >= 700);
    cortas.removeAttribute("hidden");
    // Sin el detalle no se reserva su alto. Los premios van en una fila de todo el ancho, con dibujos que se reconocen y el nombre al lado, y
    // Cómo salen, con su dibujo, en la fila del nombre del juego: así queda lugar para la gente.
    const enUnaFila = (): void => {
      for (const p of ACOSTADOS) {
        const de = cascada(["src/styles.css", "src/avisos-de-la-herramienta.css", "src/ui/mundo/mundo.css", "src/ui/mundo/como-salen.css"], p), donde = `${p.ancho}x${p.alto}`;
        expect([de(tomar(".mu-premio"), "flex-direction"), de(repisa, "height"), de(repisa, "width")?.startsWith("100%") || de(repisa, "width")?.startsWith("calc(100%")], donde).toEqual(["row", p.ancho < 700 ? "44px" : "50px", true]);
        for (const q of [".mu-cosa", ".mu-hueco"]) expect(Number.parseFloat(de(tomar(q), "width") ?? "0"), `${donde} ${q}`).toBeGreaterThanOrEqual(36);
        expect([de(cortas, "order"), de(cortas, "height"), de(cortas, "margin")], donde).toEqual(["1", "50px", "-50px 62px 0 0"]);
        expect(de(tomar(".mu-sale-dibujo"), "display"), donde).toBe("flex");
        cortas.setAttribute("hidden", "");
        expect([de(tomar(".mu-premio"), "flex-direction"), de(repisa, "height")], donde).toEqual(["row", null]);
        cortas.removeAttribute("hidden");
      }
    };
    enUnaFila();
    // En los más angostos el dibujo de Cómo salen se achica: con 44 px, Un juego no entraba al lado y el título se salía del botón.
    for (const [ancho, mide] of [[600, "28px"], [629, "28px"], [630, "44px"]] as const)
      expect(cascada(["src/styles.css", "src/avisos-de-la-herramienta.css", "src/ui/mundo/mundo.css", "src/ui/mundo/como-salen.css"], { ancho, alto: 360 })(tomar(".mu-sale-dibujo"), "width"), String(ancho)).toBe(mide);
    for (const p of ACOSTADOS) expect(cascada(["src/styles.css", "src/ui/mundo/mundo.css"], p)(caja, "margin", "margin-bottom"), `${p.ancho}x${p.alto}`).toBe("8px 0");
    // Con un botón, igual, y el botón al lado de la frase: en otro renglón la caja tapaba a la gente y los premios.
    caja.innerHTML = '<p class="red-frase">x</p><div class="red-sub"><button class="mini">x</button></div>';
    enUnaFila();
    for (const p of ACOSTADOS) {
      expect(mirar(p), `${p.ancho}x${p.alto}`).toEqual([false, false, false, true, true]);
      expect(cascada(["src/styles.css", "src/avisos-de-la-herramienta.css", "src/ui/mundo/mundo.css"], p)(caja, "align-items"), `${p.ancho}x${p.alto}`).toBe("center");
    }
    // Mientras sale el número el lugar de arriba queda: sin él, la flecha del juego se metía debajo de la cabecera. Los premios también:
    // van al costado, sin sacarle alto a la gente. Con quien ya ganó a la vista, donde siempre.
    const DE_COSTADO = ACOSTADOS.filter((p) => p.ancho >= 700), HOJAS = ["src/styles.css", "src/ui/mundo/mundo.css"];
    const lugar = (p: { ancho: number; alto: number }): (string | null)[] => ["align-self", "height", "margin"].map((q) => cascada(HOJAS, p)(repisa, q));
    document.body.dataset.mundoDespues = "";
    for (const nivel of ["amarillo", "verde"]) {
      caja.className = `red-estado ${nivel}`;
      for (const p of ACOSTADOS) expect([mirar(p)[4], ...lugar(p)], `${nivel} ${p.ancho}x${p.alto}`).toEqual([true, "flex-start", "84px", "0 0 -84px"]);
      for (const p of DE_COSTADO) expect(mirar(p)[0], `${nivel} ${p.ancho}x${p.alto}`).toBe(true);
    }
    document.body.dataset.mundoSalio = "";
    for (const p of DE_COSTADO) expect([mirar(p)[4], lugar(p)[0]], `${p.ancho}x${p.alto}`).toEqual([true, null]);
    delete document.body.dataset.mundoDespues;
    delete document.body.dataset.mundoSalio;
    // Cerrado el aviso (`red.ts` vacía la caja y saca el detalle), vuelve todo.
    caja.replaceChildren();
    detalle.remove();
    for (const p of ACOSTADOS) expect(mirar(p).filter((_, k) => k !== 2), `${p.ancho}x${p.alto}`).toEqual([true, true, true, true]);
  });

  it("con varios premios, o en una compu baja, con un aviso cede lo de arriba y no la gente", () => {
    document.body.dataset.mundoVivo = "";
    document.body.innerHTML = '<main><section id="sec-participants"><div class="mu-hoja"><div class="mu-escena" data-modo="sorteo"><div class="ea-lugar"></div><div class="mu-nivel"><div class="mu-abajo"></div></div><div class="mu-repisa"><button class="mu-premio"></button></div><div class="mu-salen mu-cortas"></div></div><div id="momento-mesa"><div id="tecla"><div id="red-estado" class="red-estado amarillo" style="display: block"></div><details class="txdetalle"></details></div></div></div></section></main>';
    const tomar = (q: string): HTMLElement => document.querySelector(q) as HTMLElement;
    const caja = tomar("#red-estado"), cortas = tomar(".mu-cortas"), FRASE = '<p class="red-frase">x</p>', BOTON = '<div class="red-sub"><button class="mini">x</button></div>';
    const HOJAS = ["src/styles.css", "src/avisos-de-la-herramienta.css", "src/ui/mundo/mundo.css"], BAJA = { ancho: 1366, alto: 768 };
    /** Si se ven el nombre del evento y Cambiar juego. */
    const seVen = (p: { ancho: number; alto: number }, dentro: string): boolean[] => { caja.innerHTML = dentro; const de = cascada(HOJAS, p); return [".ea-lugar", ".mu-abajo"].map((q) => de(tomar(q), "display") !== "none"); };
    expect([seVen(CELULAR, FRASE), seVen(CELULAR, FRASE + BOTON), seVen({ ancho: 360, alto: 640 }, FRASE)]).toEqual([[true, true], [false, false], [false, true]]);
    const detalle = tomar(".txdetalle"), LAPTOP = { ancho: 1366, alto: 657 }, PROYECTOR = { ancho: 1280, alto: 720 };
    /** Las compus bajas donde, medido en un navegador, la gente entra entera con el nombre del evento a la vista. */
    const BAJAS = [BAJA, { ancho: 1280, alto: 752 }, PROYECTOR, { ancho: 1100, alto: 700 }, { ancho: 1280, alto: 690 }, { ancho: 1280, alto: 660 }, LAPTOP, { ancho: 1280, alto: 640 }];
    // En una compu baja, un aviso que solo avisa deja el nombre del evento, que lleva a su ventana y a su QR. Con varios premios cede Cambiar juego.
    for (const nivel of ["amarillo", "rojo"]) for (const p of BAJAS) {
      caja.className = `red-estado ${nivel}`;
      expect([seVen(p, ""), seVen(p, FRASE), seVen(p, FRASE + BOTON)], `${nivel} ${p.ancho}x${p.alto}`).toEqual([[true, true], [true, false], [false, false]]);
    }
    expect(cascada(HOJAS, BAJA)(caja, "align-items")).toBe("center");
    expect(seVen({ ancho: 1280, alto: 630 }, FRASE)).toEqual([false, false]);
    cortas.setAttribute("hidden", "");
    expect([seVen(CELULAR, FRASE + BOTON), seVen({ ancho: 1920, alto: 1080 }, FRASE + BOTON)]).toEqual([[true, true], [true, true]]);
    for (const p of BAJAS) expect([seVen(p, FRASE), seVen(p, FRASE + BOTON)], `${p.ancho}x${p.alto}`).toEqual([[true, true], [false, false]]);
    // Más baja todavía no entran los dos: cede el nombre, y los botones del juego quedan.
    expect(seVen({ ancho: 1280, alto: 600 }, FRASE)).toEqual([false, true]);
    // El lugar sale de Ver detalle: cerrado y sin otro botón va en el renglón del aviso, que le deja su ancho. Abierto va abajo, y cede lo de arriba.
    const dondeVa = (p: { ancho: number; alto: number }, dentro: string): (string | null)[] => { caja.innerHTML = dentro; const de = cascada(HOJAS, p); return [de(detalle, "display") === "none" ? "no está" : de(detalle, "margin"), de(caja, "padding-right")]; };
    const AL_LADO = ["-53px 4px 5px auto", "140px"], ABAJO = ["2px 0 0 14px", null];
    for (const p of BAJAS) expect([dondeVa(p, FRASE), dondeVa(p, FRASE + BOTON)], `${p.ancho}x${p.alto}`).toEqual([AL_LADO, ABAJO]);
    expect(dondeVa({ ancho: 1920, alto: 1080 }, FRASE)).toEqual(ABAJO);
    // Los premios se juntan un poco, que si no un aviso de dos renglones tapaba los cuerpos.
    expect([{ ancho: 1366, alto: 900 }, BAJA, PROYECTOR, LAPTOP].map((p) => cascada(HOJAS, p)(tomar(".mu-repisa"), "padding", "padding-block"))).toEqual(["20px 14px 4px", "8px 0", "8px 0", "8px 0"]);
    detalle.setAttribute("open", "");
    expect([dondeVa(BAJA, FRASE), seVen(BAJA, FRASE)]).toEqual([ABAJO, [false, false]]);
    detalle.removeAttribute("open");
    caja.className = "red-estado amarillo";
    // En la espera, parado, los premios van en una sola fila.
    document.body.dataset.mundoDespues = "";
    // Y en la compu baja el nombre del evento queda con uno que solo avisa, con uno o con varios premios. Con un botón la caja es más alta, y cede.
    for (const varios of [false, true]) {
      cortas.toggleAttribute("hidden", !varios);
      expect([seVen(BAJA, FRASE), seVen(PROYECTOR, FRASE), seVen({ ancho: 1100, alto: 700 }, FRASE), seVen(BAJA, FRASE + BOTON), seVen({ ancho: 1280, alto: 695 }, FRASE), seVen(LAPTOP, FRASE)], String(varios)).toEqual([[true, false], [true, false], [true, false], [false, false], [false, false], [false, false]]);
    }
    caja.innerHTML = FRASE;
    expect([CELULAR, { ancho: 360, alto: 640 }].map((p) => cascada([...HOJAS, "src/ui/mundo/despues-chica.css"], p)(tomar(".mu-repisa"), "flex-wrap"))).toEqual(["nowrap", "nowrap"]);
    delete document.body.dataset.mundoDespues;
  });

  it("acostado, quienes ya ganaron siguen a la vista con cualquier aviso, antes de sellar a quien reemplaza y mientras sale el número", () => {
    document.body.dataset.mundoVivo = "";
    document.body.innerHTML = '<main><section id="sec-participants"><div class="mu-hoja"><div class="mu-escena" data-modo="sorteo"><div class="mu-repisa mu-salieron"><button class="mu-premio mu-salio"></button></div><div class="mu-repisa" id="premios"></div></div><div id="momento-mesa"><div id="tecla"><div id="red-estado" class="red-estado rojo"><p>x</p></div></div></div></div></section></main>';
    const [salieron, premios] = [".mu-salieron", "#premios"].map((q) => document.querySelector(q) as Element) as [Element, Element];
    const caja = document.getElementById("red-estado") as HTMLElement;
    for (const p of [{ ancho: 640, alto: 360 }, { ancho: 667, alto: 375 }, { ancho: 740, alto: 360 }, { ancho: 932, alto: 430 }]) {
      const seVe = (e: Element): boolean => { const de = cascada(["src/styles.css", "src/ui/mundo/mundo.css"], p); return de(e, "display") !== "none" && de(e, "visibility") !== "hidden"; };
      delete document.body.dataset.mundoDespues;
      caja.className = "red-estado rojo";
      expect([seVe(salieron), seVe(premios)], `${p.ancho}x${p.alto}`).toEqual([true, false]);
      document.body.dataset.mundoDespues = "";
      for (const nivel of ["rojo", "amarillo", "verde"]) {
        caja.className = `red-estado ${nivel}`;
        expect(seVe(salieron), `${nivel} ${p.ancho}x${p.alto}`).toBe(true);
        expect(cascada(["src/ui/mundo/mundo.css"], p)(salieron, "align-self"), nivel).toBeNull();
      }
    }
    delete document.body.dataset.mundoDespues;
  });
});

describe("el pie de Mis sorteos", () => {
  it("se lee, y va en el medio", () => {
    document.body.dataset.vista = "app";
    document.body.dataset.tab = "historial";
    const pie = poner('<footer class="s-pie" data-este><div class="bar"></div></footer>'), de = cascada(SITIO, COMPU);
    const fondo = numero(de(pie, "background") ?? "");
    for (const tinta of ["--ink", "--ink2"]) expect(contraste(numero(de(pie, tinta) ?? ""), fondo), tinta).toBeGreaterThan(7);
    // El plegado, más ancho que su lugar, corría a los demás.
    expect(de(pie.firstElementChild as Element, "grid-template-columns")).toBe("minmax(0, 1fr)");
  });

  it("Más páginas se ve igual en todas: el signo de adelante no va en ninguna", () => {
    const hoja = readFileSync(resolve("src/sitio/marco.css"), "utf8");
    expect(hoja).toContain(".s-pie .pies-mas > summary::before, .s-pie .pies-mas[open] > summary::before { content: none; }");
  });
});

describe("el menú", () => {
  const orden = (doc: Document): (string | null)[] => [...doc.querySelectorAll(".mas-lista a:not([data-campana-enlace])")].map((a) => a.getAttribute("href"));

  it("tiene el mismo orden en la portada y en las demás páginas", () => {
    const deLaPortada = orden(armada("index.html"));
    expect(deLaPortada).toEqual(["/#sortear", "/#mis-sorteos", "/juegos.html", "/como-funciona.html", "/precios.html", "/sorteo-verificable.html"]);
    for (const otra of ["precios.html", "juegos.html", "como-funciona.html"]) expect(orden(armada(otra)), otra).toEqual(deLaPortada);
  });

  it("la herramienta, que comparte la cabecera de la portada, sigue mostrando los dos de siempre", () => {
    const doc = armada("index.html"), deSiempre = [...doc.querySelectorAll(".mas-lista a:not(.s-solo-portada, [data-campana-enlace])")];
    expect(deSiempre.map((a) => a.getAttribute("data-i"))).toEqual(["navJuegos", "navComo"]);
    expect(doc.querySelectorAll(".mas-lista a[data-campana-enlace]")).toHaveLength(1);
  });
});

describe("una compu baja", () => {
  it("achica lo de arriba de la portada y de Comprobar para que entre lo que sigue, y una alta queda como estaba", () => {
    const portada = poner('<div class="s-portada"><section class="s-esc s-hero"><div class="s-dentro" data-este></div></section></div>');
    expect([cascada(SITIO, COMPU)(portada, "padding-top", "padding"), cascada(SITIO, GRANDE)(portada, "padding-top", "padding")]).toEqual(["84px", "104px 34px 40px"]);
    const hojas = ["src/sitio/piezas.css", "src/sitio/comprobar.css"], prueba = poner('<section class="s-cb"><div class="s-dentro"><ul><li class="s-prueba" data-este></li></ul></div></section>');
    expect([COMPU, GRANDE].map((p) => px(cascada(hojas, p)(prueba, "min-height")))).toEqual([78, 92]);
  });
});

describe("un celular bajo en Comprobar", () => {
  const HOJAS = ["src/sitio/piezas.css", "src/sitio/comprobar.css"], BAJO: Pantalla = { ancho: 360, alto: 640 };
  const pagina = (): Element => poner('<section class="s-cb"><div class="s-dentro"><section id="sec-result" style="display:block" data-este><div class="s-ganadores" aria-hidden="true"></div><div class="s-placa"></div></section></div></section>');

  it("el nombre va antes que el dibujo, que el lector de pantalla no lee", () => {
    const resultado = pagina(), dibujo = resultado.firstElementChild as Element;
    expect([cascada(HOJAS, BAJO)(resultado, "display"), cascada(HOJAS, BAJO)(resultado, "flex-direction"), cascada(HOJAS, BAJO)(dibujo, "order")]).toEqual(["flex", "column", "1"]);
    expect(armada("verificar.html").getElementById("s-ganadores")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("con las barras del navegador a la vista, un celular común también es bajo", () => {
    for (const p of [{ ancho: 360, alto: 740 }, { ancho: 390, alto: 750 }]) expect(cascada(HOJAS, p)(pagina().firstElementChild as Element, "order")).toBe("1");
  });

  it("en uno alto, y en la compu, el dibujo sigue arriba", () => {
    for (const p of [CELULAR, COMPU]) expect(cascada(HOJAS, p)(pagina().firstElementChild as Element, "order")).toBeNull();
  });
});

describe("Que lo vean en su celular, en Tu gente", () => {
  it("está en el celular y también en la compu, donde Pantalla va solo con su dibujo: quien arma por videollamada lo encuentra escrito", () => {
    const hojas = ["src/juntos/invitar.css", "src/ui/mundo/mundo.css", "src/ui/mundo/ventanas.css", "src/ui/mundo/stand.css", "src/juntos/mundo/boton.css"].filter((h) => existsSync(resolve(h)));
    for (const p of [CELULAR, COMPU, GRANDE]) expect(cascada(hojas, p)(poner(`<div class="mu-enlaces"><button id="mundo-pantalla-gente" data-este></button></div>`), "display")).toBe("grid");
  });

  it("el punto de lo que hay que decir va en Pantalla o en el botón que abre Tu gente, y no en Detalles", () => {
    const hoja = deHoy("src/juntos/invitar.css");
    expect(hoja).toContain(":is(.mu-pantalla, .mu-cuantas, #mundo-pantalla-gente)::after");
    expect(hoja).not.toContain(".mu-detalles");
  });
});

describe("lo que va al lado de la tecla cuando falta pagar (#854)", () => {
  const ancho = (p: Pantalla): string | null => cascada(["src/ui/mundo/mundo.css", "src/ui/mundo/despues.css", "src/ui/mundo/despues-chica.css"], p)(poner(`<div class="mu-lado"><button class="mu-chip" id="mundo-lado-todos" data-este></button><button class="mu-chip" id="mundo-lado-comprobar"></button></div>`), "flex-basis");

  it("con el zoom al doble los cuatro entran en un renglón: el segundo tapaba el premio de quien ganó", () => {
    expect(ancho({ ancho: 683, alto: 384 })).toBe("0");
    expect(ancho(CELULAR)).not.toBe("0");
  });
});

describe("quien ganó a la vista, y el sorteo que quedó sin guardar (#854)", () => {
  const HOJAS = ["src/styles.css", "src/ui/show/show.css", "src/ui/show/despues.css"];
  const escena = (como: string): { otro: Element; compartir: Element } => {
    document.body.dataset.mundo = "1";
    poner(`<div class="sala sg sg-gano"><div class="sg-abajo"><div class="row" id="again-acciones" ${como}><button class="primary otro-sorteo" id="btn-again-sin" data-este></button><button class="ghost" id="btn-proof"></button></div></div></div>`);
    return { otro: document.getElementById("btn-again-sin") as Element, compartir: document.getElementById("btn-proof") as Element };
  };

  it.each([["en el celular", CELULAR], ["en la compu", COMPU]])("%s el color pasa a Compartir, y ninguno cambia de tamaño", (_, p) => {
    const mira = cascada(HOJAS, p), color = (e: Element): string | null => mira(e, "background", "background-color"), mide = (e: Element): Array<string | null> => ["min-width", "min-height", "padding", "font-size", "grid-column"].map((q) => mira(e, q));
    const antes = escena(""), eran = [antes.otro, antes.compartir].map(mide);
    expect([color(antes.otro), color(antes.compartir)]).toEqual(["var(--sg-magenta)", "var(--sg-suave)"]);
    const ahora = escena("data-sin-guardar");
    expect([color(ahora.otro), color(ahora.compartir)]).toEqual(["var(--sg-suave)", "var(--sg-magenta)"]);
    expect([mira(ahora.otro, "color"), mira(ahora.compartir, "color")]).toEqual(["var(--sg-tinta)", "#0f0a1c"]);
    expect([ahora.otro, ahora.compartir].map(mide)).toEqual(eran);
  });
});

describe("la pregunta de Pasar a Oficial, en la ventana del modo", () => {
  it("mide lo que dice: en la compu, donde la ventana es alta, no se estira ni deja la frase suelta", () => {
    for (const p of [CELULAR, COMPU]) expect(cascada(["src/styles.css", "src/ui/mundo/despues.css", "src/ui/mundo/despues-chica.css"], p)(poner('<dialog id="mesa-modo-ventana"><div class="pasar-confirma" data-este></div></dialog>'), "flex")).toBe("none");
  });
});

describe("el aro de un código con el teclado", () => {
  it("es del color de la letra, con un borde blanco adentro: se ve en los dos temas y sobre un fondo oscuro", () => {
    const mira = cascada(["src/styles.css", "src/ui/qr-grande.css"], COMPU), codigo = poner('<img class="con-foco" data-qr-tocar="comprobar" data-este>');
    expect(mira(codigo, "outline")).toMatch(/^3px solid var\(--ink/);
    expect(mira(codigo, "box-shadow")).toBe("0 0 0 3px #fff");
  });
});

describe("la cabecera con la letra al 200 %", () => {
  it("el título de la página se achica, así no la ensancha y la cabecera no se corre", () => {
    const titulo = poner('<div class="s-entrada s-puerta"><h1 class="s-titulo" data-este>Privacidad</h1></div>');
    expect(cascada(["src/sitio/piezas.css", "src/sitio/puertas.css", "src/sitio/marco.css"], { ancho: 195, alto: 422 })(titulo, "overflow-wrap")).toBe("anywhere");
  });

  it("en la tecla Soy una empresa el puestito va arriba, así la palabra empresa entra entera", () => {
    const tecla = poner('<div class="s-portada"><a class="s-boton s-soy-hero" data-este></a></div>');
    expect(cascada(SITIO, { ancho: 195, alto: 422 })(tecla, "flex-direction")).toBe("column");
    expect(cascada(SITIO, CELULAR)(tecla, "flex-direction")).toBeNull();
  });

  const CHICA: Pantalla = { ancho: 195, alto: 422 };
  const cab = (cual: string): Element => poner(`<header class="s-cab"><div class="bar"><nav class="topnav"><button class="mas-btn" ${cual === "mas" ? "data-este" : ""}></button></nav><nav class="langs"><button ${cual === "idioma" ? "data-este" : ""}></button></nav><a class="cuenta-chip" ${cual === "cuenta" ? "data-este" : ""}></a></div></header>`);

  it("Más, el idioma y la cuenta entran juntos: cada uno de 44, los dos primeros en su dibujo", () => {
    for (const cual of ["mas", "idioma"]) expect([cascada(["src/sitio/marco.css"], CHICA)(cab(cual), "font-size", "font"), cascada(["src/sitio/marco.css"], CHICA)(cab(cual), "min-width")], cual).toEqual(["0", "44px"]);
    expect(cascada(["src/sitio/marco.css"], CHICA)(cab("cuenta"), "min-width")).toBe("44px");
    // Aunque algo de abajo ensanche la página, la cabecera fija no pasa del ancho de la pantalla.
    expect(cascada(["src/sitio/marco.css"], CHICA)(poner('<header class="s-cab" data-este></header>'), "max-width")).toBe("100vw");
    // Con la letra de siempre, las palabras siguen.
    expect(cascada(["src/sitio/marco.css"], CELULAR)(cab("mas"), "font-size", "font")).not.toBe("0");
  });

  it("con Soy una empresa en la fila, el idioma conserva su globo, que ahí es lo único que se ve, y los bordes siguen siendo los más finos", () => {
    const conSoy = (): Element => poner('<header class="s-cab"><div class="bar"><a class="s-soy"></a><nav class="langs"><button data-este></button></nav></div></header>');
    const mirar = (ancho: number): (string | null)[] => {
      const p = { ancho, alto: 422 }, boton = conSoy(), fila = boton.closest(".bar") as Element, de = cascada(["src/sitio/marco.css"], p);
      return [cascada(["src/sitio/marco.css"], p, "::before")(boton, "width"), de(fila, "padding"), de(fila, "gap")];
    };
    // Los cinco juntos piden 238 px: por debajo, Soy una empresa está en Más.
    for (const ancho of [180, 195, 230, 238]) {
      expect(mirar(ancho), String(ancho)).toEqual(["20px", "0 2px", "0"]);
      expect(cascada(["src/sitio/marco.css"], { ancho, alto: 422 })(conSoy().closest(".bar")!.querySelector(".s-soy") as Element, "display"), String(ancho)).toBe("none");
    }
    for (const ancho of [240, 270, 289]) expect(mirar(ancho), String(ancho)).toEqual(["20px", "0 4px", "2px"]);
    // Desde 290 px están sus letras: el globo cede su lugar a la palabra Tinkazo.
    for (const ancho of [290, 390, 529]) expect(mirar(ancho), String(ancho)).toEqual(["0", "0 6px", "3px"]);
    expect(mirar(530)[0]).toBe("15px");
  });
});

describe("Mis sorteos sin haber entrado", () => {
  const HOJAS = ["src/styles.css", "src/ui/ventanas/contenido.css"];
  const boton = (tab: string, sesion = ""): string | null => {
    document.body.dataset.ventanas = "dia";
    document.body.dataset.tab = tab;
    if (sesion) document.body.dataset.sesion = sesion;
    return cascada(HOJAS, COMPU)(poner('<aside class="sin-cuenta-franja"><button class="sin-cuenta-franja-b" data-este></button></aside>'), "display");
  };

  it("queda un solo Entrar: el grande", () => {
    expect(boton("historial")).toBe("none");
  });

  it("al sortear, y con la sesión abierta, el de la línea sigue", () => {
    expect(boton("nuevo")).not.toBe("none");
    expect(boton("historial", "si")).not.toBe("none");
  });
});

describe("el celular que mira por el enlace del sorteo", () => {
  it("los dos carteles van como en la sala: sin borde ni sombra dura, y con la letra de la marca", () => {
    const hojas = ["src/styles.css", "src/ui/espera-viva/micro/micro.css"], de = cascada(hojas, CELULAR);
    for (const cartel of ["sticker", "espera-prueba"]) {
      const e = poner(`<div class="espera con-micro espectador"><div class="espera-top"><span class="${cartel}" data-este>Prueba</span></div></div>`);
      expect([de(e, "box-shadow"), de(e, "font-family"), de(e, "text-transform")], cartel).toEqual(["none", "inherit", "none"]);
      expect(px(de(e, "border-width") ?? de(e, "border")), cartel).toBe(0);
    }
  });
});

describe("un enlace sin lista", () => {
  it("su pie va en renglones, centrado", () => {
    const barra = poner('<footer><div class="bar" data-este></div></footer>');
    expect(cascada(["src/campana/cara/base.css", "src/campana/cara/lista.css"], COMPU)(barra, "flex-direction")).toBe("column");
  });
});

describe("los textos", () => {
  it("el título de la pestaña sigue al idioma en comprobar, evento, equipos y lista", () => {
    for (const pagina of ["verificar.html", "evento.html", "equipos.html", "lista.html"]) {
      const doc = leer(deHoy(pagina)), clave = doc.documentElement.dataset.tituloClave ?? "";
      expect(String((T.es as Record<string, unknown>)[clave]), pagina).toBe(doc.title);
      expect(String((T.en as Record<string, unknown>)[clave]), pagina).not.toBe(doc.title);
      expect(typeof (T.en as Record<string, unknown>)[clave], pagina).toBe("string");
    }
  });

  it("el título de las preguntas va sin punto y la lista de Luma no se nombra con siglas, en los tres idiomas", () => {
    for (const [idioma, textos] of Object.entries({ es: T.es, en: T.en, pt: PT }) as [string, Record<string, unknown>][]) {
      expect(String(textos.faqT), idioma).toMatch(/[^.]$/);
      for (const clave of ["s1c", "uso1b", ...(idioma === "pt" ? [] : ["descMeetup"])]) {
        expect(String(textos[clave]), `${idioma} ${clave}`).toContain("Luma");
        expect(String(textos[clave]), `${idioma} ${clave}`).not.toMatch(/\bCSV\b/);
      }
    }
  });

  it("lo que se rehace es el cálculo", () => {
    expect(T.es.verifW3).toMatch(/Tu celular lo rehace\.$/);
  });
});
