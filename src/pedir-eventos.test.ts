// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import viteConfig from "../vite.config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gratisMesEnElBuild, sorteosDelGratisMes } from "./alta-textos-con-cobro";
import { TEXTOS_DE_PEDIR, abrirElPedido, abrirPorCorreo, anotarMesRecibido, cuantosPorMes, enlaceParaPedir, enlacePorCorreo, lineaParaPedir, mesRecibido, numeroParaPedir, piezaParaPedir, sePuedePedir } from "./pedir-eventos";

/**
 * Quiero más eventos (#775): con número, sin número, con uno mal escrito y apagado, en los dos idiomas. El mensaje es siempre el mismo y no
 * lleva nada de la persona, y la fecha sale de lo que dijo el servicio.
 */

const IDIOMAS = ["es", "en"] as const;
/** Un número inventado, con la forma de uno de verdad. */
const NUMERO = "19995550100";
const MENSAJE = { es: "Hola. Se me acabaron los eventos en Tinkazo y quiero más. ¿Cómo pago?", en: "Hi. I ran out of events on Tinkazo and I want more. How do I pay?" };

const con = (pedir: string, numero = ""): void => {
  vi.stubEnv("VITE_PEDIR_EVENTOS", pedir);
  vi.stubEnv("VITE_WHATSAPP_EVENTOS", numero);
};
beforeEach(() => {
  con("");
  vi.stubEnv("VITE_GRATIS_MES", "1");
  vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("cuándo está el botón", () => {
  it("vacías las dos, no está. Lo prende el 1 exacto o un número bien escrito", () => {
    expect(sePuedePedir()).toBe(false);
    for (const v of ["0", "true", " 1", "1 ", "si"]) {
      con(v);
      expect(sePuedePedir(), v).toBe(false);
    }
    con("1");
    expect(sePuedePedir()).toBe(true);
    con("", NUMERO);
    expect(sePuedePedir()).toBe(true);
  });

  it("el número puede llevar el más, espacios, guiones o paréntesis", () => {
    for (const v of [NUMERO, `+${NUMERO}`, "+1 999 555-0100", " +1 (999) 555.0100 "]) {
      con("", v);
      expect(numeroParaPedir(), v).toBe(NUMERO);
    }
  });

  it("uno mal escrito o sin su país no se usa: solo, no prende nada, y con la otra variable el mensaje va por correo", () => {
    for (const v of ["5550100", "95550100", "0019995550100", "no-es-un-numero", `${NUMERO}x`, "1234567890123456", "https://example.org", "+"]) {
      con("", v);
      expect(numeroParaPedir(), v).toBeNull();
      expect(sePuedePedir(), v).toBe(false);
      con("1", v);
      expect(sePuedePedir(), v).toBe(true);
      expect(new URL(enlaceParaPedir("es")).protocol, v).toBe("mailto:");
    }
  });
});

describe("el mensaje", () => {
  it("por WhatsApp: la app en el celular y WhatsApp Web en la compu, con el mensaje escrito y nada más", () => {
    con("", `+${NUMERO}`);
    for (const l of IDIOMAS) {
      const celular = new URL(enlaceParaPedir(l, true));
      expect([celular.origin, celular.pathname]).toEqual(["https://wa.me", `/${NUMERO}`]);
      expect([...celular.searchParams]).toEqual([["text", MENSAJE[l]]]);
      const compu = new URL(enlaceParaPedir(l, false));
      expect([compu.origin, compu.pathname]).toEqual(["https://web.whatsapp.com", "/send"]);
      expect([...compu.searchParams]).toEqual([["phone", NUMERO], ["text", MENSAJE[l]]]);
    }
  });

  it("sin número, un correo a la dirección pública, con el asunto y el mensaje y nada más", () => {
    con("1");
    for (const l of IDIOMAS) {
      const u = new URL(enlaceParaPedir(l));
      expect([u.protocol, u.pathname]).toEqual(["mailto:", "hola@tinkazo.app"]);
      expect([...u.searchParams]).toEqual([["subject", TEXTOS_DE_PEDIR[l].boton], ["body", MENSAJE[l]]]);
    }
  });

  it("si no se abrió, el mismo mensaje por otro camino: el correo del celular sin WhatsApp, y si no, un correo en el navegador", () => {
    for (const l of IDIOMAS) {
      con("", NUMERO);
      const celular = new URL(enlacePorCorreo(l, true));
      expect([celular.protocol, celular.pathname]).toEqual(["mailto:", "hola@tinkazo.app"]);
      expect([...celular.searchParams]).toEqual([["subject", TEXTOS_DE_PEDIR[l].boton], ["body", MENSAJE[l]]]);
      // Una compu casi nunca tiene un programa de correo, y si ya se probó el correo del aparato no sirve repetirlo.
      const enElNavegador = [enlacePorCorreo(l, false)];
      con("1");
      enElNavegador.push(enlacePorCorreo(l, false), enlacePorCorreo(l, true));
      for (const e of enElNavegador) {
        const u = new URL(e);
        expect([u.origin, u.pathname]).toEqual(["https://mail.google.com", "/mail/"]);
        expect([...u.searchParams]).toEqual([["view", "cm"], ["fs", "1"], ["to", "hola@tinkazo.app"], ["su", TEXTOS_DE_PEDIR[l].boton], ["body", MENSAJE[l]]]);
      }
    }
  });

  it("WhatsApp se abre en otra pestaña, sin atarla a esta, y el correo en esta", () => {
    const tocados: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      tocados.push(this);
    });
    con("1", NUMERO);
    abrirElPedido("es");
    con("1");
    abrirElPedido("es");
    abrirPorCorreo("es");
    expect(tocados.map((a) => [new URL(a.href).protocol, a.target, a.rel])).toEqual([["https:", "_blank", "noopener noreferrer"], ["mailto:", "", ""], ["https:", "_blank", "noopener noreferrer"]]);
  });
});

