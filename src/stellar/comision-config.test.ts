import { describe, expect, it } from "vitest";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import {
  comisionDelBuild,
  costoDelRetiroDelToml,
  cuentasDelPorteroEnElToml,
  eventoDelBuild,
  retirosDelToml,
  variablesDelPorteroEnElToml,
} from "./comision-config";

/** La configuración del cobro de una campaña: tres variables que van juntas, sobre el costo del retiro. Entornos armados a mano. */
const COBROS = cuentaDePrueba(1);
const RECIBE = cuentaDePrueba(2);
const BIEN = {
  VITE_EVENTO_EMPRESA_PRECIO: "7",
  VITE_EVENTO_EMPRESA_PERSONAS: "250",
  VITE_COMISION_CUENTA: RECIBE,
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: COBROS,
};

describe("la configuración del build", () => {
  it("las tres válidas con el costo del retiro dan la configuración", () => {
    expect(comisionDelBuild(BIEN)).toEqual({ precio: 70_000_000n, personas: 250, cuenta: RECIBE, costo: 5_000_000n, cobros: COBROS });
  });

  it("falta una de las tres, es null", () => {
    expect(comisionDelBuild({ ...BIEN, VITE_EVENTO_EMPRESA_PRECIO: "" })).toBeNull();
    expect(comisionDelBuild({ ...BIEN, VITE_EVENTO_EMPRESA_PERSONAS: "" })).toBeNull();
    expect(comisionDelBuild({ ...BIEN, VITE_COMISION_CUENTA: "" })).toBeNull();
  });

  it("una cuenta que no es una dirección es null", () => {
    expect(comisionDelBuild({ ...BIEN, VITE_COMISION_CUENTA: "GNOESUNACUENTA" })).toBeNull();
  });

  it("un precio que no alcanza para el camino del retiro es null", () => {
    expect(comisionDelBuild({ ...BIEN, VITE_EVENTO_EMPRESA_PRECIO: "1.49" })).toBeNull();
    expect(comisionDelBuild({ ...BIEN, VITE_EVENTO_EMPRESA_PRECIO: "1.50" })).not.toBeNull();
  });

  it("lo que paga cada sorteo es de la misma configuración", () => {
    expect(eventoDelBuild(BIEN)).toEqual({ precio: 70_000_000n, personas: 250 });
    expect(eventoDelBuild({ ...BIEN, VITE_COMISION_CUENTA: "" })).toBeNull();
  });

  it("en bolivianos se dice solo si está bien escrito, y nunca apaga el cobro", () => {
    expect(comisionDelBuild({ ...BIEN, VITE_EVENTO_EMPRESA_BS: "80" })?.bolivianos).toBe(80);
    for (const mal of ["", "0", "80,5", "80.50", "Bs 80", "-80"]) {
      const c = comisionDelBuild({ ...BIEN, VITE_EVENTO_EMPRESA_BS: mal });
      expect(c, mal).not.toBeNull();
      expect(c, mal).not.toHaveProperty("bolivianos");
    }
  });

  it("las variables del cobro de antes no hacen nada", () => {
    const viejas = { VITE_COMISION_PB: "200", VITE_COMISION_MINIMO: "1.50", VITE_EVENTO_AL_PAGAR: "1", VITE_EVENTO_PRECIO_CHICO: "3", VITE_EVENTO_PRECIO_GRANDE: "5" };
    expect(comisionDelBuild({ ...BIEN, ...viejas })).toEqual(comisionDelBuild(BIEN));
    expect(comisionDelBuild({ ...BIEN, VITE_EVENTO_EMPRESA_PRECIO: "", ...viejas })).toBeNull();
  });

  it("la cuenta que recibe igual a la de cobros es null", () => {
    expect(comisionDelBuild({ ...BIEN, VITE_COMISION_CUENTA: COBROS })).toBeNull();
  });

  it("sin el costo del retiro es null", () => {
    expect(comisionDelBuild({ ...BIEN, VITE_RETIRO_COSTO: "" })).toBeNull();
  });

  it("sin la cuenta de cobros del retiro es null", () => {
    expect(comisionDelBuild({ ...BIEN, VITE_RETIRO_CUENTA: "" })).toBeNull();
  });
});

describe("lo que se lee del archivo del portero", () => {
  const TOML = [
    "[vars]",
    'CUENTA_PATROCINADORA = "GPRUEBA"',
    "[env.mainnet.vars]",
    `CUENTA_PATROCINADORA = "${cuentaDePrueba(3)}"`,
    `CUENTA_COBROS = "${COBROS}"`,
    'CUENTA_SORTEADORA = ""',
    'RETIROS = "1"',
    'COSTO_RETIRO = "0.50"',
    "[env.testnet.vars]",
    `CUENTA_COBROS = "${cuentaDePrueba(9)}"`,
  ].join("\r\n");

  it("lee las cuentas de la sección de la red principal y saltea las vacías y las de otra sección", () => {
    expect(cuentasDelPorteroEnElToml(TOML)).toEqual([cuentaDePrueba(3), COBROS]);
  });

  it("lee el costo del retiro del portero", () => {
    expect(costoDelRetiroDelToml(TOML)).toBe(5_000_000n);
  });

  it("sin el costo escrito da null", () => {
    expect(costoDelRetiroDelToml("[env.mainnet.vars]\nRETIROS = \"1\"")).toBeNull();
  });

  it("dice si el portero atiende retiros", () => {
    expect(retirosDelToml(TOML)).toBe(true);
    expect(retirosDelToml(TOML.replace('RETIROS = "1"', 'RETIROS = "0"'))).toBe(false);
  });

  it("pide solo los nombres que se le dan", () => {
    expect(variablesDelPorteroEnElToml(TOML, ["RETIROS"])).toEqual({ RETIROS: "1" });
  });
});
