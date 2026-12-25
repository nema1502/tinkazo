// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { TEXTOS_COBRO } from "../alta-textos-con-cobro";
import { T } from "../i18n";
import { FALLOS } from "../llave/fallos";
import { paginaNueva, type Contexto } from "./en-el-build";
import { precios as deSiempre } from "./paginas/precios";
import { precios } from "./paginas/precios-nueva";
import { HOY, LO_QUE_ENTRA, masBaratoQue, PLAZOS, textosDePreciosNueva, type LoDeHoy } from "./precios-nueva-textos";
import { TEXTOS_SITIO } from "./textos";

/** Son números de prueba, no los de producción: si uno estuviera escrito a mano en la página, acá se vería. */
const SUELTO = {
  VITE_SITIO_NUEVO: "1", VITE_CAMPANAS: "1", VITE_PRECIO_EMPRESA: "1", VITE_EVENTO_EMPRESA_PRECIO: "8.25", VITE_EVENTO_EMPRESA_PERSONAS: "180", VITE_COSTO_PREMIO: "1.10", VITE_PREMIO_MINIMO: "3",
  VITE_RETIRO_COSTO: "0.30", VITE_RETIRO_CUENTA: cuentaDePrueba(1), VITE_PRECIOS: "sorteo:0.70:1:365", VITE_GRATIS_MES: "1", VITE_GRATIS_MES_SORTEOS: "4",
};
const VENTA = { VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_VENTA_ABIERTA: "1", VITE_PATROCINIO_URL_MAINNET: "https://pm.tinkazo.app" };
const PLANES = { VITE_PLANES: "1", VITE_PRECIOS: "sorteo:0.70:1:365,mes:6.20:25:30", VITE_PLAN_EMPRESA: "21.50:12:30" };
const TODO = { ...SUELTO, ...VENTA, ...PLANES };
const ARMADOS = { "solo el evento": SUELTO, "con la venta": { ...SUELTO, ...VENTA }, "con los planes": { ...SUELTO, ...PLANES }, "con todo": TODO };
const DURO = String.fromCharCode(0xa0);
const AL_REVES = Object.fromEntries(Object.entries(HOY).map(([k, v]) => [k, !v])) as LoDeHoy;

