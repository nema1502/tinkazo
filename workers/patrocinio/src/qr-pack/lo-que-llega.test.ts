import { describe, expect, it } from "vitest";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { usuarioDe } from "./cuenta";
import { ADONDE, correoDeFaltaUnToque } from "./correo-falta-un-toque";
import { CUENTA_COBRO, ENV_PACKS, IP, MIN, type Montaje, cuerpoDe, montarPacks, personaDe, sesionDe } from "./montaje-prueba";
import { ProveedorQr } from "./proveedor";

/** Ni de más ni de menos: unos centavos sueltos, lo que se da o se devuelve a mano, la cuenta que nadie miró en meses y el QR que no sale. */

const DIA = 24 * 60 * MIN;
const DIEZ = 4_159_730;
const AJENA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const ANA = personaDe("ana");
const caja = (m: Montaje) => Number(m.red.saldo(CAJA));
const con = (forma: "antes" | "despues", env = {}) => {
  const m = montarPacks({ PACKS_QR_FIRMA: forma, ...env });
  m.persona("ana");
  return m;
};
const firma = (m: Montaje, p: PorFirmar, aparato = 0) => m.firmar("ana", m.huella("ana", p, aparato));
const confirmar = async (m: Montaje) => {
  const t = cuerpoDe(await m.ver("ana"));
  expect(t.estado).toBe("toque");
  return firma(m, t as unknown as PorFirmar);
};
/** Una compra de punta a punta. */
const entera = async (m: Montaje, producto = "eventos10") => {
  await m.comprar("ana", producto);
  m.pagar();
  await m.pasan(MIN);
  if (cuerpoDe(await m.ver("ana")).estado === "toque") await confirmar(m);
  await m.pasan(MIN);
};
const prepararCon = (m: Montaje, producto: string, aca: unknown) => m.esta.venta.atender({ accion: "preparar", token: sesionDe("ana"), ip: IP, producto, con: undefined, para: undefined, correo: undefined, aca });
const perder = (m: Montaje, cual = 0) => m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida' WHERE credencial = ?", m.misHuellas("ana")[cual]);
/** Como si nadie hubiera mirado esa cuenta en mucho tiempo. */
const atrasar = (m: Montaje, quien: string, bloques: number) => {
  const { libro } = m.esta.venta;
  libro.cambiarCuenta(personaDe(quien), { leido: (libro.cuenta(personaDe(quien))?.leido ?? 0) - bloques });
};

describe("unos centavos que manda cualquiera", () => {
  it.each(["antes", "despues"] as const)("no dan por terminada una compra pagada, con la huella %s", async (forma) => {
    const m = con(forma);
    const { orden } = await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(MIN);
    m.red.entrar(m.suCuenta("ana"), 1);
    await m.pasan(3 * MIN);
    expect(cuerpoDe(await m.ver("ana", orden)).estado).toBe("visto");
    expect((await m.lista()).cuerpo.pagadosSinRecibir).toHaveLength(1);
    await m.pasan(3 * 60 * MIN);
    // En antes se adelanta igual. En después la ve una persona.
    expect([m.tiene("ana"), m.compra(orden)?.motivo]).toEqual(forma === "antes" ? [10, null] : [0, "demorada"]);
    m.red.entrar(m.suCuenta("ana"), DIEZ);
    await m.pasan(65 * MIN);
    if (forma === "despues") await confirmar(m);
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, DIEZ]);
  });

  it("ni ocupan el lugar de lo que falta cobrar de un pack dado por adelantado", async () => {
    const m = con("antes");
    await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(15 * MIN);
    m.red.entrar(m.suCuenta("ana"), 1);
    await m.pasan(15 * MIN);
    m.red.entrar(m.suCuenta("ana"), DIEZ);
    await m.pasan(65 * MIN);
    expect([m.tiene("ana"), caja(m), m.esta.venta.libro.adelantadas()]).toEqual([10, DIEZ, []]);
  });

  it("si el proveedor dice que mandó justo eso, es lo que llegó de esa compra, por poco que sea", async () => {
    const m = con("antes");
    const { orden } = await m.comprar("ana");
    m.proveedor.completar(undefined, "0.300000");
    m.red.entrar(m.suCuenta("ana"), 300_000);
    await m.pasan(2 * MIN);
    expect(cuerpoDe(await m.ver("ana", orden))).toMatchObject({ estado: "menos", usd: "0.3" });
  });
});

