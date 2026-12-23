import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { ponerPorEvento } from "../evento-cuenta";
import type { Oferta } from "../stellar/alta-oferta";
import { varsDelTotal } from "../stellar/alta-oferta";
import { type DesdeDeLaHoja, type EntradaDeLaHoja, QR_MUY_PRONTO, TOPE_DE_PALABRAS, contarPalabras, vistaDeLaHoja, vistaDelQr } from "./sumar-sorteos-vista";

/**
 * La hoja Sumar sorteos sin DOM, en tabla: de dónde se abre, la venta, el regalo, el acceso, si se puede pasar a Prueba,
 * la compra con QR y el idioma. Qué sale y en qué orden, cuál viene elegida, qué dice la tecla, y que ninguna vista pase
 * de 25 palabras ni diga lo que no se dice.
 */

const UNIDAD = { id: "unidad", usdc: "0.5", sorteos: 1, dias: 365, unidad: { minimo: 1, maximo: 50, paso: 1 } };
const VENTA: Oferta = { alta: null, paquetes: [UNIDAD] };
const SIN_VENTA: Oferta = { alta: null, paquetes: [] };

const PROHIBIDAS = /\b(USDC|Stellar|billetera|wallet|red|network|Pollar|Stereum|KYC|token|hash|transacci[oó]n|transaction|rifa|raffle|loter[ií]a|lottery|apuesta|bet|ticket|boleto)\b/iu;
const SIGNOS = /[;«»·—→!¡]/u;

/** `sin-respuesta`: la venta a la vista, pero el servidor de precios no contestó (lo que se vende no se leyó). */
type Venta = "cerrada" | "unidad" | "pausa" | "sin-respuesta";

function entrada(desde: DesdeDeLaHoja, venta: Venta, regalo: boolean, acceso: boolean, prueba: boolean, qr: boolean, idioma: "es" | "en"): EntradaDeLaHoja {
  return {
    desde,
    idioma,
    regalo: regalo ? 5 : null,
    venta: venta !== "cerrada",
    // En pausa, el servidor contestó y no lo ofrece: lo que se vende viene vacío. Sin respuesta, no se leyó.
    oferta: venta === "unidad" ? VENTA : venta === "pausa" ? SIN_VENTA : null,
    acceso,
    cupon: true,
    puedePrueba: prueba,
    qrActiva: qr,
  };
}

function* todas(): Generator<{ e: EntradaDeLaHoja; caso: string }> {
  for (const desde of ["sello", "ficha", "cuenta"] as const)
    for (const venta of ["cerrada", "unidad", "pausa", "sin-respuesta"] as const)
      for (const regalo of [false, true])
        for (const acceso of [true, false])
          for (const prueba of [true, false])
            for (const qr of [false, true])
              for (const idioma of ["es", "en"] as const) yield { e: entrada(desde, venta, regalo, acceso, prueba, qr, idioma), caso: JSON.stringify({ desde, venta, regalo, acceso, prueba, qr, idioma }) };
}

