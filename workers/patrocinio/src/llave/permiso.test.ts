/**
 * El permiso por horas en el portero (issue 850), sin red: abrirlo y renovarlo (ruta 15) con la passkey y la sesión, lo que no se
 * acepta ni se paga, y sellar con él (ruta 8) con el mismo cuidado que con la huella. La red de mentira de `sellar-prueba.ts` guarda
 * los permisos que entran. Cada respuesta se mira contra el contrato de las rutas.
 */
import { FeeBumpTransaction, Keypair, StrKey, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBase64url } from "../../../../src/llave/contrato-portero";
import { MAX_PERMISOS_ABIERTOS, VIDA_DEL_PERMISO_LEDGERS, armarPermiso, leerLlamadaDePermiso } from "../../../../src/llave/permiso";
import { claveDeDato } from "./crear-prueba";
import { decidirPorLasReglas, reiniciarFrenoDelPermiso } from "./permiso";
import { TOPE_RESTAURAR_PROPIA } from "./lista-blanca-sello";
import { TOPE_RECURSOS_DEL_PERMISO, permisoSinLugar } from "./permiso-prendido";
import { OTRA_MIRADA_AL_PERMISO_MS, reiniciarFrenosDeSellar } from "./sellar";
import { ANA, BETO, PATROCINADORA, SELLADORA_1, SELLADORA_2, T, montarSello } from "./sellar-montaje-prueba";
import { FILA, firmarConPasskey, llamadaCualquiera, navegadorDePrueba, passkeyDePrueba, pedidoConPermiso, pedidoDePermiso } from "./sellar-prueba";
import { emitirSesion } from "./sesion";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
  reiniciarFrenoDelPermiso();
  reiniciarFrenosDeSellar();
});
afterEach(() => {
  vi.useRealTimers();
});

const ANA_PASSKEY = passkeyDePrueba("ana");
const BETO_PASSKEY = passkeyDePrueba("beto");
const NAVEGADOR = navegadorDePrueba("ana");
const crudo = (k: Keypair): Uint8Array => Uint8Array.from(k.rawPublicKey());

/** El objeto con el permiso prendido, la cuenta de Ana con sorteos y su sesión. */
async function conAna(o: Parameters<typeof montarSello>[0] = {}) {
  const m = await montarSello({ permiso: true, ...o });
  const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
  m.darSorteos(ANA, 5);
  const sesionDe = async (persona: string) => (await emitirSesion(persona, m.ahora(), m.contexto.claves.sesion)).sesion;
  const sesion = await sesionDe(ANA);
  const hasta = m.red.ledger + VIDA_DEL_PERMISO_LEDGERS;
  let nonce = 1_000n;
  const abrir = (x: { k?: Keypair; hasta?: number; vence?: number; firma?: Parameters<typeof pedidoDePermiso>[5] } = {}) =>
    pedidoDePermiso(ANA_PASSKEY, cuenta, { que: "abrir", llave: crudo(x.k ?? NAVEGADOR), hasta: x.hasta ?? hasta }, nonce++, x.vence ?? m.red.ledger + 60, x.firma);
  const renovar = (regla: number, h: number) => pedidoDePermiso(ANA_PASSKEY, cuenta, { que: "renovar", regla, hasta: h }, nonce++, m.red.ledger + 60);
  const gastos = () => m.sql.exec("SELECT estado, estimado, real, titular, cuenta FROM uso WHERE metodo = 'permiso' ORDER BY creado, rowid").toArray();
  /** Que la cuenta ya tenga estos permisos en la red. */
  const conPermisos = (...ps: Array<{ k: Keypair; vence: number }>) => {
    const c = m.red.cuentas.get(cuenta);
    if (c) c.permisos = new Map(ps.map((p, i) => [i + 1, { regla: i + 1, llave: crudo(p.k), vence: p.vence }]));
  };
  return { ...m, cuenta, sesion, sesionDe, hasta, abrir, renovar, gastos, conPermisos };
}

