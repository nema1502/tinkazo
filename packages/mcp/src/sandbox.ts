import variant from "@jitl/quickjs-wasmfile-release-sync";
import { newQuickJSWASMModuleFromVariant, newVariant, type QuickJSContext, type QuickJSDeferredPromise } from "quickjs-emscripten-core";
import { TinkazoError, isTinkazoError } from "../../sdk/src/errors";

/**
 * La caja donde corre el programita que escribe el asistente.
 *
 * Es otro motor de JavaScript (QuickJS) adentro de WebAssembly: tiene su propia memoria y no conoce nada de Node. No hay archivos,
 * ni red, ni `import`, ni forma de llegar al proceso, porque del lado de adentro no existe. Lo único que cruza la pared es una
 * función que recibe el nombre de una operación y un texto, y devuelve otro texto. Cada programa estrena su caja y al terminar se
 * tira, así que nada pasa de uno a otro.
 *
 * Los topes: cuánto piensa (sin contar lo que espera a la red), cuánto dura en total, cuánta memoria usa, cuántas operaciones pide
 * y cuánto devuelve.
 */

export interface Limits {
  /** Milisegundos de cuenta, sumando todo lo que corre. */
  cpuMs: number;
  /** Milisegundos en total, con la espera de la red. */
  totalMs: number;
  memoryBytes: number;
  stackBytes: number;
  calls: number;
  /** Caracteres de lo que devuelve, con lo que anotó en la consola. */
  outputChars: number;
}

export const LIMITS: Limits = {
  cpuMs: 2_000,
  // El programa del asistente deja de esperar al minuto si nadie le cambió el plazo, y ahí se perdía la respuesta. Un sorteo dura un
  // poco más: se corta antes, se dice que la lista quedó sellada, y otro programa lo termina (server.ts).
  totalMs: 50_000,
  memoryBytes: 32 * 1024 * 1024,
  stackBytes: 256 * 1024,
  calls: 40,
  outputChars: 8_000,
};

export const MAX_CODE = 20_000;

const PAGE = 65_536;
/** Con cuánta memoria arranca el motor. Con menos no abre. */
const FIRST_PAGES = 256;

/** Lo que pide el programa. Recibe el nombre de la operación y sus datos, y contesta con algo que entra en JSON. */
export type Host = (operation: string, data: unknown, signal: AbortSignal) => Promise<unknown>;

export type Ran = { ok: true; value: unknown; logs: string[] } | { ok: false; error: { code: string; message: string; fix?: string }; logs: string[] };

/** Lo que el programa ve. Se cierra antes de que corra: lo de adentro no se puede cambiar ni alcanzar. */
const PRELUDE = `(() => {
  "use strict";
  const host = globalThis.__host, note = globalThis.__note, operations = JSON.parse(globalThis.__operations);
  delete globalThis.__host; delete globalThis.__note; delete globalThis.__operations;
  const { parse, stringify } = JSON, { freeze } = Object, text = String;
  const failure = (e) => {
    const x = new Error(e.fix ? e.message + " " + e.fix : e.message);
    x.name = "TinkazoError"; x.code = e.code; x.fix = e.fix;
    return x;
  };
  const call = async (operation, data) => {
    const answer = parse(await host(operation, stringify(data === undefined ? null : data)));
    if (answer.error) throw failure(answer.error);
    return answer.value;
  };
  const sealed = (s) => freeze({ ...s, draw: () => call("tinkazo.draw", [s.id]) });
  const area = (name, operations) => freeze(Object.fromEntries(operations.map((op) => [op, async (...data) => {
    const value = await call(name + "." + op, data);
    return name === "tinkazo" && (op === "seal" || op === "resume") ? sealed(value) : value;
  }])));
  const fixed = (name, value) => Object.defineProperty(globalThis, name, { value, writable: false, configurable: false, enumerable: true });
  fixed("tinkazo", area("tinkazo", operations.tinkazo));
  fixed("stellar", area("stellar", operations.stellar));
  const log = (...what) => note(what.map((x) => (typeof x === "string" ? x : stringify(x) ?? text(x))).join(" "));
  fixed("console", freeze({ log, info: log, warn: log, error: log }));
  return (run) => (async () => stringify(await run()) ?? "null")();
})()`;

