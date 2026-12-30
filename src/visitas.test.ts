// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://tinkazo.app/"}
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PAGINAS } from "../workers/enlaces/src/conteo";
import { countVisits } from "./analytics";
import { DIA_DE_LAS_VISITAS } from "./visitas-desde";

const beacon = vi.fn((_url: string, _body: string) => true);
const pedido = vi.fn();
const script = () => document.querySelector('script[src="/_vercel/insights/script.js"]');
const enviado = (pagina: string, navegador: string) => JSON.stringify({ e: "visita", p: { pagina, navegador } });

/** Una página que se abre: la cuenta la analítica, como en el sitio. */
async function abrir(ruta = "/") {
  script()?.remove();
  history.replaceState(null, "", ruta);
  countVisits();
  await vi.dynamicImportSettled();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-08-01T23:59:59Z") });
  vi.stubEnv("VITE_VISITAS", "1");
  vi.stubGlobal("navigator", { sendBeacon: beacon });
  vi.stubGlobal("fetch", pedido);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  beacon.mockClear();
  pedido.mockClear();
  localStorage.clear();
  sessionStorage.clear();
  script()?.remove();
  Reflect.deleteProperty(document, "prerendering");
});

it.each([undefined, "", "0", "true"])("apagado (%s) no manda ni un pedido ni guarda la fecha, y la analítica sigue igual", async (valor) => {
  vi.stubEnv("VITE_VISITAS", valor);
  await abrir();
  expect(script()).not.toBeNull();
  expect(beacon).not.toHaveBeenCalled();
  expect(pedido).not.toHaveBeenCalled();
  expect(localStorage).toHaveLength(0);
});

it("prendido antes de tiempo no cuenta hasta que el día de los términos empezó en todo el mundo", async () => {
  for (const hora of ["00:00:00", "11:59:59"]) {
    vi.setSystemTime(new Date(`${DIA_DE_LAS_VISITAS}T${hora}Z`));
    await abrir();
  }
  expect(beacon).not.toHaveBeenCalled();
  expect(localStorage).toHaveLength(0);
  vi.setSystemTime(new Date(`${DIA_DE_LAS_VISITAS}T12:00:00Z`));
  await abrir();
  expect(beacon).toHaveBeenCalledOnce();
});

it("guarda solo el día UTC y manda solo el período mayor, con semanas desde el lunes", async () => {
  for (const [time, mark] of [
    ["08-01T23:59:58", "nuevo"], ["08-01T23:59:59", "otra"], ["08-02T00:00:00", "semana"],
    ["08-03T00:00:00", "dia"], ["08-30T12:00:00", "semana"], ["09-01T00:00:00", "mes"],
  ] as const) {
    vi.setSystemTime(new Date(`2027-${time}Z`));
    await abrir();
    expect({ ...localStorage }).toEqual({ "tinkazo.visita": `2027-${time.slice(0, 5)}` });
    expect(beacon).toHaveBeenLastCalledWith(expect.any(String), enviado("portada", mark));
  }
  expect(beacon).toHaveBeenCalledTimes(6);
  expect(pedido).not.toHaveBeenCalled();
});

it("la misma página abierta cuenta una sola vez aunque se pida dos", async () => {
  await abrir();
  countVisits();
  await vi.dynamicImportSettled();
  expect(beacon).toHaveBeenCalledOnce();
});

it.each([
  ["/en/", "portada"], ["/?o=qr#lista", "portada"], ["/en/precios.html", "precios"], ["/evento.html#v=2&n=Ana", "evento"],
  ["/verificar.html?x=privado", "verificar"], ["/c/privado#clave", "c"], ["/v/privado", "v"], ["/mi-fiesta/", "n"], ["/mi-fiesta", "n"],
  ["/vivo", "vivo"], ["/en/blog/nota.html", "blog"], ["/blog", "blog"],
])("%s no manda ni dirección, ni datos del enlace ni fecha", async (ruta, pagina) => {
  await abrir(ruta);
  expect(beacon.mock.calls.map((c) => c[1])).toEqual([enviado(pagina, "nuevo")]);
});

it.each(["/ajena.html", "/otra/ruta", "/en/ajena.html", "/prueba"])("omite %s, que no está en la lista", async (ruta) => {
  await abrir(ruta);
  expect(localStorage).toHaveLength(0);
  expect(beacon).not.toHaveBeenCalled();
});

it("cada página que arma el sitio está en la lista", () => {
  const config = readFileSync("vite.config.ts", "utf8");
  const armadas = [...config.matchAll(/resolve\(__dirname, "([a-z-]+)\.html"\)/g)].map((m) => m[1] === "index" ? "portada" : m[1]);
  expect(armadas.length).toBeGreaterThan(20);
  // 404 no cuenta visitas (docs/sitio.md).
  expect(armadas.filter((p) => p !== "404" && !(PAGINAS as readonly unknown[]).includes(p))).toEqual([]);
});

it.each(["getItem", "setItem"] as const)("si %s falla no cuenta: parecería un navegador nuevo cada vez", async (metodo) => {
  vi.spyOn(Storage.prototype, metodo).mockImplementation(() => { throw new Error("sin almacenamiento"); });
  await abrir();
  expect(beacon).not.toHaveBeenCalled();
});

it("si la fecha no queda guardada no cuenta, aunque escribirla no falle", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {});
  await abrir();
  expect(beacon).not.toHaveBeenCalled();
});

it.each(["marco", "localhost", "webdriver", "doNotTrack", "globalPrivacyControl", "marca", "demo"])("respeta %s", async (motivo) => {
  if (motivo === "marco") vi.stubGlobal("window", { parent: {} });
  else if (motivo === "localhost") vi.stubGlobal("location", new URL("http://localhost/"));
  else if (motivo === "marca") localStorage.setItem("tinkazo.nocontar", "1");
  else if (motivo !== "demo") Object.assign(navigator, { [motivo]: motivo === "doNotTrack" ? "1" : true });
  await abrir(motivo === "demo" ? "/?demo=1" : "/");
  expect(localStorage.getItem("tinkazo.visita")).toBeNull();
  expect(beacon).not.toHaveBeenCalled();
});

it.each([true, false])("una página adelantada espera a que se vea y vuelve a mirar las reglas (excluida: %s)", async (excluida) => {
  Object.defineProperty(document, "prerendering", { value: true, configurable: true, writable: true });
  await abrir();
  expect(localStorage).toHaveLength(0);
  expect(beacon).not.toHaveBeenCalled();
  if (excluida) Object.assign(navigator, { doNotTrack: "1" });
  Object.assign(document, { prerendering: false });
  document.dispatchEvent(new Event("prerenderingchange"));
  document.dispatchEvent(new Event("prerenderingchange"));
  await vi.dynamicImportSettled();
  expect(beacon).toHaveBeenCalledTimes(excluida ? 0 : 1);
});
