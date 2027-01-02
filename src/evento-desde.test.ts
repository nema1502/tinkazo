import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DIA_DEL_LUGAR, DIA_DEL_PRECIO_FIJO, DIA_DEL_TOPE_DE_REGALO, DIA_DE_LOS_SHOWS, DIA_DE_QUIEN_LLEGA_TARDE, DIA_DE_TU_MARCA, conGratisMes, fechaDeLosTerminos, vigenciaDeLosTerminos } from "./alta-textos-con-cobro";
import { DIA_DE_LOS_NOMBRES, DIA_DEL_VIDEO, LOS_NOMBRES_DESDE } from "./video-desde";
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
    const precio = fechaDeLosTerminos(DIA_DEL_PRECIO_FIJO) as { es: string; en: string };
    const tope = fechaDeLosTerminos(DIA_DEL_TOPE_DE_REGALO) as { es: string; en: string };
    const shows = fechaDeLosTerminos(DIA_DE_LOS_SHOWS) as { es: string; en: string };
    const tarde = fechaDeLosTerminos(DIA_DE_QUIEN_LLEGA_TARDE) as { es: string; en: string };
    const nombres = fechaDeLosTerminos(DIA_DE_LOS_NOMBRES) as { es: string; en: string };
    const marca = fechaDeLosTerminos(DIA_DE_TU_MARCA) as { es: string; en: string };
    const lugar = fechaDeLosTerminos(DIA_DEL_LUGAR) as { es: string; en: string };
    const primera = {
      es: `Vigentes desde el ${precio.es}, cuando sumamos el precio fijo para organizar un sorteo con tu marca y lo que cuesta mandar un premio. El ${tope.es} habíamos sumado el tope de 8 sorteos en 24 horas si solo tuviste sorteos gratis. El ${shows.es} habíamos sumado que tu navegador recuerde qué shows viste. El ${tarde.es} habíamos sumado que quien abre tarde el enlace en vivo vea quién ganó en los dos últimos sorteos. El ${nombres.es} habíamos sumado que tu navegador recuerde los nombres completos de los premios. El ${lugar.es} habíamos sumado guardar un evento desde que preparás su pago. El ${marca.es} habíamos sumado Tu marca. El ${video.es} habíamos sumado el video de cada sorteo y que tu navegador recuerde con qué juego se vio. El ${DIA} habíamos sumado el evento entero que cuenta como uno solo. El `,
      en: `In effect since ${precio.en}, when we added the fixed price to organize a draw with your brand and what sending a prize costs. On ${tope.en} we had added the limit of 8 draws in 24 hours if you have only had free draws. On ${shows.en} we had added having your browser remember which shows you watched. On ${tarde.en} we had added letting anyone who opens the live link late see who won the last two draws. On ${nombres.en} we had added having your browser remember the full names of the prizes. On ${lugar.en} we had added keeping an event from the moment you get ready to pay for it. On ${marca.en} we had added Your brand. On ${video.en} we had added the video of each draw and having your browser remember which game it was shown with. On ${en} we had added whole events that count as one. On `,
    };
    const html = readFileSync("terminos.html", "utf8");
    const fuente = readFileSync("src/i18n.ts", "utf8");
    for (const l of ["es", "en"] as const) {
      // La misma frase que arma el sitio cuando se suma otra cosa, en cada lugar donde está escrita.
      expect(vigenciaDeLosTerminos(l, [{ sumado: "precio", fecha: DIA_DEL_PRECIO_FIJO }, { sumado: "regalo", fecha: DIA_DEL_TOPE_DE_REGALO }, { sumado: "shows", fecha: DIA_DE_LOS_SHOWS }, { sumado: "tarde", fecha: DIA_DE_QUIEN_LLEGA_TARDE }, { sumado: "nombres", fecha: DIA_DE_LOS_NOMBRES }, { sumado: "lugar", fecha: DIA_DEL_LUGAR }, { sumado: "marca", fecha: DIA_DE_TU_MARCA }, { sumado: "video", fecha: DIA_DEL_VIDEO }, { sumado: "evento", fecha: DIA_DEL_EVENTO_COMO_UNO }, { sumado: "errores", fecha: "2026-12-16" }]).startsWith(primera[l]), l).toBe(true);
      expect(String(TEXTOS_MODO_OFICIAL[l].tmMore4).startsWith(primera[l]), l).toBe(true);
      // El día de los nombres sale de su renglón, y no está escrito otra vez.
      expect(LOS_NOMBRES_DESDE[l]).toBe(nombres[l]);
      expect(fuente, l).toContain(`tmMore4: \`${primera[l].replace(nombres[l], `\${LOS_NOMBRES_DESDE.${l}}`)}`);
      expect(String(T[l].tmUnoA).startsWith(l === "es" ? `Desde el ${DIA}, un evento es` : `Since ${en}, an event is`), l).toBe(true);
      // Con el gratis por mes prendido, eso sigue primero.
      expect(conGratisMes(String(TEXTOS_MODO_OFICIAL[l].tmMore4), l, 5).startsWith(primera[l]), l).toBe(true);
    }
    expect(html).toContain(`<li data-i="tmMore4">${primera.es}`);
    expect(html).toContain(`<p data-i="tmUnoA">Desde el ${DIA}, un evento es`);
  });
});
