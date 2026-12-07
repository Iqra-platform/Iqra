package io.github.ibrahimdiab1.iqra;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayDeque;
import java.util.Queue;

@CapacitorPlugin(name = "IqraBookFiles")
public class BookFilesPlugin extends Plugin {

    private static final String PDF = "application/pdf";
    private static final String EPUB = "application/epub+zip";
    private final Queue<Uri> pending = new ArrayDeque<>();

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        String mime = intent.getType();
        if (mime != null && !PDF.equalsIgnoreCase(mime) && !EPUB.equalsIgnoreCase(mime)) return;
        Uri uri = intent.getData();
        if (!isContentUri(uri)) return;
        synchronized (pending) {
            pending.add(uri);
        }
        notifyListeners("bookOpened", new JSObject());
    }

    @PluginMethod
    public void takeOpened(PluginCall call) {
        Uri uri;
        synchronized (pending) {
            uri = pending.poll();
        }
        JSObject result = new JSObject();
        if (uri != null) result.put("file", describe(uri));
        call.resolve(result);
    }

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { PDF, EPUB });
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        // "From device" hides cloud sources such as Google Drive; without it the picker shows every source.
        if (call.getBoolean("localOnly", false)) intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
        try {
            startActivityForResult(call, intent, "picked");
        } catch (android.content.ActivityNotFoundException error) {
            call.reject("No document picker is available", error);
        }
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        bridge.execute(() -> resolveSelection(call, result));
    }

    private void resolveSelection(PluginCall call, ActivityResult result) {
        JSArray files = new JSArray();
        Intent data = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            ClipData selected = data.getClipData();
            if (selected != null) {
                for (int i = 0; i < selected.getItemCount(); i++) {
                    Uri uri = selected.getItemAt(i).getUri();
                    if (isContentUri(uri)) files.put(describe(uri));
                }
            } else if (isContentUri(data.getData())) {
                files.put(describe(data.getData()));
            }
        }
        JSObject response = new JSObject();
        response.put("files", files);
        call.resolve(response);
    }

    private boolean isContentUri(Uri uri) {
        return uri != null && "content".equals(uri.getScheme()) && uri.getAuthority() != null
            && !uri.getAuthority().equals(getContext().getPackageName() + ".fileprovider");
    }

    private JSObject describe(Uri uri) {
        String mime = null;
        try {
            mime = getContext().getContentResolver().getType(uri);
        } catch (RuntimeException ignored) {
            // The file extension can identify the format when the provider omits metadata.
        }
        String name = EPUB.equalsIgnoreCase(mime) ? "Book.epub" : "Book.pdf";
        try (Cursor cursor = getContext().getContentResolver().query(
            uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null
        )) {
            if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) name = cursor.getString(0);
        } catch (RuntimeException ignored) {
            // The provider may still serve the file without supplying metadata.
        }
        JSObject file = new JSObject();
        file.put("uri", uri.toString());
        file.put("name", name);
        if (mime != null) file.put("mimeType", mime);
        return file;
    }
}
