// @vitest-environment jsdom
import { Blob as BlobDeNode } from "node:buffer";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import config from "../vite.config";

/**
 * Los enlaces que ya se mandaron siguen abriendo (issue 535). Cada uno está escrito acá entero, como salió en su día, y no se
 * vuelve a armar con el código de hoy: si un cambio de formato deja de leerlo, esta prueba falla. No se corrigen para que pasen.
 *
 * Se abren en sus páginas de verdad (el HTML con los textos del armado y su entrada): el del resultado, largo y corto, en
 * verificar.html, el de un evento, largo y corto, en evento.html, y el QR de una campaña en participar.html. La firma de la ronda
 * es una de verdad (docs/vectors.json) y se comprueba de verdad. De mentira, solo la red: no hay ninguna.
 */

/** El resultado de un sorteo sin sello, comprimido: 18 personas, ganó Ana Vargas. */
const DEL_RESULTADO =
  "zLY47btwwEIavQkytwnpSUies4yCBF3C8yTZGihE50jKgOM5omWKDnCIncOkihc-giwXcZLof3_yPn_AD-" +
  "iKDgAut0D_BHmX7g-pTdOszQQYfWWZSe1wwOMjgPpqE7zwLrZDBDsXzqnYn_h7T-xBQHVFmTPDW0czqkb9d1TtPAdWOg2VJUQ84elbv49ltryJ0gQwOPKX0YY7Oo0AGj2zFzaweaHtDyOCInsSh-sz" +
  "_HXs3R_JqEEPXNYvzqA5xe_mHh2Ble13V0Xlv8FrKHtWeguVL0neCwbD6MG4v29vVcovBkUe1k5jk9ns1KOreLWhODr5mIByDhb4sirrqtM7gWdyFoIcvAdXC5uR8Sl7dHPAcJRHUGpu2s4jUtNroM" +
  "W-ombqybW1F4zjqsWxae9NZjY0pS7S5nayubVlQleeVmUZrppIKY-pqqiaipu5wnAo0mqYOTaoj9GSHM_S57or6Jl0aEQ7kPUN_lki__gI";
/** El mismo resultado anclado en Stellar, como los que se mandan desde octubre. */
const DEL_RESULTADO_ANCLADO =
  "zLY5NctswDIWvwsFai1iSRUs7jRQnduPE9Z-cdrqASEhmhyZTSurCmZ6iJ8gyiy5yBl2sQ7dY4eED3sMr_IQsDMDgmTrIvsIK3fgH2edBdS8EASyta4mt8IxGQQAPg_B4rq2jDgIo0GnbseJkfwx-" +
  "PTfIDuha9LBU1Fq2sd-v6laTQVZYI63zVmustWV3Q6_Gd-foAgFsbePd83ZQGh0EsLHSqdayNY0fCAEcUJNTyHb2_8VKtQNpljtB12_OSiPbDuPbP5wb6cb3jh2U1gKvoVYjW5GR9uL13KERli3q8W" +
  "38uJ6UaBRpZIUbvBx_dwIde1BnFCcF3wJwdjASsigMp3HKeQAvTl0IMtgbZGcrTkp75061BvvBeYKcYzJLJSIlMy54PUkoadJoNpMx1XXN6yiZyZtUckxEFKGcyEbyqYxCiieTWDS1FE1EoRDTuIkb" +
  "omSaYt2EKDg1KQofR6hJ5j1kE56G0xtfARjqIYOeut53AQhreofCD4vysXp8DpNDdVzxxfa4LMOneVXu8_XiKV_uNtPdKj_O5_dVtb__Ut0Vt1X56fkQ5RCAkpBByGfw6y8";
