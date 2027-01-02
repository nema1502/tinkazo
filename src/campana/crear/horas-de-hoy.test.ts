import { describe, expect, it } from "vitest";
import { formularioInicial, leerGuardado, reducir, type FormularioDeCampana } from "./estado";
import { ajustarHoras, fechaYHoraDe, hoyEn, hoyNoAlcanza, instanteDe, instantesDe, revisarHoras, sumarDias } from "./horas";

/** Elegir Hoy a cualquier hora: lo que se propone es de hoy, con lugar para anotarse, y nunca se cambia el día en silencio. */
const LA_PAZ = "America/La_Paz";
const HOY = "2026-11-18";
const DE_FABRICA = { abre: "10:00", cierra: "18:00", sorteo: "18:30" };
const a = (hora: string, zona = LA_PAZ, fecha = HOY): number => instanteDe(fecha, hora, zona) as number;
const horasDe = (f: { abre: string; cierra: string; sorteo: string }) => ({ abre: f.abre, cierra: f.cierra, sorteo: f.sorteo });
const inicial = (cambios: Partial<FormularioDeCampana> = {}, zona = LA_PAZ): FormularioDeCampana => ({ ...formularioInicial(zona, "abcd"), ...cambios });
const elegir = (f: FormularioDeCampana, fecha: string, ahora: number): FormularioDeCampana => reducir(f, { t: "fecha", valor: fecha, ahora });

describe("elegir Hoy", () => {
  it.each([
    ["08:00", "10:00", "18:00", "18:30"],
    ["11:02", "11:05", "19:05", "19:35"],
    ["17:45", "17:50", "23:00", "23:30"],
    ["21:00", "21:05", "23:00", "23:30"],
    ["22:20", "22:25", "23:00", "23:30"],
    ["22:48", "22:50", "23:20", "23:30"],
  ])("a las %s propone abrir %s, cerrar %s y sortear %s, todo hoy", (ahora, abre, cierra, sorteo) => {
    const f = elegir(inicial(), HOY, a(ahora));
    expect(horasDe(f)).toEqual({ abre, cierra, sorteo });
    expect(f.fecha).toBe(HOY);
    expect(revisarHoras(f, a(ahora))).toBeNull();
    expect(instantesDe(f)).toMatchObject({ cierraMasUno: false, sorteoMasUno: false });
  });

  it.each(["22:52", "23:20", "23:50", "23:57"])("a las %s ya no alcanza: el día y las horas quedan como estaban, y se dice", (ahora) => {
    const f = elegir(inicial(), HOY, a(ahora));
    expect([f.fecha, horasDe(f)]).toEqual([HOY, DE_FABRICA]);
    expect(hoyNoAlcanza(f, a(ahora))).toBe(true);
    expect(revisarHoras(f, a(ahora))).toEqual({ problema: "hoy-no-alcanza", donde: "ccp-abre" });
  });

  it.each([
    [LA_PAZ, HOY],
    // Los dos días del año en que cambia la hora, en tres zonas. En Santiago cambia a la medianoche.
    ["Europe/Madrid", "2026-10-25"],
    ["Europe/Madrid", "2027-03-28"],
    ["America/Santiago", "2027-04-03"],
    ["America/Santiago", "2027-09-04"],
    ["America/Santiago", "2027-09-05"],
    ["America/New_York", "2026-11-01"],
  ])("en %s, el %s, a cualquier hora: o es de hoy, en orden y con un rato para cada cosa, o dice que no alcanza", (zona, fecha) => {
    const desde = instanteDe(fecha, "01:00", zona) as number;
    let propuestas = 0;
    for (let ahora = desde; hoyEn(ahora, zona) === fecha; ahora += 7 * 60_000) {
      const f = elegir(inicial({}, zona), fecha, ahora);
      const cuando = fechaYHoraDe(ahora, zona).hora;
      if (hoyNoAlcanza(f, ahora)) {
        expect(cuando >= "22:50", cuando).toBe(true);
        continue;
      }
      propuestas++;
      const t = instantesDe(f);
      expect(revisarHoras(f, ahora), cuando).toBeNull();
      expect(fechaYHoraDe(t?.sorteoMs ?? 0, zona).fecha, cuando).toBe(fecha);
      expect(f.sorteo <= "23:30", cuando).toBe(true);
      expect((t?.cierraMs ?? 0) - (t?.abreMs ?? 0), cuando).toBeGreaterThanOrEqual(30 * 60_000);
      expect((t?.sorteoMs ?? 0) - (t?.cierraMs ?? 0), cuando).toBeGreaterThanOrEqual(10 * 60_000);
    }
    expect(propuestas).toBeGreaterThan(100);
  });

  it("con mucho rato escrito entre cerrar y sortear, se achican los dos en la misma medida", () => {
    const f = elegir(inicial({ abre: "09:00", cierra: "12:00", sorteo: "18:00" }), HOY, a("17:45"));
    expect(horasDe(f)).toEqual({ abre: "17:50", cierra: "19:45", sorteo: "23:30" });
  });
});

