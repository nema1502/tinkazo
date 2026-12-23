# Auditores de la carrera que no abren navegador.
node scripts/audit-delatores.mjs race --semillas 1500 > .tmp-agente/aud-delatores.txt 2>&1; echo "delatores $?"; tail -12 .tmp-agente/aud-delatores.txt
node scripts/audit-solidos.mjs > .tmp-agente/aud-solidos.txt 2>&1; echo "solidos $?"; grep -a "✗\|APROBADO\|RECHAZADO" .tmp-agente/aud-solidos.txt
