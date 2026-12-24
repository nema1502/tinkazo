process.argv.splice(2, 99, "luma", "whatsapp", "amigo-secreto", "index", "--out", ".tmp-agente/fotos-blog");
await import("../scripts/fotos-del-blog.mjs");