/** Uno de una lista corta, que viaja sin comprimir: también el de un navegador que no sabe comprimir. */
const DEL_RESULTADO_CRUDO =
  "reyJ2IjoyLCJuYW1lcyI6WyJBbmEiLCJCZXRvIiwiTm9yYSJdLCJyb3VuZCI6MzIyNTQ5NzcsInByaXplIjoiVW5hIG1vY2hpbGEiLCJzaWduYXR1cmUiOiJhNzdhNjg5ZGFhZTY4N2M3YjE2ZTZmO" +
  "TM4OGQ0ZWJiYjdiMzY4ZDA5ZDdhNmMzM2FkMWRmZDc1ZDMyZTQxMTRjZmJkY2YzZTJjYzU0ZjRmZWU2NTlhYmYyYWM3ZWY5YWMiLCJzZWFsZWRBdCI6MTc5MjUwMDAwMCwic2luU2VsbG8iOnRydWV" +
  "9";
/** Un evento con dos sorteos, Una mochila y Un libro, los dos de Ana Vargas. */
const DE_UN_EVENTO =
  "z7VI7bttAEL3KYuotzI9IkZ0gx0ECC3CsxI2hYrg7pDZZ7ShDrgsZPkVO4NJFCp-" +
  "BFzNWSZEDpAmQ6R7ezJuHmfcID9BmGr65YKEFeqAwMWiY3BQ9QwsboikelSVlnXF06IRAw8gyEY_Q3j8mgVxDwAMlDBuU-" +
  "SeqT9GNx9T6kWUgtcEDBgcarqNJ9JVnoRE0rFE8j2q95-8xta8CqjuUARN56Whgdctfz-" +
  "idp4BqzcGyJKkb7Dyr93Fy84sInUDDlvukvhqi8yig4ZatuIHVDc2vCBru0JM4VJ_598TGDZG8Womhs5uD86i2cX7-Ra-ClfllVHfOe4PnpexRbShYPiV8JRgMqw_d_Dy_nkcuMTjyqNYSE5x_jAZF" +
  "XbsDmr2DnQbhmI5d5PmibOpaw1HciaCFLwHVgc3e-aQ8uiHgFCUxWNdYLRuLSNWyNnWXVVT1TbFc2pK6rqu7olrai8bWWJmiQJvZ3tYLW-" +
  "RUZllp-s6avqDcmEXZlz1RtWiw63M0NfUNmrSO0JNdTdBmdZMvLlIlE2FLPiVhkkgaBgxoz69r7__81e5J_0_C30yC8q4T_vdisHt6Aw";

/** El enlace corto: su número, su clave (nunca sale del navegador) y lo que guarda el servicio, cerrado con ella. */
const ID = "aB3dE6gH";
const CLAVE = "YWJjZGVmZ2hpamtsbW5vcA";
const GUARDADO_DEL_RESULTADO =
  "ATAxMjM0NTY3ODlhYted4kmJ5v46srVvucTX2OVR99bvPmgN2iD1frsjo3wZfKAXaboSGPGgvbfl1c-lIE-zzlKnJW-" +
  "BB4d_oC9LHT8DPp5e0jbQXgDiJCk8Y7qoVLJ0MnSoS43odskYKheXgy5vRM5XqoI-" +
  "uFT80oytIKTBZT0e5geDxeirfmy7FxPxlYaVjRYKDSn2AJUeOIPMv1ox-U5QgjljumAdBhRsbMJCbKAB5FAuoGaVukwi-d5dTzn59LEu66CP2lSlvh-xJbbRQD7wnHNuhFlVq2yEhpbnEHWPMagqnt" +
  "5JtSNuCoLTQdHfOIDPoWjthWNSXgom7vSMA27fpGV2i3f0S-bCOpEsoZHg4wv4mri5g1aArJtWJ7qDz81s9HtKinag2RTgcmpEBi8orlikvarx7d4JqDwfXFUDK0_V2qIQ6Sye8dtfHgYUvU4S7-" +
  "Bpl1APmw98TF-HzGmuAM4SHrQic4AlHKlifAAmpkKGpgkFGOtHQTkPYdec5-Qu8i_CQpxJoTAnxCrAHim-SFSmL8aoA9cscm3sI0UcjL1erH-" +
  "dja7UJyeRgpBAhqhdV7E8jAVG5LkKdV0PpQKNrBuxiHmI7oygYJY1Yi-" +
  "oArvPXZlG02O1V35c-Ji2f__S4n3dYZgmfD5Pu7shZJJrzucmo9mBrcyODWQBIu99gGl3jLM_v1zaSz0JEpHbP2ChKQSSgbpcMw-g5ei8E9qvVw";
