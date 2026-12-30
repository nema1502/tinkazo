// Lo que se comprueba en Didit antes de prender, contra respuestas de mentira con la forma de su documentación.
import { describe, expect, it } from "vitest";
import { ensayar, clienteDelServicio, faltaEnElFlujo, faltaEnElVale, leerFlujo } from "./revisar-didit.mjs";
import { CLAVE, FLUJO, diditDeMentira } from "./src/identidad/didit-prueba.ts";
import { firmarVale } from "./src/identidad/vale-ipv4.ts";

const documento = { is_age_restrictions_enabled: true, minimum_age: 18, minimum_age_action: "DECLINE", age_restrictions_by_country: { BOL: { minimum_age: 18 }, USA: { minimum_age: 21, states: { AL: { minimum_age: 19 } } } }, expected_details_mismatch_action: "DECLINE" };
const cara = { face_match_score_review_threshold: 60 };
const simple = (cambio = {}) => ({ status: "published", features: "OCR + LIVENESS + FACE_MATCH + IP_ANALYSIS", workflow_graph: null, ...documento, ...cara, ...cambio });
const dibujo = (config, deLaCara = cara) => ({ status: "published", features: "OCR + LIVENESS + FACE_MATCH + IP_ANALYSIS", ...documento, workflow_graph: { nodes: { a: { type: "feature", feature: "OCR", config }, b: { feature: "LIVENESS", config: {} }, c: { feature: "FACE_MATCH", config: deLaCara } } } });

describe("el flujo de Didit", () => {
  it("con los cuatro pasos, los 18 años y el nombre que rechaza, no le falta nada", () => {
    expect(faltaEnElFlujo(simple())).toEqual([]);
    expect(faltaEnElFlujo(dibujo(documento))).toEqual([]);
    expect(faltaEnElFlujo(simple({ is_document_selfie_portrait_match_enabled: false, document_selfie_face_search_enabled: false }))).toEqual([]);
  });
  it.each([
    ["sin la edad prendida", { is_age_restrictions_enabled: false }, "prendida"],
    ["sin edad", { minimum_age: undefined }, "general"],
    ["con 16", { minimum_age: 16 }, "general"],
    ["con 16 en un país", { age_restrictions_by_country: { BOL: { minimum_age: 16 } } }, "algún país"],
    ["con 16 en un estado", { age_restrictions_by_country: { USA: { minimum_age: 18, states: { AL: { minimum_age: 16 } } } } }, "algún país"],
    ["que manda a revisar", { minimum_age_action: "REVIEW" }, "la edad no rechaza"],
    ["que deja pasar otro nombre", { expected_details_mismatch_action: "NO_ACTION" }, "nombre"],
    ["que compara con la selfie de la cámara de adelante", { is_document_selfie_portrait_match_enabled: true }, "el permiso sale antes del documento"],
    ["que busca la selfie de la cámara de adelante", { document_selfie_face_search_enabled: true }, "el permiso sale antes del documento"],
    ["con el nombre flojo", { id_verification_name_match_score_threshold: 70 }, "el nombre se da por igual con menos de 90"],
  ])("%s, lo dice, en un flujo simple y en uno dibujado", (_que, cambio, dice) => {
    expect(faltaEnElFlujo(simple(cambio)).join()).toContain(dice);
    // En uno dibujado manda lo que tiene el paso, aunque arriba diga otra cosa.
    expect(faltaEnElFlujo(dibujo({ ...documento, ...cambio })).join()).toContain(dice);
  });
  it("con el parecido flojo o sin decirlo, lo dice", () => {
    for (const x of [{ face_match_score_review_threshold: 30 }, { face_match_score_review_threshold: undefined }]) {
      expect(faltaEnElFlujo(simple(x)).join()).toContain("el parecido");
      expect(faltaEnElFlujo(dibujo(documento, x)).join()).toContain("el parecido");
    }
  });
  it("en borrador, sin un paso o vacío, tampoco", () => {
    expect(faltaEnElFlujo(simple({ status: "draft" })).join()).toContain("publicado");
    expect(faltaEnElFlujo(simple({ features: "OCR + LIVENESS + IP_ANALYSIS" }))).toEqual(["falta el paso: que la cara sea la del documento"]);
    expect(faltaEnElFlujo(simple({ features: "OCR + LIVENESS + FACE_MATCH" }))).toEqual(["falta el paso: desde qué conexión se hizo"]);
    expect(faltaEnElFlujo({}).length).toBeGreaterThan(5);
    expect(faltaEnElFlujo({ ...simple(), workflow_graph: { nodes: [] } })).toEqual(["no se encontró el paso del documento", "no se encontró el paso de la cara"]);
    // Con el documento a la vista y sin la cara, tampoco: nadie miró cuánto se tiene que parecer, aunque arriba lo diga.
    const { a } = dibujo(documento).workflow_graph.nodes;
    expect(faltaEnElFlujo({ ...simple(), workflow_graph: { nodes: { a } } })).toEqual(["no se encontró el paso de la cara"]);
  });
  it("mira la última versión publicada, y la clave no sale a otro servidor aunque la página que sigue lo diga", async () => {
    const vistos = [];
    const responde = async (u) => {
      const url = new URL(u);
      vistos.push(url.origin);
      if (url.pathname !== "/v3/workflows/") return Response.json({ cual: url.pathname });
      if (url.search) return Response.json({ results: [{ workflow_id: "f", uuid: "v3", version: 3, status: "published" }, { workflow_id: "f", uuid: "v4", version: 4, status: "draft" }], next: null });
      return Response.json({ results: [{ workflow_id: "f", uuid: "v2", version: 2, status: "published" }, { workflow_id: "g", uuid: "v9", version: 9, status: "published" }], next: "https://example.org/v3/workflows/?page=2" });
    };
    expect(await leerFlujo({ clave: "k", flujo: "f", fetch: responde })).toEqual({ cual: "/v3/workflows/v3/" });
    expect(new Set(vistos)).toEqual(new Set(["https://verification.didit.me"]));
    expect(await leerFlujo({ clave: "k", flujo: "otro", fetch: responde })).toBeNull();
    await expect(leerFlujo({ clave: "k", flujo: "f", fetch: async () => new Response("", { status: 401 }) })).rejects.toThrow("401");
  });
});

