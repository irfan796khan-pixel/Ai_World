package com.aiworld.app;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONObject;

/** PHONE_APP_V1: AI World on the phone. The room runs in a WebView from the app's own files; her brain (phone_brain.js)
 *  talks to Gemini / Groq / Vercel with the keys saved in the app. Mic for Live chat, Android voice for everything else. */
public class MainActivity extends Activity {
    private WebView web;
    private TextToSpeech tts;
    private PermissionRequest pendingMic;
    // NATIVE_NET_V1 (29 Nov): Grok (Vercel) and Groq calls go through Android, not the WebView. Their error replies have no
    // CORS header, so the WebView only said "Failed to fetch" and hid the real reason (bad key, no credit...). Android has no CORS.
    private final ConcurrentHashMap<String, HttpURLConnection> nets = new ConcurrentHashMap<>();
    private void netRun(String id, String url, String method, String headersJson, String body) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            nets.put(id, c);
            c.setRequestMethod(method); c.setConnectTimeout(20000); c.setReadTimeout(120000);
            c.setRequestProperty("User-Agent", "AI-World/1.0");
            JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
            for (Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); c.setRequestProperty(k, h.getString(k)); }
            if (body != null && !body.isEmpty()) {
                c.setDoOutput(true);
                try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
            }
            int code = c.getResponseCode();
            String ct = c.getContentType();
            js("window.__netEvent && __netEvent('" + id + "','status'," + code + "," + JSONObject.quote(ct == null ? "" : ct) + ")");
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) {
                InputStreamReader r = new InputStreamReader(in, StandardCharsets.UTF_8);
                char[] buf = new char[8192]; int n;
                while ((n = r.read(buf)) > 0) js("window.__netEvent && __netEvent('" + id + "','chunk'," + JSONObject.quote(new String(buf, 0, n)) + ")");
            }
            js("window.__netEvent && __netEvent('" + id + "','end')");
        } catch (Exception e) {
            if (nets.containsKey(id)) js("window.__netEvent && __netEvent('" + id + "','error'," + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
        } finally { nets.remove(id); if (c != null) c.disconnect(); }
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return loader.shouldInterceptRequest(r.getUrl()); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(() -> {
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    } else { pendingMic = req; requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 7); }
                });
            }
        });
        tts = new TextToSpeech(this, status -> { if (status == TextToSpeech.SUCCESS) tts.setLanguage(Locale.US); });
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { js("window.__ttsEvent && __ttsEvent('" + id + "','start')"); }
            @Override public void onDone(String id) { js("window.__ttsEvent && __ttsEvent('" + id + "','end')"); }
            @Override public void onError(String id) { js("window.__ttsEvent && __ttsEvent('" + id + "','end')"); }
        });
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface public void speak(String id, String text, float rate, float pitch) {
                tts.setSpeechRate(rate); tts.setPitch(pitch);
                tts.speak(text, TextToSpeech.QUEUE_ADD, null, id);
            }
            @JavascriptInterface public void stop() { tts.stop(); }
        }, "AndroidTTS");
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface public void start(final String id, final String url, final String method, final String headers, final String body) {
                new Thread(() -> netRun(id, url, method, headers, body)).start();
            }
            @JavascriptInterface public void cancel(String id) { HttpURLConnection c = nets.remove(id); if (c != null) new Thread(c::disconnect).start(); }
        }, "AndroidNet");
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 7);
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html");
    }

    private void js(final String code) { runOnUiThread(() -> web.evaluateJavascript(code, null)); }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        if (pendingMic != null) {
            if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) pendingMic.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else pendingMic.deny();
            pendingMic = null;
        }
    }
    @Override public void onWindowFocusChanged(boolean f) {
        super.onWindowFocusChanged(f);
        if (f) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onDestroy() { if (tts != null) tts.shutdown(); super.onDestroy(); }
}