describe("una noche escrita a mano que cruza la medianoche", () => {
  const noche = { abre: "22:00", cierra: "01:00", sorteo: "01:30" };

  it("si todavía no abrió, no se toca", () => {
    expect(horasDe(elegir(inicial(noche), HOY, a("17:45")))).toEqual(noche);
  });

  it("si la hora de abrir ya pasó, cambia solo esa", () => {
    const f = elegir(inicial(noche), HOY, a("23:20"));
    expect(horasDe(f)).toEqual({ ...noche, abre: "23:25" });
    expect(revisarHoras(f, a("23:20"))).toBeNull();
    expect(horasDe(elegir(f, "2026-11-19", a("23:21")))).toEqual(noche);
  });
});

describe("un cierre de hoy muy tarde, escrito a mano", () => {
  const tarde = { abre: "22:45", cierra: "23:40", sorteo: "23:50" };

  it("con la hora de abrir recién pasada, lo que hay que corregir es esa: no manda a Mañana", () => {
    const f = inicial({ ...tarde, fecha: HOY });
    expect(hoyNoAlcanza(f, a("22:52"))).toBe(false);
    expect(revisarHoras(f, a("22:52"))).toEqual({ problema: "abre-pasada", donde: "ccp-abre" });
    const corregida = reducir(f, { t: "hora", cual: "abre", valor: "22:55" });
    expect(revisarHoras(corregida, a("22:52"))).toBeNull();
  });

  it("al tocar Hoy se corre solo la de abrir", () => {
    expect(horasDe(elegir(inicial(tarde), HOY, a("22:52")))).toEqual({ ...tarde, abre: "22:55" });
  });

  it("con el cierre también pasado, hoy ya no alcanza", () => {
    const f = inicial({ ...tarde, fecha: HOY });
    expect(revisarHoras(f, a("23:41"))).toEqual({ problema: "hoy-no-alcanza", donde: "ccp-abre" });
  });
});

describe("lo escrito a mano que todavía no pasó no se cambia", () => {
  const enMarcha = { abre: "14:00", cierra: "20:00", sorteo: "20:30" };

  it("con el evento en marcha, tocar Hoy cambia solo la hora de abrir", () => {
    const f = elegir(inicial(enMarcha), HOY, a("16:42"));
    expect(horasDe(f)).toEqual({ ...enMarcha, abre: "16:45" });
    expect(revisarHoras(f, a("16:42"))).toBeNull();
  });

  it.each([
    ["el cierre ya pasó", { abre: "10:00", cierra: "14:00", sorteo: "21:00" }, "15:00", { abre: "15:05", cierra: "17:15", sorteo: "21:00" }],
    ["al cierre le falta menos de media hora", { abre: "10:00", cierra: "14:00", sorteo: "14:30" }, "13:45", { abre: "13:50", cierra: "14:20", sorteo: "14:30" }],
    ["el sorteo es más tarde que lo que se propone", { abre: "10:00", cierra: "18:00", sorteo: "23:50" }, "17:45", { abre: "17:50", cierra: "21:20", sorteo: "23:50" }],
  ])("si %s, el sorteo queda como está y se acomoda el cierre", (_que, escrito, ahora, queda) => {
    const f = elegir(inicial(escrito), HOY, a(ahora));
    expect(horasDe(f)).toEqual(queda);
    expect(revisarHoras(f, a(ahora))).toBeNull();
  });

  it("si al sorteo también le falta muy poco, se corren las tres", () => {
    expect(horasDe(elegir(inicial({ abre: "10:00", cierra: "14:00", sorteo: "14:30" }), HOY, a("13:55")))).toEqual({ abre: "14:00", cierra: "18:00", sorteo: "18:30" });
  });

  it("un cierre escrito igual a la hora de abrir no se da por bueno", () => {
    const f = elegir(inicial({ abre: "10:00", cierra: "10:00", sorteo: "10:30" }), HOY, a("11:02"));
    expect(horasDe(f)).toEqual({ abre: "11:05", cierra: "19:05", sorteo: "19:35" });
  });
});

