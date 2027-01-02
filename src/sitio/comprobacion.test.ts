// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { textosDeLaPagina } from "../idioma";
import { TEXTOS_DE_OTRO_SORTEO } from "../otro-sorteo-textos";
import { cualPremio } from "../premios-vivos/cual";
import { paginaNueva } from "./en-el-build";
import { TEXTOS_SITIO } from "./textos";

/** La cara del comprobante y la del evento: solo dibujan lo que la comprobación ya escribió, y un problema nunca parece una fiesta. */
const es: Record<string, unknown> = { ...T.es, ...TEXTOS_DE_OTRO_SORTEO.es, ...TEXTOS_SITIO.es }, en: Record<string, unknown> = { ...T.en, ...TEXTOS_DE_OTRO_SORTEO.en, ...TEXTOS_SITIO.en };
function abrir(archivo: string): void {
  const html = paginaNueva(archivo, readFileSync(resolve(archivo), "utf8"), {}, es) ?? "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script").forEach((x) => x.remove());
  document.body.replaceChildren(...doc.body.children);
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify({ es, en });
  document.body.append(textos);
  textosDeLaPagina();
}
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const tx = (k: string): string => String(es[k]);
const escena = (): string | undefined => $("s-escena").dataset.estado;
/** Escribe como la comprobación de verdad: cada renglón con su estado, el veredicto y, si hay, quién ganó. */
function escribir(veredicto: string, comprobaciones: readonly [string, string][], gano: readonly string[] = [], premio = "", titular = "vVerdictPartial"): void {
  $("verdict-title").textContent = tx(titular);
  $("checks").innerHTML = comprobaciones.map(([k, e]) => `<li class="check ${e}"><b>${tx(k)}</b></li>`).join("");
  $("v-winners").innerHTML = gano.map((n) => `<div class="winner-card"><img alt=""><div><p class="winner-name">${n}</p>${premio ? `<p class="winner-prize">${tx("winsPrize")} ${premio}</p>` : ""}</div></div>`).join("");
  $("verdict").className = `verdict ${veredicto}`;
}
const TODO: readonly [string, string][] = [["vCheckList", "ok"], ["vCheckOfficial", "ok"], ["vCheckChain", "ok"], ["vCheckSealedFirst", "ok"], ["vCheckRound", "ok"], ["vCheckSeed", "ok"], ["vCheckWinner", "ok"]];
const con = (cambios: Record<string, string>): readonly [string, string][] => TODO.map(([k, e]) => [k, cambios[k] ?? e]);
const dice = (id: string): string | null | undefined => $(id).querySelector("b")?.textContent;
/** Los otros sellos ya llegaron: es la última palabra sobre la lista. */
const llegaronLosSellos = (si: boolean): void => void ($("sec-seals").style.display = si ? "block" : "none");
const pruebas = (): (string | undefined)[] => ["s-p1", "s-p2", "s-p3"].map((id) => $(id).dataset.estado);

describe("los lugares donde escribe la comprobación", () => {
  it.each([["evento.html", "src/evento.ts"], ["verificar.html", "src/verify.ts"]])("%s los tiene todos, con la cara de siempre y con la nueva", (archivo, codigo) => {
    const pide = new Set([...readFileSync(resolve(codigo), "utf8").matchAll(/\$(?:<\w+>)?\("([\w-]+)"\)/g)].map((m) => String(m[1])));
    expect(pide.size).toBeGreaterThan(10);
    const deHoy = readFileSync(resolve(archivo), "utf8");
    for (const html of [deHoy, paginaNueva(archivo, deHoy, {}, es) ?? ""]) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      expect([...pide].filter((id) => doc.getElementById(id) === null)).toEqual([]);
    }
  });
});

