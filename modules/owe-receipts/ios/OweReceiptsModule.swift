import ExpoModulesCore
import PhotosUI
import Vision

public class OweReceiptsModule: Module {
  private var delegate: ReceiptPicker?

  public func definition() -> ModuleDefinition {
    Name("OweReceipts")
    AsyncFunction("pick") { (promise: Promise) in
      guard let controller = self.appContext?.utilities?.currentViewController(), self.delegate == nil else {
        promise.reject("ERR_PICKER", "Photo picker unavailable")
        return
      }
      var config = PHPickerConfiguration()
      config.filter = .images
      config.selectionLimit = 1
      let picker = PHPickerViewController(configuration: config)
      self.delegate = ReceiptPicker { [weak self] text in
        self?.delegate = nil
        promise.resolve(text)
      }
      picker.delegate = self.delegate
      controller.present(picker, animated: true)
    }.runOnQueue(.main)
  }
}

private final class ReceiptPicker: NSObject, PHPickerViewControllerDelegate {
  let finish: (String?) -> Void
  init(_ finish: @escaping (String?) -> Void) { self.finish = finish }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true) {
      guard let provider = results.first?.itemProvider else { self.finish(nil); return }
      provider.loadDataRepresentation(forTypeIdentifier: "public.image") { data, _ in
        var text = ""
        if let data {
          let request = VNRecognizeTextRequest()
          request.recognitionLevel = .accurate
          request.usesLanguageCorrection = false
          try? VNImageRequestHandler(data: data, options: [:]).perform([request])
          text = request.results?.compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n") ?? ""
        }
        let result = String(text.prefix(12000))
        DispatchQueue.main.async { self.finish(result) }
      }
    }
  }
}