describe("lo que se resuelve a mano", () => {
  const demorada = async (forma: "antes" | "despues") => {
    const m = con(forma);
    m.esta.venta.frenos.adelantosPorDia = 0;
    const { orden } = await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(3 * 60 * MIN);
    expect(m.compra(orden)).toMatchObject({ estado: "mirando", motivo: "demorada" });
    return { m, orden };
  };

  it.each(["antes", "despues"] as const)("dar una con los dólares en camino la entrega, y cuando llegan se cobra, con la huella %s", async (forma) => {
    const { m, orden } = await demorada(forma);
    expect((await m.admin("dar", { orden, ref: "caso-1" })).cuerpo).toEqual({ ok: true, repetido: false, porCobrar: true });
    expect((await m.admin("dar", { orden, ref: "caso-1" })).cuerpo).toMatchObject({ ok: true, repetido: true });
    expect([m.tiene("ana"), m.esta.venta.libro.entregadoAMano()]).toEqual([10, 4_490_000]);
    expect((await m.admin("devolver", { orden, ref: "caso-1" })).cuerpo.motivo).toBe("ya-dio");
    m.red.entrar(m.suCuenta("ana"), DIEZ);
    await m.pasan(65 * MIN);
    if (forma === "despues") {
      // Esa plata ya tiene destino: no se manda a otro lado, y falta su toque.
      expect((await m.sacar("ana", AJENA)).cuerpo.motivo).toBe("nada");
      await confirmar(m);
    }
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m), m.esta.venta.libro.entregadoAMano()]).toEqual([10, DIEZ, 0]);
  });

  it("una que ya dio su pack no se devuelve. Darla la cierra, sin dar otro", async () => {
    const m = con("antes");
    const { orden } = await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(15 * MIN);
    expect(m.tiene("ana")).toBe(10);
    m.esta.venta.mirarlaAMano(orden, "cobro-raro");
    expect(await m.admin("devolver", { orden, ref: "caso-2" })).toMatchObject({ estado: 409, cuerpo: { motivo: "ya-dio" } });
    expect((await m.admin("dar", { orden, ref: "caso-2" })).estado).toBe(200);
    expect(m.tiene("ana")).toBe(10);
  });

  it("devolver una con los dólares en camino lo dice: si llegan, quedan en su cuenta", async () => {
    const { m, orden } = await demorada("despues");
    expect((await m.admin("devolver", { orden, ref: "caso-3" })).cuerpo).toMatchObject({ ok: true, enCamino: true });
  });

  it.each(["el adelanto", "el botón"])("%s no da una que el proveedor devolvió mientras se leía la red", async (cual) => {
    const m = con(cual === "el botón" ? "despues" : "antes", { PACKS_QR_ENTREGA_MANO: "50" });
    const { orden } = await m.comprar("ana");
    const o = m.proveedor.ultima();
    m.proveedor.completar();
    await m.pasan(9 * MIN);
    m.mover(2 * MIN);
    const { venta } = m.esta;
    const leer = venta.red.entradas.bind(venta.red);
    venta.red.entradas = async (...a) => {
      const r = await leer(...a);
      if (o.state !== "refunded") {
        m.proveedor.devolver(o);
        await m.ruta(await m.proveedor.aviso(o));
      }
      return r;
    };
    if (cual === "el botón") await m.entregarPagados();
    else await (venta as unknown as { adelantar: () => Promise<void> }).adelantar();
    expect([m.tiene("ana"), m.compra(orden)?.motivo]).toEqual([0, "devuelta"]);
  });
});