/** Los textos con espacios comunes: que el de los montos no se parta lo mira su prueba. */
const textos = (env: Record<string, unknown>, hoy?: LoDeHoy) => {
  const t = textosDePreciosNueva(env, hoy);
  if (t === null) throw new Error("no salieron los textos");
  const comunes = (x: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v.replaceAll(DURO, " ")]));
  return { es: comunes(t.es), en: comunes(t.en) };
};
const deHoy = readFileSync(resolve("precios.html"), "utf8");
const armar = (env: Record<string, string>, l: "es" | "en" = "es", hoy?: LoDeHoy): Document => {
  const html = paginaNueva("precios.html", deHoy, env, { ...T[l], ...TEXTOS_SITIO[l], ...(textosDePreciosNueva(env, hoy)?.[l] ?? {}) });
  return new DOMParser().parseFromString(html ?? "", "text/html");
};
/** Lo que se lee, sin lo escondido para el lector de pantalla ni repetido. */
const leer = (raiz: ParentNode | null): string => (raiz?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("con la llave apagada la página es la de siempre", () => {
  it("sin definir, vacía, en 0, con un espacio o a medio poner, sale igual letra por letra", () => {
    const contexto = { t: (k: string) => String((T.es as Record<string, unknown>)[k] ?? (TEXTOS_SITIO.es as Record<string, unknown>)[k]), comision: { hay: false, poner: (x: string) => x }, retiro: { hay: false, poner: (x: string) => x }, envio: { poner: (x: string) => x }, evento: { hay: false, conDolares: false, poner: (x: string) => x }, conCompra: false, deHoy: "" } satisfies Contexto;
    const conError: Contexto = { ...contexto, t: (k) => { if (k.startsWith("pn")) throw new Error(k); return contexto.t(k); } };
    expect(precios(conError)).toEqual(deSiempre(conError));
    for (const mal of [{ VITE_PRECIO_EMPRESA: undefined }, { VITE_PRECIO_EMPRESA: "" }, { VITE_PRECIO_EMPRESA: "0" }, { VITE_PRECIO_EMPRESA: " 1" }, { VITE_COSTO_PREMIO: "" }, { VITE_PREMIO_MINIMO: "" }, { VITE_PREMIO_MINIMO: "1" }, { VITE_EVENTO_EMPRESA_PRECIO: "8,25" }, { VITE_GRATIS_MES: "" }, { VITE_CAMPANAS: "" }, { VITE_CAMPANAS: undefined }, { VITE_CAMPANAS: "0" }]) {
      expect(textosDePreciosNueva({ ...TODO, ...mal }), JSON.stringify(mal)).toBeNull();
    }
    expect(armar({ ...TODO, VITE_PRECIO_EMPRESA: "0" }).querySelector(".px, .px-planes")).toBeNull();
  });
});

describe.each(Object.entries(ARMADOS))("los textos, %s", (_, env) => {
  const todos = [undefined, AL_REVES].flatMap((hoy) => Object.entries(textos(env, hoy)).flatMap(([l, t]) => Object.entries(t).map(([k, v]) => [l, k, v] as const)));

  it("son las mismas claves en los dos idiomas", () => {
    for (const hoy of [undefined, AL_REVES]) expect(Object.keys(textos(env, hoy).en).sort()).toEqual(Object.keys(textos(env, hoy).es).sort());
  });

  it("siguen las reglas de escritura, y el inglés va en ASCII", () => {
    for (const [l, k, v] of todos) {
      expect(v, k).not.toMatch(/[«»;·—–←-⇿]|\{|undefined|null|NaN/);
      if (l === "en") expect(v, k).toMatch(/^[\x20-\x7e\xa0]+$/);
      expect(v, k).not.toMatch(/\b(?:rifa|loter[ií]a|boleto|apuesta|raffle|lottery|ticket|bet)s?\b/i);
      expect(v, k).not.toMatch(/\b(?:token|hash|firma|red|XLM|USDC|cr[eé]ditos?|credits?|suscripci[oó]n|subscription)\b/i);
      // La cuenta de Tinkazo no se llama billetera: esa palabra es solo para quien entra con la suya.
      if (k !== "pnBilletera") expect(v, k).not.toMatch(/\b(?:wallet|billetera)\b/i);
    }
  });

  it("no promete lo que no existe", () => {
    for (const [, k, v] of todos) {
      expect(v, k).not.toMatch(/informe|report|contactos|contacts|[uú]nicos|primeros|\bonly ones\b|the first/i);
      expect(v, k).not.toMatch(/otra (?:app|billetera)|another (?:app|wallet)/i);
      if (/^pn(?:Juntos|Modo|GenteJuntos)/.test(k)) expect(v, k).not.toMatch(/por mes|al mes|a month|monthly/i);
    }
  });
});

describe("los números salen de la configuración", () => {
  it("cada precio se dice con el suyo, con coma en español y punto en inglés", () => {
    const { es, en } = textos(TODO);
    expect([es.pnSueltoMonto, es.pnSueltoMontoEntero, es.pnSueltoMontoCentavos]).toEqual(["US$ 8,25", "8", ",25"]);
    expect([en.pnJuntosMonto, en.pnJuntosMontoEntero, en.pnJuntosMontoCentavos]).toEqual(["US$ 21.50", "21", ".50"]);
    expect(es.pnGenteCuantos).toMatch(/^4 eventos por mes/);
    expect(es.pnGenteMas).toBe("Después, US$ 0,70 cada uno.");
    expect(en.pnPremiosAparte).toContain("US$ 1.10");
    expect(es.pnRegla4).toContain("US$ 1,10");
    expect(es.pnRegla4).toContain("El más chico es de US$ 3.");
    expect(es.pnRegla5).toContain("cuesta US$ 0,30 cada vez, y lo menos que se pasa son US$ 1,30.");
    expect(en.pnRegla5).toContain("the least they can move is US$ 1.30.");
    expect(es.pnFilaCuantaB).toBe("Hasta 180");
    expect(es.pnGenteJuntos).toMatch(/^O 25 eventos por US\$ 6,20, para usar en 30 días\./);
    expect(es.pnJuntosCuantos).toBe("12 eventos, para usar en 30 días.");
    expect(es.pnRegla2).toContain(`hasta ${LO_QUE_ENTRA.conHuella} si entrás con tu huella, hasta ${LO_QUE_ENTRA.sinHuella} si no`);
  });

  it("lo que entra en un evento es lo que hace cumplir el portero", () => {
    const codigo = ["eventos", "cupos"].map((f) => readFileSync(resolve(`workers/patrocinio/src/${f}.ts`), "utf8")).join("\n");
    const { horas, conHuella, sinHuella, premios, sorteosPorMes } = LO_QUE_ENTRA;
    for (const linea of [`EVENTO_MS = ${horas} * 3_600_000`, `TANDAS_CON_LLAVE = ${conHuella}`, `TANDAS_SIN_LLAVE = ${sinHuella}`, `SELLOS_POR_MES = ${sorteosPorMes}`, `GANADORES_POR_SORTEO = ${premios}`]) expect(codigo).toContain(`export const ${linea};`);
  });

  it("ningún monto se puede partir en dos renglones", () => {
    for (const t of Object.values(textosDePreciosNueva(TODO) ?? {})) expect(Object.values(t).join("\n")).not.toMatch(/US\$ \d/);
  });

  it("la razón para comprarlos juntos es una cuenta, y no se dice si no conviene", () => {
    expect(textos(TODO).es.pnJuntosRazon).toBe("Cuesta menos que 3 eventos sueltos, y trae 12.");
    const doce = (precio: bigint) => masBaratoQue({ precio, eventos: 12, dias: 30 }, 100n);
    expect([doce(199n), doce(200n), doce(201n), doce(1_099n), doce(1_100n), doce(5_000n)]).toEqual([2, 3, 3, 11, null, null]);
    expect(textos({ ...TODO, VITE_PLAN_EMPRESA: "99:12:30" }).es).not.toHaveProperty("pnJuntosRazon");
  });

  it("un evento más y su botón se muestran solo con la venta abierta a todos, y si no, dice qué se puede hacer", () => {
    const { es: cerrada, en } = textos({ ...TODO, VITE_VENTA_ABIERTA: "" });
    expect(cerrada.pnGenteMas).toBe("El mes siguiente podés pedir otros 4.");
    expect(en.pnGenteMas).toBe("You can ask for 4 more next month.");
    // No manda a buscar algo que la página no dice cómo conseguir.
    for (const v of [...Object.values(cerrada), ...Object.values(en)]) expect(v).not.toMatch(/cup[oó]n/i);
    expect(cerrada.pnRegla3).not.toContain("suelto");
    expect(cerrada).not.toHaveProperty("pnSumar");
    expect(cerrada).not.toHaveProperty("pnGenteJuntos");
    expect(textos(TODO).es.pnRegla3).toMatch(/vale un año.*Nada se renueva solo\.$/);
  });

  it("donde se entra con la cuenta de Tinkazo no se ofrece comprar hasta que se pueda comprar con ella", () => {
    const comprar = ["pnSumar", "pnGenteJuntos"];
    for (const VITE_INGRESO_PROPIO of ["1", "piloto"]) {
      const env = { ...TODO, VITE_INGRESO_PROPIO }, hoy = textos(env).es, doc = armar(env);
      expect(hoy.pnGenteMas).toBe("El mes siguiente podés pedir otros 4.");
      for (const k of comprar) expect(hoy, k).not.toHaveProperty(k);
      expect(doc.querySelector('a[href*="sumar"]')).toBeNull();
      expect(leer(doc.querySelector("main"))).not.toContain("US$\u00a00,70");
      const conCompra = textos(env, { ...HOY, compraConLaCuentaDeTinkazo: true }).es;
      expect(conCompra.pnGenteMas).toBe("Después, US$ 0,70 cada uno.");
      for (const k of comprar) expect(conCompra, k).toHaveProperty(k);
    }
    for (const VITE_INGRESO_PROPIO of ["", "0"]) expect(textos({ ...TODO, VITE_INGRESO_PROPIO }).es.pnSumar).toBe("Sumar eventos");
    // Lo que abre hoy Sumar eventos con esa cuenta (F8) ofrece el cupón y ningún pago. El día que ofrezca otra cosa, se mira este dato.
    expect(FALLOS.F8.principal === "cupon").toBe(!HOY.compraConLaCuentaDeTinkazo);
  });

  it("la devolución por días se dice recién cuando exista, y los términos no la niegan", () => {
    const hoy = textos(TODO), despues = textos(TODO, { ...HOY, devolucionPorDias: true });
    for (const x of [hoy.es.pnRegla7, hoy.en.pnRegla7]) expect(x).not.toMatch(/\d/);
    expect(hoy.es.pnRegla7).toBe("Siempre que falle algo nuestro, te devolvemos todo.");
    expect(despues.es.pnRegla7).toContain(`hace ${PLAZOS.devolver} días o menos`);
    expect(despues.en.pnRegla7).toContain(`${PLAZOS.devolver} days ago or less`);
    // Lo que dicen hoy los términos, a los que lleva el botón de abajo de la página. Si cambian, cambia el dato.
    expect(TEXTOS_COBRO.es.tmCompraDevolver?.includes("Lo que ya compraste no se devuelve, salvo que algo falle de nuestro lado.")).toBe(!HOY.devolucionPorDias);
  });
});

describe("cada frase que va a cambiar depende de su propio dato", () => {
  const sin = (k: keyof LoDeHoy): Record<string, string> => textos(TODO, { ...HOY, [k]: !HOY[k] }).es;
  it("al cambiar uno, cambia lo suyo y nada más", () => {
    const antes = textos(TODO).es, cambios: Record<keyof LoDeHoy, string[]> = {
      devolucionPorDias: ["pnRegla7"], compraConLaCuentaDeTinkazo: [], soloDolaresDigitales: ["pnConQue"], sinFactura: ["pnFactura"], elQrVaEnUnaPantalla: ["pnQr"], gratisMientrasHayaLugar: ["pnGenteCuantos"],
      logoParaTodos: ["pnFilaLogo", "pnFilaMarca"], eventoDeEmpresaPorUnAnio: ["pnDia", "pnRegla3"], premioEsperaSieteDias: ["pnRegla5"],
    };
    for (const k of Object.keys(HOY) as (keyof LoDeHoy)[]) {
      const ahora = sin(k);
      expect([...new Set([...Object.keys(antes), ...Object.keys(ahora)])].filter((c) => antes[c] !== ahora[c]).sort(), k).toEqual(cambios[k]);
    }
  });
  it("antes de pagar dice lo de hoy, y sin nada de eso queda lo que no cambia", () => {
    const dice = (hoy?: LoDeHoy) => [...armar(TODO, "es", hoy).querySelectorAll(".px-antes li")].map((x) => x.getAttribute("data-i"));
    expect(dice()).toEqual(["pnConQue", "pnCargar", "pnFactura", "pnDia", "pnQr", "pnBilletera"]);
    expect(dice(AL_REVES)).toEqual(["pnCargar", "pnBilletera"]);
  });
  it("mientras el evento de empresa quede atado al día que se elige, lo dice antes de pagar y en las reglas", () => {
    const { es } = textos(TODO);
    expect(es.pnDia).toBe("El evento de tu empresa es para el día y la hora que elegís. Si los cambiás, es otro evento.");
    expect(es.pnRegla3).toContain("El de tu empresa es para el día y la hora que elegís.");
    expect(es.pnRegla3).not.toContain("dentro de un año");
  });
});

it("el premio en su cuenta se promete solo donde una empresa lo da en dólares", () => {
  for (const hoy of [HOY, { ...HOY, premioEsperaSieteDias: true }]) {
    const { es, en } = textos(TODO, hoy);
    expect(es.pnRegla5).toMatch(/^Si una empresa da premios en dólares, recibe el suyo entero en su cuenta de Tinkazo/);
    expect(en.pnRegla5).toMatch(/^If a business gives prizes in dollars, they get theirs in full in their Tinkazo account/);
  }
});

it("se elige cuántos eventos antes de leer el precio, y todo lo que cambia viene después", () => {
  const empresa = armar(TODO).querySelector(".px-p-empresa"), elegir = empresa?.querySelector(".px-modo");
  const cambia = [...(empresa?.querySelectorAll(".px-de-uno, .px-de-juntos") ?? [])];
  expect(cambia).toHaveLength(4);
  for (const x of cambia) expect((elegir?.compareDocumentPosition(x) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

describe.each(Object.entries(ARMADOS))("la página, %s", (nombre, env) => {
  let doc: Document;
  beforeAll(() => void (doc = armar(env)));

  it("dice todo sin JavaScript, sin nada a medio llenar y con más de doscientas cincuenta palabras", () => {
    const main = doc.querySelector("main");
    expect(leer(main)).not.toMatch(/\{\w+\}|undefined|\[object/);
    expect(leer(main).split(" ").length).toBeGreaterThan(250);
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    const ids = [...doc.querySelectorAll("[id]")].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("las dos tarjetas, con una acción principal, y la de elegir solo con los planes", () => {
    expect([...doc.querySelectorAll(".px-plan h2")].map(leer)).toEqual(["Para tu gente", "Para tu empresa"]);
    expect(doc.querySelectorAll("main .s-tecla")).toHaveLength(1);
    expect(doc.querySelector("main .s-tecla")?.getAttribute("href")).toBe("/#sortear");
    const conPlanes = nombre.includes("planes") || nombre.includes("todo");
    expect([...doc.querySelectorAll(".px-modo label")].map(leer)).toEqual(conPlanes ? ["Por evento", "12 eventos"] : []);
    expect(doc.querySelectorAll(".px-de-juntos").length > 0).toBe(conPlanes);
    // Un navegador que no sabe esconder el que no se eligió muestra los dos: cada uno dice cuál es, al lado de su precio.
    expect([...doc.querySelectorAll(".px-rotulo")].map((x) => [leer(x), leer(x.nextElementSibling?.querySelector(".sr-only") ?? null)])).toEqual(conPlanes ? [["Por evento", "US$ 8,25"], ["12 eventos", "US$ 21,50"]] : []);
    for (const l of doc.querySelectorAll("label")) expect(doc.getElementById(l.htmlFor)?.getAttribute("type")).toBe("radio");
    const conVenta = nombre.includes("venta") || nombre.includes("todo");
    expect(doc.querySelector('main a[href="/?sumar=1#sortear"]') !== null).toBe(conVenta);
  });

  it("la tabla es una tabla, también para el lector de pantalla, y cada casilla dice algo", () => {
    const tabla = doc.querySelector("table");
    expect(doc.getElementById(tabla?.getAttribute("aria-labelledby") ?? "")?.textContent).toBe("Qué trae cada uno");
    expect([...(tabla?.querySelectorAll('thead th[scope="col"]') ?? [])].map(leer)).toEqual(["Qué trae", "Tu gente", "Tu empresa"]);
    const filas = [...(tabla?.querySelectorAll("tbody tr") ?? [])];
    // El logo va solo en los sorteos de empresa: es un renglón con el color y la página, y no uno aparte.
    expect(filas).toHaveLength(9);
    for (const f of filas) {
      expect(f.querySelectorAll('th[scope="row"]')).toHaveLength(1);
      const casillas = [...f.querySelectorAll("td")].map((c) => leer(c.querySelector("span:not([aria-hidden])")));
      expect(casillas).toHaveLength(2);
      expect(casillas.every((x) => x.length > 0), leer(f)).toBe(true);
    }
    // La hoja la dibuja con cajas, y ahí algunos navegadores dejan de decir que es una tabla: el papel va escrito.
    for (const [q, papel] of [["table", "table"], ["tr", "row"], ["td", "cell"], ["tbody th", "rowheader"], ["thead th", "columnheader"]] as const) for (const x of doc.querySelectorAll(q)) expect(x.getAttribute("role"), q).toBe(papel);
  });

  it("las reglas son siete, y ninguna acción es un texto suelto", () => {
    expect(doc.querySelectorAll(".px-reglas li")).toHaveLength(7);
    expect(leer(doc.querySelector(".px-nunca"))).toBe(`${T.es.prNever4} ${T.es.prSponsorNota}`);
    for (const a of doc.querySelectorAll("main a")) expect(a.className, a.outerHTML).toMatch(/s-tecla|s-boton|px-negro/);
  });
});

it("la hoja esconde el precio que no se eligió, y saca los botones de elegir, solo donde sabe hacerlo", () => {
  const css = readFileSync(resolve("src/sitio/precios-nueva.css"), "utf8"), [antes = "", adentro = ""] = css.split("@supports selector(:has(a)) {");
  expect(antes).toMatch(/\.px-modo \{[^}]*display: none;/);
  expect(antes).toMatch(/\.px-rotulo \{[^}]*display: block;/);
  expect(antes).not.toMatch(/:has\((?!a\))/);
  const suyo = adentro.slice(0, adentro.indexOf("\n}"));
  for (const x of [".px-modo { display: grid; }", ".px-rotulo { display: none; }", ".px-modo + .px-arriba .px-quien { margin-top: 0; }", ".px-plan:has(#px-uno:checked) .px-de-juntos"]) expect(suyo).toContain(x);
});

it("en inglés la página dice lo mismo, con todas sus partes", () => {
  const es = armar(TODO), en = armar(TODO, "en"), claves = (d: Document) => [...d.querySelectorAll("main [data-i]")].map((x) => x.getAttribute("data-i"));
  expect(claves(en)).toEqual(claves(es));
  expect(leer(en.querySelector(".px-p-empresa"))).toContain("US$ 8.25");
});
