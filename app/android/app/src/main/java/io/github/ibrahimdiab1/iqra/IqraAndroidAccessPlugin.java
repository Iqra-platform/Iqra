package io.github.ibrahimdiab1.iqra;

import android.content.Intent;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "IqraAndroidAccess")
public class IqraAndroidAccessPlugin extends Plugin {
    private static final String ALIAS = "iqra-dev-gateway-session";
    private static final String REDIRECT_SCHEME = "io.github.ibrahimdiab1.iqra.dev";
    private static final String ISSUER = "muddy-hat-6aaf.cloudflareaccess.com";
    private PluginCall pending;
    private final android.os.Handler timer = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable expire = () -> finish(null);

    @PluginMethod
    public void authorize(PluginCall call) {
        Uri uri = Uri.parse(call.getString("url", ""));
        if (!"https".equals(uri.getScheme()) || !ISSUER.equals(uri.getEncodedAuthority())
            || !"/cdn-cgi/access/oauth/authorization".equals(uri.getPath())) {
            call.reject("Invalid Cloudflare authorization URL");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (pending != null) { call.reject("Authorization already in progress"); return; }
            pending = call;
            timer.postDelayed(expire, 10 * 60_000);
            try { getActivity().startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
            catch (RuntimeException error) { finish(null); }
        });
    }

    @Override protected void handleOnNewIntent(Intent intent) {
        Uri uri = intent.getData();
        if (uri != null && REDIRECT_SCHEME.equals(uri.getScheme()) && uri.getAuthority() == null
            && "/oauth/callback".equals(uri.getPath())) finish(uri.toString());
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        getActivity().runOnUiThread(() -> { finish(null); call.resolve(); });
    }

    private void finish(String callback) {
        PluginCall call = pending;
        pending = null;
        timer.removeCallbacks(expire);
        if (call == null) return;
        if (callback == null) call.reject("Authorization cancelled");
        else call.resolve(new JSObject().put("callback", callback));
    }

    private android.content.SharedPreferences preferences() {
        return getContext().getSharedPreferences(ALIAS, android.content.Context.MODE_PRIVATE);
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        var current = store.getKey(ALIAS, null);
        if (current instanceof SecretKey) return (SecretKey) current;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    @PluginMethod
    public synchronized void write(PluginCall call) {
        String value = call.getString("value");
        if (value == null) { preferences().edit().remove("session").commit(); call.resolve(); return; }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            String iv = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP);
            String data = Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (!preferences().edit().putString("session", iv + ":" + data).commit()) throw new IllegalStateException();
            call.resolve();
        } catch (Exception error) { call.reject("Could not save the Dev session"); }
    }

    @PluginMethod
    public synchronized void read(PluginCall call) {
        String record = preferences().getString("session", null);
        if (record == null) { call.resolve(); return; }
        try {
            String[] data = record.split(":", 2);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(data[0], Base64.NO_WRAP)));
            call.resolve(new JSObject().put("value", new String(cipher.doFinal(Base64.decode(data[1], Base64.NO_WRAP)), StandardCharsets.UTF_8)));
        } catch (Exception error) {
            preferences().edit().remove("session").commit();
            call.resolve();
        }
    }

    @Override protected void handleOnDestroy() { finish(null); }
}