describe("una cuenta que nadie miró en mucho tiempo", () => {
  /** Servidores que dejan leer de a pocos bloques, como algunos de verdad. */
  const deAPoco = (m: Montaje) =>
    m.red.romper(4, {
      cambia: (metodo, p, x) => {
        const f = p[0] as { fromBlock?: string; toBlock?: string };
        if (metodo === "eth_getLogs" && Number(f.toBlock) - Number(f.fromBlock) >= 100) throw new Error("block range too large");
        return x;
      },
    });

  it("vuelve a comprar a los meses: su pago se ve en el acto", async () => {
    const m = con("antes");
    await entera(m, "eventos4");
    await m.pasan(9 * DIA);
    m.mover(60 * DIA);
    deAPoco(m);
    await m.comprar("ana");
    m.pagar();
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([14, 1_830_281 + DIEZ]);
  });

  it("no atrasa a los demás que se miran con ella, y se pone al día sola en unas vueltas", async () => {
    const m = con("antes");
    m.persona("beto");
    for (const g of ["ana", "beto"]) await m.comprar(g);
    atrasar(m, "ana", 1_000_000);
    for (const o of m.proveedor.ordenes.values()) m.pagar(o);
    await m.esta.venta.mirarCuentas([ANA, personaDe("beto")]);
    const llego = (g: string) => m.esta.venta.libro.comprasDe(personaDe(g))[0]?.llego;
    expect([llego("ana"), llego("beto")]).toEqual([null, DIEZ]);
    await m.pasan(MIN);
    expect([m.tiene("ana"), m.tiene("beto")]).toEqual([10, 10]);
  });

  it("no se cambia sola por otra hasta saber que no le quedó plata adentro", async () => {
    const m = con("antes");
    m.persona("ana", "compu");
    await entera(m, "eventos4");
    await m.pasan(9 * DIA);
    const vieja = m.suCuenta("ana");
    atrasar(m, "ana", 2_000_000);
    m.reiniciar();
    m.red.entrar(vieja, 1_000_000);
    perder(m);
    expect(await m.preparar("ana")).toEqual({ estado: 503, cuerpo: { motivo: "red" } });
    expect(m.suCuenta("ana")).toBe(vieja);
    // Cada intento sigue desde donde quedó el anterior.
    for (let i = 0; i < 5 && (await m.preparar("ana")).cuerpo.motivo === "red"; i++) m.mover(5_000);
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("aparato-perdido");
    expect(m.suCuenta("ana")).toBe(vieja);
  });
});

describe("en un aparato que no tiene ninguna huella suya", () => {
  it("la segunda compra pide una antes del QR. En el que la tiene, no", async () => {
    const m = con("despues");
    await entera(m, "eventos4");
    const ordenes = m.proveedor.ordenes.size;
    const p = cuerpoDe(await prepararCon(m, "eventos10", []));
    expect([p.estado, p.que, m.proveedor.ordenes.size]).toEqual(["firmar", "constancia", ordenes]);
    expect(cuerpoDe(await firma(m, p as unknown as PorFirmar)).estado).toBe("esperando");
    const otro = con("despues");
    await entera(otro, "eventos4");
    expect(cuerpoDe(await prepararCon(otro, "eventos10", otro.misHuellas("ana"))).estado).toBe("esperando");
  });
});

describe("el proveedor no quiere la cuenta", () => {
  it("si ya tiene otra para esa persona: se dice que no hubo QR ni pago, y repetirlo no suma compras para mirar", async () => {
    const m = con("despues");
    m.proveedor.enlazadas.set(await usuarioDe(ENV_PACKS.PACKS_QR_NOMBRE, ANA), AJENA);
    const una = cuerpoDe(await m.preparar("ana"));
    expect(una).toMatchObject({ estado: "mirando", sinPago: true });
    expect(cuerpoDe(await m.preparar("ana")).orden).toBe(una.orden);
    expect(m.esta.venta.libro.porResolver()).toHaveLength(1);
  });

  it("la que sí se pagó no lo dice", async () => {
    const m = con("despues");
    const { orden } = await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(3 * 60 * MIN);
    expect(await m.ver("ana", orden)).toMatchObject({ cuerpo: { estado: "mirando", sinPago: false } });
  });

  it("una respuesta con otra forma no es un no: no deja nada para mirar", async () => {
    const pub = `0x${"11".repeat(64)}`;
    const { cuentaDe } = await import("../../../../src/cuenta-para-pagar/direccion");
    const suya = cuentaDe([pub]);
    const con200 = (content: unknown) => new ProveedorQr({ secreto: "x".repeat(20), cobro: CUENTA_COBRO, reloj: () => 0, fetch: async () => new Response(JSON.stringify({ code: "SDK_RAMPS_CUSTOMER_WALLET_LINKED", content })) }).enlazar("prueba_x", suya, [pub]);
    expect(await con200({ chain: "POLYGON", address: suya, mode: "LINKED" })).toMatchObject({ ok: false, motivo: "no-se-sabe" });
    expect(await con200({ chain: "POLYGON", address: suya, mode: "EXTERNAL" })).toEqual({ ok: true });
    // Otra cuenta escrita con todas las letras sí lo es.
    expect(await con200({ chain: "POLYGON", address: AJENA, mode: "EXTERNAL" })).toMatchObject({ ok: false, codigo: "OTRA_CUENTA" });
  });
});

