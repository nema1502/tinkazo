/**
 * La llave para todos (#570), en el sitio: el aviso de la bolsa única del portero, que se recuerda en el navegador; la oferta que con
 * ese aviso va también a quien ya usa la cuenta del proveedor, en Tu cuenta y nunca en el toque de Sellar (y sin él, como antes); y
 * unir la cuenta de siempre al preparar el aparato, una vez por página.
 */
import { describe, expect, it, vi } from "vitest";
import { APARATO_QUE_SIRVE, caminoDeSello, puedeOfrecerseElAparato, seOfreceEnTuCuenta, type DatosDelCamino } from "./camino";
import type { RespuestaDelPortero } from "./portero-llave";
import { anotarUnionHecha, anotarUnionPendiente, bolsaUnicaRecordada, claveDeLaBolsaUnica, recordarBolsaUnica, unidaPorLaBolsa, unionPendiente } from "./sin-resolver";
import { unionAlPreparar } from "./unir-al-preparar";

const T = Date.UTC(2026, 11, 18, 12, 0, 0);

function almacen() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe("el aviso de la bolsa única se recuerda en el navegador", () => {
  it("el sí se recuerda hasta que el portero diga que no (con un tope de un día); un no lo olvida; sin almacén, no se sabe", () => {
    const a = almacen();
    expect(bolsaUnicaRecordada("mainnet", T, a)).toBe(false);
    recordarBolsaUnica("mainnet", true, T, a);
    expect(a.m.has(claveDeLaBolsaUnica("mainnet"))).toBe(true);
    expect(bolsaUnicaRecordada("mainnet", T + 9 * 60_000, a)).toBe(true);
    expect(bolsaUnicaRecordada("testnet", T, a)).toBe(false);
    // Una pestaña quieta o un portero lento no apagan la oferta a los diez minutos: el aviso sigue hasta un no del portero.
    expect(bolsaUnicaRecordada("mainnet", T + 11 * 60_000, a)).toBe(true);
    expect(bolsaUnicaRecordada("mainnet", T + 23 * 3600_000, a)).toBe(true);
    expect(bolsaUnicaRecordada("mainnet", T + 25 * 3600_000, a)).toBe(false);
    // El portero de antes (o uno que volvió a su versión anterior) no lo dice: se olvida enseguida.
    recordarBolsaUnica("mainnet", false, T + 60_000, a);
    expect(bolsaUnicaRecordada("mainnet", T + 60_000, a)).toBe(false);
    a.m.set(claveDeLaBolsaUnica("mainnet"), "{roto");
    expect(bolsaUnicaRecordada("mainnet", T, a)).toBe(false);
    expect(bolsaUnicaRecordada("mainnet", T, null)).toBe(false);
  });
});

