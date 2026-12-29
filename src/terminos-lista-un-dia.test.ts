import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { textosConCobro } from "./alta-textos-con-cobro";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";
import { DURA_MS } from "./ui/lista-un-dia";
import { DURA_MS as DURAN_LOS_NOMBRES_MS } from "./ui/nombres-por-ver";

/** Los Términos dicen cuánto queda en el aparato la lista que se está armando (#744): si cambia el plazo o el texto, los dos a la vez. */
const DICE = {
  es: "La lista que estás armando queda en esa pestaña y, con tu cuenta abierta, hasta un día en este aparato. Se borra al sellarla, al vaciarla, al salir de tu cuenta o, pasado el día, al volver a abrir la herramienta. Los nombres de una campaña o de equipos con un sorteo sin terminar también quedan hasta un día, y se borran antes al terminar el sorteo, al salir de tu cuenta o al borrar tu historial. Si entrás con otra cuenta sin tocar Salir, la dirección de la anterior queda en este aparato hasta que alguien lo toque.",
  en: "The list you're putting together stays in that tab and, with your account open, on this device for up to a day. It's deleted when you seal it, empty it, sign out or, after that day, the next time you open the tool. The names in a campaign or of teams with an unfinished draw also stay for up to a day, and they're deleted sooner when the draw is over, when you sign out or when you delete your history. If you sign in with another account without signing out, the address of the previous one stays on this device until someone signs out.",
};
/** Y desde cuándo. */
const DESDE = {
  es: /25 (?:de diciembre de 2026 )?sumamos (?:también )?que la lista que armás y los nombres de un sorteo sin terminar queden hasta un día en tu aparato\. Si cambian,/u,
  en: /(?:on the 25th|On December 25, 2026) we (?:also )?made the list you're putting together and the names in an unfinished draw stay on your device for up to a day\. If they change,/u,
};

describe("los Términos y la lista que se está armando", () => {
  it("dicen cuánto queda de verdad, en los dos idiomas y en la página", () => {
    expect([DURA_MS, DURAN_LOS_NOMBRES_MS]).toEqual([86_400_000, 86_400_000]);
    for (const l of ["es", "en"] as const) for (const texto of [String(T[l].tmQ4B), String(TEXTOS_MODO_OFICIAL[l].tmQ4B)]) {
      expect(texto, l).toContain(DICE[l]);
      expect(texto, l).not.toMatch(/solo en esa pestaña|only in that tab/u);
    }
    for (const l of ["es", "en"] as const) for (const texto of [T[l].tmMore4, TEXTOS_MODO_OFICIAL[l].tmMore4, textosConCobro("2026-12-03")[l].tmMore4]) expect(String(texto), l).toMatch(DESDE[l]);
    const html = readFileSync("terminos.html", "utf8");
    expect(html).toMatch(DESDE.es);
    expect(html).toContain(DICE.es);
    expect(html).not.toContain("solo en esa pestaña");
  });
});
