import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
// @ts-expect-error la demo es un guion suelto, sin tipos
import { waitingList } from "../demo.mjs";
import { Approvals } from "../src/approvals";
import type { Limits } from "../src/sandbox";
import { createServer } from "../src/server";
import { Session } from "../src/session";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";

/**
 * Un asistente conectado al servidor de verdad, con la red de mentira y una carpeta propia. Junta todo lo que le llega, letra por
 * letra: así una prueba puede buscar un nombre que no tenía que estar.
 */

export interface Asistente {
  client: Client;
  /** Todo lo que el servidor le mandó, también los avisos de cómo va y las preguntas. */
  recibido: string[];
  execute(code: string): Promise<{ ok: boolean; value?: any; error?: { code: string; message: string; fix?: string }; logs?: string[] }>;
  check(draw: string, network?: string): Promise<any>;
  search(query: string): Promise<any>;
  cerrar(): Promise<void>;
}

interface Contesta {
  action: "accept" | "decline" | "cancel";
  content?: Record<string, unknown>;
}

export interface Mesa {
  red: RedDeMentira;
  carpeta: string;
  /** Dónde se anotan los pedidos que esperan a la persona. */
  estado: string;
  approvals: Approvals;
  escribir(nombre: string, texto: string): Promise<void>;
  archivos(): Promise<string[]>;
  /** Abre el programa: cada vez es una sesión nueva, como cerrarlo y volverlo a abrir. `pregunta` es la persona contestando. */
  abrir(op?: { pregunta?: (mensaje: string, casillas: string) => Contesta | Promise<Contesta>; moderno?: boolean; limits?: Partial<Limits>; language?: "es" | "en" }): Promise<Asistente>;
  borrar(): Promise<void>;
}

export async function mesa(red = redDeMentira()): Promise<Mesa> {
  const carpeta = await mkdtemp(join(tmpdir(), "tinkazo-lista-"));
  const estado = await mkdtemp(join(tmpdir(), "tinkazo-estado-"));
  await writeFile(join(carpeta, "espera.csv"), waitingList() as string);
  const approvals = new Approvals(estado, () => red.clock.now());
  const abiertos: Asistente[] = [];
  return {
    red,
    carpeta,
    estado,
    approvals,
    escribir: (nombre, texto) => writeFile(join(carpeta, nombre), texto),
    archivos: () => readdir(carpeta),
    abrir: async ({ pregunta, moderno = false, limits, language = "en" } = {}) => {
      const recibido: string[] = [];
      const [deEl, delServidor] = InMemoryTransport.createLinkedPair();
      const options = { folder: carpeta, approvals, fetch: red.fetch, clock: red.clock, language, ...(limits ? { limits } : {}) };
      const session = new Session(options);
      const servidor = serveStdio(() => createServer(options, session), { transport: delServidor as never });
      const client = new Client({ name: "prueba", version: "1" }, { capabilities: pregunta ? { elicitation: {} } : {}, ...(moderno ? { versionNegotiation: { mode: { pin: "2026-07-28" } } } : {}) });
      if (pregunta) {
        client.setRequestHandler("elicitation/create", async (r) => pregunta(String((r.params as { message?: string }).message), JSON.stringify((r.params as { requestedSchema?: unknown }).requestedSchema)) as never);
      }
      await client.connect(deEl);
      // Se anota lo que llega por el cable, antes de que nadie lo lea.
      const alLlegar = deEl.onmessage;
      deEl.onmessage = (m, extra) => {
        recibido.push(JSON.stringify(m));
        alLlegar?.(m, extra);
      };
      const llamar = async (name: string, args: Record<string, unknown>): Promise<any> => {
        const r = await client.callTool({ name, arguments: args }, { onprogress: () => undefined });
        return JSON.parse((r.content as { text: string }[])[0]!.text);
      };
      const a: Asistente = {
        client,
        recibido,
        execute: (code) => llamar("execute", { code }),
        check: (draw, network) => llamar("check", { draw, ...(network ? { network } : {}) }),
        search: (query) => llamar("search", { query }),
        cerrar: async () => {
          await client.close();
          await servidor.close();
        },
      };
      abiertos.push(a);
      return a;
    },
    borrar: async () => {
      for (const a of abiertos) await a.cerrar().catch(() => undefined);
      await rm(carpeta, { recursive: true, force: true });
      await rm(estado, { recursive: true, force: true });
    },
  };
}
