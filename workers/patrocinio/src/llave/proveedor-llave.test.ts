import { describe, expect, it } from "vitest";
import { montarAltas, tokenDe } from "../altas-prueba";
import { formaDeToken } from "../pollar";
import { emitirSesion } from "./sesion";

/**
 * Los dos mundos no se mezclan en la puerta del proveedor: una sesión propia de la llave (`tk1.…`) nunca sale hacia el
 * proveedor de cuentas, y un usuario del proveedor que dijera ser una persona de la llave (`v1:…`) no pasa.
 */

const T = Date.UTC(2026, 11, 8, 12, 0, 0);
const PERSONA = `v1:${"d4".repeat(32)}`;

describe("la sesión propia de la llave y el proveedor", () => {
  it("formaDeToken no da por token del proveedor una sesión tk1, que tiene forma de JWT", async () => {
    const { sesion } = await emitirSesion(PERSONA, T, "s".repeat(32));
    expect(sesion.split(".")).toHaveLength(3);
    expect(formaDeToken(sesion, T)).toBe(false);
    // Un token con la misma forma pero de otro prefijo sigue siendo un token posible del proveedor.
    expect(formaDeToken(`tk2.${sesion.slice(4)}`, T)).toBe(true);
  });

  it("una sesión tk1 en las rutas del proveedor da 401 sesion y no se le pregunta nada al proveedor", async () => {
    const m = montarAltas();
    const { sesion } = await emitirSesion(PERSONA, T, "s".repeat(32));
    expect(await m.estado(sesion)).toEqual({ estado: 401, cuerpo: { motivo: "sesion" } });
    expect(await m.gratis(sesion)).toEqual({ estado: 401, cuerpo: { motivo: "sesion" } });
    expect(await m.cupon(sesion, "ABCDEFGHJKMN")).toEqual({ estado: 401, cuerpo: { motivo: "sesion" } });
    expect(m.pm.llamadas).toEqual([]);
  });

  it("un usuario del proveedor que empieza con v1: no pasa, y no se escribe nada a su nombre", async () => {
    const m = montarAltas();
    // Con su billetera y todo: lo único que lo frena es su forma.
    m.pm.sesiones.set(tokenDe("persona"), { usuario: PERSONA });
    m.pm.billeteras.set(PERSONA, "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H");
    expect(await m.estado(tokenDe("persona"))).toEqual({ estado: 502, cuerpo: { motivo: "pollar" } });
    expect(await m.gratis(tokenDe("persona"))).toEqual({ estado: 502, cuerpo: { motivo: "pollar" } });
    for (const t of ["altas", "derechos", "canjes"]) expect(m.sql.exec(`SELECT COUNT(*) AS n FROM ${t}`).toArray(), t).toEqual([{ n: 0 }]);
    // Uno de siempre sí pasa.
    const ana = m.persona("usr_ana");
    expect((await m.estado(ana.token)).estado).toBe(200);
  });
});