describe("lo que se lee sin abrir la página en un navegador", () => {
  /** Lo que dice un resultado: solo puede aparecer después de comprobar. */
  const RESULTADOS = ["sP1", "sP2", "sP3", "vList", "vSealsWhy", "vSealsOnly", "vSealsEjemplo", ...Object.keys(T.es).filter((k) => /^vVerdict|^ev(?:Kicker|Titulo|Detalle)(?!Revisando|Con)/.test(k))];

  it.each(["verificar.html", "evento.html", "c.html"])("%s no trae ninguna frase de resultado, en ninguno de los dos idiomas", (archivo) => {
    const doc = new DOMParser().parseFromString(paginaNueva(archivo, readFileSync(resolve(archivo), "utf8"), {}, es) ?? "", "text/html");
    doc.querySelectorAll("script").forEach((x) => x.remove());
    const dicho = (doc.body.textContent ?? "").replace(/\s+/g, " ");
    expect(RESULTADOS.length).toBeGreaterThan(10);
    // Una frase con un hueco se busca por su primer pedazo.
    const frases = RESULTADOS.flatMap((k) => [es[k], en[k]]).filter((v): v is string => typeof v === "string").map((v) => (v.split("{")[0] ?? "").replace(/\s+/g, " ").trim()).filter((v) => v.length > 12);
    expect(frases.filter((f) => dicho.includes(f))).toEqual([]);
    // Ni que esos sorteos se hicieron con Tinkazo, que tampoco se sabe todavía.
    expect(dicho).not.toMatch(/se hicieron con Tinkazo|were made with Tinkazo/);
  });

  it("el comprobante dice que falta comprobar, en las tres y en una nota para quien no corre la página", () => {
    const doc = new DOMParser().parseFromString(paginaNueva("verificar.html", readFileSync(resolve("verificar.html"), "utf8"), {}, es) ?? "", "text/html");
    expect([...doc.querySelectorAll("#s-pruebas b")].map((b) => b.textContent)).toEqual([es.sP1Aun, es.sP2Aun, es.sP3Aun]);
    const nota = doc.querySelector("#verdict-detail + noscript");
    expect([...(nota?.children ?? [])].map((p) => p.textContent)).toEqual([es.sAunNada, en.sAunNada]);
    // Quien la ve en un navegador es porque lo tiene sin JavaScript: se le dice qué falta y qué puede hacer.
    for (const frase of [es.sAunNada, en.sAunNada]) expect(frase).toMatch(/JavaScript.*(?:otro navegador|another browser)/);
    expect(doc.getElementById("v-seals-why")?.textContent).toBe("");
  });

  it("la lista nace como la del enlace, y lo plegado no da nada por comprobado", () => {
    const doc = new DOMParser().parseFromString(paginaNueva("verificar.html", readFileSync(resolve("verificar.html"), "utf8"), {}, es) ?? "", "text/html");
    expect(doc.getElementById("v-list-h")?.textContent).toBe(es.vListLink);
    expect(doc.querySelector("#s-tecnico > summary")?.textContent).toBe(es.sTecnico);
    expect([es.sTecnico, en.sTecnico]).toEqual(["Qué se comprueba", "What gets checked"]);
  });
});

