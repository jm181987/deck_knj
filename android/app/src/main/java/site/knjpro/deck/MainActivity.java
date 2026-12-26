package site.knjpro.deck;

import android.annotation.SuppressLint;
import android.app.Activity;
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
import android.widget.TextView;

import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;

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
 */
public class MainActivity extends Activity {
    private static final String PREFS = "deck-knj";
    private static final String KEY_URL = "agentUrl";

    private WebView web;
    private View setupBox;
    private View errorBox;
    private Button settingsBtn;
    private EditText urlInput;
    private EditText codeInput;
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

        String saved = prefs.getString(KEY_URL, null);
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
        saveAgent(url);
        loadAgent(code.matches("\\d{6}") ? code : null);
    }

    private void scanQr() {
        new IntentIntegrator(this)
            .setDesiredBarcodeFormats(IntentIntegrator.QR_CODE)
            .setPrompt(getString(R.string.scan_prompt))
            .setBeepEnabled(false)
            .setOrientationLocked(false)
            .initiateScan();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        IntentResult result = IntentIntegrator.parseActivityResult(requestCode, resultCode, data);
        if (result != null) {
            if (result.getContents() != null) handleScanned(result.getContents());
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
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
        saveAgent(base);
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

    private void saveAgent(String url) {
        prefs.edit().putString(KEY_URL, url).apply();
    }

    private void loadAgent(String pairCode) {
        String base = prefs.getString(KEY_URL, null);
        if (base == null) {
            showSetup();
            return;
        }
        pageLoaded = false;
        String url = pairCode == null ? base + "/" : base + "/?pair=" + pairCode;
        web.loadUrl(url);
        showPanel();
    }

    private void onConnectionLost() {
        if (prefs.getString(KEY_URL, null) == null) return;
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
                        if (!pageLoaded && prefs.getString(KEY_URL, null) != null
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
        String saved = prefs.getString(KEY_URL, null);
        if (saved != null) urlInput.setText(saved);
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
                && prefs.getString(KEY_URL, null) != null) {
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
