// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { T } from "../i18n";
import {
  type Aparicion,
  type Guardia,
  type Pendiente,
  LO_QUE_HOY_NO_CUMPLE,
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

  it("cada forma de ofrecer más sorteos, un plan o un pago, con los textos del sitio en los dos idiomas", async () => {
    // La lista sale de los textos de verdad: las claves de oferta del diccionario, no una lista escrita a mano.
    const filtro = /^(cupoOfSumar$|cupoOfSumarPaquete$|evnSumar[AT]$|evnCreadoSumar$|planTitle$|planBtn$|planRenovar$|planPaga$|altaPrimerPaquete$)/;
    const claves = Object.keys(T.es).filter((k) => filtro.test(k) && typeof T.es[k] === "string" && typeof T.en[k] === "string");
    expect(claves).toContain("evnSumarA");
    // Los datos que lleva cada texto, armados como en el sitio: los sorteos del paquete y su precio.
    const conDatos = (texto: string, l: "es" | "en"): string =>
      texto
        .replace(/\{sorteos\}/g, l === "es" ? "3 sorteos oficiales" : "3 Live draws")
        .replace(/\{precio\}/g, l === "es" ? "3 dólares" : "US$3")
        .replace(/\{s\}/g, l === "es" ? "Café" : "Coffee")
        .replace(/\{e\}/g, l === "es" ? "Evento" : "Event")
        .replace(/\{[^}]+\}/g, "5");
    const ofertas = (["es", "en"] as const).flatMap((l) => claves.map((k) => conDatos(String(T[l][k]), l)));
    const g = abrir();
    for (const o of ofertas) {
      const b = document.createElement("button");
      b.textContent = o;
      document.body.append(b);
    }
    await calma();
    expect(g.soltar().map((a) => a.detalle.replace(/^button "(.*)"$/, "$1"))).toEqual(ofertas.map((o) => o.slice(0, 70)));
  });

  it("las otras formas de ofrecer, en los dos idiomas, y no un botón cualquiera", async () => {
    const ofertas = ["Sumá 5 sorteos", "Add more draws", "Upgrade", "Ver precios", "Ver los planes", "See plans"];
    const comunes = ["Volver", "Cerrar", "Ver el comprobante", "Otro premio", "Sortear de nuevo", "Sumar uno", "Sumar a un evento"];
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

  it("una pregunta que ya estaba escondida y se muestra no cuenta solo si cambió de idioma, y una nueva sí", async () => {
    document.body.innerHTML =
      `<div id="oculto" style="display:none"><p id="ya">¿Estás en la lista?</p><p id="tradu">¿Estás en la lista?</p></div>`;
    const g = abrir();
    (document.getElementById("oculto") as HTMLElement).style.display = "block";
    (document.getElementById("tradu") as HTMLElement).textContent = "Are you on the list?";
    const nueva = document.createElement("p");
    nueva.textContent = "¿Querés preparar este aparato?";
    document.body.append(nueva);
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([
      expect.stringContaining("#ya"),
      expect.stringContaining("¿Querés preparar este aparato?"),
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

  it("una pregunta dentro de un enlace o una tarjeta clicable se anota, y el botón mismo no", async () => {
    const g = abrir();
    document.body.innerHTML =
      `<a href="#" id="enlace"><p id="en-el-enlace">¿Querés guardar tu cuenta?</p></a>` +
      `<div role="button" id="tarjeta"><span id="en-la-tarjeta">¿Otra vuelta?</span></div>` +
      `<button id="boton"><span>¿Seguir?</span></button>`;
    await calma();
    expect(g.soltar().map((a) => a.detalle)).toEqual([
      expect.stringContaining("#en-el-enlace"),
      expect.stringContaining("#en-la-tarjeta"),
    ]);
  });

  it("las preguntas del relator del estadio y de la espera no cuentan", async () => {
    const g = abrir({ parteDelShow: SHOW_DEL_SORTEO });
    document.body.innerHTML =
      `<div id="stadium"><div id="commentary" role="status">¿Listos? ¿Cae o no cae?</div></div>` +
      `<div id="commentary-sr">¿Quién llega arriba?</div>` +
      `<div class="espera">¿Listos para sortear?</div>`;
    await calma();
    expect(g.soltar().filter((a) => a.que === "pregunta")).toEqual([]);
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
