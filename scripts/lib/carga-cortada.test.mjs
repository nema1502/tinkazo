import { describe, expect, it } from "vitest";
import { ENTRADAS, modulosDe, problemasDeLaCarga, seCuraRecargando, sigueMirando } from "./carga-cortada.mjs";

const de = (nombre) => ENTRADAS.find((e) => e.nombre === nombre);
const bien = (ruta, mas = {}) => ({ archivo: "main-1.css", como: "una vez", cargas: 1, cortes: 1, avisos: [], abrio: true, direccion: ruta, pedidos: ["/", "/assets/main-1.css"], guardado: "", sinHoja: [], ...mas });
const dice = (nombre, mas) => problemasDeLaCarga(bien(de(nombre).ruta, mas), de(nombre));

describe("una carga con un archivo cortado", () => {
  it("está bien si abrió sola, con sus estilos y sin aviso, con una recarga como mucho", () => {
    expect(dice("sortear")).toEqual([]);
    expect(dice("sortear", { cargas: 2 })).toEqual([]);
    expect(dice("sortear", { cargas: 3 })).toEqual(["se cargó 3 veces"]);
    expect(dice("sortear", { avisos: ["aviso-carga"], abrio: false })).toEqual(["salió un aviso (aviso-carga)", "no abrió"]);
    expect(dice("sortear", { sinHoja: ["main-1.css"] })).toEqual(["abrió sin sus estilos (main-1.css)"]);
    expect(dice("sortear", { cortes: 0 })).toEqual(["no se llegó a cortar"]);
  });

  it("sin cortar nada no se recarga, y cortando siempre sale un solo aviso", () => {
    expect(dice("demo", { como: "nada", archivo: "", cortes: 0, cargas: 2 })).toEqual(["se cargó 2 veces"]);
    const siempre = { como: "siempre", cortes: 9, abrio: false, cargas: 2 };
    expect(dice("demo", { ...siempre, avisos: ["aviso-carga"] })).toEqual([]);
    expect(dice("demo", { ...siempre, avisos: [] })).toHaveLength(1);
    expect(dice("demo", { ...siempre, avisos: ["aviso-carga", "aviso-carga"] })).toHaveLength(1);
    expect(dice("demo", { ...siempre, avisos: ["version-nueva"] })).toHaveLength(1);
  });

  it("mira hasta que abre o avisa, y con el archivo cortado siempre espera el aviso aunque la página ya esté armada debajo", () => {
    const mira = (mas) => sigueMirando({ como: "una vez", avisos: [], abrio: false, haceQueAbrio: 0, ...mas }, 12_000);
    expect([mira({}), mira({ abrio: true }), mira({ avisos: ["aviso-carga"] })]).toEqual([true, false, false]);
    const siempre = (mas) => mira({ como: "siempre", ...mas });
    expect([siempre({ abrio: true, haceQueAbrio: 3_000 }), siempre({ abrio: true, haceQueAbrio: 3_000, avisos: ["aviso-carga"] }), siempre({ abrio: true, haceQueAbrio: 12_000 })]).toEqual([true, false, false]);
  });

  it("la dirección queda entera, y la clave de un enlace en vivo no aparece en otro lado", () => {
    for (const nombre of ["en-vivo", "juntos"]) {
      const clave = de(nombre).ruta.split("#")[1].split("=")[1];
      expect(dice(nombre)).toEqual([]);
      expect(dice(nombre, { direccion: "/" })).toEqual(["la dirección cambió"]);
      for (const otro of [{ pedidos: [`/?x=${clave}`] }, { guardado: `{"x":"${clave}"}` }]) expect(dice(nombre, otro)).toEqual(["la clave del enlace quedó en otro lado"]);
    }
  });

  it("corta los módulos principales de cada entrada", () => {
    const bajan = ["index-9.css", "index-9.js", "main-1.css", "main-1.js", "espectador-enlace-AbCd12_-.js", "espectador-AbCd12_-.js", "celular-AbCd12_-.js"];
    expect(ENTRADAS.map((e) => [e.nombre, ...modulosDe(bajan, e)])).toEqual([["portada", "index-9.js", "main-1.js"], ["toque", "main-1.js"], ["sortear", "main-1.js"], ["demo", "main-1.js"], ["en-vivo", "main-1.js", "espectador-AbCd12_-.js"], ["juntos", "main-1.js", "celular-AbCd12_-.js"]]);
    expect(bajan.filter((a) => a.endsWith(".js") && !seCuraRecargando(a))).toEqual(["index-9.js"]);
  });
});
