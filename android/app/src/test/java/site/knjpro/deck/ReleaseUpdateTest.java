package site.knjpro.deck;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class ReleaseUpdateTest {
    private static final String JSON = "{"
        + "\"tag_name\":\"v0.16.0\","
        + "\"html_url\":\"https://github.com/jm181987/deck_knj/releases/tag/v0.16.0\","
        + "\"assets\":[{\"name\":\"DeckKNJ.apk\","
        + "\"browser_download_url\":\"https://github.com/jm181987/deck_knj"
        + "/releases/download/v0.16.0/DeckKNJ.apk\"}]}";

    @Test
    public void parseaReleaseYDetectaNueva() {
        ReleaseUpdate update = ReleaseUpdate.parse(JSON);
        assertEquals("0.16.0", update.latest);
        assertTrue(update.isNewerThan("0.15.1"));
        assertFalse(update.isNewerThan("0.16.0"));
        assertFalse(update.isNewerThan("0.17.0"));
    }

    @Test
    public void rechazaUrlFueraDeAllowlist() {
        String evil = JSON.replace("github.com/jm181987/deck_knj",
            "example.test/otro/repo");
        assertNull(ReleaseUpdate.parse(evil));
        assertNull(ReleaseUpdate.parse("{}"));
        assertNull(ReleaseUpdate.parse(null));
    }

    @Test
    public void semverConPrerelease() {
        assertEquals(Integer.valueOf(1),
            ReleaseUpdate.compareSemver("1.0.0", "1.0.0-rc.1"));
        assertEquals(Integer.valueOf(-1),
            ReleaseUpdate.compareSemver("1.0.0-rc.2", "1.0.0-rc.10"));
        assertNull(ReleaseUpdate.compareSemver("basura", "1.0.0"));
    }
}
