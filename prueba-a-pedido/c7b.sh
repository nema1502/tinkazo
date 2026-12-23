pnpm typecheck 2>&1 | grep -E "error TS|TS[0-9]+"
pnpm exec vitest run 2>&1 | grep -E "^ FAIL|Tests |Test Files|bytes comp|AssertionError"
