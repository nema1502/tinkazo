#!/usr/bin/env node
/**
 * Un evento lleno, de punta a punta y sin asistente: quedan 20 lugares y hay 130 personas en espera.
 *
 *   node packages/mcp/demo.mjs espera.csv "20 places for the workshop" --winners 20 --alternates 10
 *
 * Levanta el mismo servidor que usa un asistente, le pide lo mismo que le pediría y muestra lo que contesta. No hace falta cuenta ni
 * llave: sella en la red de prueba de Stellar con una cuenta que se crea en el momento. Si no hay un `espera.csv`, arma uno con gente
 * inventada en la carpeta tinkazo-demo.
 */
import { randomInt } from "node:crypto";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Una planilla inventada: 130 personas en espera y 60 aprobadas, mezcladas. Con el mismo número sale la misma gente. La demo usa uno
 * al azar cada vez, porque una lista que ya se sorteó no se sortea de nuevo: contestaría lo que le salió a quien la probó antes.
 */
export function waitingList(seed = 1) {
  let state = seed;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const first = "Ana Beto Carla Dario Elsa Fabio Gina Hugo Ines Javier Lidia Marco Nora Olga Pablo Rita Saul Tania Ulises Vera".split(" ");
  const last = "Quispe Rojas Mamani Vargas Flores Choque Suarez Molina Ortiz Paz Rios Soto Vega Luna Cruz".split(" ");
  const everyone = first.flatMap((f) => last.map((l) => `${f} ${l}`)).filter((n) => n !== "Ana Quispe" && n !== "Beto Rojas");
  for (let i = everyone.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [everyone[i], everyone[j]] = [everyone[j], everyone[i]];
  }
  const chosen = ["Ana Quispe", "Beto Rojas", ...everyone].slice(0, 190).map((name, i) => [name, i < 130 ? "waitlist" : "approved"]);
  // Un salto que no comparte divisores con 190 pasa una vez por cada fila y mezcla los estados.
  const mixed = chosen.map((_, i) => chosen[(i * 77) % chosen.length]);
  return `name,email,approval_status\n${mixed.map(([name, status], i) => `${name},person${i + 1}@example.org,${status}`).join("\n")}\n`;
}

/** El programita, tal como lo escribe un asistente. Los datos entran como texto de JSON y no como código. */
export const program = ({ file, what, winners, alternates, only }) => `const ask = JSON.parse(${JSON.stringify(JSON.stringify({ file, what, winners, alternates, only }))});
const people = await tinkazo.list(ask.file, ask.only ? { only: ask.only } : {});
const s = await tinkazo.seal({ what: ask.what, people, winners: ask.winners, alternates: ask.alternates });
return { count: people.count, ...(await s.draw()) };`;

export const readAnswer = (result) => JSON.parse(result.content?.[0]?.text ?? "null");

/**
 * Las tres escenas contra un cliente ya conectado. Devuelve lo que contestó cada herramienta. Si la lista tiene algo que mirar antes de
 * sellar, lo muestra y `goOn` dice si se sigue.
 */
export async function demo(client, ask, print, onprogress, goOn = async () => false) {
  const call = async (name, args) => readAnswer(await client.callTool({ name, arguments: args }, onprogress ? { onprogress } : {}));
  /** El sorteo entero con el plazo de siempre, un minuto por pedido: si todavía no salió nadie, el mismo programa sigue donde quedó. */
  const draw = async () => {
    for (let i = 0; ; i++) {
      const a = await call("execute", { code: program(ask) });
      if (a.error?.code === "look-first") {
        for (const note of a.notes) print(`  ${note}`);
        if (await goOn()) continue;
        return { ok: false, error: { message: "Nothing was sealed. Fix the file and run this again." } };
      }
      if (a.error?.code !== "draw-waiting" || i === 4) return a;
    }
  };
  const fail = (a) => {
    throw new Error(`${a.error?.message ?? "It failed."} ${a.error?.fix ?? ""}`.trim());
  };

  print(`> There are ${ask.winners} places left and a waiting list in ${ask.file}. Draw them at random.\n`);
  const first = await draw();
  if (!first.ok) fail(first);
  const r = first.value;
  print(`  There were ${r.count} people. Draw number ${r.id}.\n`);
  r.winners.forEach((name, i) => print(`  ${String(i + 1).padStart(2)}. ${name}`));
  if (r.alternates) {
    print("\n  Alternates, in order:");
    r.alternates.forEach((name, i) => print(`  ${String(i + 1).padStart(2)}. ${name}`));
  }

  print("\n> I did not like it. Do it again.\n");
  const again = await draw();
  if (!again.ok) fail(again);
  const same = again.value.id === r.id && JSON.stringify(again.value.winners) === JSON.stringify(r.winners);
  print(same ? "  It answers with the same people. Nothing new was sealed." : "  THE RESULT CHANGED. This should never happen.");

  print("\n> Is that receipt true?\n");
  const checked = await call("check", { draw: r.receiptFile });
  print(`  ${checked.holds ? "Yes." : "No."} ${checked.summary ?? checked.error?.message ?? ""}`);
  for (const x of checked.doesNotProve ?? []) print(`  It does not prove ${x}.`);
  return { first, again, checked, same };
}

