import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CODIGO_TOPE, crearProgramas } from "./programas.mjs";
import { crearRedactor } from "./redactar.mjs";

const carpetas = [];
afterEach(() => {
  while (carpetas.length) rmSync(carpetas.pop(), { recursive: true, force: true });
});
/** Un programa de mentira en una carpeta temporal. */
const programa = (codigo) => {
  const c = mkdtempSync(join(tmpdir(), "programa-"));
  carpetas.push(c);
  const f = join(c, "programa.mjs");
  writeFileSync(f, codigo);
  return f;
};
/** Lo que escribe, juntado. */
const consola = () => {
  const lineas = [];
  return { lineas, write: (t) => lineas.push(t) };
};
const vivo = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code === "EPERM";
  }
};

describe("los programas que levanta el corredor", () => {
  it("salen con la política cargada antes (el portero de la corrida sí, la red principal no), su entorno en lista blanca y lo que escriben tapado", async () => {
    const servidor = createServer((_, res) => res.end("ok"));
    await new Promise((listo) => servidor.listen(0, "127.0.0.1", listo));
    const base = `http://127.0.0.1:${servidor.address().port}`;
    const f = programa(
      [
        "const r = { local: process.env.PRUEBA_PORTERO_LOCAL, nombres: Object.keys(process.env) };",
        "r.portero = await (await fetch(process.env.PRUEBA_PORTERO_LOCAL)).text();",
        'try { await fetch("https://horizon.stellar.org/"); r.principal = "salió"; } catch (e) { r.principal = String(e.message).includes("no es de la red de prueba") ? "rechazada" : String(e.message); }',
        "console.log(JSON.stringify(r));",
        'console.error("el secreto-de-la-corrida-123 en errores");',
      ].join("\n"),
    );
    const salida = consola();
    const errores = consola();
    const p = crearProgramas({ redactor: crearRedactor(["secreto-de-la-corrida-123"]), entorno: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "", CLOUDFLARE_API_TOKEN: "no-pasa" }, salida, errores });
    try {
      const codigo = await p.correr(f, [], { portero: base, extra: { PORTERO_PRUEBA_ADMIN: "x" } });
      expect(codigo, errores.lineas.join("")).toBe(0);
      const r = JSON.parse(salida.lineas.join("").trim());
      expect(r.local).toBe(base);
      expect(r.portero).toBe("ok");
      expect(r.principal).toBe("rechazada");
      expect(r.nombres).toContain("PORTERO_PRUEBA_ADMIN");
      expect(r.nombres).not.toContain("CLOUDFLARE_API_TOKEN");
      expect(errores.lineas.join("")).toBe("el [secreto] en errores\n");
      expect(p.vivos).toBe(0);
      // Salió limpio: nada quedó con sus caños abiertos.
      expect(p.colgados).toEqual([]);
    } finally {
      await new Promise((listo) => servidor.close(listo));
    }
  });

  it("uno que pasa su tope se corta y cuenta como fallado", async () => {
    const f = programa("console.log(process.pid); setInterval(() => {}, 1000);");
    const salida = consola();
    const errores = consola();
    const p = crearProgramas({ redactor: crearRedactor(), salida, errores });
    const antes = Date.now();
    // Con margen para que arranque (la precarga carga el SDK) y diga su número antes del tope.
    const codigo = await p.correr(f, [], { topeMs: 4_000 });
    expect(codigo).toBe(CODIGO_TOPE);
    expect(Date.now() - antes).toBeLessThan(20_000);
    expect(errores.lineas.join("")).toMatch(/se cortó .*pasó su tope de 4 s/);
    const pid = Number(salida.lineas.join("").trim());
    expect(pid).toBeGreaterThan(0);
    expect(vivo(pid)).toBe(false);
    expect(p.vivos).toBe(0);
  });

  it("si cortan al corredor, cortarTodos corta a los que siguen vivos", async () => {
    const f = programa("console.log(process.pid); setInterval(() => {}, 1000);");
    const salida = consola();
    const p = crearProgramas({ redactor: crearRedactor(), salida, errores: consola() });
    const corriendo = p.correr(f, []);
    for (let i = 0; i < 100 && salida.lineas.length === 0; i++) await new Promise((r) => setTimeout(r, 50));
    const pid = Number(salida.lineas.join("").trim());
    expect(pid).toBeGreaterThan(0);
    expect(vivo(pid)).toBe(true);
    expect(p.vivos).toBe(1);
    p.cortarTodos();
    await corriendo;
    expect(vivo(pid)).toBe(false);
    expect(p.vivos).toBe(0);
  });
});

describe("lo que un programa deja en los caños", () => {
  it("si algo que él abrió sigue con su salida abierta, no se espera más que la gracia, y se avisa y se anota", async () => {
    // Un programa que deja un proceso separado con su misma salida abierta, dice su número y sale (con una última línea sin
    // salto, que no se puede perder).
    const f = programa(
      [
        'import { spawn } from "node:child_process";',
        'const h = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "inherit", detached: true, windowsHide: true });',
        "h.unref();",
        "console.log(h.pid);",
        'process.stdout.write("una última línea sin salto");',
      ].join("\n"),
    );
    const salida = consola();
    const errores = consola();
    const p = crearProgramas({ redactor: crearRedactor(), salida, errores });
    const antes = Date.now();
    let nieto = 0;
    try {
      const codigo = await p.correr(f, [], { graciaMs: 500 });
      nieto = Number(salida.lineas[0]?.trim());
      expect(codigo).toBe(0);
      expect(Date.now() - antes).toBeLessThan(15_000);
      expect(nieto).toBeGreaterThan(0);
      expect(p.vivos).toBe(0);
      // Lo que quedó vivo con la salida abierta se avisa y se anota: la corrida no queda limpia.
      expect(errores.lineas.join("")).toMatch(/salió, pero algo que abrió siguió vivo con su salida abierta/);
      expect(p.colgados).toEqual([f]);
      expect(vivo(nieto)).toBe(true);
      // Y la última línea, sin salto, llegó igual.
      expect(salida.lineas.join("")).toContain("una última línea sin salto");
    } finally {
      // Lo abrió la prueba: se corta por su número, que es suyo.
      if (nieto && vivo(nieto)) process.kill(nieto, "SIGKILL");
    }
  });
});
