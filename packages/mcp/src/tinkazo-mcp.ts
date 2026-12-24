import { main } from "./cli";

main(process.argv.slice(2)).then(
  (code) => {
    if (code !== undefined) process.exitCode = code;
  },
  (e: unknown) => {
    process.stderr.write(`tinkazo-mcp: ${e instanceof Error ? e.message : "it could not start"}\n`);
    process.exitCode = 1;
  },
);
