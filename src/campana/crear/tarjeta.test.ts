/** Los textos de la tarjeta para compartir la campaña, en los dos idiomas, con el día y las horas en la zona de la campaña. */

import { describe, expect, it } from "vitest";
import type { Lang } from "../../idioma";
import { TEXTOS_CAMPANA } from "../textos";
import { TEXTOS_CREAR_CAMPANA } from "../textos-crear";
import { diaConSemana, esCompu, textosDeLaTarjeta, type CampanaDeLaTarjeta } from "./tarjeta";

const LA_PAZ = "America/La_Paz";
const HORA = 3_600_000;
/** Jueves 19 de noviembre de 2026 a las 10:00 en La Paz, que va 4 horas detrás de UTC. */
const ABRE = Date.UTC(2026, 10, 19, 14, 0);
const CUARENTA = 400_000_000n;

const campana = (cambios: Partial<CampanaDeLaTarjeta> = {}): CampanaDeLaTarjeta => ({
  marca: "Alcancía Andina",
  color: "verde",
  logo: null,
  premios: [CUARENTA, CUARENTA, CUARENTA],
  lugar: { es: "Hackathon", en: "Hackathon" },
  zona: LA_PAZ,
  abreMs: ABRE,
  cierraMs: ABRE + 8 * HORA,
  sorteoMs: ABRE + 8.5 * HORA,
  ...cambios,
});

const tx =
  (idioma: Lang) =>
  (clave: string): string =>
    TEXTOS_CREAR_CAMPANA[idioma][clave] ?? TEXTOS_CAMPANA[idioma][clave] ?? clave;