describe("la tabla de la hoja", () => {
  it("qué sale, en qué orden, cuál viene elegida y qué dice la tecla, en todas las combinaciones", () => {
    let filas = 0;
    for (const { e, caso } of todas()) {
      filas++;
      const v = vistaDeLaHoja(e);
      // En pausa el servidor contestó que no vende: Dólares digitales no sale, ni Pagar. Si el servidor de precios no
      // contestó, sale sin precio y la ventana de los paquetes lo lee ella misma.
      const vendeAhora = e.venta && e.acceso === true && !(e.desde === "sello" && e.regalo !== null) && e.oferta !== SIN_VENTA;
      const esperadas = [...(e.regalo !== null ? ["regalo"] : []), ...(vendeAhora ? ["dolares"] : [])];
      if (vendeAhora && e.oferta === null) expect(v.opciones.find((o) => o.forma === "dolares"), caso).toMatchObject({ precio: null, contador: null });
      if (e.oferta === SIN_VENTA) expect(v.tecla?.accion, caso).not.toBe("pagar");
      expect(v.opciones.map((o) => o.forma), caso).toEqual(esperadas);
      // Viene elegido el regalo. Con dos formas, círculos; con una, no.
      expect(v.elegida, caso).toBe(esperadas[0] ?? null);
      expect(v.circulos, caso).toBe(esperadas.length === 2);
      // Una sola tecla como mucho, y ninguna sin una forma.
      if (esperadas.length === 0) expect(v.tecla, caso).toBeNull();
      else expect(v.tecla?.accion, caso).toBe(esperadas[0] === "regalo" ? "regalo" : "pagar");
      // Prueba sale solo desde el sello, y si se puede cambiar de modo.
      expect(v.alternativas.some((a) => a.accion === "prueba"), caso).toBe(e.desde === "sello" && e.puedePrueba);
      expect(v.alternativas[0]?.accion, caso).toBe("cupon");
      // La fila del QR sale siempre, salvo con la compra con QR prendida, y no paga: abre su vista.
      if (e.qrActiva) expect(v.qr, caso).toBeNull();
      else expect(v.qr, caso).toEqual({ texto: e.idioma === "es" ? "QR de tu banco" : "Your bank's QR", marca: e.idioma === "es" ? "Muy pronto" : "Coming soon", lector: expect.any(String), abre: "vista" });
      // Ninguna vista pasa de 25 palabras, contando las cifras, ni dice lo que no se dice.
      expect(contarPalabras(v.aLaVista), `${caso} ${v.aLaVista.join(" | ")}`).toBeLessThanOrEqual(TOPE_DE_PALABRAS);
      for (const x of [...v.aLaVista, ...(v.qr ? [v.qr.lector] : [])]) {
        expect(x, caso).not.toMatch(PROHIBIDAS);
        expect(x, caso).not.toMatch(SIGNOS);
      }
    }
    expect(filas).toBe(3 * 4 * 2 * 2 * 2 * 2 * 2);
  });

  it("las palabras de las vistas del plan, contadas", () => {
    const cuenta = (idioma: "es" | "en") => contarPalabras(vistaDeLaHoja(entrada("cuenta", "unidad", true, true, false, false, idioma)).aLaVista);
    expect([cuenta("es"), cuenta("en")]).toEqual([25, 24]);
    const sello = (idioma: "es" | "en") => contarPalabras(vistaDeLaHoja(entrada("sello", "unidad", false, true, true, false, idioma)).aLaVista);
    expect([sello("es"), sello("en")]).toEqual([23, 22]);
    const hoy = (idioma: "es" | "en") => contarPalabras(vistaDeLaHoja(entrada("cuenta", "cerrada", false, false, false, false, idioma)).aLaVista);
    expect([hoy("es"), hoy("en")]).toEqual([11, 11]);
    expect([contarPalabras(vistaDelQr("es").aLaVista), contarPalabras(vistaDelQr("en").aLaVista)]).toEqual([24, 21]);
  });

  it("desde Tu cuenta, con el regalo y la venta: lo que se lee, en orden", () => {
    const v = vistaDeLaHoja(entrada("cuenta", "unidad", true, true, false, false, "es"));
    expect(v.aLaVista).toEqual(["Sumar sorteos", "Tus 5 del mes", "Dólares digitales", "0,50 dólares", "1 sorteo", "Tengo un cupón", "QR de tu banco", "Muy pronto", "Dame mis 5 sorteos"]);
    const en = vistaDeLaHoja({ ...entrada("cuenta", "unidad", true, true, false, false, "en"), elegida: "dolares", cantidad: 7 });
    expect(en.aLaVista).toEqual(["Add draws", "Your 5 this month", "Digital dollars", "US$3.50", "7 draws", "I have a coupon", "Your bank's QR", "Coming soon", "Pay US$3.50"]);
  });

  describe("con el evento entero contando como uno", () => {
    afterEach(() => ponerPorEvento(false));

    it("lo que se pide y lo que se compra son eventos, en los dos idiomas", () => {
      ponerPorEvento(true);
      expect(vistaDeLaHoja(entrada("cuenta", "unidad", true, true, false, false, "es")).aLaVista).toEqual(["Sumar eventos", "Tus 5 del mes", "Dólares digitales", "0,50 dólares", "1 evento", "Tengo un cupón", "QR de tu banco", "Muy pronto", "Dame mis 5 eventos"]);
      const en = vistaDeLaHoja({ ...entrada("cuenta", "unidad", true, true, false, false, "en"), cantidad: 7 });
      expect(en.aLaVista).toEqual(["Add events", "Your 5 this month", "Digital dollars", "US$3.50", "7 events", "I have a coupon", "Your bank's QR", "Coming soon", "Get my 5 events"]);
    });

    it("ninguna vista cuenta sorteos ni pasa de 25 palabras, en todas las combinaciones", () => {
      ponerPorEvento(true);
      for (const { e, caso } of todas()) {
        const v = vistaDeLaHoja(e);
        expect(contarPalabras(v.aLaVista), caso).toBeLessThanOrEqual(TOPE_DE_PALABRAS);
        // Sortear en Prueba es otra cosa: no cuenta nada.
        const prueba = v.alternativas.find((a) => a.accion === "prueba")?.texto;
        for (const x of v.aLaVista.filter((y) => y !== prueba)) expect(x, caso).not.toMatch(/\bsorteos?\b|\bdraws?\b/iu);
      }
      for (const idioma of ["es", "en"] as const) {
        const v = vistaDelQr(idioma);
        expect(contarPalabras(v.aLaVista), idioma).toBeLessThanOrEqual(TOPE_DE_PALABRAS);
        expect(v.aLaVista.join(" "), idioma).not.toMatch(/\bsorteos?\b|\bdraws?\b/iu);
      }
    });
  });

  it("lo que cuesta en la fila es lo que dice la tecla, para 1, 2, 7 y 50, en los dos idiomas", () => {
    for (const idioma of ["es", "en"] as const)
      for (const n of [1, 2, 7, 50]) {
        const v = vistaDeLaHoja({ ...entrada("ficha", "unidad", false, true, false, false, idioma), cantidad: n });
        const total = varsDelTotal(UNIDAD, n, idioma).total;
        expect(v.opciones[0]?.precio).toBe(total);
        expect(v.tecla?.texto).toBe(`${idioma === "es" ? "Pagar" : "Pay"} ${total}`);
      }
  });

  it("con lo que se vende todavía en camino, Dólares digitales sale sin precio ni contador y la tecla dice Pagar", () => {
    for (const idioma of ["es", "en"] as const) {
      const v = vistaDeLaHoja({ ...entrada("cuenta", "unidad", false, true, false, false, idioma), oferta: null, ventaEnCamino: true });
      expect(v.opciones).toEqual([{ forma: "dolares", icono: "celular", nombre: idioma === "es" ? "Dólares digitales" : "Digital dollars", precio: null, contador: null }]);
      expect(v.tecla).toEqual({ accion: "pagar", icono: "celular", texto: idioma === "es" ? "Pagar" : "Pay" });
      expect(v.producto).toBeNull();
    }
    // Sin acceso, sin la venta, o desde el sello con el regalo a mano, no.
    expect(vistaDeLaHoja({ ...entrada("cuenta", "unidad", false, false, false, false, "es"), oferta: null, ventaEnCamino: true }).opciones).toEqual([]);
    expect(vistaDeLaHoja({ ...entrada("cuenta", "cerrada", false, true, false, false, "es"), ventaEnCamino: true }).opciones).toEqual([]);
    expect(vistaDeLaHoja({ ...entrada("sello", "unidad", true, true, false, false, "es"), oferta: null, ventaEnCamino: true }).opciones.map((o) => o.forma)).toEqual(["regalo"]);
  });

  it("la tecla de pagar dice el total de varsDelTotal, para 1, 2, 7 y 50, y el contador no pasa del mínimo ni del máximo", () => {
    for (const idioma of ["es", "en"] as const)
      for (const n of [1, 2, 7, 50]) {
        const v = vistaDeLaHoja({ ...entrada("ficha", "unidad", false, true, false, false, idioma), cantidad: n });
        expect(v.tecla?.texto).toBe(`${idioma === "es" ? "Pagar" : "Pay"} ${varsDelTotal(UNIDAD, n, idioma).total}`);
        expect(v.cantidad).toBe(n);
        expect(v.opciones[0]?.contador?.menosApagado).toBe(n === 1);
        expect(v.opciones[0]?.contador?.masApagado).toBe(n === 50);
      }
    expect(vistaDeLaHoja({ ...entrada("ficha", "unidad", false, true, false, false, "es"), cantidad: 51 }).cantidad).toBe(1);
  });

  it("con la venta en pausa (el servidor contestó y no vende), ni Dólares digitales ni Pagar", () => {
    for (const desde of ["sello", "ficha", "cuenta"] as const)
      for (const idioma of ["es", "en"] as const) {
        const v = vistaDeLaHoja(entrada(desde, "pausa", false, true, false, false, idioma));
        expect(v.opciones).toEqual([]);
        expect(v.tecla).toBeNull();
      }
  });

  it("el servidor de precios no contestó: Dólares digitales sale sin precio y Pagar sigue a la ventana", () => {
    for (const idioma of ["es", "en"] as const) {
      const v = vistaDeLaHoja(entrada("ficha", "sin-respuesta", false, true, false, false, idioma));
      expect(v.opciones).toEqual([{ forma: "dolares", icono: "celular", nombre: idioma === "es" ? "Dólares digitales" : "Digital dollars", precio: null, contador: null }]);
      expect(v.tecla).toEqual({ accion: "pagar", icono: "celular", texto: idioma === "es" ? "Pagar" : "Pay" });
      expect(v.producto).toBeNull();
    }
    // Sin acceso o sin saberlo, no.
    expect(vistaDeLaHoja({ ...entrada("cuenta", "sin-respuesta", false, true, false, false, "es"), acceso: null }).opciones).toEqual([]);
    expect(vistaDeLaHoja(entrada("cuenta", "sin-respuesta", false, false, false, false, "es")).opciones).toEqual([]);
  });

  it("con paquetes fijos y no uno solo, la tecla dice Pagar, nunca el título", () => {
    const fijos: Oferta = { alta: null, paquetes: [{ id: "p5", usdc: "4", sorteos: 5, dias: 365 }, { id: "p10", usdc: "9", sorteos: 10, dias: 365 }] };
    for (const idioma of ["es", "en"] as const) {
      const v = vistaDeLaHoja({ ...entrada("ficha", "unidad", false, true, false, false, idioma), oferta: fijos });
      expect(v.opciones.map((o) => [o.forma, o.precio, o.contador])).toEqual([["dolares", null, null]]);
      expect(v.tecla).toEqual({ accion: "pagar", icono: "celular", texto: idioma === "es" ? "Pagar" : "Pay" });
    }
  });

  it("sin acceso sabido, la fila de pagar no sale", () => {
    expect(vistaDeLaHoja({ ...entrada("cuenta", "unidad", false, true, false, false, "es"), acceso: null }).opciones).toEqual([]);
  });
});

