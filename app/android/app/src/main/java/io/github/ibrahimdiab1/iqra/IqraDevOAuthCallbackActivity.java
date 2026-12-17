package io.github.ibrahimdiab1.iqra;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

public class IqraDevOAuthCallbackActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        var uri = getIntent().getData();
        if (getPackageName().endsWith(".dev") && uri != null && uri.getAuthority() == null
            && "io.github.ibrahimdiab1.iqra.dev".equals(uri.getScheme()) && "/oauth/callback".equals(uri.getPath())) {
            startActivity(new Intent(this, MainActivity.class).setData(uri).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP));
        }
        finish();
    }
}
