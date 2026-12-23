package com.teachme.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

/**
 * Foreground service required by Android 10+ (API 29-36) before obtaining a MediaProjection
 * for native live screen sharing inside Teach Me.
 */
public class ScreenCaptureService extends Service {
    public interface ReadyCallback {
        void onReady(boolean ok);
    }

    public static final String CHANNEL_ID = "teachme_screen_share";
    private static final int NOTIFICATION_ID = 4102;
    private static volatile ReadyCallback pendingCallback;

    public static void setReadyCallback(@Nullable ReadyCallback callback) {
        pendingCallback = callback;
    }

    private static void dispatchReady(final boolean ok) {
        final ReadyCallback cb = pendingCallback;
        pendingCallback = null;
        if (cb != null) {
            new Handler(Looper.getMainLooper()).post(() -> cb.onReady(ok));
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                    .setContentTitle("Teach Me")
                    .setContentText("Screen sharing is active")
                    .setSmallIcon(R.mipmap.appteachme)
                    .setOngoing(true)
                    .setPriority(NotificationCompat.PRIORITY_LOW)
                    .build();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            dispatchReady(true);
            return START_NOT_STICKY;
        } catch (Exception e) {
            e.printStackTrace();
            dispatchReady(false);
            stopSelf();
            return START_NOT_STICKY;
        }
    }

    @Override
    public void onDestroy() {
        stopForeground(true);
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Screen Sharing",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Active during Teach Me live screen sharing");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }
}
