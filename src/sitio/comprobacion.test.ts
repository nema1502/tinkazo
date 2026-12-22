// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { textosDeLaPagina } from "../idioma";
import { paginaNueva } from "./en-el-build";
import { TEXTOS_SITIO } from "./textos";

/** La cara del comprobante y la del evento: solo dibujan lo que la comprobación ya escribió, y un problema nunca parece una fiesta. */
const es: Record<string, unknown> = { ...T.es, ...TEXTOS_SITIO.es }, en: Record<string, unknown> = { ...T.en, ...TEXTOS_SITIO.en };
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
function escribir(veredicto: string, comprobaciones: readonly [string, string][], gano: readonly string[] = [], premio = ""): void {
  $("checks").innerHTML = comprobaciones.map(([k, e]) => `<li class="check ${e}"><b>${tx(k)}</b></li>`).join("");
  $("v-winners").innerHTML = gano.map((n) => `<div class="winner-card"><img alt=""><div><p class="winner-name">${n}</p>${premio ? `<p class="winner-prize">${tx("winsPrize")} ${premio}</p>` : ""}</div></div>`).join("");
  $("verdict").className = `verdict ${veredicto}`;
}
const TODO: readonly [string, string][] = [["vCheckList", "ok"], ["vCheckOfficial", "ok"], ["vCheckChain", "ok"], ["vCheckSealedFirst", "ok"], ["vCheckRound", "ok"], ["vCheckSeed", "ok"], ["vCheckWinner", "ok"]];
const con = (cambios: Record<string, string>): readonly [string, string][] => TODO.map(([k, e]) => [k, cambios[k] ?? e]);
const pruebas = (): (string | undefined)[] => ["s-p1", "s-p2", "s-p3"].map((id) => $(id).dataset.estado);

describe("el comprobante", () => {
  beforeAll(async () => {
    abrir("verificar.html");
    await import("./comprobar");
  });

  it("mientras se mira, ninguna marca se adelanta", () => {
    expect(pruebas()).toEqual(["working", "working", "working"]);
    expect(escena()).toBe("working");
  });

  it("con todo comprobado hay fiesta, y quien ganó va en oro con su premio", async () => {
    escribir("ok", TODO, ["Ana Vargas"], "Termo");
    await vi.waitFor(() => expect(escena()).toBe("ok"));
    expect(pruebas()).toEqual(["ok", "ok", "ok"]);
    expect($("s-p1").querySelector("b")?.textContent).toBe(tx("sP1"));
    await vi.waitFor(() => expect(document.querySelectorAll("#s-ganadores .s-oro")).toHaveLength(1));
  });

  it("un sorteo de Prueba lleva su rótulo al lado del veredicto, también con todo bien", async () => {
    expect($("s-escena").classList.contains("s-de-prueba")).toBe(false);
    $("v-net").classList.add("marca-prueba");
    await vi.waitFor(() => expect($("s-escena").classList.contains("s-de-prueba")).toBe(true));
    expect(document.querySelector("#verdict .s-modo")?.textContent).toBe(tx("modeTest"));
    $("v-net").classList.remove("marca-prueba");
    await vi.waitFor(() => expect($("s-escena").classList.contains("s-de-prueba")).toBe(false));
  });

  it("si algo no cuadra, lo dice esa marca y no hay oro ni fiesta", async () => {
    escribir("bad", con({ vCheckRound: "bad", vCheckSeed: "bad", vCheckWinner: "bad" }));
    await vi.waitFor(() => expect(escena()).toBe("bad"));
    expect(pruebas()).toEqual(["ok", "bad", "bad"]);
    expect($("s-p2").querySelector("b")?.textContent).toBe(tx("sP2Mal"));
    expect(document.querySelector("#s-ganadores .s-alza")).toBeNull();
  });

  it("sin sello, el ganador se ve sin oro y la lista queda en duda", async () => {
    escribir("partial", [["vCheckList", "ok"], ["vCheckRound", "ok"], ["vCheckSeed", "ok"], ["vCheckWinner", "ok"], ["vCheckWitness", "pending"]], ["Beto Rojas", "Ana Vargas"], "Termo");
    await vi.waitFor(() => expect(escena()).toBe("partial"));
    expect(pruebas()).toEqual(["pending", "ok", "ok"]);
    await vi.waitFor(() => expect(document.querySelectorAll("#s-ganadores .s-alza")).toHaveLength(2));
    expect(document.querySelector("#s-ganadores .s-oro")).toBeNull();
  });

  it("si no se pudo mirar, no parece ni bien ni en curso", async () => {
    escribir("working", con({ vCheckList: "pending", vCheckOfficial: "pending", vCheckChain: "pending", vCheckWinner: "pending" }));
    await vi.waitFor(() => expect(escena()).toBe("duda"));
    expect(pruebas()).toEqual(["pending", "ok", "pending"]);
  });

  it("un enlace sin ningún sorteo no deja una lista vacía ni marcas de algo que no se miró", async () => {
    const vacio = (): boolean => document.body.classList.contains("s-sin-sorteo");
    escribir("bad", con({ vCheckRound: "bad" }));
    await vi.waitFor(() => expect(escena()).toBe("bad"));
    expect(vacio()).toBe(false);
    escribir("bad", []);
    await vi.waitFor(() => expect(vacio()).toBe(true));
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
});
