import { describe, expect, it } from "vitest";
import type { CobroDelEvento } from "../campana/cobro-evento";
import { CENTAVO, DOLAR } from "../campana/comision";
import { ENVIOS_POR_DIA } from "../campana/comision-panel";
import type { LecturaDeComision } from "../campana/comision-red";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { campanaDeEjemplo } from "../campana/ejemplo";
import type { Campana } from "../campana/modelo";
import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import type { ConfigDeComision } from "../stellar/comision-config";
import {
  type ContextoDeComision,
  type ControlDeComision,
  type DepsDeComision,
  type PedidoDePagoDeComision,
  crearControlDeComision,
} from "./campana-comision";

/**
 * El cobro del evento en el control del panel. Un borrador con premio en mano por activar, con el cobro del sitio prendido, paga
 * el evento y nada más: cada estado con su título, su línea y su botón, en los dos idiomas. Un archivo firmado con premio en mano
 * nunca pasa por el cobro, y uno firmado con dólares y tamaño paga la comisión de hoy. Sin la dependencia el control es el de
 * hoy. Los precios de estas pruebas (7 y 12) son números de ejemplo de la configuración, no un precio.
 */
const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;
const AHORA = Date.UTC(2026, 10, 21, 18, 0);
const ORIGEN = cuentaDePrueba(5);
const CONFIG: ConfigDeComision = { pb: 200n, minimo: d(1.5), cuenta: cuentaDePrueba(2), costo: d(0.5), cobros: cuentaDePrueba(1) };
const TRES_DE_40 = [40n * DOLAR, 40n * DOLAR, 40n * DOLAR];
const precios = { 150: 70_000_000n, 300: 120_000_000n } as const;
const PRIMERO: CobroDelEvento = { enMano: true, conDolares: false, precios };
const AMBOS: CobroDelEvento = { enMano: true, conDolares: true, precios };

const deCuentas = (): Campana => ({ ...campanaDeEjemplo(AHORA), premios: TRES_DE_40 });
const conDolares = (aforo?: number): Campana => ({ ...deCuentas(), identidad: "persona", ...(aforo === undefined ? {} : { aforo }) });
const enMano = (aforo: number | null = 150): Campana => ({
  ...deCuentas(),
  premios: [0n, 0n, 0n],
  identidad: "persona",
  premioEnMano: { es: "Auriculares", en: "Headphones" },
  ...(aforo === null ? {} : { aforo }),
});

interface Armado {
  control: ControlDeComision;
  pedidos: PedidoDePagoDeComision[];
  cargas: { cuenta: string; falta: string | undefined }[];
}

interface Opciones {
  saldo?: bigint;
  cuenta?: string | null;
  idioma?: "es" | "en";
  red?: LecturaDeComision;
  /** Si el borrador está por activar. Sin decirlo, sí. */
  porActivar?: boolean;
  /** El cobro del evento del sitio. `undefined` deja la dependencia afuera. */
  evento?: CobroDelEvento | null | undefined;
  sinEvento?: boolean;
  pago?: Promise<void>;
}

async function armar(campana: Campana, o: Opciones = {}): Promise<Armado> {
  const idioma = o.idioma ?? "es";
  const cuenta = o.cuenta === undefined ? ORIGEN : o.cuenta;
  const pedidos: PedidoDePagoDeComision[] = [];
  const cargas: Armado["cargas"] = [];
  const deps: DepsDeComision = {
    comision: () => CONFIG,
    billetera: async () => "google",
    mirarRed: async () => o.red ?? { tipo: "no-pagada", suma: 0n },
    saldo: async () => o.saldo ?? 0n,
    portero: async () => "atiende",
    pagar: async (p) => {
      pedidos.push(p);
      if (o.pago) await o.pago;
      return { tipo: "listo", hash: "a".repeat(64) };
    },
    confirmar: async () => null,
    puedeVolverALista: async () => true,
    cargar: (cual, _alCerrar, falta) => void cargas.push({ cuenta: cual, falta }),
    candado: (_nombre, f) => f(),
    ...(o.sinEvento ? {} : { evento: () => (o.evento === undefined ? PRIMERO : o.evento) }),
  };
  const ctx: ContextoDeComision = {
    campana: () => campana,
    pide: () => null,
    cuenta: () => cuenta,
    enPrevia: () => true,
    crearSala: async () => null,
    alCambiar: () => undefined,
    aviso: () => undefined,
    tx: (clave) => TEXTOS_SALA_CAMPANA[idioma][clave] ?? clave,
    idioma: () => idioma,
    ahora: () => AHORA,
    esperar: () => () => undefined,
    almacen: null,
    puedeEntrar: () => true,
    conBorrador: () => o.porActivar !== false,
    porActivar: () => o.porActivar !== false,
  };
  const control = crearControlDeComision(deps, ctx);
  await control.mirar();
  return { control, pedidos, cargas };
}

