package site.knjpro.deck;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Actualización de la app desde GitHub Releases (v0.16.0).
 * Lógica pura y testeable: parsea tag + asset DeckKNJ.apk de la
 * respuesta de la API pública y compara semver. Solo acepta URLs de
 * github.com/jm181987/deck_knj/releases/download/...; cualquier otra
 * se descarta. La instalación la confirma Android (permiso del sistema).
 */
public final class ReleaseUpdate {
    public static final String LATEST_URL =
        "https://api.github.com/repos/jm181987/deck_knj/releases/latest";
    public static final String RELEASES_URL =
        "https://github.com/jm181987/deck_knj/releases";
    private static final Pattern TAG =
        Pattern.compile("\"tag_name\"\\s*:\\s*\"([^\"]+)\"");
    private static final Pattern APK_URL = Pattern.compile(
        "\"browser_download_url\"\\s*:\\s*\"(https://github\\.com/jm181987/deck_knj"
            + "/releases/download/[^\"/]+/DeckKNJ\\.apk)\"");
    private static final Pattern SEMVER = Pattern.compile(
        "^v?(\\d+)\\.(\\d+)\\.(\\d+)(?:-([0-9A-Za-z.-]+))?(?:\\+[0-9A-Za-z.-]+)?$");

    public final String latest;
    public final String apkUrl;

    private ReleaseUpdate(String latest, String apkUrl) {
        this.latest = latest;
        this.apkUrl = apkUrl;
    }

    /** null si la respuesta no trae tag semver o APK en la allowlist. */
    public static ReleaseUpdate parse(String json) {
        if (json == null) return null;
        Matcher tag = TAG.matcher(json);
        Matcher apk = APK_URL.matcher(json);
        if (!tag.find() || !apk.find()) return null;
        String latest = tag.group(1).replaceFirst("^[vV]", "");
        if (!SEMVER.matcher(latest).matches()) return null;
        return new ReleaseUpdate(latest, apk.group(1));
    }

    public boolean isNewerThan(String current) {
        Integer cmp = compareSemver(latest, current);
        return cmp != null && cmp > 0;
    }

    /** -1/0/1, o null si alguna no es semver. */
    public static Integer compareSemver(String a, String b) {
        long[] pa = parseParts(a);
        long[] pb = parseParts(b);
        if (pa == null || pb == null) return null;
        for (int i = 0; i < 3; i++) {
            if (pa[i] != pb[i]) return pa[i] < pb[i] ? -1 : 1;
        }
        String[] ra = prerelease(a);
        String[] rb = prerelease(b);
        if (ra.length == 0 && rb.length == 0) return 0;
        if (ra.length == 0) return 1;
        if (rb.length == 0) return -1;
        int len = Math.max(ra.length, rb.length);
        for (int i = 0; i < len; i++) {
            if (i >= ra.length) return -1;
            if (i >= rb.length) return 1;
            if (ra[i].equals(rb[i])) continue;
            boolean na = ra[i].matches("\\d+");
            boolean nb = rb[i].matches("\\d+");
            if (na && nb) {
                long va = Long.parseLong(ra[i]);
                long vb = Long.parseLong(rb[i]);
                return va < vb ? -1 : 1;
            }
            if (na) return -1;
            if (nb) return 1;
            return ra[i].compareTo(rb[i]) < 0 ? -1 : 1;
        }
        return 0;
    }

    private static long[] parseParts(String value) {
        if (value == null) return null;
        Matcher m = SEMVER.matcher(value.trim());
        if (!m.matches()) return null;
        return new long[] {
            Long.parseLong(m.group(1)),
            Long.parseLong(m.group(2)),
            Long.parseLong(m.group(3)),
        };
    }

    private static String[] prerelease(String value) {
        Matcher m = SEMVER.matcher(value.trim());
        if (!m.matches() || m.group(4) == null) return new String[0];
        return m.group(4).split("\\.");
    }
}
