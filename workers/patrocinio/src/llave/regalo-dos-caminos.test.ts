import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import type { CausaRegalo, CorreoDelRegalo } from "../altas";
import { type OpcionesDelMontaje, montarAltas, tokenDe } from "../altas-prueba";
import { TurnoDeFichas } from "../fichas-proveedor";
import type { FichaDelRegalo } from "../pollar";
import { recordarConTope } from "../rutas-altas";
import { ESPERA_PENDIENTE_MAX_MS, MAX_INTENTOS_PENDIENTE, PASO_CONCILIADOR_MS, REINTENTO_PENDIENTE_MS, ponerAlDia, repararSinFicha, vueltaDelConciliador } from "./conciliacion";
import { Personas, SIN_CONCILIAR, huellaDeCorreo } from "./personas";
import { rellenarHuellas } from "./relleno-huellas";
import { crearTablasDeLlave } from "./tablas-llave";

/**
 * El regalo es uno por correo entre los dos caminos: el de la llave (la persona, con su huella) y el del proveedor
 * (`/v1/alta/gratis`, que con la llave prendida lee la ficha de la persona y mira la misma huella). En los dos órdenes, con la
 * ficha buena, sin correo, sin la ficha (el regalo sale igual y queda pendiente) y con los pendientes que concilian el
 * conciliador de fondo y el relleno de la ruta de administración.
 */

/** Sin tope por minuto en el turno, donde la prueba no lo mira. */
const SIN_TOPE_POR_MINUTO = { porMinuto: 1_000, fondoPorMinuto: 1_000 };

const SECRETO = "c".repeat(40);
const huellaDe = (correo: string) => huellaDeCorreo(correo, SECRETO);
const FRENOS = { dia: 30, hora: 10 };
const P = `v1:${"a1".repeat(32)}`;

function montar(opciones: OpcionesDelMontaje = { huellaDeCorreo: huellaDe }) {
  const m = montarAltas({}, opciones);
  crearTablasDeLlave(m.sql);
  const personas = new Personas(m.sql, m.cupos);
  /** Una persona del proveedor con su billetera en la sesión (así su cuenta no se pide a `users`) y su ficha con este correo. */
  const delProveedor = (usuario: string, correo: string | null) => {
    const cuenta = Keypair.random().publicKey();
    m.pm.sesiones.set(tokenDe(usuario), { usuario, wallet: { publicKey: cuenta } });
    m.pm.billeteras.set(usuario, cuenta);
    m.pm.fichas.set(usuario, { email: correo });
    return { usuario, token: tokenDe(usuario), cuenta };
  };
  /** El regalo de la persona de la llave con este correo. */
  const regaloDeLlave = async (correo: string, persona = P) => personas.darRegalo({ persona, huella: await huellaDe(correo), sorteos: 3, dias: 60, frenos: FRENOS, cerrado: false }, m.hora());
  const derechoDelProveedor = (usuario: string) => m.sql.exec("SELECT sorteos, pagador FROM derechos WHERE ref = ?", `gratis:${usuario}`).toArray();
  const unicos = () => m.sql.exec("SELECT camino, quien, ref FROM regalos_unicos ORDER BY creado, quien").toArray();
  const pedidosDeFicha = () => m.pm.llamadas.filter((l) => l === "/v3/users").length;
  /** El id del derecho del regalo del proveedor de esta persona. */
  const idDe = (usuario: string) => Number(m.sql.exec("SELECT id FROM derechos WHERE ref = ?", `gratis:${usuario}`).toArray()[0]?.id);
  /** El relleno, con el mismo turno de fichas que el regalo de las altas. */
  const rellenar = (datos: unknown = { despues: 0, cuantos: 10 }) =>
    rellenarHuellas(
      { sql: m.sql, altas: m.altas, ficha: (u) => (m.pollar as NonNullable<typeof m.pollar>).fichaDelRegalo(u, "relleno-huellas"), huellaDe, turno: m.turno, reloj: m.hora, registrar: (ev, d) => void m.anotado.push([ev, d]) },
      datos,
    );
  /** Una vuelta del conciliador de fondo, con el mismo turno de fichas que el regalo de las altas. */
  const conciliar = () =>
    vueltaDelConciliador({
      sql: m.sql,
      ficha: (u) => (m.pollar as NonNullable<typeof m.pollar>).fichaDelRegalo(u, "conciliar-huella"),
      huellaDe,
      turno: m.turno,
      reloj: m.hora,
      registrar: (ev, d) => void m.anotado.push([ev, d]),
    });
  /** La cuenta guardada es la misma que contar de una vez. */
  const cuentaBien = () => expect(ponerAlDia(m.sql)).toBe(Number(m.sql.exec(`SELECT COUNT(*) AS n ${SIN_CONCILIAR}`).toArray()[0]?.n));
  return { m, personas, delProveedor, regaloDeLlave, derechoDelProveedor, unicos, pedidosDeFicha, idDe, rellenar, conciliar, cuentaBien };
}

