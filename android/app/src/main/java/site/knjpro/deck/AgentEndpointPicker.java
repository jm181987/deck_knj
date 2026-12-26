package site.knjpro.deck;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Fallback USB/Wi-Fi (v0.10.0): lógica pura, sin Android, para poder
 * probarla con tests unitarios. Cada agente guarda su URL LAN (Wi-Fi /
 * Tailscale) y su URL USB (http://127.0.0.1:puerto vía adb reverse).
 * La app prueba /api/health en ambas y usa la que responda, con
 * histéresis: si la última que funcionó sigue viva, no salta a la otra.
 */
public final class AgentEndpointPicker {
    private AgentEndpointPicker() { }

    /** Puerto del agente según la URL (8766 por defecto). */
    public static int portOf(String url) {
        if (url == null) return 8766;
        String rest = url.replaceFirst("^https?://", "");
        int slash = rest.indexOf('/');
        if (slash >= 0) rest = rest.substring(0, slash);
        int colon = rest.lastIndexOf(':');
        if (colon > 0) {
            try {
                int port = Integer.parseInt(rest.substring(colon + 1));
                if (port > 0 && port < 65536) return port;
            } catch (NumberFormatException ignored) { }
        }
        return url.startsWith("https://") ? 443 : 8766;
    }

    public static String hostOf(String url) {
        if (url == null) return "";
        String rest = url.replaceFirst("^https?://", "");
        int slash = rest.indexOf('/');
        if (slash >= 0) rest = rest.substring(0, slash);
        int colon = rest.lastIndexOf(':');
        return colon > 0 ? rest.substring(0, colon) : rest;
    }

    public static boolean isLoopback(String url) {
        String host = hostOf(url);
        return host.equals("127.0.0.1") || host.equals("localhost") || host.equals("::1");
    }

    /** URL USB (adb reverse) derivada de la URL LAN del mismo agente. */
    public static String deriveUsbUrl(String lanUrl) {
        if (lanUrl == null || isLoopback(lanUrl)) return lanUrl;
        return "http://127.0.0.1:" + portOf(lanUrl);
    }

    /** Candidatas en orden de prueba: última buena primero, después la otra. */
    public static List<String> candidates(String lanUrl, String usbUrl, String lastGood) {
        List<String> out = new ArrayList<>();
        if (lastGood != null && (lastGood.equals(lanUrl) || lastGood.equals(usbUrl))) {
            out.add(lastGood);
        }
        if (lanUrl != null && !out.contains(lanUrl)) out.add(lanUrl);
        if (usbUrl != null && !out.contains(usbUrl)) out.add(usbUrl);
        return out;
    }

    /**
     * Elige endpoint según resultados de health (url -> ok). Histéresis:
     * si lastGood responde, se queda; si no, la primera que responda en
     * orden LAN -> USB. null si ninguna responde.
     */
    public static String choose(String lanUrl, String usbUrl, String lastGood,
                                Map<String, Boolean> health) {
        if (lastGood != null && Boolean.TRUE.equals(health.get(lastGood))) return lastGood;
        if (lanUrl != null && Boolean.TRUE.equals(health.get(lanUrl))) return lanUrl;
        if (usbUrl != null && Boolean.TRUE.equals(health.get(usbUrl))) return usbUrl;
        return null;
    }
}
