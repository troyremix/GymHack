import sharp from "sharp"
const mark = '<path fill="#141612" d="M22 71 39 29h11L33 71zm15 0 17-42h11L48 71zm15 0 17-42h11L63 71z"/>'
const icon =
  '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 102 100"><rect width="102" height="100" fill="#c1fa44"/>' +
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