describe("la llave se ofrece a todos solo con la bolsa única", () => {
  const base: DatosDelCamino = {
    redDeLaLlave: "mainnet",
    seOfreceAca: true,
    redDeLaPagina: "mainnet",
    ingreso: "google",
    cuentaEnEsteAparato: false,
    aparato: APARATO_QUE_SIRVE,
    cuentaDelProveedorActiva: true,
    yaSello: true,
    ahoraNo: false,
  };

  it("quien ya activó o ya selló con la cuenta del proveedor: con el aviso, se le ofrece en Tu cuenta; sin él, como antes", () => {
    expect(seOfreceEnTuCuenta(base)).toBe(false);
    expect(seOfreceEnTuCuenta({ ...base, bolsaUnica: false })).toBe(false);
    expect(seOfreceEnTuCuenta({ ...base, bolsaUnica: true })).toBe(true);
    expect(seOfreceEnTuCuenta({ ...base, yaSello: false, bolsaUnica: true })).toBe(true);
    expect(seOfreceEnTuCuenta({ ...base, cuentaDelProveedorActiva: false, bolsaUnica: true })).toBe(true);
    // Quien nunca la usó recibe la oferta de siempre, en el toque: Tu cuenta no la repite.
    expect(seOfreceEnTuCuenta({ ...base, yaSello: false, cuentaDelProveedorActiva: false, bolsaUnica: true })).toBe(false);
  });

  it("con el piloto, quien nunca usó la cuenta del proveedor y dijo Ahora no puede crear su llave desde Tu cuenta, con aviso o sin él (#694)", () => {
    const nuevo = { ...base, cuentaDelProveedorActiva: false, yaSello: false, ahoraNoConVuelta: true };
    for (const bolsaUnica of [undefined, false, true]) {
      const d = bolsaUnica === undefined ? nuevo : { ...nuevo, bolsaUnica };
      expect(seOfreceEnTuCuenta({ ...d, ahoraNo: true })).toBe(true);
      // Sin el piloto, como en main: el Ahora no de los 30 días no tiene vuelta en Tu cuenta.
      expect(seOfreceEnTuCuenta({ ...d, ahoraNo: true, ahoraNoConVuelta: false })).toBe(false);
      const comoEnMain: DatosDelCamino = { ...d };
      delete comoEnMain.ahoraNoConVuelta;
      expect(seOfreceEnTuCuenta({ ...comoEnMain, ahoraNo: true })).toBe(false);
      // En el toque sigue por el camino de siempre: la vuelta está en Tu cuenta, nunca entre el toque y el sorteo.
      expect(caminoDeSello({ ...d, ahoraNo: true })).toBe("proveedor");
    }
    // Quien ya la usa y no tiene el aviso sigue como antes: sus sorteos están en esa cuenta.
    expect(seOfreceEnTuCuenta({ ...base, ahoraNo: true })).toBe(false);
    expect(seOfreceEnTuCuenta({ ...nuevo, ahoraNo: true, ingreso: "correo" })).toBe(false);
  });

  it("en el toque de Sellar sigue por el camino de siempre, con el aviso o sin él: entre el toque y el sorteo no aparece nada nuevo", () => {
    for (const bolsaUnica of [undefined, false, true]) {
      const d = bolsaUnica === undefined ? base : { ...base, bolsaUnica };
      expect(caminoDeSello(d)).toBe("proveedor");
      expect(caminoDeSello({ ...d, yaSello: false })).toBe("proveedor");
      expect(caminoDeSello({ ...d, cuentaDelProveedorActiva: false })).toBe("proveedor");
    }
  });

  it("lo demás también cuenta con el aviso: Oficial, la red, Google, el aparato, la app y la cuenta de este aparato", () => {
    const con = { ...base, bolsaUnica: true };
    // Ahora no no la apaga: en Tu cuenta es un botón quieto.
    expect(seOfreceEnTuCuenta({ ...con, ahoraNo: true })).toBe(true);
    expect(seOfreceEnTuCuenta({ ...con, ingreso: "correo" })).toBe(false);
    expect(seOfreceEnTuCuenta({ ...con, redDeLaLlave: null })).toBe(false);
    expect(seOfreceEnTuCuenta({ ...con, redDeLaPagina: "testnet" })).toBe(false);
    expect(seOfreceEnTuCuenta({ ...con, seOfreceAca: false })).toBe(false);
    expect(seOfreceEnTuCuenta({ ...con, aparato: { enApp: true, puedeSellar: false, tipo: "celular" } })).toBe(false);
    expect(seOfreceEnTuCuenta({ ...con, aparato: { enApp: false, puedeSellar: false, tipo: "compu" } })).toBe(false);
    expect(seOfreceEnTuCuenta({ ...con, aparato: null })).toBe(false);
    expect(seOfreceEnTuCuenta({ ...con, cuentaEnEsteAparato: true })).toBe(false);
  });

  it("lo que mira el botón antes de que baje la llave no espera por ella: quien ya usa la cuenta del proveedor sella enseguida", () => {
    const sabido = { redDeLaLlave: "mainnet" as const, seOfreceAca: true, redDeLaPagina: "mainnet" as const, aparato: null, activadaSinRed: true, ahoraNo: false, yaSello: true };
    expect(puedeOfrecerseElAparato(sabido)).toBe(false);
    expect(puedeOfrecerseElAparato({ ...sabido, activadaSinRed: false, yaSello: false })).toBe(true);
  });
});