describe("cuándo tiene más", () => {
  it("el 1 del mes que sigue al que ya recibió, también en diciembre y el último día, cuando el servicio ya cuenta el mes nuevo", () => {
    expect(lineaParaPedir("es", "2026-12")).toBe("El 1 de enero podés pedir 5 más, mientras haya lugar. Si los necesitás ahora, escribinos.");
    expect(lineaParaPedir("en", "2026-12")).toBe("Get 5 more on January 1, while there's room. If you need them now, write to us.");
    expect(lineaParaPedir("es", "2027-01")).toBe("El 1 de febrero podés pedir 5 más, mientras haya lugar. Si los necesitás ahora, escribinos.");
    expect(lineaParaPedir("es", "2027-01", true)).toBe("El 1 de febrero podés pedir 5 más, mientras haya lugar.");
  });

  it("cuántos son sale de la configuración, y sin saber el mes o cuántos, solo que nos escriba", () => {
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "3");
    expect(lineaParaPedir("es", "2026-12")).toContain("podés pedir 3 más");
    expect(lineaParaPedir("es", null)).toBe("Si los necesitás ahora, escribinos.");
    expect(lineaParaPedir("en", null, true)).toBe("If you need them now, write to us.");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "");
    expect(lineaParaPedir("es", "2026-12")).toBe("Si los necesitás ahora, escribinos.");
  });

  it("cuántos por mes dice lo mismo que el resto del sitio, con cualquier valor", () => {
    for (const prendido of ["", "0", "1", "true"])
      for (const n of ["", "0", "1", "3", "5", "9", "10", "11", "05", "5 ", "cinco"]) {
        const env = { VITE_GRATIS_MES: prendido, VITE_GRATIS_MES_SORTEOS: n };
        for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
        expect(cuantosPorMes(), JSON.stringify(env)).toBe(gratisMesEnElBuild(env) ? sorteosDelGratisMes(env) : null);
      }
  });

  it("lo leído es de una persona y vale hasta que cambia el mes para el servicio", () => {
    anotarMesRecibido("ana", { mes: "2026-12", faltaMs: 1000 }, 5000);
    expect(mesRecibido("ana", 6000)).toBe("2026-12");
    expect(mesRecibido("beto", 5000)).toBeNull();
    expect(mesRecibido(null, 5000)).toBeNull();
    expect(mesRecibido("ana", 6001)).toBeNull();
    anotarMesRecibido("ana", null, 5000);
    expect(mesRecibido("ana", 5000)).toBeNull();
  });

  it("sin el gratis por mes en el sitio no se promete ninguno", () => {
    vi.stubEnv("VITE_GRATIS_MES", "");
    anotarMesRecibido("ana", { mes: "2026-12", faltaMs: 1000 }, 5000);
    expect(mesRecibido("ana", 5000)).toBeNull();
  });
});

