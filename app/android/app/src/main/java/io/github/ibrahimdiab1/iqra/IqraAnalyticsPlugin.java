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
        put(values, params, "user_state", "signed_in", "guest");
        params.putString("app_surface", "android");
        params.putString("delivery_mode", "live");
        FirebaseAnalytics.getInstance(getContext()).logEvent(name, params);
        call.resolve();
    }

    private boolean putAllowedParams(String name, JSObject values, Bundle params) {
        switch (name) {
            case "iqra_session": {
                if (!put(values, params, "action", "launch", "resume", "end")) return false;
                if ("end".equals(values.getString("action"))) {
                    Object duration = values.opt("duration_sec");
                    if (!(duration instanceof Number)) return false;
                    long seconds = Math.round(((Number) duration).doubleValue());
                    if (seconds < 3 || seconds > 86_400) return false;
                    params.putLong("duration_sec", seconds);
                }
                return true;
            }
            case "iqra_activation":
                return put(values, params, "step", "sign_in", "drive_connected",
                    "first_book_added", "first_book_opened", "first_annotation");
            case "iqra_reading": {
                if (!put(values, params, "action", "book_added", "book_opened", "milestone")) return false;
                if (!put(values, params, "format", "pdf", "epub")) return false;
                String action = values.getString("action");
                if ("book_added".equals(action)) put(values, params, "source", "local", "drive", "sample");
                if ("milestone".equals(action)) return put(values, params, "milestone", "25", "50", "100");
                return true;
            }
            case "iqra_feature":
                put(values, params, "action", "open", "save", "complete");
                return put(values, params, "feature", "highlight", "area_highlight", "note",
                    "translate", "listen", "review", "practice", "edit", "stats", "search", "backup_export");
            case "iqra_operation":
                if (!put(values, params, "outcome", "ok", "fail")) return false;
                if ("fail".equals(values.getString("outcome"))) {
                    if (!put(values, params, "reason", "failed", "offline", "timeout", "permission",
                        "rate_limited", "storage_full", "unsupported")) return false;
                }
                return put(values, params, "operation", "sign_in", "sync_manual", "sync_auto",
                    "import", "book_open", "download", "translate", "listen");
            case "iqra_community":
                return put(values, params, "action", "tab_open", "circle_create", "circle_join",
                    "share_quote", "club_post", "reaction");
            default:
                return false;
        }
    }

    private boolean put(JSObject values, Bundle params, String key, String... allowed) {
        String value = values.getString(key);
        if (!Arrays.asList(allowed).contains(value)) return false;
        params.putString(key, value);
        return true;
    }
}