/** Lo que se dibuja: el título, la línea y el botón principal. */
const pantalla = (a: Armado): [string | null, string | null, string | null] => {
  const x = a.control.descripcion();
  return [x.titulo, x.linea, x.principal?.texto ?? null];
};

describe("un borrador con premio en mano que paga el evento", () => {
  it("con la cuenta en cero pide cargar el servicio y nada más", async () => {
    const a = await armar(enMano(150), { saldo: 0n });
    expect(a.control.activo()).toBe(true);
    expect(a.control.estado()).toEqual({ tipo: "falta-cargar", cargar: d(7), saldo: 0n, falta: d(7), sale: d(7), monto: d(7) });
    expect(pantalla(a)).toEqual(["Cargá 7,00 dólares digitales", "Es el servicio de Tinkazo para tu evento, hasta 150 personas.", "Cargar dólares digitales"]);
    a.control.cargar();
    expect(a.cargas).toEqual([{ cuenta: ORIGEN, falta: "7,00" }]);
  });

  it("con algo en la cuenta pide lo que falta", async () => {
    const a = await armar(enMano(150), { saldo: d(4) });
    expect(pantalla(a)).toEqual(["Cargá 3,00 dólares digitales más", "Tenés 4,00. El servicio de tu evento son 7,00.", "Cargar dólares digitales"]);
  });

  it("con lo justo ofrece pagar el servicio, y lo que sale es el evento", async () => {
    const a = await armar(enMano(150), { saldo: d(7) });
    expect(a.control.estado()).toEqual({ tipo: "lista", sale: d(7), saldo: d(7) });
    expect(pantalla(a)).toEqual(["Pagá 7,00 a Tinkazo", "Es el servicio de Tinkazo para tu evento, hasta 150 personas.", "Pagar 7,00"]);
  });

  it("con 300 cobra el grande", async () => {
    const a = await armar(enMano(300), { saldo: d(12) });
    expect(pantalla(a)).toEqual(["Pagá 12,00 a Tinkazo", "Es el servicio de Tinkazo para tu evento, hasta 300 personas.", "Pagar 12,00"]);
  });

  it("mientras paga dice lo mismo, y paga el evento", async () => {
    let soltar: () => void = () => undefined;
    const pago = new Promise<void>((r) => {
      soltar = r;
    });
    const a = await armar(enMano(150), { saldo: d(7), pago });
    const pagando = a.control.pagar();
    await Promise.resolve();
    await Promise.resolve();
    expect(pantalla(a)).toEqual(["Pagando 7,00 a Tinkazo", "Es el servicio de Tinkazo para tu evento, hasta 150 personas.", "Pagando…"]);
    soltar();
    await pagando;
    expect(a.pedidos.map((p) => p.sale)).toEqual([d(7)]);
    expect(a.control.estado()).toEqual({ tipo: "pagada" });
  });

  it("sin sesión, la línea dice cuánto poner y para qué", async () => {
    const a = await armar(enMano(150), { cuenta: null });
    expect(a.control.estado()).toMatchObject({ tipo: "otra-billetera", monto: d(7), entrar: true });
    expect(pantalla(a)[1]).toBe("Entrá con Google y poné 7,00 dólares digitales. Es el servicio de tu evento.");
    expect(a.control.descripcion().plegado).toBeNull();
  });

  it("en inglés, los textos son los suyos", async () => {
    expect(pantalla(await armar(enMano(150), { saldo: 0n, idioma: "en" }))).toEqual([
      "Load 7.00 digital dollars",
      "It's Tinkazo's service for your event, up to 150 people.",
      "Add digital dollars",
    ]);
    expect(pantalla(await armar(enMano(150), { saldo: d(4), idioma: "en" }))[1]).toBe("You have 4.00. The service for your event is 7.00.");
    expect(pantalla(await armar(enMano(150), { saldo: d(7), idioma: "en" }))[1]).toBe("It's Tinkazo's service for your event, up to 150 people.");
    expect(pantalla(await armar(enMano(150), { cuenta: null, idioma: "en" }))[1]).toBe(
      "Sign in with Google and put in 7.00 digital dollars. It's the service for your event.",
    );
  });

  it("con parte ya llegada pide lo que falta más el costo de un pago más", async () => {
    // Pagó el chico (llegaron 6,50) y lo agrandó a 300: faltan 5,00 por llegar, y salen 5,50.
    const a = await armar(enMano(300), { saldo: d(20), red: { tipo: "no-pagada", suma: d(6.5) } });
    expect(a.control.estado()).toEqual({ tipo: "lista", sale: d(5.5), saldo: d(20) });
  });

  it("con parte ya llegada y poco saldo, la línea no dice un servicio que no es el precio (issue 347)", async () => {
    // Pagó el chico (llegaron 6,50) y lo agrandó a 300: faltan 5,00 por llegar y salen 5,50. Con 2 en la cuenta, faltan 3,50.
    const a = await armar(enMano(300), { saldo: d(2), red: { tipo: "no-pagada", suma: d(6.5) } });
    expect(a.control.estado()).toMatchObject({ tipo: "falta-cargar", sale: d(5.5) });
    const [titulo, linea] = pantalla(a);
    expect(titulo).toBe("Cargá 3,50 dólares digitales más");
    expect(linea).toBe("Es el servicio de Tinkazo para tu evento, hasta 300 personas.");
    expect(linea).not.toContain("5,50");
    // Sin nada pagado, la línea de siempre sigue diciendo el precio del servicio.
    expect(pantalla(await armar(enMano(300), { saldo: d(2) }))[1]).toBe("Tenés 2,00. El servicio de tu evento son 12,00.");
    // Y en inglés, lo mismo.
    expect(pantalla(await armar(enMano(300), { saldo: d(2), idioma: "en", red: { tipo: "no-pagada", suma: d(6.5) } }))[1]).toBe(
      "It's Tinkazo's service for your event, up to 300 people.",
    );
  });
});

