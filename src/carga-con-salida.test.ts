// @vitest-environment jsdom
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { TOPE_DE_LAS_HOJAS_MS, conSalida, conSusEstilos, conTodosSusEstilos } from "./carga-con-salida";
import { esDeCargaOpcional } from "./carga-opcional";
import { VERSION_NOTICE_ID, resetVersionNotice } from "./version-nueva";

/**
 * Lo que pasa si una parte del sitio no baja se dice siempre (#793). El armado mete `import("./x").then(si, no)` adentro de su cargador,
 * que baja antes las hojas de estilo de esa parte: sin internet fallan ellas y `no` no corre.
 */

const SRC = import.meta.dirname;

/** Los `import("./x").then(si, no)` de un archivo: con su manejador de error adentro del `then` que el armado se lleva. */
function conElManejadorAdentro(fuente: string): string[] {
  const encontrados: string[] = [];
  // Sin los comentarios de renglón entero, que pueden nombrar lo que no hay que hacer.
  const codigo = fuente.replace(/^\s*(?:\*|\/\/).*$/gm, "");
  for (const m of codigo.matchAll(/\bimport\("([^"]+)"\)\s*\.then\(/g)) {
    let hondo = 1;
    let comilla = "";
    let coma = -1;
    let i = m.index + m[0].length;
    for (; i < codigo.length && hondo > 0; i++) {
      const c = codigo[i] as string;
      if (comilla) {
        if (c === "\\") i++;
        else if (c === comilla) comilla = "";
      } else if (c === "/" && codigo[i + 1] === "/") i = codigo.indexOf("\n", i);
      else if (`"'\``.includes(c)) comilla = c;
      else if ("([{".includes(c)) hondo++;
      else if (")]}".includes(c)) hondo--;
      else if (c === "," && hondo === 1 && coma < 0) coma = i;
    }
    if (coma >= 0 && codigo.slice(coma + 1, i - 1).trim() !== "") encontrados.push(m[1] as string);
  }
  return encontrados;
}

/** Si un archivo trae hojas de estilo, él o algo que importa sin `import()`. */
function traeEstilos(archivo: string, vistos = new Set<string>()): boolean {
  if (vistos.has(archivo)) return false;
  vistos.add(archivo);
  const codigo = readFileSync(archivo, "utf8");
  for (const m of codigo.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?"(\.{1,2}\/[^"]+)"/gm)) {
    const pedido = m[1] as string;
    if (pedido.endsWith(".css")) return true;
    const suyo = donde(archivo, pedido);
    if (suyo && traeEstilos(suyo, vistos)) return true;
  }
  return false;
}
const donde = (desde: string, pedido: string): string | null => {
  const base = resolve(dirname(desde), pedido);
  return [`${base}.ts`, join(base, "index.ts")].find((f) => existsSync(f)) ?? null;
};

const SIN_ESTILOS = [
  "campana/celular.ts ./empieza",
  "campana/celular.ts ./premio",
  "campana/celular.ts ./recordada",
  "campana/despues.ts ./premio",
  "campana/previa.ts ./limite",
  "campana/sesion.ts ./limite",
  "campana/sesion.ts ./sesion-confirmar",
  "participar.ts ./campana/recarga",
];

