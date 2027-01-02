import { describe, expect, it } from "vitest";
import { contratoDe } from "../dolares/ayuda-de-pruebas";
import { cuentaDelUsuario, usuarioConCuenta } from "./numero-de-usuario";

const ANA = contratoDe("ana"), AZAR = Uint8Array.from({ length: 16 }, (_, i) => i);

describe("el número de usuario de un aparato sumado", () => {
  it("lo que se escribe es lo que se lee", () => {
    const usuario = usuarioConCuenta(ANA, AZAR);
    expect(usuario).toHaveLength(48);
    expect([...usuario.subarray(32)]).toEqual([...AZAR]);
    expect(cuentaDelUsuario(usuario)).toBe(ANA);
  });

  it("el de una cuenta que nació con su llave no trae ninguna, y uno de otro largo tampoco", () => {
    for (const u of [null, AZAR, new Uint8Array(32), new Uint8Array(64)]) expect(cuentaDelUsuario(u)).toBeNull();
  });

  it("no se escribe con otra cosa que una cuenta de contrato y 16 al azar", () => {
    for (const [cuenta, azar] of [["cualquiera", AZAR], [ANA, new Uint8Array(15)]] as const) expect(() => usuarioConCuenta(cuenta, azar)).toThrow("una cuenta de contrato y 16 bytes");
  });
});