const GUARDADO_DEL_EVENTO =
  "ATAxMjM0NTY3ODlhYted4kmJ5v46srVvucTEy_JW5dCiN25O3nfiJc4Q2EdZP4MmUv4cCOW5mKbVmPGgCiyB3weRUlXxBrI0qiVaEBcjYIZfvVyNRg_pG3sgVL2IRpMDNVCNR5asXOxPAymzgQhxeO" +
  "BcyOsV31_Z2b3IJInmSzhS0FqA6JzWSn_JNlvwgJWXqQUCbzLBbpMzGISSoUYb2HdhvidKuWdROApfQb5nUZYAwXBzkzCntS0OkNFeUx3r8Kkvlre9m2PmiDqrJYbWfx31umNajnolmkWwpd-" +
  "dPyCnEfJ8oO8Lvi8bVbmWf7ihTYjujD6aqSJ5bDVVxvzDVE7Soklhu2jBJcbIOfYG_Zj5-zrqouCJ61iIm-c1OY3ijcRU2xt2q0W75BekWHdID2UX-" +
  "TSSqubC1t0XmAhITWMXFQqL9axT3SL3iaVTPHNpkV9J1_lGlHZf3yBxEF2MwUKoZtMBVrsZfaMNONRpeidrskSU9wI-CMpebCRRULiyzMUMyjvrZ6dVm1o8_XHmP0qweXWpFd-_fvo0aFmEFikUqo1" +
  "9rCKUtNLZIiipzpYi54MAT5Q9niUPzb9aWkQjsEW1qUuBjnLE9qj6Q5MsaQyOAa7NSY9v73iLQgBi3pCRcMH6wR7-" +
  "Po0rCjAMkr9Dd4x0wM8ZmfW3xpvuNVxaAdIHl3YVz4EjvT_XcgwMIb6RBXS9YC1TCcmw1Ld8AFHE6csyKqC3Tkv4o2hN7PRIQ1uhZAvgZRTXseM__KR92VYH2IyHkkJJ6mtwDKzSLDRnA2j9Aug7su" +
  "zC4vxQ5nROmUfSWAMZzNrqx9IaJt5IFMX8C-rhiFV6J4euTDKFiSAByu3KTQ";

/** El QR de una campaña, con su sala, su pase y su clave. */
const DE_UNA_CAMPANA = "/participar.html?c=cafe-del-centro-k7m2-2026-12-19-1700&s=aB3dE6gH&p=Zx8Qw2Er5Ty1&red=oficial#jDOoY026Kq3n2x37-FP-3g";

/** Los textos que el armado mete en la página (`<script id="textos">`), con el mismo plugin de Vite que usan dev y build. */
async function textosDelArmado(f: string): Promise<string> {
  const plugins = config.plugins as Array<{ name: string; transformIndexHtml?: { handler: Function } }>;
  const plugin = plugins.find((p) => p.name === "tinkazo:textos-por-pagina");
  const avisar = (s: string): never => {
    throw new Error(s);
  };
  const html = readFileSync(join(process.cwd(), f), "utf8");
  const r = (await plugin?.transformIndexHtml?.handler.call({ warn: avisar }, html, { filename: join(process.cwd(), f), path: `/${f}` })) as Array<{ children: string }> | undefined;
  const json = r?.[0]?.children;
  if (!json) throw new Error(`${f}: el armado no le puso el bloque de textos`);
  return json;
}

