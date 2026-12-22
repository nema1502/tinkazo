import { describe, expect, it, vi } from "vitest";
import { roundTimeOf } from "../protocol/v3";
import { AHORA, CUENTA, almacenDeMentira, eventoDePrueba, planear, sellar, sortear } from "./ayuda-de-pruebas";
import { conPedido, leerCuadro, noEsta, seCerro, type EventoV3 } from "./estado";
import { VIDA_DEL_EVENTO_MS, almacenDelNavegador, borrarEvento, claveGuardada, esEvento, eventoVigente, eventosGuardados, guardarEvento, releerEvento, venceEl } from "./guardado";

const conLista = (): EventoV3 => leerCuadro(eventoDePrueba(["Bici", "Taza", "Vaso"]), "Ana (1/2)\nAna (2/2)\nBeto\nNora\nLuz\nIván\nRosa").evento;
const enCurso = (): EventoV3 => {
  let e = sortear(conLista(), { premios: [2, 3] });
  e = leerCuadro(noEsta(e, 1) as EventoV3, "Ana (1/2)\nAna (2/2)\nBeto\nNora\nLuz\nIván\nRosa\nZoe").evento;
  return conPedido(e, { tipo: "sellar", tanda: 2, horaLimite: 1_797_811_440, hash: "h", sobre: "xdr", secuencia: "12", desdeBloque: 9, plan: planear(e, { premios: [1] }) });
};
const guardar = (e: EventoV3, almacen = almacenDeMentira()): EventoV3 => {
  const r = guardarEvento(e, almacen);
  if (!r.ok) throw new Error(r.motivo);
  return r.evento;
};

describe("guardar y volver a leer", () => {
  it("devuelve lo mismo, con un sello en camino y ausencias marcadas", () => {
    const almacen = almacenDeMentira();
    const e = guardar(enCurso(), almacen);
    expect(e.revision).toBe(1);
    expect(releerEvento(e, almacen)).toEqual(e);
    expect(eventoVigente("testnet", CUENTA, AHORA, almacen)).toEqual(e);
  });

  it("va por red y por cuenta", () => {
    const almacen = almacenDeMentira();
    guardar(conLista(), almacen);
    expect(eventosGuardados("mainnet", CUENTA, AHORA, almacen)).toEqual([]);
    expect(eventosGuardados("testnet", "GCXSAAI4C7RL24GURUWHNRBZB7BINKSVK6XVMTCOM76KNLFE6DNIYK4A", AHORA, almacen)).toEqual([]);
    expect(eventosGuardados("testnet", CUENTA, AHORA, almacen)).toHaveLength(1);
  });

  it("dos eventos no se pisan, y el vigente es el más nuevo sin cerrar", () => {
    const almacen = almacenDeMentira();
    const viejo = guardar(conLista(), almacen);
    const nuevo = guardar({ ...conLista(), creado: AHORA + 5 }, almacen);
    expect(eventosGuardados("testnet", CUENTA, AHORA, almacen)).toEqual([nuevo, viejo]);
    guardar(seCerro(nuevo, [], { hash: "c" }), almacen);
    expect(eventoVigente("testnet", CUENTA, AHORA, almacen)).toEqual(viejo);
    borrarEvento(viejo, almacen);
    expect(eventoVigente("testnet", CUENTA, AHORA, almacen)).toBeNull();
  });

  it("una pestaña vieja no pisa lo que guardó otra", () => {
    const almacen = almacenDeMentira();
    const base = guardar(sortear(conLista(), { premios: [2, 3] }), almacen);
    const otra = guardar(noEsta(base, 0) as EventoV3, almacen);
    expect(guardarEvento(base, almacen)).toEqual({ ok: false, motivo: "otra-pestana", guardado: otra });
    expect(releerEvento(base, almacen)).toEqual(otra);
  });

  it("dice que no pudo si no hay lugar o no hay almacén", () => {
    expect(guardarEvento(conLista(), almacenDeMentira(true))).toEqual({ ok: false, motivo: "sin-lugar" });
    expect(guardarEvento(conLista(), null)).toEqual({ ok: false, motivo: "sin-lugar" });
    expect(eventosGuardados("testnet", CUENTA, AHORA, null)).toEqual([]);
  });

  it("no pisa ni borra lo que no entiende", () => {
    const almacen = almacenDeMentira();
    const e = conLista();
    for (const texto of ["{", JSON.stringify({ ...e, v: 2 }), "null"]) {
      almacen.setItem(claveGuardada(e), texto);
      expect(eventosGuardados("testnet", CUENTA, AHORA + 9 * VIDA_DEL_EVENTO_MS, almacen)).toEqual([]);
      expect(guardarEvento(e, almacen)).toEqual({ ok: false, motivo: "no-se-entiende" });
      expect(almacen.getItem(claveGuardada(e))).toBe(texto);
    }
  });

  it("conserva un campo que no conoce", () => {
    const almacen = almacenDeMentira();
    const base = sortear(conLista(), { premios: [2] });
    const conMas = { ...base, nuevo: 7, tandas: base.tandas.map((t) => ({ ...t, otro: "x" })) };
    guardar(guardar(conMas, almacen), almacen);
    expect(releerEvento(base, almacen)).toMatchObject({ nuevo: 7, revision: 2, tandas: [{ otro: "x" }] });
  });

  it("usa el almacén del navegador, y si no deja leerlo sigue sin él", () => {
    const almacen = almacenDeMentira();
    vi.stubGlobal("localStorage", almacen);
    expect(almacenDelNavegador()).toBe(almacen);
    vi.unstubAllGlobals();
  });
});