/** Se acepta el cuerpo de un programa, con su `return`, o una función entera, que es como lo escriben otros. */
const asFunction = (code: string): string => {
  let whole = code.trim();
  if (!/^(async\s*)?(\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>|^async\s+function\b/.test(whole)) return `(async () => {\n${code}\n})`;
  while (whole.endsWith(";")) whole = whole.slice(0, -1).trimEnd();
  return `(${whole}\n)`;
};

const BROKEN = ["program-error", "The program used up its memory or broke the sandbox it runs in.", "Write a smaller program. If a draw was already sealed it stays sealed: use tinkazo.resume(id)."] as const;

const tooMuch = (what: string, fix: string): TinkazoError => new TinkazoError("option-invalid", what, fix);

export async function runProgram(
  code: string,
  host: Host,
  operations: { tinkazo: readonly string[]; stellar: readonly string[] },
  options: { limits?: Partial<Limits>; signal?: AbortSignal } = {},
): Promise<Ran> {
  const limits = { ...LIMITS, ...options.limits };
  const logs: string[] = [];
  const failed = (code: string, message: string, fix?: string): Ran => ({ ok: false, error: { code, message, ...(fix ? { fix } : {}) }, logs });
  if (code.length > MAX_CODE) return failed("program-too-long", `The program has more than ${MAX_CODE} characters.`, "Read the list from a file with tinkazo.list() instead of writing it in the program.");

  // El tope de memoria es el de la memoria misma. El de QuickJS (setMemoryLimit) no cuenta lo que ocupa cada cosa en esta versión: con
  // él, un programa llegaba a los 2 GB.
  const memory = new WebAssembly.Memory({ initial: FIRST_PAGES, maximum: Math.max(FIRST_PAGES, Math.ceil(limits.memoryBytes / PAGE)) });
  const vm = await newQuickJSWASMModuleFromVariant(newVariant(variant, { wasmMemory: memory }));
  const runtime = vm.newRuntime();
  runtime.setMaxStackSize(limits.stackBytes);
  const stop = new AbortController();
  let spent = 0;
  let since = 0;
  let outOfTime = false;
  runtime.setInterruptHandler(() => {
    if (stop.signal.aborted) return true;
    if (spent + (performance.now() - since) > limits.cpuMs) outOfTime = true;
    return outOfTime;
  });
  /** Todo lo que corre adentro pasa por acá, para llevar la cuenta de cuánto piensa. */
  const inside = <T>(work: () => T): T => {
    since = performance.now();
    try {
      return work();
    } finally {
      spent += performance.now() - since;
    }
  };

  const context: QuickJSContext = runtime.newContext();
  let open = true;
  let calls = 0;
  let noted = 0;
  const waiting = new Set<QuickJSDeferredPromise>();
  /** El motor se rompió después de una respuesta. Ahí no hay quién atrape el error, y suelto cerraría el servidor entero. */
  let broken = (): void => undefined;

  /** Corre lo que quedó pendiente después de contestarle algo. */
  const goOn = (): void => {
    if (!open) return;
    const r = inside(() => runtime.executePendingJobs());
    if (r.error) r.error.dispose();
    else r.dispose();
  };

  const answer = async (operation: string, raw: string): Promise<string> => {
    try {
      if (++calls > limits.calls) throw tooMuch(`A program can ask for up to ${limits.calls} operations.`, "Ask for less, or split it in two programs.");
      const value = await host(operation, JSON.parse(raw) as unknown, stop.signal);
      return JSON.stringify({ value: value === undefined ? null : value });
    } catch (e) {
      return JSON.stringify({ error: asError(e) });
    }
  };

  let onAbort: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    context
      .newFunction("__host", (op, data) => {
        const promise = context.newPromise();
        waiting.add(promise);
        void answer(context.getString(op), context.getString(data))
          .then((text) => {
            if (!open) return;
            context.newString(text).consume((h) => promise.resolve(h));
            waiting.delete(promise);
            promise.dispose();
            goOn();
          })
          .catch(() => broken());
        return promise.handle;
      })
      .consume((f) => context.setProp(context.global, "__host", f));
    context
      .newFunction("__note", (what) => {
        const text = context.getString(what);
        if (noted >= limits.outputChars) return;
        logs.push(text.slice(0, limits.outputChars - noted));
        // Una nota vacía también ocupa: sin contarla, entraban todas las que quisiera.
        noted += text.length + 1;
      })
      .consume((f) => context.setProp(context.global, "__note", f));

    context.newString(JSON.stringify(operations)).consume((h) => context.setProp(context.global, "__operations", h));

    const starter = context.unwrapResult(inside(() => context.evalCode(PRELUDE, "tinkazo.js")));
    const program = inside(() => context.evalCode(asFunction(code), "program.js"));
    if (program.error) {
      starter.dispose();
      return failed(...whatHappened(context, program.error, outOfTime, limits));
    }
    const started = inside(() => context.callFunction(starter, context.undefined, program.value));
    starter.dispose();
    program.value.dispose();
    if (started.error) return failed(...whatHappened(context, started.error, outOfTime, limits));

    const settled = context.resolvePromise(started.value);
    started.value.dispose();
    goOn();

    const cut = new Promise<"time" | "cancelled" | "cpu" | "broken">((resolve) => {
      broken = () => resolve("broken");
      timer = setTimeout(() => resolve("time"), limits.totalMs);
      onAbort = () => resolve("cancelled");
      if (options.signal?.aborted) onAbort();
      options.signal?.addEventListener("abort", onAbort, { once: true });
      // Un programa que se pasó de cuentas en medio de un pendiente no termina nunca por su cuenta.
      const look = (): void => {
        if (!open) return;
        if (outOfTime) resolve("cpu");
        else setTimeout(look, 25).unref?.();
      };
      look();
    });
    const end = await Promise.race([settled, cut]);
    if (end === "cpu") return failed("too-slow", `The program ran for more than ${limits.cpuMs / 1000} seconds without finishing.`, "Look for a loop that never ends.");
    if (end === "broken") return failed(...BROKEN);
    if (end === "cancelled") return failed("cancelled", "It was cancelled.", "If a draw was already sealed it stays sealed: use tinkazo.resume(id).");
    if (end === "time") {
      return failed("out-of-time", `The program took more than ${Math.round(limits.totalMs / 1000)} seconds.`, "Run the same program again. A draw that was already sealed is not sealed twice: it goes on from there.");
    }
    if (end.error) return failed(...whatHappened(context, end.error, outOfTime, limits));
    const text = context.getString(end.value);
    end.value.dispose();
    if (text.length > limits.outputChars) {
      return failed("too-much-output", `The program returned ${text.length} characters and the most is ${limits.outputChars}.`, "Return only what the person asked for.");
    }
    return { ok: true, value: JSON.parse(text) as unknown, logs };
  } catch (e) {
    // Quedarse sin memoria puede romper el motor entero. Era solo de este programa.
    if (outOfTime) return failed("too-slow", "The program ran for too long.", "Write a smaller program.");
    return isTinkazoError(e) ? failed("program-error", e.message, "Write a smaller program.") : failed(...BROKEN);
  } finally {
    open = false;
    stop.abort();
    clearTimeout(timer);
    if (onAbort) options.signal?.removeEventListener("abort", onAbort);
    try {
      for (const p of waiting) p.dispose();
      context.dispose();
      runtime.dispose();
    } catch {
      /* Con algo sin soltar, QuickJS se queja al cerrar. La memoria entera se tira igual. */
    }
  }
}