describe("la pieza", () => {
  it("es un botón de verdad, que se alcanza con el teclado, y el renglón de después ya estaba para el lector de pantalla", () => {
    con("1");
    const abrir = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    for (const l of IDIOMAS) {
      const caja = piezaParaPedir({ idioma: l, linea: lineaParaPedir(l, null), clase: "mini solid" });
      document.body.replaceChildren(caja);
      const b = caja.querySelector("button") as HTMLButtonElement;
      expect([b.type, b.disabled, b.tabIndex, b.textContent]).toEqual(["button", false, 0, TEXTOS_DE_PEDIR[l].boton]);
      b.focus();
      expect(document.activeElement).toBe(b);
      const estado = caja.querySelector('[role="status"]') as HTMLElement;
      expect(estado.textContent).toBe("");
      expect(caja.querySelectorAll("button")).toHaveLength(1);
      b.click();
      expect(estado.textContent).toBe(TEXTOS_DE_PEDIR[l].noSeAbrio);
      expect(estado.textContent).toContain("hola@tinkazo.app");
      expect(caja.querySelector("a")).toBeNull();
      // Si no se abrió nada, no hay que copiar ni escribir: el mismo mensaje sale por correo con otro botón, una sola vez a la vista.
      expect(document.activeElement).toBe(b);
      const correo = caja.querySelectorAll("button")[1] as HTMLButtonElement;
      expect([correo.type, correo.tabIndex, correo.textContent]).toEqual(["button", 0, TEXTOS_DE_PEDIR[l].porCorreo]);
      correo.click();
      b.click();
      expect(caja.querySelectorAll("button")).toHaveLength(2);
    }
    expect(abrir).toHaveBeenCalledTimes(6);
  });

  it("si empezó un sorteo, el toque no abre nada: la pieza se va y el foco queda en su ventana", () => {
    con("1");
    const abrir = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    let libre = true;
    const ventana = document.createElement("div");
    ventana.setAttribute("role", "dialog");
    ventana.tabIndex = -1;
    ventana.append(piezaParaPedir({ idioma: "es", linea: "x", clase: "tecla", puede: () => libre }));
    document.body.replaceChildren(ventana);
    const boton = ventana.querySelector("button") as HTMLButtonElement;
    boton.focus();
    boton.click();
    expect(abrir).toHaveBeenCalledTimes(1);
    libre = false;
    boton.click();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(ventana.querySelector(".pedir-eventos")).toBeNull();
    expect(document.activeElement).toBe(ventana);
  });

  it("los textos: las mismas claves en los dos idiomas, sin signos raros ni palabras de adentro, y el inglés en ASCII", () => {
    expect(Object.keys(TEXTOS_DE_PEDIR.en)).toEqual(Object.keys(TEXTOS_DE_PEDIR.es));
    for (const l of IDIOMAS)
      for (const [k, v] of Object.entries(TEXTOS_DE_PEDIR[l])) {
        expect(v, k).not.toMatch(/[;«»·—–→←]/u);
        expect(v, k).not.toMatch(/usdc|xlm|billetera|wallet|blockchain|kyc|stellar|rifa|raffle|ticket|boleto|apuesta/iu);
      }
    for (const [k, v] of Object.entries(TEXTOS_DE_PEDIR.en)) expect(v, k).toMatch(/^[\x20-\x7e]+$/);
  });
});

