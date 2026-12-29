// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { JUEGOS } from "../games/pixi/kit/catalogo";
import { T as DICCIONARIO } from "../i18n";
import { requestedMode } from "../modos/bandera";
import { juegoPedido } from "../sitio/juego-pedido";
import { TEXTOS_SITIO } from "../sitio/textos";
import { htmlDeTurnos } from "../ui/lista-de-turnos";
import redes from "../stellar/deployments.json";
import { TEXTOS as MUNDO } from "../ui/mundo/textos";
import { RANGOS } from "../ui/recomendar";
import { paginaNuevaDelBlog, TEXTOS_DEL_BLOG } from "./cara-nueva";
import { enOrden, enPalabras, leerElBlog, type Entrada, type Idioma } from "./en-el-build";

/** Cada guía contesta su pregunta antes del primer paso, y las dos de repartir temas y de las dinámicas dicen lo que la herramienta hace. */
const RAIZ = process.cwd();
const T = { es: { ...DICCIONARIO.es, ...TEXTOS_SITIO.es }, en: { ...DICCIONARIO.en, ...TEXTOS_SITIO.en } };
const IDIOMAS = ["es", "en"] as const;
const ENTRADAS = leerElBlog(RAIZ), GUIAS = enOrden(ENTRADAS);
const de = (ruta: string): Entrada => GUIAS.find((e) => e.ruta === ruta) as Entrada;
/** La página como la ve un navegador con JavaScript. */
const guia = (ruta: string, i: Idioma): Document => {
  const doc = new DOMParser().parseFromString(paginaNuevaDelBlog(RAIZ, resolve(RAIZ, i === "en" ? "en" : "", "blog", `${de(ruta).rutas[i]}.html`), T), "text/html");
  for (const n of doc.querySelectorAll("noscript")) n.remove();
  return doc;
};
const texto = (n: Element | null | undefined): string => (n?.textContent ?? "").replace(/\s+/g, " ").trim();

/** La carrera ya contesta en su primera pantalla, y la de los premios es para elegir mirando. */
const SIN_RESPUESTA = ["carrera-con-nombres", "premios-para-sorteos"];
/** La pregunta de cada una, como la escribe la gente, y la parte que sigue. */
const PREGUNTAS: Readonly<Record<string, readonly [es: string, en: string]>> = {
  whatsapp: ["¿Cómo hago un sorteo en un grupo de WhatsApp?", "How do I run a giveaway in a WhatsApp group?"],
  luma: ["¿Cómo sorteo solo entre los que vinieron?", "How do I draw only among the people who came?"],
  "google-forms": ["¿Cómo elijo un ganador de un Google Forms?", "How do I pick a winner from a Google Form?"],
  excel: ["¿Cómo sorteo en Excel sin repetir a nadie?", "How do I pick names in Excel with no repeats?"],
  "amigo-secreto": ["¿Cómo hago el sorteo del amigo secreto por WhatsApp?", "How do I draw names for Secret Santa by text?"],
  "tombola-con-nombres": ["¿Cómo sorteo con papelitos para que sea justo?", "How do I draw names from a hat fairly?"],
  "bases-de-un-sorteo": ["¿Necesito bases para un sorteo en Instagram?", "Do I need rules for an Instagram giveaway?"],
  "sorteo-en-instagram": ["¿Tinkazo sortea entre los comentarios?", "Does Tinkazo pick from the comments?"],
  "sorteo-en-una-fiesta": ["¿Cómo hago un sorteo en una fiesta?", "How do I do a door prize drawing at a party?"],
  "sorteo-justo": ["¿Cómo demuestro que mi sorteo fue justo?", "How do I prove my giveaway was fair?"],
  "sorteo-de-temas": ["¿Cómo reparto temas al azar?", "How do I randomly assign topics to students?"],
  "dinamicas-para-sortear": ["¿Cómo hago divertido un sorteo?", "How do I make a prize draw fun?"],
};

