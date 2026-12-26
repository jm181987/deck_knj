package site.knjpro.deck;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.HashMap;
import java.util.Map;

public class AgentEndpointPickerTest {
    @Test public void deriveUsbKeepsPort() {
        assertEquals("http://127.0.0.1:8766",
            AgentEndpointPicker.deriveUsbUrl("http://192.168.1.10:8766"));
        assertEquals("http://127.0.0.1:9000",
            AgentEndpointPicker.deriveUsbUrl("http://192.168.1.10:9000"));
        assertEquals("http://127.0.0.1:8766",
            AgentEndpointPicker.deriveUsbUrl("http://127.0.0.1:8766"));
    }

    @Test public void choosePrefersLastGood() {
        Map<String, Boolean> health = new HashMap<>();
        health.put("http://192.168.1.10:8766", true);
        health.put("http://127.0.0.1:8766", true);
        assertEquals("http://127.0.0.1:8766", AgentEndpointPicker.choose(
            "http://192.168.1.10:8766", "http://127.0.0.1:8766",
            "http://127.0.0.1:8766", health));
    }

    @Test public void chooseFallsBackToUsb() {
        Map<String, Boolean> health = new HashMap<>();
        health.put("http://192.168.1.10:8766", false);
        health.put("http://127.0.0.1:8766", true);
        assertEquals("http://127.0.0.1:8766", AgentEndpointPicker.choose(
            "http://192.168.1.10:8766", "http://127.0.0.1:8766",
            "http://192.0.2.1:8766", health));
    }

    @Test public void chooseNullWhenNoneRespond() {
        assertNull(AgentEndpointPicker.choose(
            "http://192.168.1.10:8766", "http://127.0.0.1:8766", null,
            new HashMap<>()));
        assertTrue(AgentEndpointPicker.candidates(
            "http://192.168.1.10:8766", "http://127.0.0.1:8766",
            "http://127.0.0.1:8766").get(0).contains("127.0.0.1"));
    }
}