describe("el vale que da el sitio", () => {
  const secreto = "v".repeat(32);
  const con = (contesta) => faltaEnElVale({ secreto, fetch: contesta });
  it("sirve si es de una IPv4, con el mismo secreto y de recién", async () => {
    const vale = async (s, cuando = Date.now()) => Response.json({ vale: await firmarVale("181.115.7.7", cuando, s) });
    expect(await con(() => vale(secreto))).toEqual([]);
    for (const mal of [() => vale("x".repeat(32)), () => vale(secreto, Date.now() - 3_600_000), async () => Response.json({ vale: null }), async () => Response.json(null)]) expect((await con(mal)).join()).toContain("no sirve");
  });
  it("si el sitio no lo da, o falta el secreto, lo dice", async () => {
    expect(await con(async () => new Response("", { status: 404 }))).toEqual(["el sitio contestó 404"]);
    expect(await con(async () => new Response("<html>"))).toEqual(["el sitio no contestó un vale"]);
    expect(await con(async () => Promise.reject(new TypeError("x")))).toEqual(["el sitio no contestó un vale"]);
    expect((await faltaEnElVale({ secreto: "" })).join()).toContain("IDENTIDAD_VALE_SECRETO");
  });
});

describe("el ensayo", () => {
  /** El cliente del servicio, de mentira, con lo que dice cada lectura. */
  function cliente(ambiente, borra = true) {
    const hechos = [];
    let status = "Not Started";
    let intento = "";
    return {
      hechos,
      terminar: async () => {
        hechos.push("terminar");
        status = "Approved";
        return new Response("{}", { status: 200 });
      },
      abrir: async (p) => ((intento = p.intento), { ok: true, sesion: "s" }),
      leer: async () => ({ ok: true, decision: { status, ambiente, intento, flujo: "f" } }),
      borrarRevision: async () => (hechos.push("borrar"), borra ? { ok: true } : { ok: false, codigo: "500" }),
      borrarFicha: async () => (hechos.push("ficha"), { ok: true }),
    };
  }
  it("abre, termina, lee y borra", async () => {
    const didit = cliente("sandbox");
    expect(await ensayar({ didit, clave: "k", flujo: "f", fetch: didit.terminar })).toEqual([]);
    expect(didit.hechos).toEqual(["terminar", "borrar", "ficha"]);
  });
  it("con la clave de la parte real no termina ninguna, y la que abrió la borra igual", async () => {
    const didit = cliente("live");
    expect(await ensayar({ didit, clave: "k", flujo: "f", fetch: didit.terminar })).toEqual(["no es la parte de prueba"]);
    expect(didit.hechos).toEqual(["borrar", "ficha"]);
  });
  it("con el cliente de verdad del servicio, la vuelta entera, y no queda nada allá", async () => {
    const falso = diditDeMentira();
    const pedir = async (u, init) => {
      const url = new URL(u);
      if (!url.pathname.endsWith("/simulate/")) return falso.atender(url, init);
      falso.terminar(falso.ultima(), "Approved");
      return Response.json({});
    };
    const didit = await clienteDelServicio({ clave: CLAVE, flujo: FLUJO, fetch: pedir });
    expect(await ensayar({ didit, clave: CLAVE, flujo: FLUJO, fetch: pedir })).toEqual([]);
    expect(falso.pedidos.map((p) => p.que)).toEqual(["abrir", "leer", "leer", "borrar", "leer", "ficha"]);
    expect([falso.revisiones.size, falso.fichas.size]).toEqual([0, 0]);
  });
  it("si no se borra, lo dice", async () => {
    const didit = cliente("sandbox", false);
    expect(await ensayar({ didit, clave: "k", flujo: "f", fetch: didit.terminar })).toEqual(["borrarla: 500"]);
  });
});
