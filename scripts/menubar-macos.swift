// Barra de menú de Deck KNJ en macOS (v0.20.0), app mínima AppKit.
// Compilar: scripts/build-macos-menubar.sh (requiere Xcode CLT: swiftc).
// El agente corre aparte (LaunchAgent); esto solo abre editor/panel,
// reinicia el agente y sale. Sin firma: Gatekeeper puede pedir
// clic derecho → Abrir la primera vez.
import AppKit
import Foundation

final class AppDelegate: NSObject, NSApplicationDelegate {
    var statusItem: NSStatusItem!

    func applicationDidFinishLaunching(_ notification: Notification) {
        statusItem = NSStatusBar.system.statusItem(
            withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            button.title = "⬢ KNJ"
            button.toolTip = "Deck KNJ"
        }
        let menu = NSMenu()
        menu.addItem(withTitle: "Abrir editor",
                     action: #selector(openEditor), keyEquivalent: "e")
        menu.addItem(withTitle: "Abrir panel",
                     action: #selector(openPanel), keyEquivalent: "p")
        menu.addItem(.separator())
        menu.addItem(withTitle: "Reiniciar agente",
                     action: #selector(restartAgent), keyEquivalent: "r")
        menu.addItem(.separator())
        menu.addItem(withTitle: "Salir",
                     action: #selector(NSApplication.terminate(_:)),
                     keyEquivalent: "q")
        statusItem.menu = menu
    }

    @objc func openEditor() {
        NSWorkspace.shared.open(URL(string: "http://localhost:8766/editor")!)
    }

    @objc func openPanel() {
        NSWorkspace.shared.open(URL(string: "http://localhost:8766/")!)
    }

    @objc func restartAgent() {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/launchctl")
        process.arguments = ["kickstart", "-k",
                             "gui/\(getuid())/site.knjpro.deck"]
        try? process.run()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
