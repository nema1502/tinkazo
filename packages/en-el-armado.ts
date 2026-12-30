import type { Plugin } from "vite";

/**
 * Los paquetes usan el código del sitio tal cual, sin copiarlo. Dos archivos de ese código hacen además algo de la página al
 * cargarse, y en un paquete eso no va: `src/version-nueva.ts` escucha en la ventana si hay una versión nueva del sitio, y
 * `src/stellar/config.ts` elige la red con la dirección de la página y la anota en la pestaña.
 *
 * Se resuelve acá, al armar, y no en `src/`: así el sitio no cambia. El primero sale entero. Al segundo se le marca la elección
 * como prescindible, y como ningún paquete la usa, el empaquetador la saca. Si alguno de los dos cambia de forma, el armado
 * falla en vez de llevarse código de la página.
 */
export function soloElNucleo(): Plugin {
  const NADA = "\0sin-la-pagina";
  return {
    name: "tinkazo-solo-el-nucleo",
    enforce: "pre",
    resolveId(id) {
      return id.endsWith("/version-nueva") ? NADA : null;
    },
    load(id) {
      return id === NADA ? "export {};" : null;
    },
    transform(code, id) {
      if (!id.replace(/\\/g, "/").endsWith("src/stellar/config.ts")) return null;
      const elige = "export const network = pickNetwork();";
      if (!code.includes(elige)) throw new Error(`src/stellar/config.ts ya no dice «${elige}»: revisar packages/en-el-armado.ts`);
      return { code: code.replace(elige, "export const network = /* @__PURE__ */ pickNetwork();"), map: null };
    },
    generateBundle(_, bundle) {
      for (const parte of Object.values(bundle)) {
        if (parte.type !== "chunk") continue;
        const donde = parte.code.search(/sessionStorage|import\.meta\.env|tinkazo\.red/);
        if (donde >= 0) throw new Error(`${parte.fileName} trae código de la página: ${parte.code.slice(Math.max(0, donde - 300), donde + 200)}`);
      }
    },
  };
}

/** El selector solo necesita los datos del catálogo de los juegos, no las funciones que importan las escenas. */
export function catalogoSinEscenas(): Plugin {
  return {
    name: "catalogo-sin-escenas",
    enforce: "pre",
    transform(code, id) {
      if (!id.replace(/\\/g, "/").endsWith("/games/pixi/kit/catalogo.ts")) return null;
      const data = code.replace(/^\s*cargar: \(\) => import\(.*$/gm, "");
      if (data.includes("import(")) throw new Error("Revisar las escenas del catálogo");
      return { code: data, map: null };
    },
  };
}
