package expo.modules.owecontacts

import android.provider.ContactsContract.CommonDataKinds.Phone
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class OweContactsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OweContacts")
    AsyncFunction("read") {
      val resolver = requireNotNull(appContext.reactContext).contentResolver
      val rows = mutableListOf<Map<String, String>>()
      val fields = arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER)
      requireNotNull(resolver.query(Phone.CONTENT_URI, fields, null, null, null)).use { cursor ->
        while (cursor.moveToNext()) {
          val number = cursor.getString(1) ?: continue
          rows.add(mapOf("name" to cursor.getString(0).orEmpty(), "number" to number))
        }
      }
      rows
    }
  }
}
