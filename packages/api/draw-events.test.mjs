import { describe, expect, it } from "vitest";
import { eventsForChange } from "./draw-events.mjs";

const initial = { id: "d_7Ksx9", network: "testnet", status: "accepted", seal: "pending", resultAvailable: false, recorded: false };
const sealed = { ...initial, status: "processing", seal: "confirmed" };
const drawn = { ...sealed, resultAvailable: true };
const saved = { ...drawn, status: "completed", recorded: true };
const at = "2026-12-29T12:00:00.000Z";

describe("eventos de sorteo v1", () => {
  it.each([
    [initial, sealed, "seal-confirmed"],
    [sealed, drawn, "result-available"],
    [drawn, saved, "record-confirmed"],
    [drawn, { ...drawn, status: "failed" }, "failed"],
  ])("comunica solo el cambio %s → %s", (before, after, type) => {
    const data = { ...after, names: ["Ana"], proof: "privado", key: "no enviar", viewerUrl: "https://example.invalid" };
    const events = eventsForChange(before, data, 3, at);
    expect(events).toEqual([{
      version: 1, type, id: `testnet:d_7Ksx9:3:${type}`, drawId: "d_7Ksx9", stateVersion: 3, occurredAt: at,
    }]);
    expect(eventsForChange(before, after, 3, at)).toEqual(events);
    expect(eventsForChange(data, data, 4, at)).toEqual([]);
  });

  it("una actualización puede confirmar varios hechos con identificadores distintos", () => {
    const events = eventsForChange(initial, saved, 4, at);
    expect(events.map((e) => e.type)).toEqual(["seal-confirmed", "result-available", "record-confirmed"]);
    expect(new Set(events.map((e) => e.id)).size).toBe(3);
  });

  it("no mezcla sorteos, redes ni metadatos de entrega con el cambio", () => {
    for (const other of [{ id: "d_other" }, { network: "mainnet" }, { recorded: true }]) {
      expect(() => eventsForChange(initial, { ...sealed, ...other }, 3, at)).toThrow("Invalid draw change");
    }
    expect(() => eventsForChange({ ...initial, network: "mainnet" }, { ...sealed, network: "mainnet" }, 3, at)).toThrow("Invalid draw change");
    expect(() => eventsForChange(initial, sealed, 0, at)).toThrow("Invalid draw change");
    expect(() => eventsForChange(initial, sealed, 3, "ayer")).toThrow("Invalid draw change");
  });

  it("un envío sin confirmar no es un sello ni una falla definitiva", () => {
    expect(eventsForChange(initial, { ...initial, seal: "seal-unconfirmed" }, 2, at)).toEqual([]);
  });
});
