// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { roundTime } from "../protocol/quicknet-hora";
import { watchDraw, type Reading } from "./assist-watch";

const engines = vi.hoisted(() => ({ stadiumRace: vi.fn(), wheelSpin: vi.fn() }));
vi.mock("../games/race", () => engines);
vi.mock("../games/wheel", () => engines);

const round = 12345678;
const seal = { network: "testnet", id: "42", round, game: "race" } as const;
const verified = {
  ...seal, status: "verified", names: ["Sol", "Luna", "Mar", "Río"],
  winners: [2, 0], alternates: [1],
  beacon: { round, randomness: "ab".repeat(32), signature: "cd".repeat(48) },
} as const;
const guest = "_-".repeat(11);
const root = document.createElement("section");
const click = () => root.querySelector("button")!.click();
const play = vi.fn(async () => {});
const check = vi.fn();
let stop: () => void;
function open(data: Reading, link = "/ver#sorteo=42") {
  const read = vi.fn(async (): Promise<Reading> => data);
  stop = watchDraw(root, link, { read, play, check, language: "es" });
  return read;
}
afterEach(() => { stop(); vi.useRealTimers(); vi.clearAllMocks(); });

it.each(["sorteo=0", "sorteo=042", "sorteo=42&x=1", `sorteo=${"1".repeat(21)}`,
  `espectador=${guest.slice(1)}`, `espectador=${guest.repeat(6)}`, `espectador=${guest}=`])("rechaza %s sin consultar", fragment => {
  expect(open(verified, `/ver#${fragment}`)).not.toHaveBeenCalled();
  expect(root.textContent).toContain("enlace");
});

it.each(["race", "wheel"] as const)("%s: llegar tarde y repetir sin adelantar ni volver a consultar", async game => {
  const read = open({ ...verified, game }, `/ver#espectador=${guest}`);
  await Promise.resolve();
  expect(read).toHaveBeenCalledWith({ spectator: guest }, expect.anything());
  expect(root.textContent).not.toContain("Mar");
  expect(play).not.toHaveBeenCalled();
  for (let turn = 1; turn <= 2; turn++) {
    click();
    expect(root.textContent).not.toContain("Mar");
    await Promise.resolve();
    expect(play).toHaveBeenNthCalledWith(turn, game, verified.names, [2, 0], verified.beacon, expect.anything());
    expect(root.textContent).toMatch(/Ganadores.*Mar.*Sol.*Suplentes.*Luna/);
    expect(root.textContent).toContain("Ver de nuevo");
  }
  expect(read).toHaveBeenCalledTimes(1);
  root.querySelectorAll("button")[1]!.click();
  expect(check).toHaveBeenCalledWith({ ...seal, game });
});

it("cuenta hasta la ronda y empieza solo", async () => {
  vi.useFakeTimers({ now: roundTime(round) * 1000 - 2000 });
  const read = open({ ...seal, status: "waiting" });
  read.mockResolvedValue(verified);
  await vi.advanceTimersByTimeAsync(1000);
  expect(root.textContent).toContain("1 s");
  expect(play).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(play).toHaveBeenCalledOnce();
});

it.each([{ round: round + 1 }, { game: "wheel" }])("no cambia el sello al reintentar: %o", async change => {
  vi.useFakeTimers({ now: roundTime(round) * 1000 });
  const read = open({ ...seal, status: "waiting" });
  read.mockRejectedValueOnce(new Error("privado"));
  await vi.advanceTimersByTimeAsync(3000);
  expect(root.textContent).not.toContain("privado");
  read.mockResolvedValue({ ...verified, ...change } as Reading);
  click();
  await vi.advanceTimersByTimeAsync(0);
  expect(root.textContent).toContain("no coinciden");
  expect(play).not.toHaveBeenCalled();
});

it.each([{ network: "mainnet" }, { id: "43" }, { winners: [] }, { winners: [2, 1] },
  { alternates: [4] }, { beacon: { ...verified.beacon, round: 1 } }, { status: "unknown" }])("bloquea %o", async bad => {
  open({ ...verified, ...bad } as Reading);
  await Promise.resolve();
  expect(root.textContent).toContain("no coinciden");
  expect(root.querySelector("button")).toBeNull();
});

it("avisa si venció", async () => {
  open({ status: "expired" });
  await Promise.resolve();
  expect(root.textContent).toContain("venció");
});

it("sin lienzo muestra los puestos comprobados sin iniciar la animación", async () => {
  stop = watchDraw(root, "/ver#sorteo=42", { read: async () => verified, check, language: "es" });
  await Promise.resolve();
  click();
  await Promise.resolve();
  expect(root.textContent).toMatch(/animación.*Mar.*Sol.*Suplentes.*Luna/);
  expect(engines.stadiumRace).not.toHaveBeenCalled();
  expect(engines.wheelSpin).not.toHaveBeenCalled();
});

it("sin gráficos conserva los puestos comprobados", async () => {
  play.mockRejectedValueOnce(new Error());
  open(verified);
  await Promise.resolve();
  click();
  await Promise.resolve();
  expect(root.textContent).toMatch(/animación.*Mar.*Sol.*Suplentes.*Luna/);
});

it.each(["race", "wheel"] as const)("el adaptador espera el final real de %s y no corona suplentes", async game => {
  const canvas = document.createElement("canvas");
  canvas.id = "race-canvas";
  Object.defineProperty(canvas, "getContext", { value: () => ({}) });
  document.body.append(canvas);
  try {
    const data = structuredClone({ ...verified, game });
    stop = watchDraw(root, "/ver#sorteo=42", { read: async () => data, check, language: "en" });
    await Promise.resolve();
    Object.assign(data, { winners: [3] });
    click();
    await vi.dynamicImportSettled();
    const engine = game === "race" ? engines.stadiumRace : engines.wheelSpin;
    expect(engine).toHaveBeenCalledWith(verified.names, [2, 0], verified.beacon, expect.any(Function));
    expect(root.textContent).not.toContain("Mar");
    engine.mock.calls[0]![3]();
    await vi.waitFor(() => expect(root.textContent).toMatch(/Winners.*Mar.*Sol.*Alternates.*Luna/));
  } finally {
    canvas.remove();
  }
});

it("descarta respuestas tardías", async () => {
  const read = open(verified);
  stop();
  await Promise.resolve();
  expect(read).toHaveBeenCalledOnce();
  expect(root.textContent).toBe("");
});