/** Un error de afuera, para adentro: solo lo que este código escribió. Lo demás puede traer rutas o datos. */
export function asError(e: unknown): { code: string; message: string; fix?: string } {
  if (isTinkazoError(e)) return { code: e.code, message: e.message, fix: e.fix };
  return { code: "unexpected", message: "Something failed on our side.", fix: "Try again. If it keeps happening, report it." };
}

function whatHappened(context: QuickJSContext, error: { dispose(): void } & Parameters<QuickJSContext["dump"]>[0], outOfTime: boolean, limits: Limits): [string, string, string?] {
  const dumped = context.dump(error) as unknown;
  error.dispose();
  if (outOfTime) return ["too-slow", `The program ran for more than ${limits.cpuMs / 1000} seconds without finishing.`, "Look for a loop that never ends."];
  const e = (dumped && typeof dumped === "object" ? dumped : { message: String(dumped) }) as { name?: unknown; message?: unknown; code?: unknown; fix?: unknown };
  // El error lo puede haber armado el programa, con cualquier cosa adentro. Un código de acá son unas letras y guiones.
  const code = typeof e.code === "string" && /^[a-z-]{1,40}$/.test(e.code) ? e.code : undefined;
  const name = typeof e.name === "string" ? e.name.slice(0, 40) : "Error";
  const message = String(e.message ?? "The program failed.").slice(0, code ? 2_000 : 600);
  if (/out of memory/i.test(message)) return ["out-of-memory", "The program used more memory than it is allowed.", "Write a smaller program."];
  if (code) return [code, message];
  return ["program-error", `${name}: ${message}`, "Only tinkazo, stellar and plain JavaScript exist in here. Use search to see what they can do."];
}