describe("conSalida", () => {
  it("con la parte, sigue. Sin ella, corre la salida con el motivo", async () => {
    const no = vi.fn(() => "no");
    await expect(conSalida(Promise.resolve(2), (n) => n * 2, no)).resolves.toBe(4);
    expect(no).not.toHaveBeenCalled();
    const motivo = new Error("Unable to preload CSS for /assets/x.css");
    await expect(conSalida(Promise.reject(motivo), () => "si", no)).resolves.toBe("no");
    expect(no).toHaveBeenCalledWith(motivo);
  });

  it("si no bajó porque se publicó otra versión, la salida corre y el aviso de versión nueva sale igual", async () => {
    resetVersionNotice();
    document.head.innerHTML = '<script type="module" src="/assets/index-ABC123.js"></script>';
    document.body.innerHTML = "";
    const nueva = '<!doctype html><html><head><script type="module" src="/assets/index-XYZ789.js"></script></head><body></body></html>';
    vi.stubGlobal("fetch", async () => new Response(nueva, { headers: { "content-type": "text/html" } }));
    try {
      const motivo = new TypeError("Failed to fetch dynamically imported module: /assets/entrada-ABC123.js");
      // Como el cargador del armado: primero su evento, después el rechazo.
      window.dispatchEvent(Object.assign(new Event("vite:preloadError"), { payload: motivo }));
      const no = vi.fn();
      await conSalida(Promise.reject(motivo), () => undefined, no);
      expect(no).toHaveBeenCalledOnce();
      expect(esDeCargaOpcional(motivo)).toBe(false);
      await vi.waitFor(() => expect(document.getElementById(VERSION_NOTICE_ID)).not.toBeNull());
    } finally {
      resetVersionNotice();
      vi.unstubAllGlobals();
    }
  });

  it("la hoja de estilos que falló se vuelve a pedir, y no se tocan la que bajó ni la que todavía baja", async () => {
    document.head.innerHTML = '<link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="/b.css" crossorigin>';
    const [bien, mal] = [...document.querySelectorAll("link")] as [HTMLLinkElement, HTMLLinkElement];
    Object.defineProperty(bien, "sheet", { value: {} });
    Object.defineProperty(mal, "sheet", { value: null });
    mal.dispatchEvent(new Event("error"));
    await conSalida(conSusEstilos(Promise.reject(new Error("sin internet"))), () => undefined, () => undefined);
    // El pedido siguiente: su cargador ya puso su hoja y la espera. Si se la cambian por otra, no se entera nunca de que llegó.
    const carga = new Promise<number>((si) => {
      const hoja = document.createElement("link");
      hoja.rel = "stylesheet";
      hoja.href = "/c.css";
      Object.defineProperty(hoja, "sheet", { value: null });
      hoja.addEventListener("load", () => si(1));
      document.head.append(hoja);
    });
    const suya = document.querySelector('link[href="/c.css"]');
    const llego = vi.fn();
    const pedido = conSalida(conSusEstilos(carga), llego, () => undefined);
    const [una, otra, enCamino] = [...document.querySelectorAll("link")];
    expect(una).toBe(bien);
    expect(otra).not.toBe(mal);
    expect(otra?.outerHTML).toBe(mal.outerHTML);
    expect(enCamino).toBe(suya);
    enCamino?.dispatchEvent(new Event("load"));
    otra?.dispatchEvent(new Event("load"));
    await pedido;
    expect(llego).toHaveBeenCalledOnce();
  });

  /** El segundo intento como lo hace el cargador del armado: la hoja que ya pidió una vez no la pide ni la espera, así que llega enseguida. */
  const segundoIntento = async () => {
    document.head.innerHTML = '<link rel="stylesheet" href="/parte.css">';
    document.querySelector("link")?.dispatchEvent(new Event("error"));
    const si = vi.fn<(parte: string) => void>();
    const no = vi.fn<(motivo: unknown) => void>();
    const pedido = conSalida(conSusEstilos(Promise.resolve("la parte")), si, no);
    await vi.advanceTimersByTimeAsync(TOPE_DE_LAS_HOJAS_MS - 1);
    expect(si).not.toHaveBeenCalled();
    return { hoja: document.querySelector("link") as HTMLLinkElement, si, no, pedido };
  };

  it("al segundo intento la ventana espera la hoja que se volvió a pedir: no se abre sin sus estilos. Otra que se pide mientras tanto también", async () => {
    vi.useFakeTimers();
    try {
      const { hoja, si, no, pedido } = await segundoIntento();
      const otra = vi.fn();
      const pedidoDeOtra = conSalida(conSusEstilos(Promise.resolve("otra")), otra, no);
      await vi.advanceTimersByTimeAsync(0);
      expect(otra).not.toHaveBeenCalled();
      hoja.dispatchEvent(new Event("load"));
      await Promise.all([pedido, pedidoDeOtra]);
      expect(si).toHaveBeenCalledWith("la parte");
      expect(otra).toHaveBeenCalledWith("otra");
      expect(no).not.toHaveBeenCalled();
      // Ya no falta ninguna: la que sigue no espera nada.
      await conSalida(conSusEstilos(Promise.resolve("la que sigue")), si, no);
      expect(si).toHaveBeenLastCalledWith("la que sigue");
    } finally {
      vi.useRealTimers();
    }
  });

  it("si la hoja no llega nunca o vuelve a fallar, la parte se abre igual: sin estilos es mejor que nada", async () => {
    vi.useFakeTimers();
    try {
      const colgada = await segundoIntento();
      await vi.advanceTimersByTimeAsync(1);
      expect(colgada.si).toHaveBeenCalledWith("la parte");
      const fallada = await segundoIntento();
      fallada.hoja.dispatchEvent(new Event("error"));
      await fallada.pedido;
      expect(fallada.si).toHaveBeenCalledWith("la parte");
      expect(fallada.no).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("lo que baja solo y puede esperar no se da por bajado sin sus estilos, y con ellos sí", async () => {
    document.head.innerHTML = '<link rel="stylesheet" href="/show.css">';
    const hoja = (): HTMLLinkElement => document.querySelector("link") as HTMLLinkElement;
    hoja().dispatchEvent(new Event("error"));
    const primera = conTodosSusEstilos(Promise.resolve("el show"));
    hoja().dispatchEvent(new Event("error"));
    await expect(primera).rejects.toThrow();
    const segunda = conTodosSusEstilos(Promise.resolve("el show"));
    hoja().dispatchEvent(new Event("load"));
    expect(await segunda).toBe("el show");
    expect(await conTodosSusEstilos(Promise.resolve("otra vez"))).toBe("otra vez");
  });

  it("lo que no es una ventana que se pidió sigue apenas llega: el show, el resultado en grande y el sello no esperan ni piden ninguna hoja", async () => {
    vi.useFakeTimers();
    try {
      const no = vi.fn();
      const poner = (): HTMLLinkElement => {
        document.head.innerHTML = '<link rel="stylesheet" href="/parte.css">';
        const hoja = document.querySelector("link") as HTMLLinkElement;
        hoja.dispatchEvent(new Event("error"));
        return hoja;
      };
      const hoja = poner();
      const show = vi.fn();
      void conSalida(Promise.resolve("el show"), show, no);
      await vi.advanceTimersByTimeAsync(0);
      expect(show).toHaveBeenCalledWith("el show");
      expect(document.querySelector("link")).toBe(hoja);
      // Tampoco si una ventana la volvió a pedir y todavía baja.
      const ventana = vi.fn();
      const pedida = conSalida(conSusEstilos(Promise.resolve("la ventana")), ventana, no);
      expect(document.querySelector("link")).not.toBe(hoja);
      const grande = vi.fn();
      void conSalida(Promise.resolve("en grande"), grande, no);
      await vi.advanceTimersByTimeAsync(0);
      expect(grande).toHaveBeenCalledWith("en grande");
      expect(ventana).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(TOPE_DE_LAS_HOJAS_MS);
      await pedida;
      expect(ventana).toHaveBeenCalledWith("la ventana");
    } finally {
      vi.useRealTimers();
    }
  });

  it("un error de quien usa la parte no es de la carga: lo ve quien llamó", async () => {
    const no = vi.fn();
    const suyo = new Error("suyo");
    await expect(
      conSalida(
        Promise.resolve(1),
        () => {
          throw suyo;
        },
        no,
      ),
    ).rejects.toBe(suyo);
    expect(no).not.toHaveBeenCalled();
    expect(esDeCargaOpcional(suyo)).toBe(false);
  });
});

describe("el sitio", () => {
  it("se reconoce el manejador que el armado se lleva", () => {
    expect(conElManejadorAdentro('void import("./a").then((m) => m.b(1, 2), () => no());')).toEqual(["./a"]);
    expect(conElManejadorAdentro('void import("./a")\n  .then(\n    (m) => m.b(),\n    () => no(),\n  );')).toEqual(["./a"]);
    expect(conElManejadorAdentro('void import("./a").then((m) => m.b(1, 2)).catch(() => no());')).toEqual([]);
    expect(conElManejadorAdentro('void import("./a").then(\n  (m) => m.b(1, 2),\n);')).toEqual([]);
    expect(conElManejadorAdentro('void conSalida(import("./a"), (m) => m.b(), () => no());')).toEqual([]);
  });

  it("las ventanas con estilos propios que la persona pide los vuelven a pedir y los esperan: nada del sello, del show ni del resultado", () => {
    const esperan: string[] = [];
    // Tienen sus propias hojas: esperarlas sirve. El paso de la cuenta no, y por eso no está en la lista.
    for (const f of ["ingreso/entrada", "ingreso/cuenta", "ui/account", "ui/sumar-sorteos", "ui/logo-ventana", "ui/importer", "ui/vitrina/vitrina", "ui/qr-grande"]) expect(traeEstilos(join(SRC, `${f}.ts`)), f).toBe(true);
    for (const f of readdirSync(SRC, { recursive: true, encoding: "utf8" })) {
      if (!f.endsWith(".ts") || f.endsWith(".test.ts") || f.endsWith(".d.ts") || f === "carga-con-salida.ts") continue;
      const nombre = f.split("\\").join("/");
      for (const m of readFileSync(join(SRC, f), "utf8").matchAll(/\bconSusEstilos\(([^)]*)\)/g)) esperan.push(`${nombre} ${m[1]?.replace(/\s+/g, " ").trim()}`);
    }
    expect(esperan.sort()).toEqual([
      'juntos/celular.ts import("../ui/compartir"',
      'juntos/invitar.ts import("./mundo/pantalla"',
      'juntos/mundo/boton.ts import("./pantalla"',
      'juntos/mundo/gano.ts import("../../ui/compartir"',
      'marca-de-empresa/en-el-creador.ts import("../ui/logo-editor"',
      'marca-de-empresa/en-el-creador.ts import("./ventana"',
      'marca-de-empresa/en-la-herramienta.ts import("./ventana"',
      'marca-de-empresa/recorrido.ts import("./prueba"',
      'marca-de-empresa/ventana.ts import("../ui/logo-editor"',
      'ui/cuenta-lista-flujo.ts Promise.all([ import("./pago-paquete"',
      'ui/ficha.ts import("./vitrina/vitrina"',
      'ui/importer-estado.ts import("./importer"',
      'ui/logo-ficha.ts import("./logo-ventana"',
      'ui/qr-tocar.ts import("./qr-grande"',
      'ui/sala.ts import("../juntos/mundo/pantalla"',
      'ui/video/en-las-paginas.ts import("../compartir"',
      "ui/wallet-ui.ts carga",
      'ui/wallet-ui.ts import("../ingreso/cuenta"',
      'ui/wallet-ui.ts import("./account"',
    ]);
  });

  it("lo que tiene qué decir si no baja se pide con conSalida, en todo el sitio", () => {
    const adentro: string[] = [];
    for (const f of readdirSync(SRC, { recursive: true, encoding: "utf8" })) {
      if (!f.endsWith(".ts") || f.endsWith(".test.ts") || f.endsWith(".d.ts")) continue;
      for (const pedido of conElManejadorAdentro(readFileSync(join(SRC, f), "utf8"))) adentro.push(`${f.split("\\").join("/")} ${pedido}`);
    }
    // La página del celular tiene su peso contado y estas partes no traen hojas de estilo: ahí el manejador corre igual.
    expect(adentro.sort()).toEqual(SIN_ESTILOS);
    for (const linea of SIN_ESTILOS) {
      const [f, pedido] = linea.split(" ") as [string, string];
      const suyo = donde(join(SRC, f), pedido);
      expect(suyo, linea).not.toBeNull();
      expect(traeEstilos(suyo as string), linea).toBe(false);
    }
  });
});
