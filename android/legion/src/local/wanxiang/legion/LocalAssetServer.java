package local.wanxiang.legion;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

/** Packaged static content only. Fixed loopback origin preserves IndexedDB and localStorage. */
public final class LocalAssetServer implements AutoCloseable {
    public interface Assets { InputStream open(String path) throws IOException; }
    public static final int GAME_PORT = 19726;
    private final Assets assets;
    private final ServerSocket socket;
    private final Set<Socket> connections = Collections.newSetFromMap(new ConcurrentHashMap<Socket, Boolean>());
    private final ThreadPoolExecutor workers;
    private volatile boolean closed;

    public LocalAssetServer(Assets assets, int port) throws IOException {
        this.assets = assets;
        this.socket = new ServerSocket();
        this.socket.setReuseAddress(true);
        try { this.socket.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port), 32); }
        catch (IOException unavailable) { socket.close(); throw unavailable; }
        workers = new ThreadPoolExecutor(2, 4, 15, TimeUnit.SECONDS, new ArrayBlockingQueue<Runnable>(32), runnable -> {
            Thread thread = new Thread(runnable, "wanxiang-assets"); thread.setDaemon(true); return thread;
        });
        Thread accept = new Thread(this::accept, "wanxiang-loopback");
        accept.setDaemon(true); accept.start();
    }

    public String origin() { return "http://127.0.0.1:" + socket.getLocalPort(); }

    private void accept() {
        while (!closed) {
            try {
                Socket client = socket.accept(); client.setSoTimeout(5000); connections.add(client);
                try { workers.execute(() -> serve(client)); }
                catch (RejectedExecutionException busy) { connections.remove(client); client.close(); }
            } catch (IOException error) { if (!closed) close(); }
        }
    }

    private static String line(InputStream input) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        for (int length = 0; length < 8192; length++) {
            int value = input.read();
            if (value < 0) return bytes.size() == 0 ? null : bytes.toString("US-ASCII");
            if (value == '\n') return bytes.toString("US-ASCII").replace("\r", "");
            bytes.write(value);
        }
        throw new IOException("HTTP line too long");
    }

    static String assetPath(String requestTarget) throws IOException {
        if (!requestTarget.startsWith("/") || requestTarget.startsWith("//")) throw new IOException("Invalid target");
        String path;
        try { path = URLDecoder.decode(requestTarget.split("\\?", 2)[0].replace("+", "%2B"), "UTF-8"); }
        catch (IllegalArgumentException error) { throw new IOException("Invalid escape", error); }
        if (path.indexOf('\\') >= 0 || path.indexOf('#') >= 0) throw new IOException("Invalid path");
        for (int i = 0; i < path.length(); i++) if (path.charAt(i) < 32 || path.charAt(i) == 127) throw new IOException("Invalid path");
        for (String component : path.split("/", -1)) if (component.equals(".") || component.equals("..")) throw new IOException("Invalid path");
        if (path.equals("/")) return "index.html";
        if (path.contains("//") || path.endsWith("/")) throw new IOException("Invalid path");
        return path.substring(1);
    }

    static String mime(String path) {
        String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        switch (ext) {
            case "html": return "text/html; charset=utf-8";
            case "js": case "mjs": return "text/javascript; charset=utf-8";
            case "css": return "text/css; charset=utf-8";
            case "json": case "map": return "application/json; charset=utf-8";
            case "wasm": return "application/wasm";
            case "glb": return "model/gltf-binary";
            case "gltf": return "model/gltf+json";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "webp": return "image/webp";
            case "svg": return "image/svg+xml";
            case "woff": return "font/woff";
            case "woff2": return "font/woff2";
            case "ogg": return "audio/ogg";
            case "mp3": return "audio/mpeg";
            default: return "application/octet-stream";
        }
    }

    private void serve(Socket client) {
        try (Socket owned = client; InputStream input = new BufferedInputStream(client.getInputStream()); OutputStream output = new BufferedOutputStream(client.getOutputStream())) {
            String requestLine = line(input); if (requestLine == null) return;
            String[] request = requestLine.split(" ");
            if (request.length != 3 || !(request[2].equals("HTTP/1.1") || request[2].equals("HTTP/1.0"))) { error(output, 400, "Bad Request"); return; }
            String host = null; int total = 0;
            for (int count = 0; count < 100; count++) {
                String header = line(input);
                if (header == null) { error(output, 400, "Bad Request"); return; }
                if (header.isEmpty()) break;
                total += header.length(); if (total > 16384 || count == 99) { error(output, 431, "Request Header Fields Too Large"); return; }
                int colon = header.indexOf(':'); if (colon < 1) { error(output, 400, "Bad Request"); return; }
                if (header.substring(0, colon).equalsIgnoreCase("Host")) {
                    if (host != null) { error(output, 400, "Bad Request"); return; }
                    host = header.substring(colon + 1).trim();
                }
            }
            if (!("127.0.0.1:" + socket.getLocalPort()).equals(host)) { error(output, 403, "Forbidden"); return; }
            if (!(request[0].equals("GET") || request[0].equals("HEAD"))) { error(output, 405, "Method Not Allowed"); return; }
            String path;
            try { path = assetPath(request[1]); }
            catch (IOException invalid) { error(output, 400, "Bad Request"); return; }
            InputStream asset;
            try { asset = assets.open(path); }
            catch (IOException missing) { error(output, 404, "Not Found"); return; }
            try (InputStream content = asset) {
                headers(output, 200, "OK", mime(path), -1, path.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache");
                if (!request[0].equals("HEAD")) {
                    byte[] chunk = new byte[65536]; int length;
                    while ((length = content.read(chunk)) >= 0) if (length != 0) output.write(chunk, 0, length);
                }
                output.flush();
            }
        } catch (IOException ignored) { /* Client navigation and WebView shutdown cancel requests normally. */ }
        finally { connections.remove(client); }
    }

    private static void error(OutputStream output, int status, String reason) throws IOException {
        byte[] body = reason.getBytes(StandardCharsets.UTF_8);
        headers(output, status, reason, "text/plain; charset=utf-8", body.length, "no-store"); output.write(body); output.flush();
    }

    private static void headers(OutputStream output, int status, String reason, String mime, long length, String cache) throws IOException {
        String response = "HTTP/1.1 " + status + " " + reason + "\r\nConnection: close\r\nContent-Type: " + mime + "\r\nCache-Control: " + cache +
            "\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\n" +
            "Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' http: https: ws: wss:; object-src 'none'; frame-src 'none'; base-uri 'self'; frame-ancestors 'none'\r\n" +
            (length >= 0 ? "Content-Length: " + length + "\r\n" : "") + "\r\n";
        output.write(response.getBytes(StandardCharsets.US_ASCII));
    }

    @Override public void close() {
        if (closed) return; closed = true;
        try { socket.close(); } catch (IOException ignored) { }
        for (Socket client : connections) try { client.close(); } catch (IOException ignored) { }
        if (workers != null) workers.shutdownNow();
    }
}
