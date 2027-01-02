// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ENTRE_RENGLONES_DEL_PIE, altoDelLogo, disponer, LETRA_DEL_QR, letraDelQr, renglonesDelNombre, type Medir } from "./disposicion";

/** Una letra gruesa mide algo más de media altura. Alcanza para comprobar que todo entra. */
const medir: Medir = (texto, px) => [...texto].reduce((s, c) => s + (/[ilj.,' ]/.test(c) ? 0.3 : /[mwMW]/.test(c) ? 0.92 : 0.62), 0) * px;

const PANTALLAS: readonly [string, number, number][] = [
  ["celular chico", 320, 568], ["celular", 390, 844], ["celular bajo", 360, 640], ["celular acostado", 844, 390], ["celular chico acostado", 568, 320],
  ["tableta parada", 768, 1024], ["tableta", 1024, 768], ["laptop", 1366, 768], ["laptop con zoom", 683, 384], ["televisor", 1920, 1080], ["4K", 3840, 2160],
];
const NOMBRES = ["Ñ", "Ana Paz", "Ana Lucía Quispe Rojas", "María Fernanda Guadalupe Quispe Mamani Zurita", "Maximiliano_Alexander_Constantino_Rosario", "José de la Cruz y de los Santos del Valle Alto Montes de Oca"];

describe("dónde va cada cosa en la escena de quien ganó", () => {
  for (const [cual, W, H] of PANTALLAS) for (const conQr of [true, false]) it(`${cual} de ${W} por ${H}${conQr ? ", con el QR" : ""}: todo entra y nada se pisa`, () => {
    for (const nombre of NOMBRES) {
      const pie = "Salieron entre 2000 personas", d = disponer({ nombre, conQr, pie }, W, H, medir), { placa, botones, tarima, qr } = d;
      const dice = `${nombre} en ${W}x${H}`;
      // El nombre va entero, en sus renglones y adentro de la placa.
      expect(d.renglones.join("").split(" ").join(""), dice).toBe(nombre.split(" ").join(""));
      for (const r of d.renglones) expect(medir(r, d.g2), dice).toBeLessThanOrEqual(d.anchoLibre + 1);
      expect(d.nombreY + (d.renglones.length - 1) * d.g2 * 0.97, dice).toBeLessThanOrEqual(placa.y + placa.h);
      expect(d.nombreY - d.g2 * 0.75, dice).toBeGreaterThanOrEqual(placa.y + d.padY + d.g1 * 0.9);
      // Entre cuántos salió, en el celular parado: debajo del nombre, sin pisarlo y adentro de la placa.
      expect(d.pie !== null, dice).toBe(d.retrato);
      if (d.pie) {
        expect(d.pie.y - d.pie.px * 0.8, dice).toBeGreaterThan(d.nombreY + (d.renglones.length - 1) * d.g2 * 0.97);
        expect(d.pie.y, dice).toBeLessThan(placa.y + placa.h);
        expect(medir(pie, d.pie.px), dice).toBeLessThanOrEqual(d.anchoLibre + 1);
      }
      // La placa entra en la pantalla y deja libres los botones.
      expect(placa.x, dice).toBeGreaterThanOrEqual(0);
      expect(placa.x + placa.w, dice).toBeLessThanOrEqual(W);
      expect(placa.y + placa.h + d.canto, dice).toBeLessThanOrEqual(botones.y);
      expect(botones.y + botones.alto, dice).toBeLessThanOrEqual(H);
      // La persona, con los brazos y el premio arriba, no se corta.
      expect(tarima.y, dice).toBeGreaterThanOrEqual(0);
      expect(d.figura * 92, dice).toBeLessThanOrEqual(tarima.h);
      expect(d.figura * 76, dice).toBeLessThanOrEqual(W);
      expect(d.figura, dice).toBeGreaterThan(0.9);
      if (qr) {
        expect(qr.x + qr.w, dice).toBeLessThanOrEqual(placa.x + placa.w);
        expect(qr.y + qr.h, dice).toBeLessThanOrEqual(placa.y + placa.h);
        expect(placa.x + d.padX + d.anchoLibre, dice).toBeLessThanOrEqual(qr.x);
      }
    }
  });

  it("en un celular chico con la letra agrandada un premio largo va en tres renglones y se lee entero", () => {
    const premio = { rotulo: "Ganó", nombre: "Un fin de semana para dos personas en el Salar de Uyuni", cual: "" };
    for (const [W, H] of [[246, 437], [277, 492], [288, 513]] as const) {
      const d = disponer({ nombre: "Ana Rojas", conQr: true, premio }, W, H, medir), dice = `${W}x${H}`;
      expect(d.premio?.renglones.join(" "), dice).toBe(premio.nombre);
      expect(d.premio?.renglones, dice).toHaveLength(3);
      for (const r of d.premio?.renglones ?? []) expect(medir(r, d.premio?.px ?? 0), dice).toBeLessThanOrEqual(d.anchoLibre + 1);
      expect(d.tarima.y, dice).toBeGreaterThanOrEqual(0);
      expect(d.figura, dice).toBeGreaterThan(0.6);
    }
  });

  it("en un celular chico al 100 % un premio que no entra en dos renglones usa uno más antes que perder palabras, y si entra en dos queda como estaba", () => {
    const con = (nombre: string, W = 320, H = 568) => disponer({ nombre: "Ana Rojas", conQr: true, enElMundo: true, pie: "Salió entre 16 personas", premio: { rotulo: "Ganó", nombre, cual: "" } }, W, H, medir);
    const largo = "Un fin de semana para dos personas en el Salar de Uyuni con todo pago", d = con(largo);
    expect(d.premio?.renglones.join(" ")).toBe(largo);
    expect(d.premio?.renglones.length).toBeGreaterThan(2);
    expect(d.placa.y).toBeGreaterThanOrEqual(12 + 92 * d.escala);
    expect(d.placa.y + d.placa.h + d.canto).toBeLessThanOrEqual(d.botones.y);
    expect(con("Vale de compra en el supermercado de la esquina", 412, 785).premio?.renglones).toHaveLength(2);
  });

  it("un premio con dos espacios seguidos, o con uno duro, no cuelga la pantalla de quien ganó", () => {
    for (const nombre of ["Un fin de semana  para dos personas en el  Salar de Uyuni con todo  pago y la cena", "Un\u00a0fin de semana para dos\u00a0 personas en\u00a0el Salar de Uyuni con todo pago y la\u00a0cena", "  Vale   de   compra   en   el   supermercado   de   la   esquina   grande   por   100   Bs  "])
      for (const [W, H] of [[160, 284], [180, 320], [206, 392], [246, 437], [360, 640], [400, 180], [1366, 768]] as const) for (const conQr of [true, false]) {
        const van = disponer({ nombre: "Ana Rojas", conQr, enElMundo: true, premio: { rotulo: "Ganó", nombre, cual: "" } }, W, H, medir).premio?.renglones ?? [];
        for (const r of van) expect(r, `${W}x${H}`).toMatch(/^\S+(?: \S+)*$/);
        if (van.length) expect(nombre.trim().replace(/\s+/g, " ").endsWith((van.at(-1) as string).replace("…", "")), `${W}x${H}`).toBe(true);
      }
  });

  it("con el zoom al doble un premio largo no queda debajo del QR, y se lee entero o sin el medio, nunca sin el final", () => {
    for (const nombre of ["Un fin de semana para dos personas en el Salar de Uyuni", "Vale de compra en el supermercado de la esquina por 100 Bs", "Entrada doble para toda la familia al concierto de la plaza"]) for (const quien of ["Ana Rojas", "María de los Ángeles Fernández de Córdova"]) for (const [W, H] of [[180, 320], [206, 392], [187, 333], [195, 422]] as const) {
      const d = disponer({ nombre: quien, conQr: true, enElMundo: true, pie: "Salió entre 16 personas", premio: { rotulo: "Ganó", nombre, cual: "" } }, W, H, medir), dice = `${nombre} en ${W}x${H}, ${quien}`;
      expect(d.placa.y, dice).toBeGreaterThanOrEqual(12 + 92 * d.escala);
      expect(d.placa.y + d.placa.h + d.canto, dice).toBeLessThanOrEqual(d.botones.y);
      expect(d.premio?.px, dice).toBeGreaterThanOrEqual(16);
      // Entero o, si no hay lugar ni para eso, sin el medio: siempre se lee cómo empieza y cómo termina.
      const van = d.premio?.renglones ?? [];
      expect(nombre.startsWith(van[0] as string) && nombre.endsWith((van.at(-1) as string).replace("…", "")), dice).toBe(true);
      expect(van.length, dice).toBeGreaterThanOrEqual(2);
      for (const r of van) expect(medir(r, 16), dice).toBeLessThanOrEqual(d.anchoLibre + 1);
    }
  });

  it("en la pantalla más chica el premio no queda reducido a su final: se lee cómo empieza", () => {
    for (const [nombre, empieza] of [["Vale de compra en el supermercado de la esquina por 100 Bs", /^Vale de/], ["Un fin de semana para dos personas en el Salar de Uyuni", /^Un fin/]] as const) for (const quien of ["Ana Rojas", "María de los Ángeles Fernández de Córdova"]) for (const [W, H] of [[160, 284], [180, 320], [187, 333]] as const) {
      const d = disponer({ nombre: quien, conQr: true, enElMundo: true, pie: "Salió entre 16 personas", premio: { rotulo: "Ganó", nombre, cual: "" } }, W, H, medir), dice = `${nombre} en ${W}x${H}, ${quien}`;
      expect(d.premio?.renglones[0], dice).toMatch(empieza);
      expect(d.placa.y, dice).toBeGreaterThanOrEqual(12);
      expect(d.placa.y + d.placa.h + d.canto, dice).toBeLessThanOrEqual(d.botones.y);
    }
  });

  it("la tilde de Óscar, de Úrsula o la virgulilla de Ñusta nunca pisan el renglón de Ganó ni lo que se lleva", () => {
    for (const [cual, W, H] of PANTALLAS) for (const nombre of ["Óscar", "Úrsula Paz", "Ñusta Quispe", "Ana Óscar Rojas"]) for (const conQr of [true, false]) for (const premio of [null, { rotulo: "Ganó", nombre: "Bici", cual: "1 de 3" }, { rotulo: "Ganó", nombre: "Entrada doble para toda la familia al concierto de la plaza grande", cual: "" }]) {
      const d = disponer({ nombre, conQr, premio }, W, H, medir), dice = `${nombre} en ${cual}`;
      // Una mayúscula con tilde sube hasta 0,96 de la letra. Ganó no baja de su renglón, y una jota de su premio, un cuarto.
      const arriba = d.premio ? d.premio.y + (d.premio.renglones.length - 1) * d.premio.px * 1.15 : d.placa.y + d.padY + d.g1 * 0.95;
      expect(d.nombreY - d.g2 * 0.96, dice).toBeGreaterThanOrEqual(arriba);
      expect(d.nombreY + (d.renglones.length - 1) * d.g2 * 0.97, dice).toBeLessThanOrEqual(d.placa.y + d.placa.h - 1);
      expect(d.placa.y + d.placa.h + d.canto, dice).toBeLessThanOrEqual(d.botones.y);
      expect(d.tarima.y, dice).toBeGreaterThanOrEqual(0);
      if (d.qr) expect(d.qr.y, dice).toBeGreaterThanOrEqual(d.placa.y);
    }
    // Sin tilde arriba, todo queda como estaba.
    const de = (nombre: string): number => disponer({ nombre, conQr: false }, 390, 844, medir).placa.h;
    expect(de("Óscar")).toBeGreaterThan(de("Oscar"));
    expect(de("Andrés")).toBe(de("Andres"));
  });

  it("si lo de abajo ocupa más de lo que la escena reserva, el nombre sube y nada lo tapa", () => {
    for (const [cual, W, H] of PANTALLAS) for (const nombre of NOMBRES) {
      const abajo = Math.round(H * 0.42), d = disponer({ nombre, conQr: false, pie: "Salió entre 18 personas", abajo }, W, H, medir), dice = `${cual}, ${nombre}`;
      expect(d.placa.y + d.placa.h + d.canto, dice).toBeLessThanOrEqual(H - abajo);
      expect(d.placa.y, dice).toBeGreaterThan(0);
      expect(d.tarima.y, dice).toBeGreaterThanOrEqual(0);
      // Si ocupa menos, todo queda como estaba.
      expect(disponer({ nombre, conQr: false, abajo: 10 }, W, H, medir)).toEqual(disponer({ nombre, conQr: false }, W, H, medir));
    }
  });

  it("en el mundo del juego la placa se achica, pero al lado del QR siempre queda lugar para Comprobalo y entre cuántos salió", () => {
    for (const [cual, W, H] of PANTALLAS.filter(([, w, a]) => w > a)) for (const nombre of ["Ñ", "Ana Paz", "Ana Lucía Quispe Rojas"]) for (const premio of [null, { rotulo: "Ganó", nombre: "Entrada doble al concierto", cual: "1 de 3" }]) {
      const d = disponer({ nombre, conQr: true, enElMundo: true, premio }, W, H, medir), libre = d.anchoLibre - Math.max(...d.renglones.map((r) => medir(r, d.g2)));
      // Solo un nombre que ya usa toda la pantalla se queda sin ese lugar.
      if (d.placa.w < W - 2 * d.lado - 1) expect(libre, `${nombre} en ${cual}`).toBeGreaterThan(letraDelQr(H) * LETRA_DEL_QR);
      expect(d.placa.w).toBeLessThanOrEqual(W - 2 * d.lado + 0.01);
    }
    const suya = disponer({ nombre: "Ana Paz", conQr: true, enElMundo: true }, 1920, 1080, medir).placa.w;
    expect(suya).toBeLessThan(1500);
  });

  it("con la pantalla acostada dice qué tapan arriba el aviso del ejemplo y el logo", () => {
    const de = (o: object, W = 1366, H = 768) => disponer({ nombre: "Ana Paz", conQr: false, enElMundo: true, ...o }, W, H, medir).esquinas[0];
    expect(de({})).toBeUndefined();
    expect(de({ ejemplo: true })!.w).toBeGreaterThan(1366 * 0.38);
    expect(de({ ejemplo: true, logo: true })!.h).toBeGreaterThan(de({ logo: true })!.h);
    // Parada ya se le guarda el lugar arriba de todo.
    expect(de({ ejemplo: true }, 390, 844)).toBeUndefined();
  });

  it("con el celular parado, el QR y Cerrar tienen su lugar: tapaban caras del público", () => {
    for (const [W, H] of [[360, 640], [390, 844], [412, 915], [768, 1024], [1080, 1920]] as const) {
      const d = disponer({ nombre: "Ana Paz", conQr: true, enElMundo: true }, W, H, medir), qr = 12 + 92 * d.escala;
      expect(Math.min(d.esquinas[0]!.w, d.esquinas[0]!.h), `${W}x${H}`).toBeGreaterThan(qr);
      // Cerrar mide 48 y empieza a 12.
      expect(d.tarima.y, `${W}x${H}`).toBeGreaterThanOrEqual(60);
      expect(disponer({ nombre: "Ana Paz", conQr: false, enElMundo: true }, W, H, medir).esquinas, `${W}x${H}`).toEqual([]);
      // Sin el mundo del juego atrás no hay público que tapar.
      expect(disponer({ nombre: "Ana Paz", conQr: true }, W, H, medir).esquinas, `${W}x${H}`).toEqual([]);
    }
  });

  it("en un teléfono con muesca, Cerrar y el QR empiezan más abajo y la gente también: les tapaban la cara", () => {
    for (const [W, H, muesca] of [[375, 812, 47], [390, 844, 47], [393, 852, 59], [402, 874, 62], [440, 956, 62]] as const) {
      const de = (o: object) => disponer({ nombre: "Ana Paz", conQr: true, enElMundo: true, premio: { rotulo: "Se lleva", nombre: "Bici", cual: "" }, ...o }, W, H, medir), con = de({ muesca }), sin = de({});
      expect(con.tarima.y, `Cerrar en ${W}x${H}`).toBeGreaterThanOrEqual(muesca + 48);
      expect(con.esquinas[0]!.h, `el QR en ${W}x${H}`).toBeGreaterThan(muesca + 92 * con.escala);
      expect(con.esquinas[0]!.w).toBe(sin.esquinas[0]!.w);
      // Sin muesca, o con una que no llega a los botones, nada se mueve.
      for (const poca of [0, 12]) expect(de({ muesca: poca })).toEqual(sin);
    }
  });

  it("lo que se le dice en grande a quien ganó también empieza debajo de la muesca y del renglón de los botones", () => {
    for (const [W, H, muesca] of [[375, 812, 47], [390, 844, 47], [393, 852, 59], [402, 874, 62], [440, 956, 62], [360, 640, 24]] as const) for (const titular of ["¡Ganaste!", "You won!"]) for (const abajo of [H * 0.27, H * 0.35]) {
      const de = (m: number) => disponer({ nombre: "Ana Paz", conQr: false, titular, abajo, muesca: m, premio: { rotulo: "Ganaste", nombre: "Bici", cual: "" } }, W, H, medir), d = de(muesca), s = d.titular!, dice = `${titular} en ${W}x${H}, ${abajo}`;
      const arriba = s.y - s.px * 0.76, alLado = arriba < muesca + 48;
      // O va debajo del parlante, o entre él y el borde: nunca detrás.
      if (alLado) expect(s.x + medir(titular, s.px) / 2, dice).toBeLessThanOrEqual(W - 72);
      expect(arriba, dice).toBeGreaterThanOrEqual(muesca - 12);
      expect(d.tarima.y, dice).toBeGreaterThanOrEqual(s.y - 0.5);
      expect(de(12)).toEqual(de(0));
    }
  });

  it("en un celular acostado, el logo tapa lo que ocupa y no todo el ancho del aviso", () => {
    const de = (o: object, W = 844, H = 390) => disponer({ nombre: "Ana Paz", conQr: false, enElMundo: true, ...o }, W, H, medir).esquinas;
    // La placa del logo más apaisado, tres a uno, y la firma entran, también si la muesca queda de ese lado y lo corre.
    const [solo, ...nada] = de({ logo: true });
    expect(nada).toEqual([]);
    expect(solo!.w).toBeGreaterThan(62 + 3 * altoDelLogo(390) * 1.15);
    expect(solo!.w).toBeLessThan(844 * 0.25);
    // Uno sin muesca no pierde ese lugar.
    expect(de({ logo: true }, 667, 375)[0]!.w).toBeLessThan(667 * 0.24);
    const [aviso, logo] = de({ logo: true, ejemplo: true });
    expect(aviso).toEqual({ w: de({ ejemplo: true })[0]!.w, h: 72 });
    expect(logo!.w).toBe(solo!.w);
    expect(logo!.h).toBeGreaterThan(84 + altoDelLogo(390) + 20);
    // El nombre del evento va debajo del logo: lo que mide, hasta donde lo corta su hoja.
    expect(de({ logo: true, evento: "Feria" })).toEqual([{ w: solo!.w, h: solo!.h + 34.4 }]);
    expect(de({ evento: "Feria" })[0]!.w).toBeLessThan(150);
    expect(de({ evento: "Encuentro de fin de año de la cooperativa" })[0]!.w).toBeCloseTo(844 / 2 - 390 * 0.29 - 12, 5);
    // En una ventana ancha y baja la letra de su hoja es más grande, y el cartel también: 1,5 centésimos del ancho, con 0,9 de aire por lado.
    const letra = 1800 * 0.015, nombre = "Encuentro de la cooperativa";
    expect(de({ evento: nombre }, 1800, 500)[0]!.w).toBeGreaterThanOrEqual(14 + medir(nombre, letra) + 1.8 * letra);
    // En la compu, una sola caja, como siempre.
    for (const o of [{ logo: true, evento: "Feria" }, { logo: true, ejemplo: true }]) expect(de(o, 1366, 768)).toHaveLength(1);
  });

  it("un nombre común se lee desde el fondo de la sala: más grande que el cartel de antes", () => {
    for (const [, W, H] of PANTALLAS.slice(7)) {
      const d = disponer({ nombre: "Ana Lucía Quispe Rojas", conQr: true }, W, H, medir);
      expect(d.g2 / H).toBeGreaterThan(0.075);
      expect(d.g1 / H).toBeGreaterThanOrEqual(0.0259);
    }
    expect(disponer({ nombre: "Ana Lucía Quispe Rojas", conQr: true }, 390, 844, medir).g2).toBeGreaterThanOrEqual(40);
  });

  it("una palabra larguísima sigue en el renglón de abajo antes que quedar ilegible, y las demás no se cortan", () => {
    const usuario = "Maximiliano_Alexander_Constantino_Rosario";
    for (const [, W, H] of PANTALLAS) expect(disponer({ nombre: usuario, conQr: false }, W, H, medir).g2, `${W}x${H}`).toBeGreaterThanOrEqual(18);
    const d = disponer({ nombre: usuario, conQr: false }, 390, 844, medir);
    expect(d.renglones.length).toBeGreaterThan(1);
    expect(d.renglones.join("")).toBe(usuario);
    // Se corta donde ya tenía una raya, si hay una cerca.
    for (const r of d.renglones.slice(0, -1)) expect(r.endsWith("_"), r).toBe(true);
    // Un nombre de verdad entra entero en cada pantalla.
    for (const [, W, H] of PANTALLAS) {
      const suyo = disponer({ nombre: "María Fernanda García-Echeverría", conQr: true }, W, H, medir);
      expect(suyo.renglones.join(" "), `${W}x${H}`).toBe("María Fernanda García-Echeverría");
    }
  });

  it("un usuario larguísimo no queda en un renglón diminuto si en dos se lee bastante más grande", () => {
    const usuario = "Maximiliano_Alexander_Constantino_Rosario_X";
    const acostado = disponer({ nombre: usuario, conQr: true }, 844, 390, medir);
    expect(acostado.renglones).toHaveLength(2);
    expect(acostado.renglones.join("")).toBe(usuario);
    expect(acostado.g2 / 390).toBeGreaterThan(0.075);
    // Cortarlo para ganar un pelo no vale: queda como se escribe.
    expect(renglonesDelNombre("Constantinopolitanamente", 400, 62, 45, medir).renglones).toEqual(["Constantinopolitanamente"]);
  });

  it("lo que se lleva se lee entero: si no entra al lado de Ganó, baja a su renglón", () => {
    const de = (nombre: string) => ({ rotulo: "Ganó", nombre, cual: "1 de 3" });
    expect(disponer({ nombre: "Ana Paz", conQr: true, premio: de("Termo") }, 390, 844, medir).premio).toBeNull();
    for (const [cual, W, H] of PANTALLAS) for (const nombre of ["Entrada doble al concierto", "Un fin de semana para dos en las termas con desayuno"]) {
      for (const quien of NOMBRES) {
        const d = disponer({ nombre: quien, conQr: true, pie: "Salió entre 18 personas", premio: de(nombre) }, W, H, medir), dice = `${nombre}, ${quien}, ${cual}`;
        expect(d.placa.y + d.placa.h + d.canto, dice).toBeLessThanOrEqual(d.botones.y);
        expect(d.tarima.y, dice).toBeGreaterThanOrEqual(0);
        expect(d.figura, dice).toBeGreaterThan(0.9);
        if (d.qr) {
          expect(d.qr.y, dice).toBeGreaterThanOrEqual(d.placa.y);
          expect(d.qr.y + d.qr.h, dice).toBeLessThanOrEqual(d.placa.y + d.placa.h);
        }
        if (!d.premio) continue;
        const { renglones, px, y } = d.premio;
        expect(renglones.join(" "), dice).toBe(nombre);
        expect(px, dice).toBeGreaterThanOrEqual(16);
        for (const r of renglones) expect(medir(r, px), dice).toBeLessThanOrEqual(d.anchoLibre + 1);
        // Entre Ganó y el nombre, sin pisar a ninguno.
        expect(y - px * 0.75, dice).toBeGreaterThanOrEqual(d.placa.y + d.padY + d.g1 * 0.95);
        expect(y + (renglones.length - 1) * px * 1.15, dice).toBeLessThanOrEqual(d.nombreY - d.g2 * 0.7);
      }
    }
  });

  it("con el logo de quien organiza, en el celular parado el premio que levanta queda debajo", () => {
    for (const [cual, W, H] of PANTALLAS.filter(([, w, a]) => a > w)) for (const ejemplo of [false, true]) {
      const d = disponer({ nombre: "Ana Lucía Quispe Rojas", conQr: true, logo: true, ejemplo, pie: "Salió entre 18 personas" }, W, H, medir);
      // Con el aviso de ejemplo arriba, el logo va debajo de él (show.css).
      const abajoDelLogo = (ejemplo ? 84 : 14) + altoDelLogo(H, true) + 3 + 17;
      expect(d.tarima.y, cual).toBeGreaterThanOrEqual(abajoDelLogo - 0.5);
      expect(d.figura, cual).toBeGreaterThan(0.9);
    }
  });

  it("el nombre del evento tiene su lugar y nunca va encima de la persona, de su cabeza ni del premio que levanta", () => {
    for (const [cual, W, H] of [...PANTALLAS, ["celular grande", 412, 915]] as const) for (const o of [{}, { logo: true }, { enElMundo: true }, { enElMundo: true, logo: true }, { muesca: 47, enElMundo: true }]) for (const conQr of [true, false]) {
      const de = (hay: boolean) => disponer({ nombre: "Ana Lucía Quispe Rojas", conQr, pie: "Salió entre 18 personas", premio: { rotulo: "Ganó", nombre: "Termo", cual: "" }, ...o, evento: hay ? "Feria" : "" }, W, H, medir);
      const d = de(true), { evento: e, tarima, figura } = d, dice = `${cual}, ${JSON.stringify(o)}`;
      expect(de(false).evento, dice).toBeLessThan(-60);
      expect(e, dice).toBeGreaterThan(0);
      // Lo que mide y hasta dónde llega acostado, como en su hoja (`../../evento-ahora/cinta.css`).
      const abajo = e + 1.9 * Math.min(30, Math.max(16, W * 0.015)), termina = W / 2 - H * 0.29 - 12;
      expect(figura, dice).toBeGreaterThan(0.9);
      if (d.retrato) {
        // Debajo del QR y de Cerrar, y la persona empieza debajo de él.
        expect(e, dice).toBeGreaterThanOrEqual(Math.max(12, ("muesca" in o && o.muesca) || 0) + 92 * d.escala);
        // En cuadritos lo pintado llega a 0,66 de su alto, y bailando un poco más (medido en scripts/probar-evento.mjs).
        expect(tarima.y + tarima.h - figura * 92 * ("enElMundo" in o ? 1 : 0.72), dice).toBeGreaterThanOrEqual(abajo);
        expect(d.placa, dice).toEqual(de(false).placa);
      } else {
        // A la izquierda, y termina antes de donde empieza ella, que mide lo mismo que sin él.
        expect(termina, dice).toBeLessThan(W / 2 - (figura * 76) / 2);
        expect(termina - 14, dice).toBeGreaterThan(150);
        expect(abajo, dice).toBeLessThan(d.placa.y);
        expect(tarima, dice).toEqual(de(false).tarima);
        if ("logo" in o) expect(e, dice).toBeGreaterThan(14 + altoDelLogo(H) + 17);
        // En el mundo del juego, atrás de él no va la cara de nadie.
        if ("enElMundo" in o) expect(d.esquinas[0]!.h, dice).toBeGreaterThanOrEqual(abajo);
      }
    }
    // Si lo que se abre abajo la deja sin lugar, el alto es de ella y el nombre no va.
    const apretada = (hay: boolean) => disponer({ nombre: "Ana Paz", conQr: false, abajo: 340, evento: hay ? "Feria" : "" }, 360, 640, medir);
    expect(apretada(true).evento).toBeLessThan(-60);
    expect(apretada(true).tarima).toEqual(apretada(false).tarima);
  });

  it("lo que se le dice en grande a quien ganó entra entero, arriba de la persona y sin pisar lo de los costados", () => {
    const celulares: [string, number, number][] = [["chico", 320, 568], ["común", 390, 844], ["grande", 412, 915], ["al doble", 195, 422], ["acostado", 568, 320], ["acostado común", 844, 390], ["tableta", 820, 1180]];
    for (const [cual, W, H] of celulares) for (const titular of ["¡Ganaste!", "You won!"]) for (const nombre of NOMBRES) for (const abajo of [0, H * 0.35, H * 0.52]) {
      const d = disponer({ nombre, conQr: false, titular, abajo, premio: { rotulo: "Ganaste", nombre: "Termo", cual: "" } }, W, H, medir), dice = `${cual}, ${titular}, ${nombre}, ${abajo}`;
      const { titular: s } = d;
      // La fiesta es de ella: lo que se le dice nunca la achica hasta que no se vea. Sin lugar, queda Ganaste en la placa.
      const sola = disponer({ nombre, conQr: false, abajo, premio: { rotulo: "Ganaste", nombre: "Termo", cual: "" } }, W, H, medir);
      expect(d.tarima.h, dice).toBeGreaterThanOrEqual(Math.min(sola.tarima.h, 106));
      if (!s) {
        expect(d.tarima, dice).toEqual(sola.tarima);
        expect(d.placa.y, dice).toBeLessThan(d.retrato ? 172 : 90);
        continue;
      }
      expect(s.x - medir(titular, s.px) / 2, dice).toBeGreaterThanOrEqual(0);
      expect(s.x + medir(titular, s.px) / 2, dice).toBeLessThanOrEqual(W);
      expect(s.y - s.px * 0.76, dice).toBeGreaterThanOrEqual(0);
      // Arriba de ella o, acostado, a su derecha: nunca encima.
      if (s.y > d.tarima.y + 0.5) {
        expect(d.retrato, dice).toBe(false);
        expect(s.x - medir(titular, s.px) / 2, dice).toBeGreaterThanOrEqual(W / 2 + (d.figura * 76) / 2);
        expect(s.y + s.px * 0.1, dice).toBeLessThanOrEqual(d.placa.y);
        // Ni sobre el parlante.
        if (s.y - s.px * 0.76 < 60) expect(s.x + medir(titular, s.px) / 2, dice).toBeLessThanOrEqual(W - 72);
      }
      // Se lee de un vistazo. En 195 de ancho todo se ve al doble: diecinueve son treinta y ocho en el vidrio.
      expect(s.px, dice).toBeGreaterThanOrEqual(W < 260 ? 19 : 26);
    }
    expect(disponer({ nombre: "Ana Paz", conQr: false }, 390, 844, medir).titular).toBeNull();
    // En un celular común, parado o acostado, siempre está.
    for (const [W, H] of [[390, 844], [844, 390], [568, 320]] as const) expect(disponer({ nombre: "Ana Paz", conQr: false, titular: "¡Ganaste!", abajo: H * 0.35 }, W, H, medir).titular).not.toBeNull();
  });

  it("con el zoom al doble, entre cuántos salió no se sale de la placa: si no entra, no va y ella gana ese alto", () => {
    const con = disponer({ nombre: "Ana Paz", conQr: false, pie: "Salió entre 14 personas", abajo: 219 }, 195, 422, medir), sin = disponer({ nombre: "Ana Paz", conQr: false, abajo: 219 }, 195, 422, medir);
    expect(con.pie).toBeNull();
    expect(con.tarima).toEqual(sin.tarima);
  });

  it("que no quedó guardado se dice en cualquier pantalla, sin pisar el nombre ni salirse de la placa", () => {
    const pie = "No quedó guardado. No se puede comprobar.";
    for (const [cual, W, H] of [...PANTALLAS, ["celular con el zoom al doble", 195, 422], ["celular acostado con el zoom al doble", 422, 195]] as const) {
      for (const nombre of NOMBRES.slice(0, 4)) for (const enElMundo of [false, true]) {
        const d = disponer({ nombre, conQr: false, pie, sinSello: true, enElMundo }, W, H, medir), dice = `${nombre} en ${cual}`, suyo = d.pie;
        expect(suyo, dice).not.toBeNull();
        if (!suyo) continue;
        expect(suyo.px, dice).toBeGreaterThanOrEqual(14);
        // Entra entero y sin apretarse: donde no entra en un renglón, baja a otro.
        expect(suyo.renglones.join(" "), dice).toBe(pie);
        for (const r of suyo.renglones) expect(medir(r, suyo.px), dice).toBeLessThanOrEqual(d.anchoLibre + 1);
        // En un celular chico, cada frase en el suyo. Con el zoom al doble, en los que haga falta.
        if (W === 320 || W === 360) expect(suyo.renglones, dice).toEqual(["No quedó guardado.", "No se puede comprobar."]);
        else if (W > 360) expect(suyo.renglones, dice).toEqual([pie]);
        expect(suyo.y - suyo.px * 0.8, dice).toBeGreaterThan(d.nombreY + (d.renglones.length - 1) * d.g2 * 0.97);
        expect(suyo.y + (suyo.renglones.length - 1) * ENTRE_RENGLONES_DEL_PIE * suyo.px, dice).toBeLessThan(d.placa.y + d.placa.h);
        expect(d.placa.y, dice).toBeGreaterThanOrEqual(0);
        expect(d.placa.y + d.placa.h + d.canto, dice).toBeLessThanOrEqual(d.botones.y);
        expect(d.figura, dice).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("en una pantalla mínima la persona no queda dada vuelta", () => {
    for (const titular of ["¡Ganaste!", undefined]) {
      const d = disponer({ nombre: "Ana Lucía Quispe Rojas", conQr: false, titular, abajo: 148, pie: "Salió entre 18 personas" }, 160, 284, medir);
      expect(d.tarima.h).toBeGreaterThanOrEqual(0);
      expect(d.figura).toBeGreaterThanOrEqual(0);
    }
  });

  it("con todo igual, el nombre se parte parejo y en pocos renglones", () => {
    expect(renglonesDelNombre("Ana Lucía Quispe Rojas", 700, 140, 100, medir).renglones).toEqual(["Ana Lucía", "Quispe Rojas"]);
    expect(renglonesDelNombre("Ana Paz", 700, 140, 100, medir).renglones).toEqual(["Ana Paz"]);
    // En el celular, un nombre de cuatro palabras va en dos renglones: un tercero apenas agranda la letra.
    expect(renglonesDelNombre("Carla Beatriz Mendoza Rivera", 330, 200, 64, medir).renglones).toEqual(["Carla Beatriz", "Mendoza Rivera"]);
    // Con cinco, el tercero la agranda mucho y vale la pena.
    expect(renglonesDelNombre("Jorge Mario Vaca Diez Arze", 330, 200, 64, medir).renglones).toHaveLength(3);
  });
});
