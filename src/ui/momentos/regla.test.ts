import { describe, expect, it } from "vitest";
import { T } from "../../i18n";
import { anuncioDe, CLAVES_DE_MOMENTOS, momentoDe, numeroDe, puedeSeguirDesde, type EstadoDeMomentos } from "./regla";

/** Una lista de 10 con 3 premios, todavía sin confirmar y sin sellar: se cambia solo lo que mira cada prueba. */
const base: EstadoDeMomentos = { nombres: 10, premios: 3, listo: false, sellada: false, revelado: false };
const textos = (l: "es" | "en") => (clave: string): string => T[l][clave] as string;

describe("en qué momento está la herramienta", () => {
  it("sin dos nombres es la lista, pida lo que pida", () => {
    for (const nombres of [0, 1]) {
      expect(momentoDe({ ...base, nombres }), String(nombres)).toBe("lista");
      expect(momentoDe({ ...base, nombres, listo: true }), String(nombres)).toBe("lista");
      expect(momentoDe({ ...base, nombres, listo: true, en: "listo" }), String(nombres)).toBe("lista");
      expect(momentoDe({ ...base, nombres, en: "premios" }), String(nombres)).toBe("lista");
    }
  });

  it("con dos nombres o más se puede pasar a los premios", () => {
    expect(momentoDe({ ...base, nombres: 2, premios: 1 })).toBe("premios");
    expect(momentoDe({ ...base, nombres: 2000 })).toBe("premios");
  });

  it("quien vuelve a la lista se queda en la lista aunque tenga nombres", () => {
    expect(momentoDe({ ...base, en: "lista" })).toBe("lista");
    expect(momentoDe({ ...base, listo: true, en: "lista" })).toBe("lista");
    expect(momentoDe({ ...base, listo: true, en: "premios" })).toBe("premios");
  });

  it("todo listo llega solo con los premios confirmados", () => {
    expect(momentoDe({ ...base, en: "listo" })).toBe("premios");
    expect(momentoDe({ ...base, listo: true })).toBe("listo");
    expect(momentoDe({ ...base, listo: true, en: "listo" })).toBe("listo");
  });

  it("sin premios, o con más premios que personas, no se pasa a todo listo", () => {
    expect(momentoDe({ ...base, premios: 0, listo: true })).toBe("premios");
    expect(momentoDe({ ...base, nombres: 3, premios: 4, listo: true })).toBe("premios");
    expect(momentoDe({ ...base, nombres: 3, premios: 3, listo: true })).toBe("listo");
  });

  it("con la lista sellada, o el resultado a la vista, lo armado queda fijo en todo listo", () => {
    expect(momentoDe({ ...base, listo: true, sellada: true, en: "lista" })).toBe("listo");
    expect(momentoDe({ ...base, sellada: true })).toBe("listo");
    expect(momentoDe({ ...base, sellada: true, revelado: true, en: "premios" })).toBe("listo");
  });

  it("cada momento tiene su número, de 1 a 3", () => {
    expect([numeroDe("lista"), numeroDe("premios"), numeroDe("listo")]).toEqual([1, 2, 3]);
  });
});

describe("cuándo se puede seguir", () => {
  it("desde la lista, con dos personas o más", () => {
    expect(puedeSeguirDesde("lista", { ...base, nombres: 0 })).toBe(false);
    expect(puedeSeguirDesde("lista", { ...base, nombres: 1 })).toBe(false);
    expect(puedeSeguirDesde("lista", { ...base, nombres: 2 })).toBe(true);
  });

  it("desde los premios, con al menos uno y no más que las personas", () => {
    expect(puedeSeguirDesde("premios", { ...base, premios: 0 })).toBe(false);
    expect(puedeSeguirDesde("premios", { ...base, premios: 1 })).toBe(true);
    expect(puedeSeguirDesde("premios", { ...base, premios: 10 })).toBe(true);
    expect(puedeSeguirDesde("premios", { ...base, premios: 11 })).toBe(false);
    expect(puedeSeguirDesde("premios", { ...base, nombres: 1, premios: 1 })).toBe(false);
  });

  it("desde los premios, no con algo que frena: un renglón vacío, un premio que no entra o más de los que admite la red", () => {
    expect(puedeSeguirDesde("premios", { ...base, premiosFrenan: true })).toBe(false);
    expect(puedeSeguirDesde("premios", { ...base, premiosFrenan: false })).toBe(true);
    // Ni con los premios ya confirmados, ni con el adelante del navegador: se queda en los premios.
    expect(momentoDe({ ...base, listo: true, premiosFrenan: true })).toBe("premios");
    expect(momentoDe({ ...base, listo: true, premiosFrenan: true, en: "listo" })).toBe("premios");
  });

  it("más premios que personas tampoco llega a todo listo, aunque ya se haya confirmado", () => {
    expect(momentoDe({ ...base, nombres: 2, premios: 3, listo: true, en: "listo" })).toBe("premios");
  });

  it("desde todo listo no hay otro momento: lo que sigue es sellar", () => {
    expect(puedeSeguirDesde("listo", { ...base, listo: true })).toBe(false);
  });
});

