package com.goodaim.valm;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private NativeGyroBridge gyroBridge;
    private NativeDeviceBridge deviceBridge;
    private boolean resumeGyroOnForeground = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Allow automatic 180° flipping between landscape-left and landscape-right
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        gyroBridge = new NativeGyroBridge(this);
        deviceBridge = new NativeDeviceBridge(this);

        WebView webView = (this.bridge != null) ? this.bridge.getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(gyroBridge, "NativeGyro");
            webView.addJavascriptInterface(deviceBridge, "NativeDevice");
        }

        // Apply VALORANT Mobile-style immersive sticky fullscreen, cutout safezone & max refresh rate
        deviceBridge.applyImmersiveFullscreen(this, webView);
        deviceBridge.attachCutoutInsetsListener(this, webView);
        deviceBridge.setTargetRefreshRate(0);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && deviceBridge != null) {
            WebView webView = (this.bridge != null) ? this.bridge.getWebView() : null;
            deviceBridge.applyImmersiveFullscreen(this, webView);
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (deviceBridge != null) {
            WebView webView = (this.bridge != null) ? this.bridge.getWebView() : null;
            deviceBridge.updateCutoutSafeInsets(this, webView);
        }
    }

    @Override
    public void onPause() {
        if (gyroBridge != null && gyroBridge.isRunning()) {
            resumeGyroOnForeground = true;
            gyroBridge.stop();
        }
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (deviceBridge != null) {
            WebView webView = (this.bridge != null) ? this.bridge.getWebView() : null;
            deviceBridge.applyImmersiveFullscreen(this, webView);
            deviceBridge.reapplyRefreshRate();
        }
        if (gyroBridge != null && resumeGyroOnForeground) {
            resumeGyroOnForeground = false;
            gyroBridge.start();
        }
    }

    @Override
    public void onDestroy() {
        if (gyroBridge != null) {
            gyroBridge.stop();
        }
        super.onDestroy();
    }
}
