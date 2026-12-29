package com.yeyu.app;

import okhttp3.*;
import org.json.*;
import javax.net.ssl.SSLException;
import javax.net.SocketFactory;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.GZIPInputStream;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Synchronous calls avoid the async dispatcher's per-host queue. EOF on the other half cancels a silent call. */
final class TavernRelay {
    // Probe transport liveness without imposing a deadline on model output.
    private static final class LiveSockets extends SocketFactory {
        private Socket live(Socket s) throws IOException {
            try { s.setKeepAlive(true); return s; }
            catch (IOException e) { s.close(); throw e; }
        }
        @Override public Socket createSocket() throws IOException { return live(new Socket()); }
        @Override public Socket createSocket(String h,int p) throws IOException { return live(new Socket(h,p)); }
        @Override public Socket createSocket(InetAddress h,int p) throws IOException { return live(new Socket(h,p)); }
        @Override public Socket createSocket(String h,int p,InetAddress l,int q) throws IOException {
            return live(new Socket(h,p,l,q));
        }
        @Override public Socket createSocket(InetAddress h,int p,InetAddress l,int q) throws IOException {
            return live(new Socket(h,p,l,q));
        }
    }
    /** What one call does to the wire. A reply may take forever to start, but getting through to the other side may not. */
    private static final class Wire extends okhttp3.EventListener {
        private static final ScheduledExecutorService CLOCK = Executors.newSingleThreadScheduledExecutor();
        private volatile ScheduledFuture<?> limit;
        volatile boolean dialled, connected, late;

        @Override public void connectStart(Call call,InetSocketAddress to,Proxy proxy) {
            dialled = true;
            stopClock();
            limit = CLOCK.schedule(() -> { late = true; call.cancel(); },20,TimeUnit.SECONDS);
        }
        @Override public void connectEnd(Call call,InetSocketAddress to,Proxy proxy,Protocol protocol) { stopClock(); }
        @Override public void connectFailed(Call call,InetSocketAddress to,Proxy proxy,Protocol protocol,IOException e) {
            stopClock();
        }
        @Override public void connectionAcquired(Call call,Connection connection) { connected = true; }
        /** On a connection kept from an earlier request, not one of its own. */
        boolean reused() { return connected && !dialled; }
        void stopClock() { if (limit != null) limit.cancel(false); }
    }

    private final OkHttpClient client = new OkHttpClient.Builder()
        .socketFactory(new LiveSockets()).pingInterval(60,TimeUnit.SECONDS)
        .eventListenerFactory(call -> call.request().tag(Wire.class))
        .followRedirects(false)
        .connectTimeout(10,TimeUnit.SECONDS).readTimeout(0,TimeUnit.SECONDS).writeTimeout(0,TimeUnit.SECONDS)
        .build();
    /** Tries the next address when one cannot be reached, but is never sent twice: the first may be answered already. */
    private static final class Once extends RequestBody {
        private final RequestBody body;
        Once(RequestBody body) { this.body = body; }
        @Override public MediaType contentType() { return null; }
        @Override public long contentLength() throws IOException { return body.contentLength(); }
        @Override public void writeTo(okio.BufferedSink out) throws IOException { body.writeTo(out); }
        @Override public boolean isOneShot() { return true; }
    }
    private static final List<String> CREDENTIALS = List.of("authorization","proxy-authorization","cookie",
        "x-api-key","x-goog-api-key","api-key");
    private final Executor executor;
    private final List<ServerSocket> doors;
    private final File cache;
    private static final Set<String> OMIT = Set.of("connection","transfer-encoding","content-length",
        "content-encoding","set-cookie","keep-alive","proxy-connection","upgrade","trailer","te");

    TavernRelay(File cache, Executor executor, List<ServerSocket> doors) {
        this.executor = executor;
        this.doors = doors;
        this.cache = cache;
        File[] files = cache.listFiles((folder,name) -> name.startsWith("relay-"));
        if (files != null) for (File f : files) f.delete();
    }

    private static final class Session {
        private boolean stopped;
        private Call active;
        synchronized void start(Call call) throws IOException {
            if (stopped) throw new IOException();
            active = call;
        }
        synchronized void cancel() {
            stopped = true;
            if (active != null) active.cancel();
        }
    }

