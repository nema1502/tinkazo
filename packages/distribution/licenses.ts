import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

/** Cada archivo suelto lleva nuestras licencias y las del código incluido, después de achicar. */
export function withTheLicenses(): Plugin {
  const textOf = (folder: string): string => {
    const files = readdirSync(folder).filter((f) => /^(licen[cs]e|notice)/i.test(f));
    if (!files.length) throw new Error(`${folder} no trae su licencia: revisar packages/distribution/licenses.ts`);
    return files.map((f) => readFileSync(resolve(folder, f), "utf8").replace(/\r\n/g, "\n").trim()).join("\n\n");
  };
  return {
    name: "tinkazo-with-the-licenses",
    enforce: "post",
    generateBundle(_, bundle) {
      for (const part of Object.values(bundle)) {
        if (part.type !== "chunk") continue;
        const rendered = Object.entries(part.modules).filter(([, m]) => m.renderedLength).map(([id]) => id.replace(/\\/g, "/").replace(/^\0/, ""));
        const scene = rendered.find((id) => /\/(src\/games|node_modules\/(pixi.js|pixi-filters|gsap|three))\//.test(id));
        if (scene) throw new Error(`${part.fileName} incluye ${scene}`);
        const folders = rendered.flatMap((id) => /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(id) ?? []);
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
