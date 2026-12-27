package com.yeyu.app;

import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

// Keeps the process running while MainActivity's page writes a reply out of sight; the page does all the work.
// Android may refuse the service or take it back (data sync has a daily allowance): the reply then goes on unprotected.
public final class ReplyService extends Service {
    private static final String TAG = "ReplyService";
    // A connection that hangs must not keep the phone awake for good.
    private static final long WAKE_LOCK_MS = 60 * 60 * 1000L;
    private static ReplyNotifier.Conversation wanted;
    private static ReplyService running;
    private PowerManager.WakeLock wakeLock;

    // Main thread only. startService() rather than startForegroundService(): the app has just been on screen, so it is
    // allowed, and it carries no promise that would crash the app if the reply ends before the service is up.
    static void start(Context context, ReplyNotifier.Conversation conversation) {
        boolean pending = wanted != null;
        wanted = conversation;
        if (pending) return;
        try {
            context.startService(new Intent(context, ReplyService.class));
        } catch (RuntimeException refused) {
            wanted = null;
            Log.w(TAG, "Not started", refused);
        }
    }

    static void stop() {
        wanted = null;
        if (running != null) running.finish();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (wanted == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        // Leaving, returning and leaving again quickly can deliver two start commands to one instance.
        if (running == this) return START_NOT_STICKY;
        running = this;
        try {
            startForeground(ReplyNotifier.WRITING_ID, new ReplyNotifier(this).writing(wanted),
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            wakeLock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "yeyu:reply");
            wakeLock.acquire(WAKE_LOCK_MS);
        } catch (RuntimeException refused) {
            Log.w(TAG, "Not in the foreground", refused);
            stop();
        }
        return START_NOT_STICKY;
    }

    private void finish() {
        running = null;
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onTimeout(int startId, int type) {
        stop();
    }

    @Override public void onDestroy() {
        if (running == this) stop();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) {
        return null;
    }
}