function options(args) {
  const out = { winners: 20, alternates: 10, only: undefined, words: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--winners" || a === "--alternates") {
      const n = Number(args[++i]);
      if (!Number.isInteger(n) || n < 0) throw new Error(`${a} takes a whole number.`);
      out[a.slice(2)] = n;
    } else if (a === "--only") out.only = args[++i];
    else if (a.startsWith("--")) throw new Error(`There is no option ${a}. Use --winners, --alternates and --only.`);
    else out.words.push(a);
  }
  return out;
}

async function main() {
  const { words, ...rest } = options(process.argv.slice(2));
  const [given = "espera.csv", what = `${rest.winners} places for the workshop`] = words;
  const server = join(here, "dist", "tinkazo-mcp.js");
  if (!(await stat(server).catch(() => undefined))) {
    console.log("Building the server, only the first time...\n");
    const { build } = await import("vite");
    await build({ configFile: join(here, "vite.config.ts"), logLevel: "error" });
  }

  let path = resolve(given);
  let only = rest.only;
  if (!(await stat(path).catch(() => undefined)) && given === "espera.csv") {
    // En una carpeta propia: los comprobantes también quedan ahí.
    const folder = resolve("tinkazo-demo");
    await mkdir(folder, { recursive: true });
    path = join(folder, given);
    await writeFile(path, waitingList(randomInt(1, 2 ** 31)));
    only ??= "waitlist";
  }
  if (!(await stat(path).catch(() => undefined))) throw new Error(`There is no file ${path}`);
  if (![".csv", ".tsv", ".txt", ".xlsx"].includes(extname(path).toLowerCase())) throw new Error("The list has to be a .csv, .tsv, .txt or .xlsx file.");

  const { Client } = await import("@modelcontextprotocol/client");
  const { StdioClientTransport } = await import("@modelcontextprotocol/client/stdio");
  const client = new Client({ name: "tinkazo-demo", version: "0.1.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [server, "--folder", dirname(path)], stderr: "inherit" }));
  let said = "";
  const progress = ({ message = "" }) => {
    // Un renglón por paso, no uno por segundo.
    const step = message.split(". ")[0];
    if (step === said) return;
    said = step;
    console.log(`  ... ${message}`);
  };
  /** Lo contesta quien está en el teclado, después de mirar su archivo. */
  const goOn = async () => {
    if (!process.stdin.isTTY) return false;
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const said = await ask.question("\n  Draw with the list as it is? Type yes, or press Enter to stop: ");
    ask.close();
    return said.trim().toLowerCase() === "yes";
  };
  const started = Date.now();
  try {
    const { first, checked, same } = await demo(client, { file: basename(path), what, winners: rest.winners, alternates: rest.alternates, only }, console.log, progress, goOn);
    console.log(`\nIt took ${Math.round((Date.now() - started) / 1000)} seconds. Open the receipt to check it at tinkazo.app:\n${join(dirname(path), first.value.receiptFile)}`);
    if (!checked.holds || !same) process.exitCode = 1;
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => {
    console.error(`\n${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  });
}
