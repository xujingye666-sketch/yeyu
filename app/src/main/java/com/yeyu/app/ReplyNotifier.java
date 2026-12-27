package com.yeyu.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

// Every notification of the app. The texts are fixed: which character, which conversation or what was written is
// never shown, on the lock screen or anywhere else.
final class ReplyNotifier {
    static final int WRITING_ID = 1;
    private static final int RESULT_ID = 2;
    private static final String WRITING_CHANNEL = "reply_writing";
    private static final String RESULT_CHANNEL = "reply_result";
    private static final String EXTRA_CHARACTER = "replyCharacter";
    private static final String EXTRA_SESSION = "replySession";

    // The conversation a reply belongs to, by the ids the page gave it.
    static final class Conversation {
        final String characterId, sessionId;

        Conversation(String characterId, String sessionId) {
            this.characterId = characterId;
            this.sessionId = sessionId;
        }

        static Conversation of(Intent intent) {
            String character = intent == null ? null : intent.getStringExtra(EXTRA_CHARACTER);
            String session = intent == null ? null : intent.getStringExtra(EXTRA_SESSION);
            return character == null || session == null ? null : new Conversation(character, session);
        }
    }

    private final Context context;
    private final NotificationManager manager;

    ReplyNotifier(Context context) {
        this.context = context;
        manager = context.getSystemService(NotificationManager.class);
        NotificationChannel writing = new NotificationChannel(WRITING_CHANNEL,
                context.getString(R.string.reply_channel_writing), NotificationManager.IMPORTANCE_LOW);
        writing.setShowBadge(false);
        manager.createNotificationChannel(writing);
        manager.createNotificationChannel(new NotificationChannel(RESULT_CHANNEL,
                context.getString(R.string.reply_channel_result), NotificationManager.IMPORTANCE_DEFAULT));
    }

    // Whether a result would really appear: the permission and the channel are both the user's to turn off.
    boolean allowed() {
        return manager.areNotificationsEnabled()
                && manager.getNotificationChannel(RESULT_CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    Notification writing(Conversation conversation) {
        return builder(WRITING_CHANNEL, R.string.reply_writing, WRITING_ID, conversation)
                .setOngoing(true)
                .setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
                .build();
    }

    void showResult(boolean saved, Conversation conversation) {
        manager.notify(RESULT_ID, builder(RESULT_CHANNEL, saved ? R.string.reply_saved : R.string.reply_failed,
                RESULT_ID, conversation).setAutoCancel(true).build());
    }

    void clearResult() {
        manager.cancel(RESULT_ID);
    }

    private Notification.Builder builder(String channel, int title, int request, Conversation conversation) {
        Intent open = new Intent(context, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(EXTRA_CHARACTER, conversation.characterId)
                .putExtra(EXTRA_SESSION, conversation.sessionId);
        return new Notification.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_reply)
                .setContentTitle(context.getString(title))
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(PendingIntent.getActivity(context, request, open,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    }
}
