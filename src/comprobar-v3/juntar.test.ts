import { Account, Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { CONTRATO, CUENTA, FRASE, Noche, OTRO_CONTRATO, T0, aHex } from "../recibo-v3/ayuda-de-pruebas";
import type { Recibo, TransaccionDelRecibo } from "../recibo-v3/recibo";
import { leerSobre } from "../recibo-v3/sobres";
import type { AvisoV3 } from "../stellar/v3/avisos";
import { readRoundAt as rondaDe } from "../protocol/v3/ronda";
import { LISTA, firmasDe, fuentesDe, noche, nocheAbierta, soloHashes, vistos } from "./ayuda-de-pruebas";
import { comprobar, type Fuentes } from "./juntar";
import { esLaQueSeCerro } from "./leer";
import { eventoDeLaSala, huellaDeLaPrimera } from "./otros";

/** Qué se le pregunta a la red, qué se completa y qué queda dicho cuando no contesta. La revisión es la de verdad. */

const faltas = (c: Awaited<ReturnType<typeof comprobar>>): string[] => [...new Set(c.revision.faltas.map((f) => f.tipo))];
const problemas = (c: Awaited<ReturnType<typeof comprobar>>): string[] => c.revision.problemas.map((p) => p.tipo);

describe("juntar lo que dice la red", () => {
  it("con todo a mano da verde, sin buscar un cierre ni una firma que ya vinieron", async () => {
    const n = noche();
    const { fuentes, pedidos } = fuentesDe(n);
    const c = await comprobar(n.recibo(), fuentes);
    expect([c.revision.color, c.cierreHallado, c.otros]).toEqual(["verde", false, []]);
    expect(pedidos).toMatchObject({ transacciones: 1, estado: 1, avisos: 1, cierre: 0, firma: 0, firmaVale: 3 });
    expect(await c.mirarAntes()).toEqual({ otros: [], sinSaber: false, otraApertura: false });
  });

  it("da verde solo con el historial, cuando la red ya borró el evento y sus avisos, y con un enlace que trae solo los hashes", async () => {
    const n = noche();
    const borrado = { estado: async () => ({ bloque: n.bloque + 500_000, evento: null, tandas: [] }), avisos: async () => vistos([], true) };
    for (const recibo of [n.recibo(), soloHashes(n.recibo())]) {
      const c = await comprobar(recibo, fuentesDe(n, borrado).fuentes);
      expect([c.revision.color, faltas(c), problemas(c), c.busqueda]).toEqual(["verde", [], [], "tarde"]);
    }
  });

  it("da verde sin el historial, con los avisos y el estado", async () => {
    const n = noche();
    const c = await comprobar(n.recibo(), fuentesDe(n, { transacciones: async () => new Map() }).fuentes);
    expect([c.revision.color, faltas(c)]).toEqual(["verde", []]);
  });

  it("con la conexión cortada nunca es verde, y dice qué no miró", async () => {
    const n = noche();
    const nada = { transacciones: async () => new Map(), codigo: async () => null, estado: async () => null, avisos: async () => null };
    const c = await comprobar(n.recibo(), fuentesDe(n, nada).fuentes);
    expect([c.revision.color, faltas(c).sort(), c.otros]).toEqual(["amarillo", ["codigo-sin-mirar", "sin-historial"], null]);
    expect(await c.mirarAntes()).toBeNull();
  });

  it("a un contrato ajeno no le pregunta nada", async () => {
    const n = noche();
    const { fuentes, pedidos } = fuentesDe(n);
    for (const recibo of [n.recibo({ contrato: OTRO_CONTRATO }), n.recibo({ red: "mainnet" }), n.recibo({ red: "constructor" })]) {
      const c = await comprobar(recibo, fuentes);
      expect([c.revision.color, problemas(c)]).toEqual(["rojo", ["contrato-ajeno"]]);
    }
    expect(pedidos).toMatchObject({ transacciones: 0, codigo: 0, estado: 0, avisos: 0, cierre: 0, firma: 0, firmaVale: 0 });
  });

  it("el cierre que el enlace no trae lo busca: en los avisos y, si ya no están, en la cuenta de quien organizó", async () => {
    const n = noche();
    const sinCierre = n.recibo({ cierre: null });
    const conAvisos = fuentesDe(n);
    const c = await comprobar(sinCierre, conAvisos.fuentes);
    expect([c.revision.color, c.cierreHallado, conAvisos.pedidos.cierre]).toEqual(["verde", true, 0]);
    expect(c.revision.evento?.cerrado).not.toBeNull();

    const pedido: unknown[] = [];
    const sinAvisos = fuentesDe(n, { avisos: async () => vistos([]), estado: async () => null, cierre: async (...con) => (pedido.push(con), n.cierre?.hash ?? null) });
    const d = await comprobar(sinCierre, sinAvisos.fuentes);
    expect([d.revision.color, d.cierreHallado]).toEqual(["verde", true]);
    // Con la hora en que se abrió: la misma clave se puede volver a abrir, y el cierre de otra apertura no es el de esta.
    expect(pedido).toEqual([["testnet", CUENTA, { numero: n.numero, esSuya: expect.any(Function) }, n.tandas[2]?.sello?.bloque]]);
    const [, , evento] = pedido[0] as Parameters<Fuentes["cierre"]>;
    expect([evento.esSuya(T0), evento.esSuya(T0 + 8_640_000n)]).toEqual([true, false]);
  });

  it("un final que entró por dentro de otro contrato se suma igual: falta leerlo, y el enlace no quedó viejo", async () => {
    const n = nocheAbierta().terminar([0], { porDentro: true });
    const c = await comprobar(n.recibo({ cierre: null }), fuentesDe(n).fuentes);
    expect([c.revision.color, problemas(c), faltas(c), c.recibo.cierre]).toEqual(["amarillo", [], ["por-dentro"], { hash: n.cierre?.hash }]);
  });

  it("un evento que sigue abierto no se da por terminado, ni se busca su cierre", async () => {
    const n = nocheAbierta();
    const { fuentes, pedidos } = fuentesDe(n);
    const c = await comprobar(n.recibo(), fuentes);
    expect([c.revision.color, faltas(c), pedidos.cierre]).toEqual(["amarillo", ["sin-cierre"], 0]);
    expect(c.revision.avisos.map((a) => a.tipo)).toContain("sigue-abierto");
  });

  it("si nadie encuentra el cierre queda en amarillo, y si la red dice que cerró, en rojo", async () => {
    const n = noche();
    const c = await comprobar(n.recibo({ cierre: null }), fuentesDe(n, { avisos: async () => vistos([]), estado: async () => null }).fuentes);
    expect([c.revision.color, faltas(c)]).toEqual(["amarillo", ["sin-cierre"]]);
    const d = await comprobar(n.recibo({ cierre: null }), fuentesDe(n, { avisos: async () => null }).fuentes);
    expect([d.revision.color, problemas(d)]).toEqual(["rojo", ["ya-cerro"]]);
  });

  it("un enlace al que le falta un sorteo da rojo por eso, también si encuentra el cierre", async () => {
    const n = noche();
    const c = await comprobar(n.recibo({ cierre: null, tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12) }), fuentesDe(n).fuentes);
    expect([c.revision.color, new Set(problemas(c))]).toEqual(["rojo", new Set(["mas-tandas"])]);
  });

  it("un final inventado en un evento viejo no tapa que la noche siguió: se busca el de verdad en la cuenta de quien organizó", async () => {
    const n = noche();
    const viejo = { estado: async () => null, avisos: async () => vistos([], true), cierre: async () => n.cierre?.hash ?? null };
    const inventado = { hash: "ab".repeat(32) };
    const corto = { cierre: inventado, tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12) };
    const c = await comprobar(n.recibo(corto), fuentesDe(n, viejo).fuentes);
    expect([c.revision.color, problemas(c), c.cierreHallado]).toEqual(["rojo", ["mas-tandas"], false]);
    // Con las tandas que hubo no contradice: sigue faltando el final que dice el enlace, y nunca es verde.
    const entero = await comprobar(n.recibo({ cierre: inventado }), fuentesDe(n, viejo).fuentes);
    expect([entero.revision.color, faltas(entero), entero.recibo.cierre]).toEqual(["amarillo", ["sin-sobre"], inventado]);
    // Un cierre que sí está no se busca. Tampoco si los avisos o el evento guardado ya cuentan con cuántos sorteos cerró.
    const bueno = fuentesDe(n, viejo);
    await comprobar(n.recibo(), bueno.fuentes);
    expect(bueno.pedidos.cierre).toBe(0);
    for (const sinUno of [{ avisos: async () => null }, { estado: async () => null }]) {
      const yaSeCuenta = fuentesDe(n, { transacciones: async () => new Map(), ...sinUno });
      const e = await comprobar(n.recibo(corto), yaSeCuenta.fuentes);
      expect([problemas(e), yaSeCuenta.pedidos.cierre, yaSeCuenta.pedidos.transacciones]).toEqual([["mas-tandas"], 0, 1]);
    }
    // Si el historial no contestó por nadie se busca igual, y a un enlace bueno eso no lo pone en rojo.
    const cortada = fuentesDe(n, { ...viejo, transacciones: async () => new Map() });
    const d = await comprobar(n.recibo(), cortada.fuentes);
    expect([d.revision.color, problemas(d), cortada.pedidos.cierre]).toEqual(["amarillo", [], 1]);
  });

  describe("un final inventado nunca deja mejor parado al enlace que no traer ninguno", () => {
    const viejo = (n: Noche): Parameters<typeof fuentesDe>[1] => ({ estado: async () => null, avisos: async () => vistos([], true), cierre: async () => n.cierre?.hash ?? null });
    const corto = (n: Noche) => ({ tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12) });
    /** Los bytes de un final con dos sorteos, que dicen lo mismo que el enlace recortado. */
    const deDos = (): Pick<TransaccionDelRecibo, "resultado"> => {
      const { cierre } = new Noche()
        .empezar(LISTA, { etiquetas: ["1. Parlante"], suplentes: 1 })
        .seguir({ etiquetas: ["2. Taza", "3. Polera"], suplentes: 2, llegan: ["Zoe Aguilar", "Omar Peña"] })
        .terminar();
      return cierre?.resultado === undefined ? {} : { resultado: cierre.resultado };
    };
    const aLaMedida = (n: Noche): TransaccionDelRecibo => n.laRechazada({ metodo: "close", id: n.numero, args: { by: CUENTA, openedAt: T0, batches: 2, absent: [] } }, n.cierre?.hora ?? 0n);

    it("un pago cualquiera no es un final, traiga lo que traiga pegado", async () => {
      const n = noche();
      const quien = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(3));
      const pago = new TransactionBuilder(new Account(quien.publicKey(), "1"), { fee: "100", networkPassphrase: FRASE }).addOperation(Operation.payment({ destination: CUENTA, asset: Asset.native(), amount: "1" })).setTimeout(0).build();
      pago.sign(quien);
      const hash = aHex(pago.hash());
      n.historial.set(hash, { salioBien: true, bloque: 7_000_000, hora: n.cierre?.hora ?? 0n, sobre: pago.toXDR(), hashDelResultado: null });
      for (const cierre of [{ hash, ...deDos() }, { hash }]) {
        const c = await comprobar(n.recibo({ ...corto(n), cierre }), fuentesDe(n, viejo(n)).fuentes);
        expect([c.revision.color, problemas(c)]).toEqual(["rojo", ["otra-llamada"]]);
      }
    });

    it("la llamada de otro contrato con unos bytes que nada ata: el final de verdad dice que hubo más", async () => {
      const n = noche();
      const otra = new Noche(T0 + 9_000_000n).empezar(LISTA, { etiquetas: ["1. Taza"] }, { key: "22".repeat(32) }).terminar([], { porDentro: true }).cierre;
      if (otra?.sobre === undefined) throw new Error("falta la otra");
      n.historial.set(otra.hash, { salioBien: true, bloque: 7_000_000, hora: n.cierre?.hora ?? 0n, sobre: otra.sobre, hashDelResultado: null });
      const c = await comprobar(n.recibo({ ...corto(n), cierre: { hash: otra.hash, ...deDos() } }), fuentesDe(n, viejo(n)).fuentes);
      expect([c.revision.color, problemas(c)]).toEqual(["rojo", ["mas-tandas"]]);
    });

    it("con la apertura también rearmada, o con el enlace entero rearmado, el final de verdad se busca igual", async () => {
      const n = noche();
      const llamada = leerSobre(n.apertura?.sobre ?? "", FRASE, CONTRATO)?.llamada;
      if (llamada?.metodo !== "open" || n.apertura?.bloque === undefined) throw new Error("falta la apertura");
      const apertura = { ...n.laRechazada(llamada, T0), bloque: n.apertura.bloque };
      const cierre = aLaMedida(n);
      const c = await comprobar(n.recibo({ ...corto(n), apertura, cierre }), fuentesDe(n, viejo(n)).fuentes);
      expect([c.revision.color, problemas(c)]).toEqual(["rojo", ["mas-tandas"]]);
      // El historial no conoce ninguna de las del enlace, y contesta por la que cerró de verdad.
      const soloElFinal = { ...viejo(n), transacciones: async (_red: string, hs: readonly string[]) => new Map([...n.historial].filter(([h]) => h === n.cierre?.hash && hs.includes(h))) };
      const d = await comprobar(n.recibo({ ...corto(n), apertura, cierre }), fuentesDe(n, soloElFinal).fuentes);
      expect([d.revision.color, problemas(d)]).toEqual(["rojo", ["mas-tandas"]]);
    });

    it("se busca desde lo último que es de este evento, y no desde otra transacción que puso el enlace", async () => {
      const n = noche();
      const otra = new Noche(T0 + 9_000_000n).empezar(LISTA, { etiquetas: ["1. Taza"] }, { key: "22".repeat(32) }).terminar([], { porDentro: true }).cierre;
      if (otra?.sobre === undefined) throw new Error("falta la otra");
      n.historial.set(otra.hash, { salioBien: true, bloque: 99_000_000, hora: (n.cierre?.hora ?? 0n) + 9_000n, sobre: otra.sobre });
      const deMas = { tandas: [...n.tandas, { sello: { hash: otra.hash }, firma: null, etiquetas: ["5. Auto"], sal: null }], lista: [...n.lista, "Persona inventada"], cierre: null };
      const desdeQueBloque: number[] = [];
      // Como la red: antes de ese bloque no contesta nada.
      const cierre = async (_red: string, _cuenta: string, _evento: unknown, desde = 0): Promise<string | null> => (desdeQueBloque.push(desde), desde <= (n.cierre?.bloque ?? 0) ? (n.cierre?.hash ?? null) : null);
      const c = await comprobar(n.recibo(deMas), fuentesDe(n, { ...viejo(n), cierre }).fuentes);
      expect([c.revision.color, problemas(c), desdeQueBloque]).toEqual(["rojo", ["menos-tandas"], [n.tandas[2]?.sello?.bloque]]);
    });
  });

  it("un final armado a la medida o el de otra cosa tampoco tapan que la noche siguió", async () => {
    const n = noche();
    const viejo = { estado: async () => null, avisos: async () => vistos([], true), cierre: async () => n.cierre?.hash ?? null };
    const corto = { tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12) };
    // Uno que nunca se mandó, con su sobre y con las tandas que trae el enlace: se rehace entero, y el de verdad dice que hubo más.
    const aLaMedida = n.laRechazada({ metodo: "close", id: n.numero, args: { by: CUENTA, openedAt: T0, batches: 2, absent: [] } }, n.cierre?.hora ?? 0n);
    const c = await comprobar(n.recibo({ ...corto, cierre: aLaMedida }), fuentesDe(n, viejo).fuentes);
    expect([c.revision.color, problemas(c), c.cierreHallado]).toEqual(["rojo", ["mas-tandas"], false]);
    // Una transacción de verdad que no cierra este evento: el historial la tiene, y el final se busca igual.
    const otra = new Noche(T0 + 9_000_000n).empezar(LISTA, { etiquetas: ["1. Taza"] }, { key: "22".repeat(32) }).terminar([], { porDentro: true }).cierre;
    if (!otra) throw new Error("falta la otra");
    n.historial.set(otra.hash, { salioBien: true, bloque: 7_000_000, hora: n.cierre?.hora ?? 0n, ...(otra.sobre === undefined ? {} : { sobre: otra.sobre }), hashDelResultado: null });
    const conOtra = fuentesDe(n, viejo);
    const d = await comprobar(n.recibo({ ...corto, cierre: { hash: otra.hash } }), conOtra.fuentes);
    expect([d.revision.color, problemas(d), conOtra.pedidos.cierre]).toEqual(["rojo", ["mas-tandas"], 1]);
  });

  describe("con la hora de la apertura corrida, el enlace al que le falta un sorteo tampoco pasa", () => {
    /** Se abre, y la lista se cierra un rato después. Dos sorteos. */
    const conPausa = (rato = 900n): Noche => {
      const n = new Noche().empezar([], null, { endsAt: T0 + 2_592_000n });
      Object.assign(n, { hora: T0 + rato });
      return n.seguir({ etiquetas: ["1. Taza"], llegan: LISTA }).seguir({ etiquetas: ["2. Polera"], llegan: ["Zoe Aguilar"] }).terminar();
    };
    /** El enlace con un sorteo solo, la apertura rearmada con otra hora y un final a la medida. Nada de eso llegó a la red. */
    const corrido = (n: Noche, hora: bigint, conFinal: boolean, setup: { readonly endsAt?: bigint; readonly tailDays?: number } = {}): Recibo => {
      const llamada = leerSobre(n.apertura?.sobre ?? "", FRASE, CONTRATO)?.llamada;
      const [primera] = n.red.batches;
      if (llamada?.metodo !== "open" || n.apertura?.bloque === undefined || !primera) throw new Error("falta la apertura");
      // El número del primer sorteo va escrito: así la firma de verdad sigue sirviendo con cualquier hora.
      const { first } = llamada.args;
      const args = { ...llamada.args, ...setup, validUntil: hora + 240n, first: first && { ...first, when: { at: primera.round } } };
      const cierre = n.laRechazada({ metodo: "close", id: n.numero, args: { by: CUENTA, openedAt: hora, batches: 1, absent: [] } }, n.cierre?.hora ?? 0n);
      return n.recibo({
        apertura: { ...n.laRechazada({ metodo: "open", args }, hora), bloque: n.apertura.bloque },
        tandas: n.tandas.slice(0, 1).map(({ sello, ...t }) => ({ ...t, sello: sello && { hash: sello.hash } })),
        lista: LISTA,
        cierre: conFinal ? cierre : null,
      });
    };
    /** Un evento viejo: queda el historial, y la cuenta de quien organizó, que contesta por el final si es el que se busca. */
    const viejo = (n: Noche): Partial<Fuentes> => ({
      estado: async () => null,
      avisos: async () => vistos([], true),
      cierre: async (_red, _cuenta, evento) => (evento.numero === n.numero && evento.esSuya(T0, n.cierre?.hora) ? (n.cierre?.hash ?? null) : null),
    });
    const soloEstado: Partial<Fuentes> = { avisos: async () => null };
    const soloAvisos: Partial<Fuentes> = { estado: async () => null };

    it.each([-172_800n, -1n, 1n, 600n])("con el sello del sorteo en la red y la hora corrida %s segundos", async (cuanto) => {
      const n = conPausa();
      for (const conFinal of [true, false]) {
        for (const red of [viejo(n), soloEstado, soloAvisos]) {
          const c = await comprobar(corrido(n, T0 + cuanto, conFinal), fuentesDe(n, red).fuentes);
          expect([c.revision.color, problemas(c), c.cierreHallado]).toEqual(["rojo", ["otra-apertura"], false]);
          expect(c.revision.avisos.map((a) => a.tipo)).not.toContain("otra-apertura");
        }
      }
    });

    it("tampoco si el historial no contesta por el sello: lo dice su aviso", async () => {
      const n = conPausa();
      const c = await comprobar(corrido(n, T0 - 172_800n, true), fuentesDe(n, { ...soloAvisos, transacciones: async () => new Map() }).fuentes);
      expect([c.revision.color, problemas(c)]).toEqual(["rojo", ["otra-apertura"]]);
    });

    it("ni corriéndola dos días para adelante en un evento largo: el de verdad seguía vivo", async () => {
      const n = conPausa(200_000n);
      for (const red of [viejo(n), soloEstado, soloAvisos]) {
        const c = await comprobar(corrido(n, T0 + 172_800n, true), fuentesDe(n, red).fuentes);
        expect([c.revision.color, problemas(c)]).toEqual(["rojo", ["otra-apertura"]]);
      }
    });

    it.each([-1n, -86_399n, -86_400n, -172_800n, -3_000_000n])("con el primer sorteo adentro de la apertura no hay sello que lo delate, y lo delata su número: corrida %s segundos", async (cuanto) => {
      const n = noche();
      // El plazo y los días de vida también los escribe quien arma el enlace. La hora del número, no.
      for (const setup of [{}, { endsAt: T0 + cuanto, tailDays: 1 }]) {
        for (const conFinal of [true, false]) {
          for (const red of [viejo(n), soloEstado, soloAvisos]) {
            const c = await comprobar(corrido(n, T0 + cuanto, conFinal, setup), fuentesDe(n, red).fuentes);
            expect([c.revision.color, problemas(c), c.cierreHallado]).toEqual(["rojo", ["otra-apertura"], false]);
          }
        }
      }
    });

    it("ni corriéndola para adelante, si el número estaba escrito para varios días después", async () => {
      // Se abre con el primer sorteo adentro, para dentro de unos diez días, y la noche sigue ese día.
      const n = new Noche().empezar(LISTA, { etiquetas: ["1. Parlante"], en: rondaDe(T0 + 864_000n) }, { endsAt: T0 + 900_000n }).seguir({ etiquetas: ["2. Taza"] }).terminar();
      const soloElFinal: Partial<Fuentes> = { ...soloAvisos, avisos: async () => vistos(n.avisos.filter((a) => a.name === "closed"), true) };
      for (const red of [viejo(n), soloEstado, soloAvisos, soloElFinal]) {
        const c = await comprobar(corrido(n, T0 + 172_800n, true), fuentesDe(n, red).fuentes);
        expect([c.revision.color, problemas(c)]).toEqual(["rojo", ["otra-apertura"]]);
      }
    });

    it("ni con un bloque inventado o sin ninguno: si la red no confirma nada, el final se busca también desde lo último que mandó esa cuenta", async () => {
      const n = noche();
      const desde: (number | undefined)[] = [];
      // Como la red: antes del bloque que se le dice no contesta nada.
      const cierre: Fuentes["cierre"] = async (_red, _cuenta, evento, bloque) => (desde.push(bloque), (bloque ?? 0) <= (n.cierre?.bloque ?? 0) && evento.esSuya(T0, n.cierre?.hora) ? (n.cierre?.hash ?? null) : null);
      for (const bloque of [99_000_000, undefined]) {
        const falso = corrido(n, T0 - 172_800n, false);
        const { bloque: _dicho, ...apertura } = falso.apertura;
        const c = await comprobar({ ...falso, apertura: bloque === undefined ? apertura : { ...apertura, bloque } }, fuentesDe(n, { ...viejo(n), cierre }).fuentes);
        expect([c.revision.color, problemas(c)]).toEqual(["rojo", ["otra-apertura"]]);
      }
      expect(desde).toEqual([99_000_000, undefined, undefined]);
    });

    it("pero otra apertura de verdad, de otro día, no contradice a ninguna de las dos", async () => {
      const antes = new Noche().empezar([], null).seguir({ etiquetas: ["1. Taza"], llegan: LISTA });
      const abrioDespues = T0 + 8_640_000n;
      const despues = new Noche(abrioDespues);
      despues.bloque = 7_000_000;
      despues.empezar([], null).seguir({ etiquetas: ["1. Taza"], llegan: LISTA }).terminar();
      expect(antes.numero).toBe(despues.numero);
      // La primera quedó sin cerrar. El final de la segunda no es el suyo, y no se busca como si lo fuera.
      const pedidos: boolean[] = [];
      const cierre: Fuentes["cierre"] = async (_red, _cuenta, evento) => (pedidos.push(evento.esSuya(T0), evento.esSuya(abrioDespues)), null);
      const c = await comprobar(antes.recibo(), fuentesDe(antes, { ...viejo(antes), cierre }).fuentes);
      expect([c.revision.color, problemas(c), faltas(c), pedidos]).toEqual(["amarillo", [], ["sin-cierre"], [true, false]]);
      const d = await comprobar(despues.recibo(), fuentesDe(despues, { avisos: async () => vistos([...antes.avisos, ...despues.avisos]) }).fuentes);
      expect([d.revision.color, problemas(d)]).toEqual(["verde", []]);
      // Ni un nodo atrasado, que todavía ve la primera.
      const e = await comprobar(despues.recibo(), fuentesDe(despues, { estado: async () => antes.estado() }).fuentes);
      expect([e.revision.color, problemas(e)]).toEqual(["verde", []]);
    });
  });

  it("un sorteo inventado en un evento viejo da rojo, traiga o no el enlace el final", async () => {
    const n = noche();
    const desde: (number | undefined)[] = [];
    const viejo: Parameters<typeof fuentesDe>[1] = { estado: async () => null, avisos: async () => vistos([], true), cierre: async (_red, _cuenta, _evento, bloque) => (desde.push(bloque), n.cierre?.hash ?? null) };
    // El bloque lo escribe quien armó el enlace: el final se busca desde el último que confirmó la red.
    const deMas = { tandas: [...n.tandas, { sello: { hash: "ab".repeat(32), bloque: 99_000_000 }, firma: null, etiquetas: ["5. Auto"], sal: null }], lista: [...n.lista, "Persona inventada"] };
    for (const cierre of [n.cierre, null]) {
      const c = await comprobar(n.recibo({ ...deMas, cierre }), fuentesDe(n, viejo).fuentes);
      expect([c.revision.color, problemas(c)]).toEqual(["rojo", ["menos-tandas"]]);
    }
    expect(desde).toEqual([n.tandas[2]?.sello?.bloque]);
  });

  it("las firmas que faltan se traen, una detrás de otra, y se comprueban igual", async () => {
    const n = noche();
    const sinFirmas = n.recibo({ tandas: n.tandas.map((t) => ({ ...t, firma: null })) });
    const { fuentes, pedidos } = fuentesDe(n);
    const c = await comprobar(sinFirmas, fuentes);
    expect([c.revision.color, pedidos.firma, pedidos.firmaVale]).toEqual(["verde", 3, 3]);
    // Una que no llega deja el amarillo, y no se sigue pidiendo.
    const cortada = fuentesDe(n, { firma: async () => null });
    const d = await comprobar(sinFirmas, cortada.fuentes);
    expect([d.revision.color, cortada.pedidos.firma]).toEqual(["amarillo", 1]);
    // Una que no es la de esa ronda da rojo, venga de donde venga.
    const falsa = await comprobar(sinFirmas, fuentesDe(n, { firma: async () => "8".repeat(96) }).fuentes);
    expect([falsa.revision.color, problemas(falsa)]).toEqual(["rojo", ["firma"]]);
  });
});

