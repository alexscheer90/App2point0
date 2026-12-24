import Foundation
import UIKit
import Capacitor

/**
 * Basic device checks for the iPhone and iPad app.
 *
 * The plugin reports signs of a jailbreak and an attached debugger to the web
 * app at launch. The web app sends a flag to the server when a check fails.
 * The checks are hints, not proof: a determined person can bypass them.
 */
@objc(SecurityChecksPlugin)
public class SecurityChecksPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SecurityChecksPlugin"
    public let jsName = "SecurityChecks"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "check", returnType: CAPPluginReturnPromise)
    ]

    @objc func check(_ call: CAPPluginCall) {
        var reasons: [String] = []
        let jailbroken = hasJailbreakSigns(&reasons)
        let debuggerAttached = isDebuggerAttached()
        if debuggerAttached {
            reasons.append("debugger-attached")
        }

        call.resolve([
            "jailbreak": jailbroken,
            "root": false,
            "debugger": debuggerAttached,
            "debugBuild": isDebugBuild(),
            "reasons": reasons
        ])
    }

    /// Debug builds are reported apart from release builds on the server.
    private func isDebugBuild() -> Bool {
        #if DEBUG
        return true
        #else
        return false
        #endif
    }

    private func hasJailbreakSigns(_ reasons: inout [String]) -> Bool {
        #if targetEnvironment(simulator)
        // The simulator runs on a Mac, where files such as /bin/bash exist.
        return false
        #else
        let paths = [
            "/Applications/Cydia.app",
            "/Applications/Sileo.app",
            "/Applications/Zebra.app",
            "/Library/MobileSubstrate/MobileSubstrate.dylib",
            "/usr/sbin/sshd",
            "/usr/bin/ssh",
            "/etc/apt",
            "/private/var/lib/cydia",
            "/var/lib/dpkg/status",
            "/bin/bash"
        ]
        for path in paths where FileManager.default.fileExists(atPath: path) {
            reasons.append("jailbreak-path:\(path)")
            return true
        }

        // A jailbroken phone can open an app store for jailbreak apps.
        // Capacitor runs plugin methods on a background queue, and canOpenURL
        // is a UIKit call, so it must run on the main thread.
        let schemes = ["cydia://", "sileo://", "zbra://", "undecimus://"]
        for scheme in schemes {
            if let url = URL(string: scheme), canOpenOnMainThread(url) {
                reasons.append("jailbreak-url:\(scheme)")
                return true
            }
        }

        // A stock app can write only inside its own sandbox.
        let probe = "/private/jailbreak-check.txt"
        do {
            try "check".write(toFile: probe, atomically: true, encoding: .utf8)
            try? FileManager.default.removeItem(atPath: probe)
            reasons.append("jailbreak-write-outside-sandbox")
            return true
        } catch {
            // Expected on a phone that is not jailbroken.
        }
        return false
        #endif
    }

    private func canOpenOnMainThread(_ url: URL) -> Bool {
        if Thread.isMainThread {
            return UIApplication.shared.canOpenURL(url)
        }
        return DispatchQueue.main.sync {
            UIApplication.shared.canOpenURL(url)
        }
    }

    private func isDebuggerAttached() -> Bool {
        var info = kinfo_proc()
        var size = MemoryLayout<kinfo_proc>.stride
        var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
        let result = sysctl(&mib, UInt32(mib.count), &info, &size, nil, 0)
        return result == 0 && (info.kp_proc.p_flag & P_TRACED) != 0
    }
}
