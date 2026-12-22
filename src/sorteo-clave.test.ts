import { afterEach, describe, expect, it } from "vitest";
import { esAmigoSecreto } from "./modos/amigo";
import { esOrdenDeTurnos } from "./modos/turnos";
import { ElSorteoEsDeUnEvento, claveDelSorteo, esDeUnEvento, esLaTandaDeLaPantalla, estaSellado, hayUnEventoEnPantalla, laListaDeLaPantallaEs, numeroALaVista, numeroEnLaV2 } from "./sorteo-clave";
import { pudoQuedarEnElAire } from "./ui/marca-del-camino";
import { claveDelSello, delSello } from "./ui/espectadores-de-la-sala";
import { sinSelloAhora } from "./ui/sin-sello-textos";

const TANDA = { evento: "ab".repeat(32), tanda: 3, sala: 100_001n };

describe("qué sorteo es una lista cerrada", () => {
  it("de la v2, es su número", () => {
    const f = { raffleId: 7n };
    expect(claveDelSorteo(f)).toEqual({ contrato: "v2", texto: "7", numero: 7n });
    expect([estaSellado(f), esDeUnEvento(f), numeroEnLaV2(f), numeroALaVista(f)]).toEqual([true, false, 7n, 7n]);
  });

  it("de la v3, son el evento y la tanda, y no tiene número en la v2", () => {
    const f = { v3: TANDA };
    expect(claveDelSorteo(f)).toEqual({ contrato: "v3", texto: `${TANDA.evento}:3`, evento: TANDA.evento, tanda: 3 });
    expect([estaSellado(f), esDeUnEvento(f), numeroEnLaV2(f), numeroALaVista(f)]).toEqual([true, true, undefined, 100_001n]);
    // Todas las tandas de un evento tienen la misma sala: la clave de cada una es distinta igual.
    expect(claveDelSorteo({ v3: { ...TANDA, tanda: 4 } })?.texto).not.toBe(claveDelSorteo(f)?.texto);
  });

  it("la sala falta hasta que la red contesta, y sigue estando sellada", () => {
    const f = { v3: { evento: TANDA.evento, tanda: 1 } };
    expect([estaSellado(f), numeroALaVista(f)]).toEqual([true, undefined]);
  });

  it("con las dos cosas manda la v3: nunca se le pregunta a la v2 por ese número", () => {
    const f = { raffleId: 7n, v3: TANDA };
    expect([claveDelSorteo(f)?.contrato, numeroEnLaV2(f), numeroALaVista(f)]).toEqual(["v3", undefined, 100_001n]);
  });

  it("sin sello, o sin lista, no es ninguno", () => {
    for (const f of [{}, { raffleId: undefined }, null, undefined]) {
      expect([claveDelSorteo(f), estaSellado(f), esDeUnEvento(f), numeroEnLaV2(f), numeroALaVista(f)]).toEqual([null, false, false, undefined, undefined]);
    }
  });
});

describe("lo que se pregunta por el sello", () => {
  it("se siguió sin sello solo si no está en ningún contrato", () => {
    expect(sinSelloAhora({ sinSello: true })).toBe(true);
    expect(sinSelloAhora({ sinSello: true, raffleId: 7n })).toBe(false);
    expect(sinSelloAhora({ sinSello: true, v3: TANDA })).toBe(false);
    expect(sinSelloAhora({ v3: TANDA })).toBe(false);
  });

  it("los celulares que miran se anotan por el número de la v2, nunca por la sala de la v3", () => {
    expect(claveDelSello({ raffleId: 7n }, "testnet", "CVIEJO")).toBe("testnet:CVIEJO:7");
    expect(claveDelSello({ v3: TANDA }, "testnet", "CVIEJO")).toBeNull();
    expect(delSello({ v3: TANDA }, "testnet", "CVIEJO")).toBeNull();
  });

  it("una tanda donde salen todos no es un orden de turnos ni un Amigo secreto", () => {
    const turnos = { prize: "Turnos de limpieza" };
    const amigo = { prize: "Amigo secreto" };
    expect(esOrdenDeTurnos(turnos, 3, 3)).toBe(true);
    expect(esAmigoSecreto(amigo, 3, 3)).toBe(true);
    expect(esOrdenDeTurnos({ ...turnos, v3: TANDA }, 3, 3)).toBe(false);
    expect(esAmigoSecreto({ ...amigo, v3: TANDA }, 3, 3)).toBe(false);
    expect([esOrdenDeTurnos(null, 3, 3), esAmigoSecreto(undefined, 3, 3), esOrdenDeTurnos(turnos, 4, 3)]).toEqual([false, false, false]);
  });
});

describe("la guarda", () => {
  afterEach(() => laListaDeLaPantallaEs(() => null));

  it("mira la lista que está en la pantalla en ese momento", () => {
    let f: { raffleId?: bigint; v3?: typeof TANDA } | null = null;
    laListaDeLaPantallaEs(() => f);
    expect(hayUnEventoEnPantalla()).toBe(false);
    f = { raffleId: 7n };
    expect(hayUnEventoEnPantalla()).toBe(false);
    f = { v3: TANDA };
    expect(hayUnEventoEnPantalla()).toBe(true);
  });

  it("decide por lo que se le pide a la v2, y no por lo que haya en la pantalla", () => {
    const HUELLA = "cd".repeat(32);
    laListaDeLaPantallaEs(() => ({ listHash: HUELLA, v3: TANDA }));
    // La tanda de la pantalla: por su huella, o con la sala tomada por un número de la v2.
    expect(esLaTandaDeLaPantalla({ huella: HUELLA })).toBe(true);
    expect(esLaTandaDeLaPantalla({ numero: 100_001n })).toBe(true);
    // Otro sorteo de la v2, que todavía se está sellando o guardando.
    expect(esLaTandaDeLaPantalla({ huella: "ef".repeat(32) })).toBe(false);
    expect(esLaTandaDeLaPantalla({ numero: 7n })).toBe(false);
    expect(esLaTandaDeLaPantalla({ huella: "ef".repeat(32), numero: 7n })).toBe(false);
    // Sin sala todavía, un pedido sin número no es la tanda.
    laListaDeLaPantallaEs(() => ({ listHash: HUELLA, v3: { evento: TANDA.evento, tanda: 1 } }));
    expect(esLaTandaDeLaPantalla({ huella: undefined, numero: undefined })).toBe(false);
    // Con un sorteo de la v2 en la pantalla, o sin ninguno, nada es una tanda.
    laListaDeLaPantallaEs(() => ({ listHash: HUELLA, raffleId: 7n }));
    expect([esLaTandaDeLaPantalla({ huella: HUELLA }), esLaTandaDeLaPantalla({ numero: 7n })]).toEqual([false, false]);
    laListaDeLaPantallaEs(() => null);
    expect(esLaTandaDeLaPantalla({ huella: HUELLA, numero: 7n })).toBe(false);
  });

  it("lo que corta no mandó nada: quien graba no lo cuenta como un envío en el aire", () => {
    expect(pudoQuedarEnElAire(new ElSorteoEsDeUnEvento())).toBe(false);
  });
});
