import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { leerVercel } from "./politica-de-guiones.mjs";
import { servirComoVercel } from "./servidor-vercel.mjs";

/** `/.well-known/security.txt` (RFC 9116): a quién avisarle de una falla, con lo mismo que dice `SECURITY.md` (#775). */
const raiz = resolve(import.meta.dirname, "../..");
const texto = readFileSync(join(raiz, "public/.well-known/security.txt"), "utf8");
const campos = texto.split("\n").filter((r) => r && !r.startsWith("#")).map((r) => [r.slice(0, r.indexOf(": ")), r.slice(r.indexOf(": ") + 2)]);
const de = (campo) => campos.filter(([c]) => c === campo).map(([, v]) => v);

it("lleva los dos caminos privados de la política, en el mismo orden, y dónde leerla", () => {
  const politica = readFileSync(join(raiz, "SECURITY.md"), "utf8");
  const contactos = de("Contact").map((c) => new URL(c));
  expect(contactos.map((c) => c.protocol)).toEqual(["https:", "mailto:"]);
  for (const c of contactos) expect(politica).toContain(c.protocol === "mailto:" ? c.pathname : c.href);
  expect(de("Policy").map((p) => new URL(p).pathname.split("/").at(-1))).toEqual(["SECURITY.md"]);
  expect(de("Preferred-Languages")).toEqual(["es, en"]);
  expect(de("Canonical").map((c) => new URL(c).pathname)).toEqual(["/.well-known/security.txt"]);
});

it("vence una sola vez y con fecha entera: la norma pide renovarlo cada año", () => {
  const [vence, ...mas] = de("Expires");
  expect(mas).toEqual([]);
  expect(new Date(vence).toISOString().replace(".000Z", "Z")).toBe(vence);
});

it("con las reglas del sitio sale como texto, y no la página de un evento ni la que no existe", async () => {
  const dist = mkdtempSync(join(tmpdir(), "tinkazo-aviso-"));
  mkdirSync(join(dist, ".well-known"));
  writeFileSync(join(dist, ".well-known/security.txt"), texto);
  const servidor = await servirComoVercel({ dist, vercel: leerVercel(join(raiz, "vercel.json")) });
  try {
    const r = await fetch(`${servidor.base}/.well-known/security.txt`);
    expect([r.status, r.headers.get("content-type"), await r.text()]).toEqual([200, "text/plain; charset=utf-8", texto]);
  } finally {
    await servidor.cerrar();
    rmSync(dist, { recursive: true, force: true });
  }
});
