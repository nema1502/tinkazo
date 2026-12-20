import { describe, expect, it } from "vitest";
import { T } from "../../i18n";
import { anuncioDe, CLAVES_DE_MOMENTOS, hayMesa, momentoDe, numeroDe, saltaSoloALaMesa, TITULO_DE, VARIANTE_DEL_CELULAR, type EstadoDeMomentos } from "./regla";

/**
 * La regla de la mesa por momentos (#626, parte 1a), sin página: la hoja y la mesa, juntas en la compu y una a la vez en el
 * celular, el salto solo a la mesa al pegar una lista limpia (variante A) y lo que oye el lector al llegar.
 */
const base: EstadoDeMomentos = { nombres: 12, sellada: false, revelado: false };

describe("sin dos nombres no hay mesa", () => {
  it("con cero o un nombre es la hoja, en la compu y en el celular, pida lo que pida", () => {
    for (const nombres of [0, 1]) {
      expect(hayMesa({ nombres })).toBe(false);
      expect(momentoDe({ ...base, nombres })).toBe("lista");
      expect(momentoDe({ ...base, nombres, en: "mesa" })).toBe("lista");
      expect(momentoDe({ ...base, nombres, unaPantalla: true })).toBe("lista");
    }
    expect(hayMesa({ nombres: 2 })).toBe(true);
  });
});

describe("la compu es una sola pantalla", () => {
  it("con dos nombres es la mesa, con la hoja al lado: no hay a dónde volver", () => {
    expect(momentoDe({ ...base, unaPantalla: true })).toBe("mesa");
    expect(momentoDe({ ...base, unaPantalla: true, en: "lista" })).toBe("mesa");
  });
});

describe("el celular va en dos momentos", () => {
  it("sin pedido, con dos nombres, la mesa; con pedido, el pedido", () => {
    expect(momentoDe(base)).toBe("mesa");
    expect(momentoDe({ ...base, en: "lista" })).toBe("lista");
    expect(momentoDe({ ...base, en: "mesa" })).toBe("mesa");
  });

  it("sellada, o con el resultado a la vista, es la mesa y ya no se vuelve a la hoja", () => {
    expect(momentoDe({ ...base, sellada: true, en: "lista" })).toBe("mesa");
    expect(momentoDe({ ...base, revelado: true, en: "lista" })).toBe("mesa");
    expect(momentoDe({ ...base, nombres: 0, sellada: true })).toBe("mesa");
  });
});

describe("pegar una lista limpia salta solo a la mesa (variante A)", () => {
  it("la que se construye es la A, y la B es una sola línea", () => {
    expect(VARIANTE_DEL_CELULAR).toBe("A");
  });

  it("salta: la lista estaba vacía, quedan dos nombres o más y ningún aviso", () => {
    expect(saltaSoloALaMesa({ antes: 0, despues: 12, aviso: false, aMano: false })).toBe(true);
    expect(saltaSoloALaMesa({ antes: 0, despues: 2, aviso: false, aMano: false })).toBe(true);
  });

  it("no salta con un aviso, escrita a mano, con un solo nombre, si ya había nombres, ni con la variante B", () => {
    expect(saltaSoloALaMesa({ antes: 0, despues: 12, aviso: true, aMano: false })).toBe(false);
    expect(saltaSoloALaMesa({ antes: 0, despues: 12, aviso: false, aMano: true })).toBe(false);
    expect(saltaSoloALaMesa({ antes: 0, despues: 1, aviso: false, aMano: false })).toBe(false);
    expect(saltaSoloALaMesa({ antes: 3, despues: 12, aviso: false, aMano: false })).toBe(false);
    expect(saltaSoloALaMesa({ antes: 0, despues: 12, aviso: false, aMano: false }, "B")).toBe(false);
  });
});

describe("lo que se oye", () => {
  it("la hoja es el paso 1 y la mesa el 2, cada uno con su título", () => {
    expect(numeroDe("lista")).toBe(1);
    expect(numeroDe("mesa")).toBe(2);
    expect(T.es[TITULO_DE.lista]).toBe("¿Quiénes participan?");
    expect(T.es[TITULO_DE.mesa]).toBe("Tu sorteo");
    expect(T.en[TITULO_DE.lista]).toBe("Who's in?");
    expect(T.en[TITULO_DE.mesa]).toBe("Your draw");
  });

  it("al llegar a la hoja se oye el paso, el título, cuántas personas y lo que falta", () => {
    const tx = (k: (typeof CLAVES_DE_MOMENTOS)[number]): string => T.es[k] as string;
    expect(anuncioDe("lista", { ...base, nombres: 1 }, tx)).toBe("Paso 1 de 2. ¿Quiénes participan? 1 persona. Falta 1 nombre para seguir.");
    expect(anuncioDe("lista", { ...base, nombres: 0 }, tx)).toBe("Paso 1 de 2. ¿Quiénes participan? Todavía no hay nombres. Faltan 2 nombres para seguir.");
  });

  it("al llegar a la mesa se oye Tu sorteo, cuántas personas y lo que pasa al sellar", () => {
    const tx = (k: (typeof CLAVES_DE_MOMENTOS)[number]): string => T.es[k] as string;
    expect(anuncioDe("mesa", base, tx)).toBe("Paso 2 de 2. Tu sorteo. 12 personas. Al sellar empieza la espera en grande.");
  });

  it("cada clave del anuncio está en los dos idiomas", () => {
    for (const k of CLAVES_DE_MOMENTOS) {
      expect(T.es[k], k).toBeTruthy();
      expect(T.en[k], k).toBeTruthy();
    }
  });
});
