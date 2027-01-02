import { describe, expect, it } from "vitest";
import { SALA_SECRETO_MINIMO as EN_LA_SALA } from "../../../sala/src/activar";
import { SALA_SECRETO_MINIMO } from "../config";
import { SECRETO_MINIMO, VIDA_DEL_PASE_DEL_PREMIO_MS, paseDelPremio, sujetoDelPase } from "./pase-del-premio";
import { SESION_MS } from "./sesion";

const T = Date.UTC(2027, 0, 1, 12);
const SECRETO = "z".repeat(32);
const ANA = "a".repeat(64);

describe("el pase del premio de quien entra con la huella", () => {
  it("lo abre quien comparte el secreto, hasta su hora", async () => {
    const pase = (await paseDelPremio(ANA, T + SESION_MS, SECRETO)) as string;
    expect(await sujetoDelPase(pase, T, SECRETO)).toBe(ANA);
    expect(await sujetoDelPase(pase, T + SESION_MS - 1, SECRETO)).toBe(ANA);
    expect(await sujetoDelPase(pase, T + SESION_MS, SECRETO)).toBeNull();
    expect(pase).not.toContain(SECRETO);
  });

  it("con otra persona, otra hora, otra firma u otro secreto no dice nada", async () => {
    const pase = (await paseDelPremio(ANA, T + SESION_MS - 5, SECRETO)) as string;
    const [h, vence, sujeto, mac] = pase.split(".") as [string, string, string, string];
    const malos = [[h, vence, "b".repeat(64), mac], [h, String(Number(vence) + 1), sujeto, mac], [h, vence, sujeto, "A".repeat(43)], ["h2", vence, sujeto, mac], [h, vence, sujeto], [h, vence, sujeto.toUpperCase(), mac], [h, vence, sujeto, `${mac}A`]];
    for (const m of malos) expect(await sujetoDelPase(m.join("."), T, SECRETO), m.join(".").slice(0, 30)).toBeNull();
    expect(await sujetoDelPase(pase, T, "y".repeat(32))).toBeNull();
    for (const s of [undefined, "", "corto"]) expect([await sujetoDelPase(pase, T, s), await paseDelPremio(ANA, T, s)]).toEqual([null, null]);
    // Una hora que ninguna sesión puede decir, aunque esté bien firmada.
    expect(await sujetoDelPase((await paseDelPremio(ANA, T + SESION_MS + 1, SECRETO)) as string, T, SECRETO)).toBeNull();
  });

  it("sus dos números copiados son los de siempre", () => {
    expect([SECRETO_MINIMO, SECRETO_MINIMO]).toEqual([SALA_SECRETO_MINIMO, EN_LA_SALA]);
    expect(VIDA_DEL_PASE_DEL_PREMIO_MS).toBe(SESION_MS);
  });
});