describe("agrandar después de pagar con 8 premios en dólares (issue 347)", () => {
  const conPremios = (cuantos: number): Campana => ({ ...conDolares(300), premios: Array.from({ length: cuantos }, () => 5n * DOLAR) });
  // Pagó el chico (1,50 de comisión y 7 del evento, llegan 8,00) y lo agranda: faltan 5,00.
  const PAGO_EL_CHICO = { tipo: "no-pagada", suma: d(8) } as const;

  it("con 8 premios no ofrece pagar la diferencia con la cuenta: dos pagos y ocho envíos no dejan margen", async () => {
    const a = await armar(conPremios(8), { evento: AMBOS, saldo: d(200), red: PAGO_EL_CHICO });
    expect(a.control.estado()).toMatchObject({ tipo: "otra-billetera", entrar: false, sinMargen: true });
    expect(a.control.descripcion().principal?.accion).not.toBe("pagar");
  });

  it("y no deja a nadie sin salida: lo dice claro, sin pedir un pago sin cuenta ni nota, y ofrece cambiar el tamaño o los premios", async () => {
    const a = await armar(conPremios(8), { evento: AMBOS, saldo: d(200), red: PAGO_EL_CHICO });
    const x = a.control.descripcion();
    expect(x.titulo).toBe("No se puede agrandar así");
    expect(x.linea).toBe("Con 8 premios o más no se puede pagar lo que falta del evento. Volvé al tamaño y los premios que ya pagaste, o bajá a 7 premios.");
    expect(x.principal).toEqual({ texto: "Cambiar el tamaño o los premios", accion: "armar", apagado: false });
    // Un borrador no ofrece pagar desde otra billetera, así que ni el plegado ni el aviso de Falta pagar a Tinkazo aparecen.
    expect(x.plegado).toBeNull();
    expect(x.titulo).not.toBe("Falta pagar a Tinkazo");
    expect(x.linea).not.toContain("billetera");
    expect(a.pedidos).toEqual([]);
  });

  it("en inglés dice lo mismo, con los mismos números", async () => {
    const a = await armar(conPremios(8), { evento: AMBOS, saldo: d(200), red: PAGO_EL_CHICO, idioma: "en" });
    const x = a.control.descripcion();
    expect(x.titulo).toBe("It can't be made bigger like this");
    expect(x.linea).toBe("With 8 prizes or more, what's still owed for the event can't be paid. Go back to the size and prizes you already paid for, or drop to 7 prizes.");
    expect(x.principal?.texto).toBe("Change the size or the prizes");
  });

  it("los números del mensaje salen del tope de envíos: 8 es el primero sin margen y 7 el último con margen", () => {
    expect(2 + (ENVIOS_POR_DIA - 2)).toBeGreaterThanOrEqual(ENVIOS_POR_DIA);
    expect(2 + (ENVIOS_POR_DIA - 3)).toBeLessThan(ENVIOS_POR_DIA);
    for (const idioma of ["es", "en"] as const) {
      const linea = TEXTOS_SALA_CAMPANA[idioma].cpoCmSinMargenL ?? "";
      expect(linea).toContain(String(ENVIOS_POR_DIA - 2));
      expect(linea).toContain(String(ENVIOS_POR_DIA - 3));
      expect(linea).not.toMatch(/[;«»—·]/u);
    }
  });

  it("con 7 premios queda un envío de margen y se paga con la cuenta como siempre", async () => {
    const a = await armar(conPremios(7), { evento: AMBOS, saldo: d(200), red: PAGO_EL_CHICO });
    expect(a.control.estado()).toMatchObject({ tipo: "lista" });
  });

  it("con 8 premios y nada pagado todavía, el primer pago va con la cuenta: uno más ocho deja uno de margen", async () => {
    const a = await armar(conPremios(8), { evento: AMBOS, saldo: d(200) });
    expect(a.control.estado()).toMatchObject({ tipo: "lista" });
  });

  it("sin el evento en el pago (una campaña de cuentas) nada cambia: con una parte pagada se completa con la cuenta", async () => {
    // Ocho premios de 50: la comisión es 8,00 y el umbral 7,50. Con 5 ya llegados faltan 2,50 y salen 3,00.
    const cuentas: Campana = { ...deCuentas(), premios: Array.from({ length: 8 }, () => 50n * DOLAR) };
    const a = await armar(cuentas, { evento: AMBOS, saldo: d(500), red: { tipo: "no-pagada", suma: d(5) } });
    expect(a.control.estado()).toEqual({ tipo: "lista", sale: d(3), saldo: d(500) });
  });
});

