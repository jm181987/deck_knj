package site.knjpro.deck;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.app.AlertDialog;

/**
 * Deck KNJ — wrapper nativo mínimo.
 * Muestra el panel que sirve el agente en la PC, a pantalla completa y con
 * la pantalla siempre encendida. La URL del agente se pide la primera vez
 * (ej.: http://192.168.1.50:8766) y queda guardada. Para cambiarla,
 * mantené presionado el panel (long-press).
 *
 * NOTA: este proyecto fuente todavía no fue compilado en el entorno de
 * desarrollo (sin Android SDK). La vía verificada de la v1 es la PWA
 * instalable desde el navegador. Ver android/README.md.
 */
public class MainActivity extends Activity {
    private WebView web;
    private SharedPreferences prefs;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences("deck-knj", MODE_PRIVATE);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient());
        web.setOnLongClickListener(v -> { askUrl(); return true; });
        setContentView(web);
        fullscreen();

        String url = prefs.getString("agentUrl", null);
        if (url == null) askUrl(); else web.loadUrl(url);
    }

    private void askUrl() {
        EditText input = new EditText(this);
        input.setHint("http://192.168.1.50:8766");
        input.setText(prefs.getString("agentUrl", ""));
        new AlertDialog.Builder(this)
            .setTitle("Deck KNJ — URL del agente")
            .setMessage("La dirección que muestra el agente en tu PC (misma red Wi-Fi).")
            .setView(input)
            .setPositiveButton("Conectar", (d, w) -> {
                String url = input.getText().toString().trim();
                if (!url.startsWith("http")) url = "http://" + url;
                prefs.edit().putString("agentUrl", url).apply();
                web.loadUrl(url);
            })
            .setCancelable(false)
            .show();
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
        if (hasFocus) fullscreen();
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