describe.each(GUIAS.filter((e) => !SIN_RESPUESTA.includes(e.ruta)).flatMap((e) => IDIOMAS.map((i) => [e.ruta, i] as const)))("la respuesta corta de %s (%s)", (ruta, i) => {
  it("es la pregunta y dos renglones, a la vista y antes del primer paso", () => {
    const doc = guia(ruta, i), parte = doc.getElementById("en-corto"), [primera, ...sigue] = [...doc.querySelectorAll("main > section, main > #en-corto")];
    expect([...(parte?.children ?? [])].map((x) => x.tagName)).toEqual(["H2", "P"]);
    expect(texto(parte?.querySelector("h2"))).toBe(PREGUNTAS[ruta]?.[i === "es" ? 0 : 1]);
    const largo = texto(parte?.querySelector("p")).length;
    expect(largo).toBeGreaterThan(90);
    expect(largo).toBeLessThan(330);
    expect(primera?.classList.contains("bl-mundo")).toBe(true);
    // Lo único que puede ir antes es el renglón para quien venía por otra cosa.
    const antes = sigue.slice(0, sigue.indexOf(parte as Element));
    expect(antes.filter((s) => !s.classList.contains("bl-franja"))).toEqual([]);
    expect(parte?.closest("details, [hidden]")).toBeNull();
  });
});

/**
 * El lado del dibujo de cada paso sale de contar las partes de la página (`.bl-paso:nth-of-type(odd)`, src/blog/cara-nueva.css). Con la
 * respuesta corta contada como una más, en estas guías cambiaban de lado todos los dibujos menos los que no son una escena, y quedaban dos
 * seguidos del mismo lado.
 */
describe.each(GUIAS.filter((e) => !SIN_RESPUESTA.includes(e.ruta) && !["sorteo-de-temas", "dinamicas-para-sortear"].includes(e.ruta)).map((e) => e.ruta))("los pasos de %s", (ruta) => {
  it("no cambian de lado por la respuesta corta", () => {
    expect(guia(ruta, "es").getElementById("en-corto")?.tagName).toBe("DIV");
  });
});

it("en la tómbola y en Google Forms el primer dibujo va a la derecha y el que sigue a la izquierda", () => {
  for (const [ruta, primero, segundo] of [["tombola-con-nombres", "papelitos", "paso-1"], ["google-forms", "formulario", "cerrar"]] as const) {
    const doc = guia(ruta, "es");
    expect([doc.getElementById(primero), doc.getElementById(segundo)].map((p) => p?.matches(".bl-paso:nth-of-type(odd)")), ruta).toEqual([false, true]);
  }
});

describe.each(IDIOMAS)("lo que cambió en las guías que ya estaban (%s)", (i) => {
  const es = i === "es";

  it("la respuesta de las bases, que se lee sola en un buscador, dice que en algunos países hace falta un permiso", () => {
    expect(texto(guia("bases-de-un-sorteo", i).querySelector("#en-corto p"))).toContain(es ? "En algunos países, como México, Colombia o Brasil, además hace falta un permiso." : "In some countries, such as Mexico, Colombia or Brazil, you also need a permit.");
    // Ahí la autorización se le da solo a empresas (docs/legal.md): quien sortea como persona no la puede pedir.
    expect(texto(guia("bases-de-un-sorteo", i).querySelector("#en-corto p"))).toContain(es ? "En Brasil solo lo puede pedir una empresa." : "In Brazil, only a company can apply for one.");
  });

  it("en español la guía de que nadie dude no se llama por la ruleta, y la pregunta queda adentro", () => {
    expect(de("sorteo-justo").es.titulo).toBe("Cómo hacer un sorteo justo, y que cualquiera lo compruebe");
    expect(texto(guia("sorteo-justo", i).querySelector("#ruleta h2"))).toBe(es ? "¿La ruleta de nombres está trucada?" : "Is Wheel of Names rigged?");
  });

  it("amigo secreto contesta también a quien busca un intercambio de regalos", () => {
    if (es) expect([de("amigo-secreto").es.titulo, de("amigo-secreto").es.descripcion].every((t) => t.includes("intercambio"))).toBe(true);
    expect(texto(guia("amigo-secreto", i).querySelector("#otros-nombres p"))).toMatch(es ? /un intercambio de regalos\? Es esto\. También le dicen amigo invisible\./ : /a gift exchange\? This is it\./);
  });

  it("la carrera se prueba con los nombres de uno, sin cuenta: el botón abre el modo que ya no la pide, con la carrera elegida", () => {
    const portada = guia("carrera-con-nombres", i).querySelector("#portada");
    expect([...(portada?.querySelectorAll("a") ?? [])].map((a) => [a.getAttribute("href"), a.classList.contains("bl-tecla")])).toContainEqual(["/?stand&juego=race", false]);
    expect(juegoPedido(new URL("/?stand&juego=race", "https://tinkazo.app").search)).toBe("race");
    if (!es) expect(texto(portada?.querySelector("p"))).toMatch(/^A name picker with llamas\. Everyone gets a llama,/);
  });

  it("al lado de ese botón dice que es un ensayo, qué se hace al llegar y que no vale como sorteo", () => {
    const boton = guia("carrera-con-nombres", i).querySelector("#portada > a.bl-boton");
    expect(texto(boton)).toBe(es ? "Ensayá con tus nombres" : "Practice with your names");
    expect(texto(boton?.nextElementSibling)).toBe(es ? "Abre una ronda de ejemplo: escribí dos nombres y tocá Empezar la ronda. No vale como sorteo." : "It opens a sample round: type two names and tap Start the round. It does not count as a draw.");
    expect(texto(boton?.nextElementSibling)).toContain(DICCIONARIO[i].standEmpezar);
  });

  it("la respuesta de cómo demostrarlo pide decir antes de qué lugar y de qué día sale el número", () => {
    expect(texto(guia("sorteo-justo", i).querySelector("#en-corto p"))).toContain(es ? "avisá ahí mismo de qué lugar público y de qué día va a salir el número" : "say in that same message which public source and which day the number will come from");
  });

  it("la respuesta de Luma dice qué pasa si nadie escaneó los QR", () => {
    expect(texto(guia("luma", i).querySelector("#en-corto p"))).toContain(es ? "Si no, tocá a quien no fue y queda afuera." : "If not, tap anyone who did not come to leave them out.");
  });
});