describe("lo que oye el lector de pantalla en cada momento", () => {
  it("la lista dice el paso, la pregunta y cuántas personas hay", () => {
    expect(anuncioDe("lista", base, textos("es"))).toBe("Paso 1 de 3. ¿Quiénes participan? 10 personas.");
    expect(anuncioDe("lista", base, textos("en"))).toBe("Step 1 of 3. Who is taking part? 10 people.");
  });

  it("con menos de dos nombres dice qué falta para seguir", () => {
    expect(anuncioDe("lista", { ...base, nombres: 0 }, textos("es"))).toBe("Paso 1 de 3. ¿Quiénes participan? Todavía no hay nombres. Faltan 2 nombres para seguir.");
    expect(anuncioDe("lista", { ...base, nombres: 1 }, textos("es"))).toBe("Paso 1 de 3. ¿Quiénes participan? 1 persona. Falta 1 nombre para seguir.");
    expect(anuncioDe("lista", { ...base, nombres: 0 }, textos("en"))).toBe("Step 1 of 3. Who is taking part? No names yet. 2 names needed to continue.");
    expect(anuncioDe("lista", { ...base, nombres: 1 }, textos("en"))).toBe("Step 1 of 3. Who is taking part? 1 person. 1 more name needed to continue.");
  });

  it("los premios dicen cuántos hay, y si son más que las personas", () => {
    expect(anuncioDe("premios", base, textos("es"))).toBe("Paso 2 de 3. ¿Qué se sortea? 3 premios.");
    expect(anuncioDe("premios", { ...base, premios: 1 }, textos("es"))).toBe("Paso 2 de 3. ¿Qué se sortea? 1 premio.");
    expect(anuncioDe("premios", { ...base, premios: 0 }, textos("es"))).toBe("Paso 2 de 3. ¿Qué se sortea? Todavía no hay premios.");
    expect(anuncioDe("premios", { ...base, nombres: 3, premios: 4 }, textos("es"))).toBe("Paso 2 de 3. ¿Qué se sortea? 4 premios. Hay más premios que personas.");
    expect(anuncioDe("premios", base, textos("en"))).toBe("Step 2 of 3. What are the prizes? 3 prizes.");
    expect(anuncioDe("premios", { ...base, nombres: 3, premios: 4 }, textos("en"))).toBe("Step 2 of 3. What are the prizes? 4 prizes. There are more prizes than people.");
  });

  it("todo listo resume y avisa que al sellar empieza la espera en grande", () => {
    expect(anuncioDe("listo", { ...base, listo: true }, textos("es"))).toBe("Paso 3 de 3. Todo listo. 10 personas, 3 premios. Al sellar empieza la espera en grande.");
    expect(anuncioDe("listo", { ...base, listo: true }, textos("en"))).toBe("Step 3 of 3. All set. 10 people, 3 prizes. Sealing starts the wait on the big screen.");
  });

  it("las claves existen en los dos idiomas y siguen la forma de escribir de la casa", () => {
    for (const l of ["es", "en"] as const) {
      for (const clave of CLAVES_DE_MOMENTOS) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;«»·—–]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
        expect(texto as string, `${l}.${clave}`).not.toMatch(/rifa|loter|raffle|ticket|boleto|apuesta|hash|firma|ledger|contrato/i);
      }
    }
  });
});
