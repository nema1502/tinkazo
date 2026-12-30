import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listHash } from "../../../src/protocol/canonical";
import { decodeProof, encodeProof, type Proof } from "../../../src/protocol/proof";
import { bytesToHex } from "../../../src/protocol/quicknet";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { codes, Tinkazo } from "../../sdk/src/index";
import type { Checked, More } from "./more";

/** El botón en una página: qué se ve, qué se oye y qué se puede tocar. La comprobación es la de verdad, contra la red de mentira. */

// Sin sus tipos, que el proyecto no instala.
type Page = Window & typeof globalThis;
const { JSDOM } = createRequire(import.meta.url)("jsdom") as { JSDOM: new (html: string, options?: { url: string }) => { window: Page } };

/** La comprobación hace la cuenta de verdad, y en una máquina lenta tarda: se espera lo que haga falta. */
const PATIENT = { timeout: 30_000, interval: 20 };

let red: RedDeMentira;
let window: Page;
let bring: ReturnType<typeof vi.fn<(turn: number) => Promise<More>>>;
let roots: Map<Element, ShadowRoot>;
let more: More;
let checkButton: typeof import("./element").checkButton;

beforeEach(async () => {
  red = redDeMentira();
  vi.stubGlobal("fetch", red.fetch);
  vi.spyOn(Date, "now").mockImplementation(red.clock.now);
  // La página va aparte y no como entorno de la prueba: así los bytes que lee la librería de Stellar son los de Node.
  window = new JSDOM("<html><body></body></html>", { url: "https://club.example/" }).window;
  for (const k of ["document", "customElements", "HTMLElement", "CustomEvent", "MutationObserver", "KeyboardEvent"] as const) vi.stubGlobal(k, window[k]);
  // jsdom no arma hojas de estilo desde el código. Cómo se ve se mira en un navegador.
  vi.stubGlobal("CSSStyleSheet", class { replaceSync(): void {} });
  roots = new Map();
  const attach = window.Element.prototype.attachShadow;
  vi.spyOn(window.Element.prototype, "attachShadow").mockImplementation(function (this: Element, op) {
    expect(op.mode).toBe("closed");
    const root = attach.call(this, op);
    roots.set(this, root);
    return root;
  });
  ({ checkButton } = await import("./element"));
  more = await import("./more");
  bring = vi.fn(async () => more);
  customElements.define("tinkazo-check", checkButton(bring));
});
afterEach(() => {
  window.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PEOPLE = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Nora Vega"];
const drawn = async (people = PEOPLE) => (await (await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock })).seal({ what: "Taller de fotos", people, winners: people.length })).draw();
const withOtherName = async (receipt: string) => {
  const p = await decodeProof(receipt.slice(receipt.indexOf("#") + 1));
  return `https://tinkazo.app/verificar.html#${await encodeProof({ ...p, names: ["Hugo Vaca", ...p.names.slice(1)] })}`;
};
/** Otro comprobante armado desde el mismo, cambiando lo que se le pase. */
const changed = async (receipt: string, change: (p: Proof) => Proof) =>
  `https://tinkazo.app/verificar.html#${await encodeProof(change(await decodeProof(receipt.slice(receipt.indexOf("#") + 1))))}`;
/** Sin red, contrato ni número: un sorteo que nadie guardó. */
const unanchored = (p: Proof): Proof => {
  const { net: _n, contract: _c, id: _i, stx: _s, dtx: _d, ...rest } = p;
  return { ...rest, numWinners: PEOPLE.length };
};

function put(receipt: string, language = "es", more: Record<string, string> = {}, tag = "tinkazo-check") {
  document.documentElement.lang = language;
  const host = document.createElement(tag);
  for (const [k, v] of Object.entries({ receipt, ...more })) host.setAttribute(k, v);
  document.body.append(host);
  const root = roots.get(host)!;
  const q = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!;
  const events: CustomEvent[] = [];
  document.addEventListener("tinkazo:checked", (e) => e.target === host && events.push(e as CustomEvent));
  const button = q<HTMLButtonElement>("button[aria-expanded]");
  const text = (s: string): string => (q(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
  return {
    host, root, button, events, text,
    open: () => button.getAttribute("aria-expanded") === "true" && !q("#panel").hidden,
    marks: () => [...root.querySelectorAll("li[data-mark]")].map((li) => (li as HTMLElement).dataset.mark).join(" "),
    status: q("[role=status]"),
    again: q<HTMLButtonElement>("button.again"),
    close: q<HTMLButtonElement>("button.close"),
    site: q<HTMLAnchorElement>("a.open"),
    done: () => vi.waitFor(() => expect(root.querySelector("li[data-mark=looking]")).toBeNull(), PATIENT),
    key: (key: string, on: HTMLElement) => on.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, composed: true, cancelable: true })),
  };
}

