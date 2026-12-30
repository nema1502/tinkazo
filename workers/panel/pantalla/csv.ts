export type Cell = string | number;

export function csv(rows: Cell[][]) {
  function quote(value: Cell) {
    const unsafe = typeof value === "string" && /^[\s\p{C}]*[=+@\-＝＋＠－]/u.test(value);
    return `"${unsafe ? "'" : ""}${String(value).replaceAll('"', '""')}"`;
  }
  return rows.map(row => row.map(quote).join(",") + "\r\n").join("");
}

export function download(rows: Cell[][], filename: string) {
  const link = document.createElement("a");
  link.download = filename;
  link.href = URL.createObjectURL(new Blob(["\ufeff", csv(rows)], { type: "text/csv;charset=utf-8" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
