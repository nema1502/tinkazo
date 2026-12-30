import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { cabecerasDe, leerVercel } from "./politica-de-guiones.mjs";
import { siteHeaderProblems } from "./cabeceras-sitio.mjs";

const permissions = [
  "camera=(self)", "clipboard-read=(self)", "clipboard-write=(self)", "web-share=(self)", "fullscreen=(self)",
  "publickey-credentials-create=(self)", "publickey-credentials-get=(self)", "screen-wake-lock=(self)",
  "microphone=()", "geolocation=()", "payment=()", "usb=()",
];

function fixture() {
  return {
    headers: [
      { source: "/(.*)", headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: permissions.join(", ") },
      ] },
      { source: "/assets/(.*)", headers: [{ key: "Cache-Control", value: "immutable" }] },
      { source: "/c/(.*)", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
    ],
    rewrites: [{ source: "/c/:id", destination: "/participar.html" }],
  };
}

describe("Cabeceras comunes del sitio", () => {
  it("vercel.json aplica las tres cabeceras aprobadas sin excepciones", () => {
    const config = leerVercel(fileURLToPath(new URL("../../vercel.json", import.meta.url)));
    expect(siteHeaderProblems(config)).toEqual([]);
    for (const path of ["/", "/verificar.html", "/assets/a.js", "/c/ejemplo"]) {
      expect(cabecerasDe(config, path)).toEqual(expect.arrayContaining(fixture().headers[0].headers.map((h) => expect.objectContaining(h))));
    }
  });

  it("se suman a las de cada ruta antes de las reescrituras", () => {
    const config = fixture();
    const common = config.headers[0].headers;
    common[0].key = "x-content-type-options";
    common[2].value = [...permissions].reverse().join(",");
    expect(siteHeaderProblems(config)).toEqual([]);
    for (const path of ["/", "/verificar.html", "/assets/a.js", "/c/ejemplo", "/participar.html"]) {
      expect(cabecerasDe(config, path)).toEqual(expect.arrayContaining(common.map((h) => expect.objectContaining(h))));
    }
  });

  it.each([
    { source: "/(.+)" }, { source: "/((?!futura/).*)" },
    { has: [{ type: "header", key: "x-test" }] }, { missing: [{ type: "cookie", key: "test" }] },
  ])("no alcanza una regla parcial: %j", (restriction) => {
    const config = fixture();
    Object.assign(config.headers[0], restriction);
    expect(siteHeaderProblems(config).join("\n")).toContain("/(.*)");
  });

  it("necesitan su propia regla, sin mezclar con la caché", () => {
    const config = fixture();
    config.headers[0].headers.push(...config.headers[1].headers);
    expect(siteHeaderProblems(config).join("\n")).toContain("Cache-Control");
  });

  it("no reparte las cabeceras entre reglas universales distintas", () => {
    const config = fixture();
    config.headers.push({ source: "/(.*)", headers: config.headers[0].headers.splice(1) });
    expect(siteHeaderProblems(config).join("\n")).toContain("misma regla");
  });

  it("detecta la ausencia de reglas", () => {
    expect(siteHeaderProblems({}).length).toBeGreaterThan(0);
  });

  it.each(fixture().headers[0].headers)("detecta si falta $key o se repite", ({ key }) => {
    const config = fixture();
    const headers = config.headers[0].headers;
    const removed = headers.splice(headers.findIndex((h) => h.key === key), 1)[0];
    expect(siteHeaderProblems(config).join("\n")).toContain(key);
    headers.push(removed, { ...removed, key: key.toLowerCase() });
    expect(siteHeaderProblems(config).join("\n")).toContain(key);
  });

  it.each(["/assets/(.*)", "/c/:id", "/participar.html", "/ruta-no-enumerada"])("rechaza excepciones en %s", (source) => {
    const config = fixture();
    config.headers.push({ source, headers: [{ key: "referrer-policy", value: "unsafe-url" }] });
    expect(siteHeaderProblems(config).join("\n")).toContain(source);
  });

  it.each(["nosniff, nosniff", "", null])("no acepta nosniff inválido: %j", (value) => {
    const config = fixture();
    config.headers[0].headers[0].value = value;
    expect(siteHeaderProblems(config).join("\n")).toContain("X-Content-Type-Options");
  });

  it("no permite otra política de referencia", () => {
    const config = fixture();
    config.headers[0].headers[1].value = "origin";
    expect(siteHeaderProblems(config).join("\n")).toContain("Referrer-Policy");
  });

  it.each(permissions)("exige %s", (directive) => {
    const config = fixture();
    config.headers[0].headers[2].value = permissions.filter((p) => p !== directive).join(", ");
    expect(siteHeaderProblems(config).join("\n")).toContain(directive);
  });

  it.each(["camera=(self)", "camera=*", "usb=(self)", "payment=()", "otra=(self)", "", "\nusb=()"])(
    "rechaza directivas duplicadas, mal formadas o no previstas: %j", (extra) => {
      const config = fixture();
      config.headers[0].headers[2].value += `, ${extra}`;
      expect(siteHeaderProblems(config).join("\n")).toContain("Permissions-Policy");
    },
  );
});
