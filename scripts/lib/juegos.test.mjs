import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { comprobarEdicion, FUERA_DEL_SELECTOR, LOS_DOCE, SELECTOR, juegosDe, juegosDelKit } from "./juegos.mjs";
import { aplicar } from "./nuevo-juego.mjs";

describe("los juegos del kit, para los auditores", () => {
  it("salen del catálogo: De pie, el primero que migró, está", () => {
    const ids = juegosDelKit();
    expect(ids).toContain("quien");
    for (const id of ids) expect(id).toMatch(/^[a-z]{3,12}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("una edición no tiene botón en el selector: se mira que su enlace la abra a ella y no a la carrera, con su nombre en los dos idiomas", () => {
    const de = (ruta) => readFileSync(ruta, "utf8"), textos = { cartas: de("src/ui/gamecard.ts"), diccionario: de("src/i18n.ts") };
    const mira = (x) => { const { abre, nombre } = comprobarEdicion("salar", { ...textos, actual: { es: "Carrera de noche", en: "Night race" }, ...x }); return [abre.ok, nombre.ok]; };
    expect(mira({})).toEqual([true, true]);
    // Cayó en la carrera de siempre, le falta un idioma, tiene un botón que no va o nadie le puso nombre.
    expect(mira({ actual: { es: "Carrera de llamas", en: "Llama race" } })).toEqual([false, false]);
    expect(mira({ diccionario: 'jgSalarN: "Carrera de noche"' })).toEqual([true, false]);
    expect(mira({ opcion: { id: "g-salar" } })).toEqual([false, true]);
    expect(mira({ cartas: "" })).toEqual([false, false]);
  });

  it("un juego recién generado entra sin tocar la lista", () => {
    const raiz = mkdtempSync(join(tmpdir(), "juegos-kit-"));
    try {
      mkdirSync(join(raiz, "src/games/pixi/kit"), { recursive: true });
      writeFileSync(join(raiz, "src/games/pixi/kit/catalogo.ts"), "export const CATALOGO = [\n  // >>> kit:catalogo (x)\n  // <<< kit:catalogo\n] as const;\n");
      writeFileSync(join(raiz, "src/i18n.ts"), "export const T = {\n  es: {\n    // >>> kit:i18n-es (x)\n    // <<< kit:i18n-es\n  },\n  en: {\n    // >>> kit:i18n-en (x)\n    // <<< kit:i18n-en\n  },\n};\n");
      expect(juegosDelKit(pathToFileURL(raiz + "/"))).toEqual([]);
      aplicar({ raiz, id: "prueba" });
      aplicar({ raiz, id: "pajaro" });
      expect(juegosDelKit(pathToFileURL(raiz + "/"))).toEqual(["prueba", "pajaro"]);
    } finally {
      rmSync(raiz, { recursive: true, force: true });
    }
  });

  it("los del selector y los que salieron no se pisan, y 'todos' son los ocho del selector", () => {
    expect(SELECTOR).toHaveLength(8);
    for (const j of FUERA_DEL_SELECTOR) expect(SELECTOR).not.toContain(j);
    // El pedido «doce» son trece desde que entró Bolillas (diciembre de 2026): los ocho y los cinco que salieron.
    expect(LOS_DOCE).toHaveLength(13);
    for (const j of LOS_DOCE.filter((x) => !SELECTOR.includes(x))) expect(FUERA_DEL_SELECTOR).toContain(j);
    expect(juegosDe("doce")).toEqual(LOS_DOCE);
    expect(juegosDe("todos")).toEqual(SELECTOR);
    expect(juegosDe("quien, sapo")).toEqual(["quien", "sapo"]);
  });
});
