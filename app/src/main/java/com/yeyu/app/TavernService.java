package com.yeyu.app;

import android.content.Context;
import android.webkit.*;
import java.io.*;
import java.net.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** One application owns the collection and the network; a WebView only holds a seat. */
final class TavernService {
    static final String ORIGIN = "http://127.0.0.1:8000";
    private static TavernService instance;
    private final ExecutorService workers = Executors.newCachedThreadPool();
    private final String key = random();
    private final List<ServerSocket> doors = new ArrayList<>();
    private final TavernLibrary library;
    private final TavernRelay relay;
    private final TavernPages pages;

    static synchronized TavernService get(Context context) {
        if (instance == null) instance = new TavernService(context.getApplicationContext());
        return instance;
    }

    private TavernService(Context context) {
        library = new TavernLibrary(context);
        pages = new TavernPages(context.getAssets(), this);
        try {
            for (int i = 0; i < 5; i++)
                doors.add(new ServerSocket(0, 64, InetAddress.getByName("127.0.0.1")));
        } catch (IOException error) {
            for (ServerSocket door : doors) try { door.close(); } catch (IOException ignored) {}
            throw new IllegalStateException("无法启动本机服务", error);
        }
        relay = new TavernRelay(context.getCacheDir(), workers, doors);
        for (ServerSocket door : doors) workers.execute(() -> listen(door));
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                return pages.answer(request, null);
            }
        });
    }

    WebResourceResponse answer(WebResourceRequest request,String bridgeToken) {
        return pages.answer(request, request.isForMainFrame() ? bridgeToken : null);
    }

    static String random() {
        byte[] bytes = new byte[24];
        new SecureRandom().nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    String admit() throws JSONException {
        JSONArray lines = new JSONArray();
        for (ServerSocket door : doors) lines.put("http://" + host(door));
        String shelf = lines.remove(0).toString();
        return new JSONObject().put("key", key).put("seat", library.admit())
            .put("library", shelf).put("relay", lines).toString().replace("<", "\\u003c");
    }

    private String host(ServerSocket door) { return "127.0.0.1:" + door.getLocalPort(); }

    private void listen(ServerSocket door) {
        // Limit clients that have not authenticated, not active generations.
        Semaphore entering = new Semaphore(64);
        while (!door.isClosed()) {
            try {
                Socket client = door.accept();
                if (!entering.tryAcquire()) { client.close(); continue; }
                workers.execute(() -> {
                    try (Socket socket = client) {
                        TavernHttp request;
                        try {
                            socket.setSoTimeout(10000);
                            request = new TavernHttp(socket);
                            if (!request.authorized(host(door), key)) {
                                request.reply(403, ""); return;
                            }
                        } finally { entering.release(); }
                        socket.setSoTimeout(0);
                        if (request.preflight) request.reply(204, "");
                        else if (door == doors.get(0)) library.handle(request);
                        else relay.handle(request);
                    } catch (Exception disconnected) {
                        // No terminal chunk on failure after headers. Never log credentials or bodies.
                    }
                });
            } catch (IOException unavailable) {
                android.os.SystemClock.sleep(100);
            }
        }
    }
}
