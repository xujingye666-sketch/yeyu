package com.yeyu.app;

import android.content.Context;
import android.database.*;
import android.database.sqlite.*;
import android.system.*;
import java.io.*;
import java.util.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** SQLite publishes a whole batch at once. Immutable payloads exist before their references. */
final class TavernLibrary {
    private static final Set<String> STORES = Set.of("app_meta","characters","personas","worldbook",
        "sessions","wheel_schemes","risu_modules","media","vector_cache","recycle_bin");
    // Keep CursorWindow rows small even for JSON. This is a placement threshold, not a value limit.
    private static final int INLINE = 65536;
    private final File root;
    // Payloads written but not yet in the index, which opening it must not take for leftovers.
    private final Set<String> staging = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private SQLiteDatabase db;
    private String seat;

    TavernLibrary(Context context) { root = new File(context.getFilesDir(),"library"); }

    private final Object seats = new Object();
    String admit() { synchronized (seats) { return seat = TavernService.random(); } }

    private void open() throws Exception {
        if (db != null && db.isOpen()) return;
        if (!root.isDirectory() && !root.mkdirs()) throw new IOException();
        File path = new File(root,"index.db");
        File[] payloads = root.listFiles((dir,name) -> name.startsWith("data-"));
        if (payloads == null) throw new IOException();
        boolean fresh = payloads.length == 0;
        if (!fresh && !path.exists()) throw new IOException("Missing library index");
        // The default corruption handler deletes the database. Never recreate a lost index.
        SQLiteDatabase index = SQLiteDatabase.openDatabase(path.getPath(),null,
            SQLiteDatabase.CREATE_IF_NECESSARY,
            damaged -> { throw new SQLiteDatabaseCorruptException("Unreadable library index"); });
        try {
            index.enableWriteAheadLogging();
            index.execPerConnectionSQL("PRAGMA synchronous=FULL",null);
            // Without payloads the table may be missing: a first start can end between the file and its table.
            if (fresh) index.execSQL("CREATE TABLE IF NOT EXISTS records (s TEXT,k TEXT,kind TEXT,mime TEXT,"
                + "n INTEGER,f TEXT,v BLOB,PRIMARY KEY(s,k)) WITHOUT ROWID");
            Set<String> live = new HashSet<>();
            try (Cursor c = index.rawQuery("SELECT f FROM records WHERE f IS NOT NULL",null)) {
                while (c.moveToNext()) live.add(c.getString(0));
            }
            for (File file : payloads)
                if (!live.contains(file.getName()) && !staging.contains(file.getName())) file.delete();
            db = index;
        } catch (Exception e) { index.close(); throw e; }
    }

    private static String field(JSONObject o, String name) throws JSONException {
        if (!(o.opt(name) instanceof String)) throw new JSONException(name);
        return o.getString(name);
    }

    private static String store(JSONObject o) throws JSONException {
        String s = field(o,"store");
        if (!STORES.contains(s)) throw new JSONException("store");
        return s;
    }

    private static JSONArray array(DataInputStream in, long n) throws Exception {
        if (n < 0 || n > Integer.MAX_VALUE) throw new JSONException("size");
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        TavernHttp.copy(in,out,n);
        return new JSONArray(out.toString("UTF-8"));
    }

    private static boolean full(Throwable e) {
        for (;e != null;e = e.getCause())
            if (e instanceof SQLiteFullException || e instanceof ErrnoException &&
                ((ErrnoException)e).errno == OsConstants.ENOSPC || String.valueOf(e.getMessage()).contains("ENOSPC"))
                return true;
        return false;
    }

    void handle(TavernHttp r) throws IOException {
        try {
            if (r.path.equals("/library/read")) read(r,array(r.in,r.length));
            else if (r.path.equals("/library/commit")) commit(r);
            else r.fail(404,"bad","没有这个入口");
        } catch (JSONException | EOFException bad) {
            r.fail(400,"bad","数据包格式或长度不对");
        } catch (Exception e) {
            if (full(e)) r.fail(507,"full","存储空间不足，请腾出空间后重试");
            else r.fail(500,"io","无法读写本机数据");
        }
    }

    private final class Change {
        final String store, key, kind, mime;
        final long size;
        byte[] data;
        File file;

        Change(JSONObject o) throws JSONException {
            store = store(o);
            key = field(o,"key");
            if ("delete".equals(field(o,"op")) && !o.has("size")) {
                kind = mime = null; size = 0; return;
            }
            kind = field(o,"kind");
            mime = o.has("mime") ? field(o,"mime") : "";
            size = o.getLong("size");
            if (!"put".equals(o.getString("op")) || !("blob".equals(kind) || "json".equals(kind))
                || size < 0 || !(o.get("size") instanceof Number) || o.getDouble("size") != size)
                throw new JSONException("change");
        }

        void stage(DataInputStream input, long budget) throws IOException {
            if (kind == null) return;
            if ("json".equals(kind) && size <= Math.min(INLINE,budget)) {
                data = new byte[(int)size]; input.readFully(data); return;
            }
            file = new File(root,"data-"+TavernService.random());
            staging.add(file.getName());
            try (FileOutputStream out = new FileOutputStream(file)) {
                TavernHttp.copy(input,out,size);
                out.getFD().sync();
            }
        }
    }

    private synchronized void ensureOpen() throws Exception { open(); }

