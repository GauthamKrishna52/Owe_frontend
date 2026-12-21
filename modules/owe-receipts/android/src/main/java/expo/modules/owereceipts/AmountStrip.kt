package expo.modules.owereceipts

import android.graphics.Bitmap
import android.graphics.Color
import kotlin.math.abs

// Google Pay places its largest text between the masked phone and Pay again.
// Locate that row by contrast so a missing OCR box or dark theme still works.
internal fun amountStrip(bitmap: Bitmap, buttonTop: Int): Bitmap? {
  val w = bitmap.width
  val bottom = buttonTop - w / 14
  val top = maxOf(0, bottom - w / 3)
  if (w < 240 || bottom > bitmap.height || bottom <= top) return null
  val pixels = IntArray(w * (bottom - top))
  bitmap.getPixels(pixels, 0, w, 0, top, w, bottom - top)
  fun ink(x: Int, y: Int): Boolean {
    val row = y * w
    return abs(Color.green(pixels[row + x]) - Color.green(pixels[row + w / 30])) > 85
  }
  val rows = mutableListOf<IntRange>()
  var start = -1
  for (y in 0 until bottom - top) {
    val occupied = (w / 20 until w - w / 20 step 2).any { ink(it, y) }
    if (occupied && start < 0) start = y
    if (!occupied && start >= 0) {
      if (start > 0 && y - start in w / 16..w / 5) rows.add(start until y)
      start = -1
    }
  }
  val band = rows.singleOrNull() ?: return null
  val height = band.last - band.first + 1
  val columns = (w / 20 until w - w / 20).filter { x -> band.any { ink(x, it) } }
  if (columns.isEmpty() || columns.first() > w / 2 || columns.last() < w / 2) return null

  // Only separate the smaller, vertically inset currency glyph. A full-height
  // leading digit must never be stripped just because it looks like a seven.
  val left = columns.first()
  val gap = columns.zipWithNext().firstOrNull { (a, b) -> b - a > 1 } ?: return null
  val prefix = band.filter { y -> (left..gap.first).any { ink(it, y) } }
  if (prefix.isEmpty() || prefix.size !in height / 2..height * 4 / 5 ||
      prefix.first() <= band.first + height / 12 || prefix.last() >= band.last - height / 12 ||
      gap.first - left !in height / 4..height * 3 / 4) return null
  val pad = height / 5
  val width = columns.last() - gap.second + 1 + pad * 2
  val output = IntArray(width * (height + pad * 2)) { Color.WHITE }
  for (y in band) for (x in gap.second..columns.last()) {
    if (ink(x, y)) output[(y - band.first + pad) * width + x - gap.second + pad] = Color.BLACK
  }
  return Bitmap.createBitmap(output, width, height + pad * 2, Bitmap.Config.ARGB_8888)
}
