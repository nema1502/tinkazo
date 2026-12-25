/** Pruebas del recuerdo local, limitado a una semana y a datos no personales. */

import { describe, expect, it } from "vitest";
import {
  borrarMemoria,
  claveDeMemoria,
  guardarMemoria,
  leerMemoria,
  SIN_CUENTA,
  VIDA_MEMORIA_MS,
  VIDA_MEMORIA_PERSONA_MS,
  type MemoriaDeCampana,
} from "./memoria";

const SALA = "sala-de-prueba";
const AHORA = Date.UTC(2026, 10, 21, 18);
const CUENTA = `G${"A".repeat(55)}`;

function almacen(): Storage {
  const valores = new Map<string, string>();
  return {
    get length() {
      return valores.size;
    },
    clear: () => valores.clear(),
    getItem: (clave) => valores.get(clave) ?? null,
    key: (indice) => [...valores.keys()][indice] ?? null,
    removeItem: (clave) => valores.delete(clave),
    setItem: (clave, valor) => void valores.set(clave, valor),
  };
}

function recuerdo(): MemoriaDeCampana {
  return {
    cuenta: CUENTA,
    fase: "abierta",
    resultado: null,
    comprobante: null,
    guardado: AHORA,
  };
}

describe("la memoria de una campaña", () => {
  it("guarda y lee los mismos cinco datos, y vence a los siete días y un milisegundo", () => {
    const valores = almacen();
    guardarMemoria(valores, SALA, recuerdo());
    expect(leerMemoria(valores, SALA, AHORA + VIDA_MEMORIA_MS)).toEqual(recuerdo());
    expect(leerMemoria(valores, SALA, AHORA + VIDA_MEMORIA_MS + 1)).toBeNull();
    expect(valores.getItem(claveDeMemoria(SALA))).toBeNull();
  });

  it("en una campaña de personas vive lo que vive la sala, 24 horas, y no siete días", () => {
    const valores = almacen();
    guardarMemoria(valores, SALA, { ...recuerdo(), cuenta: SIN_CUENTA });
    expect(VIDA_MEMORIA_PERSONA_MS).toBe(24 * 3_600_000);
    expect(leerMemoria(valores, SALA, AHORA + VIDA_MEMORIA_PERSONA_MS)?.cuenta).toBe(SIN_CUENTA);
    expect(leerMemoria(valores, SALA, AHORA + VIDA_MEMORIA_PERSONA_MS + 1)).toBeNull();
    expect(valores.getItem(claveDeMemoria(SALA))).toBeNull();
  });

  it("quien ganó un premio en dólares lo recuerda los siete días que ese premio la espera, con el enlace para comprobar", () => {
    const valores = almacen();
    const gano = { ...recuerdo(), cuenta: SIN_CUENTA, fase: "sorteada", resultado: "gano", comprobante: "/verificar.html?x=1", premio: "5 dólares" } as const;
    const enDolares = { ...gano, premioDatos: { empresa: "Café Andino", monto: "50000000" } };
    guardarMemoria(valores, SALA, enDolares);
    expect(leerMemoria(valores, SALA, AHORA + VIDA_MEMORIA_MS)?.comprobante).toBe("/verificar.html?x=1");
    expect(leerMemoria(valores, SALA, AHORA + VIDA_MEMORIA_MS + 1)).toBeNull();
    // Con premio en mano, o sin haber ganado, son las 24 horas de siempre.
    for (const otro of [{ ...gano, premioDatos: { empresa: "Café Andino", premioEnMano: { es: "Auriculares", en: "Headphones" } } }, { ...enDolares, resultado: "otra" as const }]) {
      guardarMemoria(valores, SALA, otro);
      expect(leerMemoria(valores, SALA, AHORA + VIDA_MEMORIA_PERSONA_MS + 1)).toBeNull();
    }
  });

  it("una campaña de cuentas sigue recordando siete días aunque pasen 24 horas", () => {
    const valores = almacen();
    guardarMemoria(valores, SALA, recuerdo());
    expect(leerMemoria(valores, SALA, AHORA + VIDA_MEMORIA_PERSONA_MS + 1)?.cuenta).toBe(CUENTA);
  });

  it("rechaza una cuenta con otra forma y un contenido que no sea JSON", () => {
    const valores = almacen();
    guardarMemoria(valores, SALA, { ...recuerdo(), cuenta: "cuenta-corta" });
    expect(leerMemoria(valores, SALA, AHORA)).toBeNull();
    valores.setItem(claveDeMemoria(SALA), "no es JSON");
    expect(leerMemoria(valores, SALA, AHORA)).toBeNull();
  });

  it("no conserva campos adicionales aunque lleguen en el objeto recibido", () => {
    const valores = almacen();
    const amplia = { ...recuerdo(), correo: "ana@example.com", nombre: "Ana", token: "secreto" };
    guardarMemoria(valores, SALA, amplia);
    const crudo = valores.getItem(claveDeMemoria(SALA)) ?? "";
    expect(Object.keys(JSON.parse(crudo) as Record<string, unknown>).sort()).toEqual([
      "comprobante",
      "cuenta",
      "fase",
      "guardado",
      "resultado",
    ]);
    expect(crudo).not.toContain("correo");
    expect(crudo).not.toContain("token");
  });

  it("un almacenamiento bloqueado no rompe ninguna operación", () => {
    const bloqueado = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
      removeItem: () => {
        throw new Error("bloqueado");
      },
    } as unknown as Storage;
    expect(leerMemoria(bloqueado, SALA, AHORA)).toBeNull();
    expect(() => guardarMemoria(bloqueado, SALA, recuerdo())).not.toThrow();
    expect(() => borrarMemoria(bloqueado, SALA)).not.toThrow();
  });
});

