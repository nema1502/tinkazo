// @vitest-environment node
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/** Lo que baja esta carpeta y cuándo. Lo de afuera ya lo trae la herramienta. */
const RAIZ = fileURLToPath(new URL("../../", import.meta.url)), aca = (x: string): string => fileURLToPath(new URL(x, import.meta.url));

async function pesar(entrada: string, sin: string[] = []): Promise<number> {
  const salida = await build({
    configFile: false,
    logLevel: "silent",
    root: RAIZ,
    plugins: [{
      name: "solo-esta-carpeta",
      enforce: "pre",
      async resolveId(id, desde) {
        if (!desde) return null;
        const r = await this.resolve(id, desde, { skipSelf: true }), ruta = r?.id.split("\\").join("/") ?? "";
        return r && (!ruta.includes("/src/confirmado/") || sin.some((x) => ruta.endsWith(`/${x}`)) || ruta.includes(".webp")) ? { id: `/${id.split("/").at(-1)}`, external: true } : r;
      },
    }],
    build: { write: false, target: "es2022", rolldownOptions: { input: aca(entrada), preserveEntrySignatures: "strict", external: /\.webp$/ } },
  });
  const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
  // Lo que se pide con `import()` es otra bajada: acá cuenta la entrada, con los trozos y las hojas que trae puestos.
  const trozos = new Map(piezas.flatMap((p) => (p.type === "chunk" ? [[p.fileName, p] as const] : []))), van = new Set<string>(), hojas = new Set<string>();
  const sumar = (nombre: string): void => {
    const t = trozos.get(nombre);
    if (!t || van.has(nombre)) return;
    van.add(nombre);
    for (const h of (t as { viteMetadata?: { importedCss?: Set<string> } }).viteMetadata?.importedCss ?? []) hojas.add(h);
    t.imports.forEach(sumar);
  };
  for (const t of trozos.values()) if (t.isEntry) sumar(t.fileName);
  const js = [...van].map((n) => trozos.get(n)?.code ?? "").join("\n"), css = piezas.flatMap((p) => (p.type === "asset" && hojas.has(p.fileName) ? [String(p.source)] : [])).join("\n");
  expect(js.length).toBeGreaterThan(500);
  return gzipSync(js, { level: 9 }).length + gzipSync(css, { level: 9 }).length;
}
/** Lo que ya bajó con Tu cuenta. */
const DE_LA_TARJETA = ["estado.ts", "servicio.ts", "textos.ts", "marcas.ts", "seguir.ts", "pagina.ts", "juegos.ts", "enganche.ts", "tarjeta.css"];
const DE_LA_VENTANA = [...DE_LA_TARJETA, "dibujos.ts", "pantalla.ts", "pedidos.ts", "ventana.ts", "textos-ventana.ts", "confirmado.css"];
const KB = 1024;

describe("el peso de verificar la cuenta", () => {
  it("a quien entra y no abre nada de esto le baja apenas lo que mira si hay algo pendiente", async () => {
    const [arranque, lugar] = await Promise.all([pesar("./arranque.ts"), pesar("./lugar.ts")]);
    console.info(`al entrar: ${arranque} bytes. En Tu cuenta, antes de la tarjeta: ${lugar}`);
    expect(arranque).toBeLessThan(2.7 * KB);
    expect(lugar).toBeLessThan(1.2 * KB);
  }, 60_000);

  it("cada parte entra en lo suyo", async () => {
    const [tarjeta, ventana, momento, hecha] = await Promise.all([pesar("./tarjeta.ts"), pesar("./ventana.ts", [...DE_LA_TARJETA, "momento.ts"]), pesar("./momento.ts", DE_LA_VENTANA), pesar("./hecha.ts", DE_LA_VENTANA)]);
    console.info(`con Tu cuenta: ${tarjeta} bytes. La ventana: ${ventana}. La fiesta: ${momento}. Con la cuenta verificada: ${hecha}`);
    expect(tarjeta).toBeLessThan(9 * KB);
    expect(ventana).toBeLessThan(13.5 * KB);
    expect(momento).toBeLessThan(6.5 * KB);
    expect(hecha).toBeLessThan(2.5 * KB);
  }, 60_000);

  it("las imágenes también: el prendedor hasta 9 KB, y las de la fiesta hasta 70 con la llama", () => {
    const pesa = (x: string): number => statSync(aca(x)).size;
    expect(pesa("./prendedor.webp")).toBeLessThanOrEqual(9 * KB);
    for (const arco of ["./noche-arco.webp", "./noche-arco-ancho.webp"]) expect(pesa(arco) + pesa("../../public/llama/anima.webp") + pesa("../../public/llama/saluda.webp")).toBeLessThan(78 * KB);
    expect(pesa("./noche-fondo.webp") + pesa("./noche-tarjeta.webp")).toBeLessThan(30 * KB);
  });

  it("nadie de afuera la importa sin comparar antes el literal de su llave", () => {
    for (const f of ["../main.ts", "../ingreso/cuenta.ts", "../ui/account.ts"]) {
      const codigo = readFileSync(aca(f), "utf8");
      expect(codigo).toContain('import.meta.env.VITE_IDENTIDAD === "1"');
      expect(codigo.match(/confirmado\/(?!lugar|arranque)/gu)).toBeNull();
    }
  });
});
