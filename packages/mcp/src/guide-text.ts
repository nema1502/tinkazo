import { actions } from "./remote";

function example(name: string, args: object, response: object) {
  return `\n\n\`\`\`json\n${JSON.stringify({ name, arguments: args, response })}\n\`\`\``;
}

export function guideText(origin: string, lang: "es" | "en") {
  const es = lang === "es";
  const remote = actions.map(([name]) => name).join(", ");
  const connect = es ? `**El servidor remoto es una propuesta: todavía no se puede conectar.** Hoy funciona el servidor local.

La dirección prevista es ${origin}/mcp, para agregarla en tu asistente como servidor MCP por HTTP. Ahí vas a revisar los permisos y autorizar tu cuenta en el navegador, y vas a poder revocar el acceso desde tu cuenta.

Cada servidor tiene sus herramientas:

- Servidor local: search, execute y check.
- Servidor remoto, cuando exista: ${remote}, según los permisos.
- Esta ayuda, sin cuenta, en ${origin}/docs-mcp: get_connection_guide, list_capabilities y get_troubleshooting.

No mandes tu lista al chat ni a la ayuda. En el servidor local, la lista se lee desde la carpeta que elegiste. El sello de prueba es público, no pongas nombres en el título. El comprobante lleva la lista completa. Compartilo solo con quienes tengan permiso.`
    : `**The remote server is a proposal: you cannot connect to it yet.** The local server works today.

The planned address is ${origin}/mcp, to add to your assistant as an HTTP MCP server. There you will review the permissions and authorize your account in the browser, and you will be able to revoke access from your account.

Each server has its own tools:

- Local server: search, execute and check.
- Remote server, once it exists: ${remote}, depending on the permissions.
- This help, without an account, at ${origin}/docs-mcp?lang=en: get_connection_guide, list_capabilities and get_troubleshooting.

Don't send your list to the chat or help service. The local server reads the list from your chosen folder. The test seal is public, so keep names out of the title. The receipt includes the entire list. Share it only with authorized people.`;

  const first = es ? `## Antes de actuar

1. Leé esta guía y consultá tools/list. Usá solo las herramientas que aparezcan ahí. Para “quiero ver un sorteo” preguntá si ya tiene enlace o número. No crees otro sorteo.
2. Para uno nuevo, buscá las operaciones con search en el servidor local. Los juegos se consultan con list_games y recommend_games, si el servicio las ofrece. Si no están, no prometas elegir juego. Pedí permiso antes de leer la lista y revisá cantidades y avisos antes de pedir confirmación explícita del sorteo. Autorizar la cuenta no confirma el sello.
3. Solo después de confirmar usá execute para sellar una vez. Si recibís draw-waiting, retomá el mismo número con tinkazo.resume y draw().
4. Si el servicio ofrece un enlace y la persona puede recibirlo, entregalo tal cual, sin revelar quién ganó. Si no, indicá dónde abrir el comprobante local. No inventes enlaces.`
    : `## Before acting

1. Read this guide and call tools/list. Use only the tools listed there. For "I want to watch a draw" ask if they have a link or number. Don't start another draw.
2. For a new draw, look up the operations with search on the local server. Games are looked up with list_games and recommend_games, if the service offers them. If they are not there, do not promise a choice of game. Ask permission before reading the list and review counts and notes before asking for explicit confirmation of the draw. Account access does not confirm the seal.
3. Only after confirmation use execute to seal once. On draw-waiting, resume the same number with tinkazo.resume and draw().
4. If the service returns a link and the recipient is authorized, pass it on unchanged, without revealing who won. Otherwise explain where to open the local receipt. Never invent links.`;

  const planned = es ? `## Ejemplo previsto, todavía no disponible por chat

“Quiero sortear una taza”. Elegís un juego del catálogo que te muestra el asistente. Autorizás la lectura de tu archivo y revisás el resumen: 20 participantes, un premio y sin suplentes. Confirmás esos datos y el juego. Guardás el número mientras llega el resultado. Cuando recibís el enlace en el chat, lo abrís para ver el sorteo. El juego muestra el resultado, no lo decide.`
    : `## Planned example, not yet available in chat

"I want to draw a winner for a mug." Pick a game from the catalog the assistant shows you. Allow it to read your file and review the summary: 20 participants, one prize and no alternates. Confirm those details and the game. Keep the draw number while you wait. When the link arrives in chat, open it to watch the draw. The game shows the result, it doesn't decide it.`;

  const capabilities = [
    es ? `## Herramientas locales disponibles

En tools/call enviá solo name y arguments. El campo response muestra parte del JSON que vuelve como texto.`
      : `## Available local tools

Send only name and arguments in tools/call. The response field shows part of the JSON returned as text.`,
    (es ? `### Consultar: search

query: texto de hasta 200 caracteres. Lee el catálogo sin permisos especiales ni cambios. Revisá la firma antes de usar execute.`
      : `### Explore: search

query: up to 200 characters. Reads the catalog without special permissions or changes. Review the signature before using execute.`)
      + example("search", { query: "xlsx" }, { cards: [{ name: "tinkazo.list" }] }),
    (es ? `### Preparar o sortear: execute

code: JavaScript de 1 a 20 000 caracteres. Según el programa puede leer la carpeta autorizada, guardar archivos o sellar en la red de prueba. El ejemplo solo calcula. Revisá notes antes de seguir.`
      : `### Prepare or run a draw: execute

code: 1 to 20,000 characters of JavaScript. Depending on the program it can read the authorized folder, save files or seal on the test network. This example only does arithmetic. Review notes before continuing.`)
      + example("execute", { code: "return 2 + 2" }, { ok: true, value: 4 }),
    (es ? `### Comprobar: check

draw: número o archivo del comprobante como texto de 1 a 200 000 caracteres. network es opcional (testnet o mainnet). Solo lee la carpeta autorizada y la red, sin permiso de firma. Explicá también doesNotProve. Ejemplo en una red de prueba vacía:`
      : `### Verify: check

draw: number or receipt file as text of 1 to 200,000 characters. network is optional (testnet or mainnet). Only reads the authorized folder and network, no signing permission needed. Explain doesNotProve too. Example on an empty test network:`)
      + example("check", { draw: "12", network: "testnet" }, { holds: false, status: "not-found" }),
  ].join("\n\n");

  const trouble = es ? `## Si algo no sale

- draw-waiting: la espera puede llevar un minuto. Retomá el número, no vuelvas a sellar.
- needs-approval: frená y pedí la aprobación de la persona antes de repetir.
- not-found: revisá el número y la red. Si falta una herramienta, comprobá si estás en la ayuda en vez del servidor local.`
    : `## Troubleshooting

- draw-waiting: it can take a minute. Resume by number, don't seal again.
- needs-approval: stop and ask for approval before repeating.
- not-found: check the number and network. Missing a tool? Check whether you connected to help instead of the local server.`;

  const tools = {
    get_connection_guide: { description: es ? "Conectar y dar el primer paso" : "Connect and get started", text: `${connect}\n\n${first}` },
    list_capabilities: { description: es ? "Consultar herramientas locales" : "Explore local tools", text: capabilities },
    get_troubleshooting: { description: es ? "Resolver problemas" : "Resolve problems", text: trouble },
  };
  const help = es ? `## Ayuda pública

Sin cuenta, sin cambios y sin argumentos ({}). Cada llamada devuelve texto.`
    : `## Public help

No account, changes or arguments ({}). Each call returns text.`;
  const next = {
    get_connection_guide: es ? "Seguí con list_capabilities." : "Continue with list_capabilities.",
    list_capabilities: es ? "Contrastá con tools/list en el servidor local." : "Compare with tools/list on the local server.",
    get_troubleshooting: es ? "Revisá el código antes de reintentar." : "Check the code before retrying.",
  };
  const samples = (Object.keys(tools) as (keyof typeof tools)[]).map(name => {
    const tool = tools[name];
    return `- **${name}**: ${tool.description}. ${next[name]}`;
  });
  const language = es ? `[English](${origin}/docs?lang=en)` : `[Español](${origin}/docs)`;
  return { tools, markdown: [tools.get_connection_guide.text, planned, capabilities, trouble, help, samples.join("\n"), language].join("\n\n") };
}
