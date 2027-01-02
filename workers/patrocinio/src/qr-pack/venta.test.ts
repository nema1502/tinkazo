import { describe, expect, it, vi } from "vitest";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { MIN, type Montaje, SEG, cuerpoDe, montarPacks, personaDe } from "./montaje-prueba";

/** La compra con el QR del banco, a nombre de quien compra: con un proveedor y una red de mentira, y huellas que se comprueban de verdad. */

const DIA = 24 * 60 * MIN;
const caja = (m: Montaje) => Number(m.red.saldo(CAJA));
const porFirmar = async (m: Montaje, nombre: string, producto = "eventos10", mas = {}) => (await m.preparar(nombre, producto, mas)).cuerpo as unknown as PorFirmar;
const con = (forma: "antes" | "despues", o: Parameters<typeof montarPacks>[1] = {}, env = {}) => {
  const m = montarPacks({ PACKS_QR_FIRMA: forma, ...env }, o);
  m.persona("ana");
  return m;
};
/** En `despues`, la huella que falta cuando llegó la plata. */
const confirmar = async (m: Montaje, nombre: string) => {
  const t = cuerpoDe(await m.ver(nombre));
  expect(t.estado).toBe("toque");
  return cuerpoDe(await m.firmar(nombre, m.huella(nombre, t as unknown as PorFirmar)));
};

