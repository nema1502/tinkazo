// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CON_SILUETA, conSiluetas, FUENTES, huellaDeLaFuente } from "../../scripts/lib/llama-huella.mjs";
import { FUENTE, HUELLA, SILUETAS } from "./llama-lanuda-datos";
import { imagenDeLlama, POSES, svgDeLlama } from "./llama-lanuda";

/** La llama que acompaña: cinco poses, con su imagen, su silueta y su sombra. Las imágenes las hace `scripts/llama-a-imagen.mjs`. */
const TAMANOS = [["grande", 480, 22], ["chica", 200, 8]] as const;
const archivo = (ruta: string): Buffer => readFileSync(`public${new URL(ruta, "https://tinkazo.app").pathname}`);
const doc = (svg: string): Element => new DOMParser().parseFromString(svg, "text/html").querySelector("svg") as Element;

describe("las imágenes de la llama", () => {
  it.each(POSES.flatMap((p) => TAMANOS.map((t) => [p, ...t] as const)))("%s %s mide lo suyo, no tiene fondo y entra en su peso", (pose, tamano, lado, kb) => {
    const f = archivo(imagenDeLlama(pose, tamano));
    expect([f.toString("latin1", 0, 4), f.toString("latin1", 8, 16)]).toEqual(["RIFF", "WEBPVP8X"]);
    // La cabecera de un WebP dice si es transparente y cuánto mide, menos uno.
    expect(f[20]! & 0x10).toBe(0x10);
    expect([f.readUIntLE(24, 3) + 1, f.readUIntLE(27, 3) + 1]).toEqual([lado, lado]);
    expect(f.length).toBeLessThanOrEqual(kb * 1024);
  });

  it("se guardan un día y se renuevan solas, como las demás figuras", () => {
    const { headers } = JSON.parse(readFileSync("vercel.json", "utf8")) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
    for (const ruta of ["/llama/saluda.webp", "/cosas/lista.webp"]) {
      const guarda = headers.filter((h) => new RegExp(`^${h.source}$`).test(ruta)).flatMap((h) => h.headers).filter((h) => h.key === "Cache-Control").map((h) => h.value);
      expect(guarda, ruta).toEqual(["public, max-age=86400, stale-while-revalidate=604800"]);
    }
  });

  it("la dirección lleva la huella de lo que hay, y no sobra ninguna", () => {
    const s = createHash("sha256");
    for (const pose of [...POSES].sort()) for (const [tamano] of TAMANOS) s.update(archivo(imagenDeLlama(pose, tamano)));
    expect(s.digest("hex").slice(0, 6), "corré node scripts/llama-a-imagen.mjs").toBe(HUELLA);
    expect(readdirSync("public/llama").sort()).toEqual(POSES.flatMap((p) => [`${p}.webp`, `${p}-chica.webp`]).sort());
  });
});

describe("de qué salen", () => {
  it("son las del modelo de la carrera y de las poses que hay ahora", () => {
    expect(huellaDeLaFuente(), "corré node scripts/llama-a-imagen.mjs").toBe(FUENTE);
  });

  it("si cambia el modelo, una pose o el guion se nota, y los finales de línea no cuentan", () => {
    const leer = (f: string): string => readFileSync(f, "utf8").replaceAll("\r\n", "\n");
    expect(huellaDeLaFuente((f) => leer(f).replaceAll("\n", "\r\n"))).toBe(huellaDeLaFuente(leer));
    for (const cual of FUENTES) expect(huellaDeLaFuente((f) => leer(f) + (f === cual ? " " : "")), cual).not.toBe(huellaDeLaFuente(leer));
  });
});

describe("la llama en la página", () => {
  it.each(POSES)("%s: decorativa, con su lugar reservado, y la silueta debajo de la imagen", (pose) => {
    const svg = doc(svgDeLlama(pose, "chica"));
    expect([svg.getAttribute("class"), svg.getAttribute("data-pose"), svg.getAttribute("viewBox"), svg.getAttribute("aria-hidden"), svg.getAttribute("focusable")]).toEqual(["llg-svg", pose, "0 0 64 64", "true", "false"]);
    expect([...svg.children].map((x) => x.getAttribute("class"))).toEqual(["ll-sombra", "ll-cuerpo"]);
    const [silueta, imagen] = [...(svg.querySelector(".ll-cuerpo")?.children ?? [])];
    expect(silueta?.tagName).toBe("path");
    expect(imagen?.getAttribute("href")).toBe(`/llama/${pose}-chica.webp?v=${HUELLA}`);
    expect(new TextEncoder().encode(svg.outerHTML).length).toBeLessThan(1600);
  });

  it("la silueta tiene un borde que se ve sobre el fondo claro y sobre el oscuro, el mismo en todos lados", () => {
    const luz = (c: string): number => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    const borde = doc(svgDeLlama("saluda", "chica")).querySelector("path")?.getAttribute("stroke") ?? "";
    for (const fondo of ["#fff6e9", "#ffffff", "#171126", "#221a33"]) {
      const [a, b] = [luz(borde), luz(fondo)].sort((x, y) => y - x) as [number, number];
      expect((a + 0.05) / (b + 0.05), fondo).toBeGreaterThan(3);
    }
    for (const f of CON_SILUETA) for (const m of readFileSync(f, "utf8").matchAll(/stroke='%23([0-9a-f]{6})'/g)) expect(`#${m[1]}`, f).toBe(borde);
  });

  it("las hojas que la muestran sin código llevan la silueta y la huella de ahora, debajo de una imagen que existe", () => {
    const poses = { "src/campana/cara/celular.css": ["espera", "preocupa"], "src/campana/campana.css": ["espera", "preocupa"], "public/verificado.html": ["festeja"] };
    expect(Object.keys(poses)).toEqual([...CON_SILUETA]);
    for (const [f, suyas] of Object.entries(poses)) {
      const hoja = readFileSync(f, "utf8");
      expect(conSiluetas(hoja, SILUETAS, HUELLA) === hoja, `${f}: corré node scripts/llama-a-imagen.mjs`).toBe(true);
      expect([...hoja.matchAll(/url\((\/llama\/([a-z]+)\.webp)\?v=([0-9a-f]+)\)[^]*?\bd='(M[^']+)'/g)].map((m) => [m[2], existsSync(`public${m[1]}`), m[3], m[4]]), f).toEqual(suyas.map((p) => [p, true, HUELLA, SILUETAS[p as keyof typeof SILUETAS]]));
      // Con otro dibujo cambian las dos cosas, y la huella no se suma dos veces. Las demás imágenes de la hoja quedan con la suya.
      expect(conSiluetas(hoja, SILUETAS, "abc123").match(/\/llama\/[^)]*/g), f).toEqual(suyas.map((p) => `/llama/${p}.webp?v=abc123`));
      expect(conSiluetas(hoja, { espera: "M1", preocupa: "M2", festeja: "M3" }, "abc123")).not.toContain(SILUETAS[suyas[0] as keyof typeof SILUETAS]);
    }
  });

  it("la grande pide la suya, y la sombra queda afuera de lo que salta", () => {
    const svg = doc(svgDeLlama("festeja", "grande"));
    expect(svg.querySelector("image")?.getAttribute("href")).toBe(`/llama/festeja.webp?v=${HUELLA}`);
    expect(svg.querySelector(".ll-cuerpo .ll-sombra, .ll-cuerpo ellipse")).toBeNull();
    for (const e of svg.querySelectorAll("ellipse")) expect(Number(e.getAttribute("cy")) + Number(e.getAttribute("ry"))).toBeLessThan(64);
  });
});
