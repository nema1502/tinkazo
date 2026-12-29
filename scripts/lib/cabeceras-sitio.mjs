/** Control de datos para #844. No lee vercel.json ni se ejecuta al importar el módulo. */
const universal = "/(.*)";
const expected = new Map([
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Permissions-Policy", null],
]);

const names = new Map([...expected.keys()].map((name) => [name.toLowerCase(), name]));

// La cámara del escáner no pide audio. El sonido del show usa AudioContext y
// despierta.ts mantiene la pantalla encendida mientras se muestra el sorteo.
const selfOnly = [
  "camera", "clipboard-read", "clipboard-write", "web-share", "fullscreen",
  "publickey-credentials-create", "publickey-credentials-get", "screen-wake-lock", "autoplay",
];
const denied = [
  "microphone", "geolocation", "payment", "usb", "serial", "hid", "bluetooth", "midi",
  "accelerometer", "gyroscope", "magnetometer", "display-capture", "xr-spatial-tracking",
];

// Lista cerrada: el orden no importa, pero cada directiva debe figurar una
// sola vez y con su valor exacto. No es un analizador general de la cabecera.
function permissionProblems(value) {
  if (typeof value !== "string" || /[^ -~]/.test(value)) return ["Permissions-Policy: valor inválido"];
  const pending = new Set([
    ...selfOnly.map((name) => `${name}=(self)`),
    ...denied.map((name) => `${name}=()`),
  ]);
  const problems = [];
  for (const part of value.split(",")) {
    const directive = part.trim();
    if (!pending.delete(directive)) problems.push(`Permissions-Policy: directiva inesperada o repetida: "${directive}"`);
  }
  for (const directive of pending) problems.push(`Permissions-Policy: falta ${directive}`);
  return problems;
}

/**
 * Recibe la configuración ya leída y devuelve los motivos para frenar el armado.
 * Exigir una única regla incondicional con las tres cabeceras y prohibirlas en
 * cualquier otra regla cubre incluso rutas futuras, sin enumerar archivos ni
 * confundir la ruta pedida con el destino de una reescritura.
 */
export function siteHeaderProblems(config) {
  if (!Array.isArray(config?.headers)) return [`Falta la regla de cabeceras ${universal}`];
  const problems = [];
  const found = new Set();
  let commonRule;
  for (const rule of config.headers) {
    if (!Array.isArray(rule?.headers)) {
      problems.push("Regla de cabeceras inválida");
      continue;
    }
    for (const header of rule.headers) {
      const key = header?.key;
      if (typeof key !== "string" || !key || key !== key.trim()) {
        problems.push(`${rule.source}: nombre de cabecera inválido`);
        continue;
      }
      const name = names.get(key.toLowerCase());
      if (!name) continue;
      if (rule.source !== universal || "has" in rule || "missing" in rule) {
        problems.push(`${rule.source}: ${name} solo va en ${universal} sin condiciones`);
        continue;
      }
      commonRule ??= rule;
      if (commonRule !== rule) problems.push(`${name} debe ir en la misma regla ${universal} que las otras dos`);
      if (found.has(name)) problems.push(`${universal}: ${name} repetida`);
      found.add(name);
      if (name === "Permissions-Policy") problems.push(...permissionProblems(header.value));
      else if (header.value !== expected.get(name)) problems.push(`${name}: se esperaba ${expected.get(name)}`);
    }
  }
  for (const name of expected.keys()) {
    if (!found.has(name)) problems.push(`${universal}: falta ${name}`);
  }
  for (const header of commonRule?.headers ?? []) {
    if (typeof header?.key === "string" && !names.has(header.key.toLowerCase())) {
      problems.push(`${header?.key} no va en la regla independiente ${universal}`);
    }
  }
  return problems;
}
