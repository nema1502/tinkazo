// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { contraste, numero } from "../ayuda-de-pruebas-color";
import { T } from "../i18n";
import { PT } from "../idiomas/pt";
import { cascada, type Pantalla } from "../ui/ventanas/cascada-prueba";
import { paginaNueva } from "./en-el-build";
import { TEXTOS_SITIO } from "./textos";

/** Lo que se veía mal en las páginas (#773). Se mira qué regla gana con las hojas de verdad, en una compu baja y en un celular. */
const COMPU: Pantalla = { ancho: 1366, alto: 768 }, GRANDE: Pantalla = { ancho: 1440, alto: 1000 }, CELULAR: Pantalla = { ancho: 390, alto: 844 };
const SITIO = ["src/styles.css", "src/sitio/piezas.css", "src/sitio/marco.css", "src/sitio/portada.css"];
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

describe("la gente", () => {
  it("cada fila es su propia capa: sin movimiento, el aire de los de atrás no les cae encima a los de adelante", () => {
    const fila = poner('<div class="s-gente"><div class="s-fila"></div><div class="s-fila" data-fila="1" data-este></div></div>');
    expect(cascada(SITIO, COMPU)(fila, "isolation")).toBe("isolate");
  });

  it("al anotarse, en la compu la fila sigue centrada, con su lugar vacío en el medio, y los de las puntas se funden en vez de cortarse derecho", () => {
    const gente = poner('<div class="cara"><span class="cara-gente" data-este><span class="cara-fila"></span></span></div>');
    const funde = (p: Pantalla): string | null => cascada(["src/campana/cara/cara.css"], p)(gente, "mask");
    expect(funde(COMPU)).toContain("90deg");
    // En el celular la fila llega hasta el borde de la pantalla: ahí nadie ve el corte.
    expect(funde(CELULAR)).toBeNull();
    // Bajar a otro renglón a los que no entran corría a todos: el lugar vacío ya no quedaba en el medio.
    const fila = gente.querySelector(".cara-fila") as Element;
    expect(cascada(["src/campana/cara/cara.css"], COMPU)(fila, "flex-wrap")).toBeNull();
  });

  it("el nombre entra con aire en su placa del celular dibujado", () => {
    const nombre = poner('<div class="s-pantallas"><div class="s-celu"><b data-este>Nora Flores</b></div></div>');
    expect(px(cascada(SITIO, COMPU)(nombre, "font-size"))).toBeLessThanOrEqual(20);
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

describe("Detalles con la lista sellada", () => {
  const pantalla = (invitar: string): string | null => cascada(["src/juntos/mundo/boton.css"], CELULAR)(poner(`<dialog data-sellado><button class="mu-azulejo" id="mundo-pantalla-detalles" data-este></button><button class="mu-azulejo" id="mundo-invitar" ${invitar}></button></dialog>`), "display");

  it("Que lo vean en su celular sale una sola vez: queda la invitación", () => {
    expect(pantalla("")).toBe("none");
  });

  it("sin invitación que ofrecer, la pantalla sigue", () => {
    expect(pantalla("hidden")).not.toBe("none");
  });
});

describe("la pantalla para proyectar, antes de sellar", () => {
  /** El cuadro de Detalles, con la invitación diciendo algo o no. */
  const cuadro = (clase: string, p: Pantalla): string | null => {
    const este = poner(`<button id="btn-invitar" class="${clase}"></button><dialog><button class="mu-azulejo" id="mundo-pantalla-detalles" data-este></button></dialog>`);
    return cascada(["src/juntos/mundo/boton.css"], p)(este, "display");
  };

  it("en la compu ya está en la cabecera: su cuadro va solo si hay algo que decir", () => {
    expect(cuadro("", COMPU)).toBe("none");
    expect(cuadro("jv-aviso", COMPU)).not.toBe("none");
  });

  it("en el celular la cabecera no lo tiene, y el cuadro va siempre", () => {
    expect(cuadro("", CELULAR)).not.toBe("none");
  });

  it("su cuadro lleva el mismo punto que Detalles", () => {
    expect(deHoy("src/juntos/invitar.css")).toMatch(/jv-aviso:not\(\[hidden\]\)\) :is\([^)]*#mundo-pantalla-detalles[^)]*\)::after/);
  });
});

describe("la cabecera con la letra al 200 %", () => {
  it("el título de la página se achica, así no la ensancha y la cabecera no se corre", () => {
    const titulo = poner('<div class="s-entrada s-puerta"><h1 class="s-titulo" data-este>Privacidad</h1></div>');
    expect(cascada(["src/sitio/piezas.css", "src/sitio/puertas.css", "src/sitio/marco.css"], { ancho: 195, alto: 422 })(titulo, "overflow-wrap")).toBe("anywhere");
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
