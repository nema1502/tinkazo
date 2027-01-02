import { afterEach, expect, it, vi } from "vitest";
import { deQuienEs } from "./la-de-los-dolares";

afterEach(() => vi.unstubAllEnvs());
const de = (correo: string, cuentas: string[] = []) => deQuienEs({ cuenta: "G1", cuentas: () => cuentas, correo, suCorreo: () => "ana@example.org", pausa: async () => undefined });

it("sin el correo de quien entró con la huella, su cuenta de dólares nunca pasa por la de otra persona", async () => {
  vi.stubEnv("VITE_HUELLA_ENTRA", "1");
  expect(await de("")).toBe("no-se-sabe");
  expect(await de("", ["G1"])).toBe("suya");
  expect(await de("Ana@example.org")).toBe("suya");
  expect(await de("beto@example.org")).toBe("de-otra");
});
