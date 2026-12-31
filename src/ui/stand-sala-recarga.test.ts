// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import type { Escucha, Sala } from "../sala/cliente";

const escuchar = vi.hoisted(() => vi.fn((_s: Sala, _e: Escucha) => ({ parar: vi.fn(), consultar: vi.fn() })));
vi.mock("../sala/cliente", () => ({ escucharSala: escuchar, enlaceDeSala: () => "https://sala.test/" }));
vi.mock("../sala/cifra", () => ({ descifrarNombre: async (_clave: string, dato: string) => dato }));
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: vi.fn() }));
vi.mock("./wallet-ui", () => ({ MARCA_INGRESAR: "tinkazo.abrir", currentSession: () => null, refrescarPuerta: vi.fn() }));
vi.mock("./freeze", () => ({ GUARDA_DESPUES_DE_SOLTAR_MS: 700, refreshFreezeLabel: vi.fn() }));
vi.mock("./draw", () => ({ newDraw: vi.fn() }));
vi.mock("./siguiente", () => ({ actualizarPaso: vi.fn() }));

it("al recargar el stand con la sala abierta recupera la escucha y sigue anotando gente antes de las etapas visuales", async () => {
  history.replaceState(null, "", "/#sortear");
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html").body.innerHTML;
  const sala: Sala = { id: "AbCd1234", token: "T".repeat(22), clave: "A".repeat(22), vence: Date.now() + 60_000, servicio: "https://sala.test" };
  sessionStorage.setItem("tinkazo.stand", "1");
  sessionStorage.setItem("tinkazo.sala", JSON.stringify({ sala, dejados: [] }));
  const { initStand } = await import("./stand");
  const { initStandSala, haySalaGuardada } = await import("./stand-sala");
  (await import("./participants")).bindParticipants();
  (await import("./premios")).montarPremios();
  (await import("./ganadores")).montarGanadores();
  (await import("./turnos")).montarTurnos();

  // Solo las llamadas del primer turno y en su orden: el evento lo emite el propio stand.
  const main = readFileSync("src/main.ts", "utf8");
  const inicio = main.slice(0, main.indexOf("const armado = lasEtapas("));
  for (const llamada of inicio.match(/^initStand(?:Sala\(\)|\(haySalaGuardada\));$/gm) ?? []) {
    if (llamada === "initStandSala();") initStandSala();
    else initStand(haySalaGuardada);
  }
  expect(document.body.dataset.stand).toBe("1");
  expect(escuchar).toHaveBeenCalledTimes(1);
  const [reabierta, escucha] = escuchar.mock.calls[0]!;
  expect(reabierta).toEqual(sala);
  escucha.alNombre(1, "Ana");
  escucha.alEstado!("en-vivo");
  escucha.alNombre(2, "Luis");
  await vi.waitFor(() => expect(document.querySelector<HTMLTextAreaElement>("#ta")?.value).toBe("Ana\nLuis"));
  expect(document.querySelector("#sala-nombres")?.textContent).toContain("Luis");
});