    void handle(TavernHttp r) throws IOException {
        if (!r.path.equals("/relay")) { r.fail(404,"bad","没有这个入口"); return; }
        Session session = new Session();
        File upload = null;
        try {
            JSONObject meta = new JSONObject(new String(Base64.getUrlDecoder().decode(
                r.headers.getOrDefault("X-Yeyu-Request","")),UTF_8));
            String method = meta.getString("method");
            HttpUrl url = HttpUrl.get(meta.getString("url"));
            Headers.Builder headers = new Headers.Builder();
            JSONArray list = meta.getJSONArray("headers");
            for (int i=0;i<list.length();i++) {
                JSONArray pair = list.getJSONArray(i);
                String name = pair.getString(0).toLowerCase(Locale.ROOT);
                if (!OMIT.contains(name) && !name.equals("host") && !name.equals("accept-encoding")) {
                    String value = pair.getString(1);
                    // Non-ASCII values need OkHttp's relaxed path, never its unchecked control characters.
                    for (int j=0;j<value.length();j++) {
                        char ch = value.charAt(j);
                        if ((ch < 32 && ch != '\t') || ch == 127 || ch > 255) throw new IllegalArgumentException();
                    }
                    headers.addUnsafeNonAscii(name,value);
                }
            }
            headers.set("User-Agent",r.headers.getOrDefault("User-Agent","Android"));
            headers.set("Accept-Encoding","identity");
            RequestBody body = null;
            if (r.length > 0) {
                upload = File.createTempFile("relay-",null,cache);
                try (OutputStream out = new FileOutputStream(upload)) { TavernHttp.copy(r.in,out,r.length); }
                body = new Once(RequestBody.create(upload,null));
            } else if (!method.equals("GET") && !method.equals("HEAD")) body = new Once(RequestBody.create(new byte[0],null));
            Request request = new Request.Builder().url(url).headers(headers.build()).method(method,body).build();
            executor.execute(() -> {
                try { r.in.read(); } catch (IOException ignored) {}
                session.cancel();
            });
            forward(r,session,request,meta.optString("redirect","follow"));
        } catch (JSONException | IllegalArgumentException invalid) {
            r.fail(400,"bad","联网请求格式不对");
        } catch (IOException e) {
            String kind = e instanceof UnknownHostException ? "dns" : e instanceof SSLException ? "tls"
                : e instanceof SocketTimeoutException ? "timeout" : e instanceof ConnectException ? "connect" : "io";
            r.fail(502,kind,"无法连接目标服务，请检查地址和网络");
        } finally {
            session.cancel();
            if (upload != null) upload.delete();
        }
    }

    private void forward(TavernHttp r,Session session,Request request,String mode) throws IOException,JSONException {
        for (int hops=0;;hops++) {
            HttpUrl url = request.url();
            for (ServerSocket door : doors) {
                if (door.getLocalPort() != url.port()) continue;
                for (InetAddress ip : InetAddress.getAllByName(url.host()))
                    if (ip.isLoopbackAddress() || ip.isAnyLocalAddress()) throw new IllegalArgumentException();
            }
            try (Response answer = dial(session,request)) {
                int code = answer.code();
                String location = answer.header("Location");
                if (!Set.of(301,302,303,307,308).contains(code) || location == null || mode.equals("manual")) {
                    stream(r,answer); return;
                }
                if (mode.equals("error") || hops >= 20) throw new IOException();
                HttpUrl next = url.resolve(location);
                if (next == null) throw new IOException();
                Request.Builder redirected = request.newBuilder().url(next);
                if (!next.host().equals(url.host()) || !next.scheme().equals(url.scheme()) || next.port()!=url.port())
                    for (String name : CREDENTIALS) redirected.removeHeader(name);
                if (code == 303 && !request.method().equals("HEAD") ||
                    (code == 301 || code == 302) && request.method().equals("POST"))
                    redirected.get().removeHeader("Content-Type").removeHeader("Content-Language")
                        .removeHeader("Content-Location");
                request = redirected.build();
            }
        }
    }

    // A connection kept from an earlier request may have been closed by the other side since: that request never
    // arrived, so it goes out again on a new one. A request that had a connection of its own is not repeated.
    private Response dial(Session session,Request request) throws IOException {
        for (boolean again = false;;again = true) {
            Wire wire = new Wire();
            Call call = client.newCall(request.newBuilder().tag(Wire.class,wire).build());
            session.start(call);
            try { return call.execute(); }
            catch (IOException e) {
                if (wire.late) throw new SocketTimeoutException();
                if (again || !wire.reused() || call.isCanceled()) throw e;
                client.connectionPool().evictAll();
            } finally { wire.stopClock(); }
        }
    }

    private void stream(TavernHttp r, Response response) throws IOException,JSONException {
        JSONArray headers = new JSONArray();
        Headers source = response.headers();
        for (int i=0;i<source.size();i++) {
            String name = source.name(i).toLowerCase(Locale.ROOT);
            if (!OMIT.contains(name)) headers.put(new JSONArray().put(name).put(source.value(i)));
        }
        JSONObject head = new JSONObject().put("headers",headers).put("status",response.code())
            .put("statusText",response.message()).put("url",response.request().url().toString());
        String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(head.toString().getBytes(UTF_8));
        r.start(200,"application/octet-stream",-1,"X-Yeyu-Response: "+encoded+"\r\n");
        if (!response.request().method().equals("HEAD") && response.body().contentLength()!=0) {
            InputStream in = response.body().byteStream();
            if ("gzip".equalsIgnoreCase(response.header("Content-Encoding"))) in = new GZIPInputStream(in);
            byte[] buffer = new byte[32768];
            for (int n;(n=in.read(buffer))!=-1;) {
                if (n == 0) continue;
                r.out.write((Integer.toHexString(n)+"\r\n").getBytes(UTF_8));
                r.out.write(buffer,0,n);
                r.out.write(13); r.out.write(10);
                r.out.flush();
            }
        }
        r.out.write("0\r\n\r\n".getBytes(UTF_8));
        r.out.flush();
    }
}