describe("el QR que no sale", () => {
  it("con otro QR vencido en la misma compra, tampoco queda esperando para siempre", async () => {
    for (const vuelve of [true, false]) {
      const m = con("antes");
      const { orden } = await m.comprar("ana");
      await m.pasan(20 * MIN);
      m.proveedor.falla = { crear: "corte" };
      expect(cuerpoDe(await m.preparar("ana")).estado).toBe("preparando");
      m.mover(3 * MIN);
      // El precio venció, y pedir otro no contesta.
      m.proveedor.falla = { precio: 503 };
      await m.esta.venta.vuelta();
      expect(cuerpoDe(await m.ver("ana", orden)).estado).toBe("preparando");
      if (vuelve) m.proveedor.falla = {};
      await m.pasan(12 * MIN);
      expect(m.compra(orden)?.estado).toBe(vuelve ? "esperando" : "vencida");
    }
  });

  it("y nadie espera más de media hora, pase lo que pase", async () => {
    const m = con("antes");
    const { orden } = await m.comprar("ana");
    await m.pasan(20 * MIN);
    m.proveedor.falla = { leer: 503 };
    m.esta.venta.libro.cambiarCompra(orden, { estado: "pidiendo", pedida: m.hora(), proxima: m.hora() + 10 * DIA });
    m.mover(31 * MIN);
    await m.esta.venta.vuelta();
    expect(m.compra(orden)?.estado).toBe("vencida");
  });
});

describe("el aparato se pierde con la compra a medias", () => {
  it("esperando su turno: no sale ningún QR hacia una cuenta que nadie abre", async () => {
    const m = con("despues");
    await entera(m, "eventos4");
    m.proveedor.falla = { crear: 429 };
    const { orden } = await m.comprar("ana");
    const ordenes = m.proveedor.ordenes.size;
    perder(m);
    m.proveedor.falla = {};
    await m.pasan(5 * MIN);
    expect([m.proveedor.ordenes.size, cuerpoDe(await m.ver("ana", orden)).estado]).toEqual([ordenes, "vencida"]);
  });

  it("con el QR a la vista: no se muestra más, y al pedirlo se le dice qué aparato falta. Si ya lo pagó, se sigue mirando", async () => {
    const m = con("despues");
    await entera(m, "eventos4");
    const { orden } = await m.comprar("ana");
    perder(m);
    expect(cuerpoDe(await m.ver("ana", orden))).toMatchObject({ estado: "esperando", qr: null });
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("sin-huella");
    m.persona("ana");
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("otro-aparato");
    m.pagar();
    await m.pasan(MIN);
    expect(m.compra(orden)?.estado).toBe("toque");
  });

  it("con el pago ya autorizado no hace falta la huella: el QR sigue, y el pack llega", async () => {
    const m = con("antes");
    await m.comprar("ana");
    perder(m);
    expect(cuerpoDe(await m.ver("ana")).qr).not.toBeNull();
    m.pagar();
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });
});

it("en el piloto, el correo de Falta un toque lleva la marca: sin ella la página no muestra la compra", () => {
  expect(correoDeFaltaUnToque(false).texto).toContain(ADONDE);
  for (const parte of [correoDeFaltaUnToque(true).texto, correoDeFaltaUnToque(true).html]) {
    const enlaces = (parte.match(/https:[^\s"]+/g) ?? []).map((x) => new URL(x.replace(/&amp;/g, "&"))).filter((u) => u.searchParams.has("sumar"));
    expect(enlaces.length).toBeGreaterThan(0);
    for (const u of enlaces) expect([u.searchParams.get("piloto"), u.hash]).toEqual(["packs", "#sortear"]);
  }
});
