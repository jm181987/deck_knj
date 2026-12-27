package site.knjpro.deck;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanner;
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;

/**
 * Deck KNJ — app Android nativa.
 *
 * Muestra el panel que sirve el agente (PC local, Tailscale, USB/adb o
 * servidor) a pantalla completa y con la pantalla siempre encendida.
 * Primera vez: pantalla de conexión con URL + código o escaneo del QR
 * que muestra el agente/editor. La URL queda guardada; el token de
 * pairing lo guarda el propio panel en el almacenamiento del WebView.
 * Si se corta la conexión, reintenta sola con espera creciente.
 * Teclas de volumen: página siguiente/anterior del panel.
 * Botón ⚙ (arriba a la derecha, semitransparente): cambiar de agente.
 * Multi-PC (v0.9.0): varios agentes (nombre + URL) guardados; en la
 * Fallback USB/Wi-Fi (v0.10.0): prueba LAN y 127.0.0.1 (adb) y usa la
 * que responda. En la pantalla de conexión se elige el activo (●), se agrega otro con el
 * formulario/QR y se quita con ✕. Migra solo desde la URL única vieja.
 */
public class MainActivity extends Activity {
    private static final String PREFS = "deck-knj";
    private static final String KEY_URL = "agentUrl"; // legado, se sincroniza con el activo
    private static final String KEY_AGENTS = "agents"; // JSON [{name,url}]
    private static final String KEY_ACTIVE = "activeAgentUrl";
    private static final String KEY_LAST_GOOD = "lastGoodEndpoint"; // fallback USB/Wi-Fi
    private static final String KEY_UPDATE_CHECKED_AT = "updateCheckedAt";
    private static final String KEY_UPDATE_DISMISSED = "updateDismissedVersion";
    private static final long UPDATE_CHECK_INTERVAL_MS = 6L * 60 * 60 * 1000;

    private static class Agent {
        final String name;
        final String url;
        Agent(String name, String url) { this.name = name; this.url = url; }
    }

    private WebView web;
    private View setupBox;
    private View errorBox;
    private Button settingsBtn;
    private EditText nameInput;
    private EditText urlInput;
    private EditText codeInput;
    private LinearLayout agentsList;
    private TextView setupError;
    private SharedPreferences prefs;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private int retryDelaySec = 3;
    private boolean pageLoaded = false;
    private ConnectivityManager connectivity;
    private ConnectivityManager.NetworkCallback networkCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        setContentView(R.layout.activity_main);