describe("unir la cuenta de siempre al preparar el aparato", () => {
  const SESION = "tk1.eyJ2IjoxfQ.mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm";
  const TOKEN = "tok_proveedor_xxxxxxxxxxxxxxxxxxxx";
  const ok = { tipo: "ok", estado: 200, cuerpo: { cuentas: [] } } as RespuestaDelPortero<"unir">;
  const error = (motivo: string) => ({ tipo: "error", estado: 409, motivo, cuerpo: { motivo }, fila: {}, pudoSalir: false }) as unknown as RespuestaDelPortero<"unir">;

  it("una sola vez por página, con las dos sesiones: la propia al portero y la del proveedor en el cuerpo", async () => {
    const unir = vi.fn(async () => ok);
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    expect(await u.unir(SESION)).toBe("unida");
    // Ya unida: lo dice otra vez sin volver a preguntar.
    expect(await u.unir(SESION)).toBe("unida");
    expect(unir).toHaveBeenCalledTimes(1);
    expect(unir).toHaveBeenCalledWith(SESION, TOKEN);
    expect(u.descartada(SESION)).toBe(false);
  });

  it("dos pedidos a la vez comparten el mismo", async () => {
    const unir = vi.fn(async () => ok);
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    await Promise.all([u.unir(SESION), u.unir(SESION)]);
    expect(unir).toHaveBeenCalledTimes(1);
  });

  it("otra cuenta: se dice, y esa sesión del proveedor no se usa para nada más", async () => {
    const unir = vi.fn(async () => error("otra-cuenta"));
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    expect(await u.unir(SESION)).toBe("otra-cuenta");
    expect(u.descartada(SESION)).toBe(true);
    expect(await u.unir(SESION)).toBe("otra-cuenta");
    expect(unir).toHaveBeenCalledTimes(1);
  });

  it("sin sesión del proveedor, o con la propia en su lugar, no se pide nada; y nada lanza", async () => {
    const unir = vi.fn(async () => ok);
    expect(await unionAlPreparar({ cliente: { unir } }).unir(SESION)).toBe("nada");
    expect(await unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => null }).unir(SESION)).toBe("nada");
    expect(await unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => SESION }).unir(SESION)).toBe("nada");
    expect(await unionAlPreparar({ cliente: { unir }, tokenDelProveedor: () => Promise.reject(new Error("x")) }).unir(SESION)).toBe("nada");
    expect(unir).not.toHaveBeenCalled();
    const roto = vi.fn(async (): Promise<RespuestaDelPortero<"unir">> => {
      throw new Error("x");
    });
    expect(await unionAlPreparar({ cliente: { unir: roto }, tokenDelProveedor: async () => TOKEN }).unir(SESION)).toBe("nada");
  });

  it("con la sesión del portero vencida o sin respuesta se puede probar de nuevo; ocupada, no se insiste", async () => {
    const respuestas = [error("sesion"), { tipo: "sin-respuesta", detalle: "x" } as RespuestaDelPortero<"unir">, error("union-ocupada")];
    const unir = vi.fn(async () => respuestas.shift() as RespuestaDelPortero<"unir">);
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    for (let i = 0; i < 4; i++) expect(await u.unir(SESION)).toBe("nada");
    expect(unir).toHaveBeenCalledTimes(3);
    expect(u.descartada(SESION)).toBe(false);
  });

  it("un fallo de paso (el proveedor caído, el freno, una pausa) no se da por contestado: la próxima vez se pregunta de nuevo", async () => {
    const respuestas = [error("pollar"), error("freno"), error("apagado"), ok];
    const unir = vi.fn(async () => respuestas.shift() as RespuestaDelPortero<"unir">);
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    for (let i = 0; i < 3; i++) expect(await u.unir(SESION)).toBe("nada");
    expect(await u.unir(SESION)).toBe("unida");
    expect(unir).toHaveBeenCalledTimes(4);
  });

  it("lo contestado vale para la sesión del portero de quien lo pidió: otra persona que entra después pregunta de nuevo", async () => {
    const OTRA = "tk1.eyJ2IjoxfQ.nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn";
    const respuestas = [error("otra-cuenta"), ok];
    const unir = vi.fn(async () => respuestas.shift() as RespuestaDelPortero<"unir">);
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    expect(await u.unir(SESION)).toBe("otra-cuenta");
    expect(u.descartada(SESION)).toBe(true);
    // Cerró la sesión y entró otra persona, en la misma página: no hereda la otra cuenta ni la unión de la anterior.
    expect(u.descartada(OTRA)).toBe(false);
    expect(await u.unir(OTRA)).toBe("unida");
    expect(unir).toHaveBeenCalledTimes(2);
    expect(unir).toHaveBeenLastCalledWith(OTRA, TOKEN);
    expect(u.descartada(OTRA)).toBe(false);
    expect(u.descartada(null)).toBe(false);
  });

  it("un pedido en curso de otra sesión no se comparte, y su respuesta no se anota para la nueva", async () => {
    const OTRA = "tk1.eyJ2IjoxfQ.nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn";
    let soltar = (): void => undefined;
    const tarda = new Promise<void>((r) => {
      soltar = r;
    });
    const respuestas = [error("otra-cuenta"), error("sesion")];
    const unir = vi.fn(async (s: string) => {
      if (s === SESION) await tarda;
      return respuestas.shift() as RespuestaDelPortero<"unir">;
    });
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    const primera = u.unir(SESION);
    await Promise.resolve();
    const segunda = u.unir(OTRA);
    expect(await segunda).toBe("otra-cuenta");
    soltar();
    expect(await primera).toBe("nada");
    expect(unir).toHaveBeenCalledTimes(2);
    expect(u.descartada(OTRA)).toBe(true);
    expect(u.descartada(SESION)).toBe(false);
  });

  it("de fondo, después de un fallo de paso se espera dos minutos antes de preguntar otra vez", async () => {
    let t = 1_000_000;
    const respuestas = [error("pollar"), ok];
    const unir = vi.fn(async () => respuestas.shift() as RespuestaDelPortero<"unir">);
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN, ahora: () => t });
    expect(await u.unir(SESION)).toBe("nada");
    t += 60_000;
    expect(await u.unir(SESION, { deFondo: true })).toBe("nada");
    expect(unir).toHaveBeenCalledTimes(1);
    t += 61_000;
    expect(await u.unir(SESION, { deFondo: true })).toBe("unida");
    expect(unir).toHaveBeenCalledTimes(2);
  });
});