describe("los textos de la tarjeta", () => {
  it("en español", () => {
    expect(textosDeLaTarjeta(campana(), "es", tx("es"))).toEqual({
      marca: "Alcancía Andina",
      color: "verde",
      logo: null,
      rotulo: "Sorteo",
      premio: "3 premios de 40 dólares digitales",
      gratis: "Participar es gratis",
      lugar: "Hackathon",
      dia: "Jueves, 19 de noviembre",
      horas: "De 10:00 a 18:00. Sorteo a las 18:30.",
      zona: "Horas de La Paz",
      anotarse: "Anotate en el lugar, escaneando el QR que se muestra ahí.",
    });
  });

  it("en inglés", () => {
    expect(textosDeLaTarjeta(campana(), "en", tx("en"))).toEqual({
      marca: "Alcancía Andina",
      color: "verde",
      logo: null,
      rotulo: "Draw",
      premio: "3 prizes of 40 digital dollars",
      gratis: "Taking part is free",
      lugar: "Hackathon",
      dia: "Thursday, November 19",
      horas: "From 10:00 to 18:00. Draw at 18:30.",
      zona: "Times in La Paz",
      anotarse: "Sign up at the venue by scanning the QR code shown there.",
    });
  });

  it("un solo premio dice el monto", () => {
    expect(textosDeLaTarjeta(campana({ premios: [CUARENTA] }), "es", tx("es")).premio).toBe("40 dólares digitales");
    expect(textosDeLaTarjeta(campana({ premios: [CUARENTA] }), "en", tx("en")).premio).toBe("40 digital dollars");
  });

  it("con el premio en mano dice el premio escrito en cada idioma y para cuántas personas, nunca un monto", () => {
    const enMano = campana({ premios: [0n, 0n, 0n], premioEnMano: { es: "Auriculares", en: "Headphones" } });
    expect(textosDeLaTarjeta(enMano, "es", tx("es")).premio).toBe("Auriculares, para 3 personas");
    expect(textosDeLaTarjeta(enMano, "en", tx("en")).premio).toBe("Headphones, for 3 people");
  });

  it("el lugar va en el idioma de la página", () => {
    const lugar = { es: "Feria del Libro", en: "Book Fair" };
    expect(textosDeLaTarjeta(campana({ lugar }), "es", tx("es")).lugar).toBe("Feria del Libro");
    expect(textosDeLaTarjeta(campana({ lugar }), "en", tx("en")).lugar).toBe("Book Fair");
  });

  it("el día y las horas son los de la zona de la campaña, no los del navegador", () => {
    // 19:30 del jueves en La Paz ya es viernes en Madrid.
    const tarde = Date.UTC(2026, 10, 19, 23, 30);
    const madrid = campana({ zona: "Europe/Madrid", abreMs: tarde, cierraMs: tarde + HORA, sorteoMs: tarde + 2 * HORA });
    expect(textosDeLaTarjeta(madrid, "es", tx("es"))).toMatchObject({
      dia: "Viernes, 20 de noviembre",
      horas: "De 00:30 a 01:30. Sorteo a las 02:30.",
      zona: "Horas de Madrid",
    });
    expect(diaConSemana(tarde, LA_PAZ, "es")).toBe("Jueves, 19 de noviembre");
    expect(diaConSemana(tarde, LA_PAZ, "en")).toBe("Thursday, November 19");
  });

  it("sin punto y coma, comillas angulares, rayas, punto medio, flechas ni palabras técnicas o de juegos de azar", () => {
    const tecnicas = /\b(blockchain|hash|firma|stellar|wallet|drand|json|archivo)\b/iu;
    const azar = /\b(rifa|loter[ií]a|boleto|ticket|apuesta|raffle|lottery|bet|suerte|luck)\b/iu;
    for (const idioma of ["es", "en"] as const) {
      const t = textosDeLaTarjeta(campana(), idioma, tx(idioma));
      for (const valor of Object.values(t).filter((v): v is string => typeof v === "string")) {
        expect(valor).not.toMatch(/[;«»—–·→←]/u);
        expect(valor).not.toMatch(tecnicas);
        expect(valor).not.toMatch(azar);
      }
    }
  });

  describe("cuando el cierre o el sorteo caen otro día que la apertura", () => {
    /** Jueves 19 de noviembre de 2026 a las 22:00 en La Paz. */
    const NOCHE = Date.UTC(2026, 10, 20, 2, 0);
    const horas = (cambios: Partial<CampanaDeLaTarjeta>, idioma: Lang): string => textosDeLaTarjeta(campana(cambios), idioma, tx(idioma)).horas;

    it("un cierre a las 02:00 dice que es del viernes, y el sorteo también", () => {
      const cruza = { abreMs: NOCHE, cierraMs: NOCHE + 4 * HORA, sorteoMs: NOCHE + 4.5 * HORA };
      expect(textosDeLaTarjeta(campana(cruza), "es", tx("es")).dia).toBe("Jueves, 19 de noviembre");
      expect(horas(cruza, "es")).toBe("De 22:00 a 02:00 del viernes. Sorteo el viernes a las 02:30.");
      expect(horas(cruza, "en")).toBe("From 22:00 to 02:00 on Friday. Draw on Friday at 02:30.");
    });

    it("con el cierre el mismo día y el sorteo al día siguiente, solo el sorteo lleva su día", () => {
      const sorteoManana = { sorteoMs: ABRE + 24 * HORA };
      expect(horas(sorteoManana, "es")).toBe("De 10:00 a 18:00. Sorteo el viernes a las 10:00.");
      expect(horas(sorteoManana, "en")).toBe("From 10:00 to 18:00. Draw on Friday at 10:00.");
    });

    it("un sorteo dos días después dice su día", () => {
      expect(horas({ sorteoMs: ABRE + 48 * HORA }, "es")).toBe("De 10:00 a 18:00. Sorteo el sábado a las 10:00.");
      expect(horas({ sorteoMs: ABRE + 48 * HORA }, "en")).toBe("From 10:00 to 18:00. Draw on Saturday at 10:00.");
    });

    it("el caso de siempre, todo el mismo día, no cambia", () => {
      expect(horas({}, "es")).toBe("De 10:00 a 18:00. Sorteo a las 18:30.");
      expect(horas({}, "en")).toBe("From 10:00 to 18:00. Draw at 18:30.");
    });

    it("el día se cuenta en la zona de la campaña: de 19:00 a 23:00 en La Paz es un solo día, aunque en UTC el cierre ya sea otro", () => {
      const tarde = Date.UTC(2026, 10, 19, 23, 0);
      expect(horas({ abreMs: tarde, cierraMs: tarde + 4 * HORA, sorteoMs: tarde + 4.5 * HORA }, "es")).toBe(
        "De 19:00 a 23:00. Sorteo a las 23:30.",
      );
    });
  });

  it("es una compu solo con puntero fino y sin pantalla táctil: ahí la tarjeta se baja", () => {
    expect(esCompu({ punteroFino: true, toques: 0 })).toBe(true);
    // Una laptop con pantalla táctil comparte como un celular.
    expect(esCompu({ punteroFino: true, toques: 10 })).toBe(false);
    expect(esCompu({ punteroFino: false, toques: 5 })).toBe(false);
    expect(esCompu({ punteroFino: false, toques: 0 })).toBe(false);
  });

  it("el inglés va sin tildes ni eñes", () => {
    const t = textosDeLaTarjeta(campana({ marca: "Nora Cafe" }), "en", tx("en"));
    for (const valor of Object.values(t).filter((v): v is string => typeof v === "string")) expect(valor).toMatch(/^[\x20-\x7e]*$/u);
  });
});