describe("un resto de menos de 1 dólar en un borrador con una parte ya pagada (issue 386)", () => {
  // Pagó el chico (llegaron 6,50 de 7) y lo agrandó a 300 con el grande en 12: al umbral de 11,50 le faltan 0,70, menos de 1 dólar.
  const PAGO_EL_CHICO_Y_UN_POCO = { tipo: "no-pagada", suma: d(10.8) } as const;

  it("el estado es otra-billetera con restoChico, sin ofrecer pagar con la cuenta", async () => {
    const a = await armar(enMano(300), { saldo: d(200), red: PAGO_EL_CHICO_Y_UN_POCO });
    expect(a.control.estado()).toEqual({ tipo: "otra-billetera", monto: d(1.2), entrar: false, restoChico: true });
  });

  it("lo dice claro y manda a cambiar el tamaño o los premios, sin pedir un pago sin cuenta ni nota", async () => {
    const a = await armar(enMano(300), { saldo: d(200), red: PAGO_EL_CHICO_Y_UN_POCO });
    const x = a.control.descripcion();
    expect(pantalla(a)).toEqual([
      "No se puede pagar lo que falta",
      "Falta menos de 1 dólar del evento y no se puede pagar por separado. Volvé al tamaño y los premios que ya pagaste, o cambialos.",
      "Cambiar el tamaño o los premios",
    ]);
    expect(x.principal).toEqual({ texto: "Cambiar el tamaño o los premios", accion: "armar", apagado: false });
    expect(x.secundario).toEqual({ texto: "Volver a mirar", accion: "mirar" });
    expect(x.plegado).toBeNull();
    expect(x.titulo).not.toBe("Falta pagar a Tinkazo");
    expect(x.linea).not.toContain("billetera");
    expect(a.pedidos).toEqual([]);
  });

  it("en inglés dice lo mismo", async () => {
    const a = await armar(enMano(300), { saldo: d(200), red: PAGO_EL_CHICO_Y_UN_POCO, idioma: "en" });
    expect(pantalla(a)).toEqual([
      "What's left can't be paid",
      "Less than 1 dollar is left for the event and it can't be paid on its own. Go back to the size and prizes you already paid for, or change them.",
      "Change the size or the prizes",
    ]);
    expect(a.control.descripcion().secundario).toEqual({ texto: "Check again", accion: "mirar" });
  });

  it("los textos nuevos no llevan punto y coma, comillas angulares, raya larga ni punto medio", () => {
    for (const idioma of ["es", "en"] as const) {
      expect(TEXTOS_SALA_CAMPANA[idioma].cpoCmRestoChicoT).not.toMatch(/[;\u00ab\u00bb\u2014\u00b7]/u);
      expect(TEXTOS_SALA_CAMPANA[idioma].cpoCmRestoChicoL).not.toMatch(/[;\u00ab\u00bb\u2014\u00b7]/u);
    }
  });

  it("sin borrador no cambia nada: un archivo firmado sigue viendo Falta pagar a Tinkazo con su plegado", async () => {
    const a = await armar(deCuentas(), {
      porActivar: false,
      sinEvento: true,
      red: { tipo: "no-pagada", suma: d(1.0) },
      saldo: d(500),
    });
    const x = a.control.descripcion();
    expect(x.titulo).toBe("Falta pagar a Tinkazo");
    expect(x.plegado).toBe("abierto");
    expect(x.principal?.accion).not.toBe("armar");
  });
});