describe("una compra de punta a punta", () => {
  it("con la huella antes: el pack llega solo, la cuenta queda en cero y la caja con el monto exacto", async () => {
    const m = con("antes");
    const p = await porFirmar(m, "ana");
    expect(p).toMatchObject({ estado: "firmar", que: "pago", producto: "eventos10", bs: "50", monto: 4_159_730, destino: CAJA, conSaldo: false });
    // Nadie ve un QR antes de poner su huella.
    expect(m.proveedor.cuantos("crear")).toBe(0);
    const c = cuerpoDe(await m.firmar("ana", m.huella("ana", p)));
    expect(c).toMatchObject({ estado: "esperando", orden: p.orden, falta: false });
    expect(c.qr).toMatch(/^data:image\/png;base64,/);
    m.pagar();
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
    expect([Number(m.red.saldo(p.cuenta)), caja(m)]).toEqual([0, 4_159_730]);
    expect(cuerpoDe(await m.ver("ana", p.orden))).toMatchObject({ estado: "listo", eventos: 10, sorteos: 40 });
  });

  it("con la huella después: la primera vez deja la constancia, y al llegar la plata falta un toque", async () => {
    const m = con("despues");
    const p = await porFirmar(m, "ana");
    expect(p).toMatchObject({ estado: "firmar", que: "constancia", monto: 0 });
    const c = cuerpoDe(await m.firmar("ana", m.huella("ana", p)));
    expect(c).toMatchObject({ estado: "esperando", falta: true });
    m.pagar();
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([0, 0]);
    expect(await confirmar(m, "ana")).toMatchObject({ estado: "visto" });
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m), Number(m.red.saldo(p.cuenta))]).toEqual([10, 4_159_730, 0]);
    // La segunda vez el QR sale sin huella.
    expect(cuerpoDe(await m.preparar("ana", "eventos4"))).toMatchObject({ estado: "esperando", falta: true });
  });

  it("la entrega espera a que el cobro quede firme en dos servidores", async () => {
    const m = con("antes");
    await m.comprar("ana");
    m.red.firmeza = 30;
    m.pagar();
    await m.pasan(30 * SEG);
    expect(caja(m)).toBe(4_159_730);
    expect(m.tiene("ana")).toBe(0);
    expect(cuerpoDe(await m.ver("ana"))).toMatchObject({ estado: "visto" });
    await m.pasan(2 * MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("cada persona tiene un solo usuario y una sola cuenta en el proveedor, y nunca una nuestra", async () => {
    const m = con("antes");
    m.persona("beto");
    for (const producto of ["eventos10", "eventos4"]) {
      for (const quien of ["ana", "beto"]) {
        await m.comprar(quien, producto);
        m.pagar();
      }
      await m.pasan(2 * MIN);
    }
    expect([m.tiene("ana"), m.tiene("beto")]).toEqual([14, 14]);
    expect(m.proveedor.cuantos("enlazar")).toBe(2);
    expect([...m.proveedor.enlazadas].map(([u, c]) => [/^prueba_[0-9a-f]{32}$/.test(u), c.toLowerCase()])).toEqual([[true, m.suCuenta("ana")], [true, m.suCuenta("beto")]]);
  });
});

describe("volver, tarde o dos veces", () => {
  it("después, con la página cerrada: a los dos minutos sale un solo correo, y al volver dice que falta un toque", async () => {
    const m = con("despues");
    await m.comprar("ana", "eventos10", { correo: "Ana@example.org" });
    m.pagar();
    await m.pasan(MIN);
    expect(m.cartas).toEqual([]);
    await m.pasan(3 * 60 * MIN);
    expect(m.cartas.map((x) => x.a)).toEqual(["Ana@example.org"]);
    expect(m.cartas[0]?.c.texto).toContain("https://tinkazo.app/?sumar=1#sortear");
    await confirmar(m, "ana");
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
    // El correo no queda guardado cuando la compra terminó.
    expect(m.sql.exec("SELECT correo FROM qr_compras").toArray()).toEqual([{ correo: null }]);
  });

  it("un correo que no es el suyo no se guarda", async () => {
    const m = con("despues");
    await m.comprar("ana", "eventos10", { correo: "otra@example.org" });
    expect(m.sql.exec("SELECT correo FROM qr_compras").toArray()).toEqual([{ correo: null }]);
  });

  it("el QR que vence sigue la misma compra con su mismo número, y sin otra huella si el precio es el mismo", async () => {
    const m = con("antes");
    const una = await m.comprar("ana");
    await m.pasan(17 * MIN);
    expect(cuerpoDe(await m.ver("ana", una.orden)).estado).toBe("vencida");
    const otra = cuerpoDe(await m.preparar("ana"));
    expect(otra).toMatchObject({ estado: "esperando", orden: una.orden });
    expect(m.proveedor.cuantos("crear")).toBe(2);
    m.pagar();
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it.each(["antes", "despues"] as const)("%s: pagar el QR viejo y el nuevo da un pack, y lo otro queda en su cuenta", async (forma) => {
    const m = con(forma);
    await m.comprar("ana");
    const vieja = m.proveedor.ultima();
    await m.pasan(17 * MIN);
    await m.comprar("ana");
    m.pagar();
    m.pagar(vieja);
    await m.pasan(MIN);
    if (forma === "despues") await confirmar(m, "ana");
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, 4_159_730]);
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ hay: true, saldo: 4_159_730, usd: "4.15", alcanza: ["eventos10", "eventos4"] });
  });

  it("pagar a los seis días: el pack llega", async () => {
    const m = con("antes");
    await m.comprar("ana");
    const suya = m.proveedor.ultima();
    await m.pasan(6 * DIA);
    m.pagar(suya);
    await m.pasan(2 * 60 * MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("dos pestañas piden a la vez el mismo pack: una sola compra y un solo número", async () => {
    const m = con("antes");
    const [a, b] = await Promise.all([porFirmar(m, "ana"), porFirmar(m, "ana")]);
    expect([a.orden, a.numero, a.hasta]).toEqual([b.orden, b.numero, b.hasta]);
    const [x, y] = await Promise.all([m.firmar("ana", m.huella("ana", a)), m.firmar("ana", m.huella("ana", b))]);
    expect([cuerpoDe(x).estado, cuerpoDe(y).estado]).toEqual(["esperando", "esperando"]);
    expect(m.proveedor.cuantos("crear")).toBe(1);
    m.pagar();
    await m.pasan(MIN);
    expect([m.tiene("ana"), m.red.cuantas("eth_sendRawTransaction") > 0]).toEqual([10, true]);
  });
});

describe("lo que entra dice qué se compró", () => {
  it("dos packs distintos pagados entre dos miradas: dos entradas, dos cobros, dos packs", async () => {
    const m = con("antes");
    await m.comprar("ana", "eventos10");
    const diez = m.proveedor.ultima();
    await m.comprar("ana", "eventos4");
    m.pagar(diez);
    m.pagar();
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([14, 4_159_730 + 1_830_281]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM qr_entradas").toArray()).toEqual([{ n: 2 }]);
  });

  it("un centavo menos pide el toque por lo que llegó, y con ese toque se cobra", async () => {
    const m = con("antes");
    const c = await m.comprar("ana");
    m.pagar(undefined, 4_149_730);
    await m.pasan(MIN);
    expect(cuerpoDe(await m.ver("ana", c.orden))).toMatchObject({ estado: "toque", que: "pago", monto: 4_149_730 });
    await confirmar(m, "ana");
    await m.pasan(MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, 4_149_730]);
  });

  it("la mitad no alcanza: queda en su cuenta y se le dice", async () => {
    const m = con("antes");
    const c = await m.comprar("ana");
    m.pagar(undefined, 2_000_000);
    await m.pasan(MIN);
    expect(cuerpoDe(await m.ver("ana", c.orden))).toMatchObject({ estado: "menos", usd: "2" });
    expect([m.tiene("ana"), caja(m)]).toEqual([0, 0]);
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ hay: true, alcanza: ["eventos4"] });
  });

  it("de más: el pack, y lo demás queda en su cuenta", async () => {
    const m = con("antes");
    await m.comprar("ana");
    m.pagar(undefined, 6_000_000);
    await m.pasan(3 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, 4_159_730]);
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ saldo: 1_840_270 });
  });

  it("lo que llega de otro lado sin ninguna compra es saldo suyo, y alcanza para un pack sin QR", async () => {
    const m = con("antes");
    await m.comprar("ana", "eventos4");
    m.pagar();
    await m.pasan(MIN);
    m.red.entrar(m.suCuenta("ana"), 5_000_000);
    await m.pasan(10 * MIN);
    expect(m.tiene("ana")).toBe(4);
    const p = await porFirmar(m, "ana", "eventos10", { con: "saldo" });
    expect(p).toMatchObject({ estado: "firmar", que: "pago", conSaldo: true, monto: 4_490_000 });
    expect(cuerpoDe(await m.firmar("ana", m.huella("ana", p)))).toMatchObject({ estado: "visto" });
    await m.pasan(MIN);
    expect([m.tiene("ana"), m.proveedor.cuantos("crear")]).toEqual([14, 1]);
    expect((await m.cuenta("ana")).cuerpo).toMatchObject({ saldo: 510_000 });
  });

  it("dos productos que valen lo mismo: se entrega el que el proveedor dice que se pagó", async () => {
    const m = con("antes", {}, { PACKS_QR_PRECIOS: "eventos10:50:4.00,eventos25:50:4.00" });
    await m.comprar("ana", "eventos25");
    const veinticinco = m.proveedor.ultima();
    m.proveedor.sinCancelar = false;
    await m.comprar("ana", "eventos10");
    m.pagar(veinticinco);
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([25, 4_159_730]);
  });

  it("y si en un minuto no lo dice, la del QR más nuevo", async () => {
    const m = con("antes", {}, { PACKS_QR_PRECIOS: "eventos10:50:4.00,eventos25:50:4.00" });
    await m.comprar("ana", "eventos25");
    await m.comprar("ana", "eventos10");
    m.proveedor.falla = { leer: 503 };
    m.red.entrar(m.suCuenta("ana"), 4_159_730);
    await m.pasan(50 * SEG);
    expect(m.tiene("ana")).toBe(0);
    await m.pasan(2 * MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("se entrega lo que el pack traía el día que se ofreció, aunque después salga de la venta o cambie", async () => {
    const m = con("antes");
    const c = await m.comprar("ana");
    m.cfg.packs.splice(0, m.cfg.packs.length, { id: "eventos10", usdc: "9", monto: 90_000_000, sorteos: 10, dias: 0, tope: 11 } as never);
    m.reiniciar({ PACKS_QR_PRECIOS: "eventos10:99:8.00" });
    m.pagar();
    await m.pasan(MIN);
    expect(cuerpoDe(await m.ver("ana", c.orden))).toMatchObject({ estado: "listo", eventos: 10, sorteos: 40 });
  });
});

describe("nadie recibe sin pagar", () => {
  it("después, sin confirmar y mandándose la plata: no hay pack, tampoco a los diez minutos, y por siete días no sale otro QR", async () => {
    const m = con("despues");
    const c = await m.comprar("ana");
    m.pagar();
    await m.pasan(MIN);
    const destino = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
    const s = await m.sacar("ana", destino);
    expect(s.cuerpo).toMatchObject({ que: "salida", destino, monto: 4_159_730 });
    expect((await m.sacarFirmar("ana", { ...m.huella("ana", s.cuerpo as unknown as PorFirmar), id: s.cuerpo.orden })).estado).toBe(200);
    await m.pasan(30 * MIN);
    expect([m.tiene("ana"), caja(m), Number(m.red.saldo(destino))]).toEqual([0, 0, 4_159_730]);
    expect(cuerpoDe(await m.ver("ana", c.orden)).estado).toBe("ninguna");
    const no = await m.preparar("ana");
    expect([no.estado, no.cuerpo.motivo]).toEqual([409, "mandado"]);
    await m.pasan(7 * DIA);
    expect((await m.preparar("ana")).estado).toBe(200);
  });

  it("antes, vaciando la cuenta entre dos miradas: la entrada se ve en los avisos, y no hay adelanto ni pack", async () => {
    const m = con("antes");
    await m.comprar("ana");
    m.proveedor.completar();
    m.red.entrar(m.suCuenta("ana"), 4_159_730);
    m.red.vaciar(m.suCuenta("ana"));
    await m.pasan(60 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([0, 0]);
    expect(m.sql.exec("SELECT resuelto FROM qr_compras").toArray()).toEqual([{ resuelto: "mandada" }]);
    expect((await m.preparar("ana")).cuerpo.motivo).toBe("mandado");
  });

  it("antes, pagado y sin dólares en la red: se adelanta a los diez minutos, y cuando llegan se cobra sin dar otro", async () => {
    const m = con("antes");
    await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(9 * MIN);
    expect(m.tiene("ana")).toBe(0);
    await m.pasan(3 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([10, 0]);
    m.red.entrar(m.suCuenta("ana"), 4_159_730);
    await m.pasan(60 * MIN);
    expect([m.tiene("ana"), caja(m), m.esta.venta.libro.adelantadas().length]).toEqual([10, 4_159_730, 0]);
  });

  it.each([
    ["en después, que no hay pago firmado", "despues", (_m: Montaje) => {}],
    ["si el proveedor la devolvió", "antes", (m: Montaje) => m.proveedor.devolver()],
    ["sin dos servidores que lo digan", "antes", (m: Montaje) => m.red.romper(3, "mudo")],
  ] as const)("no hay adelanto %s", async (_que, forma, romper) => {
    const m = con(forma);
    await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(5 * MIN);
    romper(m);
    await m.pasan(60 * MIN);
    expect(m.tiene("ana")).toBe(0);
  });

  it("el adelanto tiene sus topes: uno sin cobrar por persona y cinco por día entre todos", async () => {
    const m = con("antes", {}, { PACKS_QR_PERSONA_SEMANA: "500" });
    const gente = ["ana", "b1", "b2", "b3", "b4", "b5", "b6"];
    for (const g of gente.slice(1)) m.persona(g);
    for (const g of gente) {
      await m.comprar(g, "eventos4");
      m.proveedor.completar();
    }
    await m.pasan(20 * MIN);
    expect(gente.map((g) => m.tiene(g)).filter((n) => n === 4)).toHaveLength(5);
  });

  it("con un adelanto sin cobrar no hay otro para la misma persona, y el pack caro nunca se adelanta", async () => {
    const m = con("antes");
    await m.comprar("ana", "eventos4");
    m.proveedor.completar();
    await m.pasan(20 * MIN);
    await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(40 * MIN);
    expect(m.tiene("ana")).toBe(4);
    m.persona("nora");
    await m.comprar("nora", "eventos60");
    m.proveedor.completar();
    await m.pasan(40 * MIN);
    expect(m.tiene("nora")).toBe(0);
  });

  it("un servidor que dice que entró y los demás no: no se entrega", async () => {
    const m = con("antes");
    await m.comprar("ana");
    const otro = montarPacks();
    const falso = { address: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", `0x${"0".repeat(63)}1`, `0x${m.suCuenta("ana").slice(2).padStart(64, "0")}`], data: `0x${(4_159_730).toString(16).padStart(64, "0")}`, blockNumber: `0x${m.red.bloque().toString(16)}`, transactionHash: `0x${"9".repeat(64)}`, logIndex: "0x0" };
    m.red.romper(1, { cambia: (metodo, _p, r) => (metodo === "eth_getLogs" ? [falso] : metodo === "eth_call" ? undefined : r) });
    await m.pasan(20 * MIN);
    expect([m.tiene("ana"), m.sql.exec("SELECT COUNT(*) AS n FROM qr_entradas").toArray(), otro.tiene("ana")]).toEqual([0, [{ n: 0 }], 0]);
  });

  it("con una compra en toque, pedir otro pack lleva a terminar esa, y no sale otro QR", async () => {
    const m = con("despues");
    const c = await m.comprar("ana");
    m.pagar();
    await m.pasan(MIN);
    expect(cuerpoDe(await m.preparar("ana", "eventos4"))).toMatchObject({ estado: "toque", orden: c.orden, producto: "eventos10" });
    expect(m.proveedor.cuantos("crear")).toBe(1);
  });

  it("la primera compra con la huella después tiene su tope: lo caro se ofrece desde la segunda", async () => {
    const m = con("despues");
    expect((await m.preparar("ana", "eventos60")).cuerpo.motivo).toBe("producto");
    await m.comprar("ana", "eventos4");
    m.pagar();
    await m.pasan(MIN);
    await confirmar(m, "ana");
    await m.pasan(MIN);
    expect(cuerpoDe(await m.preparar("ana", "eventos60")).estado).toBe("esperando");
  });

  it("comprar el mismo producto con una adelantada abierta es una compra nueva, con otro número: dos pagos, dos packs", async () => {
    const m = con("antes");
    const una = await m.comprar("ana");
    m.proveedor.completar();
    await m.pasan(15 * MIN);
    const primera = m.proveedor.ultima();
    const otra = await m.comprar("ana");
    expect(otra.orden).not.toBe(una.orden);
    expect(m.compra(otra.orden)?.numero).not.toBe(m.compra(una.orden)?.numero);
    m.pagar();
    m.red.entrar(m.suCuenta("ana"), 4_159_730);
    expect(primera.state).toBe("completed");
    await m.pasan(5 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([20, 2 * 4_159_730]);
  });

  it("y con una en mirando, también", async () => {
    const m = con("antes");
    const una = await m.comprar("ana");
    m.proveedor.cambiar(m.proveedor.ultima(), { status: "HELD" });
    await m.pasan(MIN);
    expect(cuerpoDe(await m.ver("ana", una.orden)).estado).toBe("mirando");
    const otra = await m.comprar("ana");
    expect(otra.orden).not.toBe(una.orden);
    m.pagar();
    m.red.entrar(m.suCuenta("ana"), 4_159_730);
    await m.pasan(5 * MIN);
    expect(m.tiene("ana")).toBe(20);
  });
});

describe("la huella", () => {
  it("la de otra persona, o sobre otro monto, no sirve: no hay QR", async () => {
    const m = con("antes");
    m.persona("beto");
    const p = await porFirmar(m, "ana");
    const ajena = { ...m.huella("beto", p), credencial: m.huella("ana", p).credencial };
    expect((await m.firmar("ana", ajena)).estado).toBe(422);
    expect((await m.firmar("ana", m.huella("ana", { ...p, destino: "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed" }))).estado).toBe(422);
    expect((await m.firmar("ana", { ...m.huella("ana", { ...p, monto: 1 }), monto: 1 })).cuerpo.motivo).toBe("otra-vez");
    expect((await m.firmar("beto", m.huella("beto", p))).estado).toBe(404);
    expect(m.proveedor.cuantos("crear")).toBe(0);
  });

  it("la que se puso en otro sitio no sirve, aunque la red la acepte", async () => {
    const m = con("antes");
    const p = await porFirmar(m, "ana");
    const a = m.aparatosDe("ana")[0];
    const de = a?.firmar.bind(a);
    if (a && de) Object.assign(a, { firmar: (o: object) => de({ ...o, origen: "https://otro.example.org" } as never) });
    const puesta = m.huella("ana", p);
    expect(atob(puesta.clientDataJSON.replace(/-/g, "+").replace(/_/g, "/"))).toContain("otro.example.org");
    expect((await m.firmar("ana", puesta)).estado).toBe(422);
    expect(m.proveedor.ordenes.size).toBe(0);
  });

  it("un servidor que dice que vale y otro que no: no hay QR", async () => {
    const m = con("antes");
    const p = await porFirmar(m, "ana");
    // El segundo resultado es lo que contesta la cuenta: se le cambia el sí.
    m.red.romper(1, { cambia: (metodo, _p, r) => (metodo === "eth_call" && typeof r === "string" ? r.replace("1626ba7e", "ffffffff") : r) });
    expect((await m.firmar("ana", m.huella("ana", p))).estado).toBe(422);
    expect(m.proveedor.cuantos("crear")).toBe(0);
  });

  it("sin dos servidores que contesten no se sabe, y con lo mismo se reintenta", async () => {
    const m = con("antes");
    const p = await porFirmar(m, "ana");
    const f = m.huella("ana", p);
    m.red.romper(3, "mudo");
    expect((await m.firmar("ana", f)).cuerpo).toEqual({ motivo: "red" });
    m.red.arreglar();
    expect(cuerpoDe(await m.firmar("ana", f)).estado).toBe("esperando");
  });

  it("con la cuenta de dos aparatos sirve cualquiera de los dos", async () => {
    const m = con("antes");
    m.persona("ana", "compu");
    const p = await porFirmar(m, "ana");
    expect(p.duenos.map((d) => d.aparato)).toEqual(["celular", "compu"]);
    expect(cuerpoDe(await m.firmar("ana", m.huella("ana", p, 1))).estado).toBe("esperando");
    m.pagar();
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("un aparato que se preparó después de pedir un QR no cambia la cuenta, y su huella no la abre", async () => {
    const m = con("antes");
    const p = await porFirmar(m, "ana");
    await m.firmar("ana", m.huella("ana", p));
    m.persona("ana", "compu");
    const otra = await porFirmar(m, "ana", "eventos4");
    expect(otra.cuenta).toBe(p.cuenta);
    expect((await m.firmar("ana", m.huella("ana", otra, 1))).estado).toBe(422);
  });

  it("sin ninguna huella se la manda a preparar el aparato, y sin la cuenta de Tinkazo no hay QR", async () => {
    const m = montarPacks();
    expect((await m.preparar("nora")).cuerpo).toEqual({ motivo: "sin-huella" });
    const quien = vi.spyOn(m.esta.venta.d, "quien");
    expect((await m.esta.venta.atender({ accion: "preparar", token: "otro.token", ip: "1", producto: "eventos10", con: undefined, para: undefined, correo: undefined })).estado).toBe(401);
    expect(quien).not.toHaveBeenCalled();
  });

  it("si el precio se movió mientras confirmaba, pide otro toque con el precio nuevo", async () => {
    const m = con("antes");
    const p = await porFirmar(m, "ana");
    m.mover(3 * MIN);
    m.proveedor.llegan = "4.050000";
    expect((await m.firmar("ana", m.huella("ana", p))).cuerpo).toEqual({ motivo: "otra-vez" });
    const q = await porFirmar(m, "ana");
    expect(q).toMatchObject({ orden: p.orden, numero: p.numero, monto: 4_050_000 });
    expect(cuerpoDe(await m.firmar("ana", m.huella("ana", q))).estado).toBe("esperando");
  });

  it("renovar el precio sin que se mueva no cambia lo que se firma", async () => {
    const m = con("antes");
    const p = await porFirmar(m, "ana");
    m.mover(90 * SEG);
    const q = await porFirmar(m, "ana");
    expect([q.monto, q.hasta, q.numero]).toEqual([p.monto, p.hasta, p.numero]);
    expect(q.vale).toBeGreaterThan(p.vale);
    expect(cuerpoDe(await m.firmar("ana", m.huella("ana", p))).estado).toBe("esperando");
  });
});

describe("lo que se guarda", () => {
  it("nadie más ve la compra de alguien, y el exporte no lleva la imagen ni el correo", async () => {
    const m = con("despues");
    m.persona("beto");
    const c = await m.comprar("ana", "eventos10", { correo: "ana@example.org" });
    expect((await m.ver("beto", c.orden)).estado).toBe(404);
    const { exportarPacksConQr } = await import("./libro");
    const todo = JSON.stringify(exportarPacksConQr(m.sql));
    expect(todo).toContain(personaDe("ana"));
    expect(todo).not.toMatch(/data:image|ana@example/);
  });
});
