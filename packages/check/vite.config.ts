import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { soloElNucleo } from "../en-el-armado";

/**
 * De la librería de Stellar, solo lo que se usa. El código del sitio la pide con `import()`, y en un solo archivo eso la trae entera:
 * 250 KB. Acá el mismo pedido se escribe como un `import` de arriba, con los mismos nombres, y de `xdr`, que trae cientos de formas,
 * van las que ese archivo nombra. El empaquetador deja afuera el resto. Es la misma librería y la misma cuenta, con menos adentro. Si
 * alguien la pide de otra manera, el armado falla en vez de pesar de más.
 */
function onlyWhatIsUsed(): Plugin {
  const LIBRARY = "@stellar/stellar-sdk";
  const ASK = new RegExp(`const \\{([\\w ,]+)\\} = await import\\("${LIBRARY}"\\);`, "g");
  return {
    name: "tinkazo-only-what-is-used",
    enforce: "pre",
    transform(code, id) {
      if (!/\/src\/[\w/-]+\.ts$/.test(id.replace(/\\/g, "/")) || !code.includes(`await import("${LIBRARY}")`)) return null;
      const shapes = [...new Set([...code.matchAll(/\bxdr\.([A-Z]\w*)/g)].map((m) => m[1]))];
      const wanted = new Set<string>();
      const out = code.replace(ASK, (_, names: string) => {
        for (const name of names.split(",")) if (name.trim()) wanted.add(name.trim());
        return "";
      });
      if (out.includes(`await import("${LIBRARY}")`)) throw new Error(`${id} pide la librería de Stellar de otra forma: revisar packages/check/vite.config.ts`);
      const top = [...wanted].map((name) => (name === "xdr" ? `import { xdr as everyShape } from "${LIBRARY}";\nconst xdr = { ${shapes.map((s) => `${s}: everyShape.${s}`).join(", ")} };` : `import { ${name} } from "${LIBRARY}";`));
      return { code: `${top.join("\n")}\n${out}`, map: null };
    },
  };
}

/**
 * Buscar otros sorteos con la misma lista usa los servicios de lectura de cada red (`src/stellar/rpc-red.ts`), y ese código pregunta en
 * qué modo está la página del sitio, que es la dirección y lo anotado en la pestaña. En la página de otro no hay modo: queda fijo. Las
 * dos redes se leen igual, porque cada una tiene su lista. Va después de `soloElNucleo`, que marca la misma línea.
 */
function withoutTheMode(): Plugin {
  return {
    name: "tinkazo-without-the-mode",
    enforce: "pre",
    transform(code, id) {
      if (!id.replace(/\\/g, "/").endsWith("src/stellar/config.ts")) return null;
      const chosen = "/* @__PURE__ */ pickNetwork();";
      if (!code.includes(chosen)) throw new Error("src/stellar/config.ts ya no elige el modo como antes: revisar packages/check/vite.config.ts");
      return { code: code.replace(chosen, "NETWORKS.testnet;"), map: null };
    },
  };
}

/**
 * Los dos archivos se copian sueltos a otro sitio, así que cada uno lleva arriba nuestra licencia y la de cada paquete ajeno que trae
 * adentro, enteras y tomadas del paquete. Se agregan después de achicar. Uno que no trae la suya frena el armado.
 */
function withTheLicenses(): Plugin {
  const textOf = (folder: string): string => {
    const files = readdirSync(folder).filter((f) => /^(licen[cs]e|notice)/i.test(f));
    if (!files.length) throw new Error(`${folder} no trae su licencia: revisar packages/check/vite.config.ts`);
    return files.map((f) => readFileSync(resolve(folder, f), "utf8").replace(/\r\n/g, "\n").trim()).join("\n\n");
  };
  return {
    name: "tinkazo-with-the-licenses",
    enforce: "post",
    generateBundle(_, bundle) {
      for (const part of Object.values(bundle)) {
        if (part.type !== "chunk") continue;
        const folders = Object.entries(part.modules).flatMap(([id, m]) => (m.renderedLength ? (/^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(id.replace(/\\/g, "/").replace(/^\0/, "")) ?? []) : []));
        const theirs = [...new Set(folders)].sort().map((folder) => {
          const { name, version } = JSON.parse(readFileSync(`${folder}/package.json`, "utf8")) as { name: string; version: string };
          return `${name} ${version}\n\n${textOf(folder)}`;
        });
        const all = [`Tinkazo, https://tinkazo.app\n\n${textOf(resolve(import.meta.dirname, "../.."))}`, ...theirs].join(`\n\n${"-".repeat(40)}\n\n`);
        part.code = `/*!\n${all.replaceAll("*/", "* /")}\n*/\n${part.code}`;
      }
    },
  };
}

const DIST = resolve(import.meta.dirname, "dist");
const MORE = "tinkazo-check-more.js";

/**
 * Dos archivos, uno por armado. `tinkazo-check-more.js` (`--mode more`) es la comprobación y sus palabras, con todo adentro: el botón lo
 * busca a su lado recién cuando alguien toca. `tinkazo-check.js` es el botón: chico, porque baja con la página de otro. Va segundo,
 * porque lleva la huella del primero. Cuánto pesa cada uno lo cuida `packages/check-built.mjs`.
 */
export default defineConfig(({ mode }) => {
  const more = mode === "more";
  return {
    root: import.meta.dirname,
    publicDir: false,
    plugins: [soloElNucleo(), withoutTheMode(), onlyWhatIsUsed(), withTheLicenses()],
    define: more ? {} : { MORE_VERSION: JSON.stringify(createHash("sha256").update(readFileSync(resolve(DIST, MORE))).digest("hex").slice(0, 10)) },
    build: {
      target: "es2022",
      outDir: DIST,
      emptyOutDir: more,
      minify: true,
      chunkSizeWarningLimit: 2000,
      lib: { entry: resolve(import.meta.dirname, more ? "src/more.ts" : "src/tinkazo-check.ts"), formats: ["es"], fileName: () => (more ? MORE : "tinkazo-check.js") },
      rollupOptions: {
        output: { codeSplitting: false },
        treeshake: { propertyReadSideEffects: false },
      },
    },
  };
});
