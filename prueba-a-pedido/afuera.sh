#!/bin/sh
pnpm exec tsc -p packages/check
sh .tmp-agente/distribucion.sh
