import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * El emblema de cuadraditos (`avatar.ts`) no es una persona: con la cara nueva, donde hay alguien va su personaje (#542). Los archivos
 * que todavía lo dibujan están acá con su motivo. Uno nuevo tiene que usar `ui/cara-de-persona.ts` en la página y `quien-es-quien.ts`
 * en los demás lados.
 */
const SRC = new URL("./", import.meta.url);
const CON_EMBLEMA: Readonly<Record<string, string>> = {
  "games/cablecar.ts": "el motor anterior, que solo se ve con ?motor=clasico",
  "games/ledger.ts": "el motor anterior, que solo se ve con ?motor=clasico",
  "games/overlay.ts": "el motor anterior, que solo se ve con ?motor=clasico",
  "games/race.ts": "el motor anterior, que solo se ve con ?motor=clasico",
  "games/wheel.ts": "el motor anterior, que solo se ve con ?motor=clasico",
  "games/pixi/stage.ts": "sin la cara nueva",
  "games/pixi/trompo.ts": "sin la cara nueva",
  "games/tres/wheel-3d.ts": "sin la cara nueva",
  "ui/account.ts": "la dirección de una cuenta, que no es una persona de la lista",
  "ui/cara-de-persona.ts": "sin la cara nueva",
  "ui/cuenta-chip.ts": "la dirección de una cuenta, que no es una persona de la lista",
  "ui/ganadores-de-la-verificacion.ts": "sin la cara nueva: con ella nadie se lo pasa",
  "verify.ts": "sin la cara nueva",
};
/** Los que pueden elegir entre el emblema y la persona: antes de dibujarlo preguntan por la cara nueva. */
const PREGUNTAN: Readonly<Record<string, RegExp>> = {
  "games/pixi/stage.ts": /caraDeRespaldo\(/,
  "games/pixi/trompo.ts": /conPersonas\(\)\) return null/,
  "games/tres/wheel-3d.ts": /caraDeRespaldo\(/,
  "ui/cara-de-persona.ts": /conMundo\(\) \?/,
  "ui/ganadores-de-la-verificacion.ts": /avatar \? /,
  "verify.ts": /conCaraNueva\(\) \?/,
};
const LLAMA = /(?<![\w.])(?:avatar|avatarTinta|drawAvatar)\s*\(|import\s*\{[^}]*\b(?:avatar|avatarTinta|drawAvatar)\b[^}]*\}\s*from\s*"[^"]*\/(?:avatar|state)"/;
const leer = (f: string): string => readFileSync(new URL(f, SRC), "utf8");

describe("el emblema", () => {
  it("no lo usa nadie más para una persona", () => {
    const usan = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/"))
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "avatar.ts" && LLAMA.test(leer(f)));
    expect(usan.sort()).toEqual(Object.keys(CON_EMBLEMA).sort());
  });

  it.each(Object.entries(PREGUNTAN))("%s pregunta antes por la cara nueva", (f, pregunta) => {
    expect(leer(f)).toMatch(pregunta);
  });

  it("la cuenta se reconoce por su dirección, no por un nombre", () => {
    expect(leer("ui/account.ts")).toContain("avatar(v.address");
    expect(leer("ui/cuenta-chip.ts")).toContain("avatar(e.direccion");
    // Y nadie más le pasa otra cosa.
    for (const f of ["ui/account.ts", "ui/cuenta-chip.ts"]) expect(leer(f).match(/(?<![\w.])avatar\s*\(/g), f).toHaveLength(1);
  });
});
