export interface Compressed { dataUrl: string; before: number; after: number }

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

export const formatBytes = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Shrinks a photo in the browser before it is stored: longest side up to maxSide,
 * WebP quality (then size) stepped down until the file fits targetBytes.
 */
export async function compressImage(file: File, maxSide = 800, targetBytes = 80 * 1024): Promise<Compressed> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > 20 * 1048576) throw new Error("Image is over 20 MB.");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("This image format cannot be read. Use JPG, PNG or WebP.");
  });
  let side = Math.min(maxSide, Math.max(bitmap.width, bitmap.height));
  let quality = 0.82;
  const canvas = document.createElement("canvas");
  for (let attempt = 0; ; attempt++) {
    const scale = side / Math.max(bitmap.width, bitmap.height);
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", quality));
    if (!blob) throw new Error("Could not process the image.");
    if (blob.size <= targetBytes || attempt >= 10) {
      bitmap.close();
      return { dataUrl: await toDataUrl(blob), before: file.size, after: blob.size };
    }
    if (quality > 0.5) quality -= 0.12;
    else side = Math.round(side * 0.8);
  }
}