describe("con la red trabada", () => {
  const nunca = <T>(): Promise<T> => new Promise<T>(() => undefined);

  it("contesta igual cuando se acaba el tiempo, con lo que se llegó a ver y sin dar verde", async () => {
    const n = noche();
    const trabada = {
      codigo: () => nunca<null>(),
      estado: () => nunca<null>(),
      avisos: () => nunca<null>(),
      // La apertura llegó y las otras no: lo que se vio no se pierde.
      transacciones: async (_red: string, _hashes: readonly string[], corte?: Promise<void>) => {
        await corte;
        return new Map([...n.historial].filter(([h]) => h === n.apertura?.hash));
      },
    };
    const c = await comprobar(n.recibo(), fuentesDe(n, trabada).fuentes, 100);
    expect([c.revision.color, faltas(c).sort(), c.busqueda]).toEqual(["amarillo", ["codigo-sin-mirar", "sin-historial"], "cortada"]);
    expect(c.revision.faltas.flatMap((f) => (f.tipo === "sin-historial" ? [f.parte] : []))).not.toContain("apertura");
  });

  it("con el historial colgado igual busca los avisos y el cierre: un evento bueno no sale en rojo", async () => {
    const n = noche();
    const pedidas: (readonly string[])[] = [];
    // La primera vez no contesta nunca, y se queda con lo que le den. Lo que se pide después llega.
    const colgado = {
      transacciones: async (_red: string, hashes: readonly string[], corte?: Promise<void>) => {
        pedidas.push(hashes);
        if (pedidas.length === 1) return corte?.then(() => new Map()) ?? nunca<never>();
        return new Map([...n.historial].filter(([h]) => hashes.includes(h)));
      },
    };
    const c = await comprobar(n.recibo({ cierre: null }), fuentesDe(n, colgado).fuentes, 400);
    expect([c.revision.color, problemas(c), faltas(c), c.cierreHallado]).toEqual(["verde", [], [], true]);
    expect(pedidas[1]).toEqual([n.cierre?.hash]);
    // También alcanza para buscarlo en la cuenta de quien organizó, si los avisos ya no están. Contesta un rato después.
    pedidas.length = 0;
    const cierre = (): Promise<string | null> => new Promise((r) => setTimeout(() => r(n.cierre?.hash ?? null), 30));
    const d = await comprobar(n.recibo({ cierre: null }), fuentesDe(n, { ...colgado, avisos: async () => vistos([]), estado: async () => null, cierre }).fuentes, 1_500);
    expect([d.cierreHallado, problemas(d)]).toEqual([true, []]);
  });

  it("si el recibo dice en qué bloque se abrió, los avisos no esperan al historial", async () => {
    const n = noche();
    let soltar = (): void => undefined;
    const llegaron = new Promise<void>((r) => (soltar = r));
    const { fuentes } = fuentesDe(n);
    // El historial contesta recién cuando ya se pidieron los avisos: encadenados, no llegaría nunca.
    const c = await comprobar(n.recibo(), {
      ...fuentes,
      transacciones: async (...con) => (await llegaron, fuentes.transacciones(...con)),
      avisos: (...con) => (soltar(), fuentes.avisos(...con)),
    });
    expect(c.revision.color).toBe("verde");
  }, 5_000);

  it("un cierre que no llega no se lleva el tiempo de los números", async () => {
    const n = noche();
    const firma = (ronda: number): Promise<string | null> => new Promise((r) => setTimeout(() => r(firmasDe(n).get(ronda) ?? null), 10));
    const red = { avisos: async () => vistos([]), estado: async () => null, cierre: () => nunca<null>(), firma };
    const c = await comprobar(n.recibo({ cierre: null, tandas: n.tandas.map((t) => ({ ...t, firma: null })) }), fuentesDe(n, red).fuentes, 3_000);
    expect(faltas(c)).toEqual(["sin-cierre"]);
  });

  it("tampoco espera para siempre un cierre ni un número que no llegan", async () => {
    const n = noche();
    const sinCierre = await comprobar(n.recibo({ cierre: null }), fuentesDe(n, { avisos: async () => vistos([]), estado: async () => null, cierre: () => nunca<null>() }).fuentes, 100);
    expect(faltas(sinCierre)).toEqual(["sin-cierre"]);
    const sinFirmas = n.recibo({ tandas: n.tandas.map((t) => ({ ...t, firma: null })) });
    const c = await comprobar(sinFirmas, fuentesDe(n, { firma: () => nunca<null>() }).fuentes, 100);
    expect(c.revision.color).toBe("amarillo");
  });
});

