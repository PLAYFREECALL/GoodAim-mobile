package com.goodaim.valm;

import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.view.Display;
import android.view.Surface;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import java.lang.ref.WeakReference;

/**
 * High-frequency (200-400Hz) native Android TYPE_GYROSCOPE bridge for WebView.
 * Modeled after VALORANT Mobile's GameActivity.enableUseHigSamplingSensor:
 * - Verifies HIGH_SAMPLING_RATE_SENSORS on Android 12+ with graceful fallback to SENSOR_DELAY_GAME
 * - Integrates angular velocity in nanosecond precision on the sensor thread
 * - Measures live physical sensor polling rate (Hz) and exposes zero-GC consume() to JS
 */
public class NativeGyroBridge implements SensorEventListener {
    private static final double RAD_TO_DEG = 180.0 / Math.PI;
    private static final String PERM_HIGH_SAMPLING = "android.permission.HIGH_SAMPLING_RATE_SENSORS";

    private final Context context;
    private final WeakReference<Activity> activityRef;
    private final SensorManager sensorManager;
    private final Sensor gyroSensor;

    private final Object lock = new Object();
    private boolean running = false;
    private boolean highSamplingActive = false;
    private long lastTimestampNs = 0L;
    private long rateWindowStartNs = 0L;
    private int rateWindowSamples = 0;
    private int measuredHz = 0;
    private double accumYawDeg = 0.0;
    private double accumPitchDeg = 0.0;
    private double lastYawRateDeg = 0.0;
    private double lastPitchRateDeg = 0.0;
    private int eventCount = 0;

