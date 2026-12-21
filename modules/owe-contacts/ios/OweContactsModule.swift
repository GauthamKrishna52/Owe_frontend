import Contacts
import ExpoModulesCore

public class OweContactsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OweContacts")
    AsyncFunction("permission") { (request: Bool) async throws -> String in
      if request && CNContactStore.authorizationStatus(for: .contacts) == .notDetermined {
        _ = try await CNContactStore().requestAccess(for: .contacts)
      }
      let status = CNContactStore.authorizationStatus(for: .contacts)
      if #available(iOS 18.0, *), status == .limited { return "limited" }
      return status == .authorized ? "granted" : "blocked"
    }
    AsyncFunction("read") { () throws -> [[String: String]] in
      let keys: [CNKeyDescriptor] = [
        CNContactFormatter.descriptorForRequiredKeys(for: .fullName),
        CNContactPhoneNumbersKey as CNKeyDescriptor
      ]
      var rows = [[String: String]]()
      try CNContactStore().enumerateContacts(with: CNContactFetchRequest(keysToFetch: keys)) { contact, _ in
        let name = CNContactFormatter.string(from: contact, style: .fullName) ?? ""
        for phone in contact.phoneNumbers {
          rows.append(["name": name, "number": phone.value.stringValue])
        }
      }
      return rows
    }
  }
}
