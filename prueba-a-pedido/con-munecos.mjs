// Solo para las fotos, en la maquina de prueba: la escena fija con los retratos ya hechos, como los deja la herramienta antes de sortear.
import { readFileSync, writeFileSync } from "node:fs";
const p = "src/main.ts", s = readFileSync(p, "utf8"), a = 'if (!params.has("instant")) await esperarALaGente(L);';
if (!process.env.GITHUB_ACTIONS) { console.log("solo en GitHub"); process.exit(9); }
if (!s.includes(a)) throw new Error("no esta");
writeFileSync(p, s.replace(a, `${a}\n  await Promise.race([(await import("./personajes/retrato")).pedirRetratos((await import("./quien-es-quien")).clavesDeLasLineas(L)), new Promise((r) => setTimeout(r, 90_000))]);`));
// La maquina de prueba no tiene placa: sin esto se rinde por lenta y quedan las siluetas.
const q = "src/personajes/retrato.ts", r = readFileSync(q, "utf8"), nuevo = r.replace("JUSTO_AL_MOLDEAR = 110, LENTO_POR_CABEZA = 160", "JUSTO_AL_MOLDEAR = 1e9, LENTO_POR_CABEZA = 1e9");
if (nuevo === r) throw new Error("no esta el tope");
writeFileSync(q, nuevo);
const w = "src/ui/show/show.ts", h = readFileSync(w, "utf8"), z = h.replaceAll("=> (munecos ? ", "=> (true ? ");
if (z === h) throw new Error("no esta la cara");
writeFileSync(w, z);