        web = findViewById(R.id.web);
        setupBox = findViewById(R.id.setup);
        errorBox = findViewById(R.id.error_box);
        settingsBtn = findViewById(R.id.settings);
        nameInput = findViewById(R.id.agent_name);
        agentsList = findViewById(R.id.agents_list);
        urlInput = findViewById(R.id.agent_url);
        codeInput = findViewById(R.id.pair_code);
        setupError = findViewById(R.id.setup_error);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                retryDelaySec = 3;
                showPanel();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if (request.isForMainFrame()) onConnectionLost();
            }

            @Override
            @SuppressWarnings("deprecation")
            public void onReceivedError(WebView view, int errorCode,
                                        String description, String failingUrl) {
                onConnectionLost();
            }
        });

        findViewById(R.id.connect).setOnClickListener(v -> connectFromForm());
        findViewById(R.id.scan).setOnClickListener(v -> scanQr());
        findViewById(R.id.retry).setOnClickListener(v -> {
            retryDelaySec = 3;
            loadAgent(null);
        });
        findViewById(R.id.change_agent).setOnClickListener(v -> showSetup());
        settingsBtn.setOnClickListener(v -> showSetup());

        watchNetwork();
        fullscreen();

        checkForUpdate();
        migrateAgents();
        String saved = activeAgentUrl();
        if (saved == null) {
            showSetup();
        } else {
            urlInput.setText(saved);
            loadAgent(null);
        }
    }

    private void connectFromForm() {
        String url = normalizeUrl(urlInput.getText().toString());
        if (url == null) {
            showSetupError(getString(R.string.invalid_url));
            return;
        }
        String code = codeInput.getText().toString().trim();
        upsertAgent(nameInput.getText().toString().trim(), url);
        loadAgent(code.matches("\\d{6}") ? code : null);
    }

    private void scanQr() {
        // Lector QR moderno de Google (ML Kit Code Scanner): la cámara la
        // maneja Play Services, sin permiso CAMERA propio ni librerías
        // viejas de captura que Android marca incompatibles.
        try {
            GmsBarcodeScannerOptions options = new GmsBarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                .enableAutoZoom()
                .build();
            GmsBarcodeScanner scanner = GmsBarcodeScanning.getClient(this, options);
            scanner.startScan()
                .addOnSuccessListener(barcode -> {
                    if (barcode.getRawValue() != null) handleScanned(barcode.getRawValue());
                })
                .addOnCanceledListener(() -> { /* canceló: queda en conexión */ })
                .addOnFailureListener(e -> {
                    showSetup();
                    showSetupError(getString(R.string.scan_failed));
                });
        } catch (Exception e) {
            showSetup();
            showSetupError(getString(R.string.scan_failed));
        }
    }

    private void handleScanned(String contents) {
        Uri uri = Uri.parse(contents.trim());
        String scheme = uri.getScheme();
        if (uri.getHost() == null || !("http".equals(scheme) || "https".equals(scheme))) {
            showSetup();
            showSetupError(getString(R.string.invalid_qr));
            return;
        }
        String base = scheme + "://" + uri.getAuthority();
        String code = uri.getQueryParameter("pair");
        urlInput.setText(base);
        if (code != null) codeInput.setText(code);
        upsertAgent(nameInput.getText().toString().trim(), base);
        loadAgent(code != null && code.matches("\\d{6}") ? code : null);
    }

    private String normalizeUrl(String raw) {
        String url = raw == null ? "" : raw.trim();
        if (url.isEmpty()) return null;
        if (!url.startsWith("http://") && !url.startsWith("https://")) url = "http://" + url;
        Uri uri = Uri.parse(url);
        if (uri.getHost() == null) return null;
        // Guardamos solo el origen: el panel vive en la raíz del agente.
        return uri.getScheme() + "://" + uri.getAuthority();
    }

    // ---- Multi-PC: lista de agentes en SharedPreferences ----
    private List<Agent> loadAgents() {
        List<Agent> agents = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(prefs.getString(KEY_AGENTS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null && o.optString("url").length() > 0) {
                    agents.add(new Agent(o.optString("name"), o.optString("url")));
                }
            }
        } catch (Exception ignored) {
            // Lista corrupta: se empieza de cero (queda la URL legada).
        }
        return agents;
    }

    private void saveAgents(List<Agent> agents, String activeUrl) {
        JSONArray arr = new JSONArray();
        for (Agent a : agents) {
            try { arr.put(new JSONObject().put("name", a.name).put("url", a.url)); }
            catch (Exception ignored) { }
        }
        SharedPreferences.Editor e = prefs.edit()
            .putString(KEY_AGENTS, arr.toString());
        if (activeUrl == null) {
            e.remove(KEY_ACTIVE).remove(KEY_URL);
        } else {
            e.putString(KEY_ACTIVE, activeUrl).putString(KEY_URL, activeUrl);
        }
        e.apply();
    }

    private void migrateAgents() {
        if (!loadAgents().isEmpty()) return;
        String legacy = prefs.getString(KEY_URL, null);
        if (legacy == null) return;
        List<Agent> agents = new ArrayList<>();
        agents.add(new Agent(defaultName(legacy), legacy));
        saveAgents(agents, legacy);
    }

    private String activeAgentUrl() {
        List<Agent> agents = loadAgents();
        String active = prefs.getString(KEY_ACTIVE, null);
        for (Agent a : agents) if (a.url.equals(active)) return active;
        if (!agents.isEmpty()) return agents.get(0).url;
        return prefs.getString(KEY_URL, null);
    }

    private String defaultName(String url) {
        String host = Uri.parse(url).getHost();
        return host != null ? host : url;
    }

    private void upsertAgent(String name, String url) {
        List<Agent> agents = loadAgents();
        boolean found = false;
        for (int i = 0; i < agents.size(); i++) {
            if (agents.get(i).url.equals(url)) {
                String kept = name.isEmpty() ? agents.get(i).name : name;
                agents.set(i, new Agent(kept.isEmpty() ? defaultName(url) : kept, url));
                found = true;
            }
        }
        if (!found) agents.add(new Agent(name.isEmpty() ? defaultName(url) : name, url));
        saveAgents(agents, url);
    }

    private void removeAgent(String url) {
        List<Agent> agents = loadAgents();
        agents.removeIf(a -> a.url.equals(url));
        String active = activeAgentUrl();
        if (url.equals(active)) active = agents.isEmpty() ? null : agents.get(0).url;
        saveAgents(agents, active);
        renderAgents();
    }

    private void renderAgents() {
        if (agentsList == null) return;
        agentsList.removeAllViews();
        String active = activeAgentUrl();
        for (Agent a : loadAgents()) {
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            Button pick = new Button(this);
            pick.setText((a.url.equals(active) ? "● " : "○ ") + a.name + " — " + a.url);
            pick.setAllCaps(false);
            pick.setLayoutParams(new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
            pick.setOnClickListener(v -> {
                saveAgents(loadAgents(), a.url);
                nameInput.setText(a.name);
                urlInput.setText(a.url);
                loadAgent(null);
            });
            Button remove = new Button(this);
            remove.setText("✕");
            remove.setContentDescription(getString(R.string.remove_agent));
            remove.setOnClickListener(v -> removeAgent(a.url));
            row.addView(pick);
            row.addView(remove);
            agentsList.addView(row);
        }
    }

    // Fallback USB/Wi-Fi (v0.10.0): prueba /api/health en la URL LAN y en
    // la USB (127.0.0.1 vía adb reverse) y carga la que responda, con
    // histéresis hacia la última que funcionó (AgentEndpointPicker).
    private void loadAgent(String pairCode) {
        String lan = activeAgentUrl();
        if (lan == null) {
            showSetup();
            return;
        }
        pageLoaded = false;
        String usb = AgentEndpointPicker.deriveUsbUrl(lan);
        String lastGood = prefs.getString(KEY_LAST_GOOD, null);
        showPanel();
        new Thread(() -> {
            Map<String, Boolean> health = new HashMap<>();
            for (String candidate : AgentEndpointPicker.candidates(lan, usb, lastGood)) {
                health.put(candidate, probeHealth(candidate));
                if (Boolean.TRUE.equals(health.get(candidate))
                        && candidate.equals(lastGood)) break; // histéresis
            }
            String chosen = AgentEndpointPicker.choose(lan, usb, lastGood, health);
            String base = chosen != null ? chosen : lan;
            if (chosen != null) {
                prefs.edit().putString(KEY_LAST_GOOD, chosen).apply();
            }
            handler.post(() -> {
                String url = pairCode == null ? base + "/" : base + "/?pair=" + pairCode;
                web.loadUrl(url);
            });
        }).start();
    }

    private boolean probeHealth(String base) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(base + "/api/health").openConnection();
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(2500);
            if (conn.getResponseCode() != 200) return false;
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                    conn.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder body = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) body.append(line);
                return body.toString().contains("\"Deck KNJ\"");
            }
        } catch (Exception e) {
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }


    // Actualización desde GitHub Releases (v0.16.0): chequeo al abrir
    // (máx. cada 6 h), aviso si hay APK más nuevo y apertura de la
    // descarga. Instalar lo confirma Android; acá no se instala solo.
    private void checkForUpdate() {
        long last = prefs.getLong(KEY_UPDATE_CHECKED_AT, 0);
        if (System.currentTimeMillis() - last < UPDATE_CHECK_INTERVAL_MS) return;
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(ReleaseUpdate.LATEST_URL).openConnection();
                conn.setConnectTimeout(5000);
                conn.setReadTimeout(5000);
                conn.setRequestProperty("Accept", "application/vnd.github+json");
                conn.setRequestProperty("User-Agent", "DeckKNJ-Android");
                if (conn.getResponseCode() != 200) return;
                StringBuilder body = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                        conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) body.append(line);
                }
                prefs.edit().putLong(KEY_UPDATE_CHECKED_AT,
                    System.currentTimeMillis()).apply();
                ReleaseUpdate update = ReleaseUpdate.parse(body.toString());
                String current = currentVersionName();
                if (update == null || current == null || !update.isNewerThan(current)) return;
                if (update.latest.equals(prefs.getString(KEY_UPDATE_DISMISSED, null))) return;
                handler.post(() -> showUpdateDialog(update, current));
            } catch (Exception ignored) {
                // Sin red o GitHub caído: se reintenta en el próximo arranque
                // pasado el intervalo; nunca bloquea el panel.
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private String currentVersionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return null;
        }
    }

    private void showUpdateDialog(ReleaseUpdate update, String current) {
        if (isFinishing()) return;
        new AlertDialog.Builder(this)
            .setTitle(R.string.update_title)
            .setMessage(getString(R.string.update_message, update.latest, current))
            .setPositiveButton(R.string.update_download, (dialog, which) -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(update.apkUrl)));
                } catch (Exception ignored) {
                    startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse(ReleaseUpdate.RELEASES_URL)));
                }
            })
            .setNegativeButton(R.string.update_later, (dialog, which) ->
                prefs.edit().putString(KEY_UPDATE_DISMISSED, update.latest).apply())
            .show();
    }

    private void onConnectionLost() {
        if (activeAgentUrl() == null) return;
        pageLoaded = false;
        errorBox.setVisibility(View.VISIBLE);
        web.setVisibility(View.GONE);
        settingsBtn.setVisibility(View.GONE);
        handler.removeCallbacksAndMessages(null);
        int delay = retryDelaySec;
        retryDelaySec = Math.min(30, retryDelaySec * 2);
        handler.postDelayed(() -> loadAgent(null), delay * 1000L);
    }

    private void watchNetwork() {
        try {
            connectivity = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            if (connectivity == null) return;
            networkCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network network) {
                    handler.post(() -> {
                        if (!pageLoaded && activeAgentUrl() != null
                                && errorBox.getVisibility() == View.VISIBLE) {
                            retryDelaySec = 3;
                            loadAgent(null);
                        }
                    });
                }
            };
            connectivity.registerNetworkCallback(
                new NetworkRequest.Builder()
                    .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    .build(),
                networkCallback);
        } catch (Exception ignored) {
            // Sin callback de red igual funciona el reintento por tiempo.
        }
    }

    private void showSetup() {
        handler.removeCallbacksAndMessages(null);
        setupError.setVisibility(View.GONE);
        String saved = activeAgentUrl();
        if (saved != null) {
            urlInput.setText(saved);
            for (Agent a : loadAgents()) if (a.url.equals(saved)) nameInput.setText(a.name);
        }
        renderAgents();
        setupBox.setVisibility(View.VISIBLE);
        errorBox.setVisibility(View.GONE);
        web.setVisibility(View.GONE);
        settingsBtn.setVisibility(View.GONE);
    }

    private void showSetupError(String message) {
        setupError.setText(message);
        setupError.setVisibility(View.VISIBLE);
    }

    private void showPanel() {
        setupBox.setVisibility(View.GONE);
        errorBox.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        settingsBtn.setVisibility(View.VISIBLE);
        fullscreen();
    }

    private void fullscreen() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && web.getVisibility() == View.VISIBLE) fullscreen();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        // Volumen = cambiar de página del panel.
        if (web.getVisibility() == View.VISIBLE
                && (keyCode == KeyEvent.KEYCODE_VOLUME_UP
                    || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN)) {
            int dir = keyCode == KeyEvent.KEYCODE_VOLUME_UP ? 1 : -1;
            web.evaluateJavascript(
                "(function(){var p=document.getElementById('pages');"
                + "if(!p)return;var i=Math.round(p.scrollLeft/p.clientWidth)+" + dir + ";"
                + "i=Math.max(0,Math.min(p.children.length-1,i));"
                + "p.scrollTo({left:i*p.clientWidth,behavior:'smooth'});})()",
                null);
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public void onBackPressed() {
        if (setupBox.getVisibility() == View.VISIBLE
                && activeAgentUrl() != null) {
            loadAgent(null);
        } else if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (connectivity != null && networkCallback != null) {
            try {
                connectivity.unregisterNetworkCallback(networkCallback);
            } catch (Exception ignored) {
                // Ya desregistrado.
            }
        }
        super.onDestroy();
    }
}
