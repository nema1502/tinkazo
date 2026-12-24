import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canalDelBlog, leerElBlog } from "../src/blog/en-el-build.ts";
import { CANALES, HUB, LLAVE, leerMapa, queAvisar } from "./avisar-buscadores.mjs";

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

describe("el aviso a los buscadores", () => {
  it("cada canal dice su dirección y el hub al que se avisa: sin eso nadie se anota ahí y el aviso no le llega a nadie", () => {
    const entradas = leerElBlog(process.cwd());
    const enlaces = ["es", "en"].map((i) => Object.fromEntries([...canalDelBlog(entradas, i).matchAll(/<atom:link rel="(\w+)"[^>]* href="([^"]+)"/g)].map(([, rel, href]) => [rel, href])));
    expect(enlaces).toStrictEqual(CANALES.map((c) => ({ self: `https://tinkazo.app${c}`, hub: HUB })));
  });

  it("la llave es la misma en el guion y en su archivo público, y tiene la forma que pide IndexNow", () => {
    expect(leer(`public/${LLAVE}.txt`).trim()).toBe(LLAVE);
    expect(LLAVE).toMatch(/^[a-zA-Z0-9-]{8,128}$/);
  });

  it("avisa solo lo que cambió de fecha, lo nuevo y lo que ya no está", () => {
    const antes = { "https://a/": "2026-12-01", "https://a/x": "2026-12-01", "https://a/z": "2026-12-01" };
    const mapa = leerMapa("<urlset><url><loc>https://a/</loc><lastmod>2026-12-01</lastmod></url><url><loc>https://a/x</loc><lastmod>2026-12-24</lastmod></url><url><loc>https://a/y</loc></url></urlset>");
    expect(queAvisar(mapa, antes)).toEqual({ cambiadas: ["https://a/x", "https://a/y"], sacadas: ["https://a/z"] });
  });

  it("sin el aviso anterior, solo lo de los últimos tres días", () => {
    const mapa = { "https://a/": "2026-12-01", "https://a/x": "2026-12-23T10:00:00-04:00" };
    expect(queAvisar(mapa, null, Date.parse("2026-12-24T12:00:00Z"))).toEqual({ cambiadas: ["https://a/x"], sacadas: [] });
  });

  it("los canales que avisa son los que arma el sitio, y el flujo nace en seco", () => {
    expect(CANALES).toEqual(["/blog/feed.xml", "/en/blog/feed.xml"]);
    const flujo = leer(".github/workflows/avisar-buscadores.yml");
    expect(flujo).toContain("SECO: ${{ env.DE_VERDAD != 'true' && '--seco' || '' }}");
    expect(flujo).toMatch(/vars\.AVISAR_A_LOS_BUSCADORES == 'si'/);
    expect(flujo).not.toContain("secrets.");
  });
});
