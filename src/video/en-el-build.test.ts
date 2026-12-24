import { describe, expect, it } from "vitest";
import { problemasDelVideo, videoEnElArmado, type TrozoDelArmado } from "./en-el-build";

const trozo = (fileName: string, modulo: string, mas: Partial<TrozoDelArmado> = {}): TrozoDelArmado => ({ fileName, isEntry: false, modulos: [`/sitio/src/${modulo}`], imports: [], ...mas });
const BIEN = [
  trozo("index.js", "main.ts", { isEntry: true, imports: ["comun.js"] }), trozo("comun.js", "state.ts"),
  // De la dirección del cuarto viaja solo el texto.
  trozo("video.js", "video/index.ts", { modulos: ["/sitio/src/video/index.ts", "/sitio/src/video/cuarto.ts?worker&url"], imports: ["comun.js"] }), trozo("carrera.js", "games/llamas/carrera.ts", { imports: ["comun.js"] }),
];

describe("el video en el armado", () => {
  it("viaja siempre, salvo con 0", () => {
    expect([undefined, "", "1", "enlace", "0"].map((v) => videoEnElArmado({ VITE_VIDEO_DESCARGA: v }))).toEqual([true, true, true, true, false]);
  });

  it("un valor que no se conoce frena el armado: nadie cree que lo apagó", () => {
    for (const v of ["false", "no", "true"]) expect(() => videoEnElArmado({ VITE_VIDEO_DESCARGA: v })).toThrow("0 lo apaga");
  });

  it("apagado, no viaja nada suyo", () => {
    expect(problemasDelVideo([trozo("index.js", "main.ts", { isEntry: true })], false)).toEqual([]);
    expect(problemasDelVideo(BIEN, false)[0]).toContain("video.js");
  });

  it("prendido, se baja recién cuando alguien lo pide", () => {
    expect(problemasDelVideo(BIEN, true)).toEqual([]);
    const pesa = BIEN.map((t) => (t.fileName === "index.js" ? { ...t, imports: ["video.js"] } : t));
    expect(problemasDelVideo(pesa, true)).toEqual(["index.js baja el video al abrir: video.js"]);
  });

  it("el cuarto se arma aparte: si comparte trozos con el sitio, el armado frena", () => {
    expect(problemasDelVideo([...BIEN, trozo("cuarto.js", "video/cuarto.ts", { imports: ["comun.js"] })], true)[0]).toContain("se mezcló con el sitio en cuarto.js");
  });
});