it("en la portada van WhatsApp, Excel y la fiesta", () => {
  expect(GUIAS.filter((e) => e.desde.includes("index")).map((e) => e.ruta).sort()).toEqual(["excel", "sorteo-en-una-fiesta", "whatsapp"]);
});

it("a cada guía se llega desde otra: ninguna queda solo en la lista", () => {
  const nombradas = new Set(GUIAS.flatMap((e) => e.hermanas));
  expect(GUIAS.map((e) => e.ruta).filter((ruta) => !nombradas.has(ruta))).toEqual([]);
});

it("la dirección de cada guía entra en un renglón de su foto para compartir", () => {
  // La tecla de la foto mide 860 px con letra de 36: entran 47 letras, y con una más se parte en un guion.
  for (const e of GUIAS) for (const i of IDIOMAS) expect(`tinkazo.app${i === "en" ? "/en" : ""}/blog/${e.rutas[i]}`.length, e.rutas[i]).toBeLessThanOrEqual(47);
});

describe.each(IDIOMAS)("se entra con Google antes, y no con la gente mirando (%s)", (i) => {
  it.each([["sorteo-de-temas", "#paso-1", /^Antes de clase, tocá Sortear los turnos, entrá con Google/, /^Before class, tap Draw the turns, sign in with Google/], ["dinamicas-para-sortear", "#con-pantalla", /Antes de que llegue la gente, entrá con Google/, /Before people arrive, sign in with Google/]] as const)("%s lo dice una vez, en su lugar", (ruta, lugar, es, en) => {
    const doc = guia(ruta, i);
    expect([...doc.querySelectorAll(`${lugar} p`)].some((p) => (i === "es" ? es : en).test(texto(p)))).toBe(true);
    expect(texto(doc.querySelector("main")).match(/Google/g)).toHaveLength(1);
  });
});

