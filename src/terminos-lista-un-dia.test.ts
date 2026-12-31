import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { textosConCobro } from "./alta-textos-con-cobro";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";
import { LO_DEL_APARATO_DESDE } from "./video-desde";
import { DURA_MS } from "./ui/lista-un-dia";
import { DURA_MS as DURAN_LOS_NOMBRES_MS } from "./ui/nombres-por-ver";

/** Los Términos dicen cuánto queda en el aparato la lista que se está armando (#744): si cambia el plazo o el texto, los dos a la vez. */
const DICE = {
  es: "La lista que estás armando queda en esa pestaña y, con tu cuenta abierta, hasta un día en este aparato, igual que los nombres de una campaña o de equipos con un sorteo sin terminar. Se borran al sellar, vaciar o terminar, al salir de tu cuenta o, pasado el día, al volver a abrir la herramienta. Si cambiás de cuenta, la dirección de la anterior queda hasta que alguien toque Salir, y de eso queda la hora.",
  en: "The list you're putting together stays in that tab and, with your account open, on this device for up to a day, like the names in a campaign or of teams with an unfinished draw. They're deleted when you seal, empty or finish, when you sign out or, after that day, the next time you open the tool. If you switch accounts, the address of the previous one stays until someone signs out, and the time of that is kept.",
};
/** Y desde cuándo: es lo último que cambió, así que la vigencia empieza por ahí. */
const DESDE = {
  es: `Vigentes desde el ${LO_DEL_APARATO_DESDE.es}, cuando sumamos que la lista y los nombres de un sorteo sin terminar queden hasta un día en tu aparato.`,
  en: `In effect since ${LO_DEL_APARATO_DESDE.en}, when we added letting the list and names of an unfinished draw stay on your device for up to a day.`,
};

describe("los Términos y la lista que se está armando", () => {
  it("dicen cuánto queda de verdad, en los dos idiomas y en la página", () => {
    expect([DURA_MS, DURAN_LOS_NOMBRES_MS]).toEqual([86_400_000, 86_400_000]);
    for (const l of ["es", "en"] as const) for (const texto of [String(T[l].tmQ4B), String(TEXTOS_MODO_OFICIAL[l].tmQ4B)]) {
      expect(texto, l).toContain(DICE[l]);
      expect(texto, l).not.toMatch(/solo en esa pestaña|only in that tab/u);
    }
    for (const l of ["es", "en"] as const) for (const texto of [T[l].tmMore4, TEXTOS_MODO_OFICIAL[l].tmMore4, textosConCobro("2026-12-03")[l].tmMore4]) expect(String(texto).startsWith(DESDE[l]), l).toBe(true);
    const html = readFileSync("terminos.html", "utf8");
    expect(html).toContain(`<li data-i="tmMore4">${DESDE.es}`);
    expect(html).toContain(DICE.es);
    expect(html).not.toContain("solo en esa pestaña");
  });
});
