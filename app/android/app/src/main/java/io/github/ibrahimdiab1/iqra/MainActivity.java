package io.github.ibrahimdiab1.iqra;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginHandle;
import ee.forgr.capacitor.social.login.GoogleProvider;
import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;
import ee.forgr.capacitor.social.login.SocialLoginPlugin;

/**
 * Google sign-in with extra scopes (Drive, Calendar) needs the activity to hand the authorization result back to the
 * social-login plugin. See the plugin README, "Custom Google API scopes on Android".
 */
public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ReaderSpeechPlugin.class);
        if (!getPackageName().endsWith(".dev")) registerPlugin(IqraAnalyticsPlugin.class);
        registerPlugin(IqraGoogleAuthorizationPlugin.class);
        if (getPackageName().endsWith(".dev")) registerPlugin(IqraAndroidAccessPlugin.class);
        registerPlugin(BookFilesPlugin.class);
        registerPlugin(IqraDiagnosticsPlugin.class);
        super.onCreate(savedInstanceState);
        if (getBridge() != null) getBridge().getWebView().getSettings().setSupportZoom(false);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            private boolean pending;

            @Override
            public void handleOnBackPressed() {
                if (pending) return;
                if (getBridge() == null) {
                    useDefaultBack();
                    return;
                }
                pending = true;
                getBridge().getWebView().evaluateJavascript(
                    "window.dispatchEvent(new Event('iqra-back', {cancelable: true}))",
                    result -> {
                        pending = false;
                        if (!"false".equals(result)) useDefaultBack();
                    }
                );
            }

            private void useDefaultBack() {
                setEnabled(false);
                try {
                    getOnBackPressedDispatcher().onBackPressed();
                } finally {
                    setEnabled(true);
                }
            }
        });
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode >= GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MIN && requestCode < GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MAX) {
            PluginHandle handle = getBridge().getPlugin("SocialLogin");
            if (handle == null) return;
            Plugin plugin = handle.getInstance();
            if (!(plugin instanceof SocialLoginPlugin)) return;
            ((SocialLoginPlugin) plugin).handleGoogleLoginIntent(requestCode, data);
        }
    }

    @Override
    public void IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {}
}