describe("el botón", () => {
  it("desde otra página comprueba los códigos sin publicar el archivo ni depender del almacenamiento", async () => {
    const blocked = vi.fn(() => { throw new Error("blocked"); });
    for (const key of ["localStorage", "sessionStorage"]) {
      vi.stubGlobal(key, undefined);
      Object.defineProperty(globalThis, key, { configurable: true, get: blocked });
    }
    const list = codes.prepare(PEOPLE);
    const tinkazo = await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
    const sealed = await tinkazo.seal({ what: "Taller", people: list.people, winners: 1 });
    const result = await sealed.draw();
    const receipt = await list.reveal(result.receipt);
    const b = put(receipt);
    b.button.click();
    await b.done();
    // El enlace abre a quien salió, así que el aviso también lo nombra. De los demás no dice nada.
    const code = result.winners[0]!.name;
    const winner = list.tickets.find((t) => t.code === code)!;
    expect(b.events.map(e => e.detail)).toMatchObject([{ status: "valid", winners: [{ place: 1, name: winner.name, code }] }]);
    expect(blocked).not.toHaveBeenCalled();
    const proof = await decodeProof(receipt.split("#")[1]!);
    expect(proof.opened).toHaveLength(1);
    const sent = JSON.stringify(red.pedidos);
    const events = JSON.stringify(b.events.map(e => e.detail));
    const visible = JSON.stringify([proof, list, b.host.outerHTML, b.root.innerHTML]);
    for (const p of list.tickets) {
      expect(sent).not.toContain(p.name);
      expect(sent + events).not.toContain(p.salt);
      if (p === winner) continue;
      expect(events + visible).not.toContain(p.name);
      expect(visible).not.toContain(p.salt);
    }
    proof.opened![0]!.name = "Otra";
    expect(await codes.verify(await encodeProof(proof))).toMatchObject({ verification: { valid: true }, openings: "invalid", winners: [] });
    await expect(codes.verify(await encodeProof({ ...proof, v: 3 }))).rejects.toMatchObject({ code: "receipt-unreadable" });
  });

  it("no pide nada ni baja nada hasta que alguien toca", async () => {
    const { receipt } = await drawn();
    red.pedidos.length = 0;
    const b = put(receipt);
    await new Promise((r) => setTimeout(r, 0));
    expect(b.open()).toBe(false);
    expect(b.button.textContent).toBe("Comprobalo");
    expect(bring).not.toHaveBeenCalled();
    expect(red.pedidos).toEqual([]);
    b.button.click();
    await b.done();
    expect(bring).toHaveBeenCalledTimes(1);
    expect(red.pedidos.length).toBeGreaterThan(0);
  });

  it("mientras mira lo dice en cada renglón, y las tildes salen todas con el resultado", async () => {
    const { receipt, winners } = await drawn();
    const b = put(receipt);
    const seen: string[] = [];
    new MutationObserver(() => seen.push(b.marks())).observe(b.root, { subtree: true, attributes: true, childList: true });
    b.button.click();
    expect(b.open()).toBe(true);
    expect(b.marks()).toBe("looking looking looking looking");
    expect(b.text("ul").match(/Mirando/g)).toHaveLength(4);
    await b.done();
    expect(new Set(seen)).toEqual(new Set(["looking looking looking looking", "yes yes yes yes"]));
    expect([...b.root.querySelectorAll("ol.names li")].map((x) => x.textContent)).toEqual(winners.map((w) => w.name));
    expect(b.status.textContent).toContain("Todo coincide");
    expect(b.again.hidden).toBe(true);
  });

  it("con algo mal, lo que falla se ve en su renglón y no hay ni una tilde", async () => {
    const b = put(await withOtherName((await drawn()).receipt));
    b.button.click();
    await b.done();
    expect(b.marks()).toBe("no unknown no unknown");
    expect(b.status.textContent).toContain("Algo no coincide");
    expect(b.text("ul")).toContain("La lista no es la que se guardó.");
  });

  it("un nombre con código adentro se ve como texto", async () => {
    const evil = "<img src=x onerror=alert(1)>";
    const b = put((await drawn([evil, "Beto Rojas", "<i>Nora</i>"])).receipt);
    b.button.click();
    await b.done();
    expect(b.text("ul")).toContain(evil);
    expect(b.root.querySelector("img, i, script")).toBeNull();
  });

  it("el lector oye el resultado una sola vez, aunque se cierre y se abra", async () => {
    const b = put((await drawn()).receipt);
    const heard: string[] = [];
    new MutationObserver(() => heard.push(b.status.textContent!)).observe(b.status, { subtree: true, childList: true, characterData: true });
    b.button.click();
    await b.done();
    b.button.click();
    b.button.click();
    b.host.setAttribute("no-footer", "");
    await new Promise((r) => setTimeout(r, 0));
    expect(heard.filter((x) => x.includes("Todo coincide"))).toHaveLength(1);
    expect(bring).toHaveBeenCalledTimes(1);
  });

  it("con el teclado se cierra con Escape desde cualquier lado y el foco vuelve al botón", async () => {
    const b = put((await drawn()).receipt);
    b.button.focus();
    b.button.click();
    await b.done();
    b.close.focus();
    expect(b.root.activeElement).toBe(b.close);
    // Que no cierre también la ventana de la página donde está puesto.
    expect(b.key("Escape", b.close)).toBe(false);
    expect(b.open()).toBe(false);
    expect(b.root.activeElement).toBe(b.button);
    // Cerrado, el Escape es de la página.
    expect(b.key("Escape", b.button)).toBe(true);
    b.button.click();
    b.close.click();
    expect(b.open()).toBe(false);
    expect(b.root.activeElement).toBe(b.button);
  });

  it("si lo demás no baja, lo dice sin culpar a nadie y Probar de nuevo lo pide otra vez", async () => {
    const b = put((await drawn()).receipt);
    bring.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    b.button.click();
    await b.done();
    expect(b.status.textContent).toContain("No pude mirar");
    expect(b.marks()).toBe("unknown unknown unknown unknown");
    expect(b.events).toHaveLength(0);
    b.again.focus();
    b.again.click();
    // El foco no se pierde con el botón que se va.
    expect(b.root.activeElement).toBe(b.root.querySelector("#panel"));
    await b.done();
    expect(b.marks()).toBe("yes yes yes yes");
    // Con otra dirección: hay navegadores que se acuerdan de que un archivo no bajó y no lo piden más.
    expect(bring.mock.calls).toEqual([[0], [1]]);
  });

  it("la segunda dirección es de todos los botones de la página, y el archivo que ya bajó también", async () => {
    const { receipt } = await drawn();
    bring.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const first = put(receipt);
    first.button.click();
    await first.done();
    expect(first.status.textContent).toContain("No pude mirar");
    for (let i = 0; i < 2; i++) {
      const b = put(receipt);
      b.button.click();
      await b.done();
      expect(b.status.textContent).toContain("Todo coincide");
    }
    expect(bring.mock.calls).toEqual([[0], [1]]);
  });

  it("si el archivo tarda en bajar, a un plazo lo dice, y Probar de nuevo espera esa misma bajada", async () => {
    const { receipt } = await drawn();
    let arrive = (_: More): void => undefined;
    const slow = vi.fn(() => new Promise<More>((r) => (arrive = r)));
    customElements.define("slow-check", checkButton(slow, 20));
    const b = put(receipt, "es", {}, "slow-check");
    b.button.click();
    expect(b.marks()).toBe("looking looking looking looking");
    await b.done();
    expect(b.status.textContent).toContain("No pude mirar");
    expect(b.again.hidden).toBe(false);
    arrive(more);
    b.again.click();
    await b.done();
    expect(b.marks()).toBe("yes yes yes yes");
    expect(slow.mock.calls).toEqual([[0]]);
  });

  it("volver a tocar Comprobalo vuelve a mirar lo que todavía podía cambiar", async () => {
    const sealed = await (await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock })).seal({ what: "Taller de fotos", people: PEOPLE, winners: 1 });
    const b = put(sealed.receipt);
    b.button.click();
    await b.done();
    expect(b.status.textContent).toContain("Todavía no hay resultado");
    b.button.click();
    await sealed.draw();
    b.button.click();
    expect(b.marks()).toBe("looking looking looking looking");
    await b.done();
    expect(b.status.textContent).toContain("Todo coincide");
  });

  it("lleva a abrir el comprobante en el sitio, también con el enlace corto, y sin comprobante no", async () => {
    const { receipt } = await drawn();
    const b = put(receipt);
    b.button.click();
    await b.done();
    expect(b.site.hidden).toBe(false);
    expect([b.site.textContent, b.site.href, b.site.target, b.site.rel]).toEqual(["Abrir en tinkazo.app", receipt, "_blank", "noopener"]);
    const none = put("");
    none.button.click();
    await vi.waitFor(() => expect(none.status.textContent).toContain("No pude leer"), PATIENT);
    expect(none.site.hidden).toBe(true);
  });

  it("le avisa en la consola a quien pone el enlace corto, antes de que alguien toque", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    put((await drawn()).receipt);
    expect(warn).not.toHaveBeenCalled();
    put("https://tinkazo.app/c/AbCd1234#AAAAAAAAAAAAAAAAAAAAAA");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain("short link");
    expect(bring).not.toHaveBeenCalled();
  });

  it("en un navegador que no arma hojas de estilo desde el código, el botón está igual", async () => {
    vi.stubGlobal("CSSStyleSheet", class { constructor() { throw new TypeError("Illegal constructor"); } });
    customElements.define("old-check", checkButton(bring));
    const b = put((await drawn()).receipt, "es", {}, "old-check");
    expect(b.button.textContent).toBe("Comprobalo");
    expect(b.root.querySelector("style")!.textContent).toContain("min-height:44px");
    b.button.click();
    await b.done();
    expect(b.marks()).toBe("yes yes yes yes");
  });

  it("le cuenta a la página si con la misma lista hay otro sorteo", async () => {
    const { receipt } = await drawn();
    red.sorteos.push({ ...red.sorteos[0]!, id: 2 });
    const b = put(receipt);
    b.button.click();
    await b.done();
    expect(b.status.textContent).toContain("hay otro sorteo");
    expect(b.events[0]!.detail as Checked).toMatchObject({ status: "valid", repeated: "yes" });
  });

  it("el número, la huella y el contrato que da el botón son los mismos que da el SDK con el mismo comprobante", async () => {
    const result = await drawn();
    const sdk = await Tinkazo.verify(result.receipt);
    const proof = await decodeProof(result.receipt.slice(result.receipt.indexOf("#") + 1));
    const b = put(result.receipt);
    b.button.click();
    await b.done();
    const checked = b.events[0]!.detail as Checked;
    // El botón manda el mismo resultado, sin recortar nada.
    expect(checked.status).toBe("valid");
    expect([checked.round, checked.hashHex, checked.contract]).toEqual([sdk.round, sdk.hashHex, sdk.contract]);
    // Y los tres son los del sorteo: la ronda que decidió, la huella de la lista sellada y el contrato que la selló.
    expect(sdk.round).toEqual(result.round);
    expect(sdk.round).toEqual({ number: proof.round, url: expect.stringContaining(`/public/${proof.round}`) });
    expect(sdk.hashHex).toBe(bytesToHex(listHash(proof.names)));
    expect(sdk.contract).toBe(proof.contract);
  });

  it("el número, la huella y el contrato faltan cuando el comprobante no los dice, y no se adivinan", async () => {
    const result = await drawn();
    // Sin ancla: nadie guardó la lista, así que no hay contrato que la haya sellado. La ronda y la huella sí están.
    const free = await changed(result.receipt, unanchored);
    const sdkFree = await Tinkazo.verify(free);
    expect(sdkFree).toMatchObject({ status: "not-sealed", contract: undefined, round: result.round });
    expect(sdkFree.hashHex).toBe(bytesToHex(listHash(PEOPLE)));
    const b = put(free);
    b.button.click();
    await b.done();
    expect(b.events[0]!.detail).toMatchObject({ status: "not-sealed", contract: undefined, round: sdkFree.round, hashHex: sdkFree.hashHex });
    // Un lugar que no es de Tinkazo no es el contrato que lo selló.
    const elsewhere = await changed(result.receipt, (p) => ({ ...p, contract: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM" }));
    expect(await Tinkazo.verify(elsewhere)).toMatchObject({ status: "invalid", contract: undefined });
    // Una ronda que no existe no tiene número ni enlace; una lista mal escrita no tiene huella.
    const withoutRound = await changed(result.receipt, (p) => ({ ...unanchored(p), round: 0 }));
    expect(await Tinkazo.verify(withoutRound)).toMatchObject({ status: "invalid", round: undefined });
    const badList = await changed(result.receipt, (p) => ({ ...p, names: ["Ana"] }));
    expect(await Tinkazo.verify(badList)).toMatchObject({ status: "invalid", hashHex: undefined });
  });

  it("el contrato se dice solo si un sello respalda el comprobante, no porque el enlace lo nombre", async () => {
    const sealed = await (await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock })).seal({ what: "Taller", people: PEOPLE, winners: 1 });
    const contract = (await decodeProof(sealed.receipt.slice(sealed.receipt.indexOf("#") + 1))).contract;
    expect(contract).toBeDefined();
    // Sellado y sin sortear: el sello ya está.
    expect(await Tinkazo.verify(sealed.receipt, { fetch: red.fetch }, { clock: red.clock })).toMatchObject({ status: "pending", contract });
    const { receipt, id } = await sealed.draw();
    const numbered = (n: number) => changed(receipt, ({ stx: _s, dtx: _d, ...p }) => ({ ...p, id: String(n) }));
    // Un número que nunca salió, uno sin sello que mirar y una lista que no es la sellada.
    expect(await Tinkazo.verify(await numbered(999_999))).toMatchObject({ status: "invalid", contract: undefined });
    expect(await Tinkazo.verify(await numbered(Number(id) + 1))).toMatchObject({ status: "not-found", contract: undefined });
    expect(await Tinkazo.verify(await withOtherName(receipt))).toMatchObject({ status: "invalid", contract: undefined });
  });

  it("avisa a la página una vez, y lo que la página le haga a ese aviso no cambia lo que se ve", async () => {
    const { receipt, id } = await drawn();
    const b = put(receipt);
    document.addEventListener("tinkazo:checked", (e) => Object.assign((e as CustomEvent).detail, { status: "invalid", winners: [] }), { once: true });
    b.button.click();
    await b.done();
    expect(b.events).toHaveLength(1);
    expect(b.events[0]!.detail).toMatchObject({ id, what: "Taller de fotos", network: "testnet" });
    b.host.setAttribute("lang", "en");
    expect(b.marks()).toBe("yes yes yes yes");
    expect(b.root.querySelectorAll("ol.names li")).toHaveLength(4);
  });

  it("si la página cambia el comprobante mientras mira, lo del anterior no se muestra", async () => {
    const good = (await drawn()).receipt;
    const other = await withOtherName(good);
    const b = put(good);
    b.button.click();
    b.host.setAttribute("receipt", other);
    expect(b.open()).toBe(false);
    b.button.click();
    await b.done();
    expect(b.status.textContent).toContain("Algo no coincide");
    expect(b.events.map((e) => e.detail.status)).toEqual(["invalid"]);
  });

  it("un enlace corto o vacío lo dice, sin renglones y sin aviso", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const [receipt, says] of [["https://tinkazo.app/c/AbCd1234#clave", "enlace entero"], ["", "No pude leer"]] as const) {
      const b = put(receipt);
      b.button.click();
      await vi.waitFor(() => expect(b.status.textContent).toContain(says), PATIENT);
      expect(b.root.querySelector<HTMLElement>("ul")!.hidden).toBe(true);
      expect(b.events).toHaveLength(0);
    }
  });

  it("si la página cambia de idioma, cambia con ella, con el resultado a la vista", async () => {
    const { receipt } = await drawn();
    const b = put(receipt), fixed = put(receipt, "es", { lang: "es" });
    b.button.click();
    await b.done();
    document.documentElement.lang = "en";
    await vi.waitFor(() => expect(b.button.textContent).toBe("Check it"));
    expect(b.status.textContent).toContain("Everything matches");
    expect(fixed.button.textContent).toBe("Comprobalo");
    // También si cambia solo la parte donde está.
    document.body.lang = "es";
    await vi.waitFor(() => expect(b.button.textContent).toBe("Comprobalo"));
    // Afuera de la página no queda mirando nada, y al volver se pone al día.
    b.host.remove();
    document.body.lang = "en";
    await new Promise((r) => setTimeout(r, 0));
    expect(b.button.textContent).toBe("Comprobalo");
    document.body.append(b.host);
    expect(b.button.textContent).toBe("Check it");
    expect(b.events).toHaveLength(1);
  });

  it("habla el idioma de la página, o el que se le pide, y el pie se puede sacar", async () => {
    const { receipt } = await drawn();
    expect(put(receipt, "es-BO").button.textContent).toBe("Comprobalo");
    expect(put(receipt, "en-US").button.textContent).toBe("Check it");
    expect(put(receipt, "pt").button.textContent).toBe("Check it");
    const b = put(receipt, "en", { lang: "es" });
    expect(b.button.textContent).toBe("Comprobalo");
    expect(b.root.querySelector("[lang]")!.getAttribute("lang")).toBe("es");
    const footer = b.root.querySelector<HTMLElement>("footer")!;
    expect(footer.hidden).toBe(false);
    expect(footer.textContent).toBe("Con Tinkazo");
    b.host.setAttribute("no-footer", "");
    expect(footer.hidden).toBe(true);
  });
});