describe("quien ya usa su cuenta del proveedor sella con la llave solo con la unión hecha", () => {
  const ANA = "GANA";

  it("la marca de la unión pendiente es de la red y de quien está adentro, y se borra", () => {
    const a = almacen();
    expect(unionPendiente("mainnet", ANA, a)).toBe(false);
    anotarUnionPendiente("mainnet", ANA, true, a);
    expect(unionPendiente("mainnet", ANA, a)).toBe(true);
    expect(unionPendiente("testnet", ANA, a)).toBe(false);
    expect(unionPendiente("mainnet", "GBETO", a)).toBe(false);
    expect(unionPendiente("mainnet", null, a)).toBe(false);
    anotarUnionPendiente("mainnet", ANA, false, a);
    expect(unionPendiente("mainnet", ANA, a)).toBe(false);
    expect(unionPendiente("mainnet", ANA, null)).toBe(false);
    anotarUnionPendiente("mainnet", null, true, a);
    expect(a.m.size).toBe(0);
  });

  it("con la cuenta en este aparato y la unión pendiente, el camino de siempre, también dentro de una app", () => {
    const con: DatosDelCamino = {
      redDeLaLlave: "mainnet",
      seOfreceAca: true,
      redDeLaPagina: "mainnet",
      ingreso: "google",
      cuentaEnEsteAparato: true,
      aparato: APARATO_QUE_SIRVE,
      cuentaDelProveedorActiva: true,
      yaSello: true,
      ahoraNo: false,
      bolsaUnica: true,
    };
    expect(caminoDeSello(con)).toBe("llave");
    expect(caminoDeSello({ ...con, unionPendiente: true })).toBe("proveedor");
    expect(caminoDeSello({ ...con, unionPendiente: true, aparato: { enApp: true, puedeSellar: false, tipo: "celular" } })).toBe("proveedor");
    expect(caminoDeSello({ ...con, aparato: { enApp: true, puedeSellar: false, tipo: "celular" } })).toBe("salir-de-la-app");
  });

  it("la marca de la unión hecha es de la red y de quien está adentro, y deja de ser pendiente", () => {
    const a = almacen();
    anotarUnionPendiente("mainnet", ANA, true, a);
    anotarUnionHecha("mainnet", ANA, a);
    expect(unionPendiente("mainnet", ANA, a)).toBe(false);
    expect(unidaPorLaBolsa("mainnet", ANA, a)).toBe(true);
    expect(unidaPorLaBolsa("testnet", ANA, a)).toBe(false);
    expect(unidaPorLaBolsa("mainnet", "GBETO", a)).toBe(false);
    expect(unidaPorLaBolsa("mainnet", null, a)).toBe(false);
    expect(unidaPorLaBolsa("mainnet", ANA, null)).toBe(false);
    // Preparar otra vez la deja pendiente hasta que se una de nuevo.
    anotarUnionPendiente("mainnet", ANA, true, a);
    expect(unidaPorLaBolsa("mainnet", ANA, a)).toBe(false);
    anotarUnionHecha("mainnet", null, a);
    expect(unidaPorLaBolsa("mainnet", ANA, a)).toBe(false);
  });

  it("unida por la bolsa: si el portero deja de avisarla, quien usa la cuenta del proveedor vuelve al camino de siempre", () => {
    const con: DatosDelCamino = {
      redDeLaLlave: "mainnet",
      seOfreceAca: true,
      redDeLaPagina: "mainnet",
      ingreso: "google",
      cuentaEnEsteAparato: true,
      aparato: APARATO_QUE_SIRVE,
      cuentaDelProveedorActiva: true,
      yaSello: false,
      ahoraNo: false,
      unidaPorLaBolsa: true,
    };
    expect(caminoDeSello({ ...con, bolsaUnica: true })).toBe("llave");
    expect(caminoDeSello({ ...con, bolsaUnica: false })).toBe("proveedor");
    expect(caminoDeSello(con)).toBe("proveedor");
    expect(caminoDeSello({ ...con, aparato: { enApp: true, puedeSellar: false, tipo: "celular" } })).toBe("proveedor");
    expect(caminoDeSello({ ...con, cuentaDelProveedorActiva: false, yaSello: true })).toBe("proveedor");
    // Sin usar la cuenta del proveedor, o sin la marca (quien preparó el aparato antes de la bolsa), la llave como siempre.
    expect(caminoDeSello({ ...con, cuentaDelProveedorActiva: false })).toBe("llave");
    expect(caminoDeSello({ ...con, unidaPorLaBolsa: false })).toBe("llave");
  });
});
