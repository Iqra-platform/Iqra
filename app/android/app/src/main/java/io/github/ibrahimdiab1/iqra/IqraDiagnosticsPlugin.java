package io.github.ibrahimdiab1.iqra;

import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "IqraDiagnostics")
public final class IqraDiagnosticsPlugin extends Plugin {
    @PluginMethod
    public void read(PluginCall call) {
        int width = getContext().getResources().getConfiguration().smallestScreenWidthDp;
        String release = Build.VERSION.RELEASE;
        String major = release == null ? "" : release.split("\\.", 2)[0];
        JSObject result = new JSObject();
        result.put("osVersion", major.matches("[0-9]{1,3}") ? major : "unknown");
        result.put("deviceClass", width <= 0 ? "unknown" : width >= 600 ? "tablet" : "phone");
        call.resolve(result);
    }
}
