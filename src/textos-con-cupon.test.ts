import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { TEXTOS_SIN_COMISION } from "./comision-en-textos";
import { HAY_MODO_OFICIAL, TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";
import { FRASES_CUPON_DE_ENTRADA, problemasDeLasPaginasEnOficial } from "./alta-textos-con-cobro";
import { problemasDeAlta } from "./stellar/alta-build";

/**
 * Con el regalo de bienvenida, quien organiza tiene sus primeros 3 sorteos oficiales gratis y para más usa un cupón:
 * nadie necesita un cupón para entrar al modo Oficial. Las páginas de lectura lo dicen, dicen quién paga la comisión de
 * la red en Oficial (mientras te queden sorteos oficiales, Tinkazo; con la billetera propia, quien entra) y los términos
 * dicen qué guarda el servicio al dar el regalo y al canjear un cupón. Esos textos viven en el diccionario del modo
 * Oficial (`i18n-modo-oficial.ts`) y el HTML de las páginas trae los mismos (`seo.test.ts` y `revision-textos.test.ts`
 * los comparan).
 */

const IDIOMAS = ["es", "en"] as const;
const CLAVES = ["nextBody", "faq3a", "cfCostoB", "tmPatrocinio", "tmMore1", "prNote", "rulF3B"];
const DE_QUIEN_PAGA = ["nextBody", "faq3a", "cfCostoB", "tmPatrocinio"];
/** Las claves que dicen el regalo, con la frase entera, letra por letra. */
const DEL_REGALO = ["prNote", "faq3a", "nextBody", "cfCostoB", "tmPatrocinio", "rulF3B"];
const REGALO = {
  es: "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre.",
  en: "Run your first 3 Live draws for free. For more, use a coupon. Taking part and checking are always free.",
} as const;
const texto = (l: (typeof IDIOMAS)[number], k: string): string => String(T[l][k]);
/**
 * Las únicas frases que pueden nombrar dólares: lo que paga hoy quien organiza una campaña con premios en dólares
 * digitales, que ya se cobra (issue 339). Sin montos: los pone la configuración del build. La ruleta ya no está acá:
 * su frase entra solo con la comisión configurada (comision-en-textos.ts), así que sin ella no nombra dólares.
 */
const FRASE_COMISION: Readonly<Record<string, { es: string; en: string }>> = {
  faq3a: {
    es: "Si tu gente se anota sola, con un QR y tu marca, pagás un precio fijo.",
    en: "If people sign up on their own, with a QR code and your brand, you pay one fixed price.",
  },
};

/** La publicación de producción que abre en Oficial, con todo lo que pide. */
const OFICIAL = {
  VERCEL_ENV: "production",
  VITE_STELLAR_NETWORK: "mainnet",
  VITE_ALTA: "1",
  VITE_PATROCINIO_URL_MAINNET: "https://pm.tinkazo.app",
  VITE_POLLAR_PUBLISHABLE_KEY_MAINNET: "pub_de_prueba",
};
const raiz = new URL("../", import.meta.url);
const PAGINAS: Readonly<Record<string, string>> = Object.fromEntries(
  readdirSync(raiz)
    .filter((f) => f.endsWith(".html"))
    .map((f) => [f, readFileSync(new URL(f, raiz), "utf8")]),
);

describe("los textos del regalo de las páginas de lectura", () => {
  it("son estas claves, en el diccionario del modo Oficial y en los dos idiomas", () => {
    expect(HAY_MODO_OFICIAL).toBe(true);
    for (const l of IDIOMAS) {
      for (const k of CLAVES) {
        expect(Object.keys(TEXTOS_MODO_OFICIAL[l]), `${l} ${k}`).toContain(k);
        // rulF3B y faq3a son la excepción: sin la comisión configurada (como en las pruebas) el diccionario las cambia por
        // la frase sin el cobro.
        const sinElCobro = k === "rulF3B" || k === "faq3a";
        expect(T[l][k], `${l} ${k}`).toBe(sinElCobro ? (TEXTOS_SIN_COMISION[l] as Record<string, string>)[k] : TEXTOS_MODO_OFICIAL[l][k]);
      }
    }
  });

  it("dicen el regalo de quien organiza con la misma frase, y participar y comprobar siguen gratis siempre", () => {
    for (const k of DEL_REGALO) {
      for (const l of IDIOMAS) expect(texto(l, k), `${l} ${k}`).toContain(REGALO[l]);
    }
  });

  it("precios abre con el regalo y nada más", () => {
    expect(texto("es", "prNote")).toBe(REGALO.es);
    expect(texto("en", "prNote")).toBe(REGALO.en);
  });

  it("con lo que paga una empresa, la nota de arriba de precios también abre con el regalo", () => {
    expect(texto("es", "prNoteComision")).toBe(
      "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Si tu gente se anota sola, con un QR y tu marca, pagás US$ {p}. " +
        "Participar y comprobar es gratis, siempre.",
    );
    expect(texto("en", "prNoteComision")).toBe(
      "Run your first 3 Live draws for free. For more, use a coupon. If people sign up on their own, with a QR code and your brand, you pay US$ {p}. " +
        "Taking part and checking are always free.",
    );
  });

  it("ninguno dice que el modo Oficial pide el cupón de tu evento para entrar", () => {
    const deEntrada = [...FRASES_CUPON_DE_ENTRADA, /your event coupon/i];
    for (const k of [...CLAVES, "prNoteComision"]) {
      for (const l of IDIOMAS) {
        for (const frase of deEntrada) expect(texto(l, k), `${l} ${k}`).not.toMatch(frase);
      }
    }
  });

  it("las páginas como están escritas dejan salir la publicación de producción que abre en Oficial", () => {
    expect(problemasDeLasPaginasEnOficial(OFICIAL, PAGINAS)).toEqual([]);
  });

  it("quién paga: en Oficial lo cubre Tinkazo mientras te quede saldo, y con la billetera propia lo paga quien entra", () => {
    // Precios y Términos pasan a contar eventos; la pregunta frecuente y el costo no, y dicen usos, que vale en los dos casos.
    for (const k of DE_QUIEN_PAGA) {
      const sinConvertir = k === "faq3a" || k === "cfCostoB";
      expect(texto("es", k), k).toContain(sinConvertir ? "mientras te queden usos en Oficial" : "mientras te queden sorteos oficiales");
      expect(texto("en", k), k).toContain(sinConvertir ? "while you have Live uses left" : "while you have Live draws left");
      expect(texto("es", k), k).toMatch(/propia billetera/);
      expect(texto("en", k), k).toMatch(/own wallet/);
    }
    expect(texto("es", "nextBody")).toContain(
      "El costo de sellar lo paga Tinkazo en el modo Prueba, y también en el modo Oficial mientras te queden sorteos oficiales. " +
        `${REGALO.es} En el modo Oficial, quien entra con su propia billetera paga la comisión de la red, que es de centavos.`,
    );
    expect(texto("en", "nextBody")).toContain(
      "Tinkazo pays the cost of sealing in Test mode, and in Live mode too while you have Live draws left. " +
        `${REGALO.en} In Live mode, if you sign in with your own wallet, you pay the network's charge, which is a few cents.`,
    );
    expect(
      texto("es", "faq3a").endsWith(
        "En el modo Oficial, Tinkazo cubre la comisión de la red mientras te queden usos en Oficial. " +
          "En ese modo, quien entra con su propia billetera la paga de su cuenta.",
      ),
    ).toBe(true);
    expect(
      texto("en", "faq3a").endsWith(
        "In Live mode, Tinkazo covers the network's charge while you have Live uses left. " +
          "In that mode, if you sign in with your own wallet, you pay it from your account.",
      ),
    ).toBe(true);
    expect(texto("es", "cfCostoB")).toContain(
      "En el modo Oficial lo paga Tinkazo mientras te queden usos en Oficial, y quien entra con su propia billetera lo paga de su cuenta.",
    );
    expect(texto("en", "cfCostoB")).toContain(
      "In Live mode Tinkazo pays it while you have Live uses left, and if you sign in with your own wallet, you pay it from your account.",
    );
    expect(texto("es", "tmPatrocinio")).toContain(
      "En el modo Oficial, Tinkazo cubre esa comisión mientras te queden sorteos oficiales. " +
        "En ese modo, quien entra con su propia billetera la paga de su cuenta.",
    );
    expect(texto("en", "tmPatrocinio")).toContain(
      "In Live mode, Tinkazo covers that charge while you have Live draws left. " +
        "In that mode, if you sign in with your own wallet, you pay it from your account.",
    );
  });

  it("lo de la billetera propia queda dicho dentro del modo Oficial, y el cupón no se pega al nombre de Tinkazo", () => {
    // Una oración suelta sobre la billetera propia, sin el modo, valdría también para el modo Prueba, donde la comisión
    // la cubre Tinkazo. Y sin la coma, el cupón de tu evento Tinkazo se lee como el nombre del evento.
    const idiomas = [
      ["es", /propia billetera/, /modo Oficial|ese modo/],
      ["en", /own wallet/, /Live mode|that mode/],
    ] as const;
    for (const k of DE_QUIEN_PAGA) {
      for (const [l, billetera, modo] of idiomas) {
        const oraciones = texto(l, k).split(/(?<=\.)\s+/).filter((o) => billetera.test(o));
        expect(oraciones.length, `${l} ${k}`).toBeGreaterThan(0);
        for (const o of oraciones) expect(o, `${l} ${k}`).toMatch(modo);
      }
      expect(texto("es", k), k).not.toMatch(/cupón de tu evento Tinkazo/);
      expect(texto("en", k), k).not.toMatch(/coupon from your event Tinkazo/);
    }
  });

  it("los términos dicen que el regalo es una vez por persona y que vale 60 días", () => {
    const es = "Los 3 sorteos oficiales gratis se dan una sola vez por persona y valen 60 días desde que los recibís.";
    const en = "The 3 free Live draws are given only once per person and last 60 days from when you get them.";
    expect(texto("es", "tmPatrocinio").endsWith(es)).toBe(true);
    expect(texto("en", "tmPatrocinio").endsWith(en)).toBe(true);
  });

  it("lo de Prueba sigue igual: ahí no hay cupón y Tinkazo cubre la comisión", () => {
    expect(texto("es", "tmPatrocinio")).toContain("En el modo Prueba, Tinkazo cubre la comisión que cobra la red por sellar y sortear.");
    expect(texto("en", "tmPatrocinio")).toContain("In Test mode, Tinkazo covers the charge the network makes for sealing and drawing.");
    expect(texto("es", "cfCostoB")).toContain("En el modo Prueba lo paga Tinkazo.");
    expect(texto("en", "cfCostoB")).toContain("In Test mode Tinkazo pays it.");
    // La respuesta de cuánto cuesta abre con el regalo y dice que paga quien organiza una campaña con premios en
    // dólares digitales, sin montos, y que los precios están en Precios (issue 339).
    // Eso lo dice el diccionario del modo Oficial. Sin la comisión configurada (como en las pruebas) el diccionario no
    // anuncia el cobro y sigue con lo de quién paga la red (comision-en-textos.ts).
    expect(
      (TEXTOS_MODO_OFICIAL.es.faq3a as string).startsWith(`${REGALO.es} ${FRASE_COMISION.faq3a?.es} Los precios están en la página Precios.`),
    ).toBe(true);
    expect(
      (TEXTOS_MODO_OFICIAL.en.faq3a as string).startsWith(`${REGALO.en} ${FRASE_COMISION.faq3a?.en} The prices are on the Pricing page.`),
    ).toBe(true);
    expect(texto("es", "faq3a").startsWith(`${REGALO.es} En el modo Oficial, Tinkazo cubre la comisión de la red`)).toBe(true);
    expect(texto("en", "faq3a").startsWith(`${REGALO.en} In Live mode, Tinkazo covers the network's charge`)).toBe(true);
  });

  it("los términos dicen qué guarda el servicio al dar el regalo, y después qué guarda al canjear un cupón y qué no", () => {
    expect(texto("es", "tmMore1")).toMatch(/^No hay publicidad ni rastreadores que te sigan de un sitio a otro/);
    expect(texto("es", "tmMore1")).toContain("Al compartir o mostrar en grande, se guarda en Cloudflare una copia cifrada del comprobante, que incluye la lista.");
    expect(texto("es", "tmMore1")).toContain("No guarda la lista, nombres ni direcciones IP.");
    // Un fondo, sin decir de quién, se puede leer como un fondo de terceros que paga las comisiones.
    expect(texto("es", "tmMore1")).toContain("Para cuidar el saldo con que Tinkazo la paga, ese servicio anota los sellos de cada cuenta");
    expect(texto("en", "tmMore1")).toContain("To protect the balance Tinkazo pays it from, that service records each account's seals");
    for (const l of IDIOMAS) expect(texto(l, "tmMore1"), l).not.toMatch(/\bfondo\b|\bfund\b/);
    expect(texto("es", "tmMore1")).toContain(
      "Para darte tus 3 sorteos oficiales gratis una sola vez, ese servicio confirma tu sesión con Pollar y guarda el identificador que Pollar " +
        "le da a tu cuenta, tu dirección pública, cuándo los recibiste y cuántos te quedan. Para no darlos dos veces a la misma persona, guarda también un código hecho con tu correo. " +
        "No guarda tu correo ni tu nombre. Si los recibís al preparar un aparato, lo que guarda está en el recuadro Si sellás con tu huella, tu cara o tu PIN, más arriba. " +
        "Si canjeás un cupón de evento,",
    );
    expect(texto("es", "tmMore1")).toMatch(
      /Si canjeás un cupón de evento, ese servicio confirma tu sesión con Pollar y guarda el identificador que Pollar le da a tu cuenta, tu dirección pública, el evento y una huella del cupón, la hora del canje y cuántos sorteos oficiales te quedan\. Para no darte dos veces los sorteos de un mismo evento si entrás por otro camino, guarda también un código hecho con tu correo junto al evento\. Ese correo se lo pide a Pollar\. No guarda tu correo, tu nombre, la llave de tu sesión ni el código del cupón\. Si canjeás un cupón o comprás sorteos en un aparato que sella con tu huella, tu cara o tu PIN, quedan a nombre de tu cuenta de Tinkazo: ese servicio confirma tu sesión de Tinkazo y guarda el código de tu cuenta, sin preguntarle nada a Pollar\. Los topes por dirección IP se cuentan en memoria, menos los de preparar aparatos y los de los sorteos gratis que recibís al prepararlos, que guardan un código de la conexión\. La dirección nunca se escribe en disco ni en registros\.$/,
    );
    expect(texto("en", "tmMore1")).toMatch(/^No ads and no trackers that follow you from site to site\./);
    // La nota ya no dice que no hay ninguna base de participantes: remite al recuadro de quien se anota con Google, sin decir que es la única.
    expect(texto("es", "tmMore1")).toContain("Si te anotás con tu cuenta de Google y la pantalla lo dice, guardamos tu correo, tu nombre y tu foto");
    expect(texto("en", "tmMore1")).toContain("If you sign up with your Google account and the screen says so, we keep your email, name and photo");
    expect(texto("en", "tmMore1")).toContain(
      "To give you your 3 free Live draws only once, that service checks your session with Pollar and stores the identifier Pollar gives " +
        "your account, your public address, when you got them and how many you have left. To avoid giving them twice to the same person, it also stores a code made from your email. " +
        "It doesn't store your email or your name. If you get them when you set up a device, what it stores is in the box If you seal with your fingerprint, face or PIN above. " +
        "If you redeem an event coupon,",
    );
    expect(texto("en", "tmMore1")).toMatch(
      /If you redeem an event coupon, that service checks your session with Pollar and stores the identifier Pollar gives your account, your public address, the event and a fingerprint of the coupon, the time you redeemed it and how many Live draws you have left\. To avoid giving you the draws of the same event twice if you come in another way, it also stores a code made from your email next to the event\. It asks Pollar for that email\. It doesn't store your email, your name, your session key or the coupon code\. If you redeem a coupon or buy draws on a device that seals with your fingerprint, face or PIN, they go to your Tinkazo account: that service checks your Tinkazo session and stores your account's code, without asking Pollar anything\. The limits per IP address are counted in memory, except the ones for setting up devices and for the free draws you get when you set them up, which store a code for the connection\. The address is never written to disk or to logs\.$/,
    );
  });

  it("con las reglas de escritura: sin tecnicismos, sin palabras de apuesta y con los nombres de los modos de cada idioma", () => {
    for (const k of [...CLAVES, "prNoteComision"]) {
      for (const l of IDIOMAS) {
        const t = texto(l, k);
        expect(t, `${l} ${k}`).not.toMatch(/[!¡;«»·•–-―←-⇿⟶➜]/);
        expect(t, `${l} ${k}`).not.toMatch(/rifa|loter[ií]a|raffle|ticket|boleto|apuest|\bbet(s|ting)?\b|gambl|usdc/i);
      }
      expect(texto("es", k), k).not.toMatch(/\b(token|hash|firma|contrato|red principal|mainnet|testnet|XLM|drand)\b/i);
      expect(texto("es", k), k).not.toMatch(/\bLive\b|\bTest\b/);
      expect(texto("en", k), k).not.toMatch(/\bOficial\b|\bPrueba\b/);
    }
  });

  it("no prometen lo que todavía no existe: ni paquetes ni precios del modo Oficial, ni una sola forma de entrar", () => {
    for (const k of [...CLAVES, "prNoteComision"]) {
      // El precio de una empresa sí existe, y su número lo pone la configuración.
      expect(texto("es", k).replace("US$ {p}", ""), k).not.toMatch(/paquete|Bs\s?\d|US\$/i);
      expect(texto("en", k).replace("US$ {p}", ""), k).not.toMatch(/package|bundle|US\$/i);
      // Solo la frase de la comisión de hoy puede nombrar dólares: se saca y el resto se revisa entero.
      const permitida = FRASE_COMISION[k];
      if (permitida) {
        // En el diccionario del modo Oficial, que la trae. En el de este build, sin la comisión configurada, no está.
        expect(TEXTOS_MODO_OFICIAL.es[k], k).toContain(permitida.es);
        expect(TEXTOS_MODO_OFICIAL.en[k], k).toContain(permitida.en);
        expect(texto("es", k), k).not.toContain(permitida.es);
        expect(texto("en", k), k).not.toContain(permitida.en);
      }
      expect(texto("es", k).replace(permitida?.es ?? "", ""), k).not.toMatch(/d[oó]lar/i);
      expect(texto("en", k).replace(permitida?.en ?? "", ""), k).not.toMatch(/dollar/i);
    }
    // El regalo es para quien entra con su cuenta, sea cual sea la forma: ninguna de estas frases nombra Google.
    for (const k of DEL_REGALO) for (const l of IDIOMAS) expect(texto(l, k), `${l} ${k}`).not.toMatch(/Google/);
  });

  it("como las páginas prometen el regalo y nombran el cupón, una publicación de producción sin el paso de la cuenta no sale", () => {
    // Si algún día estos textos vuelven al de antes, esta prueba falla y obliga a sacar también el freno de `alta-build.ts`.
    expect(texto("es", "prNote")).toMatch(/cupón/);
    expect(problemasDeAlta({ VERCEL_ENV: "production" }).join(" ")).toContain("VITE_ALTA=1");
  });
});