describe("el recuerdo de una campaña de personas", () => {
  it("guarda y lee la marca sin cuenta, y no escribe ninguna cuenta ni nada de la persona", () => {
    const a = almacen();
    guardarMemoria(a, SALA, { ...recuerdo(), cuenta: SIN_CUENTA });
    expect(leerMemoria(a, SALA, AHORA)?.cuenta).toBe(SIN_CUENTA);
    const crudo = a.getItem(claveDeMemoria(SALA)) ?? "";
    expect(Object.keys(JSON.parse(crudo) as object).sort()).toEqual(["comprobante", "cuenta", "fase", "guardado", "resultado"]);
    expect(crudo).not.toMatch(/G[A-Z2-7]{55}/u);
  });

  it("solo vale la marca exacta: otra palabra o una cuenta mal escrita no se lee", () => {
    const a = almacen();
    for (const cuenta of ["Persona", "personas", "", "G123", "p1:aaaaaaaaaaaaaaaaaaaaaaaaaa"]) {
      a.setItem(claveDeMemoria(SALA), JSON.stringify({ ...recuerdo(), cuenta }));
      expect(leerMemoria(a, SALA, AHORA), cuenta).toBeNull();
    }
  });

  it("la memoria de siempre con su cuenta se lee como antes", () => {
    const a = almacen();
    guardarMemoria(a, SALA, recuerdo());
    expect(leerMemoria(a, SALA, AHORA)?.cuenta).toBe(CUENTA);
  });

  it("guarda el premio ya escrito, para cuando la sala ya no esté, y lo lee", () => {
    const a = almacen();
    guardarMemoria(a, SALA, { ...recuerdo(), cuenta: SIN_CUENTA, resultado: "gano", premio: "Auriculares de Casa Andina" });
    expect(leerMemoria(a, SALA, AHORA)).toMatchObject({ cuenta: SIN_CUENTA, resultado: "gano", premio: "Auriculares de Casa Andina" });
    const crudo = a.getItem(claveDeMemoria(SALA)) ?? "";
    expect(Object.keys(JSON.parse(crudo) as object).sort()).toEqual(["comprobante", "cuenta", "fase", "guardado", "premio", "resultado"]);
  });

  it("guarda el premio escrito y, aparte, sus datos para armarlo en otro idioma, y lee los dos", () => {
    const a = almacen();
    const premioDatos = { empresa: "Casa Andina", premioEnMano: { es: "Auriculares", en: "Headphones" } };
    guardarMemoria(a, SALA, { ...recuerdo(), cuenta: SIN_CUENTA, resultado: "gano", premio: "Auriculares de Casa Andina", premioDatos });
    expect(leerMemoria(a, SALA, AHORA)).toMatchObject({ premio: "Auriculares de Casa Andina", premioDatos });
    const crudo = JSON.parse(a.getItem(claveDeMemoria(SALA)) ?? "{}") as Record<string, unknown>;
    expect(typeof crudo.premio).toBe("string");
    expect(Object.keys(crudo).sort()).toEqual(["comprobante", "cuenta", "fase", "guardado", "premio", "premioDatos", "resultado"]);
  });

  it("guarda la empresa y el monto cuando el premio no es en mano", () => {
    const a = almacen();
    const premioDatos = { empresa: "Casa Andina", monto: "400000000" };
    guardarMemoria(a, SALA, { ...recuerdo(), cuenta: SIN_CUENTA, resultado: "gano", premio: "40 dólares digitales de Casa Andina", premioDatos });
    expect(leerMemoria(a, SALA, AHORA)?.premioDatos).toEqual(premioDatos);
  });

  it("unos datos del premio a medias se descartan y el recuerdo se lee con el texto escrito", () => {
    const a = almacen();
    for (const premioDatos of [
      { empresa: "Casa Andina" },
      { empresa: "Casa Andina", premioEnMano: { es: "Auriculares" } },
      { empresa: "Casa Andina", monto: "mucho" },
      { empresa: "Casa Andina", premioEnMano: { es: "Auriculares", en: "Headphones" }, monto: "400000000" },
      "Auriculares",
      null,
    ]) {
      a.setItem(claveDeMemoria(SALA), JSON.stringify({ ...recuerdo(), cuenta: SIN_CUENTA, premio: "Auriculares de Casa Andina", premioDatos }));
      const leido = leerMemoria(a, SALA, AHORA);
      expect(leido?.premio, JSON.stringify(premioDatos)).toBe("Auriculares de Casa Andina");
      expect(leido, JSON.stringify(premioDatos)).not.toHaveProperty("premioDatos");
    }
  });

  it("la página anterior, que lee el premio solo como texto, lee un recuerdo con los datos de más", () => {
    // La regla de lectura de la versión anterior, copiada tal cual: pide los campos de siempre y un premio de texto, y copia solo esos.
    const esMemoriaDeAntes = (valor: unknown): boolean => {
      if (typeof valor !== "object" || valor === null) return false;
      const m = valor as Record<string, unknown>;
      return typeof m.cuenta === "string"
        && (/^G[A-Z2-7]{55}$/u.test(m.cuenta) || m.cuenta === SIN_CUENTA)
        && typeof m.fase === "string"
        && ["lista", "abierta", "cerrada", "sellada", "sorteada"].includes(m.fase)
        && (m.resultado === "gano" || m.resultado === "otra" || m.resultado === null)
        && (typeof m.comprobante === "string" || m.comprobante === null)
        && typeof m.guardado === "number"
        && Number.isFinite(m.guardado)
        && (m.premio === undefined || (m.cuenta === SIN_CUENTA && typeof m.premio === "string"));
    };
    const a = almacen();
    const premioDatos = { empresa: "Casa Andina", premioEnMano: { es: "Auriculares", en: "Headphones" } };
    guardarMemoria(a, SALA, { ...recuerdo(), cuenta: SIN_CUENTA, resultado: "gano", premio: "Auriculares de Casa Andina", premioDatos });
    expect(esMemoriaDeAntes(JSON.parse(a.getItem(claveDeMemoria(SALA)) ?? "null"))).toBe(true);
  });

  it("un enlace guardado que no es de la página de comprobar no se usa, y lo demás del recuerdo sigue", () => {
    const a = almacen();
    const gano = { ...recuerdo(), fase: "sorteada", resultado: "gano" } as const;
    for (const comprobante of ["/verificar.html/../lista.html", "/verificar.htmlx#z", "https://otro.example.org/verificar.html", ""]) {
      a.setItem(claveDeMemoria(SALA), JSON.stringify({ ...gano, comprobante }));
      expect(leerMemoria(a, SALA, AHORA), comprobante).toEqual({ ...gano, comprobante: null });
    }
    for (const comprobante of ["/verificar.html#zAbC_-9", "/verificar.html?modo=turnos#rAbC", null]) {
      a.setItem(claveDeMemoria(SALA), JSON.stringify({ ...gano, comprobante }));
      expect(leerMemoria(a, SALA, AHORA), String(comprobante)).toEqual({ ...gano, comprobante });
    }
  });

  it("una campaña de cuentas no guarda el premio aunque lo traiga, y un recuerdo de cuentas con premio no se lee", () => {
    const a = almacen();
    guardarMemoria(a, SALA, { ...recuerdo(), premio: "Auriculares de Casa Andina" });
    expect(Object.keys(JSON.parse(a.getItem(claveDeMemoria(SALA)) ?? "{}") as object)).not.toContain("premio");
    a.setItem(claveDeMemoria(SALA), JSON.stringify({ ...recuerdo(), premio: "Auriculares" }));
    expect(leerMemoria(a, SALA, AHORA)).toBeNull();
  });

  it("un premio que no es un texto no se lee, y uno de antes, sin premio, se lee sin él", () => {
    const a = almacen();
    for (const premio of [7, null, { es: "Auriculares" }, ["Auriculares"]]) {
      a.setItem(claveDeMemoria(SALA), JSON.stringify({ ...recuerdo(), cuenta: SIN_CUENTA, premio }));
      expect(leerMemoria(a, SALA, AHORA), JSON.stringify(premio)).toBeNull();
    }
    a.setItem(claveDeMemoria(SALA), JSON.stringify({ ...recuerdo(), cuenta: SIN_CUENTA }));
    expect(leerMemoria(a, SALA, AHORA)).not.toHaveProperty("premio");
  });
});
