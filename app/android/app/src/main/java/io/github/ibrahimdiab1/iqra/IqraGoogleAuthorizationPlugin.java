package io.github.ibrahimdiab1.iqra;

import android.accounts.Account;
import android.app.Activity;
import android.content.IntentSender;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import java.util.ArrayList;
import java.util.List;

/** Gets an OAuth token for the already-linked account without running Credential Manager again. */
@CapacitorPlugin(name = "IqraGoogleAuthorization")
public class IqraGoogleAuthorizationPlugin extends Plugin {
    private ActivityResultLauncher<IntentSenderRequest> resolutionLauncher;
    private PluginCall pendingResolution;

    @PluginMethod
    public void authorize(PluginCall call) {
        String email = call.getString("email", "");
        JSArray values = call.getArray("scopes", new JSArray());
        if (email.isEmpty() || values.length() == 0) {
            call.reject("A Google account and scopes are required");
            return;
        }
        List<Scope> scopes = new ArrayList<>();
        for (int i = 0; i < values.length(); i++) {
            String value = values.optString(i);
            if (value.isEmpty()) {
                call.reject("Invalid Google scope");
                return;
            }
            scopes.add(new Scope(value));
        }
        String serverClient = call.getString("serverClientId");
        if (serverClient != null && !getContext().getPackageName().endsWith(".dev")) {
            call.reject("Server authorization is available on Dev only");
            return;
        }
        var builder = AuthorizationRequest.builder()
            .setAccount(new Account(email, "com.google"))
            .setRequestedScopes(scopes);
        if (serverClient != null) builder.requestOfflineAccess(serverClient, Boolean.TRUE.equals(call.getBoolean("forceRefreshToken", false)));
        var request = builder.build();
        var client = Identity.getAuthorizationClient(getActivity());
        String previousToken = call.getString("previousToken");
        var task = previousToken == null
            ? client.authorize(request)
            : client.clearToken(ClearTokenRequest.builder().setToken(previousToken).build())
                .continueWithTask(cleared -> {
                    cleared.getResult(ApiException.class);
                    return client.authorize(request);
                });
        task
            .addOnSuccessListener(result -> {
                if (!result.hasResolution()) {
                    resolve(call, result);
                } else if (Boolean.TRUE.equals(call.getBoolean("silent", false))) {
                    call.reject("Google authorization requires interaction");
                } else {
                    launchResolution(call, result.getPendingIntent().getIntentSender());
                }
            })
            .addOnFailureListener(error -> rejectAuthorization(call, error));
    }

    private static void rejectAuthorization(PluginCall call, Exception error) {
        if (error instanceof ApiException && call.getString("serverClientId") != null) {
            call.reject("Could not authorize Google access", "GOOGLE_STATUS_" + ((ApiException) error).getStatusCode());
        } else {
            call.reject("Could not authorize Google access", error);
        }
    }

    private void launchResolution(PluginCall call, IntentSender sender) {
        if (pendingResolution != null) {
            call.reject("Google authorization is already in progress");
            return;
        }
        if (resolutionLauncher == null) {
            resolutionLauncher = getActivity().getActivityResultRegistry().register(
                "iqra-google-authorization", new ActivityResultContracts.StartIntentSenderForResult(), result -> {
                    PluginCall pending = pendingResolution;
                    pendingResolution = null;
                    if (pending == null) return;
                    if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
                        pending.reject("Google authorization cancelled");
                        return;
                    }
                    try {
                        resolve(pending, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData()));
                    } catch (ApiException error) {
                        rejectAuthorization(pending, error);
                    }
                }
            );
        }
        pendingResolution = call;
        try {
            resolutionLauncher.launch(new IntentSenderRequest.Builder(sender).build());
        } catch (IllegalStateException error) {
            pendingResolution = null;
            call.reject("Could not open Google authorization", error);
        }
    }

    private void resolve(PluginCall call, AuthorizationResult result) {
        String token = result.getAccessToken();
        var scopes = call.getArray("scopes", new JSArray());
        for (int i = 0; i < scopes.length(); i++) {
            if (!result.getGrantedScopes().contains(scopes.optString(i))) {
                call.reject("Google did not grant the requested scopes", "GOOGLE_SCOPE");
                return;
            }
        }
        if (call.getString("serverClientId") != null) {
            String code = result.getServerAuthCode();
            if (code == null || code.isEmpty()) call.reject("Google did not return a server authorization code", "GOOGLE_NO_CODE");
            else call.resolve(new JSObject().put("code", code));
            return;
        }
        if (token == null || token.isEmpty()) {
            call.reject("Google did not return an access token");
            return;
        }
        call.resolve(new JSObject().put("token", token));
    }

    @Override
    protected void handleOnDestroy() {
        if (resolutionLauncher != null) resolutionLauncher.unregister();
        if (pendingResolution != null) pendingResolution.reject("Google authorization cancelled");
        pendingResolution = null;
    }
}