describe("un sorteo escrito a la medianoche", () => {
  it("si faltan pocos minutos para el cierre, cambia solo la hora de abrir", () => {
    const f = elegir(inicial({ abre: "20:00", cierra: "23:30", sorteo: "00:00" }), HOY, a("23:10"));
    expect(horasDe(f)).toEqual({ abre: "23:15", cierra: "23:30", sorteo: "00:00" });
    expect(revisarHoras(f, a("23:10"))).toBeNull();
  });

  it("con el cierre ya pasado propone terminar hoy, y si no hay lugar lo dice: nunca de madrugada ni al otro día", () => {
    const escrito = { abre: "12:00", cierra: "18:00", sorteo: "00:00" };
    const f = elegir(inicial(escrito), HOY, a("18:10"));
    expect(f.sorteo).toBe("23:30");
    expect(instantesDe(f)).toMatchObject({ cierraMasUno: false, sorteoMasUno: false });
    expect(revisarHoras(f, a("18:10"))).toBeNull();
    const tarde = elegir(inicial(escrito), HOY, a("23:05"));
    expect(horasDe(tarde)).toEqual(escrito);
    expect(hoyNoAlcanza(tarde, a("23:05"))).toBe(true);
  });
});

describe("los últimos minutos del día", () => {
  const noche = { abre: "22:55", cierra: "01:00", sorteo: "01:30" };

  it("una noche que sigue abierta no manda a Mañana: se abre a las 23:59", () => {
    const f = inicial({ ...noche, fecha: HOY });
    expect(revisarHoras(f, a("23:56"))).toEqual({ problema: "abre-pasada", donde: "ccp-abre" });
    const ajustada = elegir(inicial(noche), HOY, a("23:56"));
    expect(horasDe(ajustada)).toEqual({ ...noche, abre: "23:59" });
    expect(revisarHoras(ajustada, a("23:56"))).toBeNull();
  });

  it("a las 23:59 ya no queda ningún minuto de hoy", () => {
    expect(hoyNoAlcanza(inicial({ ...noche, fecha: HOY }), a("23:59"))).toBe(true);
  });

  it("con el cierre antes de la próxima hora de cinco, todavía alcanza con cambiar la de abrir", () => {
    const f = elegir(inicial({ abre: "22:00", cierra: "22:52", sorteo: "23:22" }), HOY, a("22:50"));
    expect(horasDe(f)).toEqual({ abre: "22:51", cierra: "22:52", sorteo: "23:22" });
    expect(revisarHoras(f, a("22:50"))).toBeNull();
  });
});

describe("cambiar de día después", () => {
  it("de Hoy a Mañana o a otro día vuelven las horas de antes, y otra vez Hoy propone lo de hoy", () => {
    const ahora = a("17:45");
    const hoy = elegir(inicial(), HOY, ahora);
    const manana = elegir(hoy, sumarDias(HOY, 1), ahora);
    expect(horasDe(manana)).toEqual(DE_FABRICA);
    expect(horasDe(elegir(manana, "2026-12-01", ahora))).toEqual(DE_FABRICA);
    expect(horasDe(elegir(manana, HOY, a("17:52")))).toEqual({ abre: "17:55", cierra: "23:00", sorteo: "23:30" });
  });

  it("tocar Hoy muchas veces no corre las horas", () => {
    let f = inicial();
    for (let i = 0; i < 5; i++) f = elegir(f, HOY, a("17:45"));
    expect(horasDe(f)).toEqual({ abre: "17:50", cierra: "23:00", sorteo: "23:30" });
  });

  it("después de tocar Hoy sin que alcance, Mañana queda con sus horas", () => {
    const f = elegir(elegir(inicial(), HOY, a("23:20")), sumarDias(HOY, 1), a("23:20"));
    expect(horasDe(f)).toEqual(DE_FABRICA);
    expect(revisarHoras(f, a("23:20"))).toBeNull();
  });

  it("si cambió una hora a mano, lo que se ve es lo suyo y no se le devuelve lo de antes", () => {
    const hoy = reducir(elegir(inicial(), HOY, a("17:45")), { t: "hora", cual: "sorteo", valor: "23:15" });
    expect(horasDe(elegir(hoy, sumarDias(HOY, 1), a("17:46")))).toEqual({ abre: "17:50", cierra: "23:00", sorteo: "23:15" });
  });

  it("lo guardado en el navegador también las recuerda, y un recuerdo mal escrito no rompe nada", () => {
    const hoy = elegir(inicial(), HOY, a("17:45"));
    const leido = leerGuardado(JSON.stringify(hoy)) as FormularioDeCampana;
    expect(horasDe(elegir(leido, sumarDias(HOY, 1), a("17:50")))).toEqual(DE_FABRICA);
    for (const horasDeAntes of [5, null, { abre: "10:00" }, { abre: "x", cierra: "18:00", sorteo: "18:30" }]) {
      expect(leerGuardado(JSON.stringify({ ...hoy, horasDeAntes })), JSON.stringify(horasDeAntes)).not.toHaveProperty("horasDeAntes");
    }
  });
});

it("ajustarHoras dice igual cuando no cambia nada", () => {
  expect(ajustarHoras({ ...DE_FABRICA, fecha: HOY, zona: LA_PAZ }, a("23:50"))).toEqual({ ...DE_FABRICA, ajustada: false });
});
