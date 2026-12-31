import SwiftUI
import Capacitor

/// The app's bridge controller. It registers the local plugins: jailbreak and
/// debugger checks, and the native Live Activity bridge used by Follow Live.
class AppBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(SecurityChecksPlugin())
        bridge?.registerPluginInstance(LiveActivityPlugin())
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        AppBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
