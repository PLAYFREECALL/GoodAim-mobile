package com.goodaim.valm;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.DisplayCutout;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Native Android hardware & display bridge modeled after VALORANT Mobile's GameActivity:
 * 1. Native 90Hz / 120Hz / 144Hz Display.Mode refresh rate unlocking (preferredDisplayModeId)
 * 2. Edge-to-edge IMMERSIVE_STICKY fullscreen + DisplayCutout safezone CSS variable injection
 * 3. Two-tier Tactical Haptics (zero-latency View haptic tap + amplitude-controlled VibrationEffect)
 * 4. Sustained Performance Mode & live thermal status readout
 * 5. Zero-permission MediaStore PNG Gallery export for Tactical Result Cards
 */
public class NativeDeviceBridge {
    private static final int IMMERSIVE_STICKY_FLAGS =
        View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;

    private final WeakReference<Activity> activityRef;
    private final Context appContext;
    private final Vibrator vibrator;
    private final PowerManager powerManager;

    private volatile float safeLeftCss = 0f;
    private volatile float safeTopCss = 0f;
    private volatile float safeRightCss = 0f;
    private volatile float safeBottomCss = 0f;
    private volatile int requestedRefreshHz = 0; // 0 = maximum native refresh rate
    private volatile boolean sustainedModeEnabled = false;

