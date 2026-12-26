import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { countVisits } from "./visitas";

const analytics = { countVisits: vi.fn() };
const beacon = vi.fn(() => true);
const page = new URL("https://tinkazo.app/?dato=privado#lista");
const doc = Object.assign(new EventTarget(), { prerendering: false });
const storage = {
  getItem: vi.fn((_key: string): string | null => null),
  setItem: vi.fn((_key: string, _value: string) => {}),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-01T23:59:59Z"));
  page.pathname = "/";
  const top = {};
  vi.stubGlobal("window", Object.assign(top, { parent: top }));
  vi.stubGlobal("document", doc);
  vi.stubGlobal("location", page);
  vi.stubGlobal("navigator", { sendBeacon: beacon });
  const data = new Map<string, string>();
  storage.getItem.mockImplementation(key => data.get(key) ?? null);
  storage.setItem.mockImplementation((key, value) => { data.set(key, value); });
  vi.stubGlobal("localStorage", storage);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("por defecto solo llama a Vercel, sin consultar la fecha", async () => {
  await countVisits(analytics);
  expect(analytics.countVisits).toHaveBeenCalledOnce();
  expect(storage.getItem).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(beacon).not.toHaveBeenCalled();
});

it("guarda solo el día UTC y manda solo el período mayor, con semanas desde el lunes", async () => {
  for (const [time, mark] of [
    ["11-01T23:59:58", "nuevo"], ["11-01T23:59:59", "otra"], ["11-02T00:00:00", "semana"],
    ["11-03T00:00:00", "dia"], ["11-30T12:00:00", "semana"], ["12-01T00:00:00", "mes"],
  ] as const) {
    vi.setSystemTime(new Date(`2026-${time}Z`));
    await countVisits(analytics, true);
    expect(storage.setItem).toHaveBeenLastCalledWith("tinkazo.visita", `2026-${time.slice(0, 5)}`);
    expect(beacon).toHaveBeenLastCalledWith(expect.any(String), JSON.stringify({ e: "visita", p: { pagina: "portada", navegador: mark } }));
  }
  expect(beacon).toHaveBeenCalledTimes(6);
});

it.each([
  ["/en/", "portada"], ["/en/precios.html", "precios"], ["/evento.html", "evento"], ["/verificar.html", "verificar"],
  ["/c/privado", "c"], ["/v/privado", "v"], ["/mi-fiesta/", "n"], ["/en/blog/nota.html", "blog"],
])("%s no manda ni dirección, ni datos del enlace ni fecha", async (path, pagina) => {
  page.pathname = path;
  await countVisits(analytics, true);
  expect(beacon).toHaveBeenCalledWith(expect.any(String), JSON.stringify({ e: "visita", p: { pagina, navegador: "nuevo" } }));
});

it.each(["/ajena.html", "/otra/ruta", "/en/ajena.html"])("omite %s fuera de lista", async path => {
  page.pathname = path;
  await countVisits(analytics, true);
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(beacon).not.toHaveBeenCalled();
});

it.each(["getItem", "setItem"] as const)("sin %s no inventa nuevos", async method => {
  storage[method].mockImplementation(() => { throw Error(); });
  await countVisits(analytics, true);
  expect(analytics.countVisits).toHaveBeenCalledOnce();
  expect(beacon).not.toHaveBeenCalled();
});

it("si no persiste la fecha no suma aunque la escritura no falle", async () => {
  storage.setItem.mockImplementation(() => {});
  await countVisits(analytics, true);
  expect(beacon).not.toHaveBeenCalled();
});

it.each(["marco", "localhost", "webdriver", "doNotTrack", "globalPrivacyControl", "marca", "demo"])("respeta %s", async reason => {
  if (reason === "marco") vi.stubGlobal("window", { parent: {} });
  else if (reason === "localhost") vi.stubGlobal("location", new URL("http://localhost/"));
  else if (reason === "marca") storage.getItem.mockReturnValue("1");
  else if (reason === "demo") vi.stubGlobal("location", new URL("https://tinkazo.app/?demo=1"));
  else Object.assign(navigator, { [reason]: reason === "doNotTrack" ? "1" : true });
  await countVisits(analytics, true);
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(beacon).not.toHaveBeenCalled();
});

it.each([true, false])("espera a que se vea y vuelve a comprobar la exclusión (%s)", async blocked => {
  doc.prerendering = true;
  await countVisits(analytics, true);
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(beacon).not.toHaveBeenCalled();
  if (blocked) Object.assign(navigator, { doNotTrack: "1" });
  doc.prerendering = false;
  doc.dispatchEvent(new Event("prerenderingchange"));
  doc.dispatchEvent(new Event("prerenderingchange"));
  expect(beacon).toHaveBeenCalledTimes(blocked ? 0 : 1);
  expect(analytics.countVisits).toHaveBeenCalledOnce();
});
