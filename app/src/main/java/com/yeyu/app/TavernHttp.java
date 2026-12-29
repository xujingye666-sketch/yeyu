package com.yeyu.app;

import java.io.*;
import java.net.Socket;
import java.security.MessageDigest;
import java.util.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** A single browser request on a connection. Blob and string POSTs have a known length. */
final class TavernHttp {
    final Socket socket;
    final DataInputStream in;
    final OutputStream out;
    final String path;
    final boolean preflight;
    final Map<String,String> headers = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    final long length;
    boolean started;
    private int remaining = 256 * 1024;
    private long unread;

    TavernHttp(Socket socket) throws IOException {
        this.socket = socket;
        socket.setTcpNoDelay(true);
        in = new DataInputStream(new FilterInputStream(new BufferedInputStream(socket.getInputStream())) {
            @Override public int read() throws IOException {
                int b = super.read();
                if (b >= 0) unread--;
                return b;
            }
            @Override public int read(byte[] b,int off,int n) throws IOException {
                int got = super.read(b,off,n);
                if (got > 0) unread -= got;
                return got;
            }
        });
        out = new BufferedOutputStream(socket.getOutputStream());
        String[] parts = line().split(" ");
        if (parts.length != 3 || !"HTTP/1.1".equals(parts[2])) throw new IOException();
        preflight = "OPTIONS".equals(parts[0]);
        path = "POST".equals(parts[0]) ? parts[1].split("\\?",2)[0] : "";
        for (String s; !(s = line()).isEmpty();) {
            int i = s.indexOf(':');
            if (i <= 0 || headers.put(s.substring(0,i), s.substring(i+1).trim()) != null)
                throw new IOException();
        }
        length = Long.parseLong(headers.getOrDefault("Content-Length","0"));
        unread = length;
    }

    private String line() throws IOException {
        StringBuilder b = new StringBuilder();
        while (--remaining >= 0) {
            int c = in.read();
            if (c == 13 && in.read() == 10) return b.toString();
            if (c < 32 || c > 126) throw new IOException();
            b.append((char)c);
        }
        throw new IOException();
    }

    boolean authorized(String host, String key) {
        return host.equals(headers.get("Host")) && TavernService.ORIGIN.equals(headers.get("Origin"))
            && !headers.containsKey("Transfer-Encoding") && length >= 0
            && (preflight || MessageDigest.isEqual(key.getBytes(UTF_8),
                headers.getOrDefault("X-Yeyu-Key","").getBytes(UTF_8)));
    }

    void start(int status, String type, long bytes, String extra) throws IOException {
        started = true;
        String framing = bytes < 0 ? "Transfer-Encoding: chunked" : "Content-Length: " + bytes;
        out.write(("HTTP/1.1 " + status + " Tavern\r\nConnection: close\r\nCache-Control: no-store\r\n"
            + "Access-Control-Allow-Origin: " + TavernService.ORIGIN + "\r\n"
            + "Access-Control-Expose-Headers: X-Yeyu-Response\r\nAccess-Control-Allow-Private-Network: true\r\n"
            + "Access-Control-Allow-Methods: POST\r\nAccess-Control-Max-Age: 7200\r\n"
            + "Access-Control-Allow-Headers: Content-Type, X-Yeyu-Key, X-Yeyu-Seat, X-Yeyu-Request\r\n"
            + "Content-Type: " + type + "\r\n" + framing + "\r\n" + extra + "\r\n").getBytes(UTF_8));
        out.flush();
    }

    void reply(int code, String text) throws IOException {
        // Discard rejected uploads before closing, otherwise TCP reset can hide the error.
        if (code >= 400 && unread > 0) {
            socket.setSoTimeout(10000);
            byte[] scratch = new byte[32768];
            while (unread > 0 && in.read(scratch,0,(int)Math.min(unread,scratch.length)) != -1) {}
        }
        byte[] bytes = text.getBytes(UTF_8);
        start(code,"application/json; charset=utf-8",bytes.length,"");
        out.write(bytes);
        out.flush();
    }

    void fail(int code, String kind, String message) throws IOException {
        if (!started) reply(code,"{\"error\":\"" + kind + "\",\"message\":" + JSONObject.quote(message) + "}");
    }

    static void copy(InputStream in, OutputStream out, long n) throws IOException {
        byte[] buffer = new byte[(int)Math.min(65536,n)];
        while (n > 0) {
            int got = in.read(buffer,0,(int)Math.min(buffer.length,n));
            if (got < 0) throw new EOFException();
            out.write(buffer,0,got);
            n -= got;
        }
    }
}
