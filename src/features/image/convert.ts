export interface Converted {
  blob: Blob;
  extension: "webp" | "jpg";
}

export const convertImage = async (file: Blob, maxWidth: number): Promise<Converted> => {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxWidth / bitmap.width);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const webp = await canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
  if (webp.type === "image/webp") return { blob: webp, extension: "webp" };
  const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  return { blob: jpeg, extension: "jpg" };
};

export const imageName = (original: string, extension: string, taken: Set<string>): string => {
  const stem =
    original
      .replace(/\.[^.]*$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 40)
      .replace(/^-+|-+$/g, "") || "image";
  let name = `${stem}.${extension}`;
  for (let count = 2; taken.has(name); count += 1) name = `${stem}-${count}.${extension}`;
  return name;
};
