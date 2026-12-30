// Prueba la parte pura de la revisión del portero (scripts/lib/revision-portero.mjs): la que comparten el guion de
// GitHub (scripts/lib/vigilar-portero.mjs) y el Worker del vigilante (workers/vigilante). Que no traiga nada de Node
// (el Worker la empaqueta), que el guion use las mismas funciones y no una copia, y qué se da por arreglado.
// Las pruebas de la revisión en sí (cada problema, cuándo avisar) siguen en vigilar-portero.test.mjs, sin aflojar.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as guion from "./vigilar-portero.mjs";
import * as puro from "./revision-portero.mjs";

const NOMBRES_COMPARTIDOS = [
  "MARGEN_MINIMO",
  "MAX_SIN_EXPLICAR",
  "TRAMOS_SIN_EXPLICAR",
  "RECORDATORIO_HORAS",
  "decidirAviso",
  "escribirRecordado",
  "leerRecordado",
  "revisarPortero",
  "sinRecordar",
];

describe("revision-portero.mjs: la parte pura", () => {
  it("no importa nada ni toca el proceso de Node: el Worker la empaqueta tal cual", () => {
    const fuente = readFileSync(new URL("./revision-portero.mjs", import.meta.url), "utf8");
    expect(fuente).not.toMatch(/^\s*import\s/m);
    expect(fuente).not.toMatch(/\bimport\s*\(/);
    expect(fuente).not.toMatch(/\brequire\s*\(/);
    expect(fuente).not.toMatch(/\bnode:/);
    expect(fuente).not.toMatch(/\bprocess\b/);
    expect(fuente).not.toMatch(/\bconsole\b/);
  });

  it("el guion de GitHub usa las mismas funciones y constantes, no una copia", () => {
    for (const nombre of NOMBRES_COMPARTIDOS) {
      expect(puro[nombre], nombre).toBeDefined();
      expect(guion[nombre], nombre).toBe(puro[nombre]);
    }
  });

  it("la clave de que el portero no contestó es una sola, la misma que usa el guion", () => {
    expect(puro.SIN_LECTURA).toBe("sin-lectura");
    expect(puro.decidirAviso({ claves: [puro.SIN_LECTURA], ahora: new Date(0) }).siguiente.claves).toEqual(["sin-lectura"]);
  });

  it("la clave de los créditos que no cubren las compras con QR en curso vive acá, así la ven el guion y el Worker", () => {
    const estado = { red: "mainnet", modo: "portero", alerta: false, creditos: 2529, piso: 2000, reservasCompras: 530, firmasSinExplicar: 0, patrocinioPollar: { esperado: true, prendidos: [] } };
    expect(puro.revisarPortero(estado).claves).toEqual(["creditos-bajo-las-reservas"]);
    expect(guion.revisarPortero).toBe(puro.revisarPortero);
    // El texto del registro público no lleva cifras.
    expect(puro.revisarPortero(estado).problemas[0]).not.toMatch(/\d/);
    expect(puro.revisarPortero(estado).problemas[0]).toContain("los canjes de cupones se frenan si los créditos tampoco cubren el piso más lo reservado por las compras ya cargadas");
  });
});

describe("las variables mal escritas del portero (faltaAltas)", () => {
  const bien = { red: "mainnet", modo: "portero", alerta: false, creditos: 99_000, piso: 2000, firmasSinExplicar: 0, patrocinioPollar: { esperado: true, prendidos: [] } };

  it("con nombres avisa, con los nombres limpios y ordenados en la clave y en el texto, sin cifras", () => {
    const r = puro.revisarPortero({ ...bien, faltaAltas: ["recargo-qr", "compras-qr-piloto"] });
    expect(r.claves).toEqual(["variables-mal-escritas:compras-qr-piloto,recargo-qr"]);
    expect(r.problemas[0]).toContain("compras-qr-piloto, recargo-qr");
    expect(r.problemas[0]).not.toMatch(/\d/);
    expect(puro.grupoDeClave(r.claves[0])).toBe("variables-mal-escritas");
    expect(puro.revisarPortero({ ...bien, faltaAltas: ["cupon\r\nsecreto"] }).claves).toEqual(["variables-mal-escritas:cupon secreto"]);
  });

  it("sin el campo, con la lista vacía o con algo que no es una lista, no avisa nada", () => {
    for (const faltaAltas of [undefined, [], "recargo-qr", null, 3]) expect(puro.revisarPortero({ ...bien, faltaAltas }).claves, JSON.stringify(faltaAltas)).toEqual([]);
  });

  it("una variable más es otra clave, así avisa de nuevo", () => {
    const una = puro.revisarPortero({ ...bien, faltaAltas: ["recargo-qr"] }).claves;
    const dos = puro.revisarPortero({ ...bien, faltaAltas: ["recargo-qr", "precios"] }).claves;
    expect(puro.decidirAviso({ claves: dos, recordado: { claves: una, avisadoEn: new Date(0).toISOString() }, ahora: new Date(60_000) }).avisar).toBe(true);
  });
});

describe("las devoluciones de sellos a mano (devolucionesAMano)", () => {
  const bien = { red: "mainnet", modo: "portero", alerta: false, creditos: 99_000, piso: 2000, firmasSinExplicar: 0, patrocinioPollar: { esperado: true, prendidos: [] } };
  const TEXTO = "la tabla del tope de cada sorteo no se pudo crear: los sellos que entran tarde ya no se devuelven solos y quedan anotados para devolverlos a mano";

  it("con true avisa con su propia clave y su texto, sin cifras y sin decir que hay variables mal escritas", () => {
    const r = puro.revisarPortero({ ...bien, devolucionesAMano: true });
    expect(r.claves).toEqual(["devoluciones-a-mano"]);
    expect(r.problemas).toEqual([TEXTO]);
    expect(r.problemas[0]).not.toMatch(/\d/);
    expect(r.problemas[0]).not.toMatch(/mal escrit|cerrad/);
    expect(puro.grupoDeClave("devoluciones-a-mano")).toBe("devoluciones-a-mano");
    // Es la misma función que usa el guion de GitHub.
    expect(guion.revisarPortero({ ...bien, devolucionesAMano: true }).claves).toEqual(["devoluciones-a-mano"]);
  });

  it("sin el campo, o con cualquier cosa que no sea true, no avisa nada", () => {
    for (const devolucionesAMano of [undefined, false, null, "true", 1, {}]) {
      expect(puro.revisarPortero({ ...bien, devolucionesAMano }).claves, JSON.stringify(devolucionesAMano)).toEqual([]);
    }
  });

  it("junto a una variable mal escrita son dos problemas, y arreglar una no da por arreglada la otra", () => {
    const r = puro.revisarPortero({ ...bien, faltaAltas: ["recargo-qr"], devolucionesAMano: true });
    expect(r.claves).toEqual(["variables-mal-escritas:recargo-qr", "devoluciones-a-mano"]);
    expect(puro.arreglados(r.claves, ["devoluciones-a-mano"])).toEqual(["variables-mal-escritas:recargo-qr"]);
    expect(puro.arreglados(r.claves, ["variables-mal-escritas:recargo-qr"])).toEqual(["devoluciones-a-mano"]);
  });
});

describe("la bolsa del permiso por horas (passkey.bolsas.permiso)", () => {
  const bien = { red: "mainnet", modo: "portero", alerta: false, creditos: 99_000, piso: 2000, firmasSinExplicar: 0, patrocinioPollar: { esperado: true, prendidos: [] } };
  const conBolsa = (gastado, tope) => puro.revisarPortero({ ...bien, passkey: { gasto24h: { permiso: gastado }, bolsas: { permiso: tope }, renta: { mantenidas: 1, miradas24h: 1 } } });

  it("pasado el 80 % de su tope avisa, sin cifras, y antes no", () => {
    expect(conBolsa(24_000_000, 30_000_000).claves).toEqual([]);
    for (const gastado of [24_000_001, 30_000_000]) {
      const r = conBolsa(gastado, 30_000_000);
      expect(r.claves).toEqual(["permiso-cerca-del-tope"]);
      expect(r.problemas[0]).not.toMatch(/\d/);
    }
  });

  it("con el permiso apagado el estado no trae su bolsa, y no dice nada", () => {
    expect(conBolsa(undefined, undefined).claves).toEqual([]);
  });
});

describe("las bolsas del día de los sellos (passkey.bolsas.sello y topeGeneralStroops)", () => {
  const bien = { red: "mainnet", modo: "portero", alerta: false, creditos: 99_000, piso: 2000, firmasSinExplicar: 0, patrocinioPollar: { esperado: true, prendidos: [] } };
  const XLM = 10_000_000;
  const conLlave = (gastado, apartado, tope = 8 * XLM) => ({ ...bien, passkey: { gasto24h: { sello: gastado * XLM }, bolsas: { sello: tope }, renta: { mantenidas: 1, miradas24h: 1 } }, eventos: { listo: true, apartadoLlave: apartado * XLM } });
  const general = (gasto, guardado, apartado) => ({ ...bien, topeGeneralStroops: 15 * XLM, gasto24h: gasto * XLM, reservadoParaSorteos: guardado * XLM, eventos: { listo: true, apartadoCuentas: apartado * XLM } });

  it("pasado el 80 % avisa sin cifras, con lo que apartaron los eventos abiertos contado, y antes no", () => {
    expect(puro.revisarPortero(conLlave(4, 2.4)).claves).toEqual([]);
    expect(puro.revisarPortero(conLlave(4, 2.5)).claves).toEqual(["bolsa-de-la-llave"]);
    expect(puro.revisarPortero(general(8, 2, 2)).claves).toEqual([]);
    expect(puro.revisarPortero(general(8, 2, 2.1)).claves).toEqual(["bolsa-general"]);
    for (const e of [conLlave(8, 0), general(15, 0, 0)]) expect(puro.revisarPortero(e).problemas[0]).not.toMatch(/\d/);
    expect(guion.revisarPortero(conLlave(8, 0)).claves).toEqual(["bolsa-de-la-llave"]);
  });

  it("ya avisada, sigue siendo la misma hasta bajar del 60 %: cruzar el tope otra vez no manda otro aviso", () => {
    let recordado = puro.sinRecordar();
    const avisos = [];
    [3, 6.5, 6.3, 6.6, 5, 6.5, 4.9, 4.7, 5, 6.5].forEach((gastado, i) => {
      const { claves } = puro.revisarPortero(conLlave(gastado, 0), recordado.claves);
      const seArreglo = puro.arreglados(recordado.claves, claves).length > 0;
      const d = puro.decidirAviso({ claves, recordado, ahora: new Date(i * 600_000) });
      recordado = d.siguiente;
      if (d.avisar || seArreglo) avisos.push([gastado, d.avisar ? "aviso" : "arreglado"]);
    });
    expect(avisos).toEqual([[6.5, "aviso"], [4.7, "arreglado"], [6.5, "aviso"]]);
  });

  it("si alguien llegó a sus 8 de regalo y espera, avisa aunque la bolsa esté lejos del 80 %, y sin nadie esperando no", () => {
    const con = (eventos) => puro.revisarPortero({ ...conLlave(4, 0), eventos: { listo: true, ...eventos } });
    for (const x of [{ esperanLlave: 1, esperanCuentas: 0 }, { esperanCuentas: 3 }]) expect(con(x).claves).toEqual(["regalo-en-espera"]);
    for (const x of [{ esperanLlave: 0, esperanCuentas: 0 }, {}, { esperanLlave: "2" }]) expect(con(x).claves).toEqual([]);
  });

  it("sin la llave, sin los números o con un tope en 0 no dice nada", () => {
    for (const e of [bien, { ...bien, passkey: { gasto24h: null, bolsas: null, renta: { mantenidas: 0 } } }, conLlave(8, 0, 0), { ...bien, gasto24h: "9", topeGeneralStroops: 1 }]) expect(puro.revisarPortero(e).claves).toEqual([]);
  });
});

describe("la bolsa de red de los eventos pagados (apartado.red)", () => {
  const bien = { red: "mainnet", modo: "portero", alerta: false, creditos: 99_000, piso: 2000, firmasSinExplicar: 0, patrocinioPollar: { esperado: true, prendidos: [] } };
  const conRed = (gasto24h, vendido, tope = 150_000_000) => puro.revisarPortero({ ...bien, apartado: { eventos: 0, premios: 0, gente: 0, total: 0, red: { gasto24h, tope, vendido } } });

  it("avisa antes de la noche si lo vendido no entraría con la red cara, y cuando ya va por el 80 % de su tope", () => {
    expect(conRed(120_000_000, 30_000_000).claves).toEqual([]);
    for (const [gastado, vendido, clave] of [[0, 150_000_001, "red-de-pagados:vendida"], [120_000_000, 30_000_001, "red-de-pagados:vendida"], [120_000_001, 0, "red-de-pagados:llena"], [150_000_000, 150_000_000, "red-de-pagados:llena"]]) {
      const r = conRed(gastado, vendido);
      expect(r.claves).toEqual([clave]);
      expect(r.problemas[0]).not.toMatch(/\d/);
    }
    // Es el mismo problema más cerca: pasar de uno al otro no lo da por arreglado.
    expect(puro.arreglados(["red-de-pagados:vendida"], ["red-de-pagados:llena"])).toEqual([]);
  });

  it("apagado el estado no trae el bloque, y no dice nada", () => {
    for (const apartado of [undefined, null, {}, { red: null }, { red: { gasto24h: "9", tope: null } }]) expect(puro.revisarPortero({ ...bien, apartado }).claves).toEqual([]);
  });
});

describe("la renta de las cuentas de la llave (passkey.renta)", () => {
  const bien = { red: "mainnet", modo: "portero", alerta: false, creditos: 99_000, piso: 2000, firmasSinExplicar: 0, patrocinioPollar: { esperado: true, prendidos: [] } };
  const conRenta = (renta) => puro.revisarPortero({ ...bien, passkey: { renta } });

  it("sin el bloque passkey (la llave apagada), nada; con la renta mirando sus cuentas, nada", () => {
    expect(puro.revisarPortero(bien).claves).toEqual([]);
    expect(conRenta({ mantenidas: 3, miradas24h: 3 }).claves).toEqual([]);
    expect(conRenta({ mantenidas: 0, miradas24h: 0 }).claves).toEqual([]);
  });

  it("apagada sin su tabla o sin su cuenta avisa, con su motivo y sin cifras", () => {
    for (const [apagada, clave] of [
      ["tabla", "renta-apagada:tabla"],
      ["tablas", "renta-apagada:tablas"],
      ["error", "renta-apagada:error"],
      ["sin-cuenta", "renta-apagada:sin-cuenta"],
      ["cuenta-inexistente", "renta-apagada:cuenta-inexistente"],
      ["sin-patrocinadora", "renta-apagada:sin-patrocinadora"],
      ["sin-firmante", "renta-apagada:sin-firmante"],
      ["firmante-renta", "renta-apagada:firmante-renta"],
      ["rara\n", "renta-apagada:otro"],
    ]) {
      const r = conRenta({ apagada, mantenidas: 2, miradas24h: 0 });
      expect(r.claves).toEqual([clave]);
      expect(r.problemas[0]).toMatch(/apagada/);
      expect(r.problemas[0]).not.toMatch(/\d/);
      expect(puro.grupoDeClave(clave)).toBe("renta");
    }
  });

  it("un día sin mirar ninguna de las cuentas que mantiene avisa; sin poder leer la renta, también", () => {
    expect(conRenta({ mantenidas: 2, miradas24h: 0 }).claves).toEqual(["renta-sin-mirar"]);
    for (const renta of [null, "x", undefined]) expect(conRenta(renta).claves, JSON.stringify(renta)).toEqual(["renta-sin-leer"]);
  });

  it("con la llave en pausa, un día sin mirar no es una traba: la pausa la frena a propósito", () => {
    expect(puro.revisarPortero({ ...bien, passkey: { pausa: true, renta: { mantenidas: 2, miradas24h: 0 } } }).claves).toEqual([]);
    expect(puro.revisarPortero({ ...bien, passkey: { pausa: false, renta: { mantenidas: 2, miradas24h: 0 } } }).claves).toEqual(["renta-sin-mirar"]);
  });

  it("cuentas que la renta no pudo pagar (sin lugar en la bolsa o sin su cuenta en la red) avisan, sin cifras", () => {
    for (const renta of [
      { mantenidas: 3, miradas24h: 1, sinBolsa: 2, sinCuentaEnLaRed: 0 },
      { mantenidas: 3, miradas24h: 1, sinBolsa: 0, sinCuentaEnLaRed: 2 },
    ]) {
      const r = conRenta(renta);
      expect(r.claves, JSON.stringify(renta)).toEqual(["renta-sin-pagar"]);
      expect(r.problemas[0]).not.toMatch(/\d/);
      expect(puro.grupoDeClave("renta-sin-pagar")).toBe("renta");
    }
    expect(conRenta({ mantenidas: 3, miradas24h: 3, sinBolsa: 0, sinCuentaEnLaRed: 0 }).claves).toEqual([]);
    // Sin la cuenta en la red, el estado dice apagada: cuenta-inexistente, y eso es lo que avisa.
    expect(conRenta({ apagada: "cuenta-inexistente", mantenidas: 3, miradas24h: 0, sinCuentaEnLaRed: 3 }).claves).toEqual(["renta-apagada:cuenta-inexistente"]);
  });
});

describe("prendidosLimpios: las banderas del patrocinio, como entran a la clave y al correo", () => {
  it("limpia, ordena y acota: caracteres de control a un espacio, 70 por bandera y diez como mucho", () => {
    expect(puro.prendidosLimpios(["sponsor_b", "sponsor_a"])).toEqual(["sponsor_a", "sponsor_b"]);
    expect(puro.prendidosLimpios(["sponsor_\r\tcon\u0000cosas", `sponsor_${"a".repeat(80)}`])).toEqual(["sponsor_ con cosas", `sponsor_${"a".repeat(62)}`]);
    const muchas = Array.from({ length: 30 }, (_, i) => `sponsor_${String(i).padStart(2, "0")}`);
    expect(puro.prendidosLimpios([...muchas].reverse())).toEqual(muchas.slice(0, 10));
  });

  it("lo que no es una lista queda en una lista vacía, y la clave usa la misma función", () => {
    for (const raro of [undefined, null, "sponsor_a", 7, {}]) expect(puro.prendidosLimpios(raro), String(raro)).toEqual([]);
    const prendidos = ["sponsor_z", "sponsor_y\n", ...Array.from({ length: 12 }, (_, i) => `sponsor_${String(i).padStart(2, "0")}`)];
    const clave = puro.revisarPortero({ red: "mainnet", modo: "portero", alerta: false, creditos: 9000, piso: 2000, firmasSinExplicar: 0, patrocinioPollar: { esperado: false, prendidos } }).claves;
    expect(clave).toEqual([`patrocinio-prendido:${puro.prendidosLimpios(prendidos).join(",")}`]);
  });

  it("el módulo la define una sola vez: ni el guion ni el Worker llevan su propia copia de la limpieza", () => {
    const worker = readFileSync(new URL("../../workers/vigilante/src/mensaje.ts", import.meta.url), "utf8");
    expect(worker).toContain("prendidosLimpios");
    expect(worker).not.toMatch(/\.map\(String\)/);
    expect(worker).not.toMatch(/\\u0000-\\u001f\\u007f-\\u009f/);
  });
});

describe("arreglados: qué problemas ya avisados dejaron de estar", () => {
  it("sin nada avisado no hay nada arreglado", () => {
    expect(puro.arreglados([], [])).toEqual([]);
    expect(puro.arreglados([], ["creditos-bajos"])).toEqual([]);
  });

  it("un problema avisado que ya no está se da por arreglado", () => {
    expect(puro.arreglados(["creditos-bajos"], [])).toEqual(["creditos-bajos"]);
    expect(puro.arreglados(["creditos-bajos", "altas-pausadas"], ["altas-pausadas"])).toEqual(["creditos-bajos"]);
    expect(puro.arreglados(["altas-pausadas", "creditos-bajos"], [])).toEqual(["altas-pausadas", "creditos-bajos"]);
  });

  it("uno que sigue, aunque más grave o menos grave, no está arreglado", () => {
    expect(puro.arreglados(["creditos-bajos"], ["creditos-bajo-el-piso"])).toEqual([]);
    expect(puro.arreglados(["creditos-bajo-el-piso"], ["creditos-bajos"])).toEqual([]);
    expect(puro.arreglados(["creditos-bajos"], ["creditos-sin-leer"])).toEqual([]);
    // Los créditos que no cubren las compras con QR en curso son el mismo problema de créditos, en otro tramo.
    expect(puro.arreglados(["creditos-bajo-las-reservas"], ["creditos-bajo-el-piso"])).toEqual([]);
    expect(puro.arreglados(["creditos-bajos"], ["creditos-bajo-las-reservas"])).toEqual([]);
    expect(puro.arreglados(["creditos-bajo-las-reservas"], [])).toEqual(["creditos-bajo-las-reservas"]);
    expect(puro.arreglados(["patrocinadora-baja:saldo-bajo"], ["patrocinadora-casi-sin-saldo"])).toEqual([]);
    expect(puro.arreglados(["firmas-sin-explicar:mas-de-10"], ["firmas-sin-explicar:mas-de-50"])).toEqual([]);
    expect(puro.arreglados(["patrocinio-prendido:sponsor_trustlines"], ["patrocinio-prendido:sponsor_all_contracts,sponsor_trustlines"])).toEqual([]);
  });

  it("el portero que pasa de apagado a Pollar sigue sin pagar: no se da por arreglado. Al volver a pagar, sí", () => {
    expect(puro.grupoDeClave("modo:apagado")).toBe(puro.grupoDeClave("modo:pollar"));
    expect(puro.arreglados(["modo:apagado"], ["modo:pollar"])).toEqual([]);
    expect(puro.arreglados(["modo:pollar"], [])).toEqual(["modo:pollar"]);
    expect(puro.arreglados(["modo:apagado", "portero-sin-llave"], ["modo:apagado"])).toEqual(["portero-sin-llave"]);
    expect(puro.grupoDeClave("portero-sin-llave")).not.toBe(puro.grupoDeClave("modo:apagado"));
  });

  it("un problema de otro grupo no tapa al arreglado", () => {
    expect(puro.arreglados(["creditos-bajos"], ["patrocinadora-baja:saldo-bajo"])).toEqual(["creditos-bajos"]);
  });

  it("si lo único que hay es que el portero no contesta, no se sabe qué se arregló", () => {
    expect(puro.arreglados(["creditos-bajos"], ["sin-lectura"])).toEqual([]);
    expect(puro.arreglados([], ["sin-lectura"])).toEqual([]);
  });

  it("el portero que vuelve a contestar es un arreglo, aunque siga el problema de antes", () => {
    expect(puro.arreglados(["creditos-bajos", "sin-lectura"], ["creditos-bajos"])).toEqual(["sin-lectura"]);
    expect(puro.arreglados(["sin-lectura"], [])).toEqual(["sin-lectura"]);
  });

  it("no depende del orden ni de las repeticiones", () => {
    expect(puro.arreglados(["b", "a", "b"], ["a"])).toEqual(["b"]);
  });
});

describe("grupoDeClave: las claves de un mismo problema que empeora o mejora", () => {
  it("junta los tramos de cada problema", () => {
    expect(puro.grupoDeClave("creditos-bajos")).toBe(puro.grupoDeClave("creditos-bajo-el-piso"));
    expect(puro.grupoDeClave("creditos-bajo-las-reservas")).toBe(puro.grupoDeClave("creditos-bajo-el-piso"));
    expect(puro.grupoDeClave("patrocinadora-baja:saldo-bajo")).toBe(puro.grupoDeClave("patrocinadora-casi-sin-saldo"));
    expect(puro.grupoDeClave("firmas-sin-explicar:mas-de-10")).toBe(puro.grupoDeClave("firmas-sin-explicar:mas-de-200"));
    expect(puro.grupoDeClave("creditos-bajos")).not.toBe(puro.grupoDeClave("altas-pausadas"));
  });
});