    public NativeDeviceBridge(Activity activity) {
        this.activityRef = new WeakReference<>(activity);
        this.appContext = activity.getApplicationContext();
        this.powerManager = (PowerManager) appContext.getSystemService(Context.POWER_SERVICE);

        Vibrator vib = null;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) appContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) vib = vm.getDefaultVibrator();
            } else {
                vib = (Vibrator) appContext.getSystemService(Context.VIBRATOR_SERVICE);
            }
        } catch (Exception ignored) {
        }
        this.vibrator = vib;
    }

    // -------------------------------------------------------------------------
    // 1. Native High Refresh Rate Display Mode (60 / 90 / 120 / 144 Hz)
    // -------------------------------------------------------------------------

    private Display getActiveDisplay(Activity act) {
        if (act == null) return null;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Display d = act.getDisplay();
                if (d != null) return d;
            }
            WindowManager wm = act.getWindowManager();
            if (wm != null) return wm.getDefaultDisplay();
        } catch (Exception ignored) {
        }
        return null;
    }

    @JavascriptInterface
    public String getSupportedRefreshRates() {
        Activity act = activityRef.get();
        Display display = getActiveDisplay(act);
        if (display == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return "60";
        }
        try {
            Display.Mode current = display.getMode();
            Display.Mode[] modes = display.getSupportedModes();
            Set<Integer> rates = new HashSet<>();
            for (Display.Mode m : modes) {
                if (m.getPhysicalWidth() == current.getPhysicalWidth()
                        && m.getPhysicalHeight() == current.getPhysicalHeight()) {
                    rates.add(Math.round(m.getRefreshRate()));
                }
            }
            if (rates.isEmpty()) {
                rates.add(Math.round(current.getRefreshRate()));
            }
            List<Integer> sorted = new ArrayList<>(rates);
            Collections.sort(sorted);
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < sorted.size(); i++) {
                if (i > 0) sb.append(',');
                sb.append(sorted.get(i));
            }
            return sb.toString();
        } catch (Exception e) {
            return "60";
        }
    }

    @JavascriptInterface
    public float getCurrentRefreshRate() {
        Activity act = activityRef.get();
        Display display = getActiveDisplay(act);
        if (display == null) return 60f;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                return display.getMode().getRefreshRate();
            }
            return display.getRefreshRate();
        } catch (Exception e) {
            return 60f;
        }
    }

    @JavascriptInterface
    public boolean setTargetRefreshRate(final int targetHz) {
        this.requestedRefreshHz = targetHz;
        final Activity act = activityRef.get();
        if (act == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return false;

        Display display = getActiveDisplay(act);
        if (display == null) return false;

        try {
            Display.Mode current = display.getMode();
            Display.Mode[] modes = display.getSupportedModes();
            Display.Mode best = current;
            float bestScore = Float.MAX_VALUE;
            float maxRate = current.getRefreshRate();

            for (Display.Mode m : modes) {
                if (m.getPhysicalWidth() != current.getPhysicalWidth()
                        || m.getPhysicalHeight() != current.getPhysicalHeight()) {
                    continue;
                }
                float r = m.getRefreshRate();
                if (targetHz <= 0) {
                    // 0 = Unlock highest native display refresh rate
                    if (r > maxRate) {
                        maxRate = r;
                        best = m;
                    }
                } else {
                    float diff = Math.abs(r - targetHz);
                    // Slight preference for modes >= targetHz when equally close
                    float penalty = r < targetHz - 1f ? diff + 2f : diff;
                    if (penalty < bestScore) {
                        bestScore = penalty;
                        best = m;
                    }
                }
            }

            final int modeId = best.getModeId();
            act.runOnUiThread(() -> {
                try {
                    Window w = act.getWindow();
                    if (w == null) return;
                    WindowManager.LayoutParams lp = w.getAttributes();
                    if (lp.preferredDisplayModeId != modeId) {
                        lp.preferredDisplayModeId = modeId;
                        w.setAttributes(lp);
                    }
                } catch (Exception ignored) {
                }
            });
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public void reapplyRefreshRate() {
        setTargetRefreshRate(this.requestedRefreshHz);
    }

    // -------------------------------------------------------------------------
    // 2. Edge-to-Edge Immersive Fullscreen & DisplayCutout Safezone
    // -------------------------------------------------------------------------

    public void applyImmersiveFullscreen(Activity act, WebView webView) {
        if (act == null) return;
        try {
            Window window = act.getWindow();
            if (window == null) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams lp = window.getAttributes();
                if (lp.layoutInDisplayCutoutMode
                        != WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES) {
                    lp.layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                    window.setAttributes(lp);
                }
            }

            View decor = window.getDecorView();
            if (decor != null) {
                decor.setSystemUiVisibility(IMMERSIVE_STICKY_FLAGS);
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                window.setDecorFitsSystemWindows(false);
                WindowInsetsController controller = window.getInsetsController();
                if (controller != null) {
                    controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                    controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    );
                }
            }

            updateCutoutSafeInsets(act, webView);
        } catch (Exception ignored) {
        }
    }

    public void attachCutoutInsetsListener(final Activity act, final WebView webView) {
        if (act == null) return;
        View decor = act.getWindow() != null ? act.getWindow().getDecorView() : null;
        if (decor == null) return;

        decor.setOnApplyWindowInsetsListener((v, insets) -> {
            captureInsetsFromWindowInsets(act, insets, webView);
            return insets;
        });
    }

    public void updateCutoutSafeInsets(Activity act, WebView webView) {
        if (act == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return;
        try {
            View decor = act.getWindow() != null ? act.getWindow().getDecorView() : null;
            if (decor == null) return;
            WindowInsets insets = decor.getRootWindowInsets();
            if (insets != null) {
                captureInsetsFromWindowInsets(act, insets, webView);
            }
        } catch (Exception ignored) {
        }
    }

    private void captureInsetsFromWindowInsets(Activity act, WindowInsets insets, WebView webView) {
        if (insets == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return;
        try {
            DisplayCutout cutout = insets.getDisplayCutout();
            DisplayMetrics dm = act.getResources().getDisplayMetrics();
            float density = dm != null && dm.density > 0f ? dm.density : 1f;

            if (cutout != null) {
                safeLeftCss = Math.round(cutout.getSafeInsetLeft() / density);
                safeTopCss = Math.round(cutout.getSafeInsetTop() / density);
                safeRightCss = Math.round(cutout.getSafeInsetRight() / density);
                safeBottomCss = Math.round(cutout.getSafeInsetBottom() / density);
            } else {
                safeLeftCss = 0f;
                safeTopCss = 0f;
                safeRightCss = 0f;
                safeBottomCss = 0f;
            }

            if (webView != null) {
                final String js = String.format(
                    Locale.US,
                    "(function(){var r=document.documentElement.style;"
                        + "r.setProperty('--safe-left','%.0fpx');"
                        + "r.setProperty('--safe-top','%.0fpx');"
                        + "r.setProperty('--safe-right','%.0fpx');"
                        + "r.setProperty('--safe-bottom','%.0fpx');})();",
                    safeLeftCss,
                    safeTopCss,
                    safeRightCss,
                    safeBottomCss
                );
                webView.post(() -> {
                    try {
                        webView.evaluateJavascript(js, null);
                    } catch (Exception ignored) {
                    }
                });
            }
        } catch (Exception ignored) {
        }
    }

    @JavascriptInterface
    public String getSafeInsetsJson() {
        return String.format(
            Locale.US,
            "{\"left\":%.0f,\"top\":%.0f,\"right\":%.0f,\"bottom\":%.0f}",
            safeLeftCss,
            safeTopCss,
            safeRightCss,
            safeBottomCss
        );
    }

    // -------------------------------------------------------------------------
    // 3. Tactical Combat Haptics (Zero-latency View tap + Amplitude Vibration)
    // -------------------------------------------------------------------------

    @JavascriptInterface
    public boolean isHapticsSupported() {
        return vibrator != null && vibrator.hasVibrator();
    }

    @JavascriptInterface
    public boolean hasAmplitudeControl() {
        if (vibrator == null || !vibrator.hasVibrator()) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return vibrator.hasAmplitudeControl();
        }
        return false;
    }

    @JavascriptInterface
    public void hapticTap() {
        final Activity act = activityRef.get();
        if (act != null) {
            act.runOnUiThread(() -> {
                try {
                    View decor = act.getWindow() != null ? act.getWindow().getDecorView() : null;
                    if (decor != null) {
                        decor.performHapticFeedback(
                            HapticFeedbackConstants.KEYBOARD_TAP,
                            HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING
                        );
                    }
                } catch (Exception ignored) {
                }
            });
            return;
        }
        hapticPulse(8, 70);
    }

    @JavascriptInterface
    public void hapticPulse(int durationMs, int amplitude) {
        if (vibrator == null || !vibrator.hasVibrator()) return;
        int dur = Math.max(4, Math.min(120, durationMs));
        int amp = Math.max(1, Math.min(255, amplitude));
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                int effAmp = vibrator.hasAmplitudeControl() ? amp : VibrationEffect.DEFAULT_AMPLITUDE;
                vibrator.vibrate(VibrationEffect.createOneShot(dur, effAmp));
            } else {
                vibrator.vibrate(dur);
            }
        } catch (Exception ignored) {
        }
    }

    @JavascriptInterface
    public void hapticDouble(int d1, int a1, int gapMs, int d2, int a2) {
        if (vibrator == null || !vibrator.hasVibrator()) return;
        int dur1 = Math.max(4, Math.min(80, d1));
        int dur2 = Math.max(4, Math.min(100, d2));
        int gap = Math.max(8, Math.min(80, gapMs));
        int amp1 = Math.max(1, Math.min(255, a1));
        int amp2 = Math.max(1, Math.min(255, a2));
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                long[] timings = new long[] { 0L, dur1, gap, dur2 };
                if (vibrator.hasAmplitudeControl()) {
                    int[] amps = new int[] { 0, amp1, 0, amp2 };
                    vibrator.vibrate(VibrationEffect.createWaveform(timings, amps, -1));
                } else {
                    vibrator.vibrate(VibrationEffect.createWaveform(timings, -1));
                }
            } else {
                vibrator.vibrate(new long[] { 0L, dur1, gap, dur2 }, -1);
            }
        } catch (Exception ignored) {
        }
    }

    // -------------------------------------------------------------------------
    // 4. Sustained Performance Mode & Thermal Readout
    // -------------------------------------------------------------------------

    @JavascriptInterface
    public boolean isSustainedPerformanceSupported() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && powerManager != null) {
            try {
                return powerManager.isSustainedPerformanceModeSupported();
            } catch (Exception ignored) {
            }
        }
        return false;
    }

    @JavascriptInterface
    public boolean setSustainedPerformanceMode(final boolean enable) {
        this.sustainedModeEnabled = enable;
        final Activity act = activityRef.get();
        if (act == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false;
        if (!isSustainedPerformanceSupported()) return false;
        act.runOnUiThread(() -> {
            try {
                Window w = act.getWindow();
                if (w != null) w.setSustainedPerformanceMode(enable);
            } catch (Exception ignored) {
            }
        });
        return true;
    }

    @JavascriptInterface
    public boolean isSustainedPerformanceEnabled() {
        return this.sustainedModeEnabled;
    }

    @JavascriptInterface
    public int getThermalStatus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && powerManager != null) {
            try {
                return powerManager.getCurrentThermalStatus();
            } catch (Exception ignored) {
            }
        }
        return 0;
    }

    // -------------------------------------------------------------------------
    // 5. Direct MediaStore Gallery PNG Saver (Result Share Card)
    // -------------------------------------------------------------------------

    @JavascriptInterface
    public boolean savePngToGallery(String base64Png, String fileName) {
        if (base64Png == null || base64Png.isEmpty()) return false;
        try {
            String clean = base64Png;
            int comma = clean.indexOf(',');
            if (comma >= 0) clean = clean.substring(comma + 1);
            byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
            if (bytes == null || bytes.length == 0) return false;

            String safeName = (fileName == null || fileName.isEmpty())
                ? "GoodAimValm_" + System.currentTimeMillis() + ".png"
                : fileName;
            if (!safeName.toLowerCase(Locale.US).endsWith(".png")) {
                safeName += ".png";
            }

            ContentResolver resolver = appContext.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
            values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(
                    MediaStore.Images.Media.RELATIVE_PATH,
                    Environment.DIRECTORY_PICTURES + "/GoodAimValm"
                );
                values.put(MediaStore.Images.Media.IS_PENDING, 1);
            }

            Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri == null) return false;

            try (OutputStream os = resolver.openOutputStream(uri)) {
                if (os == null) return false;
                os.write(bytes);
                os.flush();
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues done = new ContentValues();
                done.put(MediaStore.Images.Media.IS_PENDING, 0);
                resolver.update(uri, done, null, null);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
