package io.github.ibrahimdiab1.iqra;

import android.os.Bundle;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.analytics.FirebaseAnalytics;
import java.util.Arrays;
import java.util.EnumMap;

@CapacitorPlugin(name = "IqraAnalytics")
public class IqraAnalyticsPlugin extends Plugin {
    private boolean enabled;

    @PluginMethod
    public synchronized void configure(PluginCall call) {
        boolean allow = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        String id = call.getString("id");
        FirebaseAnalytics analytics = FirebaseAnalytics.getInstance(getContext());
        if (!allow) analytics.setAnalyticsCollectionEnabled(false);
        EnumMap<FirebaseAnalytics.ConsentType, FirebaseAnalytics.ConsentStatus> consent =
            new EnumMap<>(FirebaseAnalytics.ConsentType.class);
        for (FirebaseAnalytics.ConsentType type : FirebaseAnalytics.ConsentType.values()) {
            consent.put(type, allow && type == FirebaseAnalytics.ConsentType.ANALYTICS_STORAGE
                ? FirebaseAnalytics.ConsentStatus.GRANTED : FirebaseAnalytics.ConsentStatus.DENIED);
        }
        analytics.setConsent(consent);
        analytics.setUserId(allow && id != null && id.matches("[a-f0-9]{64}") ? id : null);
        if (allow) analytics.setAnalyticsCollectionEnabled(true);
        enabled = allow;
        call.resolve();
    }

    @PluginMethod
    public synchronized void record(PluginCall call) {
        String name = call.getString("name", "");
        JSObject values = call.getObject("values", new JSObject());
        Bundle params = new Bundle();
        if (!enabled || !putAllowedParams(name, values, params)) {
            call.resolve();
            return;
        }
        String version = values.getString("iqra_version");
        if (version != null && version.matches("[0-9]{1,6}([.][0-9]{1,6}){2}")) {
            params.putString("iqra_version", version);
        }
        params.putString("app_surface", "android");
        params.putString("delivery_mode", "live");
        FirebaseAnalytics.getInstance(getContext()).logEvent(name, params);
        call.resolve();
    }

    private boolean putAllowedParams(String name, JSObject values, Bundle params) {
        switch (name) {
            case "iqra_app_open":
                return put(values, params, "open_kind", "launch", "resume");
            case "iqra_activity":
                return putActivity(values, params);
            case "iqra_feature":
                put(values, params, "action", "open", "save");
                return put(values, params, "feature", "listen", "note", "highlight", "area_highlight", "review",
                    "practice", "translate", "edit", "stats");
            case "iqra_failure":
                if (!put(values, params, "reason", "failed", "offline", "timeout", "permission",
                    "rate_limited", "storage_full", "unsupported")) return false;
                return putOperation(values, params);
            case "iqra_attempt":
                return putOperation(values, params);
            case "iqra_practice_done":
                return true;
            default:
                return false;
        }
    }

    private boolean putActivity(JSObject values, Bundle params) {
        Object duration = values.opt("foreground_seconds");
        String minute = values.getString("session_minute");
        if (!(duration instanceof Number) || minute == null || !minute.matches("m[0-9]{5}")) return false;
        double seconds = ((Number) duration).doubleValue();
        if (!Double.isFinite(seconds) || seconds <= 0 || seconds > 65) return false;
        params.putDouble("foreground_seconds", seconds);
        params.putString("session_minute", minute);
        return true;
    }

    private boolean putOperation(JSObject values, Bundle params) {
        return put(values, params, "operation", "sign_in", "sync", "import", "book_open", "download",
            "translate", "listen", "practice", "note", "highlight", "area_highlight", "review", "edit", "stats");
    }

    private boolean put(JSObject values, Bundle params, String key, String... allowed) {
        String value = values.getString(key);
        if (!Arrays.asList(allowed).contains(value)) return false;
        params.putString(key, value);
        return true;
    }
}
