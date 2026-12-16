package com.teachme.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public class MainActivity extends BridgeActivity {
    private static final int WEBRTC_PERMISSION_REQUEST_CODE = 1001;
    private static final String CUSTOM_SCHEME = "com.teachme.app";
    private static final String CLEAN_CHROME_USER_AGENT =
            "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.82 Mobile Safari/537.36";

    private final List<PermissionRequest> pendingWebPermissionRequests = new ArrayList<>();
    private final Set<String> requestedAndroidPermissions = new HashSet<>();
    private int activePermissionDialogCount = 0;
    private final ConcurrentHashMap<String, ActiveDownloadTransfer> activeDownloadTransfers = new ConcurrentHashMap<>();
    private int lastSafeTopDp = 0;
    private int lastSafeBottomDp = 0;
    private int lastSafeLeftDp = 0;
    private int lastSafeRightDp = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureEdgeToEdge();

        try {
            if (this.getBridge() != null && this.getBridge().getWebView() != null) {
                WebView webView = this.getBridge().getWebView();
                WebSettings settings = webView.getSettings();
                settings.setJavaScriptEnabled(true);
                settings.setDomStorageEnabled(true);
                settings.setAllowFileAccess(false);
                settings.setMediaPlaybackRequiresUserGesture(false);

                // Use clean Mobile Chrome User-Agent so Google OAuth never rejects with 403 disallowed_useragent
                settings.setUserAgentString(CLEAN_CHROME_USER_AGENT);

                // Native chunked file saver for Whiteboard PNG/PDF exports and Session Recordings
                webView.addJavascriptInterface(new TeachMeDownloadBridge(), "TeachMeDownload");

                CookieManager cookieManager = CookieManager.getInstance();
                cookieManager.setAcceptCookie(true);
                cookieManager.setAcceptThirdPartyCookies(webView, true);

                // Intercept OAuth deep link callbacks directly inside the WebView
                webView.setWebViewClient(new BridgeWebViewClient(this.getBridge()) {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        super.onPageFinished(view, url);
                        injectSafeAreaCssVars(view);
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        Uri uri = request != null ? request.getUrl() : null;
                        if (uri != null && isOAuthCallbackUri(uri)) {
                            deliverOAuthCallbackToWebView(uri);
                            return true;
                        }
                        return super.shouldOverrideUrlLoading(view, request);
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, String url) {
                        if (url != null) {
                            Uri uri = Uri.parse(url);
                            if (isOAuthCallbackUri(uri)) {
                                deliverOAuthCallbackToWebView(uri);
                                return true;
                            }
                        }
                        return super.shouldOverrideUrlLoading(view, url);
                    }
                });

                webView.setWebChromeClient(new BridgeWebChromeClient(this.getBridge()) {
                    @Override
                    public void onPermissionRequest(final PermissionRequest request) {
                        runOnUiThread(() -> handleWebViewPermissionRequest(request));
                    }
                });
            }
        } catch (Exception e) {
            e.printStackTrace();
        }

        handleDeepLinkIntent(getIntent());
    }

    /**
     * Enables true edge-to-edge rendering across Android API 24-36 (transparent status & navigation bars,
     * zero dark AppCompat letterbox bars) while preserving soft keyboard (IME) resize insets.
     */
    private void configureEdgeToEdge() {
        try {
            Window window = getWindow();
            if (window == null) return;
            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                window.setStatusBarContrastEnforced(false);
                window.setNavigationBarContrastEnforced(false);
            }

            View decorView = window.getDecorView();
            ViewCompat.setOnApplyWindowInsetsListener(decorView, (v, windowInsets) -> {
                Insets sysInsets = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                boolean keyboardVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());

                // Never add top/left/right/nav-bar padding to decorView (keeps true edge-to-edge);
                // only lift the WebView above the soft keyboard when IME is open.
                v.setPadding(0, 0, 0, keyboardVisible ? imeInsets.bottom : 0);

                float density = getResources().getDisplayMetrics().density;
                if (density <= 0f) density = 1f;
                lastSafeTopDp = Math.round(sysInsets.top / density);
                lastSafeBottomDp = keyboardVisible ? 0 : Math.round(sysInsets.bottom / density);
                lastSafeLeftDp = Math.round(sysInsets.left / density);
                lastSafeRightDp = Math.round(sysInsets.right / density);

                if (getBridge() != null && getBridge().getWebView() != null) {
                    injectSafeAreaCssVars(getBridge().getWebView());
                }

                return windowInsets;
            });
            ViewCompat.requestApplyInsets(decorView);
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private void injectSafeAreaCssVars(WebView webView) {
        if (webView == null) return;
        String js = "try{var r=document.documentElement.style;"
                + "r.setProperty('--tm-safe-top','" + lastSafeTopDp + "px');"
                + "r.setProperty('--tm-safe-bottom','" + lastSafeBottomDp + "px');"
                + "r.setProperty('--tm-safe-left','" + lastSafeLeftDp + "px');"
                + "r.setProperty('--tm-safe-right','" + lastSafeRightDp + "px');"
                + "}catch(e){}";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        // Capacitor's super.onNewIntent already delivers appUrlOpen for OAuth deep links;
        // do not reload the WebView mid-PKCE exchange.
        Uri data = intent != null ? intent.getData() : null;
        if (isOAuthCallbackUri(data)) {
            return;
        }
        handleDeepLinkIntent(intent);
    }

    private boolean isOAuthCallbackUri(Uri uri) {
        if (uri == null) return false;
        if (!CUSTOM_SCHEME.equalsIgnoreCase(uri.getScheme())) return false;
        String host = uri.getHost();
        return "login-callback".equalsIgnoreCase(host) || "google-auth".equalsIgnoreCase(host);
    }

    private void handleDeepLinkIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (isOAuthCallbackUri(data)) {
            deliverOAuthCallbackToWebView(data);
        }
    }

    /**
     * Extracts ?code=... or #access_token=... from the OAuth callback URI and loads the
     * in-app frontend with those tokens so Supabase automatically initializes the session
     * inside the app without leaving to an external browser.
     */
    private void deliverOAuthCallbackToWebView(final Uri callbackUri) {
        if (callbackUri == null) return;
        runOnUiThread(() -> {
            try {
                if (this.getBridge() == null || this.getBridge().getWebView() == null) return;
                WebView webView = this.getBridge().getWebView();

                String query = callbackUri.getEncodedQuery();
                String fragment = callbackUri.getEncodedFragment();

                StringBuilder suffix = new StringBuilder();
                if (query != null && !query.isEmpty()) {
                    suffix.append("?").append(query);
                }
                if (fragment != null && !fragment.isEmpty()) {
                    suffix.append("#").append(fragment);
                }

                String currentUrl = webView.getUrl();
                String baseUrl;
                if (currentUrl != null && currentUrl.startsWith("file:///android_asset/")) {
                    baseUrl = "file:///android_asset/index.html";
                } else {
                    String localUrl = this.getBridge().getLocalUrl();
                    baseUrl = (localUrl != null && !localUrl.isEmpty())
                            ? localUrl
                            : "file:///android_asset/index.html";
                }

                String targetUrl = baseUrl + suffix;
                webView.loadUrl(targetUrl);
            } catch (Exception e) {
                e.printStackTrace();
            }
        });
    }

    private boolean isTrustedMediaOrigin(Uri origin) {
        if (origin == null) return false;
        String scheme = origin.getScheme();
        String host = origin.getHost();
        if (!"https".equalsIgnoreCase(scheme) || host == null) return false;
        String h = host.toLowerCase();
        return h.equals("teachmelearn.netlify.app")
                || h.equals("teach-me-app-one.vercel.app")
                || h.equals("teach-me-web.vercel.app")
                || h.equals("meet.jit.si")
                || h.endsWith(".jit.si")
                || h.equals("localhost");
    }

    private void handleWebViewPermissionRequest(final PermissionRequest request) {
        if (request == null || !isTrustedMediaOrigin(request.getOrigin())) {
            if (request != null) request.deny();
            return;
        }

        List<String> missingPermissions = new ArrayList<>();

        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                        != PackageManager.PERMISSION_GRANTED) {
                    missingPermissions.add(Manifest.permission.CAMERA);
                }
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                        != PackageManager.PERMISSION_GRANTED) {
                    missingPermissions.add(Manifest.permission.RECORD_AUDIO);
                }
            }
        }

        if (missingPermissions.isEmpty()) {
            grantAuthorizedWebResources(request);
        } else {
            List<String> newlyNeededPermissions = new ArrayList<>();
            synchronized (pendingWebPermissionRequests) {
                pendingWebPermissionRequests.add(request);
                for (String perm : missingPermissions) {
                    if (requestedAndroidPermissions.add(perm)) {
                        newlyNeededPermissions.add(perm);
                    }
                }
                if (!newlyNeededPermissions.isEmpty()) {
                    activePermissionDialogCount++;
                }
            }
            if (!newlyNeededPermissions.isEmpty()) {
                ActivityCompat.requestPermissions(
                        this,
                        newlyNeededPermissions.toArray(new String[0]),
                        WEBRTC_PERMISSION_REQUEST_CODE
                );
            }
        }
    }

    private void grantAuthorizedWebResources(final PermissionRequest req) {
        List<String> allowed = new ArrayList<>();
        for (String resource : req.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
                    && ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                allowed.add(resource);
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)
                    && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                allowed.add(resource);
            }
        }
        if (!allowed.isEmpty()) {
            runOnUiThread(() -> req.grant(allowed.toArray(new String[0])));
        } else {
            runOnUiThread(req::deny);
        }
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode,
            @NonNull String[] permissions,
            @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);

        if (requestCode == WEBRTC_PERMISSION_REQUEST_CODE) {
            List<PermissionRequest> drained = new ArrayList<>();
            List<String> remainingToRequest = new ArrayList<>();
            synchronized (pendingWebPermissionRequests) {
                activePermissionDialogCount = Math.max(0, activePermissionDialogCount - 1);
                if (pendingWebPermissionRequests.isEmpty()) {
                    requestedAndroidPermissions.clear();
                    return;
                }
                for (String p : permissions) {
                    requestedAndroidPermissions.remove(p);
                }
                if (permissions.length == 0 && activePermissionDialogCount > 0) {
                    // Android rejected an overlapping request while an earlier dialog is still open
                    return;
                }
                if (permissions.length == 0 || requestedAndroidPermissions.isEmpty()) {
                    requestedAndroidPermissions.clear();
                    drained.addAll(pendingWebPermissionRequests);
                    pendingWebPermissionRequests.clear();
                } else if (activePermissionDialogCount > 0) {
                    // Another system permission dialog is still queued/active; wait for it to finish
                    return;
                } else {
                    for (String perm : new ArrayList<>(requestedAndroidPermissions)) {
                        if (ContextCompat.checkSelfPermission(this, perm) != PackageManager.PERMISSION_GRANTED) {
                            remainingToRequest.add(perm);
                        } else {
                            requestedAndroidPermissions.remove(perm);
                        }
                    }
                    if (remainingToRequest.isEmpty()) {
                        drained.addAll(pendingWebPermissionRequests);
                        pendingWebPermissionRequests.clear();
                    } else {
                        activePermissionDialogCount++;
                    }
                }
            }
            if (!remainingToRequest.isEmpty()) {
                ActivityCompat.requestPermissions(
                        this,
                        remainingToRequest.toArray(new String[0]),
                        WEBRTC_PERMISSION_REQUEST_CODE
                );
            }
            for (PermissionRequest req : drained) {
                if (req != null) {
                    grantAuthorizedWebResources(req);
                }
            }
        }
    }

    private static final class ActiveDownloadTransfer {
        final OutputStream outputStream;
        final Uri mediaStoreUri;
        final File legacyFile;
        final String fileName;

        ActiveDownloadTransfer(OutputStream outputStream, Uri mediaStoreUri, File legacyFile, String fileName) {
            this.outputStream = outputStream;
            this.mediaStoreUri = mediaStoreUri;
            this.legacyFile = legacyFile;
            this.fileName = fileName;
        }
    }

    private final class TeachMeDownloadBridge {
        @JavascriptInterface
        public String beginSaveFile(String rawFileName, String rawMimeType) {
            try {
                String safeName = (rawFileName == null || rawFileName.trim().isEmpty())
                        ? ("teachme-file-" + System.currentTimeMillis())
                        : rawFileName.replaceAll("[^a-zA-Z0-9._-]", "_");
                String safeMime = (rawMimeType == null || rawMimeType.trim().isEmpty())
                        ? "application/octet-stream"
                        : rawMimeType.trim();

                String transferId = UUID.randomUUID().toString();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/TeachMe");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return "";
                    OutputStream os = resolver.openOutputStream(uri);
                    if (os == null) {
                        resolver.delete(uri, null, null);
                        return "";
                    }
                    activeDownloadTransfers.put(transferId, new ActiveDownloadTransfer(os, uri, null, safeName));
                    return transferId;
                } else {
                    File dir = new File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                            "TeachMe"
                    );
                    if (!dir.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        dir.mkdirs();
                    }
                    File outFile = new File(dir, safeName);
                    OutputStream os = new FileOutputStream(outFile);
                    activeDownloadTransfers.put(transferId, new ActiveDownloadTransfer(os, null, outFile, safeName));
                    return transferId;
                }
            } catch (Exception e) {
                e.printStackTrace();
                return "";
            }
        }

        @JavascriptInterface
        public boolean appendSaveFileChunk(String transferId, String base64Chunk) {
            if (transferId == null || base64Chunk == null) return false;
            ActiveDownloadTransfer transfer = activeDownloadTransfers.get(transferId);
            if (transfer == null) return false;
            try {
                byte[] decoded = Base64.decode(base64Chunk, Base64.DEFAULT);
                transfer.outputStream.write(decoded);
                return true;
            } catch (Exception e) {
                e.printStackTrace();
                return false;
            }
        }

        @JavascriptInterface
        public boolean finishSaveFile(String transferId) {
            if (transferId == null) return false;
            ActiveDownloadTransfer transfer = activeDownloadTransfers.remove(transferId);
            if (transfer == null) return false;
            try {
                transfer.outputStream.flush();
                transfer.outputStream.close();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && transfer.mediaStoreUri != null) {
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.Downloads.IS_PENDING, 0);
                    getContentResolver().update(transfer.mediaStoreUri, done, null, null);
                } else if (transfer.legacyFile != null) {
                    MediaScannerConnection.scanFile(
                            MainActivity.this,
                            new String[]{transfer.legacyFile.getAbsolutePath()},
                            null,
                            null
                    );
                }
                final String savedName = transfer.fileName;
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Saved to Downloads/TeachMe: " + savedName,
                        Toast.LENGTH_LONG
                ).show());
                return true;
            } catch (Exception e) {
                e.printStackTrace();
                return false;
            }
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean keepOn) {
            runOnUiThread(() -> {
                try {
                    Window window = getWindow();
                    if (window == null) return;
                    if (keepOn) {
                        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else {
                        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                } catch (Exception e) {
                    e.printStackTrace();
                }
            });
        }

        @JavascriptInterface
        public void cancelSaveFile(String transferId) {
            if (transferId == null) return;
            ActiveDownloadTransfer transfer = activeDownloadTransfers.remove(transferId);
            if (transfer == null) return;
            try {
                transfer.outputStream.close();
            } catch (Exception ignored) {
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && transfer.mediaStoreUri != null) {
                    getContentResolver().delete(transfer.mediaStoreUri, null, null);
                } else if (transfer.legacyFile != null && transfer.legacyFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    transfer.legacyFile.delete();
                }
            } catch (Exception ignored) {
            }
        }
    }
}
