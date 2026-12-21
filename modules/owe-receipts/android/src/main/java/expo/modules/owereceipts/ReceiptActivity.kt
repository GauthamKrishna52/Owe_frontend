package expo.modules.owereceipts

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.widget.TextView
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.util.concurrent.Executors

class ReceiptActivity : Activity() {
  private val worker = Executors.newSingleThreadExecutor()
  private val shared get() = intent.action == Intent.ACTION_SEND
  private var image: Uri? = null

  @Suppress("DEPRECATION")
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    setContentView(TextView(this).apply {
      text = "Reading payment on this device…"
      textSize = 18f
      gravity = Gravity.CENTER
      setBackgroundColor(Color.rgb(245, 246, 242))
      setTextColor(Color.rgb(8, 116, 72))
    })
    val restored = state?.getString("image")
    when {
      restored != null -> scan(Uri.parse(restored))
      shared && intent.type?.startsWith("image/") == true -> {
        val uri = runCatching { intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM) }.getOrNull()
        scan(uri ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri)
      }
      intent.action == Intent.ACTION_PICK -> if (state == null) {
        val picker = Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE)
        runCatching { startActivityForResult(picker, 1) }.onFailure { deliver("") }
      }
      else -> finish()
    }
  }

  override fun onSaveInstanceState(outState: Bundle) {
    outState.putString("image", image?.toString())
    super.onSaveInstanceState(outState)
  }

  @Deprecated("Platform picker callback")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode == 1 && resultCode == RESULT_OK) scan(data?.data) else finish()
  }

  private fun scan(uri: Uri?) {
    if (uri == null || uri.scheme != "content" || uri.authority?.startsWith(packageName) == true) {
      deliver("")
      return
    }
    image = uri
    worker.execute {
      try {
        val bitmap = if (Build.VERSION.SDK_INT >= 28) {
          ImageDecoder.decodeBitmap(ImageDecoder.createSource(contentResolver, uri)) { decoder, info, _ ->
            val edge = maxOf(info.size.width, info.size.height)
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            decoder.setTargetSampleSize(1 + (edge - 1) / 3200)
          }
        } else {
          val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
          contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
          opts.inJustDecodeBounds = false
          opts.inSampleSize = 1
          while (maxOf(opts.outWidth, opts.outHeight) / opts.inSampleSize > 3200) opts.inSampleSize *= 2
          requireNotNull(contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) })
        }
        val reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        val output = try {
          // This worker is off the UI thread. Preserve visual order across ML Kit blocks.
          val result = Tasks.await(reader.process(InputImage.fromBitmap(bitmap, 0)))
          val lines = result.textBlocks.flatMap { it.lines }.sortedBy { it.boundingBox?.centerY() }
          val full = lines.joinToString("\n") { it.text }
          val button = lines.firstOrNull { it.text.trim().equals("Pay again", ignoreCase = true) }
          val top = button?.boundingBox?.top
          if (top == null || !full.contains("To ", ignoreCase = true) || full.contains('₹')) full
          else runCatching {
            val crop = amountStrip(bitmap, top) ?: return@runCatching full
            val digits = Tasks.await(reader.process(InputImage.fromBitmap(crop, 0))).text
              .replace(" ", "").replace('O', '0').replace('o', '0')
            if (digits.matches(Regex("[0-9][0-9,]{0,8}([.][0-9]{1,2})?"))) "₹$digits\n$full" else full
          }.getOrDefault(full)
        } finally {
          reader.close()
        }
        runOnUiThread { deliver(output) }
      } catch (_: Exception) {
        runOnUiThread { deliver("") }
      }
    }
  }

  private fun deliver(text: String) {
    if (isFinishing || isDestroyed) return
    ReceiptInbox.offer(text, shared)
    if (shared) packageManager.getLaunchIntentForPackage(packageName)?.let {
      startActivity(it.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
    }
    finish()
  }

  override fun onDestroy() {
    worker.shutdownNow()
    super.onDestroy()
  }
}
