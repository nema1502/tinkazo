// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";
import type { Proof } from "./protocol/proof";
import { TEXTOS_SITIO } from "./sitio/textos";

/**
 * Comprobar de verdad (`verify.ts`) con un sorteo de varios premios que no quedó guardado: sin contrato, cuántos ganaron lo dice el
 * comprobante (`numWinners`) y, en los de antes, el texto del premio. La página mostraba a una sola persona con los tres premios. Lo único de mentira es la cuenta de la firma, que acá se da por buena.
 */
const jugar = vi.hoisted(() => vi.fn());
vi.mock("./protocol/firma", () => ({ prepararFirma: () => undefined, verifyRoundAsync: async () => true }));

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  quicknet: { round: number; signature: string };
  cases: { k: number; winners: number[] }[];
};
const salen = (k: number): string[] => (V.cases.find((c) => c.k === k)?.winners ?? []).map((i) => V.list[i] ?? "");

async function abrir(mas: Partial<Proof> & { show?: unknown }): Promise<string[]> {
  const { encodeProof } = await import("./protocol/proof");
  const proof: Proof = { v: 2, names: V.list, round: V.quicknet.round, signature: V.quicknet.signature, ...mas };
  history.replaceState(null, "", `/verificar.html?lang=es#${await encodeProof(proof)}`);
  const leida = new DOMParser().parseFromString(readFileSync(join(process.cwd(), "verificar.html"), "utf8"), "text/html");
  for (const s of Array.from(leida.getElementsByTagName("script"))) s.remove();
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify({ es: { ...T.es, ...TEXTOS_SITIO.es }, en: { ...T.en, ...TEXTOS_SITIO.en } });
  document.body.replaceChildren(...Array.from(leida.body.childNodes, (n) => document.importNode(n, true)), textos);
  await import("./verify");
  // La lista de ejemplo se ve de una. Una de otra gente, recién cuando la persona elige Ver igual (`sin-guardar-pagina.test.ts`).
  await vi.waitFor(() => expect(document.querySelector("#v-ver-igual, #v-winners .winner-card")).not.toBeNull(), { timeout: 20_000 });
  document.getElementById("v-ver-igual")?.click();
  await vi.waitFor(() => expect(document.querySelectorAll("#v-winners .winner-card").length).toBeGreaterThan(0), { timeout: 20_000 });
  return [...document.querySelectorAll("#v-winners .winner-card")].map((c) => `${c.querySelector(".winner-name")?.textContent}: ${c.querySelector(".winner-prize")?.textContent ?? "nada"}`);
}
/** La lista de los vectores es la del ejemplo del sitio, que no es un sorteo. */
const ES_EL_EJEMPLO = ["verdict partial", T.es.ensFinT];
const veredicto = (): (string | null | undefined)[] => [document.getElementById("verdict")?.className, document.getElementById("verdict-title")?.textContent];

beforeEach(() => {
  vi.resetModules();
  jugar.mockReset().mockResolvedValue(true);
  vi.stubGlobal("CompressionStream", undefined);
  window.matchMedia = ((q: string) =>
    ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as typeof window.matchMedia;
  vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
});

vi.mock("./ui/reproducir-show", () => ({ reproducir: jugar, adelantar: () => undefined }));

describe("un sorteo sin guardar en Comprobar", () => {
  it.each([
    { names: ["Ana", "Beto"], numWinners: 2, show: "1:race.0:wheel.1" },
    { names: Array.from({ length: 201 }, (_, i) => `Persona ${i}`), numWinners: 1, show: "1:wheel.0" },
  ])("una escena imposible no se muestra, va con otro juego: $show", async datos => {
    await abrir({ ...datos, prize: "Polera" });
    expect(veredicto()).toEqual(["verdict partial", T.es.vVerdictPartial]);
    expect(jugar.mock.calls[0]?.[0]).toMatchObject([{ elegido: true, plan: [{ puestos: Array.from({ length: datos.numWinners }, (_, i) => i) }] }]);
  });

  it.each([undefined, "9:race.0", "1:wheel.0", "1:race.0"])("la presentación %s no decide el ganador ni el veredicto", async show => {
    expect(await abrir({ prize: "Una mochila", show })).toEqual([`${salen(1)[0]}: Se lleva: Una mochila`]);
    expect(veredicto()).toEqual(ES_EL_EJEMPLO);
    // Se vio una vez al abrir, y se puede ver de nuevo.
    expect(jugar).toHaveBeenCalledTimes(1);
    expect((jugar.mock.calls[0]?.[0] as { elegido?: boolean }[])[0]?.elegido).toBe(show?.startsWith("1:") ? undefined : true);
    const boton = document.querySelector<HTMLButtonElement>("[data-repeticion]");
    expect(boton?.textContent).toBe("Ver el show");
    boton!.click();
    await vi.waitFor(() => expect(jugar).toHaveBeenCalledTimes(2));
    expect(jugar.mock.calls[1]?.[0]).toMatchObject([{ r: { nombres: V.list, ganadores: V.cases.find(c => c.k === 1)?.winners, firma: V.quicknet.signature }, premio: "Una mochila" }]);
  });
  it("con un premio por lugar salen todas las personas que ganaron, cada una con el suyo", async () => {
    const [a, b, c] = salen(3);
    expect(await abrir({ sinSello: true, prize: "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo" })).toEqual([`${a}: Se lleva: Bici`, `${b}: Se lleva: Polera`, `${c}: Se lleva: Termo`]);
    expect(veredicto()).toEqual(ES_EL_EJEMPLO);
  });

  it("con un solo premio para varias personas salen todas las que dice el comprobante", async () => {
    expect(await abrir({ sinSello: true, prize: "Polera", numWinners: 3 })).toEqual(salen(3).map((n) => `${n}: Se lleva: Polera`));
    expect(veredicto()).toEqual(ES_EL_EJEMPLO);
  });

  it("un premio escrito como lista para una sola persona no inventa ganadores, y el de antes sin el dato muestra una", async () => {
    const lista = "1.er premio: Bici, 2.º premio: Polera";
    expect(await abrir({ sinSello: true, prize: lista, numWinners: 1 })).toHaveLength(1);
    vi.resetModules();
    expect(await abrir({ sinSello: true, prize: "Polera" })).toHaveLength(1);
  });

  it.each([0, 1.5, 999, "3"])("un numWinners que no es una cantidad de la lista (%s) se descarta", async (k) => {
    expect(await abrir({ sinSello: true, prize: "Polera", numWinners: k as number })).toHaveLength(1);
  });

  it("con un solo premio sale una sola persona", async () => {
    expect(await abrir({ prize: "Una mochila" })).toEqual([`${salen(1)[0]}: Se lleva: Una mochila`]);
    expect(veredicto()).toEqual(ES_EL_EJEMPLO);
  });
});
