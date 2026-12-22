b=0
for i in 1 2 3 4 5 6 7 8 9 10; do
  if pnpm exec vitest run "$@" > salida-diez.txt 2>&1; then b=$((b+1)); else grep -E " × |Error" salida-diez.txt | head -20; fi
done
echo "DIEZ $b de 10: $*"