/** Abre un enlace: deja la dirección como si se hubiera tocado, arma el cuerpo de su página y corre su entrada. */
async function abrirEnlace(enlace: string): Promise<void> {
  const u = new URL(enlace, "https://tinkazo.app");
  const f = u.pathname.slice(1);
  const entrada = { "verificar.html": () => import("./verify"), "evento.html": () => import("./evento"), "participar.html": () => import("./participar") }[f];
  if (!entrada) throw new Error(`${f} no es una página que se abra con un enlace`);
  // En el evento, quién ganó se descubre en el show de cada sorteo (`evento-siempre-el-show.test.ts`). Acá se mira que todo siga estando.
  if (f === "evento.html") u.searchParams.set("instant", "1");
  history.replaceState(null, "", u.pathname + u.search + u.hash);
  const leida = new DOMParser().parseFromString(readFileSync(join(process.cwd(), f), "utf8"), "text/html");
  for (const s of Array.from(leida.getElementsByTagName("script"))) s.remove();
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = await textosDelArmado(f);
  document.body.replaceChildren(...Array.from(leida.body.childNodes, (n) => document.importNode(n, true)), textos);
  await entrada();
}

const bytes = (b64url: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(b64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Abre el enlace corto en su página (`c.ts`) y devuelve a dónde manda. */
async function destinoDelCorto(guardado: string): Promise<string> {
  guardados.set(`/v1/${ID}`, guardado);
  const destinos: string[] = [];
  const leida = new DOMParser().parseFromString(readFileSync(join(process.cwd(), "c.html"), "utf8"), "text/html");
  for (const s of Array.from(leida.getElementsByTagName("script"))) s.remove();
  document.body.replaceChildren(...Array.from(leida.body.childNodes, (n) => document.importNode(n, true)));
  vi.stubGlobal("location", { pathname: `/c/${ID}`, hash: `#${CLAVE}`, search: "", origin: "https://tinkazo.app", href: `https://tinkazo.app/c/${ID}`, replace: (x: string) => void destinos.push(x) });
  await import("./c");
  await vi.waitFor(() => expect(destinos).toHaveLength(1), ESPERA);
  vi.stubGlobal("location", dondeEstaba);
  vi.resetModules();
  return destinos[0] as string;
}

const ESPERA = { timeout: 30_000 };
const dondeEstaba = globalThis.location;
/** Lo que contesta el servicio de enlaces cortos, por ruta. Todo lo demás, 404. */
const guardados = new Map<string, string>();
let pedidos: string[] = [];

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("tinkazo.lang", "es");
  guardados.clear();
  pedidos = [];
  vi.stubEnv("VITE_CAMPANAS", "1");
  vi.stubGlobal("fetch", vi.fn(async (u: string | URL | Request) => {
    const ruta = new URL(u instanceof Request ? u.url : String(u), "https://local.invalid").pathname;
    pedidos.push(ruta);
    const g = guardados.get(ruta);
    return g ? new Response(bytes(g), { status: 200 }) : new Response("{}", { status: 404 });
  }));
  // El Blob de jsdom no se lee como flujo, y sin eso no se descomprime: va el de Node, que hace lo mismo que el del navegador.
  vi.stubGlobal("Blob", BlobDeNode);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }));
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  history.replaceState(null, "", "/");
});

// Sin placa de video el show no llega, y sin show quién ganó no se dice (docs/ux.md, principio 12). Acá se da por visto.
vi.mock("./ui/reproducir-show", () => ({ reproducir: async () => true, adelantar: () => undefined }));
const texto = (id: string): string => document.getElementById(id)?.textContent ?? "";

/** Lo que tiene que decir verificar.html: quién ganó, con la cuenta rehecha, y la lista entera. */
async function seLeeElResultado(ganador: string, personas: number): Promise<void> {
  await vi.waitFor(() => expect(texto("v-winners")).toContain(ganador), ESPERA);
  expect(document.querySelectorAll("#v-names > *")).toHaveLength(personas);
  // Ni roto ni en rojo.
  expect(document.getElementById("verdict")?.className).toMatch(/^verdict (ok|partial)$/);
}

