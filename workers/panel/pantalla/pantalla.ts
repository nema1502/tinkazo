import { calculate, type Data, type Network, type Report, type WindowDays } from "./calculos";
import { download, type Cell } from "./csv";
import { end, example } from "./ejemplo";

type Language = "es" | "en";
type Metric = keyof Report["metrics"];

function node<K extends keyof HTMLElementTagNameMap>(tag: K, ...children: (Node | string)[]) {
  const el = document.createElement(tag);
  el.append(...children);
  return el;
}

function table(title: string, headings: string[], rows: Cell[][]) {
  const result = node("table", node("caption", title));
  const body = node("tbody");
  result.append(node("thead", node("tr", ...headings.map(h => node("th", h)))), body);
  for (const row of rows) body.append(node("tr", ...row.map((v, i) => node(i ? "td" : "th", String(v)))));
  return result;
}

function chart(title: string, values: (number | null)[], missing: string) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 320 100");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  const high = Math.max(...values.map(v => v ?? 0));
  let line = "";
  values.forEach((v, i) => {
    if (v === null) return;
    const x = 4 + 312 * i / (values.length - 1);
    const y = 96 - 92 * v / (high || 1);
    line += `${values[i - 1] == null ? "M" : "L"}${x} ${y}`;
    const dot = document.createElementNS(ns, "circle");
    dot.setAttribute("cx", String(x));
    dot.setAttribute("cy", String(y));
    dot.setAttribute("r", values.length > 30 ? "1.3" : "3");
    svg.append(dot);
  });
  path.setAttribute("d", line);
  svg.append(path);
  return node("figure", node("figcaption", title), svg, values.some(v => v !== null) ? `0 – ${high}` : missing);
}

export function mountDemo(root: HTMLElement, lang: Language = "es") {
  mountPanel(root, example(), end, lang, true);
}

