import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: [".tmp-agente/fotos2.spec.ts"], testTimeout: 540_000, hookTimeout: 60_000, alias: { "cloudflare:workers": resolve(process.cwd(), "workers/enlaces/src/objeto-falso.ts") } } });