describe("hasta dónde se pudo buscar", () => {
  it("lo dice: entera, tarde para un evento viejo, o cortada si el nodo guarda menos de lo que debería", async () => {
    const n = noche();
    const cual = async (cambios: Parameters<typeof fuentesDe>[1]): Promise<string> => (await comprobar(n.recibo(), fuentesDe(n, cambios).fuentes)).busqueda;
    const recortados = { avisos: async () => vistos(n.avisos, true) };
    const dia = 86_400n;
    expect(await cual({})).toBe("entera");
    expect(await cual({ ...recortados, ahora: () => T0 + 8n * dia })).toBe("tarde");
    expect(await cual({ ...recortados, ahora: () => T0 + 2n * dia })).toBe("cortada");
    expect(await cual({ avisos: async () => null })).toBe("cortada");
  });
});

describe("la misma lista en otro evento", () => {
  /** Otro evento con la misma lista del primer sorteo, con su hora corrida. */
  const otro = async (cambios: { organiza?: string; hora: bigint; bloque: number; nombre?: string }): Promise<AvisoV3[]> => {
    const n = noche();
    const huella = huellaDeLaPrimera(n.lista, (await comprobar(n.recibo(), fuentesDe(n).fuentes)).revision);
    expect(huella).toMatch(/^[0-9a-f]{64}$/);
    const id = "77".repeat(32);
    const comun = { id, opened_at: cambios.hora, hora: cambios.hora, bloque: cambios.bloque, tx: "aa".repeat(32), numero: "1", otros: {} };
    return [
      { ...comun, name: "opened", organizer: cambios.organiza ?? CUENTA, room: 10_044n },
      { ...comun, name: "sealed", batch: 1, commitment: cambios.nombre ?? huella, by: OTRO_CONTRATO },
    ] as unknown as AvisoV3[];
  };

  it("la misma cuenta, antes o después: se dice, con su número", async () => {
    const n = noche();
    const antes = await comprobar(n.recibo(), fuentesDe(n, {}, await otro({ hora: T0 - 600n, bloque: 5_000_000 })).fuentes);
    expect(antes.otros).toEqual([]);
    expect((await antes.mirarAntes())?.otros).toEqual([{ numero: "77".repeat(32), hora: T0 - 600n, sala: 10_044n, misma: true }]);
    const despues = await comprobar(n.recibo(), fuentesDe(n, {}, await otro({ hora: T0 + 900n, bloque: 7_000_000 })).fuentes);
    expect(despues.otros).toHaveLength(1);
    // La lista de ejemplo del sitio la usa cualquiera que lo prueba: que se repita no dice nada. Es esa si en ningún sorteo entró nadie más.
    const [, sello] = await otro({ hora: T0 + 900n, bloque: 7_000_000 });
    const deEjemplo = (): ReadonlySet<string> => new Set(sello?.name === "sealed" ? [sello.commitment ?? ""] : []);
    const mirar = async (cual: Noche) => {
      const c = await comprobar(cual.recibo(), fuentesDe(cual, { deEjemplo }, await otro({ hora: T0 + 900n, bloque: 7_000_000 })).fuentes);
      return [c.revision.color, c.sinBuscar, c.otros?.length];
    };
    expect(await mirar(new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }).seguir({ etiquetas: ["2. Bici"] }).terminar())).toEqual(["verde", "ejemplo", 0]);
    expect(await mirar(new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }).seguir({ etiquetas: ["2. Bici"], llegan: ["Zoe Aguilar"] }).terminar())).toEqual(["verde", null, 1]);
    // No cambia lo que da la revisión: el recibo cuadra.
    expect(despues.revision.color).toBe("verde");
  });

  it("de otra cuenta vale si es de antes: después, una huella publicada la copia cualquiera", async () => {
    const n = noche();
    const ajeno = (hora: bigint, bloque: number) => otro({ organiza: OTRO_CONTRATO, hora, bloque });
    const c = await comprobar(n.recibo(), fuentesDe(n, {}, await ajeno(T0 - 600n, 5_000_000)).fuentes);
    expect((await c.mirarAntes())?.otros).toMatchObject([{ misma: false }]);
    const d = await comprobar(n.recibo(), fuentesDe(n, {}, await ajeno(T0 + 900n, 7_000_000)).fuentes);
    expect(d.otros).toEqual([]);
  });

  it("si el evento se abrió antes de cerrar la lista, cuenta desde que la lista se cerró y no desde que se abrió", async () => {
    // Se abre, y un cuarto de hora después se cierra la lista. Lo que otra cuenta cerró en el medio no lo pudo copiar de nadie.
    const conPausa = (setup: Parameters<Noche["empezar"]>[2] = {}): Noche => {
      const n = new Noche().empezar([], null, setup);
      Object.assign(n, { hora: T0 + 900n });
      return n.seguir({ etiquetas: ["1. Taza"], llegan: LISTA }).terminar();
    };
    const mirar = async (n: Noche, hora: bigint, bloque: number) => {
      const c = await comprobar(n.recibo(), fuentesDe(n, {}, await otro({ organiza: OTRO_CONTRATO, hora, bloque })).fuentes);
      return [c.revision.color, c.otros?.map((o) => o.misma)];
    };
    const n = conPausa();
    const entre = (n.apertura?.bloque ?? 0) + 5;
    expect(await mirar(n, T0 + 300n, entre)).toEqual(["verde", [false]]);
    expect(await mirar(n, T0 + 900n, entre + 5)).toEqual(["verde", []]);
    // Si al abrir anunció la huella de la lista, ya era pública desde ahí.
    const huella = huellaDeLaPrimera(n.lista, (await comprobar(n.recibo(), fuentesDe(n).fuentes)).revision) ?? "";
    expect(await mirar(conPausa({ listLock: { hash: huella, count: LISTA.length } }), T0 + 300n, entre)).toEqual(["verde", []]);
  });

  it("uno del mismo bloque en que se abrió este se cuenta una vez, y no otra al mirar lo de antes", async () => {
    const n = noche();
    const c = await comprobar(n.recibo(), fuentesDe(n, {}, await otro({ hora: T0, bloque: n.apertura?.bloque ?? 0 })).fuentes);
    expect([c.otros?.length, (await c.mirarAntes())?.otros]).toEqual([1, []]);
  });

  it("con el primer sorteo aparte y solo su hash en el enlace, la lista se busca igual", async () => {
    const n = new Noche().empezar([], null).seguir({ etiquetas: ["1. Taza"], llegan: LISTA }).terminar();
    const recibo = n.recibo({ tandas: n.tandas.map((t) => ({ ...t, sello: { hash: t.sello?.hash ?? "" } })) });
    const c = await comprobar(recibo, fuentesDe(n).fuentes);
    expect([c.revision.color, c.otros, c.busqueda]).toEqual(["verde", [], "entera"]);
    const d = await comprobar(recibo, fuentesDe(n, {}, await otro({ hora: T0 + 900n, bloque: 7_000_000 })).fuentes);
    expect(d.otros).toMatchObject([{ misma: true }]);
  });

  it("la lista de ejemplo no se busca en ninguna de las dos vueltas, y otra apertura del mismo número se avisa igual", async () => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Parlante"] }).seguir({ etiquetas: ["2. Bici"] }).terminar();
    const sello = n.avisos.find((a) => a.name === "sealed" && a.batch === 1);
    const deEjemplo = (): ReadonlySet<string> => new Set(sello?.name === "sealed" ? [sello.commitment ?? ""] : []);
    const vieja = { ...n.avisos.find((a) => a.name === "opened"), opened_at: T0 - 900_000n, bloque: 4_000_000 } as AvisoV3;
    const buscadas: (string | null)[] = [];
    const { fuentes } = fuentesDe(n, { deEjemplo }, [vieja]);
    const c = await comprobar(n.recibo(), { ...fuentes, avisos: (red, que, tramo) => (buscadas.push(que.huella), fuentes.avisos(red, que, tramo)) });
    expect([c.sinBuscar, (await c.mirarAntes())?.otraApertura, buscadas]).toEqual(["ejemplo", true, [null, null]]);
  });

  it("con otra lista no hay nada que decir, y con la del enlace cambiada no se busca", async () => {
    const n = noche();
    const c = await comprobar(n.recibo(), fuentesDe(n, {}, await otro({ hora: T0 + 900n, bloque: 7_000_000, nombre: "12".repeat(32) })).fuentes);
    expect(c.otros).toEqual([]);
    const cambiada = n.recibo({ lista: n.lista.map((x, i) => (i === 0 ? "Otra persona" : x)) });
    const d = await comprobar(cambiada, fuentesDe(n).fuentes);
    expect(huellaDeLaPrimera(cambiada.lista, d.revision)).toBeNull();
  });

  it("si no se supo cuál es la lista no dice que buscó, y sin ningún sorteo no hay lista que buscar", async () => {
    // El primer sorteo se selló aparte y su sobre no se pudo leer: del evento se sabe todo menos la lista.
    const n = new Noche().empezar([], null).seguir({ etiquetas: ["1. Taza"], llegan: LISTA }).terminar();
    const sello = n.tandas[0]?.sello?.hash ?? "";
    const c = await comprobar(n.recibo({ tandas: n.tandas.map((t) => ({ ...t, sello: { hash: sello } })) }), fuentesDe(n, { transacciones: async (_red, hs) => new Map([...n.historial].filter(([x]) => hs.includes(x) && x !== sello)) }).fuentes);
    expect([c.revision.color, problemas(c), c.otros, c.sinBuscar]).toEqual(["amarillo", [], null, null]);
    const vacio = new Noche().empezar([], null).terminar();
    const d = await comprobar(vacio.recibo(), fuentesDe(vacio).fuentes);
    expect([d.revision.color, d.otros, d.sinBuscar]).toEqual(["verde", [], "sin-lista"]);
  });

  it("un enlace sin ningún sorteo, de un evento que se abrió con uno, no pasa por uno sin lista ni esconde los otros eventos", async () => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Parlante"], suplentes: 1 });
    const vacio = n.recibo({ tandas: [], lista: [...LISTA, "Persona inventada"] });
    const repetida = await otro({ hora: T0 + 900n, bloque: 7_000_000 });
    const c = await comprobar(vacio, fuentesDe(n, { estado: async () => null, avisos: async () => vistos(repetida) }).fuentes);
    expect([c.revision.color, problemas(c), c.sinBuscar, c.otros?.length]).toEqual(["rojo", ["tanda-salteada"], null, 1]);
    expect([esLaQueSeCerro(c.revision), c.revision.tandas.map((t) => t.color)]).toEqual([false, ["rojo"]]);
  });

  it("si el mismo número ya se había abierto otra vez, se avisa", async () => {
    const n = noche();
    const vieja = { ...n.avisos.find((a) => a.name === "opened"), opened_at: T0 - 900_000n, bloque: 4_000_000 } as AvisoV3;
    const c = await comprobar(n.recibo(), fuentesDe(n, {}, [vieja]).fuentes);
    expect((await c.mirarAntes())?.otraApertura).toBe(true);
  });
});

describe("buscar por el número de sala", () => {
  it("cuenta los sorteos, los premios y los nombres, sin nombrar a nadie", () => {
    const n = noche();
    expect(eventoDeLaSala(10_001n, n.avisos)).toEqual({ numero: n.numero, sala: 10_001n, abierto: T0, sorteos: 3, premios: 4, lineas: LISTA.length + 3, cerrado: true });
    expect(eventoDeLaSala(10_001n, nocheAbierta().avisos)?.cerrado).toBe(false);
    expect(eventoDeLaSala(10_002n, n.avisos)).toBeNull();
  });
});
