package expo.modules.owereceipts

import android.content.Intent
import android.os.SystemClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicReference

// One short-lived, single-use handoff. Never write the image or text to storage.
internal object ReceiptInbox {
  private val pending = AtomicReference<Pair<Long, Map<String, String>>?>()

  fun offer(text: String, shared: Boolean) {
    val source = if (shared) "SHARED_RECEIPT" else "SCREENSHOT"
    pending.set(SystemClock.elapsedRealtime() to mapOf("text" to text.take(12000), "source" to source))
  }

  fun take(): Map<String, String>? {
    val (time, result) = pending.getAndSet(null) ?: return null
    return result.takeIf { SystemClock.elapsedRealtime() - time < 300000 }
  }
}

class OweReceiptsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OweReceipts")
    Function("take") { ReceiptInbox.take() }
    AsyncFunction("pick") {
      val activity = requireNotNull(appContext.currentActivity)
      activity.startActivity(Intent(activity, ReceiptActivity::class.java).setAction(Intent.ACTION_PICK))
    }
  }
}
