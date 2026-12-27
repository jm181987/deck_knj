// Deck KNJ para iOS (v0.20.0): app SwiftUI mínima.
// Muestra el panel del agente local en WKWebView a pantalla completa,
// guarda la URL del agente y permite cambiarla. El pairing se hace en
// el propio panel (código del QR del editor) igual que en Android.
// NO compilada en el entorno de desarrollo (sin Xcode): abrir
// ios/DeckKNJ.xcodeproj en una Mac y compilar. Ver ios/README.md.
import SwiftUI
import WebKit

@main
struct DeckKNJApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}

struct ContentView: View {
    @AppStorage("deck.agentURL") private var agentURL: String =
        "http://localhost:8766"
    @State private var showingSettings = false
    @State private var draftURL: String = ""

    var body: some View {
        ZStack(alignment: .topTrailing) {
            PanelWebView(urlString: agentURL)
                .ignoresSafeArea()
            Button {
                draftURL = agentURL
                showingSettings = true
            } label: {
                Image(systemName: "gearshape.fill")
                    .padding(10)
                    .background(.ultraThinMaterial, in: Circle())
            }
            .padding(.trailing, 12)
            .padding(.top, 8)
            .accessibilityLabel("Configurar agente")
        }
        .sheet(isPresented: $showingSettings) {
            NavigationStack {
                Form {
                    Section("Agente Deck KNJ") {
                        TextField("http://192.168.1.10:8766",
                                  text: $draftURL)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Text("La URL de tu PC en la red local o Tailscale. "
                             + "El código de pairing está en el editor.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }
                .navigationTitle("Deck KNJ")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancelar") { showingSettings = false }
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Guardar") {
                            let trimmed = draftURL.trimmingCharacters(
                                in: .whitespaces)
                            if !trimmed.isEmpty { agentURL = trimmed }
                            showingSettings = false
                        }
                    }
                }
            }
        }
    }
}

struct PanelWebView: UIViewRepresentable {
    let urlString: String

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.scrollView.isScrollEnabled = false
        webView.isOpaque = false
        load(webView)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        if webView.url?.absoluteString != normalizedURL?.absoluteString {
            load(webView)
        }
    }

    private var normalizedURL: URL? {
        var text = urlString.trimmingCharacters(in: .whitespaces)
        if !text.hasPrefix("http://") && !text.hasPrefix("https://") {
            text = "http://" + text
        }
        return URL(string: text)
    }

    private func load(_ webView: WKWebView) {
        guard let url = normalizedURL else { return }
        webView.load(URLRequest(url: url))
    }
}