describe("apagado no viaja, y el número no se escribe en el repositorio", () => {
  const src = join(process.cwd(), "src");
  const LITERAL = '(import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS)';

  it("cada archivo que lo usa lo tiene detrás del literal de las dos variables, y nadie más lo importa", () => {
    const importan = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => ({ f: f.replace(/\\/g, "/"), codigo: readFileSync(join(src, f), "utf8") }))
      .filter(({ codigo }) => /from "[./]+pedir-eventos"/.test(codigo));
    expect(importan.map((x) => x.f).sort()).toEqual(["ingreso/cuenta.ts", "llave/pagina.ts", "llave/vista.ts", "ui/comprar-flujo.ts", "ui/cuenta-lista-flujo.ts", "ui/sumar-sorteos.ts"]);
    for (const { f, codigo } of importan) expect(codigo.includes(LITERAL), f).toBe(true);
  });

  /** El plugin de `vite.config.ts`, con los dos ganchos tal como los llama el armado. */
  const plugin = (viteConfig.plugins as unknown as { name: string; apply: string; config(c: object, e: { mode: string }): void; generateBundle(this: { error(m: string): void }, s: object, b: object): void }[]).find((p) => p?.name === "tinkazo:pedir-eventos");
  /** Lo que dice el armado de un trozo que trae `largo` letras de cada módulo. */
  const armar = (modulos: Record<string, number>): string[] => {
    plugin?.config({}, { mode: "production" });
    const errores: string[] = [];
    plugin?.generateBundle.call({ error: (m) => void errores.push(m) }, {}, { "assets/a.js": { type: "chunk", fileName: "assets/a.js", modules: Object.fromEntries(Object.entries(modulos).map(([id, renderedLength]) => [id, { renderedLength }])) }, "assets/a.css": { type: "asset", fileName: "assets/a.css" } });
    return errores;
  };

  it("lo compilado: apagado, el armado se frena si un trozo trae código de acá, también con una ruta de Windows. Prendido, no", () => {
    expect(plugin?.apply).toBe("build");
    for (const id of ["/sitio/src/pedir-eventos.ts", "C:\\sitio\\src\\pedir-eventos.ts", "/sitio/src/pedir-eventos-en-el-build.ts"]) {
      con("");
      expect(armar({ "/sitio/src/main.ts": 900, [id]: 12 }), id).toEqual(["Quiero más eventos viajó en un armado sin VITE_PEDIR_EVENTOS ni VITE_WHATSAPP_EVENTOS: assets/a.js"]);
      // El que quedó sin una letra no viajó: el armado lo nombra igual.
      expect(armar({ "/sitio/src/main.ts": 900, [id]: 0 }), id).toEqual([]);
      con("1");
      expect(armar({ [id]: 12 }), id).toEqual([]);
      con("", NUMERO);
      expect(armar({ [id]: 12 }), id).toEqual([]);
    }
  });

  it("un número mal escrito frena el armado, también con el correo prendido, y el mensaje no lo escribe", () => {
    for (const pedir of ["", "1"])
      for (const v of ["70000001", `00${NUMERO}`, `https://wa.me/${NUMERO}`, "no-es-un-numero", " "]) {
        con(pedir, v);
        let dijo = "";
        try {
          plugin?.config({}, { mode: "production" });
        } catch (e) {
          dijo = String(e);
        }
        expect(dijo, v).toContain("VITE_WHATSAPP_EVENTOS no tiene forma de número");
        if (v.trim()) expect(dijo).not.toContain(v);
      }
    for (const v of ["", NUMERO, `+${NUMERO}`, "+1 999 555-0100"]) {
      con("", v);
      expect(() => plugin?.config({}, { mode: "production" }), v).not.toThrow();
    }
  });

  it("la tabla de banderas y el ejemplo del entorno nunca llevan el número", () => {
    const raiz = (f: string): string => readFileSync(join(process.cwd(), f), "utf8");
    const fila = raiz("docs/operacion.md").split(/\r?\n/).find((l) => l.startsWith("| `VITE_WHATSAPP_EVENTOS` |")) ?? "";
    expect(["`sin definir`", "`definida`"]).toContain(fila.split("|")[3]?.trim());
    expect(fila).not.toMatch(/\d{6}/);
    expect(raiz(".env.example")).toMatch(/^VITE_WHATSAPP_EVENTOS=\r?$/m);
  });
});
