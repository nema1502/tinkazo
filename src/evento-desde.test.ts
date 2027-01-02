import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DIA_DEL_LUGAR, DIA_DEL_TOPE_DE_REGALO, DIA_DE_LOS_SHOWS, DIA_DE_QUIEN_LLEGA_TARDE, DIA_DE_TU_MARCA, conGratisMes, fechaDeLosTerminos, vigenciaDeLosTerminos } from "./alta-textos-con-cobro";
import { DIA_DE_LOS_NOMBRES, DIA_DEL_STAND, DIA_DEL_VIDEO, EL_STAND_DESDE, LOS_NOMBRES_DESDE } from "./video-desde";
import { DIA_DEL_EVENTO_COMO_UNO, EVENTO_COMO_UNO_DESDE_S } from "./evento-desde";
import { T } from "./i18n";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";

/**
 * La hora desde la que un evento entero cuenta como uno se escribe en un solo lugar (`evento-desde.ts`). Los documentos y los textos que
 * la dicen con palabras tienen que decir la misma: si la hora cambia, esta prueba nombra cuáles quedaron atrás.
 */

const enBolivia = (op: Intl.DateTimeFormatOptions, idioma = "es-BO"): string => new Intl.DateTimeFormat(idioma, { timeZone: "America/La_Paz", ...op }).format(new Date(EVENTO_COMO_UNO_DESDE_S * 1000));
/** "23 de diciembre de 2026" */
const DIA = enBolivia({ day: "numeric", month: "long", year: "numeric" });
const HORA = enBolivia({ hour: "2-digit", minute: "2-digit", hour12: false });

describe("la hora desde la que un evento entero cuenta como uno", () => {
  it("es una hora de verdad, en segundos", () => {
    expect(Number.isInteger(EVENTO_COMO_UNO_DESDE_S)).toBe(true);
    expect(DIA).toMatch(/^\d{1,2} de [a-z]+ de 2\d{3}$/);
  });

  it.each(["docs/protocolo.md", "docs/amenazas.md", "docs/evento.md"])("%s dice el mismo día y la misma hora", (f) => {
    expect(readFileSync(f, "utf8")).toContain(`${DIA} a las ${HORA} de Bolivia`);
  });

  it("los Términos dicen ese día, después de lo que se sumó más tarde, con la regla escrita, en los dos idiomas", () => {
    const en = enBolivia({ day: "numeric", month: "long", year: "numeric" }, "en-US");
    expect(fechaDeLosTerminos(DIA_DEL_EVENTO_COMO_UNO)).toEqual({ es: DIA, en });
    const video = fechaDeLosTerminos(DIA_DEL_VIDEO) as { es: string; en: string };
    const shows = fechaDeLosTerminos(DIA_DE_LOS_SHOWS) as { es: string; en: string };
    const tarde = fechaDeLosTerminos(DIA_DE_QUIEN_LLEGA_TARDE) as { es: string; en: string };
    const nombres = fechaDeLosTerminos(DIA_DE_LOS_NOMBRES) as { es: string; en: string };
    const marca = fechaDeLosTerminos(DIA_DE_TU_MARCA) as { es: string; en: string };
    const lugar = fechaDeLosTerminos(DIA_DEL_LUGAR) as { es: string; en: string };
    const stand = fechaDeLosTerminos(DIA_DEL_STAND) as { es: string; en: string };
    // El tope de quien solo tuvo sorteos gratis salió ese mismo día y va en la misma frase. Si uno de los dos se corre, son dos.
    expect(DIA_DEL_STAND).toBe(DIA_DEL_TOPE_DE_REGALO);
    const con = (stand: { es: string; en: string }, nombres: { es: string; en: string }) => ({
      es: `Vigentes desde el ${stand.es}, cuando sumamos el tope de 8 sorteos en 24 horas si solo tuviste sorteos gratis y que en un stand cada celular vea quién salió. El ${shows.es} habíamos sumado que tu navegador recuerde qué shows viste. El ${tarde.es} habíamos sumado que quien abre tarde el enlace en vivo vea quién ganó en los dos últimos sorteos. El ${nombres.es} habíamos sumado que tu navegador recuerde los nombres completos de los premios. El ${lugar.es} habíamos sumado guardar un evento desde que preparás su pago. El ${marca.es} habíamos sumado Tu marca. El ${video.es} habíamos sumado el video de cada sorteo y que tu navegador recuerde con qué juego se vio. El ${DIA} habíamos sumado el evento entero que cuenta como uno solo. El `,
      en: `In effect since ${stand.en}, when we added the limit of 8 draws in 24 hours if you have only had free draws and letting each phone at a booth see who was picked. On ${shows.en} we had added having your browser remember which shows you watched. On ${tarde.en} we had added letting anyone who opens the live link late see who won the last two draws. On ${nombres.en} we had added having your browser remember the full names of the prizes. On ${lugar.en} we had added keeping an event from the moment you get ready to pay for it. On ${marca.en} we had added Your brand. On ${video.en} we had added the video of each draw and having your browser remember which game it was shown with. On ${en} we had added whole events that count as one. On `,
    });
    // En el código, los dos días salen de su renglón y no están escritos otra vez.
    const primera = con(stand, nombres), escrita = con({ es: "${EL_STAND_DESDE.es}", en: "${EL_STAND_DESDE.en}" }, { es: "${LOS_NOMBRES_DESDE.es}", en: "${LOS_NOMBRES_DESDE.en}" });
    const html = readFileSync("terminos.html", "utf8");
    const fuente = readFileSync("src/i18n.ts", "utf8");
    for (const l of ["es", "en"] as const) {
      // La misma frase que arma el sitio cuando se suma otra cosa, en cada lugar donde está escrita.
      expect(vigenciaDeLosTerminos(l, [{ sumado: "stand", fecha: DIA_DEL_STAND }, { sumado: "shows", fecha: DIA_DE_LOS_SHOWS }, { sumado: "tarde", fecha: DIA_DE_QUIEN_LLEGA_TARDE }, { sumado: "nombres", fecha: DIA_DE_LOS_NOMBRES }, { sumado: "lugar", fecha: DIA_DEL_LUGAR }, { sumado: "marca", fecha: DIA_DE_TU_MARCA }, { sumado: "video", fecha: DIA_DEL_VIDEO }, { sumado: "evento", fecha: DIA_DEL_EVENTO_COMO_UNO }, { sumado: "errores", fecha: "2026-12-16" }]).startsWith(primera[l]), l).toBe(true);
      expect(String(TEXTOS_MODO_OFICIAL[l].tmMore4).startsWith(primera[l]), l).toBe(true);
      expect([EL_STAND_DESDE[l], LOS_NOMBRES_DESDE[l]]).toEqual([stand[l], nombres[l]]);
      expect(fuente, l).toContain(`tmMore4: \`${escrita[l]}`);
      expect(String(T[l].tmUnoA).startsWith(l === "es" ? `Desde el ${DIA}, un evento es` : `Since ${en}, an event is`), l).toBe(true);
      // Con el gratis por mes prendido, eso sigue primero.
      expect(conGratisMes(String(TEXTOS_MODO_OFICIAL[l].tmMore4), l, 5).startsWith(primera[l]), l).toBe(true);
    }
    expect(html).toContain(`<li data-i="tmMore4">${primera.es}`);
    expect(html).toContain(`<p data-i="tmUnoA">Desde el ${DIA}, un evento es`);
  });
});
