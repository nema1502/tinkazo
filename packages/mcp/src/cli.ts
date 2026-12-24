import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { version } from "../package.json";
import { Approvals, question } from "./approvals";
import { createServer } from "./server";
import { Session } from "./session";

const HELP = `tinkazo-mcp ${version}

  tinkazo-mcp [--folder <path>]   Start the server for an assistant. It reads lists from that folder
                                  and saves the receipts there. The current folder if it is left out.
  tinkazo-mcp approve             Say yes or no to another draw with people who were already in one.
`;

export async function main(args: readonly string[]): Promise<number | undefined> {
  if (args.includes("--help") || args.includes("-h")) {
    process.stdout.write(HELP);
    return 0;
  }
  if (args.includes("--version")) {
    process.stdout.write(`${version}\n`);
    return 0;
  }
  if (args[0] === "approve") return approve();
  if (args.length && !(args.length === 2 && args[0] === "--folder")) {
    process.stderr.write(HELP);
    return 2;
  }
  const folder = resolve(args[1] ?? ".");
  if (!(await stat(folder).catch(() => undefined))?.isDirectory()) {
    process.stderr.write(`There is no folder ${folder}\n`);
    return 2;
  }
  // La salida estándar es del protocolo: cualquier aviso va por la de errores.
  // Con la ruta de este mismo archivo: el nombre solo podría ser el paquete de otro.
  const session = new Session({ folder, ...(process.argv[1] ? { approveWith: `node "${process.argv[1]}" approve` } : {}) });
  serveStdio(() => createServer({ folder }, session), { onerror: (e) => process.stderr.write(`tinkazo-mcp: ${e.message}\n`) });
  return undefined;
}

const SAY = {
  es: {
    nothing: "No hay nada esperando tu respuesta.",
    keyboard: "Corré esto vos en una terminal: hace falta alguien en el teclado para contestar.",
    type: "Escribí si para aprobarlo, o apretá Enter para decir que no:",
    yes: "Aprobado, una sola vez y por una hora desde ahora. Volvé al asistente y pedíselo de nuevo.",
    late: "Ese pedido ya venció. Pedíselo de nuevo al asistente.",
    no: "No se aprobó. No se selló nada.",
  },
  en: {
    nothing: "Nothing is waiting for your approval.",
    keyboard: "Run this yourself in a terminal: it needs someone at the keyboard to answer.",
    type: "Type yes to approve it, or press Enter to say no:",
    yes: "Approved, once and for an hour from now. Go back to the assistant and ask for it again.",
    late: "That request expired. Ask the assistant for it again.",
    no: "Not approved. Nothing was sealed.",
  },
} as const;

/** Sin un pedido a la vista no se sabe en qué idioma se pidió: vale el de la computadora. */
const systemLanguage = (): "es" | "en" => (Intl.DateTimeFormat().resolvedOptions().locale.startsWith("es") ? "es" : "en");

/**
 * La persona contesta con su teclado. Sin una terminal de verdad no hay a quién preguntarle, y no se aprueba nada: así un asistente
 * que puede correr comandos no se contesta solo con una tubería.
 */
export async function approve(approvals = new Approvals()): Promise<number> {
  const waiting = await approvals.waiting();
  if (!waiting.length) {
    process.stdout.write(`${SAY[systemLanguage()].nothing}\n`);
    return 0;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    process.stderr.write(`${SAY[systemLanguage()].keyboard}\n`);
    return 1;
  }
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (const r of waiting) {
      const say = SAY[r.language === "es" ? "es" : "en"];
      const said = (await ask.question(`\n${question(r)}\n\n${say.type} `)).trim().toLowerCase();
      if (said === "yes" || said === "si" || said === "s\u00ed") {
        process.stdout.write(`${(await approvals.approve(r.code)) ? say.yes : say.late}\n`);
      } else {
        await approvals.refuse(r.code);
        process.stdout.write(`${say.no}\n`);
      }
    }
  } finally {
    ask.close();
  }
  return 0;
}