/** Lo que tiene que decir evento.html: los dos sorteos, con su premio y quién ganó. */
async function seLeeElEvento(): Promise<void> {
  await vi.waitFor(() => expect(texto("ev-lista")).toContain("Un libro"), ESPERA);
  expect(texto("ev-lista")).toContain("Una mochila");
  expect(texto("ev-lista").split("Ana Vargas").length - 1).toBeGreaterThanOrEqual(2);
  expect(document.body.textContent).toContain("Meetup de diciembre");
}

describe("los enlaces de antes abren igual", () => {
  it("el largo de un resultado, en verificar.html", async () => {
    await abrirEnlace(`/verificar.html#${DEL_RESULTADO}`);
    await seLeeElResultado("Ana Vargas", 18);
  }, 60_000);

  it("el largo sin comprimir, en verificar.html", async () => {
    await abrirEnlace(`/verificar.html#${DEL_RESULTADO_CRUDO}`);
    // No quedó guardado: se abre igual, y quién ganó se ve cuando la persona lo elige.
    const verIgual = await vi.waitFor(() => {
      const b = document.getElementById("v-ver-igual");
      if (!b) throw new Error("todavía no ofrece verlo");
      return b;
    }, ESPERA);
    expect([texto("v-winners"), texto("v-names")]).toEqual(["", ""]);
    verIgual.click();
    await seLeeElResultado("Ana", 3);
  }, 60_000);

  it("el de un sorteo anclado en Stellar trae la lista, la ronda y su número", async () => {
    const { decodeProof } = await import("./protocol/proof");
    const p = await decodeProof(`#${DEL_RESULTADO_ANCLADO}`);
    expect(p).toMatchObject({ v: 2, round: 32254977, prize: "Una mochila", net: "testnet", id: "278", sealedAt: 1792500000 });
    expect(p.names).toHaveLength(18);
    expect(p.names[4]).toBe("Ana Vargas");
  });

  it("el corto de un resultado lleva a verificar.html, y ahí se lee", async () => {
    const destino = await destinoDelCorto(GUARDADO_DEL_RESULTADO);
    expect(destino).toBe(`/verificar.html?o=short#${DEL_RESULTADO}`);
    await abrirEnlace(destino);
    await seLeeElResultado("Ana Vargas", 18);
  }, 60_000);

  it("el largo de un evento, en evento.html", async () => {
    await abrirEnlace(`/evento.html#${DE_UN_EVENTO}`);
    await seLeeElEvento();
  }, 60_000);

  it("el corto de un evento lleva a evento.html, y ahí se lee", async () => {
    const destino = await destinoDelCorto(GUARDADO_DEL_EVENTO);
    expect(destino).toBe(`/evento.html?o=short#${DE_UN_EVENTO}`);
    await abrirEnlace(destino);
    await seLeeElEvento();
  }, 60_000);

  it("el QR de una campaña abre participar.html y le pide su campaña a la sala, sin mandar nunca la clave", async () => {
    await abrirEnlace(DE_UNA_CAMPANA);
    await vi.waitFor(() => expect(pedidos.some((p) => p.split("/").includes(ID))).toBe(true), ESPERA);
    expect(pedidos.join(" ")).not.toContain("jDOoY026Kq3n2x37-FP-3g");
    const { leerEnlaceDeCampana } = await import("./campana/enlace");
    const u = new URL(DE_UNA_CAMPANA, "https://tinkazo.app");
    expect(leerEnlaceDeCampana(u.search, u.hash)).toEqual({ evento: "cafe-del-centro-k7m2-2026-12-19-1700", q: null, clave: "jDOoY026Kq3n2x37-FP-3g", sala: ID, pase: "Zx8Qw2Er5Ty1" });
  }, 60_000);
});
