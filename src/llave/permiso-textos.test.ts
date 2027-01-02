import { describe, expect, it } from "vitest";
import { TEXTOS_PERMISO, horaDelPermiso, type ClaveDelPermiso } from "./permiso-textos";
import { VIDA_DEL_PERMISO_LEDGERS } from "./permiso";
import { TEXTOS_LLAVE } from "./textos";
import { vistaDelPermiso } from "./permiso-vista";

/** Los textos del permiso por horas (issue 850), con las reglas de los de la llave (`textos.test.ts`). */
const CLAVES = Object.keys(TEXTOS_PERMISO.es) as ClaveDelPermiso[];
const IDIOMAS = ["es", "en"] as const;

describe("los textos del permiso", () => {
  it("están en los dos idiomas, con los mismos huecos, y no pisan los de la llave", () => {
    expect(Object.keys(TEXTOS_PERMISO.en)).toEqual(CLAVES);
    const huecos = (t: string): string[] => (t.match(/\{\w+\}/g) ?? []).sort();
    for (const k of CLAVES) {
      expect(huecos(TEXTOS_PERMISO.en[k]), k).toEqual(huecos(TEXTOS_PERMISO.es[k]));
      expect(k in TEXTOS_LLAVE.es, k).toBe(false);
    }
  });

  it("sin signos raros ni palabras técnicas, y el inglés en ASCII", () => {
    const tecnicas = /\b(passkeys?|firmas?|firmar|permisos?|permissions?|red|redes|hash|tokens?|nonce|signatures?|network|stellar|contratos?|contracts?|llaves?|keys?|servicio)\b/iu;
    for (const k of CLAVES)
      for (const l of IDIOMAS) {
        expect(TEXTOS_PERMISO[l][k], `${l} ${k}`).not.toMatch(/[;«»"“”—–·→←!¡]/u);
        expect(TEXTOS_PERMISO[l][k], `${l} ${k}`).not.toMatch(tecnicas);
      }
    for (const k of CLAVES) expect(TEXTOS_PERMISO.en[k], k).toMatch(/^[\x20-\x7e]+$/u);
  });

  it("sirven en un aparato sin lector de huellas: donde la nombran, nombran también la cara y la clave", () => {
    for (const k of CLAVES) {
      if (/huella/iu.test(TEXTOS_PERMISO.es[k])) expect(TEXTOS_PERMISO.es[k], k).toMatch(/huella, tu cara o tu (?:clave|PIN)/u);
      if (/fingerprint/iu.test(TEXTOS_PERMISO.en[k])) expect(TEXTOS_PERMISO.en[k], k).toMatch(/fingerprint, face or/u);
    }
  });

  it("dicen las horas que dura de verdad", () => {
    const horas = (VIDA_DEL_PERMISO_LEDGERS * 5) / 3_600;
    for (const k of ["llPmDuraCelular", "llPmDuraCompu"] as const) for (const l of IDIOMAS) expect(TEXTOS_PERMISO[l][k]).toContain(`${horas} ${l === "es" ? "horas" : "hours"}`);
  });

  it("pasan la revisión de escritura", async () => {
    const ruta = "../../scripts/lib/escritura.mjs";
    const lib = (await import(/* @vite-ignore */ ruta)) as { hallazgosEnTexto: (t: string, o?: { diccionario?: boolean }) => unknown[] };
    for (const k of CLAVES) for (const l of IDIOMAS) expect(lib.hallazgosEnTexto(TEXTOS_PERMISO[l][k], { diccionario: true }), `${l} ${k}`).toEqual([]);
  });

  it("la hora baja a los cinco minutos, y si ya es otro día lo dice", () => {
    const ahora = new Date(2026, 11, 24, 20, 3).getTime();
    expect(horaDelPermiso(new Date(2026, 11, 24, 23, 44, 59).getTime(), ahora, "es")).toBe("23:40");
    expect(horaDelPermiso(new Date(2026, 11, 25, 8, 3).getTime(), ahora, "es")).toBe("08:00 de mañana");
    expect(horaDelPermiso(new Date(2026, 11, 25, 8, 3).getTime(), ahora, "en")).toBe("08:00 tomorrow");
  });
});

describe("su pantalla", () => {
  it("dice para qué es la huella antes de pedirla, con una sola acción principal y una salida", () => {
    for (const aparato of ["celular", "compu"] as const) {
      const v = vistaDelPermiso({ p: "permiso", fase: "pedir" }, "es", aparato, "Ahora no", "Probar de nuevo");
      expect(v.lineas[0]).toMatch(/sabemos que sos vos.*no mueve tu dinero/);
      // Cuánto dura y cómo se corta, antes de autorizarlo.
      expect(v.lineas.slice(1)).toEqual([`Vale por 12 horas en ${aparato === "compu" ? "esta compu" : "este celular"}. Se corta si cerrás sesión.`]);
      expect(v.principal).toEqual({ accion: "dar-permiso", texto: "Confirmar que soy yo" });
      expect(v.secundario).toEqual({ accion: "cerrar", texto: "Ahora no" });
    }
  });

  it("enseguida de Preparar, que ya dijo para qué es, queda solo cuánto dura", () => {
    for (const fase of ["pedir", "corre", "manda"] as const)
      expect(vistaDelPermiso({ p: "permiso", fase, sigue: true }, "es", "compu", "Ahora no", "Probar de nuevo").lineas).toEqual(["Vale por 12 horas en esta compu. Se corta si cerrás sesión."]);
  });

  it("donde siempre se confirma en cada sorteo, dice eso y ofrece una sola cosa: seguir", () => {
    const con = (x: { lleno?: true }, aparato: "celular" | "compu"): unknown[] => {
      const v = vistaDelPermiso({ p: "permiso", fase: "siempre", ...x }, "es", aparato, "Ahora no", "Probar de nuevo");
      return [v.titulo, v.lineas, v.principal, v.secundario];
    };
    const seguir = { accion: "cerrar", texto: "Seguir" };
    expect(con({ lleno: true }, "celular")).toEqual(["Listo, sos vos", ["Con esta cuenta confirmás que sos vos en cada sorteo."], seguir, null]);
    expect(con({}, "compu")).toEqual(["Listo, sos vos", ["En esta compu confirmás que sos vos en cada sorteo."], seguir, null]);
  });

  it("mientras espera no nombra con qué se confirma: en una compu la pantalla dice PIN y abajo no puede decir clave", () => {
    for (const idioma of ["es", "en"] as const)
      for (const aparato of ["celular", "compu"] as const)
        for (const otra of [{}, { otra: true as const }])
          expect(vistaDelPermiso({ p: "permiso", fase: "corre", ...otra }, idioma, aparato, "Ahora no", "Probar de nuevo").estado).toBe(idioma === "es" ? "Esperando que confirmes" : "Waiting for you to confirm");
  });

  it("si no salió, lo principal es seguir: no pierde nada", () => {
    // La huella pedida y ninguna ventana a la vista: se puede pedir de nuevo o salir.
    const otra = vistaDelPermiso({ p: "permiso", fase: "corre", otra: true }, "es", "celular", "Ahora no", "Probar de nuevo");
    expect([otra.principal, otra.secundario]).toEqual([{ accion: "dar-permiso", texto: "Probar de nuevo" }, { accion: "cerrar", texto: "Ahora no" }]);
    const v = vistaDelPermiso({ p: "permiso", fase: "no-salio" }, "es", "celular", "Ahora no", "Probar de nuevo");
    expect(v.principal).toEqual({ accion: "cerrar", texto: "Seguir" });
    expect(v.lineas).toEqual(["No pasa nada. Confirmás que sos vos cuando sortees, como siempre."]);
  });
});