describe("abrir el permiso", () => {
  it("con la huella y la sesión: una sola transacción, la que arma el sitio, pagada por la patrocinadora y de su propia bolsa", async () => {
    const m = await conAna();
    const p = m.abrir();
    const r = await m.permiso(p, m.sesion);
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "abierto" } });
    expect(m.red.enviados).toHaveLength(1);
    const sobre = TransactionBuilder.fromXDR(m.red.enviados[0] as string, FILA.passphrase) as FeeBumpTransaction;
    expect(sobre).toBeInstanceOf(FeeBumpTransaction);
    expect(sobre.feeSource).toBe(PATROCINADORA.publicKey());
    const interna = sobre.innerTransaction as Transaction;
    expect(interna.source).toBe(SELLADORA_1);
    expect(interna.operations).toHaveLength(1);
    const op = interna.operations[0];
    if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("operacion");
    expect(op.func.toXdr("base64")).toBe(p.func);
    expect((op.auth ?? []).map((a) => a.toXdr("base64"))).toEqual([p.auth]);
    expect(leerLlamadaDePermiso(FILA, m.cuenta, op.func.invokeContract)).toEqual({ que: "abrir", llave: crudo(NAVEGADOR), hasta: m.hasta });
    // Quedó en la cuenta, y se anota en su bolsa: no toca los sorteos de Ana ni el cupo del mes, ni la bolsa de los sellos.
    expect(m.red.cuentas.get(m.cuenta)?.permisos?.get(1)).toEqual({ regla: 1, llave: crudo(NAVEGADOR), vence: m.hasta });
    expect(m.gastos()).toMatchObject([{ estado: "ok", real: 98_765, titular: ANA, cuenta: m.cuenta }]);
    expect(m.cupos.gastoDeBolsa("permiso", m.ahora())).toBe(98_765);
    expect(m.cupos.gastoDeBolsa("sello", m.ahora())).toBe(0);
    expect(m.quedan(ANA)).toBe(5);
    expect(m.filas()).toEqual([]);
    // La selladora quedó libre, y lo que se anotó no lleva nada de nadie.
    expect(m.deps.selladoras.libres()).toBe(2);
    expect(JSON.stringify(m.eventos)).not.toMatch(new RegExp(`${m.cuenta}|v1:|${String((r.cuerpo as { hash: string }).hash)}`));
  });

  it("si la llave ya tiene su permiso con ese vencimiento, se contesta sin mandar ni pagar nada; más largo, hay que renovarlo", async () => {
    const m = await conAna();
    await m.permiso(m.abrir(), m.sesion);
    expect(await m.permiso(m.abrir(), m.sesion)).toEqual({ estado: 200, cuerpo: { estado: "abierto" } });
    expect(m.red.enviados).toHaveLength(1);
    m.red.ledger += 3_000;
    const nuevo = m.red.ledger + VIDA_DEL_PERMISO_LEDGERS;
    expect(await m.permiso(m.abrir({ hasta: nuevo }), m.sesion)).toMatchObject({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "regla" } });
    expect(await m.permiso(m.renovar(1, nuevo), m.sesion)).toMatchObject({ estado: 200, cuerpo: { estado: "abierto" } });
    expect([...(m.red.cuentas.get(m.cuenta)?.permisos?.values() ?? [])]).toEqual([{ regla: 1, llave: crudo(NAVEGADOR), vence: nuevo }]);
    expect(await m.permiso(m.renovar(4, nuevo), m.sesion)).toMatchObject({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "regla" } });
    expect(m.red.enviados).toHaveLength(2);
  });

  it("no paga ninguna otra cosa: otra función, otro contrato, otro firmante, políticas, otra raíz, una subllamada, otra cuenta", async () => {
    const m = await conAna();
    const bueno = armarPermiso(FILA, m.cuenta, { que: "abrir", llave: crudo(NAVEGADOR), hasta: m.hasta }, 5n);
    if (bueno.func.type !== "hostFunctionTypeInvokeContract") throw new Error("llamada");
    const args = [...bueno.func.invokeContract.args];
    const vence = m.red.ledger + 60;
    const mandar = async (l: ReturnType<typeof llamadaCualquiera>, func = l.func) => m.permiso({ cuenta: m.cuenta, func: func.toXdr("base64"), auth: firmarConPasskey(ANA_PASSKEY, l.entrada, vence).toXdr("base64") }, m.sesion);
    const cambiado = (i: number, v: xdr.ScVal) => args.map((a, j) => (j === i ? v : a));
    const con = (funcion: string, a: xdr.ScVal[], contrato = m.cuenta, sub = false) => llamadaCualquiera({ contrato, funcion, args: a, cuenta: m.cuenta, nonce: 6n, sub });
    const sinVencer = cambiado(2, xdr.ScVal.scvVoid());
    const paraTodo = cambiado(0, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Default")]));
    const otroVerificador = armarPermiso({ ...FILA, verificadorPermiso: FILA.verificador }, m.cuenta, { que: "abrir", llave: crudo(NAVEGADOR), hasta: m.hasta }, 5n).func.invokeContract.args as xdr.ScVal[];
    const conPolitica = cambiado(4, xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: args[0] as xdr.ScVal, val: xdr.ScVal.scvVoid() })]));
    for (const [nombre, l] of [
      ["otra función", con("remove_context_rule", [xdr.ScVal.scvU32(0)])],
      ["cambiar el código", con("upgrade", args)],
      ["otro contrato", con("add_context_rule", args, FILA.contrato)],
      ["sin vencimiento", con("add_context_rule", sinVencer)],
      ["para cualquier contrato", con("add_context_rule", paraTodo)],
      ["otro verificador", con("add_context_rule", [...otroVerificador])],
      ["una política", con("add_context_rule", conPolitica)],
      ["un argumento de más", con("add_context_rule", [...args, xdr.ScVal.scvVoid()])],
    ] as const)
      expect(await mandar(l), nombre).toMatchObject({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "funcion" } });
    expect(await mandar(con("add_context_rule", args, m.cuenta, true))).toMatchObject({ cuerpo: { razon: "subllamadas" } });
    // La entrada de otra llamada, y la de otra cuenta.
    expect(await mandar(con("remove_context_rule", [xdr.ScVal.scvU32(0)]), bueno.func)).toMatchObject({ cuerpo: { razon: "raiz" } });
    const deBeto = m.cuentaDe(BETO_PASSKEY, BETO);
    expect(await mandar({ func: bueno.func, entrada: llamadaCualquiera({ contrato: m.cuenta, funcion: "add_context_rule", args, cuenta: deBeto, nonce: 6n }).entrada })).toMatchObject({ cuerpo: { razon: "credencial" } });
    expect(await m.permiso({ cuenta: m.cuenta, func: "AAAA", auth: "AAAA" }, m.sesion)).toMatchObject({ estado: 400, cuerpo: { motivo: "forma" } });
    expect(m.red.simulacionesDelPermiso).toEqual([]);
    expect(m.red.enviados).toEqual([]);
    expect(m.gastos()).toEqual([]);
  });

  it("pide la sesión de la persona de esa cuenta y la firma de su passkey: con una sola de las dos no alcanza", async () => {
    const m = await conAna();
    m.cuentaDe(BETO_PASSKEY, BETO);
    expect(await m.permiso(m.abrir(), null)).toMatchObject({ estado: 401, cuerpo: { motivo: "sesion", razon: "forma" } });
    expect(await m.permiso(m.abrir(), await m.sesionDe(BETO))).toMatchObject({ estado: 403, cuerpo: { motivo: "ajena" } });
    expect(await m.permiso(m.abrir({ firma: { firmaCon: BETO_PASSKEY } }), m.sesion)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma", razon: "curva" } });
    expect(await m.permiso(m.abrir({ firma: { origen: "https://otro.example" } }), m.sesion)).toMatchObject({ cuerpo: { motivo: "firma", razon: "origen" } });
    // Un permiso no abre ni estira otro: la firma con la llave del navegador no es la de la cuenta.
    m.conPermisos({ k: NAVEGADOR, vence: m.hasta });
    const conLaDelNavegador = pedidoConPermiso(NAVEGADOR, 1, m.cuenta, m.datos(), 9n, m.red.ledger + 60);
    expect(await m.permiso({ ...m.renovar(1, m.hasta + 50), auth: conLaDelNavegador.auth }, m.sesion)).toMatchObject({ cuerpo: { motivo: "no-permitida", razon: "raiz" } });
    // La sesión cortada en todos los aparatos, y la persona bloqueada.
    m.sql.exec("UPDATE personas SET sesion_desde = ? WHERE persona = ?", m.ahora() + 1, ANA);
    expect(await m.permiso(m.abrir(), m.sesion)).toMatchObject({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
    expect(m.red.enviados).toEqual([]);
  });

  it("los vencimientos: ni más de lo que dura, ni uno que no sirve, ni una firma vieja o que dura de más", async () => {
    const m = await conAna();
    for (const hasta of [m.hasta + 61, m.red.ledger + 119, 0xffffffff]) expect(await m.permiso(m.abrir({ hasta }), m.sesion), String(hasta)).toMatchObject({ estado: 400, cuerpo: { motivo: "vencimiento" } });
    expect(await m.permiso(m.abrir({ vence: m.red.ledger + 121 }), m.sesion)).toMatchObject({ estado: 400, cuerpo: { motivo: "vencimiento" } });
    expect(await m.permiso(m.abrir({ vence: m.red.ledger + 19 }), m.sesion)).toMatchObject({ estado: 409, cuerpo: { motivo: "firma-vieja" } });
    expect(m.red.enviados).toEqual([]);
    // El sitio leyó el ledger un rato antes o después: entra en la holgura.
    expect(await m.permiso(m.abrir({ hasta: m.hasta + 60 }), m.sesion)).toMatchObject({ estado: 200 });
  });

  it("los topes: sin sorteos, los del día, la bolsa, la cuenta llena y uno solo en el aire", async () => {
    const m = await conAna();
    m.cupos.fijarAjuste("llave_permisos_persona_dia", "2", T);
    expect((await m.permiso(m.abrir({ k: navegadorDePrueba("1") }), m.sesion)).estado).toBe(200);
    m.correr(1_000);
    expect((await m.permiso(m.abrir({ k: navegadorDePrueba("2") }), m.sesion)).estado).toBe(200);
    expect(await m.permiso(m.abrir({ k: navegadorDePrueba("3") }), m.sesion)).toEqual({ estado: 429, cuerpo: { motivo: "tope-persona", que: "dia", liberaEn: T + 86_400_000 } });
    m.cupos.fijarAjuste("llave_permisos_persona_dia", "50", T);
    m.cupos.fijarAjuste("llave_bolsa_permiso", "600000", T);
    expect(await m.permiso(m.abrir({ k: navegadorDePrueba("3") }), m.sesion)).toMatchObject({ estado: 503, cuerpo: { motivo: "bolsa" } });
    m.cupos.fijarAjuste("llave_bolsa_permiso", "30000000", T);
    m.conPermisos(...Array.from({ length: MAX_PERMISOS_ABIERTOS }, (_, i) => ({ k: navegadorDePrueba(`x${i}`), vence: m.red.ledger - 5 })));
    expect(await m.permiso(m.abrir(), m.sesion)).toMatchObject({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "lleno" } });
    // Llena, la de siempre todavía se renueva.
    expect(await m.permiso(m.renovar(3, m.hasta), m.sesion)).toMatchObject({ estado: 200 });
    const otra = await conAna();
    otra.sql.exec("DELETE FROM derechos");
    expect(await otra.permiso(otra.abrir(), otra.sesion)).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
    // Uno en el aire: el segundo espera, y las selladoras quedan para los sorteos.
    const aire = await conAna();
    aire.red.desenlace = "nada";
    expect(await aire.permiso(aire.abrir(), aire.sesion)).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
    expect(await aire.permiso(aire.abrir(), aire.sesion)).toMatchObject({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(aire.red.enviados).toHaveLength(1);
  });

  it("sin lugar en la bolsa para otro lo dice antes, sin esperar a que la persona ponga la huella", async () => {
    const m = await conAna();
    expect(permisoSinLugar(m.contexto)).toBe(false);
    m.cupos.fijarAjuste("llave_bolsa_permiso", String(TOPE_RECURSOS_DEL_PERMISO + 98_765), T);
    expect(permisoSinLugar(m.contexto)).toBe(false);
    expect((await m.permiso(m.abrir(), m.sesion)).estado).toBe(200);
    expect(permisoSinLugar(m.contexto)).toBe(false);
    m.cupos.fijarAjuste("llave_bolsa_permiso", String(TOPE_RECURSOS_DEL_PERMISO + 98_764), T);
    expect(permisoSinLugar(m.contexto)).toBe(true);
  });

  it("la red: lo que no entró vuelve, lo que falló cuenta, y lo que no se sabe no se repite", async () => {
    const limpio = await conAna();
    limpio.red.envio = { status: "ERROR", codigo: "txInsufficientFee" };
    limpio.red.desenlace = "nada";
    expect(await limpio.permiso(limpio.abrir(), limpio.sesion)).toMatchObject({ estado: 502, cuerpo: { motivo: "red", detalle: "rechazada" } });
    expect(limpio.gastos()).toMatchObject([{ estado: "devuelto" }]);
    expect(limpio.deps.selladoras.libres()).toBe(2);
    const falla = await conAna();
    falla.red.desenlace = "falla";
    expect(await falla.permiso(falla.abrir(), falla.sesion)).toMatchObject({ estado: 502, cuerpo: { motivo: "fallo-en-red" } });
    expect(falla.gastos()).toMatchObject([{ estado: "fallo", real: 54_321 }]);
    const corte = await conAna();
    corte.red.envio = "corte";
    corte.red.desenlace = "nada";
    expect(await corte.permiso(corte.abrir(), corte.sesion)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "sin-saber" } });
    expect(corte.gastos()).toMatchObject([{ estado: "reservado" }]);
    // Una huella que toca otra cosa, unos recursos de más y una simulación que no acepta la firma no se mandan.
    const mala = await conAna();
    mala.red.cambiarHuella = (h) => ({ ...h, escritura: [...h.escritura, claveDeDato(FILA.contrato)] });
    expect(await mala.permiso(mala.abrir(), mala.sesion)).toMatchObject({ cuerpo: { motivo: "no-permitida", razon: "huella" } });
    mala.red.cambiarHuella = undefined as never;
    mala.red.recursosDelPermiso = 3_000_001;
    expect(await mala.permiso(mala.abrir(), mala.sesion)).toMatchObject({ cuerpo: { motivo: "no-permitida", razon: "recursos" } });
    mala.red.simulacionDelPermiso = { error: "HostError: Error(Auth, InvalidAction)" };
    expect(await mala.permiso(mala.abrir(), mala.sesion)).toMatchObject({ cuerpo: { motivo: "firma", razon: "simulacion" } });
    expect(mala.red.enviados).toEqual([]);
    expect(mala.gastos()).toEqual([]);
  });

  it("uno archivado se renueva: lo restaura la misma transacción, dentro de su tope y de la bolsa del permiso. Lo compartido no", async () => {
    const m = await conAna();
    m.conPermisos({ k: NAVEGADOR, vence: m.red.ledger - 5 });
    const suya = (nombre: string, n: number) => claveDeDato(m.cuenta, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(nombre), xdr.ScVal.scvU32(n)]));
    m.red.archivadasDelPermiso = [suya("ContextRuleData", 1), suya("SignerData", 1)];
    m.red.recursosDelPermiso = TOPE_RECURSOS_DEL_PERMISO + TOPE_RESTAURAR_PROPIA;
    expect(await m.permiso(m.renovar(1, m.hasta), m.sesion)).toMatchObject({ estado: 200, cuerpo: { estado: "abierto" } });
    expect(m.red.cuentas.get(m.cuenta)?.permisos?.get(1)?.vence).toBe(m.hasta);
    expect(m.cupos.gastoDeBolsa("permiso", m.ahora())).toBe(98_765);
    expect(m.cupos.gastoDeBolsa("sello", m.ahora())).toBe(0);
    // Más caro que restaurar lo suyo, no se paga.
    const caro = await conAna();
    caro.conPermisos({ k: NAVEGADOR, vence: caro.red.ledger - 5 });
    caro.red.archivadasDelPermiso = [claveDeDato(caro.cuenta, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("SignerData"), xdr.ScVal.scvU32(1)]))];
    caro.red.recursosDelPermiso = TOPE_RECURSOS_DEL_PERMISO + TOPE_RESTAURAR_PROPIA + 1;
    expect(await caro.permiso(caro.renovar(1, caro.hasta), caro.sesion)).toMatchObject({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "recursos" } });
    // Algo de otro contrato archivado (el verificador): no se manda.
    caro.red.archivadasDelPermiso = [claveDeDato(FILA.verificadorPermiso)];
    caro.red.recursosDelPermiso = 400_000;
    expect(await caro.permiso(caro.renovar(1, caro.hasta), caro.sesion)).toMatchObject({ estado: 503, cuerpo: { motivo: "archivado" } });
    expect(caro.red.enviados).toEqual([]);
  });

  it("con un permiso para el contrato de antes la cuenta no queda alterada: abre uno nuevo para la misma llave, y el viejo no se renueva", async () => {
    const m = await conAna();
    const c = m.red.cuentas.get(m.cuenta);
    if (c) c.permisos = new Map([[1, { regla: 1, llave: crudo(NAVEGADOR), vence: m.hasta, deAntes: true }]]);
    expect(await m.permiso(m.renovar(1, m.hasta), m.sesion)).toMatchObject({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "regla" } });
    // Con el de antes no se sella, y con la huella sí.
    expect(await m.llamar(m.cuerpo(pedidoConPermiso(NAVEGADOR, 1, m.cuenta, m.datos(), 70n, m.red.ledger + 60)), m.sesion)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma", razon: "permiso" } });
    expect(await m.permiso(m.abrir(), m.sesion)).toMatchObject({ estado: 200, cuerpo: { estado: "abierto" } });
    expect(m.red.cuentas.get(m.cuenta)?.permisos?.get(2)).toEqual({ regla: 2, llave: crudo(NAVEGADOR), vence: m.hasta });
    expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, m.cuenta)))).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
    expect(m.sql.exec("SELECT estado FROM cuentas_llave WHERE cuenta = ?", m.cuenta).toArray()).toEqual([{ estado: "activa" }]);
  });

  it("qué hacer según lo que ya tiene la cuenta", () => {
    const llave = crudo(NAVEGADOR);
    const suyo = { regla: 2, llave, vence: 500 };
    expect(decidirPorLasReglas({ que: "abrir", llave, hasta: 500 }, [suyo])).toBe("abierto");
    expect(decidirPorLasReglas({ que: "abrir", llave, hasta: 501 }, [suyo])).toBe("regla");
    expect(decidirPorLasReglas({ que: "abrir", llave: new Uint8Array(32), hasta: 501 }, [suyo])).toBe("seguir");
    expect(decidirPorLasReglas({ que: "renovar", regla: 2, hasta: 501 }, [suyo])).toBe("seguir");
    expect(decidirPorLasReglas({ que: "renovar", regla: 2, hasta: 499 }, [suyo])).toBe("abierto");
    expect(decidirPorLasReglas({ que: "renovar", regla: 1, hasta: 501 }, [suyo])).toBe("regla");
  });
});