describe("el regalo único entre la llave y el proveedor", () => {
  it("la llave primero: el proveedor activa igual pero no regala, con la causa otro-camino", async () => {
    const e = montar();
    expect(await e.regaloDeLlave("ana.perez@gmail.com")).toMatchObject({ dado: true });
    const ana = e.delProveedor("usr_ana", "AnaPerez+sorteos@gmail.com");
    const r = await e.m.gratis(ana.token);
    expect(r).toMatchObject({ estado: 200, cuerpo: { ok: true, regalo: "lleno", sorteosSumados: 0 } });
    expect(e.derechoDelProveedor("usr_ana")).toEqual([]);
    expect(e.m.cupos.altaDe("usr_ana")).not.toBeNull();
    expect(e.m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "otro-camino" }]);
    expect(e.unicos()).toEqual([{ camino: "llave", quien: P, ref: `llave-gratis:${P}` }]);
  });

  it("el proveedor primero: la huella queda guardada en la misma jugada y la llave contesta otro-camino", async () => {
    const e = montar();
    const ana = e.delProveedor("usr_ana", "ana.perez@gmail.com");
    expect(await e.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado", sorteosSumados: 3 } });
    expect(e.derechoDelProveedor("usr_ana")).toEqual([{ sorteos: 3, pagador: null }]);
    expect(e.unicos()).toEqual([{ camino: "proveedor", quien: "usr_ana", ref: "gratis:usr_ana" }]);
    expect(await e.regaloDeLlave("anaperez@gmail.com")).toEqual({ dado: false, motivo: "otro-camino" });
    // Otra persona del proveedor con el mismo correo tampoco recibe otro.
    const otra = e.delProveedor("usr_ana_2", "ANAPEREZ@gmail.com");
    expect(await e.m.gratis(otra.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno" } });
    expect(e.derechoDelProveedor("usr_ana_2")).toEqual([]);
  });

  it("sin correo en la ficha (o sin su fila): el regalo del proveedor sale sin huella, con su fila de marca, y queda anotado", async () => {
    const e = montar();
    const ana = e.delProveedor("usr_ana", null);
    expect(await e.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(e.m.anotado).toContainEqual(["regalo-sin-huella", { motivo: "sin-correo" }]);
    expect(e.unicos()).toEqual([{ camino: "proveedor-sin-correo", quien: "usr_ana", ref: "gratis:usr_ana" }]);
    expect(e.m.sql.exec("SELECT huella FROM regalos_unicos").toArray()).toEqual([{ huella: "sin-correo|gratis:usr_ana" }]);
    // La marca no cuenta como regalo sin huella: no hay correo que buscar.
    expect(e.personas.regalosSinHuella()).toBe(0);
    // Sin su fila en el proveedor, igual.
    const beto = e.delProveedor("usr_beto", "beto@example.org");
    e.m.pm.billeteras.delete("usr_beto");
    expect(await e.m.gratis(beto.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(e.unicos().map((u) => u.camino)).toEqual(["proveedor-sin-correo", "proveedor-sin-correo"]);
  });

  it("con la ficha pasajera: el regalo sale igual, como sin la llave, y queda pendiente; el conciliador le deja su huella después", async () => {
    const e = montar();
    const ana = e.delProveedor("usr_ana", "ana@example.org");
    e.m.pm.usersCaido = true;
    expect(await e.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { ok: true, regalo: "dado", sorteosSumados: 3 } });
    expect(e.derechoDelProveedor("usr_ana")).toEqual([{ sorteos: 3, pagador: null }]);
    expect(e.m.anotado).toContainEqual(["regalo-pendiente", { motivo: "sin-ficha" }]);
    expect(e.m.anotado.some(([ev]) => ev === "alta-bienvenida-llena")).toBe(false);
    expect(e.m.pendientesAvisados()).toBe(1);
    // Sin su fila: pendiente, y mientras tanto el regalo de la llave está cerrado para todos.
    expect(e.unicos()).toEqual([]);
    expect(e.personas.regalosSinHuella()).toBe(1);
    e.cuentaBien();
    expect(await e.regaloDeLlave("carla@example.org", `v1:${"c3".repeat(32)}`)).toEqual({ dado: false, motivo: "cerrado" });
    // El conciliador, pasada la pausa: su huella, y la llave vuelve a regalar (a ese correo, nunca otro).
    e.m.pm.usersCaido = false;
    e.m.mover(30_000);
    expect(await e.conciliar()).toBeNull();
    expect(e.unicos()).toEqual([{ camino: "proveedor", quien: "usr_ana", ref: "gratis:usr_ana" }]);
    expect(e.personas.regalosSinHuella()).toBe(0);
    e.cuentaBien();
    expect(await e.regaloDeLlave("ana@example.org")).toEqual({ dado: false, motivo: "otro-camino" });
    expect(await e.regaloDeLlave("carla@example.org", `v1:${"c3".repeat(32)}`)).toMatchObject({ dado: true });
  });

  it("con un 429 o una respuesta que no se entiende del proveedor, también sale y queda pendiente: nunca se pierde", async () => {
    for (const falla of ["429", "forma", "403"] as const) {
      const e = montar();
      const ana = e.delProveedor("usr_ana", "ana@example.org");
      e.m.pm.usersFalla = falla;
      expect(await e.m.gratis(ana.token), falla).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
      expect(e.derechoDelProveedor("usr_ana"), falla).toEqual([{ sorteos: 3, pagador: null }]);
      expect(e.unicos(), falla).toEqual([]);
      expect(e.personas.regalosSinHuella(), falla).toBe(1);
    }
  });

  it("tras una ficha que el proveedor no pudo dar, nadie pide otra por 30 segundos, y los regalos salen igual, pendientes", async () => {
    const e = montar();
    const [ana, beto, carla, dani] = ["usr_ana", "usr_beto", "usr_carla", "usr_dani"].map((u) => e.delProveedor(u, `${u}@example.org`));
    e.m.pm.usersCaido = true;
    await e.m.gratis(ana!.token);
    expect(e.pedidosDeFicha()).toBe(1);
    e.m.pm.usersCaido = false;
    // Otra persona, enseguida: ni se pregunta, y su regalo sale igual, pendiente.
    expect(await e.m.gratis(beto!.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(e.pedidosDeFicha()).toBe(1);
    e.m.mover(29_999);
    expect(await e.m.gratis(carla!.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(e.pedidosDeFicha()).toBe(1);
    e.m.mover(1);
    expect(await e.m.gratis(dani!.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(e.pedidosDeFicha()).toBe(2);
    // Tres pendientes; la de la ficha leída ya tiene su huella.
    expect(e.personas.regalosSinHuella()).toBe(3);
    expect(e.unicos()).toEqual([{ camino: "proveedor", quien: "usr_dani", ref: "gratis:usr_dani" }]);
    e.cuentaBien();
  });

  it("la ficha se pide solo si el regalo saldría: con el regalo cerrado o un freno lleno, ni se pregunta", async () => {
    const cerrado = montar();
    cerrado.m.cupos.fijarAjuste("bienvenida_cerrada", "1", cerrado.m.hora());
    const ana = cerrado.delProveedor("usr_ana", "ana@example.org");
    expect(await cerrado.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno" } });
    expect(cerrado.m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "cerrado" }]);
    expect(cerrado.pedidosDeFicha()).toBe(0);
    const frenado = montar();
    frenado.m.cupos.fijarAjuste("bienvenida_hora", "1", frenado.m.hora());
    const uno = frenado.delProveedor("usr_uno", "uno@example.org");
    const dos = frenado.delProveedor("usr_dos", "dos@example.org");
    expect(await frenado.m.gratis(uno.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(frenado.pedidosDeFicha()).toBe(1);
    expect(await frenado.m.gratis(dos.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno" } });
    expect(frenado.m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "hora" }]);
    expect(frenado.pedidosDeFicha()).toBe(1);
  });

  it("la ficha se pide con el mismo costo que mira la jugada que escribe: en la franja del alta que nace, frena el margen con su causa", async () => {
    const e = montar();
    // 300 de base, el alta (30), los 3 sorteos (120) y el margen (3.000), menos uno: la jugada que escribe frena por el margen
    // (el alta que nace la cuenta el piso). Sin la llave pasa lo mismo; con la llave, la causa es la misma, nunca la ficha.
    e.m.pm.creditos = 300 + 30 + 120 + 3000 - 1;
    const ana = e.delProveedor("usr_ana", "ana@example.org");
    expect(await e.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno" } });
    expect(e.m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "margen" }]);
    expect(e.pedidosDeFicha()).toBe(1);
    // Con un crédito más, sale, igual que sin la llave.
    const beto = e.delProveedor("usr_beto", "beto@example.org");
    e.m.pm.creditos = 300 + 30 + 30 + 120 + 3000;
    e.m.mover(60_000);
    expect(await e.m.gratis(beto.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    // Y sin la llave, en la misma franja, el regalo tampoco sale: la llave no niega nada que hoy se dé.
    const sin = montar({});
    sin.m.pm.creditos = 300 + 30 + 120 + 3000 - 1;
    expect(await sin.m.gratis(sin.delProveedor("usr_ana", "ana@example.org").token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno" } });
    expect(sin.m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "margen" }]);
  });

  it("la pausa se cuenta desde que salió la ficha que falló, no desde que volvió", async () => {
    const e = montar();
    const ana = e.delProveedor("usr_ana", "ana@example.org");
    const beto = e.delProveedor("usr_beto", "beto@example.org");
    // Una ficha que tarda 10 s y vuelve con un 503: la pausa termina 30 s después de que salió.
    e.m.pm.usersCaido = true;
    e.m.pm.usersDemora = 10_000;
    await e.m.gratis(ana.token);
    e.m.pm.usersCaido = false;
    e.m.pm.usersDemora = 0;
    e.m.mover(19_999);
    // En la pausa no se pregunta: el regalo sale igual, pendiente.
    expect(await e.m.gratis(beto.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(e.pedidosDeFicha()).toBe(1);
    e.m.mover(1);
    const carla = e.delProveedor("usr_carla", "carla@example.org");
    expect(await e.m.gratis(carla.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(e.pedidosDeFicha()).toBe(2);
    expect(e.unicos()).toEqual([{ camino: "proveedor", quien: "usr_carla", ref: "gratis:usr_carla" }]);
  });

  it("dos pedidos a la vez de la misma persona piden una sola ficha", async () => {
    const e = montar();
    const ana = e.delProveedor("usr_ana", "ana@example.org");
    let soltar: () => void = () => {};
    e.m.pm.usersEsperan = new Promise<void>((ok) => {
      soltar = ok;
    });
    const dos = [e.m.gratis(ana.token), e.m.gratis(ana.token)];
    await hasta(() => e.pedidosDeFicha() === 1);
    soltar();
    const regalos = (await Promise.all(dos)).map((r) => (r.cuerpo as { regalo: string }).regalo).sort();
    expect(regalos).toEqual(["dado", "ya"]);
    expect(e.pedidosDeFicha()).toBe(1);
  });

  it("quien vuelve mientras se calcula su huella (la ficha ya volvió) comparte esa lectura: no pide otra ficha", async () => {
    let soltarHuella: () => void = () => {};
    const huellaEspera = new Promise<void>((ok) => {
      soltarHuella = ok;
    });
    const e = montar({
      huellaDeCorreo: async (correo) => {
        await huellaEspera;
        return huellaDe(correo);
      },
    });
    const ana = e.delProveedor("usr_ana", "ana@example.org");
    let soltarFicha: () => void = () => {};
    e.m.pm.usersEsperan = new Promise<void>((ok) => {
      soltarFicha = ok;
    });
    const primero = e.m.gratis(ana.token);
    await hasta(() => e.pedidosDeFicha() === 1);
    // La ficha vuelve; la huella todavía no está.
    soltarFicha();
    for (let i = 0; i < 5; i++) await new Promise((ok) => setTimeout(ok, 1));
    const segundo = e.m.gratis(ana.token);
    for (let i = 0; i < 5; i++) await new Promise((ok) => setTimeout(ok, 1));
    soltarHuella();
    const regalos = (await Promise.all([primero, segundo])).map((r) => (r.cuerpo as { regalo: string }).regalo).sort();
    expect(regalos).toEqual(["dado", "ya"]);
    expect(e.pedidosDeFicha()).toBe(1);
  });

  it("en un evento, con el tope de fichas en vuelo lleno, nadie espera ni se queda sin regalo: las demás salen pendientes", async () => {
    const e = montar();
    let soltar: () => void = () => {};
    e.m.pm.usersEsperan = new Promise<void>((ok) => {
      soltar = ok;
    });
    const tres = ["usr_1", "usr_2", "usr_3"].map((u) => e.m.gratis(e.delProveedor(u, `${u}@example.org`).token));
    await hasta(() => e.pedidosDeFicha() === 3);
    // Doce personas más, a la vez: ninguna pide su ficha y todas reciben su regalo.
    const sala = Array.from({ length: 12 }, (_, i) => e.delProveedor(`usr_sala_${i}`, `sala${i}@example.org`));
    for (const p of sala) expect(await e.m.gratis(p.token), p.usuario).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(e.pedidosDeFicha()).toBe(3);
    expect(e.m.pendientesAvisados()).toBe(12);
    soltar();
    for (const r of await Promise.all(tres)) expect(r).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(e.personas.regalosSinHuella()).toBe(12);
    e.cuentaBien();
  });

  it("quien ya tuvo su regalo por el otro camino: el estado se lo deja de ofrecer y no se le vuelve a pedir la ficha", async () => {
    const e = montar();
    expect(await e.regaloDeLlave("ana@example.org")).toMatchObject({ dado: true });
    const ana = e.delProveedor("usr_ana", "ana@example.org");
    // Antes de saber su correo, el estado lo ofrece (no se pide una ficha solo para mirar).
    expect((await e.m.estado(ana.token)).cuerpo).toMatchObject({ bienvenida: { estado: "lista" } });
    expect(e.pedidosDeFicha()).toBe(0);
    expect(await e.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno" } });
    expect(e.pedidosDeFicha()).toBe(1);
    // Ahora se sabe: llena, sin pedir otra ficha, y así sigue pasados los 5 minutos de la memoria de siempre.
    expect((await e.m.estado(ana.token)).cuerpo).toMatchObject({ bienvenida: { estado: "llena" } });
    e.m.mover(6 * 60_000);
    expect((await e.m.estado(ana.token)).cuerpo).toMatchObject({ bienvenida: { estado: "llena" } });
    expect(await e.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno" } });
    expect(e.pedidosDeFicha()).toBe(1);
    // Se recuerda un día: pasado, el estado vuelve a ofrecerlo (sin ficha no se sabe) y un pedido la vuelve a leer.
    e.m.mover(24 * 3_600_000);
    expect((await e.m.estado(ana.token)).cuerpo).toMatchObject({ bienvenida: { estado: "lista" } });
    await e.m.gratis(ana.token);
    expect(e.pedidosDeFicha()).toBe(2);
    // Otra persona, con otro correo, lo sigue viendo como siempre.
    const beto = e.delProveedor("usr_beto", "beto@example.org");
    expect((await e.m.estado(beto.token)).cuerpo).toMatchObject({ bienvenida: { estado: "lista" } });
  });

  it("lo que se supo de la ficha se recuerda 5 minutos por persona: otra vuelta dentro de ese rato no pregunta de nuevo", async () => {
    for (const [espera, fichas] of [
      [60_000, 1],
      [5 * 60_000, 2],
    ] as const) {
      const e = montar();
      // En la franja del alta que nace, la ficha se lee y el regalo frena por el margen: queda para otra vuelta.
      e.m.pm.creditos = 300 + 30 + 120 + 3000 - 1;
      const ana = e.delProveedor("usr_ana", "ana@example.org");
      expect(await e.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "lleno" } });
      expect(e.pedidosDeFicha()).toBe(1);
      // Con más créditos (el saldo se vuelve a leer pasado su minuto), el regalo sale: con la huella recordada o pedida de nuevo.
      e.m.pm.creditos += 1000;
      e.m.mover(espera);
      // Una huella recordada que no tuvo el regalo por otro camino no lo cierra: el estado lo ofrece.
      expect((await e.m.estado(ana.token)).cuerpo, String(espera)).toMatchObject({ bienvenida: { estado: "lista" } });
      expect(await e.m.gratis(ana.token), String(espera)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
      expect(e.pedidosDeFicha(), String(espera)).toBe(fichas);
    }
  });

  it("un regalo de antes de la llave (sin huella): el relleno lo completa y la llave ya no regala; otra vez no cambia nada", async () => {
    const antes = montar({});
    const ana = antes.delProveedor("usr_ana", "ana@example.org");
    expect(await antes.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    // Sin la llave, ni se pidió la ficha ni se escribió una huella.
    expect(antes.pedidosDeFicha()).toBe(0);
    expect(antes.unicos()).toEqual([]);
    expect(await antes.rellenar()).toMatchObject({ estado: 200, cuerpo: { guardados: 1 } });
    expect(await antes.rellenar()).toMatchObject({ estado: 200, cuerpo: { vistos: 1, guardados: 0 } });
    expect(await antes.regaloDeLlave("ana@example.org")).toEqual({ dado: false, motivo: "otro-camino" });
  });

  it("quien ya recibió su regalo no hace pedir la ficha", async () => {
    const e = montar();
    const ana = e.delProveedor("usr_ana", "ana@example.org");
    await e.m.gratis(ana.token);
    expect(e.pedidosDeFicha()).toBe(1);
    expect(await e.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "ya" } });
    expect(e.pedidosDeFicha()).toBe(1);
  });
});

describe("la jugada de la bienvenida con lo que se sabe del correo", () => {
  const base = (usuario: string, correo?: CorreoDelRegalo) => ({
    usuario,
    cuenta: null,
    sorteos: 3,
    dias: 60,
    pausada: false,
    activar: () => true,
    regalar: (): CausaRegalo | null => null,
    ...(correo === undefined ? {} : { correo }),
  });

  it("sin la ficha leída sale igual y queda en la cuenta de pendientes en la misma jugada; sin correo, con su marca; con la huella, con su fila", () => {
    const e = montar();
    const T = e.m.hora();
    expect(e.m.altas.darBienvenida(base("usr_1", "pendiente"), T)).toEqual({ ok: true, regalo: "dado", sorteosSumados: 3, altaNueva: true, causa: null });
    expect(e.derechoDelProveedor("usr_1")).toEqual([{ sorteos: 3, pagador: null }]);
    // La cuenta guardada ya lo tiene, sin que nadie la ponga al día.
    expect(e.m.sql.exec("SELECT valor FROM conciliacion WHERE clave = 'pendientes'").toArray()).toEqual([{ valor: 1 }]);
    expect(e.m.sql.exec("SELECT ref FROM regalos_pendientes").toArray()).toEqual([{ ref: "gratis:usr_1" }]);
    // Un freno que para gana: su causa, y nada pendiente.
    expect(e.m.altas.darBienvenida({ ...base("usr_3", "pendiente"), regalar: () => "dia" }, T)).toMatchObject({ regalo: "lleno", causa: "dia" });
    expect(e.m.altas.darBienvenida({ ...base("usr_7", "pendiente"), regalar: () => "margen" }, T)).toMatchObject({ regalo: "lleno", causa: "margen" });
    expect(e.m.altas.darBienvenida(base("usr_4", "sin-correo"), T)).toMatchObject({ regalo: "dado" });
    expect(e.m.altas.darBienvenida(base("usr_5", { huella: `c1:${"5".repeat(64)}` }), T)).toMatchObject({ regalo: "dado" });
    expect(e.m.sql.exec("SELECT valor FROM conciliacion WHERE clave = 'pendientes'").toArray()).toEqual([{ valor: 1 }]);
    // Sin nada del correo (la llave apagada), como siempre: no toca la cuenta (la pone al día quien la mira).
    expect(e.m.altas.darBienvenida(base("usr_6"), T)).toMatchObject({ regalo: "dado" });
    expect(e.m.sql.exec("SELECT valor FROM conciliacion WHERE clave = 'pendientes'").toArray()).toEqual([{ valor: 1 }]);
    expect(e.personas.regalosSinHuella()).toBe(2);
    e.cuentaBien();
    expect(e.unicos()).toEqual([
      { camino: "proveedor-sin-correo", quien: "usr_4", ref: "gratis:usr_4" },
      { camino: "proveedor", quien: "usr_5", ref: "gratis:usr_5" },
    ]);
  });
});

describe("recordarConTope", () => {
  it("guarda lo nuevo al final y, con el tope lleno, saca lo más viejo", () => {
    const m = new Map<string, number>();
    recordarConTope(m, "a", 1, 2);
    recordarConTope(m, "b", 2, 2);
    recordarConTope(m, "c", 3, 2);
    expect([...m.keys()]).toEqual(["b", "c"]);
    // Lo que se vuelve a guardar pasa al final.
    recordarConTope(m, "b", 4, 2);
    recordarConTope(m, "d", 5, 2);
    expect([...m.entries()]).toEqual([
      ["b", 4],
      ["d", 5],
    ]);
  });
});

describe("el relleno de las huellas de los regalos de antes", () => {
  it("por lotes: el sin correo con su marca, el correo repetido con su fila propia y lo pasajero para otra vuelta; termina con faltan en 0", async () => {
    const e = montar({ topesDelTurno: SIN_TOPE_POR_MINUTO });
    for (const [usuario, correo] of [
      ["usr_1", "uno@example.org"],
      ["usr_2", null],
      ["usr_3", "tres@example.org"],
      ["usr_4", "UNO@example.org"],
    ] as const) {
      const p = e.delProveedor(usuario, correo);
      await e.m.gratis(p.token);
    }
    expect(e.personas.regalosSinHuella()).toBe(4);
    const primero = await e.rellenar({ despues: 0, cuantos: 2 });
    expect(primero.cuerpo).toEqual({ vistos: 2, guardados: 1, sinCorreo: 1, pasajeras: 0, repetidas: 0, faltan: 2, siguiente: e.idDe("usr_2") });
    // Una ficha pasajera corta el lote, arma la pausa y el siguiente pedido empieza por ese regalo.
    e.m.pm.usersCaido = true;
    const segundo = await e.rellenar({ despues: primero.cuerpo.siguiente, cuantos: 2 });
    expect(segundo.cuerpo).toEqual({ vistos: 1, guardados: 0, sinCorreo: 0, pasajeras: 1, repetidas: 0, faltan: 2, siguiente: e.idDe("usr_2") });
    // En la pausa no se pide nada, aunque el proveedor ya ande.
    e.m.pm.usersCaido = false;
    const fichasEnPausa = e.pedidosDeFicha();
    expect((await e.rellenar({ despues: segundo.cuerpo.siguiente, cuantos: 2 })).cuerpo).toEqual({ vistos: 0, guardados: 0, sinCorreo: 0, pasajeras: 0, repetidas: 0, faltan: 2, siguiente: e.idDe("usr_2") });
    expect(e.pedidosDeFicha()).toBe(fichasEnPausa);
    // Pasada la pausa, sigue desde ahí: el correo repetido deja su fila propia y no falta ninguno.
    e.m.mover(30_000);
    expect((await e.rellenar({ despues: segundo.cuerpo.siguiente, cuantos: 10 })).cuerpo).toEqual({ vistos: 2, guardados: 1, sinCorreo: 0, pasajeras: 0, repetidas: 1, faltan: 0, siguiente: null });
    expect(e.unicos()).toEqual([
      { camino: "proveedor", quien: "usr_1", ref: "gratis:usr_1" },
      { camino: "proveedor-sin-correo", quien: "usr_2", ref: "gratis:usr_2" },
      { camino: "proveedor", quien: "usr_3", ref: "gratis:usr_3" },
      { camino: "proveedor-repetido", quien: "usr_4", ref: "gratis:usr_4" },
    ]);
    expect(e.personas.regalosSinHuella()).toBe(0);
    // La fila propia no pisa la huella de la primera, y la llave sigue sin regalar a ese correo.
    expect(e.m.sql.exec("SELECT huella FROM regalos_unicos WHERE quien = 'usr_4'").toArray()[0]?.huella).toBe(`${await huellaDe("uno@example.org")}|gratis:usr_4`);
    expect(await e.regaloDeLlave("uno@example.org")).toEqual({ dado: false, motivo: "otro-camino" });
    // Una vuelta entera más no pide nada ni cambia nada.
    const fichasAntes = e.pedidosDeFicha();
    expect((await e.rellenar()).cuerpo).toEqual({ vistos: 4, guardados: 0, sinCorreo: 0, pasajeras: 0, repetidas: 0, faltan: 0, siguiente: null });
    expect(e.pedidosDeFicha()).toBe(fichasAntes);
  });

  it("una vuelta del relleno olvidada no da dos regalos: mientras quede uno sin conciliar, el de la llave espera, para todos", async () => {
    const e = montar({});
    const P2 = `v1:${"b2".repeat(32)}`;
    // La primera vuelta, con la llave todavía apagada.
    await e.m.gratis(e.delProveedor("usr_uno", "uno@example.org").token);
    await e.rellenar();
    expect(await e.regaloDeLlave("beto@example.org", P2)).toMatchObject({ dado: true });
    // Un regalo del proveedor dado después, sin huella, y nadie corrió la segunda vuelta.
    await e.m.gratis(e.delProveedor("usr_ana", "ana@example.org").token);
    expect(e.personas.regalosSinHuella()).toBe(1);
    expect(await e.regaloDeLlave("ana@example.org")).toEqual({ dado: false, motivo: "cerrado" });
    expect(await e.regaloDeLlave("carla@example.org", `v1:${"c3".repeat(32)}`)).toEqual({ dado: false, motivo: "cerrado" });
    // Con una ficha pasajera, sigue esperando.
    e.m.pm.usersCaido = true;
    expect((await e.rellenar()).cuerpo).toMatchObject({ pasajeras: 1, faltan: 1 });
    expect(await e.regaloDeLlave("ana@example.org")).toEqual({ dado: false, motivo: "cerrado" });
    // La segunda vuelta, pasada la pausa, lo concilia: a ese correo, nunca otro; a otro correo, sí.
    e.m.pm.usersCaido = false;
    e.m.mover(30_000);
    expect((await e.rellenar()).cuerpo).toMatchObject({ faltan: 0 });
    expect(await e.regaloDeLlave("ana@example.org")).toEqual({ dado: false, motivo: "otro-camino" });
    expect(await e.regaloDeLlave("carla@example.org", `v1:${"c3".repeat(32)}`)).toMatchObject({ dado: true });
  });

  it("un regalo del proveedor cuyo correo ya tuvo el de la llave queda como repetido, y la bitácora lo cuenta aparte", async () => {
    const e = montar({});
    expect(await e.regaloDeLlave("ana@example.org")).toMatchObject({ dado: true });
    const ana = e.delProveedor("usr_ana", "ana@example.org");
    await e.m.gratis(ana.token);
    expect((await e.rellenar()).cuerpo).toMatchObject({ guardados: 0, repetidas: 1, faltan: 0 });
    expect(e.m.anotado).toContainEqual(["relleno-huellas", { vistos: 1, guardados: 0, sinCorreo: 0, pasajeras: 0, repetidas: 1, repetidasConLlave: 1, faltan: 0, cortado: 0 }]);
    expect(e.m.anotado).toContainEqual(["regalo-de-mas", { camino: "llave", origen: "relleno" }]);
    expect(e.personas.regalosSinHuella()).toBe(0);
  });

  describe("con fichas a pedido", () => {
    const OK = (correo: string): FichaDelRegalo => ({ ok: true, correo });
    const PASAJERA: FichaDelRegalo = { ok: false, falla: "pasajera" };
    const LIMITE: FichaDelRegalo = { ok: false, falla: "limite" };
    /** Cinco regalos del proveedor de antes y un relleno con las fichas que se digan, anotando a quién se le pidió. */
    async function conFichas(fichas: Record<string, FichaDelRegalo | (() => Promise<FichaDelRegalo>)>) {
      const e = montar({ topesDelTurno: SIN_TOPE_POR_MINUTO });
      for (const u of ["u1", "u2", "u3", "u4", "u5"]) await e.m.gratis(e.delProveedor(u, `${u}@example.org`).token);
      const pedidas: string[] = [];
      const rellenar = (datos: unknown) =>
        rellenarHuellas(
          {
            sql: e.m.sql,
            altas: e.m.altas,
            ficha: async (u) => {
              pedidas.push(u);
              const f = fichas[u];
              return typeof f === "function" ? f() : (f ?? OK(`${u}@example.org`));
            },
            huellaDe,
            turno: e.m.turno,
            reloj: e.m.hora,
          },
          datos,
        );
      return { e, pedidas, rellenar };
    }

    it("al primer 429 corta ahí, arma la pausa y el siguiente pedido empieza por ese regalo", async () => {
      const { e, pedidas, rellenar } = await conFichas({ u2: LIMITE });
      expect((await rellenar({ despues: 0, cuantos: 10 })).cuerpo).toEqual({ vistos: 2, guardados: 1, sinCorreo: 0, pasajeras: 1, repetidas: 0, faltan: 4, siguiente: e.idDe("u1") });
      expect(pedidas).toEqual(["u1", "u2"]);
      expect(e.m.turno.pausado()).toBe(true);
    });

    it("la pausa que arma el relleno la comparte el regalo de las altas (sale pendiente, sin pedir), y la de las altas frena el relleno", async () => {
      const a = await conFichas({ u1: PASAJERA });
      await a.rellenar({ despues: 0, cuantos: 10 });
      // Una persona nueva, enseguida: su regalo sale igual, pendiente, y no se pide su ficha.
      const fichas = a.e.pedidosDeFicha();
      const nueva = a.e.delProveedor("usr_nueva", "nueva@example.org");
      const conLlave = montarAltas({}, { huellaDeCorreo: huellaDe, turnoDeFichas: a.e.m.turno, sql: a.e.m.sql });
      conLlave.pm.sesiones.set(tokenDe("usr_nueva"), { usuario: "usr_nueva", wallet: { publicKey: nueva.cuenta } });
      conLlave.pm.billeteras.set("usr_nueva", nueva.cuenta);
      conLlave.pm.fichas.set("usr_nueva", { email: "nueva@example.org" });
      expect(await conLlave.gratis(nueva.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
      expect(conLlave.pm.llamadas.filter((l) => l === "/v3/users")).toEqual([]);
      expect(conLlave.pendientesAvisados()).toBe(1);
      expect(a.e.pedidosDeFicha()).toBe(fichas);
      // Al revés: una ficha que el regalo de las altas no pudo leer pone en pausa al relleno.
      const b = montar();
      for (const u of ["usr_w1", "usr_w2"]) await montarYDar(b, u);
      b.m.pm.usersCaido = true;
      await b.m.gratis(b.delProveedor("usr_falla", "falla@example.org").token);
      b.m.pm.usersCaido = false;
      const antes = b.pedidosDeFicha();
      expect((await b.rellenar()).cuerpo).toMatchObject({ vistos: 0, siguiente: 0 });
      expect(b.pedidosDeFicha()).toBe(antes);
    });

    it("con el tope de fichas en vuelo lleno, el relleno no pide y corta", async () => {
      const { e, pedidas, rellenar } = await conFichas({});
      // Tres fichas de las altas en vuelo, que todavía no volvieron.
      let soltar: () => void = () => {};
      const colgadas = new Promise<FichaDelRegalo>((ok) => {
        soltar = () => ok(OK("x@example.org"));
      });
      const enVuelo = ["a", "b", "c"].map((u) => e.m.turno.ficha(u, () => colgadas));
      expect(enVuelo).not.toContain(null);
      expect((await rellenar({ despues: 0, cuantos: 10 })).cuerpo).toMatchObject({ vistos: 0, siguiente: 0, faltan: 5 });
      expect(pedidas).toEqual([]);
      soltar();
      await Promise.all(enVuelo);
      expect((await rellenar({ despues: 0, cuantos: 10 })).cuerpo).toMatchObject({ vistos: 5, guardados: 5, faltan: 0 });
    });

    it("con una ficha del relleno en vuelo, el regalo de las altas sigue teniendo sus lugares: el fondo nunca ocupa más de uno", async () => {
      let soltar: () => void = () => {};
      const espera = new Promise<void>((ok) => {
        soltar = ok;
      });
      const { e, rellenar } = await conFichas({
        u1: async () => {
          await espera;
          return OK("u1@example.org");
        },
      });
      const lote = rellenar({ despues: 0, cuantos: 10 });
      await hasta(() => e.m.turno.volando === 1);
      // Dos altas con la llave, a la vez: las dos piden su ficha y salen con su huella.
      const conLlave = montarAltas({}, { huellaDeCorreo: huellaDe, turnoDeFichas: e.m.turno, sql: e.m.sql });
      const dos = ["usr_x", "usr_y"].map((u) => {
        const cuenta = Keypair.random().publicKey();
        conLlave.pm.sesiones.set(tokenDe(u), { usuario: u, wallet: { publicKey: cuenta } });
        conLlave.pm.billeteras.set(u, cuenta);
        conLlave.pm.fichas.set(u, { email: `${u}@example.org` });
        return conLlave.gratis(tokenDe(u));
      });
      for (const r of await Promise.all(dos)) expect(r).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
      expect(conLlave.pm.llamadas.filter((l) => l === "/v3/users")).toHaveLength(2);
      expect(conLlave.pendientesAvisados()).toBe(0);
      soltar();
      expect((await lote).cuerpo).toMatchObject({ vistos: 5, guardados: 5, faltan: 0 });
    });

    it("dos rellenos a la vez: el segundo contesta 409 y el primero termina; después se puede otra vez", async () => {
      let soltar: () => void = () => {};
      const espera = new Promise<void>((ok) => {
        soltar = ok;
      });
      const { rellenar } = await conFichas({
        u1: async () => {
          await espera;
          return OK("u1@example.org");
        },
      });
      const primero = rellenar({ despues: 0, cuantos: 10 });
      expect(await rellenar({ despues: 0, cuantos: 10 })).toEqual({ estado: 409, cuerpo: { motivo: "relleno-en-curso" } });
      soltar();
      expect((await primero).cuerpo).toMatchObject({ vistos: 5, guardados: 5, faltan: 0 });
      expect((await rellenar({ despues: 0, cuantos: 10 })).estado).toBe(200);
    });

    it("si otro dejó la fila mientras se esperaba la ficha, no se pisa ni se cuenta como repetida", async () => {
      const { e, rellenar } = await conFichas({
        u1: async () => {
          // Mientras la ficha está en vuelo, otro relleno deja la fila de ese regalo (acá, una marca: otra clave, el mismo ref).
          e.m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('sin-correo|gratis:u1', 'proveedor-sin-correo', 'u1', 'gratis:u1', 1)");
          return OK("u1@example.org");
        },
      });
      expect((await rellenar({ despues: 0, cuantos: 1 })).cuerpo).toMatchObject({ vistos: 1, guardados: 0, repetidas: 0 });
      expect(e.m.sql.exec("SELECT COUNT(*) AS n FROM regalos_unicos WHERE ref = 'gratis:u1'").toArray()).toEqual([{ n: 1 }]);
    });

    it("una huella que ya es de la misma persona (por otra fila suya) no se cuenta como repetida", async () => {
      const { e, rellenar } = await conFichas({});
      e.m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'u1', 'gratis:u1-otra', 1)", await huellaDe("u1@example.org"));
      expect((await rellenar({ despues: 0, cuantos: 1 })).cuerpo).toMatchObject({ vistos: 1, guardados: 0, repetidas: 0 });
    });
  });

  it("con el tope del minuto, el relleno corta y deja el resto de las fichas del minuto para las altas", async () => {
    const e = montar({});
    for (const u of ["u1", "u2", "u3", "u4", "u5", "u6"]) await e.m.gratis(e.delProveedor(u, `${u}@example.org`).token);
    // Cuatro fichas de fondo por minuto: el quinto regalo espera al minuto que viene.
    expect((await e.rellenar({ despues: 0, cuantos: 10 })).cuerpo).toMatchObject({ vistos: 4, guardados: 4, faltan: 2, siguiente: e.idDe("u4") });
    expect(e.m.turno.hayLugar("alta")).toBe(true);
    e.m.mover(60_000);
    expect((await e.rellenar({ despues: e.idDe("u4"), cuantos: 10 })).cuerpo).toMatchObject({ vistos: 2, guardados: 2, faltan: 0, siguiente: null });
  });

  it("un pedido sin la forma: 400 forma, sin leer nada; hasta 10 por pedido", async () => {
    const e = montar({});
    for (const datos of [{}, { despues: 0, cuantos: 11 }, { despues: -1, cuantos: 1 }, { despues: 0, cuantos: 1, otro: 1 }, { despues: "0", cuantos: 1 }, null]) {
      expect(await e.rellenar(datos), JSON.stringify(datos)).toEqual({ estado: 400, cuerpo: { motivo: "forma" } });
    }
    expect(e.pedidosDeFicha()).toBe(0);
    expect((await e.rellenar({ despues: 0, cuantos: 10 })).estado).toBe(200);
  });
});

describe("el conciliador de fondo", () => {
  /** Tres regalos pendientes: el primero con la ficha caída (arma la pausa) y dos más durante la pausa. */
  async function conTresPendientes() {
    const e = montar();
    const personas = ["usr_ana", "usr_beto", "usr_carla"].map((u) => e.delProveedor(u, `${u}@example.org`));
    e.m.pm.usersCaido = true;
    for (const p of personas) expect(await e.m.gratis(p.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    e.m.pm.usersCaido = false;
    expect(e.personas.regalosSinHuella()).toBe(3);
    return e;
  }

  it("de a uno por vuelta, como fondo, con la pausa del turno, hasta que no queda ninguno y la llave vuelve a regalar", async () => {
    const e = await conTresPendientes();
    const inicio = e.m.hora();
    // En la pausa no pide: vuelve cuando el turno tenga lugar.
    const fichas = e.pedidosDeFicha();
    expect(await e.conciliar()).toBe(inicio + 30_000);
    expect(e.pedidosDeFicha()).toBe(fichas);
    e.m.mover(30_000);
    expect(await e.conciliar()).toBe(e.m.hora() + PASO_CONCILIADOR_MS);
    expect(e.unicos()).toEqual([{ camino: "proveedor", quien: "usr_ana", ref: "gratis:usr_ana" }]);
    expect(e.personas.regalosSinHuella()).toBe(2);
    expect(await e.regaloDeLlave("otra@example.org", `v1:${"d4".repeat(32)}`)).toEqual({ dado: false, motivo: "cerrado" });
    e.m.mover(PASO_CONCILIADOR_MS);
    expect(await e.conciliar()).toBe(e.m.hora() + PASO_CONCILIADOR_MS);
    e.m.mover(PASO_CONCILIADOR_MS);
    expect(await e.conciliar()).toBeNull();
    expect(e.unicos().map((u) => u.quien)).toEqual(["usr_ana", "usr_beto", "usr_carla"]);
    expect(e.pedidosDeFicha()).toBe(fichas + 3);
    expect(e.m.anotado.filter(([ev]) => ev === "conciliar-regalo").map(([, d]) => d)).toEqual([
      { resultado: "guardado", quedan: 2 },
      { resultado: "guardado", quedan: 1 },
      { resultado: "guardado", quedan: 0 },
    ]);
    e.cuentaBien();
    expect(await e.regaloDeLlave("otra@example.org", `v1:${"d4".repeat(32)}`)).toMatchObject({ dado: true });
    // Sin pendientes, una vuelta no pide nada.
    expect(await e.conciliar()).toBeNull();
    expect(e.pedidosDeFicha()).toBe(fichas + 3);
  });

  it("un pendiente cuyo correo ya tuvo el regalo de la llave fue uno de más: queda anotado y no se le quita nada a nadie", async () => {
    const e = montar();
    expect(await e.regaloDeLlave("ana@example.org")).toMatchObject({ dado: true });
    // Alguien arma la pausa y, durante ella, la misma persona entra por el proveedor: su regalo sale sin poder mirar su correo.
    e.m.pm.usersCaido = true;
    await e.m.gratis(e.delProveedor("usr_x", "x@example.org").token);
    e.m.pm.usersCaido = false;
    const ana = e.delProveedor("usr_ana", "Ana@example.org");
    expect(await e.m.gratis(ana.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    e.m.mover(30_000);
    await e.conciliar();
    e.m.mover(PASO_CONCILIADOR_MS);
    expect(await e.conciliar()).toBeNull();
    expect(e.m.anotado).toContainEqual(["regalo-de-mas", { camino: "llave", origen: "conciliador" }]);
    expect(e.m.anotado).toContainEqual(["conciliar-regalo", { resultado: "repetida-con-llave", quedan: 0 }]);
    // Los dos regalos siguen ahí.
    expect(e.derechoDelProveedor("usr_ana")).toEqual([{ sorteos: 3, pagador: null }]);
    expect(e.m.sql.exec("SELECT sorteos FROM derechos WHERE ref = ?", `llave-gratis:${P}`).toArray()).toEqual([{ sorteos: 3 }]);
    expect(e.unicos().filter((u) => u.quien === "usr_ana")).toEqual([{ camino: "proveedor-repetido", quien: "usr_ana", ref: "gratis:usr_ana" }]);
    e.cuentaBien();
  });

  it("una ficha que no se puede leer se vuelve a intentar cada vez más espaciada, y no frena a los demás", async () => {
    const e = montar({});
    for (const u of ["usr_rara", "usr_bien"]) await e.m.gratis(e.delProveedor(u, `${u}@example.org`).token);
    const T = e.m.hora();
    const turno = new TurnoDeFichas(e.m.hora);
    const vuelta = () =>
      vueltaDelConciliador({
        sql: e.m.sql,
        ficha: async (u) => (u === "usr_rara" ? { ok: false, falla: "pasajera" } : { ok: true, correo: `${u}@example.org` }),
        huellaDe,
        turno,
        reloj: e.m.hora,
      });
    const rara = () => e.m.sql.exec("SELECT intentos, proximo FROM regalos_pendientes WHERE ref = 'gratis:usr_rara'").toArray()[0];
    // La primera vez falla: espera un minuto, y la pausa del turno, 30 s.
    expect(await vuelta()).toBe(T + 30_000);
    expect(rara()).toEqual({ intentos: 1, proximo: T + REINTENTO_PENDIENTE_MS });
    // Pasada la pausa, el otro no espera a la rara.
    e.m.mover(30_000);
    expect(await vuelta()).toBe(T + REINTENTO_PENDIENTE_MS);
    expect(e.unicos().map((u) => u.quien)).toEqual(["usr_bien"]);
    // La rara, otra vez: ahora espera el doble.
    e.m.mover(30_000);
    expect(await vuelta()).toBe(e.m.hora() + 2 * REINTENTO_PENDIENTE_MS);
    expect(rara()).toEqual({ intentos: 2, proximo: e.m.hora() + 2 * REINTENTO_PENDIENTE_MS });
    expect(e.personas.regalosSinHuella()).toBe(1);
    e.cuentaBien();
  });

  /** Un pendiente cuya ficha falla siempre, y una vuelta del conciliador sin pausa del turno (la prueba no la mira). */
  async function conUnaRara() {
    const e = montar({});
    await e.m.gratis(e.delProveedor("usr_rara", "rara@example.org").token);
    const anotado: Array<[string, Record<string, string | number> | undefined]> = [];
    const turno = new TurnoDeFichas(e.m.hora, { ...SIN_TOPE_POR_MINUTO, pausaMs: 0 });
    const vuelta = () =>
      vueltaDelConciliador({ sql: e.m.sql, ficha: async () => ({ ok: false, falla: "pasajera" }), huellaDe, turno, reloj: e.m.hora, registrar: (ev, d) => void anotado.push([ev, d]) });
    return { e, anotado, vuelta };
  }

  it(`sale de la cuenta sin ficha solo con ${MAX_INTENTOS_PENDIENTE} fallas y 6 horas desde la primera, las dos cosas, y la llave vuelve a regalar`, async () => {
    const { e, anotado, vuelta } = await conUnaRara();
    const primera = e.m.hora();
    let fallas = 0;
    for (;;) {
      const proximo = await vuelta();
      fallas++;
      if (proximo === null) break;
      // Mientras siga en la cuenta, no se cumplen las dos cosas: con las 8 fallas (unas 2 horas) todavía espera.
      expect(fallas < MAX_INTENTOS_PENDIENTE || e.m.hora() - primera < ESPERA_PENDIENTE_MAX_MS, `falla ${fallas}`).toBe(true);
      expect(e.personas.regalosSinHuella()).toBe(1);
      e.m.mover((proximo as number) - e.m.hora());
    }
    expect(fallas).toBeGreaterThan(MAX_INTENTOS_PENDIENTE);
    expect(e.m.hora() - primera).toBeGreaterThanOrEqual(ESPERA_PENDIENTE_MAX_MS);
    expect(e.unicos()).toEqual([{ camino: "proveedor-sin-ficha", quien: "usr_rara", ref: "gratis:usr_rara" }]);
    expect(e.m.sql.exec("SELECT huella FROM regalos_unicos").toArray()).toEqual([{ huella: "sin-ficha|gratis:usr_rara" }]);
    expect(anotado).toContainEqual(["regalo-sin-ficha", { origen: "conciliador" }]);
    expect(anotado).toContainEqual(["conciliar-regalo", { resultado: "sin-ficha", quedan: 0 }]);
    expect(e.personas.regalosSinHuella()).toBe(0);
    e.cuentaBien();
    expect(await e.regaloDeLlave("otra@example.org", `v1:${"d4".repeat(32)}`)).toMatchObject({ dado: true });
  });

  it("el relleno repara un regalo que salió sin ficha, cuando su ficha ya se lee", async () => {
    const { e, vuelta } = await conUnaRara();
    for (let i = 0; i < 20; i++) {
      const proximo = await vuelta();
      if (proximo === null) break;
      e.m.mover(proximo - e.m.hora());
    }
    expect(e.unicos()).toEqual([{ camino: "proveedor-sin-ficha", quien: "usr_rara", ref: "gratis:usr_rara" }]);
    // El proveedor ya contesta: el relleno cambia la marca por su huella.
    expect((await e.rellenar()).cuerpo).toMatchObject({ vistos: 1, guardados: 1, pasajeras: 0, faltan: 0 });
    expect(e.unicos()).toEqual([{ camino: "proveedor", quien: "usr_rara", ref: "gratis:usr_rara" }]);
    expect(await e.regaloDeLlave("rara@example.org")).toEqual({ dado: false, motivo: "otro-camino" });
    // Otra vuelta no cambia nada.
    expect((await e.rellenar()).cuerpo).toMatchObject({ vistos: 1, guardados: 0 });
  });

  it("si su ficha todavía no se lee, la marca queda y el relleno sigue con el próximo: uno roto no lo traba", async () => {
    const { e, vuelta } = await conUnaRara();
    for (let i = 0; i < 20; i++) {
      const proximo = await vuelta();
      if (proximo === null) break;
      e.m.mover(proximo - e.m.hora());
    }
    // Otro regalo, pendiente, después del roto.
    await e.m.gratis(e.delProveedor("usr_otro", "otro@example.org").token);
    e.m.pm.usersCaido = true;
    // La ficha del roto falla (arma la pausa) y el otro queda para el pedido que sigue, que empieza después del roto.
    const primero = await e.rellenar();
    expect(primero.cuerpo).toMatchObject({ vistos: 1, guardados: 0, pasajeras: 1, faltan: 1, siguiente: e.idDe("usr_rara") });
    expect(e.unicos().map((u) => u.camino)).toEqual(["proveedor-sin-ficha"]);
    e.m.pm.usersCaido = false;
    e.m.mover(30_000);
    expect((await e.rellenar({ despues: primero.cuerpo.siguiente, cuantos: 10 })).cuerpo).toMatchObject({ vistos: 1, guardados: 1, faltan: 0, siguiente: null });
  });

  it("si mientras su ficha fallaba otro le dejó su fila, sale de la lista sin marca sin ficha", async () => {
    const e = montar({});
    await e.m.gratis(e.delProveedor("usr_rara", "rara@example.org").token);
    const turno = new TurnoDeFichas(e.m.hora, { ...SIN_TOPE_POR_MINUTO, pausaMs: 0 });
    const ficha = async (): Promise<FichaDelRegalo> => {
      e.m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('sin-correo|gratis:usr_rara', 'proveedor-sin-correo', 'usr_rara', 'gratis:usr_rara', 1)");
      return { ok: false, falla: "pasajera" };
    };
    expect(await vueltaDelConciliador({ sql: e.m.sql, ficha, huellaDe, turno, reloj: e.m.hora })).toBeNull();
    expect(e.unicos()).toEqual([{ camino: "proveedor-sin-correo", quien: "usr_rara", ref: "gratis:usr_rara" }]);
    expect(e.personas.regalosSinHuella()).toBe(0);
    e.cuentaBien();
  });

  it("si mientras se lee la ficha para reparar otro ya le dejó su fila de verdad, no se pisa ni se repite", async () => {
    const e = montar({});
    await e.m.gratis(e.delProveedor("usr_rara", "rara@example.org").token);
    e.m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('sin-ficha|gratis:usr_rara', 'proveedor-sin-ficha', 'usr_rara', 'gratis:usr_rara', 1)");
    const huella = (await huellaDe("rara@example.org")) as string;
    const turno = new TurnoDeFichas(e.m.hora, SIN_TOPE_POR_MINUTO);
    const ficha = async (): Promise<FichaDelRegalo> => {
      // Mientras tanto, otro cambia la marca por su huella.
      e.m.sql.exec("DELETE FROM regalos_unicos WHERE huella = 'sin-ficha|gratis:usr_rara'");
      e.m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'usr_rara', 'gratis:usr_rara', 1)", huella);
      return { ok: true, correo: "rara@example.org" };
    };
    expect(await repararSinFicha({ sql: e.m.sql, ficha, huellaDe, turno, reloj: e.m.hora }, { usuario: "usr_rara", creado: 1 })).toBe("ya-tenia");
    expect(e.unicos()).toEqual([{ camino: "proveedor", quien: "usr_rara", ref: "gratis:usr_rara" }]);
  });

  it("con 6 horas desde la primera falla pero menos de 8 fallas, sigue en la cuenta", async () => {
    const { e, vuelta } = await conUnaRara();
    expect(await vuelta()).not.toBeNull();
    e.m.mover(ESPERA_PENDIENTE_MAX_MS);
    expect(await vuelta()).not.toBeNull();
    expect(e.personas.regalosSinHuella()).toBe(1);
    expect(e.unicos()).toEqual([]);
    e.cuentaBien();
  });
});

/** Espera (en el reloj de verdad, de a poco) a que se cumpla algo que depende de pedidos en vuelo. */
async function hasta(cumplido: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !cumplido(); i++) await new Promise((ok) => setTimeout(ok, 1));
  expect(cumplido()).toBe(true);
}

/** Un regalo del proveedor dado con la llave apagada (sin huella) a una persona nueva del montaje. */
async function montarYDar(e: ReturnType<typeof montar>, usuario: string): Promise<void> {
  const sinLlave = montarAltas({}, { sql: e.m.sql, turnoDeFichas: e.m.turno });
  const p = { usuario, token: tokenDe(usuario), cuenta: Keypair.random().publicKey() };
  sinLlave.pm.sesiones.set(p.token, { usuario, wallet: { publicKey: p.cuenta } });
  sinLlave.pm.billeteras.set(usuario, p.cuenta);
  await sinLlave.gratis(p.token);
}
