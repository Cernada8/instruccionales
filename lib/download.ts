export const fileName = (title: string, ext: string) => `${title.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 80) || "esquema"}.${ext}`;
export function download(name: string, data: BlobPart, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