describe("la vista del QR", () => {
  it("dice 4 dólares la primera vez con 2 sorteos de regalo, y 0,50 después, en los dos idiomas", () => {
    expect(vistaDelQr("es").datos.map((d) => d.texto)).toEqual(["Tu identidad, una vez", "Primera vez: 4 dólares más y 2 sorteos de regalo", "Después: 0,50 dólares más"]);
    expect(vistaDelQr("en").datos.map((d) => d.texto)).toEqual(["Your ID, just once", "First time: US$4 more and 2 gift draws", "After that: US$0.50 more"]);
    for (const idioma of ["es", "en"] as const) for (const d of vistaDelQr(idioma).datos) expect(d.icono).not.toMatch(/moneda|dolar/u);
  });

  it("lo que dice que cuesta es lo que cobra el servicio en la red principal (RECARGO_QR)", () => {
    const toml = readFileSync("workers/patrocinio/wrangler.toml", "utf8");
    const principal = toml.slice(toml.indexOf("[env.mainnet.vars]"));
    const valor = /RECARGO_QR\s*=\s*"([^"]+)"/u.exec(principal.slice(0, principal.indexOf("\n[", 1) > 0 ? principal.indexOf("\n[", 1) : undefined))?.[1];
    expect(valor).toBe(`${QR_MUY_PRONTO.primera}:${QR_MUY_PRONTO.siguientes}`);
  });
});
