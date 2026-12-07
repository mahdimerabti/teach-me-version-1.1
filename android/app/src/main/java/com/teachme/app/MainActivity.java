package com.teachme.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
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
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int WEBRTC_PERMISSION_REQUEST_CODE = 1001;
    private static final String CUSTOM_SCHEME = "com.teachme.app";
    private static final String CLEAN_CHROME_USER_AGENT =
            "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.82 Mobile Safari/537.36";

    private final List<PermissionRequest> pendingWebPermissionRequests = new ArrayList<>();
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
            boolean shouldRequest;
            synchronized (pendingWebPermissionRequests) {
                pendingWebPermissionRequests.add(request);
                shouldRequest = pendingWebPermissionRequests.size() == 1;
            }
            if (shouldRequest) {
                ActivityCompat.requestPermissions(
                        this,
                        missingPermissions.toArray(new String[0]),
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
            List<PermissionRequest> drained;
            synchronized (pendingWebPermissionRequests) {
                if (pendingWebPermissionRequests.isEmpty()) {
                    return;
                }
                drained = new ArrayList<>(pendingWebPermissionRequests);
                pendingWebPermissionRequests.clear();
            }
            for (PermissionRequest req : drained) {
                if (req != null) {
                    grantAuthorizedWebResources(req);
                }
            }
        }
    }
}
