import { maxImageBytes } from "./model"

// Decoding and drawing to a clean canvas discards EXIF, GPS and camera metadata.
export async function compressPhoto(file: File): Promise<Blob> {
  if (!/^image\//i.test(file.type) && !/(heic|heif|png|jpg|jpeg|webp)$/i.test(file.name))
    throw new Error("请选择手机相册中的照片")
  if (/svg/i.test(file.type)) throw new Error("不支持矢量图，请选择相机照片")
  const source = URL.createObjectURL(file)
  const image = new Image()
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error("手机无法解码这张图片，请换用 JPEG 或 PNG 照片"))
      image.src = source
    })
    const canvas = document.createElement("canvas")
    try {
      const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight))
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const paint = canvas.getContext("2d")
      if (!paint) throw new Error("无法处理这张照片，请重试")
      paint.fillStyle = "#fff"
      paint.fillRect(0, 0, canvas.width, canvas.height)
      paint.drawImage(image, 0, 0, canvas.width, canvas.height)
      const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88))
      if (!jpeg || jpeg.size > maxImageBytes) throw new Error("照片转换失败，请选择较小的 JPEG 照片")
      return jpeg
    } finally {
      canvas.width = 1
      canvas.height = 1
    }
  } finally {
    URL.revokeObjectURL(source)
  }
}