describe.each(IDIOMAS)("quién la hizo (%s)", (i) => {
  it.each(GUIAS.map((e) => e.ruta))("%s lo dice una vez, al pie, con su fecha y el botón para saber más", (ruta) => {
    const doc = guia(ruta, i), pies = doc.querySelectorAll(".bl-quien"), dia = enPalabras(de(ruta).actualizado, i);
    expect(pies).toHaveLength(1);
    expect(doc.querySelector("main")?.lastElementChild).toBe(pies[0]);
    expect(texto(pies[0]?.querySelector("p"))).toBe(i === "es" ? `La hicimos en Tinkazo, tres personas en Bolivia. Al día el ${dia}.` : `Made at Tinkazo, by three people in Bolivia. Up to date as of ${dia}.`);
    const boton = pies[0]?.querySelector("a");
    expect([boton?.getAttribute("href"), texto(boton), boton?.classList.contains("s-boton")]).toEqual(["/historia.html#quien", TEXTOS_DEL_BLOG[i].quienes, true]);
  });

  it("la lista no lo lleva, y el lugar al que va el botón existe", () => {
    const lista = paginaNuevaDelBlog(RAIZ, resolve(RAIZ, i === "en" ? "en" : "", "blog/index.html"), T);
    expect(lista).not.toContain("bl-quien");
    expect(new DOMParser().parseFromString(readFileSync("historia.html", "utf8"), "text/html").getElementById("quien")).not.toBeNull();
  });
});

describe.each(IDIOMAS)("la guía de repartir temas (%s)", (i) => {
  const es = i === "es", doc = guia("sorteo-de-temas", i);

  it("cada tecla abre la herramienta con Turnos elegido", () => {
    const teclas = [...doc.querySelectorAll("a.bl-tecla")];
    expect(teclas).toHaveLength(3);
    for (const a of teclas) {
      expect([a.getAttribute("href"), a.hasAttribute("data-a-la-herramienta")]).toEqual(["/?modo=turnos#sortear", true]);
      expect(requestedMode(new URL(a.getAttribute("href") ?? "", "https://tinkazo.app").search)).toBe("turnos");
    }
  });

  it("nombra los botones como se llaman en la herramienta", () => {
    const negritas = [...doc.querySelectorAll(".bl-paso p b")].map(texto);
    expect(negritas).toEqual([texto(doc.querySelector("#paso-1 a.bl-tecla")), DICCIONARIO[i].modoTurnos, MUNDO[i].sortearTurnos.replace("{n}", "30"), MUNDO[i].comprobar, DICCIONARIO[i].turnsCopy]);
  });

  it("los nombres se cargan con Turnos ya elegido: el botón está donde se cargan, y el paso siguiente vuelve a esa pestaña", () => {
    expect(doc.querySelectorAll("#paso-1 a.bl-tecla[href='/?modo=turnos#sortear']")).toHaveLength(1);
    expect(doc.querySelector("#paso-2 a")).toBeNull();
    expect(texto(doc.querySelector("#paso-2 p"))).toMatch(es ? /^Volvé a esa pestaña/ : /^Go back to that tab/);
  });

  it("la respuesta corta sirve también con menos temas que alumnos", () => {
    expect(texto(doc.querySelector("#en-corto p"))).toContain(es ? "Si hay menos temas que alumnos, van de a grupos: los turnos 1 al 5 con el tema 1, y así." : "With fewer topics than students, go in groups: turns 1 to 5 get topic 1, and so on.");
  });

  it("promete lo que se copia: un nombre por fila, con su número, como en el dibujo", () => {
    const paso = doc.querySelector("#paso-3"), caja = document.createElement("div");
    caja.innerHTML = htmlDeTurnos(["Hugo", "Maya", "Omar", "Sara"], [1, 2, 3, 0]);
    expect(caja.querySelector<HTMLElement>("[data-copiar-orden]")?.dataset.orden?.split("\n")).toEqual([...(paso?.querySelectorAll("svg .fila") ?? [])].map(texto));
    expect(texto(paso?.querySelector("p"))).toContain(es ? "Cada nombre cae en su fila, con su número" : "Each name lands on its own row, with its number");
  });

  it("dice los dos topes: el de la ruleta y el del modo Prueba", () => {
    const cuantos = texto([...doc.querySelectorAll(".bl-dudas li")].find((li) => texto(li.querySelector("h3")) === (es ? "¿Cuántos entran?" : "How many fit?"))?.querySelector("p"));
    expect(cuantos.match(/\d+/g)?.map(Number)).toEqual([RANGOS.wheel?.maximo, redes.testnet.maxWinners]);
  });

  it("los nombres duran lo que la pestaña: pide dejarla abierta", () => {
    expect(texto(doc.querySelector("#paso-1 p"))).toContain(es ? "dejá esa pestaña abierta" : "keep that tab open");
  });

  it("a mano alcanza para toda la clase: tantos números como nombres, con la misma cuenta que la tabla", () => {
    const pasos = [...doc.querySelectorAll("#a-mano ol > li")].map(texto);
    expect(pasos[0]).toContain(es ? "un número de tema por persona" : "one topic number per person");
    const [alumnos, temas] = (pasos[1]?.match(/\d+/g) ?? []).map(Number), fila = texto(doc.querySelectorAll("#cuentas tbody th")[1]);
    expect(fila.match(/\d+/g)?.map(Number)).toEqual([alumnos, temas]);
    expect((alumnos ?? 0) / (temas ?? 1)).toBe(5);
    expect(pasos[1]).toContain(es ? "van cinco papelitos de cada número" : "put in five slips of each number");
    expect(pasos[2]).toContain(es ? "la misma cantidad en las dos bolsas" : "the same number in both bags");
  });

  it("a mano se saca sin mirar, y mejor si es alguien que no participa, como en la guía de la tómbola", () => {
    const pasos = [...doc.querySelectorAll("#a-mano ol > li")].map(texto);
    expect(pasos[3]).toMatch(es ? /^Sin mirar, .*Mejor si no es de la clase/ : /^Without looking, .*It is best if they are not in the class/);
    expect(texto(guia("tombola-con-nombres", i).querySelector("#paso-3 p"))).toContain(es ? "alguien que no participa" : "someone who is not in the draw");
  });

  it("nadie gana: no hay nadie en dorado", () => {
    expect(doc.querySelectorAll('main image[href*="-gana"], main image[data-llega*="-gana"], main .bl-oro')).toHaveLength(0);
  });

  it("la hoja tiene treinta renglones numerados, con sus cuatro columnas, y se imprime sola en una página", () => {
    const hoja = doc.querySelector("#hoja table"), filas = [...(hoja?.querySelectorAll("tbody tr") ?? [])];
    expect([...(hoja?.querySelectorAll("thead th") ?? [])].map(texto)).toEqual(es ? ["Turno", "Nombre", "Tema", "Fecha"] : ["Turn", "Name", "Topic", "Date"]);
    expect(filas.map((f) => texto(f.querySelector("th")))).toEqual(Array.from({ length: 30 }, (_, k) => String(k + 1)));
    for (const f of filas) expect(f.children).toHaveLength(4);
    expect(doc.querySelector("#hoja button[data-imprimir]")).not.toBeNull();
    const css = [...doc.querySelectorAll("style")].map((s) => s.textContent ?? "").join("");
    expect(css).toContain("body > :not(main), .blog > :not(.te-hoja), .te-hoja > :not(.te-papel) { display: none !important; }");
  });
});