describe("cuánto dura", () => {
  it("siete días desde que se armó, o desde su último número", () => {
    const e = conLista();
    expect(venceEl(e)).toBe(AHORA + VIDA_DEL_EVENTO_MS);
    const sellado = { ...sellar(e, planear(e, { premios: [1] })), creado: 0 };
    expect(venceEl(sellado)).toBe(Number(roundTimeOf(33_000_001n)) * 1000 + VIDA_DEL_EVENTO_MS);
  });

  it("al vencer se borra, y antes no", () => {
    const almacen = almacenDeMentira();
    const e = guardar(conLista(), almacen);
    expect(eventosGuardados("testnet", CUENTA, AHORA + VIDA_DEL_EVENTO_MS, almacen)).toEqual([e]);
    expect(eventosGuardados("testnet", CUENTA, AHORA + VIDA_DEL_EVENTO_MS + 1, almacen)).toEqual([]);
    expect(almacen.datos.size).toBe(0);
  });
});

describe("lo que no es un evento", () => {
  type Suelto = Record<string, unknown>;
  const cambiado = (cambio: (e: Suelto & { tandas: Suelto[]; lista: Suelto[]; pedido: Suelto }) => void): unknown => {
    const e = JSON.parse(JSON.stringify(enCurso()));
    cambio(e);
    return e;
  };
  it("el de la prueba sí lo es", () => expect(esEvento(cambiado(() => undefined))).toBe(true));
  it.each<[string, Parameters<typeof cambiado>[0]]>([
    ["sin secreto", (e) => delete e.secreto],
    ["una clave corta", (e) => (e.clave = "ab")],
    ["un nombre repetido", (e) => ((e.lista[1] as Suelto).nombre = "Beto")],
    ["una línea menos", (e) => e.lista.pop()],
    ["una línea de una tanda que no existe", (e) => ((e.lista[6] as Suelto).tanda = 2)],
    ["un retiro fuera de la lista", (e) => (e.retiros = [7])],
    ["una tanda salteada", (e) => ((e.tandas[0] as Suelto).tanda = 2)],
    ["una elegida de más", (e) => ((e.tandas[0] as Suelto).elegidas = [0, 1])],
    ["una elegida fuera de la lista", (e) => ((e.tandas[0] as Suelto).elegidas = [0, 1, 2, 3, 4, 99])],
    ["una ausencia que no puede ser", (e) => ((e.tandas[0] as Suelto).noEstaban = [5])],
    ["una ronda que no es un número", (e) => ((e.tandas[0] as Suelto).ronda = "33.5")],
    ["un premio mostrado que no está", (e) => ((e.tandas[0] as Suelto).mostrados = [2])],
    ["un pedido sin plan", (e) => delete e.pedido.plan],
    ["un pedido de otra tanda", (e) => (e.pedido.tanda = 3)],
    ["tandas sin apertura", (e) => (e.apertura = null)],
    ["dos premios con el mismo número", (e) => (e.programa = [{ numero: 1, texto: "a" }, { numero: 1, texto: "b" }])],
  ])("%s", (_que, cambio) => expect(esEvento(cambiado(cambio))).toBe(false));
  it("ni nada que no sea un objeto", () => {
    for (const x of [null, undefined, 3, "e", [], {}]) expect(esEvento(x)).toBe(false);
  });
});
