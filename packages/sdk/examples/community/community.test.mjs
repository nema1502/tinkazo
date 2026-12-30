import { expect, it } from "vitest";
import { redDeMentira } from "../../../pruebas/red-de-mentira";
import { Tinkazo } from "../../src/index";
import * as offline from "../../src/offline";
import { campaign, play } from "./campaign.js";

it.each([true, false])("Carrera con veinte papeles, dos puestos y suplente, con recibo guardado: %s", async withReceipt => {
  const red = redDeMentira();
  const connect = () => Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
  const verify = receipt => Tinkazo.verify(receipt, { fetch: red.fetch }, { clock: red.clock });
  const game = campaign(offline);
  expect(game.id).toBe("race");
  expect(red.sorteos).toHaveLength(0);
  let saved;
  const save = state => {
    saved = JSON.parse(JSON.stringify(state));
    if (!saved.receipt) {
      expect(red.sorteos).toHaveLength(0);
      expect(new Set(saved.tickets.map(t => t.code)).size).toBe(20);
    } else if (!saved.result) throw new Error("se cerró la página");
  };
  await expect(play(connect, verify, saved, save)).rejects.toThrow("se cerró la página");
  expect(saved.receipt).toContain("#");
  if (!withReceipt) saved = { tickets: saved.tickets };
  const result = await play(connect, verify, saved, save);
  expect(result.winners).toHaveLength(2);
  expect(result.alternates).toHaveLength(1);
  const codes = [...result.winners, ...result.alternates].map(w => w.code);
  expect(new Set(codes).size).toBe(3);
  for (const code of codes) expect(saved.tickets.some(t => t.code === code)).toBe(true);
  const again = () => { throw new Error("no hay que conectar de nuevo"); };
  expect(await play(again, verify, saved, save)).toEqual(result);
  await expect(play(again, verify, { ...saved, tickets: [] }, save)).rejects.toThrow("Check the saved tickets");
  expect(red.sorteos).toHaveLength(1);
});