    private void commit(TavernHttp r) throws Exception {
        if (r.length < 4) throw new JSONException("pack");
        int head = r.in.readInt();
        if (head < 0 || head > r.length - 4) throw new JSONException("head");
        JSONArray ops = array(r.in,head);
        long remaining = r.length - 4 - head;
        List<Change> changes = new ArrayList<>();
        for (int i=0;i<ops.length();i++) {
            Change change = new Change(ops.getJSONObject(i));
            if (change.size > remaining) throw new JSONException("size");
            remaining -= change.size;
            changes.add(change);
        }
        if (remaining != 0) throw new JSONException("size");
        ensureOpen();
        boolean keep = false;
        try {
            boolean files = false;
            long budget = 1024 * 1024;
            for (Change change : changes) {
                change.stage(r.in,budget);
                if (change.data != null) budget -= change.data.length;
                files |= change.file != null;
            }
            if (files) {
                FileDescriptor dir = Os.open(root.getPath(),OsConstants.O_RDONLY,0);
                try { Os.fsync(dir); } finally { Os.close(dir); }
            }
            if (!publish(changes,r.headers.get("X-Yeyu-Seat"))) {
                r.fail(409,"seat","夜欲已经在别处打开"); return;
            }
            keep = true;
            r.reply(200,"{}");
        } catch (Unsettled e) {
            keep = true;
            throw e;
        } finally {
            for (Change c : changes) {
                if (c.file == null) continue;
                if (!keep) c.file.delete();
                staging.remove(c.file.getName());
            }
        }
    }

    /** COMMIT itself failed, so the batch may or may not be there. Opening the index again tells. */
    private static final class Unsettled extends IOException {
        Unsettled(SQLException cause) { super(cause); }
    }

    private synchronized boolean publish(List<Change> changes,String current) throws Exception {
        open();
        synchronized (seats) { return publishForSeat(changes,current); }
    }

    private boolean publishForSeat(List<Change> changes,String current) throws Unsettled {
        if (seat == null || !seat.equals(current)) return false;
        List<File> retired = new ArrayList<>();
        boolean written = false;
        db.beginTransaction();
        try {
            for (Change c : changes) {
                String[] id = {c.store,c.key};
                try (Cursor old = db.rawQuery("SELECT f FROM records WHERE s=? AND k=?",id)) {
                    if (old.moveToFirst() && !old.isNull(0)) retired.add(new File(root,old.getString(0)));
                }
                if (c.kind == null) db.delete("records","s=? AND k=?",id);
                else db.execSQL("INSERT OR REPLACE INTO records VALUES(?,?,?,?,?,?,?)",
                    new Object[]{c.store,c.key,c.kind,c.mime,c.size,c.file == null ? null : c.file.getName(),c.data});
            }
            db.setTransactionSuccessful();
            written = true;
        } finally {
            try { db.endTransaction(); }
            catch (SQLException e) {
                db.close();
                if (!written) throw e;
                for (Change c : changes) if (c.file != null) staging.remove(c.file.getName());
                throw new Unsettled(e);
            }
        }
        for (File f : retired) f.delete();
        return true;
    }

    // Hold the publication lock through the last byte, so retired files cannot disappear mid-read.
    private synchronized void read(TavernHttp r, JSONArray asks) throws Exception {
        open();
        JSONArray heads = new JSONArray();
        List<String[]> ids = new ArrayList<>();
        long total = 0;
        for (int i=0;i<asks.length();i++) {
            JSONObject ask = asks.getJSONObject(i), result = new JSONObject();
            String s = store(ask);
            boolean keys = ask.optBoolean("keys"), count = ask.optBoolean("count"), prefix = ask.has("prefix");
            String key = prefix ? field(ask,"prefix") : keys || count ? null : field(ask,"key");
            JSONArray rows = new JSONArray();
            if (keys) result.put("keys",rows);
            else if (prefix) result.put("rows",rows);
            else if (!count) result.put("kind","none");
            // No key sorts after its prefix and the last character there is.
            try (Cursor c = db.rawQuery("SELECT k,kind,mime,n FROM records WHERE s=?"
                + (key == null ? "" : " AND k BETWEEN ? AND ?") + " ORDER BY k",key == null ? new String[]{s}
                : new String[]{s,key,prefix ? key+"\uDBFF\uDFFF" : key})) {
                if (count) result.put("count",c.getCount());
                else while (c.moveToNext()) {
                    String k = c.getString(0);
                    if (keys) { rows.put(k); continue; }
                    JSONObject row = prefix ? new JSONObject().put("key",k) : result;
                    row.put("kind",c.getString(1)).put("mime",c.getString(2)).put("size",c.getLong(3));
                    if (prefix) rows.put(row);
                    ids.add(new String[]{s,k});
                    total += c.getLong(3);
                }
            }
            heads.put(result);
        }
        byte[] head = heads.toString().getBytes(UTF_8);
        r.start(200,"application/octet-stream",total+4+head.length,"");
        new DataOutputStream(r.out).writeInt(head.length);
        r.out.write(head);
        for (String[] id : ids) {
            try (Cursor c = db.rawQuery("SELECT f,v,n FROM records WHERE s=? AND k=?",id)) {
                if (!c.moveToFirst()) throw new IOException();
                if (c.isNull(0)) r.out.write(c.getBlob(1));
                else try (InputStream in = new FileInputStream(new File(root,c.getString(0)))) {
                    TavernHttp.copy(in,r.out,c.getLong(2));
                }
            }
        }
        r.out.flush();
    }
}
