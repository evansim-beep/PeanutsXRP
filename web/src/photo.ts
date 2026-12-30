// Gets a phone photo ready to send. The result is a smaller JPEG with no hidden details in it.
const LONGEST_SIDE = 1600; // big enough to read a shipping label

/**
 * Phone photos can be too big for our server, or in a format it doesn't accept (HEIC).
 * They can also carry the GPS location where they were taken. Redrawing the picture fixes all three.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw new Error("We couldn't open that photo. Please choose a JPEG or PNG.");
  }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const paper = canvas.getContext("2d")!;
  paper.fillStyle = "#fff"; // JPEG has no see-through parts, so give those a white background
  paper.fillRect(0, 0, canvas.width, canvas.height);
  paper.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("We couldn't read that photo. Please try another."))), "image/jpeg", 0.85);
  });
}
