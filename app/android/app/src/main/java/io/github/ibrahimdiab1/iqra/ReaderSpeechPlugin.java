package io.github.ibrahimdiab1.iqra;

import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;
import java.util.UUID;

@CapacitorPlugin(name = "ReaderSpeech")
public class ReaderSpeechPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private TextToSpeech engine;
    private PluginCall active;
    private String utteranceId;
    private boolean ready;

    @PluginMethod
    public void speak(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            stopActive();
            active = call;
            if (ready) {
                readActive();
            } else if (engine == null) {
                engine = new TextToSpeech(getContext(), status -> main.post(() -> {
                    if (engine == null) return;
                    if (status != TextToSpeech.SUCCESS) {
                        finish(false);
                        engine.shutdown();
                        engine = null;
                        return;
                    }
                    ready = true;
                    engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String id) {}

                        @Override
                        public void onDone(String id) {
                            complete(id, true);
                        }

                        @Override
                        public void onError(String id) {
                            complete(id, false);
                        }
                    });
                    readActive();
                }));
            }
        });
    }

    private void readActive() {
        if (active == null) return;
        String text = active.getString("text", "");
        String language = active.getString("language", "en-US");
        if (text.isEmpty() || text.length() > TextToSpeech.getMaxSpeechInputLength()
            || engine.setLanguage(Locale.forLanguageTag(language)) < TextToSpeech.LANG_AVAILABLE) {
            finish(false);
            return;
        }
        utteranceId = UUID.randomUUID().toString();
        if (engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId) == TextToSpeech.ERROR) finish(false);
    }

    private void complete(String id, boolean success) {
        getActivity().runOnUiThread(() -> {
            if (id.equals(utteranceId)) finish(success);
        });
    }

    private void finish(boolean success) {
        PluginCall call = active;
        active = null;
        utteranceId = null;
        if (call == null) return;
        if (success) call.resolve();
        else call.reject("No speech voice is available for this text.");
    }

    private void stopActive() {
        if (ready) engine.stop();
        finish(true);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            stopActive();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        stopActive();
        ready = false;
        if (engine != null) {
            engine.shutdown();
            engine = null;
        }
    }
}
