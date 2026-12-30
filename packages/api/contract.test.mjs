import { expect, it } from "vitest";
import { redDeMentira } from "../pruebas/red-de-mentira";
import { Tinkazo, isTinkazoError } from "../sdk/src/index";
import cases from "./cases.json";

// review no usa la red. Conectar sí, y va contra la de mentira.
const red = redDeMentira();
const sdk = await Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });

it.each(cases)("revisión del SDK: %s", (_, options, expected) => {
  const request = { what: "Taller", people: ["P1", "P2", "P3"], ...options };
  try {
    sdk.review(request);
    expect(expected).toBe(true);
  } catch (error) {
    if (!isTinkazoError(error)) throw error;
    expect(expected).not.toBe(true);
    if (expected !== false) expect(error.code).toBe(expected);
    expect(JSON.stringify(error)).not.toMatch(/P[123]/i);
  }
});
