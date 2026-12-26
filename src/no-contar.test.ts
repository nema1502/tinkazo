// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://tinkazo.app/"}
import { afterEach, expect, it, vi } from "vitest";
import deployments from "./stellar/deployments.json";

const ref = { net: "testnet", contract: deployments.testnet.contractId, id: "278" } as const;
const script = () => document.querySelector('script[src="/_vercel/insights/script.js"]');
const aviso = () => document.querySelector('[role="status"]')?.textContent;

async function abrir(ruta: string) {
  vi.resetModules();
  document.body.replaceChildren();
  history.replaceState({ pagina: 2 }, "", ruta);
  const { contar } = await import("./contar");
  const { countVisits, beforeSend } = await import("./analytics");
  const { crearRespuestas } = await import("./respuestas-confianza");
  countVisits();
  return { contar, beforeSend, respuestas: crearRespuestas() };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  script()?.remove();
  document.documentElement.lang = "es";
});

it("deja fuera los tres conteos hasta que se quita la marca en el mismo navegador", async () => {
  const enviar = vi.fn(() => true);
  vi.stubGlobal("navigator", { sendBeacon: enviar });
  vi.stubGlobal("fetch", enviar);
  for (const ruta of ["/?nocontar=1", "/verificar.html", "/?nocontar=otro"]) {
    const { contar, respuestas } = await abrir(ruta);
    expect(contar("google_window", { what: "closed" })).toBe(false);
    expect(respuestas.disponible(ref)).toBe(false);
    expect(await respuestas.enviar(ref, "yes")).toBe("bloqueada");
    expect(script()).toBeNull();
    expect(enviar).not.toHaveBeenCalled();
  }
  const { contar, respuestas } = await abrir("/?nocontar=0");
  expect(location.search).toBe("");
  expect(aviso()).toMatch(/quitamos/i);
  expect(contar("google_window", { what: "closed" })).toBe(true);
  expect(respuestas.disponible(ref)).toBe(true);
  expect(script()).not.toBeNull();
  expect((await abrir("/")).respuestas.disponible(ref)).toBe(true);
});

it("limpia la dirección antes de compartir sin cambiar el resto ni el estado", async () => {
  document.documentElement.lang = "en";
  await abrir("/verificar.html?lang=en&nocontar=1&x=a%20b#abc");
  expect(location.href).toBe("https://tinkazo.app/verificar.html?lang=en&x=a%20b#abc");
  expect(history.state).toEqual({ pagina: 2 });
  expect(aviso()).toMatch(/won.t count/i);
  const { marcarQr, conOrigen } = await import("./contar");
  const enlace = "https://tinkazo.app/verificar.html?nocontar=1#abc";
  expect(marcarQr(enlace)).toBe("https://tinkazo.app/verificar.html?o=qr#abc");
  expect(conOrigen(enlace, "home")).toBe("https://tinkazo.app/verificar.html#abc");
});

it("conserva la clave literal ?nocontar al limpiar y compartir", async () => {
  const ruta = "/?x=1&?nocontar=abc";
  await abrir(ruta + "&nocontar=1");
  expect(location.pathname + location.search).toBe(ruta);
  const { conOrigen } = await import("./contar");
  expect(conOrigen(ruta, "home")).toBe(ruta);
});

it("si no se puede guardar avisa y no cuenta esta página", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error(); });
  const { respuestas } = await abrir("/?nocontar=1");
  expect(aviso()).toMatch(/no se pudo guardar/i);
  expect(location.search).toBe("");
  expect(respuestas.disponible(ref)).toBe(false);
  expect(respuestas.ofrecible(ref)).toBe(false);
  expect(script()).toBeNull();
  expect((await abrir("/")).respuestas.ofrecible(ref)).toBe(true);
  vi.restoreAllMocks();
  expect((await abrir("/")).respuestas.disponible(ref)).toBe(true);
});

it("si no puede quitar la marca no confirma el cambio ni carga Vercel", async () => {
  await abrir("/?nocontar=1");
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw Error(); });
  const { respuestas } = await abrir("/?nocontar=0");
  expect(aviso()).toMatch(/no se pudo guardar/i);
  expect(respuestas.ofrecible(ref)).toBe(false);
  expect(script()).toBeNull();
});

it("el filtro de Vercel ya cargado respeta la marca de otra pestaña", async () => {
  const { beforeSend } = await abrir("/");
  await abrir("/?nocontar=1");
  expect(aviso()).toMatch(/no contamos/i);
  expect(beforeSend({ url: location.href })).toBeNull();
});