describe("lo que no pasa por el cobro del evento", () => {
  it("un archivo firmado con premio en mano no cobra aunque el cobro esté prendido", async () => {
    for (const aforo of [150, 300, null]) {
      const a = await armar(enMano(aforo), { porActivar: false, evento: AMBOS });
      expect(a.control.activo(), String(aforo)).toBe(false);
      expect(a.control.bloqueaElAbrir()).toBe(false);
      expect(a.control.estado()).toEqual({ tipo: "pagada" });
    }
  });

  it("un borrador con premio en mano no cobra sin el cobro, con su interruptor apagado o sin tamaño con precio", async () => {
    for (const [nombre, o, campana] of [
      ["sin la dependencia", { sinEvento: true }, enMano(150)],
      ["con el cobro en null", { evento: null }, enMano(150)],
      ["con el primer cobro apagado", { evento: { ...AMBOS, enMano: false } }, enMano(150)],
      ["sin tamaño", {}, enMano(null)],
      ["con un tamaño sin precio", {}, enMano(200)],
    ] as [string, Opciones, Campana][]) {
      const a = await armar(campana, o);
      expect(a.control.activo(), nombre).toBe(false);
    }
  });

  it("un archivo firmado con dólares y tamaño cobra la comisión de hoy, con el segundo cobro prendido o apagado", async () => {
    for (const evento of [AMBOS, PRIMERO, null]) {
      const a = await armar(conDolares(150), { porActivar: false, evento, saldo: d(200) });
      expect(a.control.estado(), JSON.stringify(evento && { enMano: evento.enMano, conDolares: evento.conDolares })).toEqual({
        tipo: "lista",
        sale: d(2.4),
        saldo: d(200),
      });
    }
  });

  it("un borrador de dólares con el segundo cobro suma el evento al servicio, en un solo pago", async () => {
    const a = await armar(conDolares(150), { evento: AMBOS, saldo: d(200) });
    expect(a.control.estado()).toEqual({ tipo: "lista", sale: d(9.4), saldo: d(200) });
    expect(pantalla(a)[0]).toBe("Pagá 9,40 a Tinkazo");
    // Las líneas de cobro de una campaña con dólares son las de hoy: premio, envío y servicio.
    expect(pantalla(a)[1]).toBe("Tenés 200,00. Es el servicio. Los 120,00 quedan para el premio y los 1,50 para mandarlo.");
    const faltando = await armar(conDolares(150), { evento: AMBOS, saldo: 0n });
    expect(faltando.control.estado()).toMatchObject({ tipo: "falta-cargar", cargar: d(130.9) });
  });

  it("sin la dependencia, una campaña de dólares con tamaño cobra lo de hoy", async () => {
    const hoy = await armar(conDolares(), { sinEvento: true, saldo: d(200) });
    const conTamano = await armar(conDolares(150), { sinEvento: true, saldo: d(200) });
    expect(conTamano.control.estado()).toEqual(hoy.control.estado());
    expect(conTamano.control.descripcion()).toEqual(hoy.control.descripcion());
  });

  it("una campaña de cuentas cobra lo de hoy con el cobro como esté", async () => {
    const hoy = await armar(deCuentas(), { sinEvento: true, saldo: d(200) });
    for (const evento of [AMBOS, PRIMERO, null]) {
      const a = await armar(deCuentas(), { evento, saldo: d(200) });
      expect(a.control.estado()).toEqual(hoy.control.estado());
      expect(a.control.descripcion()).toEqual(hoy.control.descripcion());
    }
  });
});
