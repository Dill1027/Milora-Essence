import sharp from "sharp";
import { fail } from "./core.js";
export async function upload(data) {
  const match = /^data:image\/(jpeg|png);base64,([\w+/=]+)$/.exec(data);
  if (!match) return fail("Use JPG or PNG under 2 MB");
  const bytes = Buffer.from(match[2], "base64");
  if (
    bytes.length > 2097152 ||
    !bytes
      .subarray(0, match[1] === "png" ? 8 : 3)
      .equals(
        Buffer.from(match[1] === "png" ? "89504e470d0a1a0a" : "ffd8ff", "hex"),
      )
  )
    fail("Invalid image");
  return {
    bytes: await sharp(bytes, { limitInputPixels: 16000000 })
      .rotate()
      .resize({
        width: 2400,
        height: 2400,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg()
      .toBuffer(),
    type: "image/jpeg",
  };
}