describe("sellar con el permiso", () => {
  /** Ana con su permiso ya abierto. */
  async function abierta() {
    const m = await conAna();
    m.conPermisos({ k: NAVEGADOR, vence: m.hasta });
    let nonce = 40n;
    const pedido = (x: { k?: Keypair; regla?: number; vence?: number; lista?: string; nonce?: bigint; o?: Parameters<typeof pedidoConPermiso>[6] } = {}) =>
      pedidoConPermiso(x.k ?? NAVEGADOR, x.regla ?? 1, m.cuenta, m.datos(x.lista ? { huella: hash(new TextEncoder().encode(x.lista)) } : {}), x.nonce ?? ++nonce, x.vence ?? m.red.ledger + 60, x.o);
    return { ...m, pedido, conHuella: () => m.pedido(ANA_PASSKEY, m.cuenta), mandar: (p: ReturnType<typeof pedido>, s: string | null = m.sesion) => m.llamar(m.cuerpo(p), s) };
  }

  it("sale como uno con la huella: el mismo sobre, el mismo derecho gastado y una sola vez, y lo comprueba el verificador del permiso", async () => {
    const m = await abierta();
    const p = m.pedido();
    const r = await m.mandar(p);
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "enviado", nonce: p.nonce } });
    expect(m.quedan(ANA)).toBe(4);
    expect(m.filas()).toHaveLength(1);
    await m.libres();
    // Repetido: su estado, sin gastar otra vez. Otra firma de la misma lista: ya está en curso.
    expect((await m.mandar(p)).cuerpo).toMatchObject({ nonce: p.nonce });
    expect(await m.mandar(m.pedido())).toMatchObject({ estado: 409, cuerpo: { motivo: "en-curso" } });
    expect(m.red.enviados).toHaveLength(1);
    expect(m.quedan(ANA)).toBe(4);
    // Otra lista, otro sorteo, sin ninguna huella.
    expect(await m.mandar(m.pedido({ lista: "otra" }))).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
    expect(m.quedan(ANA)).toBe(3);
  });

  it("sin la sesión de la persona, con la de otra, o cortada, no sella: la firma sola no alcanza", async () => {
    const m = await abierta();
    expect(await m.mandar(m.pedido(), null)).toMatchObject({ estado: 401, cuerpo: { motivo: "sesion" } });
    m.cuentaDe(BETO_PASSKEY, BETO);
    expect(await m.mandar(m.pedido(), await m.sesionDe(BETO))).toMatchObject({ estado: 400, cuerpo: { motivo: "firma", razon: "permiso" } });
    m.sql.exec("UPDATE personas SET sesion_desde = ? WHERE persona = ?", m.ahora() + 1, ANA);
    expect(await m.mandar(m.pedido())).toMatchObject({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
    // Con la huella sella igual, sin sesión, como siempre.
    expect(await m.llamar(m.cuerpo(m.conHuella()))).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
  });

  it("lo que se dio antes de cerrar todas las sesiones no sella más, tampoco con una sesión nueva: hace falta confirmar otra vez", async () => {
    const m = await conAna();
    expect((await m.permiso(m.abrir(), m.sesion)).estado).toBe(200);
    let nonce = 90n;
    const sellar = async (lista: string, sesion: string) => m.llamar(m.cuerpo(pedidoConPermiso(NAVEGADOR, 1, m.cuenta, m.datos({ huella: hash(new TextEncoder().encode(lista)) }), nonce++, m.red.ledger + 60)), sesion);
    expect(await sellar("uno", m.sesion)).toMatchObject({ estado: 200 });
    await m.libres();
    m.correr(60_000);
    m.sql.exec("UPDATE personas SET sesion_desde = ? WHERE persona = ?", m.ahora() + 1, ANA);
    m.correr(1_000);
    const nueva = await m.sesionDe(ANA);
    expect(await sellar("dos", nueva)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma", razon: "cortado" } });
    // Un pedido que no entró no cuenta como haber confirmado.
    m.red.desenlace = "falla";
    expect((await m.permiso(m.renovar(1, m.hasta + 30), nueva)).estado).toBe(502);
    expect(await sellar("dos", nueva)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma", razon: "cortado" } });
    m.red.desenlace = "bien";
    expect((await m.permiso(m.renovar(1, m.hasta + 30), nueva)).estado).toBe(200);
    expect(await sellar("dos", nueva)).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
  });

  it("con la llave copiada en dos equipos, el corte vale para cada permiso: confirmar otra vez en uno no le devuelve el suyo al otro", async () => {
    const m = await conAna();
    const otro = navegadorDePrueba("el otro equipo");
    expect((await m.permiso(m.abrir(), m.sesion)).estado).toBe(200);
    expect((await m.permiso(m.abrir({ k: otro }), m.sesion)).estado).toBe(200);
    let nonce = 90n;
    const sellar = async (k: Keypair, regla: number, lista: string, sesion: string) => m.llamar(m.cuerpo(pedidoConPermiso(k, regla, m.cuenta, m.datos({ huella: hash(new TextEncoder().encode(lista)) }), nonce++, m.red.ledger + 60)), sesion);
    expect(await sellar(otro, 2, "uno", m.sesion)).toMatchObject({ estado: 200 });
    await m.libres();
    m.correr(60_000);
    m.sql.exec("UPDATE personas SET sesion_desde = ? WHERE persona = ?", m.ahora() + 1, ANA);
    m.correr(1_000);
    const nueva = await m.sesionDe(ANA);
    expect((await m.permiso(m.renovar(1, m.hasta + 30), nueva)).estado).toBe(200);
    expect(await sellar(otro, 2, "dos", nueva)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma", razon: "cortado" } });
    expect(await sellar(NAVEGADOR, 1, "dos", nueva)).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
    await m.libres();
    // El otro equipo también confirma, y vuelve a sellar.
    expect((await m.permiso(m.renovar(2, m.hasta + 30), nueva)).estado).toBe(200);
    expect(await sellar(otro, 2, "tres", nueva)).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
  });

  it("si las sesiones se cortan mientras el permiso se está mandando, queda de antes del corte", async () => {
    const m = await conAna();
    const mirar = m.red.ultimoLedger.bind(m.red);
    m.red.ultimoLedger = async () => {
      m.correr(1_000);
      m.sql.exec("UPDATE personas SET sesion_desde = ? WHERE persona = ?", m.ahora(), ANA);
      m.correr(1_000);
      m.red.ultimoLedger = mirar;
      return mirar();
    };
    expect((await m.permiso(m.abrir(), m.sesion)).estado).toBe(200);
    const nueva = await m.sesionDe(ANA);
    expect(await m.llamar(m.cuerpo(pedidoConPermiso(NAVEGADOR, 1, m.cuenta, m.datos(), 90n, m.red.ledger + 60)), nueva)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma", razon: "cortado" } });
  });

  it("de los permisos confirmados no quedan los viejos, y sin esa tabla el permiso anda hasta que se corten las sesiones", async () => {
    const m = await conAna();
    const anotados = () => m.sql.exec("SELECT cuenta, llave, creado FROM permisos_llave ORDER BY creado").toArray();
    expect((await m.permiso(m.abrir(), m.sesion)).estado).toBe(200);
    expect(anotados()).toEqual([{ cuenta: m.cuenta, llave: aBase64url(crudo(NAVEGADOR)), creado: T }]);
    m.correr(2 * 86_400_000 + 1);
    expect((await m.permiso(m.renovar(1, m.hasta + 30), await m.sesionDe(ANA))).estado).toBe(200);
    expect(anotados()).toHaveLength(1);
    m.sql.exec("DROP TABLE permisos_llave");
    expect((await m.permiso(m.renovar(1, m.hasta + 60), await m.sesionDe(ANA))).estado).toBe(200);
    const sellar = async (lista: string, nonce: bigint) => m.llamar(m.cuerpo(pedidoConPermiso(NAVEGADOR, 1, m.cuenta, m.datos({ huella: hash(new TextEncoder().encode(lista)) }), nonce, m.red.ledger + 60)), await m.sesionDe(ANA));
    expect(await sellar("uno", 90n)).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
    await m.libres();
    m.sql.exec("UPDATE personas SET sesion_desde = ? WHERE persona = ?", m.ahora(), ANA);
    // Sin poder mirarlo no se dice que confirmar otra vez alcanza.
    expect(await sellar("dos", 91n)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma", razon: "permiso" } });
  });

  it("con el tope de firmas que fallan lleno, el mismo pedido que falló por la sesión de otra persona sella con la suya", async () => {
    const m = await abierta();
    m.cupos.fijarAjuste("llave_sellar_grupo_hora", "1", T);
    m.cuentaDe(BETO_PASSKEY, BETO);
    const p = m.pedido();
    const deBeto = await m.sesionDe(BETO);
    expect(await m.mandar(p, deBeto)).toMatchObject({ estado: 400, cuerpo: { motivo: "firma", razon: "permiso" } });
    expect(await m.mandar(p, deBeto)).toMatchObject({ estado: 429, cuerpo: { motivo: "ip" } });
    expect(await m.mandar(p)).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
  });

  it("vencido, por vencer, de otra regla, de otra llave o que dura de más: se rechaza como firma, sin gastar nada", async () => {
    const m = await abierta();
    const rechazo = { estado: 400, cuerpo: { motivo: "firma", razon: "permiso" } };
    const otro = navegadorDePrueba("otro");
    expect(await m.mandar(m.pedido({ regla: 2 }))).toMatchObject(rechazo);
    expect(await m.mandar(m.pedido({ k: otro }))).toMatchObject(rechazo);
    for (const vence of [m.red.ledger - 1, m.red.ledger + 19, m.red.ledger + VIDA_DEL_PERMISO_LEDGERS + 61]) {
      m.conPermisos({ k: NAVEGADOR, vence });
      expect(await m.mandar(m.pedido()), String(vence)).toMatchObject(rechazo);
    }
    m.conPermisos({ k: NAVEGADOR, vence: m.hasta });
    expect(await m.mandar(m.pedido({ o: { firmaCon: otro } }))).toMatchObject({ cuerpo: { motivo: "firma", razon: "curva" } });
    expect(await m.mandar(m.pedido({ o: { verificador: StrKey.encodeContract(hash(new Uint8Array([1]))) } }))).toMatchObject({ cuerpo: { motivo: "firma", razon: "curva" } });
    expect(m.red.enviados).toEqual([]);
    expect(m.quedan(ANA)).toBe(5);
  });

  it("si el nodo todavía no ve la regla recién abierta, se mira una vez más antes de rechazar: la huella no vuelve por un atraso", async () => {
    const m = await abierta();
    const esperas: number[] = [];
    m.conPermisos();
    m.deps.esperar = async (ms) => {
      esperas.push(ms);
      m.conPermisos({ k: NAVEGADOR, vence: m.hasta });
    };
    expect(await m.mandar(m.pedido())).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
    expect(esperas[0]).toBe(OTRA_MIRADA_AL_PERMISO_MS);
  });

  it("con el permiso apagado, en el archivo o en caliente, esa firma se rechaza como cualquier otra que no es la huella, y la huella sigue", async () => {
    for (const apagar of ["archivo", "caliente"] as const) {
      const m = await montarSello({ permiso: apagar === "caliente" });
      if (apagar === "caliente") m.cupos.fijarAjuste("llave_permiso", "1", T);
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA, 5);
      const c = m.red.cuentas.get(cuenta);
      if (c) c.permisos = new Map([[1, { regla: 1, llave: crudo(NAVEGADOR), vence: m.red.ledger + 5_000 }]]);
      const sesion = (await emitirSesion(ANA, m.ahora(), m.contexto.claves.sesion)).sesion;
      const p = pedidoConPermiso(NAVEGADOR, 1, cuenta, m.datos(), 41n, m.red.ledger + 60);
      expect(await m.llamar(m.cuerpo(p), sesion), apagar).toMatchObject({ estado: 400, cuerpo: { motivo: "firma", razon: "forma" } });
      // Haber abierto un permiso no deja a la cuenta marcada como alterada: con la huella sella igual que siempre.
      expect(await m.llamar(m.cuerpo(m.pedido(ANA_PASSKEY, cuenta))), apagar).toMatchObject({ estado: 200, cuerpo: { estado: "enviado" } });
    }
  });

  it("un sello después de un permiso con la misma selladora no repite su secuencia aunque el RPC esté atrasado", async () => {
    const m = await conAna({ selladoras: [SELLADORA_2] });
    expect((await m.permiso(m.abrir(), m.sesion)).estado).toBe(200);
    // La red de mentira sigue diciendo la secuencia de antes, como un RPC atrasado.
    expect(await m.llamar(m.cuerpo(pedidoConPermiso(NAVEGADOR, 1, m.cuenta, m.datos(), 7n, m.red.ledger + 60)), m.sesion)).toMatchObject({ estado: 200 });
    const secuencias = m.red.enviados.map((s) => (TransactionBuilder.fromXDR(s, FILA.passphrase) as FeeBumpTransaction).innerTransaction.sequence);
    expect(secuencias).toEqual(["501", "502"]);
  });
});