describe("el comprobante", () => {
  beforeAll(async () => {
    abrir("verificar.html");
    await import("./comprobar");
  });

  it("mientras se mira, ninguna marca se adelanta", () => {
    expect(pruebas()).toEqual(["working", "working", "working"]);
    expect(["s-p1", "s-p2", "s-p3"].map(dice)).toEqual([tx("sP1Aun"), tx("sP2Aun"), tx("sP3Aun")]);
    expect(escena()).toBe("working");
  });

  it("la fiesta y el oro esperan a los otros sellos de la lista, que la pueden desmentir", async () => {
    escribir("ok", TODO, ["Ana Vargas"], "Termo");
    await vi.waitFor(() => expect(document.querySelectorAll("#s-ganadores .s-alza")).toHaveLength(1));
    // Las tres marcas también esperan: una verde que después se saca dice dos cosas distintas.
    expect([escena(), pruebas()]).toEqual(["working", ["working", "working", "working"]]);
    expect(["s-p1", "s-p2", "s-p3"].map(dice)).toEqual([tx("sP1Aun"), tx("sP2Aun"), tx("sP3Aun")]);
    expect(document.querySelector("#s-ganadores .s-oro")).toBeNull();
    // Llegan, y la misma lista tenía otro sello: el amarillo no pasó antes por la fiesta, y lo dice la marca de la lista.
    llegaronLosSellos(true);
    escribir("partial", TODO, ["Ana Vargas"], "Termo", "vVerdictSealedAgain");
    await vi.waitFor(() => expect(escena()).toBe("partial"));
    expect([pruebas(), dice("s-p1")]).toEqual([["pending", "ok", "ok"], tx("sP1Otra")]);
    expect(document.querySelector("#s-ganadores .s-oro")).toBeNull();
    llegaronLosSellos(false);
  });

  it("apenas se terminó de mirar que no hay otros sellos, la fiesta sale: no espera el tope", async () => {
    escribir("ok", TODO, ["Ana Vargas"], "Termo");
    await vi.waitFor(() => expect(escena()).toBe("working"));
    document.body.dataset.sellos = "mirados";
    const desde = performance.now();
    await vi.waitFor(() => expect([escena(), ...pruebas()]).toEqual(["ok", "ok", "ok", "ok"]));
    expect(performance.now() - desde).toBeLessThan(1_000);
    delete document.body.dataset.sellos;
    await vi.waitFor(() => expect(escena()).toBe("working"));
    // Quien mira los sellos lo avisa al terminar, encuentre otros o no, y si no hacía falta mirarlos, en el acto.
    const comprueba = readFileSync(resolve("src/verify.ts"), "utf8");
    expect(comprueba).toContain('document.body.dataset.sellos = "mirados"');
    expect(comprueba).toMatch(/if \(atestiguado\) \{[^}]*Promise\.allSettled\(\[.*cargarSellos\(proof, sello\).*\]\)\.then\(mirados\);\s+\} else mirados\(\);/);
    expect(comprueba).toContain("if (primeraVez) delete document.body.dataset.sellos;");
  });

  it("con todo comprobado hay fiesta, y quien ganó va en oro con su premio", async () => {
    escribir("ok", TODO, ["Ana Vargas"], "Termo");
    document.body.dataset.sellos = "mirados";
    await vi.waitFor(() => expect(escena()).toBe("ok"), { timeout: 20_000 });
    expect(pruebas()).toEqual(["ok", "ok", "ok"]);
    expect(["s-p1", "s-p2", "s-p3"].map(dice)).toEqual([tx("sP1"), tx("sP2"), tx("sP3")]);
    await vi.waitFor(() => expect(document.querySelectorAll("#s-ganadores .s-oro")).toHaveLength(1));
  });

  it("si algo no cuadra, lo dice esa marca y no hay oro ni fiesta", async () => {
    escribir("bad", con({ vCheckRound: "bad", vCheckSeed: "bad", vCheckWinner: "bad" }));
    await vi.waitFor(() => expect(escena()).toBe("bad"));
    expect(pruebas()).toEqual(["ok", "bad", "bad"]);
    // En rojo cada una dice qué pasó: que no se pudo comprobar es de cuando falla la conexión.
    expect(["s-p1", "s-p2", "s-p3"].map(dice)).toEqual([tx("sP1"), tx("sP2Roto"), tx("sP3Roto")]);
    expect(document.querySelector("#s-ganadores .s-alza")).toBeNull();
  });

  it("lo que se cambió carga con la culpa, y lo demás no", async () => {
    // El número cambiado hace que el registro no coincida: la lista, que es la sellada, sigue bien.
    escribir("bad", con({ vCheckChain: "bad", vCheckRound: "bad", vCheckSeed: "bad" }));
    await vi.waitFor(() => expect(["s-p1", "s-p2"].map(dice)).toEqual([tx("sP1"), tx("sP2Roto")]));
    // Con otro número, la cuenta puede cerrar consigo misma: el resultado igual no vale.
    expect([pruebas(), dice("s-p3")]).toEqual([["ok", "bad", "bad"], tx("sP3Roto")]);
    escribir("bad", con({ vCheckList: "bad", vCheckChain: "bad" }));
    await vi.waitFor(() => expect(dice("s-p1")).toBe(tx("sP1Cambio")));
    escribir("bad", con({ vCheckSealedFirst: "bad" }));
    await vi.waitFor(() => expect(dice("s-p1")).toBe(tx("sP1Tarde")));
    escribir("bad", con({ vCheckOfficial: "bad" }));
    await vi.waitFor(() => expect(dice("s-p1")).toBe(tx("sP1Ajena")));
  });

  it("un número que no se pudo traer no se da por cambiado, aunque el rojo sea por la lista", async () => {
    escribir("bad", [["vCheckList", "bad"], ["vCheckOfficial", "ok"], ["vCheckChain", "bad"], ["vCheckSealedFirst", "ok"], ["vCheckRound", "pending"]]);
    await vi.waitFor(() => expect(["s-p1", "s-p2", "s-p3"].map(dice)).toEqual([tx("sP1Cambio"), tx("sP2Mal"), tx("sP3Mal")]));
    expect(pruebas()).toEqual(["bad", "pending", "pending"]);
  });

  it("mientras falta mirar si la lista tuvo otro sorteo, sigue mirando y no dice que no se pudo", async () => {
    document.body.dataset.sellos = "mirando";
    escribir("working", TODO, ["Ana Vargas"], "Termo");
    await vi.waitFor(() => expect(escena()).toBe("working"));
    expect(pruebas()).toEqual(["working", "working", "working"]);
    expect($("s-rehacer").closest("#verdict")).toBeNull();
    delete document.body.dataset.sellos;
  });

  it("un evento con todo comprobado que todavía busca otros deja en espera solo la lista, sin volver a intentar", async () => {
    document.body.dataset.evento = "mirando";
    // Todavía no escribió nada: las tres se están mirando.
    escribir("working", []);
    await vi.waitFor(() => expect([escena(), ...pruebas()]).toEqual(["working", "working", "working", "working"]));
    escribir("working", TODO, ["Ana Vargas"], "Termo");
    await vi.waitFor(() => expect([escena(), ...pruebas()]).toEqual(["working", "working", "ok", "ok"]));
    expect(["s-p1", "s-p2", "s-p3"].map(dice)).toEqual([tx("sP1Aun"), tx("sP2"), tx("sP3")]);
    expect(document.querySelector("#s-ganadores .s-oro")).toBeNull();
    expect($("s-rehacer").closest("#verdict")).toBeNull();
    // Terminó de buscar y no había otro: recién ahí salen las tres.
    document.body.dataset.evento = "listo";
    escribir("ok", TODO, ["Ana Vargas"], "Termo");
    await vi.waitFor(() => expect([escena(), ...pruebas()]).toEqual(["ok", "ok", "ok", "ok"]));
    delete document.body.dataset.evento;
  });

  it("si la búsqueda se alarga, marca lo que ya se sabe y no la lista, sin fiesta ni oro", async () => {
    document.body.dataset.sellos = "vencidos";
    escribir("working", TODO, ["Ana Vargas"], "Termo", "otroBuscando");
    await vi.waitFor(() => expect(pruebas()).toEqual(["working", "ok", "ok"]));
    expect(escena()).toBe("working");
    expect($("s-rehacer").closest("#verdict")).toBeNull();
    await vi.waitFor(() => expect(document.querySelectorAll("#s-ganadores .s-alza")).toHaveLength(1));
    expect(document.querySelector("#s-ganadores .s-oro")).toBeNull();
    delete document.body.dataset.sellos;
  });

  it("si lo que se cerró dice que no es el primer sorteo, lo cuenta la marca de la lista", async () => {
    document.body.dataset.sellos = "mirados";
    escribir("partial", TODO, ["Ana Vargas"], "Termo", "otroNoEsElPrimero");
    await vi.waitFor(() => expect([escena(), ...pruebas()]).toEqual(["partial", "pending", "ok", "ok"]));
    expect(dice("s-p1")).toBe(tx("sP1Antes"));
    expect(document.querySelector("#s-ganadores .s-oro")).toBeNull();
    delete document.body.dataset.sellos;
  });

  it("uno que no quedó guardado se ve sin oro, y ni la lista ni quién ganó se dan por comprobados", async () => {
    escribir("partial", [["vCheckList", "ok"], ["vCheckRound", "ok"], ["vCheckSeed", "ok"], ["vCheckWinner", "ok"], ["vCheckWitness", "pending"]], ["Beto Rojas", "Ana Vargas"], "Termo");
    await vi.waitFor(() => expect(escena()).toBe("partial"));
    expect([pruebas(), dice("s-p3")]).toEqual([["pending", "ok", "pending"], tx("sP3Mal")]);
    await vi.waitFor(() => expect(document.querySelectorAll("#s-ganadores .s-alza")).toHaveLength(2));
    expect(document.querySelector("#s-ganadores .s-oro")).toBeNull();
    // La lista sí se comprobó: lo que falta es quién la atestigüe, y no parece lo mismo que no haber podido mirar.
    expect(dice("s-p1")).toBe(tx("sP1Nadie"));
    expect(document.querySelector(".s-cara-casi svg")?.innerHTML).not.toBe(document.querySelector(".s-cara-duda svg")?.innerHTML);
  });

  it("con cinco que ganan se ve a los cinco, y con más, a los cinco primeros", async () => {
    const gente = ["Ana Vargas", "Beto Rojas", "Carla Paz", "Diego Cruz", "Ema Paz", "Hugo Vera"];
    for (const [n, van] of [[5, 5], [4, 4], [6, 5]] as const) {
      escribir("partial", TODO, gente.slice(0, n), "Termo");
      await vi.waitFor(() => expect([document.querySelectorAll("#s-ganadores .s-alza").length, $("s-ganadores").dataset.cuantos]).toEqual([van, String(van)]));
    }
  });

  it("con un premio por persona, cada una levanta el suyo y no el de la primera", async () => {
    const premios = ["Bici", "Polera", "Termo"], dibujos = premios.map((p) => cualPremio(p));
    expect(new Set(dibujos).size).toBe(3);
    escribir("partial", TODO, ["Ana Vargas", "Beto Rojas", "Carla Paz"], "x");
    document.querySelectorAll("#v-winners .winner-prize").forEach((p, i) => (p.textContent = `${tx("winsPrize")} ${premios[i]}`));
    await vi.waitFor(() => {
      const lleva = [...document.querySelectorAll("#s-ganadores .s-lleva")].map((x) => x.querySelector("image")?.getAttribute("href") ?? "");
      expect(lleva).toHaveLength(3);
      lleva.forEach((x, i) => expect(x).toContain(`/${dibujos[i]}`));
    });
  });

  it("un sorteo que espera su número o su resultado dice qué falta, sin dudar de la lista", async () => {
    escribir("partial", con({ vCheckChain: "pending" }), ["Ana Vargas"], "Termo", "vVerdictPending");
    await vi.waitFor(() => expect(dice("s-p3")).toBe(tx("sP3Falta")));
    expect(pruebas()).toEqual(["ok", "ok", "pending"]);
    escribir("partial", [["vCheckList", "ok"], ["vCheckOfficial", "ok"], ["vCheckChain", "pending"], ["vCheckSealedFirst", "ok"], ["vCheckRound", "bad"]], [], "", "vVerdictWaiting");
    await vi.waitFor(() => expect(dice("s-p2")).toBe(tx("sP2Falta")));
    expect([pruebas(), dice("s-p3")]).toEqual([["ok", "pending", "pending"], tx("sP3Espera")]);
    // Una lista que nadie selló no se da por cerrada antes, tampoco mientras se espera el número.
    escribir("partial", [["vCheckList", "ok"], ["vCheckRound", "bad"]], [], "", "vVerdictWaiting");
    await vi.waitFor(() => expect(dice("s-p1")).toBe(tx("sP1Nadie")));
    expect(pruebas()).toEqual(["pending", "pending", "pending"]);
  });

  it("el panel de los premios que se pagan tiene su aspecto acá, y su botón va sin flecha", async () => {
    const hojas = ["base", "marco", "piezas", "comprobacion", "comprobar"].map((h) => readFileSync(resolve(`src/sitio/${h}.css`), "utf8")).join("\n");
    // Lo que arma quien paga no sale en esta página: es solo para leer.
    const clases = [...readFileSync(resolve("src/ui/panel-ganadores.ts"), "utf8").matchAll(/el\("\w+", "([^"]+)"/g)].flatMap((m) => (m[1] ?? "").split(" ")).filter((c) => c.startsWith("gan-") && c !== "gan-pagar");
    expect(clases.length).toBeGreaterThan(12);
    const armazon = ["gan-cab", "gan-titulo", "gan-actualizar"];
    expect([...clases, "gan-est.pagado", "gan-est.pendiente", "gan-est.vencido"].filter((c) => !armazon.includes(c) && !hojas.includes(`.${c} {`) && !hojas.includes(`.${c},`) && !hojas.includes(`.${c}:`))).toEqual([]);
    // La sección de premios de una campaña la crea el código, con su id.
    expect(hojas).toMatch(/#sec-premios[^{]*\{[^}]*background/);
    $("pagos-cuerpo").innerHTML = `<span class="gan-det"><a class="gan-enlace">Ver el pago \u2197</a></span>`;
    await vi.waitFor(() => expect(document.querySelector(".gan-enlace")?.textContent).toBe("Ver el pago"));
  });

  it("si no se pudo mirar, no parece ni bien ni en curso", async () => {
    escribir("working", con({ vCheckList: "pending", vCheckOfficial: "pending", vCheckChain: "pending", vCheckWinner: "pending" }));
    await vi.waitFor(() => expect(escena()).toBe("duda"));
    expect(pruebas()).toEqual(["pending", "ok", "pending"]);
    // Volver a intentar está en el mismo cartel que lo dice, y al salir de ahí vuelve con los otros botones.
    expect($("s-rehacer").closest("#verdict")).not.toBeNull();
    // Ahí no dice Rehacer, que se lee como volver a sortear.
    expect($("s-rehacer").textContent).toBe(tx("evOtraVez"));
    escribir("bad", con({ vCheckRound: "bad" }));
    await vi.waitFor(() => expect($("s-rehacer").closest("#verdict")).toBeNull());
    expect($("s-rehacer").textContent).toBe(tx("sRehacer"));
  });

  it("un enlace sin ningún sorteo no deja una lista vacía ni marcas de algo que no se miró", async () => {
    const vacio = (): boolean => document.body.classList.contains("s-sin-sorteo");
    escribir("bad", con({ vCheckRound: "bad" }));
    await vi.waitFor(() => expect(escena()).toBe("bad"));
    expect(vacio()).toBe(false);
    escribir("bad", []);
    await vi.waitFor(() => expect(vacio()).toBe(true));
    // Uno que llegó cortado no es una trampa: ofrece pegar otro ahí mismo.
    expect($("s-pegar-otro").hidden).toBe(true);
    escribir("partial", [], [], "", "vNoProof");
    await vi.waitFor(() => expect($("s-pegar-otro").hidden).toBe(false));
    expect(vacio()).toBe(true);
    expect($("s-pegar-otro").getAttribute("href")).toBe("/sorteo-verificable.html#comprobar");
    // El idioma y el tema con que se llegó siguen en la que se abre.
    history.replaceState(null, "", "/?lang=es&theme=light&otra=1");
    escribir("partial", [], [], "", "vNoProof");
    await vi.waitFor(() => expect($("s-pegar-otro").getAttribute("href")).toBe("/sorteo-verificable.html?lang=es&theme=light#comprobar"));
    history.replaceState(null, "", "/");
    // Con la lista a la vista, buscarse sigue sirviendo.
    $("v-names").innerHTML = "<i>Ana Vargas</i>";
    await vi.waitFor(() => expect(vacio()).toBe(false));
    $("v-names").replaceChildren();
  });

  it("ver el detalle abre lo plegado", () => {
    $("btn-comprobar").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect($("s-tecnico").hasAttribute("open")).toBe(true);
  });
});

describe("la página del evento", () => {
  const tarjeta = (estados: readonly string[], aviso = ""): string =>
    `<section class="block ev-sorteo"><div class="head"><h2>50 USDC</h2></div><div class="body"><p class="ev-gana"><b><bdi>Ana Vargas</bdi></b></p>${aviso}<ul class="checks">${estados.map((e) => `<li class="check ${e}"><b>x</b></li>`).join("")}</ul><div class="row"><a class="ghost" href="/verificar.html#x">Ver</a></div></div></section>`;

  it("solo va en oro un sorteo que la cadena atestigua, sin avisos", async () => {
    abrir("evento.html");
    await import("./evento");
    const bien = ["ok", "ok", "ok", "ok"];
    $("ev-lista").innerHTML = [tarjeta(bien), tarjeta(["ok", "ok", "ok"]), tarjeta(bien, '<p class="note" style="font-weight:800">Otro sello de esta lista</p>'), tarjeta(["ok", "bad", "ok", "ok"]), tarjeta(["", "", ""]), tarjeta(bien, `<p class="note" style="font-weight:800">${tx("evRepetido")}</p>`)].join("");
    await vi.waitFor(() => expect(document.querySelectorAll(".ev-sorteo[data-estado]")).toHaveLength(6));
    const cartas = [...document.querySelectorAll<HTMLElement>(".ev-sorteo")];
    expect(cartas.map((c) => c.dataset.estado)).toEqual(["ok", "pending", "pending", "bad", "working", "bad"]);
    await vi.waitFor(() => expect(cartas.map((c) => c.querySelectorAll(".s-alza").length)).toEqual([1, 1, 1, 1, 1, 1]));
    expect(cartas.map((c) => c.querySelectorAll(".s-oro").length)).toEqual([1, 0, 0, 0, 0, 0]);
    // Con algo que no cuadra la página pide no compartirlo, y no ofrece mandarlo.
    const sinMandar = (): boolean | undefined => document.querySelector(".s-barra")?.classList.contains("s-sin-mandar");
    expect(sinMandar()).toBe(false);
    $("ev-veredicto").className = "verdict bad";
    await vi.waitFor(() => expect(sinMandar()).toBe(true));
    // El comprobante queda a la vista, y lo que falla ya viene abierto.
    expect(cartas.every((c) => c.querySelector(":scope > .row a") !== null)).toBe(true);
    expect(cartas.map((c) => c.querySelector("details")?.open)).toEqual([false, false, true, true, false, true]);
  });

  it("con algo sin comprobar, la tecla es volver a intentar y Mandar queda como un botón más", async () => {
    const otra = $("ev-otra-vez"), clases = (): string[] => ["primary", "s-tecla", "s-boton"].filter((c) => $("ev-compartir").classList.contains(c));
    const dice = (titulo: string, clase: string): void => {
      $("ev-veredicto").className = `verdict ${clase}`;
      otra.hidden = titulo !== "falta";
    };
    expect([otra.closest("#ev-veredicto") !== null, otra.classList.contains("s-tecla"), otra.textContent]).toEqual([true, true, tx("evOtraVez")]);
    dice("falta", "partial");
    await vi.waitFor(() => expect(clases()).toEqual(["s-boton"]));
    dice("bien", "ok");
    await vi.waitFor(() => expect(clases()).toEqual(["primary", "s-tecla"]));
  });

  it("con un premio por persona cada una levanta el suyo, y si no se dice quién ganó no se dibuja a nadie", async () => {
    const tres = ["Termo", "Polera", "Bici"], dibujos = tres.map((p) => cualPremio(p));
    const gana = `<div class="ev-gana"><ul class="ev-cada-uno">${tres.map((p, i) => `<li><b><bdi>${["Ana Vargas", "Beto Rojas", "Nora Paz"][i]}</bdi></b> <span class="ev-premio">${p}</span></li>`).join("")}</ul></div>`;
    const con3 = (quien: string, estado: string): string => tarjeta([estado, "ok", "ok", "ok"]).replace(/<p class="ev-gana">.*?<\/p>/, quien);
    $("ev-lista").innerHTML = con3(gana, "ok") + con3('<p class="ev-gana ev-sin-decir">No se muestra</p>', "bad") + con3('<p class="ev-gana ev-sin-decir" data-van="2">Mirando</p>', "");
    await vi.waitFor(() => expect(document.querySelectorAll(".ev-sorteo[data-estado]")).toHaveLength(3));
    const cartas = [...document.querySelectorAll<HTMLElement>(".ev-sorteo")];
    await vi.waitFor(() => {
      const lleva = [...(cartas[0]?.querySelectorAll(".s-lleva") ?? [])].map((x) => x.querySelector("image")?.getAttribute("href") ?? "");
      expect(lleva).toHaveLength(3);
      lleva.forEach((x, i) => expect(x).toContain(`/${dibujos[i]}`));
    });
    expect(cartas.slice(1).map((c) => c.querySelectorAll(".s-alza").length)).toEqual([0, 0]);
    // A quien falta saber se le guarda el lugar, así la tarjeta no salta cuando llega.
    expect(cartas.map((c) => c.querySelector<HTMLElement>("[data-cuantos]")?.dataset.cuantos)).toEqual(["3", "0", "2"]);
  });

  it("con más de tres premios se dibuja a los tres primeros lugares: el mayor nunca falta", async () => {
    const cosas = ["Taza", "Gorra", "Termo", "Polera", "Bici"], gente = ["Ema Paz", "Zoe Rocha", "Ana Vargas", "Beto Rojas", "Nora Paz"];
    const gana = `<div class="ev-gana"><ul class="ev-cada-uno">${cosas.map((p, i) => `<li><b><bdi>${gente[i]}</bdi></b> <span class="ev-premio">${p}</span></li>`).join("")}</ul></div>`;
    $("ev-lista").innerHTML = tarjeta(["ok", "ok", "ok", "ok"]).replace(/<p class="ev-gana">.*?<\/p>/, gana);
    await vi.waitFor(() => {
      const lleva = [...document.querySelectorAll("#ev-lista .s-lleva")].map((x) => x.querySelector("image")?.getAttribute("href") ?? "");
      expect(lleva).toHaveLength(3);
      ["Termo", "Polera", "Bici"].forEach((p, i) => expect(lleva[i]).toContain(`/${cualPremio(p)}`));
    });
    // Con el mismo premio para todas van las tres primeras, como siempre.
    $("ev-lista").innerHTML = tarjeta(["ok", "ok", "ok", "ok"]).replace("<b><bdi>Ana Vargas</bdi></b>", `<b>${gente.map((n) => `<bdi>${n}</bdi>`).join(", ")}</b>`);
    await vi.waitFor(() => expect(document.querySelectorAll("#ev-lista .s-alza")).toHaveLength(3));
  });

  it("quien ganó dos premios se dibuja una vez, con el de su lugar más alto, y deja lugar a las demás", async () => {
    // Los renglones van del último lugar al primero: Ana tiene el primero y el tercero.
    const filas = [["Ema Paz", "Taza"], ["Ana Vargas", "Termo"], ["Beto Rojas", "Polera"], ["Ana Vargas", "Bici"]] as const;
    const gana = `<div class="ev-gana"><ul class="ev-cada-uno">${filas.map(([n, p]) => `<li><b><bdi>${n}</bdi></b> <span class="ev-premio">${p}</span></li>`).join("")}</ul></div>`;
    $("ev-lista").innerHTML = tarjeta(["ok", "ok", "ok", "ok"]).replace(/<p class="ev-gana">.*?<\/p>/, gana);
    await vi.waitFor(() => {
      const lleva = [...document.querySelectorAll("#ev-lista .s-lleva")].map((x) => x.querySelector("image")?.getAttribute("href") ?? "");
      expect(lleva).toHaveLength(3);
      ["Taza", "Polera", "Bici"].forEach((p, i) => expect(lleva[i]).toContain(`/${cualPremio(p)}`));
    });
  });

  it("sin nadie dibujado, lo que dice la tarjeta no pasa por debajo de la marca de la esquina", async () => {
    const hoja = document.createElement("style");
    hoja.textContent = readFileSync(resolve("src/sitio/evento.css"), "utf8");
    document.head.append(hoja);
    $("ev-lista").innerHTML = tarjeta(["bad", "ok", "ok", "ok"]).replace(/<p class="ev-gana">.*?<\/p>/, '<p class="ev-gana ev-sin-decir">No se muestra</p>') + tarjeta(["ok", "ok", "ok", "ok"]);
    await vi.waitFor(() => expect(document.querySelectorAll(".ev-sorteo[data-estado]")).toHaveLength(2));
    expect([...document.querySelectorAll<HTMLElement>(".ev-sorteo > .ev-gana")].map((p) => getComputedStyle(p).marginRight)).toEqual(["58px", "0px"]);
    hoja.remove();
  });

  it("si el que no puede abrir el enlace es el navegador, no ofrece pegarlo de nuevo", async () => {
    $("ev-lista").replaceChildren();
    history.replaceState(null, "", "/?lang=es&theme=dark");
    $("ev-veredicto").className = "verdict partial";
    await vi.waitFor(() => expect($("s-pegar-otro").hidden).toBe(false));
    expect($("s-pegar-otro").getAttribute("href")).toBe("/sorteo-verificable.html?lang=es&theme=dark#comprobar");
    history.replaceState(null, "", "/");
    $("ev-veredicto").setAttribute("data-otro-navegador", "");
    $("ev-veredicto").className = "verdict partial";
    await vi.waitFor(() => expect($("s-pegar-otro").hidden).toBe(true));
    $("ev-veredicto").removeAttribute("data-otro-navegador");
  });

  it("con un detalle abierto, la tarjeta de al lado no se estira", () => {
    const hoja = readFileSync(resolve("src/sitio/evento.css"), "utf8");
    expect(hoja).toMatch(/\.s-camino:has\(\.s-mas\[open\]\) \{ align-items: start; \}/);
    document.body.insertAdjacentHTML("beforeend", '<div class="s-camino" id="dos"><details class="s-mas"></details></div>');
    const dos = $("dos"), abierta = (): boolean => dos.matches(".s-camino:has(.s-mas[open])");
    expect(abierta()).toBe(false);
    dos.querySelector("details")?.setAttribute("open", "");
    expect(abierta()).toBe(true);
    dos.remove();
  });

  it("lo que la persona abrió o cerró queda así cuando termina de revisarse otro sorteo", async () => {
    const dos = (): void => void ($("ev-lista").innerHTML = [tarjeta(["ok", "ok", "ok", "ok"]), tarjeta(["ok", "bad", "ok", "ok"]), tarjeta(["", "", ""])].join(""));
    const abiertas = (): (boolean | undefined)[] => [...document.querySelectorAll<HTMLElement>(".ev-sorteo[data-estado]")].map((c) => c.querySelector("details")?.open);
    dos();
    await vi.waitFor(() => expect(abiertas()).toEqual([false, true, false]));
    document.querySelectorAll<HTMLElement>("#ev-lista .s-mas > summary").forEach((s, i) => i < 2 && s.click());
    expect(abiertas()).toEqual([true, false, false]);
    dos();
    await vi.waitFor(() => expect(abiertas()).toEqual([true, false, false]));
  });
});