/** Una tabla que en el celular se vuelve tarjetas: sin sus papeles, el lector de pantalla deja de leerla como tabla, y sin el nombre de la columna no se sabe qué es cada celda. */
describe.each([["sorteo-de-temas", "#cuentas", 4], ["dinamicas-para-sortear", "#elegir", 5]].flatMap(([ruta, donde, filas]) => IDIOMAS.map((i) => [ruta, i, donde, filas] as [string, Idioma, string, number])))("la tabla de %s (%s)", (ruta, i, donde, cuantas) => {
  it("se lee como tabla, y cada celda dice su columna", () => {
    const tabla = guia(ruta, i).querySelector(`${donde} table.bl-tabla.tarjetas`), papel = (que: string): (string | null)[] => [...new Set([...(tabla?.querySelectorAll(que) ?? [])].map((x) => x.getAttribute("role")))];
    expect([tabla?.getAttribute("role"), papel("thead, tbody"), papel("tr"), papel("thead th"), papel("tbody th"), papel("td")]).toEqual(["table", ["rowgroup"], ["row"], ["columnheader"], ["rowheader"], ["cell"]]);
    const columnas = [...(tabla?.querySelectorAll("thead th") ?? [])].map(texto).slice(1), filas = [...(tabla?.querySelectorAll("tbody tr") ?? [])];
    expect(filas).toHaveLength(cuantas);
    for (const f of filas) expect([...f.querySelectorAll("td")].map((c) => texto(c.querySelector("small.bl-col")))).toEqual(columnas);
  });
});

