// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardarSorteoDeCampana, type SorteoDeCampana } from "../campana/en-curso";
import { LOGO_DE_PRUEBA, guardarLogo, guardarParaUnSorteo, logoActual, logoPorHuella, quitarLogo } from "../logo-guardado";
import { aBase64, validarLogo, type LogoLeido } from "../logo";
import { guardarOrg } from "../sala/campana-org";
import { network } from "../stellar/config";
import { marcaDelSello } from "./logo-del-sello";
import { logoDeLaLista } from "./logo-sorteo";

/**
 * Qué logo lleva un sorteo al sellarse: el de una campaña, el de su empresa o ninguno, y nunca el que quedó puesto en este navegador.
 * El que estaba puesto sigue puesto para el sorteo que viene.
 */

const HUELLA = "ab".repeat(32);
const EMPRESA = { nombre: "Alcancía Andina", color: "verde" } as const;
const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const leido = (l: unknown): LogoLeido => validarLogo(l) as LogoLeido;
const deLaComunidad = leido({ t: "image/png", b: aBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(60), ...u32(40), 8, 2, 0, 0, 0, 0, 0, 0, 0])) });
const deLaEmpresa = leido(LOGO_DE_PRUEBA);

function campana(cambios: Partial<SorteoDeCampana> = {}, cuenta?: string): void {
  const sala = { id: "AbCd1234", token: "T".repeat(22), clave: "C".repeat(22), vence: Date.now() + 86_400_000, servicio: "https://s.tinkazo.app", evento: "evento-uno", red: network.name };
  guardarOrg(localStorage, { sala, fase: "cerrada", ...(cuenta ? { cuenta } : {}) });
  guardarSorteoDeCampana({ evento: "evento-uno", red: network.name, contrato: network.contractId ?? "", huella: HUELLA, premios: 1, organizadora: cuenta ?? null, pasadaEn: Date.now(), ...cambios });
}

beforeEach(() => {
  localStorage.clear();
  quitarLogo();
  history.replaceState(null, "", "/");
  vi.stubEnv("VITE_CAMPANAS", "1");
});
afterEach(() => vi.unstubAllEnvs());

describe("el logo con que se sella", () => {
  it("la lista de una campaña lleva el de su empresa, con su nombre y su color, y el puesto sigue puesto", () => {
    const { huella: puesto } = guardarLogo(deLaComunidad);
    const logo = guardarParaUnSorteo(deLaEmpresa);
    campana({ logo, empresa: EMPRESA });
    expect(logo).not.toBe(puesto);
    expect(marcaDelSello(HUELLA)).toEqual({ logo, empresa: EMPRESA });
    expect(logoPorHuella(logo)).toEqual(deLaEmpresa.logo);
    expect(logoActual()?.huella).toBe(puesto);
  });

  it("sin logo en la campaña no va ninguno, aunque haya uno puesto", () => {
    guardarLogo(deLaComunidad);
    campana({ empresa: EMPRESA });
    expect(marcaDelSello(HUELLA)).toEqual({ empresa: EMPRESA });
    campana();
    expect(marcaDelSello(HUELLA)).toEqual({});
  });

  it("si el archivo ya no está, el sorteo sale sin logo", () => {
    guardarLogo(deLaComunidad);
    campana({ logo: "AAAAAAAAAAAAAAAAAAAAAA" });
    expect(marcaDelSello(HUELLA)).toEqual({});
  });

  it("el sorteo que se hace después, sin campaña, lleva el que estaba puesto, y sin uno puesto, ninguno", () => {
    campana({ logo: guardarParaUnSorteo(deLaEmpresa), empresa: EMPRESA });
    expect(marcaDelSello("cd".repeat(32))).toEqual({});
    const { huella } = guardarLogo(deLaComunidad);
    expect(marcaDelSello("cd".repeat(32))).toEqual({ logo: huella });
  });

  it("si mientras se sellaba entró otra cuenta, la campaña se mira con la de quien selló", async () => {
    const { setActiveWallet } = await import("../stellar/wallet-lite");
    guardarLogo(deLaComunidad);
    const logo = guardarParaUnSorteo(deLaEmpresa);
    campana({ logo }, "GQUIENSELLO");
    setActiveWallet({ address: "GOTRA" } as never);
    try {
      expect(marcaDelSello(HUELLA, "GQUIENSELLO")).toEqual({ logo });
    } finally {
      setActiveWallet(null);
    }
  });

  it("en la demostración no va ninguno", () => {
    campana({ logo: guardarParaUnSorteo(deLaEmpresa), empresa: EMPRESA });
    history.replaceState(null, "", "/?demo=race");
    expect(marcaDelSello(HUELLA)).not.toHaveProperty("logo");
  });

  it("la lista en grande muestra el mismo que se va a sellar", () => {
    guardarLogo(deLaComunidad);
    campana({ logo: guardarParaUnSorteo(deLaEmpresa) });
    expect(logoDeLaLista(HUELLA)).toEqual(deLaEmpresa.logo);
    campana();
    expect(logoDeLaLista(HUELLA)).toBeNull();
    expect(logoDeLaLista("cd".repeat(32))).toEqual(deLaComunidad.logo);
  });
});