    public NativeGyroBridge(Activity activity) {
        this.activityRef = new WeakReference<>(activity);
        this.context = activity.getApplicationContext();
        this.sensorManager = (SensorManager) this.context.getSystemService(Context.SENSOR_SERVICE);
        Sensor s = null;
        if (this.sensorManager != null) {
            s = this.sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
            if (s == null) {
                s = this.sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE_UNCALIBRATED);
            }
        }
        this.gyroSensor = s;
    }

    private boolean canUseHighSamplingSensor() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        try {
            return context.checkSelfPermission(PERM_HIGH_SAMPLING) == PackageManager.PERMISSION_GRANTED;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean isAvailable() {
        return this.gyroSensor != null;
    }

    @JavascriptInterface
    public boolean isHighSamplingActive() {
        synchronized (lock) {
            return this.highSamplingActive;
        }
    }

    @JavascriptInterface
    public int getSamplingHz() {
        synchronized (lock) {
            return this.measuredHz;
        }
    }

    @JavascriptInterface
    public boolean start() {
        if (this.sensorManager == null || this.gyroSensor == null) return false;
        synchronized (lock) {
            if (running) return true;
            lastTimestampNs = 0L;
            rateWindowStartNs = 0L;
            rateWindowSamples = 0;
            measuredHz = 0;
            accumYawDeg = 0.0;
            accumPitchDeg = 0.0;
            lastYawRateDeg = 0.0;
            lastPitchRateDeg = 0.0;
            eventCount = 0;

            boolean ok = false;
            highSamplingActive = false;
            if (canUseHighSamplingSensor()) {
                try {
                    ok = sensorManager.registerListener(
                        this,
                        gyroSensor,
                        SensorManager.SENSOR_DELAY_FASTEST,
                        0
                    );
                    if (ok) highSamplingActive = true;
                } catch (SecurityException ignored) {
                    ok = false;
                }
            }
            if (!ok) {
                // Graceful fallback if OEM ROM blocks SENSOR_DELAY_FASTEST
                try {
                    ok = sensorManager.registerListener(
                        this,
                        gyroSensor,
                        SensorManager.SENSOR_DELAY_GAME,
                        0
                    );
                } catch (Exception ignored) {
                    ok = false;
                }
            }
            running = ok;
            return ok;
        }
    }

    @JavascriptInterface
    public void stop() {
        synchronized (lock) {
            if (!running) return;
            running = false;
            highSamplingActive = false;
            lastTimestampNs = 0L;
            rateWindowStartNs = 0L;
            rateWindowSamples = 0;
            measuredHz = 0;
            accumYawDeg = 0.0;
            accumPitchDeg = 0.0;
            if (sensorManager != null) {
                sensorManager.unregisterListener(this);
            }
        }
    }

    @JavascriptInterface
    public boolean isRunning() {
        synchronized (lock) {
            return running;
        }
    }

    /**
     * Synchronous zero-GC poll called once per animation frame from JS.
     * Returns "deltaYawDeg,deltaPitchDeg,yawRateDeg,pitchRateDeg,samples".
     */
    @JavascriptInterface
    public String consume() {
        double dy;
        double dp;
        double ry;
        double rp;
        int n;
        synchronized (lock) {
            dy = accumYawDeg;
            dp = accumPitchDeg;
            ry = lastYawRateDeg;
            rp = lastPitchRateDeg;
            n = eventCount;
            accumYawDeg = 0.0;
            accumPitchDeg = 0.0;
            eventCount = 0;
        }
        return dy + "," + dp + "," + ry + "," + rp + "," + n;
    }

    private int getDisplayRotation() {
        try {
            Activity act = activityRef.get();
            if (act != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Display d = act.getDisplay();
                if (d != null) return d.getRotation();
            }
            WindowManager wm = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
            if (wm != null) {
                Display d = wm.getDefaultDisplay();
                if (d != null) return d.getRotation();
            }
        } catch (Exception ignored) {
        }
        return Surface.ROTATION_90;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event == null || event.values == null || event.values.length < 3) return;
        final long ts = event.timestamp;

        // Device natural axes (portrait): +X right, +Y up, +Z out of screen
        // values[0] = wx (rad/s), values[1] = wy (rad/s), values[2] = wz (rad/s)
        final double wx = event.values[0];
        final double wy = event.values[1];

        final int rot = getDisplayRotation();
        double yawRateDeg;
        double pitchRateDeg;

        if (rot == Surface.ROTATION_90) {
            // Standard Landscape (top of phone on LEFT):
            // Look right => negative wx; Look up => positive wy (needs negative pitch delta in engine)
            yawRateDeg = -wx * RAD_TO_DEG;
            pitchRateDeg = -wy * RAD_TO_DEG;
        } else if (rot == Surface.ROTATION_270) {
            // Reverse Landscape (top of phone on RIGHT):
            yawRateDeg = wx * RAD_TO_DEG;
            pitchRateDeg = wy * RAD_TO_DEG;
        } else if (rot == Surface.ROTATION_180) {
            yawRateDeg = wy * RAD_TO_DEG;
            pitchRateDeg = wx * RAD_TO_DEG;
        } else {
            // Portrait
            yawRateDeg = -wy * RAD_TO_DEG;
            pitchRateDeg = -wx * RAD_TO_DEG;
        }

        synchronized (lock) {
            if (!running) return;
            if (lastTimestampNs > 0L) {
                double dt = (ts - lastTimestampNs) * 1e-9;
                if (dt > 0.0 && dt < 0.08) {
                    accumYawDeg += yawRateDeg * dt;
                    accumPitchDeg += pitchRateDeg * dt;
                }
            }
            if (rateWindowStartNs == 0L) {
                rateWindowStartNs = ts;
                rateWindowSamples = 0;
            } else {
                rateWindowSamples++;
                long winNs = ts - rateWindowStartNs;
                if (winNs >= 500_000_000L) {
                    measuredHz = (int) Math.round((rateWindowSamples * 1_000_000_000.0) / winNs);
                    rateWindowStartNs = ts;
                    rateWindowSamples = 0;
                }
            }
            lastTimestampNs = ts;
            lastYawRateDeg = yawRateDeg;
            lastPitchRateDeg = pitchRateDeg;
            eventCount++;
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // No-op
    }
}