describe.each(IDIOMAS)("la guía de las dinámicas (%s)", (i) => {
  const es = i === "es", doc = guia("dinamicas-para-sortear", i), fichas = (donde: string): Element[] => [...doc.querySelectorAll(`${donde} .bl-fichas > li`)];

  it("son doce, numeradas de corrido: seis sin pantalla, con qué decir, y seis con su foto y su botón", () => {
    const sin = fichas("#sin-pantalla"), con = fichas("#con-pantalla");
    expect([...sin, ...con].map((f) => Number.parseInt(texto(f.querySelector("h3")), 10))).toEqual(Array.from({ length: 12 }, (_, k) => k + 1));
    expect([sin.length, con.length]).toEqual([6, 6]);
    for (const f of sin) expect(texto(f)).toContain(es ? "Qué decir:" : "What to say:");
    for (const f of con) {
      const foto = f.querySelector("img");
      expect(foto?.getAttribute("alt")).toBeTruthy();
      for (const ruta of [foto?.getAttribute("src"), ...(foto?.getAttribute("srcset") ?? "").split(", ").map((x) => x.split(" ")[0])]) expect(existsSync(`public${ruta}`), String(ruta)).toBe(true);
      expect(f.querySelectorAll("a.bl-boton")).toHaveLength(1);
    }
  });

  it("los topes de gente son los de la herramienta, y cada botón abre su juego", () => {
    const topes = ["race", "wheel", "trompo", "sapo", "pinata", "toborochi"] as const, con = fichas("#con-pantalla");
    expect(con.map((f) => Number(/\d+/.exec(texto(f.querySelector(".bl-dato")))?.[0]))).toEqual(topes.map((j) => RANGOS[j]?.maximo ?? JUEGOS.find((x) => x.id === j)?.rango.maximo));
    expect(con.map((f) => f.querySelector("a.bl-boton")?.getAttribute("href"))).toEqual(["/?demo=race", "/ruleta-de-nombres.html", "/?demo=trompo", "/?demo=sapo", "/?demo=pinata", "/?demo=toborochi"]);
    expect(texto(con[0]?.querySelector(".bl-dato"))).toContain((RANGOS.race?.ideal ?? []).join(es ? " a " : " to "));
  });

  it("la tabla no manda a la ruleta a más gente de la que entra", () => {
    const filas = [...doc.querySelectorAll("#elegir tbody tr")].map((f) => [texto(f.querySelector("th")), texto(f)] as const).filter(([, todo]) => /ruleta|wheel/i.test(todo));
    expect(Number(filas[0]?.[0].match(/\d+/g)?.at(-1))).toBe(RANGOS.wheel?.maximo);
  });

  it("promete qué decir y cuánto dura solo de las seis que lo traen", () => {
    const { resumen, descripcion } = de("dinamicas-para-sortear")[i];
    expect(resumen).toContain(es ? "Seis sin pantalla, con qué decir en cada una" : "Six with no screen, with what to say for each");
    expect(descripcion).toContain(es ? "seis sin pantalla, con qué decir y cuánto duran" : "six with no screen, with what to say and how long they take");
    for (const f of fichas("#sin-pantalla").filter((_, k) => k !== 1)) expect(texto(f.querySelector(".bl-dato"))).toMatch(es ? / minutos/ : / minutes/);
  });

  it("los nombres duran lo que la pestaña: pide dejarla abierta", () => {
    expect(texto(doc.querySelector("#con-pantalla > p"))).toContain(es ? "dejá esa pestaña abierta" : "keep that tab open");
  });

  it("los gajos se dicen como en la herramienta: con pocas personas cada una tiene varios", () => {
    expect(texto(fichas("#con-pantalla")[1]?.querySelector(".bl-dato"))).toContain(es ? "Hasta 24, cada gajo es una persona." : "Up to 24, each slice is one person.");
  });

  it("en la piñata se entiende quién gana", () => {
    expect(texto(fichas("#con-pantalla")[4])).toMatch(es ? /le toca la estrella y gana\./ : /gets the star and wins\./);
  });

  it("lo que recomienda la tabla está más abajo, con el mismo nombre", () => {
    const nombres = [...fichas("#sin-pantalla"), ...fichas("#con-pantalla")].map((f) => texto(f.querySelector("h3")).replace(/^\d+\. /, "").toLowerCase());
    for (const celda of doc.querySelectorAll("#elegir td > span")) expect(nombres.some((n) => n.startsWith(texto(celda).toLowerCase())), texto(celda)).toBe(true);
  });
});