export function mountPanel(root: HTMLElement, data: Data, until: string, lang: Language = "es", demo = false) {
  const t = (es: string, en: string) => lang === "es" ? es : en;
  const missing = t("Sin dato", "No data");
  const scopes = { mainnet: t("Oficial", "Official"), testnet: t("Prueba", "Test"), general: "General" };
  const names: Record<Metric, string> = {
    visits: t("Visitas", "Visits"), browserDays: t("Días de uso de navegadores", "Browser days"),
    connected: t("Cuentas conectadas", "Connected accounts"), registered: t("Cuentas nuevas", "New accounts"),
    paid: t("Sorteos pagados por el portero", "Sponsored draws"), chain: t("Sorteos en cadena", "On-chain draws"),
    signups: t("Inscripciones en campañas", "Campaign signups"), practice: t("Prácticas y demos terminadas", "Completed practices and demos"),
    lists: t("Listas armadas", "Lists ready"), seals: t("Sellos confirmados", "Confirmed seals"),
    draws: t("Sorteos confirmados", "Confirmed draws"), proofs: t("Comprobantes abiertos", "Proofs opened"),
    generalProofs: t("Aperturas sin referencia", "Opens without a reference"), steps: t("Cuenta oficial", "Official account"),
    legacyAccounts: t("Conexiones sin red", "Connections without network"), sealErrors: t("Fallas de sello", "Seal failures"),
    drawErrors: t("Fallas de sorteo", "Draw failures"),
  };
  const labels = new Map(Object.entries({
    abrio: t("Abrió", "Opened"), cupon: t("Canjeó cupón", "Redeemed coupon"), activada: t("Activó", "Activated"),
    protegida: t("Protegió", "Protected"), lista: t("Lista", "Ready"), prueba: t("Pasó a Prueba", "Switched to Test"),
    email: t("Correo", "Email"), google: "Google", test: scopes.testnet, freighter: "Freighter", qr: "QR",
    practice: t("Práctica", "Practice"), demo: "Demo", short: t("Enlace corto", "Short link"), long: t("Enlace largo", "Long link"),
    home: t("Portada", "Home"), aula: t("Clase", "Class"), eventos: t("Eventos", "Events"), tarjeta: t("Tarjeta", "Card"),
    ruleta: t("Ruleta", "Wheel"), proof: t("Comprobante", "Proof"), unknown: missing,
    busy: t("Ocupado", "Busy"), offline: t("Sin conexión", "Offline"),
    unconfirmed: t("Sin confirmar", "Unconfirmed"), notFound: t("No se encontró", "Not found"),
    alreadyDrawn: t("Ya se sorteó", "Already drawn"), tooFewEntries: t("Lista muy corta", "Too few entries"),
    badWinnerCount: t("Cantidad de ganadores inválida", "Invalid winner count"),
    roundTooSoon: t("Ronda muy próxima", "Round too soon"), roundTooFar: t("Ronda muy lejana", "Round too far"),
    roundNotReady: t("Ronda pendiente", "Round not ready"), invalidSignature: t("Firma inválida", "Invalid signature"),
    metaTooLong: t("Datos demasiado largos", "Metadata too long"), accountNotReady: t("Cuenta pendiente", "Account not ready"),
    noFunds: t("Sin fondos", "No funds"), userRejected: t("Rechazo de la persona", "User declined"), wallet: t("Billetera", "Wallet"),
    recoveryRequired: t("Falta configurar recuperación", "Recovery required"), deviceNotEnrolled: t("Equipo sin confirmar", "Unconfirmed device"),
    confirmation: t("Falta confirmación", "Confirmation missing"), sponsorEmpty: t("Patrocinio sin fondos", "Sponsor out of funds"),
    cosignRejected: t("Cofirma rechazada", "Co-signature declined"), cofirmaDistinta: t("Cofirma distinta", "Co-signature mismatch"),
    premioGuardado: t("Premio guardado", "Prize held"), premioSinSaber: t("Premio sin comprobar", "Prize not checked"),
    rpcDown: t("Sin acceso a la cadena", "Chain unavailable"), fondo: t("Fondo insuficiente", "Insufficient funds"),
    apagado: t("Apagado", "Disabled"), config: t("Configuración", "Configuration"),
    "cupo-cuenta": t("Cupo por cuenta", "Account limit"), "cupo-ip": t("Cupo por conexión", "Connection limit"),
    "cuenta-ajena": t("Otra cuenta", "Different account"), "no-permitida": t("No permitida", "Not allowed"),
    "fee-alta": t("Comisión alta", "High fee"), "portero-red": t("Sin acceso al portero", "Sponsor unavailable"),
  }));
  const network = node("select", new Option(scopes.mainnet, "mainnet"), new Option(scopes.testnet, "testnet"));
  const size = node("select", ...[7, 30, 90].map(n => new Option(`${n} ${t("días", "days")}`, String(n))));
  const button = node("button", t("Bajar CSV", "Download CSV"));
  button.type = "button";
  const controls = node("div", node("label", t("Red", "Network"), network), node("label", t("Período", "Period"), size), button);
  controls.className = "filters";
  const status = node("p");
  status.setAttribute("role", "status");
  const content = node("div");
  const panel = node("section", node("h1", t("Cifras", "Metrics"), demo ? t(" · Ejemplo", " · Example") : ""), controls, status, content);
  panel.className = "tz-panel";
  panel.lang = lang;
  root.replaceChildren(panel);

  function render() {
    const net = network.value as Network;
    const { current, previous, metrics, groups, funnel } = calculate(data, until, Number(size.value) as WindowDays, net);
    const scope = (k: Metric) => scopes[metrics[k].scope];
    const title = (k: Metric) => `${names[k]} · ${scope(k)}`;
    function percentNumber(value: number | null) {
      if (value === null) return missing;
      const tenths = Math.round(Math.abs(value) * 1000);
      return tenths === 0 ? 0 : Math.sign(value) * tenths / 10;
    }
    const pct = (value: number | null) => {
      const rounded = percentNumber(value);
      return typeof rounded === "number" ? (rounded / 100).toLocaleString(lang, { style: "percent", maximumFractionDigits: 1 }) : missing;
    };
    const period = (days: string[]) => `${days[0]} → ${days.at(-1)}`;
    const prior = t("Anterior", "Previous");
    const since = t("Desde", "Since");
    const change = t("Cambio", "Change");
    const count = t("Cantidad", "Count");
    const steps = t("Recorrido", "Journey");
    const ratio = t("% del paso previo", "% of prior step");
    status.textContent = `${scopes[net]} · ${period(current)} UTC · ${prior}: ${period(previous)}`.replaceAll("-", "‑");
    const rows: Cell[][] = [["UTC", t("Red", "Network"), t("Medida", "Metric"), t("Detalle", "Detail"), count, since, period(previous), `${change} (%)`, ratio]];
    function record(key: Metric, detail: string, value: Cell, day = period(current), extra: Cell[] = ["", "", ""]) {
      rows.push([day, scope(key), names[key], detail, value, metrics[key].since ?? missing, ...extra]);
    }
    button.onclick = () => download(rows, `tinkazo-${net}-${current[0]}-${until}.csv`);
    const cards = node("div");
    cards.className = "tiles";
    const summary: Metric[][] = [["visits", "browserDays"], ["connected"], ["registered"], ["paid", "chain"], ["practice"], ["signups"]];
    for (const keys of summary) {
      const card = node("article");
      for (const key of keys) {
        const m = metrics[key];
        card.append(node("h3", title(key)), node("strong", String(m.total ?? missing)),
          node("p", `${prior}: ${m.previous ?? missing} · ${change}: ${pct(m.change)}`), `${since}: ${m.since ?? missing}`);
        record(key, "Total", m.total ?? missing, period(current), [m.previous ?? missing, percentNumber(m.change), ""]);
      }
      cards.append(card);
    }
    content.replaceChildren(node("h2", t("Resumen", "Overview")), cards, node("p", t(
      "Cada pestaña cuenta una conexión. General incluye datos sin red. Sumamos navegadores distintos por día, no personas ni únicos del período. Dos equipos cuentan dos veces. Una ventana privada o el borrado de datos de Safari pueden contar otra vez. Quien pide no ser seguido no aparece.",
      "Each tab counts one connection. General covers data without a network. We add daily distinct browsers, not people or unique browsers for the period. Two devices count twice. Private windows or Safari clearing data can count again. People who opt out are not counted.")));
    const overview = t("Resumen en tabla", "Summary table");
    content.append(node("details", node("summary", overview), ...summary.flat().map(key => {
      const m = metrics[key];
      return table(title(key), [t("Período", "Period"), count], [
        [period(current), m.total ?? missing], [period(previous), m.previous ?? missing],
        [change, pct(m.change)], [since, m.since ?? missing],
      ]);
    })));
    const graphs = node("div", ...(["visits", "connected", "paid"] as const).map(k => chart(title(k), metrics[k].daily, missing)));
    graphs.className = "tiles";
    const daily = t("Por día", "Daily");
    const details = node("details", node("summary", t("Ver cifras diarias", "View daily counts")));
    const dailyKeys: Metric[] = ["visits", "browserDays", "connected", "registered", "paid", "chain", "draws"];
    for (const key of dailyKeys) {
      const label = key === "browserDays" ? t("Navegadores distintos · General", "Distinct browsers · General") : title(key);
      const dailyTable = table(label, ["UTC", count], current.map((day, i) => {
        const n = metrics[key].daily[i] ?? missing;
        record(key, daily, n, day);
        return [day, n];
      }));
      details.append(node("details", node("summary", label), dailyTable));
    }
    content.append(node("h2", `${daily} · ${period(current)}`), graphs, details, node("h2", steps),
      node("p", t("Comparamos conteos del mismo período. No seguimos personas. La proporción puede superar el 100 %.",
        "We compare counts in the same period. We do not track people. The ratio can exceed 100%.")),
      table(steps, [t("Paso", "Step"), "Total", ratio], funnel.map(({ key, count, ratio }, i) => {
        record(key, steps, count ?? missing, period(current), ["", "", i ? percentNumber(ratio) : ""]);
        return [`${title(key)} · ${since}: ${metrics[key].since ?? missing}`, count ?? missing, i ? pct(ratio) : "—"];
      })));
    const breakdown = node("div");
    breakdown.className = "tiles";
    function group(key: Metric, source: keyof typeof groups, label: string) {
      const values = groups[source];
      const items = source === "steps" ? ["abrio", "cupon", "activada", "protegida", "lista", "prueba"] : Object.keys(values ?? {});
      const entries = (items.length ? items : ["Total"]).map(item => {
        const value = values ? values[item] ?? 0 : missing;
        const name = item === "unknown" && source.endsWith("Errors") ? t("Motivo desconocido", "Unknown reason") : labels.get(item) ?? item;
        record(key, `${label}: ${name}`, value);
        return [name, value];
      });
      breakdown.append(table(`${title(key)} · ${since}: ${metrics[key].since ?? missing}`, [label, count], entries));
    }
    const origin = t("Origen", "Source"), kind = t("Tipo", "Type"), via = t("Vía", "Channel"), reason = t("Motivo", "Reason");
    if (net === "mainnet") group("steps", "steps", t("Etapa", "Stage"));
    group("connected", "accounts", kind);
    group("connected", "sources", origin);
    group("seals", "sealSources", origin);
    group("proofs", "channels", via);
    group("sealErrors", "sealErrors", reason);
    group("drawErrors", "drawErrors", reason);
    group("practice", "practice", kind);
    group("legacyAccounts", "legacyAccounts", kind);
    group("legacyAccounts", "legacySources", origin);
    group("generalProofs", "generalChannels", via);
    content.append(node("h2", t("Detalle", "Breakdown")), breakdown);
  }
  network.onchange = size.onchange = render;
  render();
}
