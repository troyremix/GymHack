import sharp from "sharp"
import { readFile } from "node:fs/promises"

const mark = (await readFile("public/summit.svg", "utf8"))
  .replace("<svg ", '<svg x="13" y="19" width="74" height="59" ')
  .replace("#103e32", "#fff9e9")
  .replace("#ed9136", "#ffb147")
const icon =
  '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 100 100"><rect width="100" height="100" fill="#103e32"/>' +
  mark +
  "</svg>"
for (const [file, width] of [
  ["apple-touch-icon", 180],
  ["icon-192", 192],
  ["icon-512", 512],
]) {
  await sharp(Buffer.from(icon))
    .resize(width, width)
    .png()
    .toFile("public/" + file + ".png")
}
