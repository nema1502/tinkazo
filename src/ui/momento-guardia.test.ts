// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { T } from "../i18n";
import "../games/lore";
import {
  type Aparicion,
  type Guardia,
  type Pendiente,
  LO_QUE_HOY_NO_CUMPLE,
  REGLAS_QUE_ESCONDEN,
  SHOW_DEL_SORTEO,
  abrirGuardia,
  comprobarElMomento,
  problemasDeLaLista,
  recorrerElToque,
} from "./ayuda-de-pruebas-momento";

/**
 * La guardia del momento del sorteo (`ayuda-de-pruebas-momento.ts`) ve cada cosa que la regla no deja aparecer después del toque,
 * deja pasar lo que vale (lo que ya se veía, el desbloqueo de una llave preparada, la billetera antes del show, el show mismo), y
 * la lista de lo que hoy no cumple solo puede achicarse.
 */

let guardia: Guardia | null = null;
const abrir = (o: Parameters<typeof abrirGuardia>[0] = {}): Guardia => (guardia = abrirGuardia(o));
/** Los avisos del observador llegan en una microtarea: se espera a que pasen. */
const calma = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  guardia?.soltar();
  guardia = null;
  document.body.innerHTML = "";
});

describe("lo que la guardia ve", () => {
  it("una ventana de la página que aparece, una sola vez aunque tenga fondo y tarjeta", async () => {
    const g = abrir();
    document.body.innerHTML = `<div class="modal-back"><div role="dialog" aria-modal="true">Hola</div></div>`;
    await calma();
    expect(g.soltar().map((a) => a.que)).toEqual(["dialogo"]);
  });

  it("una ventana que ya se veía antes del toque no es nueva, y una escondida que se muestra sí", async () => {
    document.body.innerHTML = `<div role="dialog" id="vieja">Antes</div><div role="dialog" id="escondida" hidden>Después</div>`;
    const g = abrir();
    (document.getElementById("escondida") as HTMLElement).hidden = false;
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([expect.stringContaining("#escondida")]);
  });

  it("window.open, alert, confirm, prompt, compartir y los permisos", async () => {
    const g = abrir();
    window.open("https://example.org");
    window.alert("hola");
    window.confirm("¿seguro?");
    window.prompt("¿nombre?");
    await navigator.share({ url: "https://example.org" }).catch(() => undefined);
    await (globalThis as unknown as { Notification: { requestPermission: () => Promise<string> } }).Notification.requestPermission();
    expect(g.soltar().map((a) => a.que)).toEqual(["ventana", "alerta", "alerta", "alerta", "compartir", "permiso"]);
  });

  it("crear una llave siempre, y pedir una sin preparar; con la llave preparada, el desbloqueo vale", async () => {
    const sin = abrir();
    await navigator.credentials.create({}).catch(() => undefined);
    await navigator.credentials.get({}).catch(() => undefined);
    expect(sin.soltar().map((a) => a.que)).toEqual(["crear-llave", "llave-sin-preparar"]);
    const con = abrir({ llavePreparada: true });
    await navigator.credentials.get({}).catch(() => undefined);
    expect(con.soltar()).toEqual([]);
    expect(con.desbloqueos).toBe(1);
  });

  it("con la llave preparada vale un solo desbloqueo: el segundo se anota", async () => {
    const g = abrir({ llavePreparada: true });
    await navigator.credentials.get({}).catch(() => undefined);
    await navigator.credentials.get({}).catch(() => undefined);
    expect(g.soltar().map((a) => a.que)).toEqual(["desbloqueo-de-mas"]);
    expect(g.desbloqueos).toBe(1);
  });

  it("un cambio de página: una ruta nueva o un enlace a otra página", async () => {
    const g = abrir();
    history.pushState(null, "", "#sortear");
    history.pushState(null, "", "/otra.html");
    const a = document.createElement("a");
    a.href = "/compra.html";
    document.body.append(a);
    a.click();
    expect(g.soltar().map((x) => x.que)).toEqual(["pagina", "pagina"]);
    history.replaceState(null, "", "/");
  });

  it("una oferta o un pago nuevo a la vista, y no un botón cualquiera", async () => {
    const g = abrir();
    document.body.innerHTML = `<button>Volver</button><button>Ver el comprobante</button><button>Comprá sorteos</button><a href="#">Usar un cupón</a><button>Pay the prize</button>`;
    await calma();
    expect(g.soltar().map((a) => a.que)).toEqual(["oferta", "oferta", "oferta"]);
  });

  it("un marco nuevo o una carga nueva en uno que ya estaba se anota, y el que ya estaba quieto no", async () => {
    document.body.innerHTML = `<iframe id="viejo"></iframe><iframe id="quieto" src="/ya-estaba"></iframe>`;
    const g = abrir();
    (document.getElementById("viejo") as HTMLIFrameElement).src = "/aviso-viejo";
    document.body.insertAdjacentHTML("beforeend", `<iframe id="aviso-ingreso" src="/aviso"></iframe>`);
    await calma();
    expect(g.soltar().map((a) => [a.que, a.detalle])).toEqual([
      ["marco", expect.stringContaining("#viejo")],
      ["marco", expect.stringContaining("#aviso-ingreso")],
    ]);
  });

  it("un marco que se crea vacío y después carga su dirección se anota dos veces: al aparecer y al cargar", async () => {
    const g = abrir();
    const marco = document.createElement("iframe");
    marco.id = "tarde";
    document.body.append(marco);
    await calma();
    marco.src = "/aviso-tarde";
    await calma();
    expect(g.soltar().map((a) => [a.que, a.detalle])).toEqual([
      ["marco", expect.stringContaining("#tarde")],
      ["marco", expect.stringContaining("/aviso-tarde")],
    ]);
  });

  /** Las ofertas que ya se conocen se miran siempre, digan lo que digan. */
  const CONOCIDAS = ["cupoOfSumar", "cupoOfSumarPaquete", "evnSumarA", "evnSumarT", "evnCreadoSumar", "planTitle", "planBtn", "planRenovar", "planPaga", "altaPrimerPaquete"];

  async function checkOffers(texts: Record<"es" | "en", Record<string, unknown>>) {
    // Buscamos indicios en las plantillas, sin usar la regla de la guardia. Basta un idioma para probar los dos.
    const offer = (text: string) =>
      /\{sorteos\} (por|for) \{precio\}|^(sumar|add) \{s\} (a|to) \{e\}/i.test(text) ||
      /\b(sumá|sumar|sumarle|sumale|add) (más |more |\d+ |\{n\} )?(sorteos|draws)\b/i.test(text) ||
      /^(plan del equipo|team plan|renovar el plan|renew the plan|comprá |buy |upgrade)/i.test(text) ||
      /^(pagá|pagar|pay) (\d|\{precio\}|US\$)/i.test(text);
    const claves = Object.keys(texts.es).filter((key) => {
      const es = texts.es[key];
      const en = texts.en[key];
      return typeof es === "string" && typeof en === "string" && (CONOCIDAS.includes(key) || offer(es) || offer(en));
    });
    // Los datos que lleva cada texto, armados como en el sitio: los sorteos del paquete y su precio.
    const conDatos = (texto: string, l: "es" | "en"): string =>
      texto
        .replace(/\{sorteos\}/g, l === "es" ? "3 sorteos oficiales" : "3 Live draws")
        .replace(/\{precio\}/g, l === "es" ? "3 dólares" : "US$3")
        .replace(/\{s\}/g, l === "es" ? "Café" : "Coffee")
        .replace(/\{e\}/g, l === "es" ? "Evento" : "Event")
        .replace(/\{[^}]+\}/g, "5");
    const ofertas = (["es", "en"] as const).flatMap((l) => claves.map((k) => conDatos(String(texts[l][k]), l)));
    const g = abrir();
    for (const o of ofertas) {
      const b = document.createElement("button");
      b.textContent = o;
      document.body.append(b);
    }
    await calma();
    expect(g.soltar().map((a) => a.detalle.replace(/^button "(.*)"$/, "$1"))).toEqual(ofertas.map((o) => o.slice(0, 70)));
    return claves;
  }

  it("cada forma de ofrecer más sorteos, un plan o un pago, con los textos del sitio en los dos idiomas", async () => {
    const claves = await checkOffers(T);
    expect(claves).toEqual(expect.arrayContaining(CONOCIDAS));
  });

  it("falla si a una oferta conocida le cambian las palabras por otras que la guardia no reconoce", async () => {
    await expect(checkOffers({ es: { planBtn: "Quiero más" }, en: { planBtn: "I want more" } })).rejects.toThrow(/Quiero más/);
  });

  it("una clave nueva entra por el texto de la oferta y no por su nombre", async () => {
    const keys = await checkOffers({
      es: { banner: "Sumá 5 sorteos", volver: "Volver" },
      en: { banner: "Add more draws", volver: "Back" },
    });
    expect(keys).toEqual(["banner"]);
  });

  it("las otras formas de ofrecer, en los dos idiomas, y no un botón cualquiera", async () => {
    // Las ofertas son formas de decirlo que la regla tiene que reconocer aunque el sitio no las use hoy: van escritas. Los botones
    // comunes, que nunca son una oferta, salen de los textos del sitio.
    const ofertas = ["Sumá 5 sorteos", "Add more draws", "Upgrade", "Ver precios", "Ver los planes", "See plans"];
    const claves = ["momVolver", "impClose", "salaCerrar", "againSin", "winnersMas", "winnersMenos", "partSumar", "partSumarTurno"];
    const comunes = (["es", "en"] as const).flatMap((l) => claves.map((k) => String(T[l][k]).replace(/\{nombre\}/g, "Ana")));
    expect(comunes.every((c) => c.length > 3)).toBe(true);
    comunes.push("Ver el comprobante", "Sortear de nuevo", "Sumar a un evento");
    const g = abrir();
    for (const o of [...comunes, ...ofertas]) {
      const b = document.createElement("button");
      b.textContent = o;
      document.body.append(b);
    }
    await calma();
    expect(g.soltar().map((a) => a.detalle.replace(/^button "(.*)"$/, "$1"))).toEqual(ofertas);
  });

  it("una pregunta que no viene en una ventana, y no una que ya estaba", async () => {
    document.body.innerHTML = `<p id="vieja">¿Estás en la lista?</p><p id="cambia">Listo</p>`;
    const g = abrir();
    (document.getElementById("cambia") as HTMLElement).textContent = "¿Querés guardar tu cuenta para la próxima?";
    const nueva = document.createElement("p");
    nueva.textContent = "Save your account first?";
    document.body.append(nueva);
    const dicho = document.createElement("p");
    dicho.textContent = "Se guarda solo.";
    document.body.append(dicho);
    await calma();
    expect(g.soltar().map((a) => [a.que, a.detalle])).toEqual([
      ["pregunta", expect.stringContaining("#cambia")],
      ["pregunta", expect.stringContaining("Save your account")],
    ]);
  });

  it("una pregunta en cualquier texto a la vista y en cualquier oración, sin contar sus botones", async () => {
    const g = abrir();
    document.body.innerHTML =
      `<div id="bloque">Listo. ¿Querés guardar tu cuenta?</div>` +
      `<span id="sueltas">Se guarda solo. Save it for next time?</span>` +
      `<h3 id="titulo">¿Otra vuelta?</h3>` +
      `<label id="rotulo">¿Nombre?</label>` +
      `<div id="con-boton">Sin pregunta <button>¿Seguir?</button></div>`;
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([
      expect.stringContaining("#bloque"),
      expect.stringContaining("#sueltas"),
      expect.stringContaining("#titulo"),
      expect.stringContaining("#rotulo"),
    ]);
  });

  it("una pregunta escondida que se muestra no cuenta solo si es la traducción conocida de la que decía, y cualquier otra sí", async () => {
    // Las dos lenguas de la misma clave del diccionario son una traducción conocida: lo demás es una pregunta nueva.
    const ES = T.es.loreTinkazoQ as string;
    const EN = T.en.loreTinkazoQ as string;
    expect(ES).toMatch(/¿/);
    document.body.innerHTML =
      `<div id="oculto" style="display:none"><p id="ya">${ES}</p><p id="tradu">${ES}</p><p id="otra-clave">${ES}</p><p id="otra-pregunta">${ES}</p></div>`;
    const g = abrir();
    (document.getElementById("oculto") as HTMLElement).style.display = "block";
    (document.getElementById("tradu") as HTMLElement).textContent = EN;
    (document.getElementById("otra-clave") as HTMLElement).textContent = T.en.loreDrandQ as string;
    (document.getElementById("otra-pregunta") as HTMLElement).textContent = "¿Querés preparar este aparato?";
    const nueva = document.createElement("p");
    nueva.textContent = "¿Querés guardar tu cuenta?";
    document.body.append(nueva);
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([
      expect.stringContaining("#ya"),
      expect.stringContaining("#otra-clave"),
      expect.stringContaining("#otra-pregunta"),
      expect.stringContaining("¿Querés guardar tu cuenta?"),
    ]);
  });

  it("una pregunta nueva en un elemento que ya tenía otra se anota", async () => {
    document.body.innerHTML = `<p id="cambia">¿Estás en la lista?</p>`;
    const g = abrir();
    (document.getElementById("cambia") as HTMLElement).textContent = "¿Querés preparar este aparato?";
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([expect.stringContaining("#cambia")]);
  });

  it("una pregunta escrita directo en un aside, un main, un output, un code o un elemento personalizado", async () => {
    const g = abrir();
    document.body.innerHTML =
      `<aside id="en-aside">¿Querés guardar tu cuenta?</aside>` +
      `<main id="en-main">¿Seguimos?</main>` +
      `<output id="en-output">¿Cuántos ganan?</output>` +
      `<code id="en-code">¿De dónde viene?</code>` +
      `<mi-pieza id="en-pieza">¿Otra vuelta?</mi-pieza>`;
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([
      expect.stringContaining("#en-aside"),
      expect.stringContaining("#en-main"),
      expect.stringContaining("#en-output"),
      expect.stringContaining("#en-code"),
      expect.stringContaining("#en-pieza"),
    ]);
  });

  it("una pregunta en un enlace, en una tarjeta clicable o dentro de ellos se anota, y el rótulo de un button no", async () => {
    const g = abrir();
    document.body.innerHTML =
      `<a href="#" id="enlace">¿Querés guardar tu cuenta?</a>` +
      `<a href="#" id="otro-enlace"><p id="en-el-enlace">¿Querés guardar tu cuenta?</p></a>` +
      `<div role="button" id="tarjeta">¿Otra vuelta?</div>` +
      `<div role="button" id="tarjeta-con-texto"><span id="en-la-tarjeta">¿Otra vuelta?</span></div>` +
      `<button id="boton">¿Seguir?</button>` +
      `<button id="boton-con-texto"><span>¿Seguir?</span></button>`;
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([
      expect.stringContaining("#enlace"),
      expect.stringContaining("#en-el-enlace"),
      expect.stringContaining("#tarjeta"),
      expect.stringContaining("#en-la-tarjeta"),
    ]);
  });

  it("las preguntas del relator del estadio no cuentan, pero el resto del show se mira como cualquier otro texto", async () => {
    const g = abrir({ parteDelShow: SHOW_DEL_SORTEO });
    document.body.innerHTML =
      `<div id="stadium"><div id="commentary" role="status">¿Listos? ¿Cae o no cae?</div></div>` +
      `<div id="commentary-sr">¿Quién llega arriba?</div>` +
      `<div class="espera"><p id="en-la-espera">¿Listos para sortear?</p></div>` +
      `<div class="game-card"><p id="en-la-tarjeta">¿Cómo se juega?</p></div>` +
      `<div class="cortina" id="la-cortina">¿Seguimos?</div>` +
      `<div class="pantalla"><h3 id="en-la-grande">¿Otro premio?</h3></div>`;
    await calma();
    expect(g.soltar().filter((a) => a.que === "pregunta").map((a) => a.detalle)).toEqual([
      expect.stringContaining("#en-la-espera"),
      expect.stringContaining("#en-la-tarjeta"),
      expect.stringContaining("#la-cortina"),
      expect.stringContaining("#en-la-grande"),
    ]);
  });

  it("lo que la hoja de estilos del sitio esconde (la tarjeta final de la demo) no aparece, y las reglas son las de styles.css", async () => {
    const hoja = readFileSync(join(process.cwd(), "src/styles.css"), "utf8").replace(/\r\n/g, "\n");
    for (const regla of REGLAS_QUE_ESCONDEN) expect(hoja, regla).toContain(regla);
    document.body.innerHTML = `<div class="demo-fin"><h3>Así de fácil. ¿Lo hacemos con tu lista?</h3></div>`;
    const g = abrir();
    (document.body.firstElementChild as HTMLElement).insertAdjacentHTML("afterbegin", `<p id="nueva">¿Querés guardar?</p>`);
    await calma();
    expect(g.soltar()).toEqual([]);
    // Y la misma tarjeta fuera de .demo-fin sí se anota: la regla es de la hoja, no de la guardia.
    const otra = abrir();
    document.body.insertAdjacentHTML("beforeend", `<div class="otra"><h3>¿Lo hacemos con tu lista?</h3></div>`);
    await calma();
    expect(otra.soltar().map((a) => a.que)).toEqual(["pregunta"]);
  });

  it("el título de la tarjeta de la historia, que sale con el resultado, no es una pregunta nueva, y su enlace tampoco una oferta", async () => {
    document.body.innerHTML = `<div id="lore-box" style="display:none"></div>`;
    const g = abrir({ parteDelShow: SHOW_DEL_SORTEO });
    const caja = document.getElementById("lore-box") as HTMLElement;
    caja.innerHTML = `<p class="kicker">Historia</p><h3 class="lore-q">${T.es.loreTinkazoQ}</h3><p class="lore-a">Sale de un cuento.</p><a class="mono lore-src" href="#fuente">Fuente</a>`;
    caja.style.display = "block";
    await calma();
    expect(g.soltar()).toEqual([]);
  });

  it("con teclas: true, las teclas del control de presentación que tocan algo con el cartel quieto se anotan, y las que no tocan nada no", async () => {
    document.body.innerHTML = `<section id="sec-draw"><div id="winner-box" style="display:block"><button class="primary" id="btn-again-sin" type="button">Siguiente premio</button></div></section>`;
    const boton = document.getElementById("btn-again-sin") as HTMLElement;
    let toques = 0;
    boton.addEventListener("click", () => toques++);
    // Sin lugar en la pantalla (jsdom no mide), el botón no está a la vista y las teclas no hacen nada.
    const sinMedir = abrir({ teclas: true });
    sinMedir.teclas("sin medir");
    expect(sinMedir.soltar()).toEqual([]);
    expect(toques).toBe(0);
    // Con el botón entero a la vista y todo quieto, tocan: es lo que la guardia tiene que ver.
    Object.defineProperty(boton, "getBoundingClientRect", { value: () => ({ x: 10, y: 10, top: 10, left: 10, width: 200, height: 40, bottom: 50, right: 210, toJSON: () => ({}) }) });
    const g = abrir({ teclas: true });
    g.teclas("con el botón a la vista");
    const apariciones = g.soltar();
    expect(apariciones.length).toBeGreaterThan(0);
    expect(apariciones.every((a) => a.que === "teclas")).toBe(true);
    expect(apariciones[0]?.detalle).toMatch(/^con el botón a la vista: clic en button#btn-again-sin/);
    expect(toques).toBeGreaterThan(0);
  });

  it("sin teclas: true, la guardia no pone ninguna escucha ni aprieta nada", () => {
    document.body.innerHTML = `<button class="primary" id="btn-again-sin" type="button">Siguiente premio</button>`;
    const g = abrir();
    g.teclas("nada");
    expect(g.soltar()).toEqual([]);
  });

  it("un aria-hidden en un ancestro lo esconde igual que en el auditor, y al sacarlo se ve", async () => {
    document.body.innerHTML = `<div id="tapa" aria-hidden="true"><div role="dialog" id="adentro">Hola</div><button id="oferta">Comprá sorteos</button><p id="pregunta">¿Querés guardar?</p></div>`;
    const g = abrir();
    expect(g.apariciones).toEqual([]);
    (document.getElementById("tapa") as HTMLElement).removeAttribute("aria-hidden");
    await calma();
    expect(g.soltar().map((a) => a.que)).toEqual(["dialogo", "oferta", "pregunta"]);
  });

  it("adentro de un shadow root abierto: una ventana, una oferta, una pregunta y un marco se anotan", async () => {
    const huesped = document.createElement("div");
    document.body.append(huesped);
    const raiz = huesped.attachShadow({ mode: "open" });
    const g = abrir();
    raiz.innerHTML =
      `<div role="dialog" id="s-ventana">Hola</div><button id="s-oferta">Comprá sorteos</button><p id="s-pregunta">¿Querés guardar?</p><iframe id="s-marco" src="/aviso"></iframe>`;
    await calma();
    expect(g.soltar().map((a) => [a.que, a.detalle])).toEqual([
      ["dialogo", expect.stringContaining("#s-ventana")],
      ["marco", expect.stringContaining("#s-marco")],
      ["oferta", expect.stringContaining("#s-oferta")],
      ["pregunta", expect.stringContaining("#s-pregunta")],
    ]);
  });

  it("un shadow root que ya estaba a la vista antes del toque no es nuevo", async () => {
    const huesped = document.createElement("div");
    document.body.append(huesped);
    huesped.attachShadow({ mode: "open" }).innerHTML = `<div role="dialog">Antes</div><button>Comprá sorteos</button><p>¿Querés guardar?</p>`;
    const g = abrir();
    await calma();
    expect(g.soltar()).toEqual([]);
  });

  it("Sumar una participación o un turno a alguien no es una oferta, en los dos idiomas", async () => {
    const g = abrir();
    for (const l of ["es", "en"] as const) {
      for (const k of ["partSumar", "partSumarTurno"]) {
        const b = document.createElement("button");
        b.textContent = String(T[l][k]).replace(/\{nombre\}/g, "Ana");
        document.body.append(b);
      }
    }
    // Y Sumar un sorteo a un evento sí lo es.
    const evento = document.createElement("button");
    evento.textContent = String(T.es.evnSumarA).replace("{s}", "Café").replace("{e}", "Feria");
    document.body.append(evento);
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([expect.stringContaining("Sumar Café a Feria")]);
  });

  it("una pregunta en inglés con signo pegado a signos o paréntesis se anota", async () => {
    const g = abrir();
    document.body.innerHTML = `<p id="uno">Ready?!</p><p id="dos">Save your account (really?)</p><p id="tres">Y ahora？</p>`;
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([
      expect.stringContaining("#uno"),
      expect.stringContaining("#dos"),
      expect.stringContaining("#tres"),
    ]);
  });

  it("una pregunta directa dentro de una section, un article, un fieldset, un figure, un summary o un option", async () => {
    const g = abrir();
    document.body.innerHTML =
      `<section id="en-section">¿Seguimos?</section>` +
      `<article id="en-article">¿Otra vuelta?</article>` +
      `<fieldset id="en-fieldset">¿Cuántos ganan?</fieldset>` +
      `<figure id="en-figure">¿Es esta la lista?</figure>` +
      `<details><summary id="en-summary">¿De dónde viene?</summary>Texto</details>` +
      `<select><option id="en-option">¿Cuál?</option></select>`;
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([
      expect.stringContaining("#en-section"),
      expect.stringContaining("#en-article"),
      expect.stringContaining("#en-fieldset"),
      expect.stringContaining("#en-figure"),
      expect.stringContaining("#en-summary"),
      expect.stringContaining("#en-option"),
    ]);
  });

  it("la ventana de una billetera propia: vale antes del show, no durante el anuncio", () => {
    const antes = abrir({ billeteraPermitida: true });
    antes.anotar({ que: "billetera", detalle: "aprobar el sello" });
    expect(antes.soltar()).toEqual([]);
    const durante = abrir();
    durante.anotar({ que: "billetera", detalle: "aprobar la grabación" });
    expect(durante.soltar().map((a) => a.que)).toEqual(["billetera"]);
  });

  it("solo el show mismo queda exento: una ventana, un fondo o un role=dialog metido adentro cuenta", async () => {
    const g = abrir({ parteDelShow: SHOW_DEL_SORTEO });
    document.body.innerHTML =
      `<div class="pantalla" role="dialog" aria-modal="true"><div class="modal-back"><div role="dialog">Adentro de la grande</div></div></div>` +
      `<div class="espera" role="dialog"><section role="dialog" id="en-la-espera">Adentro de la espera</section></div>` +
      `<div class="cortina"><dialog open id="en-la-cortina">Adentro de la cortina</dialog></div>` +
      `<div id="stadium"><div role="alertdialog" id="en-el-estadio">Adentro del estadio</div></div>`;
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([
      expect.stringContaining("modal-back"),
      expect.stringContaining("#en-la-espera"),
      expect.stringContaining("#en-la-cortina"),
      expect.stringContaining("#en-el-estadio"),
    ]);
  });

  it("el show no es nuevo; en el resultado en grande, un aviso o un botón que no estaba sí lo es", async () => {
    const g = abrir({ parteDelShow: ".pantalla, .espera", grande: ".pantalla" });
    document.body.innerHTML = `<div class="espera" role="dialog">Espera</div><div class="pantalla" role="dialog"><button data-cerrar>Cerrar</button><p class="linea" hidden></p></div>`;
    await calma();
    expect(g.apariciones).toEqual([]);
    const linea = document.querySelector(".linea") as HTMLElement;
    linea.hidden = false;
    linea.setAttribute("role", "alert");
    linea.innerHTML = "No se pudo <button>Guardar el sorteo</button>";
    await calma();
    expect(g.soltar().map((a) => a.que)).toEqual(["aviso-en-grande", "aviso-en-grande"]);
  });

  it("en el resultado en grande, de los códigos que llegan tarde vale solo el de comprobar (#854)", async () => {
    const { seAgranda } = await import("./qr-tocar");
    const g = abrir({ parteDelShow: ".pantalla", grande: ".pantalla" });
    document.body.innerHTML = `<div class="pantalla" role="dialog"><button data-cerrar>Cerrar</button></div>`;
    await calma();
    const llega = async (para: Parameters<typeof seAgranda>[1]): Promise<number> => {
      const img = document.createElement("img");
      seAgranda(img, para);
      document.querySelector(".pantalla")?.append(img);
      await calma();
      return g.apariciones.length;
    };
    expect([await llega("comprobar"), await llega("pagar"), await llega("anotarse")]).toEqual([0, 1, 2]);
    expect(g.soltar().map((a) => a.que)).toEqual(["aviso-en-grande", "aviso-en-grande"]);
  });
});

describe("la lista de lo que hoy no cumple", () => {
  const lista: Pendiente[] = [{ caso: "un caso", que: "dialogo", donde: /Hola/, issue: "#1", veces: 1, nota: "una ventana" }];

  it("lo anotado que aparece pasa", () => {
    expect(() => comprobarElMomento("un caso", [{ que: "dialogo", detalle: 'div "Hola"' }], lista)).not.toThrow();
  });

  it("lo nuevo falla y pide anotarlo con su issue", () => {
    expect(() => comprobarElMomento("un caso", [{ que: "dialogo", detalle: 'div "Hola"' }, { que: "ventana", detalle: "window.open()" }], lista)).toThrow(/apareció ventana/);
  });

  it("lo anotado que dejó de aparecer falla y pide sacarlo: la lista solo se achica", () => {
    expect(() => comprobarElMomento("un caso", [], lista)).toThrow(/Sacá esa entrada/);
  });

  it("una entrada dice cuántas veces puede aparecer: si aparece más, falla", () => {
    const dos: Aparicion[] = [
      { que: "dialogo", detalle: 'div "Hola"' },
      { que: "dialogo", detalle: 'div "Hola otra vez"' },
    ];
    expect(() => comprobarElMomento("un caso", dos, lista)).toThrow(/2 veces.*1/);
    expect(() => comprobarElMomento("un caso", dos, [{ ...lista[0], veces: 2 } as Pendiente])).not.toThrow();
  });

  it("una entrada sin cuántas veces puede aparecer no entra", () => {
    const sinVeces = [{ ...lista[0], veces: undefined } as unknown as Pendiente];
    expect(problemasDeLaLista(sinVeces)).toEqual([expect.stringContaining("cuántas veces")]);
  });

  it("cada entrada lleva el número de su issue y cuántas veces puede aparecer, y no hay dos iguales", () => {
    expect(problemasDeLaLista(LO_QUE_HOY_NO_CUMPLE)).toEqual([]);
    for (const p of LO_QUE_HOY_NO_CUMPLE) {
      expect(p.issue).toMatch(/^#[1-9]\d*$/);
      expect(Number.isInteger(p.veces)).toBe(true);
      expect(p.veces).toBeGreaterThan(0);
    }
  });

  it("una entrada sin el número de su issue no entra: la lista entera falla", () => {
    const sinNumero = [
      ...lista,
      { caso: "otro caso", que: "dialogo", donde: /Chau/, issue: "SIN ISSUE", veces: 1, nota: "algo sin issue" } as unknown as Pendiente,
    ];
    expect(problemasDeLaLista(sinNumero)).toEqual([expect.stringContaining("sin el número de su issue")]);
    expect(() => comprobarElMomento("un caso", [{ que: "dialogo", detalle: 'div "Hola"' }], sinNumero)).toThrow(/sin el número de su issue/);
    const repetida = [...lista, { ...lista[0], nota: "otra vez" } as Pendiente];
    expect(problemasDeLaLista(repetida)).toEqual([expect.stringContaining("dos veces")]);
  });
});

describe("el tramo del toque, hasta un estado final", () => {
  /** Una ventana como las del sitio, que se cierra con su cruz y avisa. */
  const ventana = (titulo: string): Promise<void> =>
    new Promise((r) => {
      const back = document.createElement("div");
      back.className = "modal-back";
      back.innerHTML = `<div role="dialog" aria-modal="true"><h2>${titulo}</h2><button data-dlg="x">Cerrar</button></div>`;
      back.querySelector("button")?.addEventListener("click", () => {
        back.remove();
        r();
      });
      document.body.append(back);
    });

  it("no corta en la primera ventana: la cierra como quien no quiere seguir y mira lo que viene", async () => {
    const g = abrir();
    const tramo = await recorrerElToque(async () => {
      await ventana("Dejá tu cuenta lista");
      await ventana("Este sorteo cuenta");
    });
    expect(tramo.cerradas).toEqual(["Dejá tu cuenta lista", "Este sorteo cuenta"]);
    expect(g.soltar().map((a) => a.detalle)).toEqual([expect.stringContaining("Dejá tu cuenta lista"), expect.stringContaining("Este sorteo cuenta")]);
  });

  it("lo que aparece justo después de terminar también es del tramo", async () => {
    const g = abrir();
    await recorrerElToque(async () => {
      setTimeout(() => document.body.append(Object.assign(document.createElement("button"), { textContent: "Comprá sorteos" })), 0);
    });
    expect(g.soltar().map((a) => a.que)).toEqual(["oferta"]);
  });

  it("si el toque se cuelga, lo dice con lo que quedó a la vista", async () => {
    await expect(recorrerElToque(() => new Promise(() => undefined), { topeMs: 200, motivo: () => "Sellar dice Sellando" })).rejects.toThrow(/se colgó.*ninguna ventana.*Sellar dice Sellando/);
  });

  it("si una ventana no se deja cerrar, lo dice con su título", async () => {
    const toque = (): Promise<void> =>
      new Promise(() => {
        document.body.insertAdjacentHTML("beforeend", `<div role="dialog"><h2>Sin salida</h2></div>`);
      });
    await expect(recorrerElToque(toque, { quietoMs: 10 })).rejects.toThrow(/Sin salida no se deja cerrar/);
  });
});
