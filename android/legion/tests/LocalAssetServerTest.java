package local.wanxiang.legion;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;

/** Real sockets, real HTTP; no Android device or external test dependencies required. */
public final class LocalAssetServerTest {
    private static int checks;
    private static void check(boolean condition, String label) { if (!condition) throw new AssertionError(label); checks++; }
    private static byte[] readAll(InputStream input) throws IOException {
        ByteArrayOutputStream result = new ByteArrayOutputStream(); byte[] chunk = new byte[8192]; int n;
        while ((n = input.read(chunk)) != -1) result.write(chunk, 0, n);
        return result.toByteArray();
    }
    private static String request(int port, String method, String path, String host) throws IOException {
        try (Socket socket = new Socket("127.0.0.1", port)) {
            socket.setSoTimeout(3000);
            socket.getOutputStream().write((method + " " + path + " HTTP/1.1\r\nHost: " + host + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            return new String(readAll(socket.getInputStream()), StandardCharsets.UTF_8);
        }
    }
    public static void main(String[] args) throws Exception {
        LocalAssetServer.Assets assets = path -> {
            if (path.equals("index.html")) return new ByteArrayInputStream("<html>万象军团</html>".getBytes(StandardCharsets.UTF_8));
            if (path.equals("assets/module.js")) return new ByteArrayInputStream("export const ready=true;".getBytes(StandardCharsets.UTF_8));
            if (path.equals("models/unit.glb")) return new ByteArrayInputStream(new byte[]{0, 1, 2, 3, 4});
            throw new FileNotFoundException(path);
        };
        int port;
        try (LocalAssetServer server = new LocalAssetServer(assets, 0)) {
            port = new URI(server.origin()).getPort(); String host = "127.0.0.1:" + port;
            String index = request(port, "GET", "/?platform=android", host);
            check(index.startsWith("HTTP/1.1 200"), "root document served");
            check(index.contains("text/html; charset=utf-8") && index.contains("万象军团"), "UTF-8 document");
            check(index.contains("frame-src 'none'") && index.contains("X-Frame-Options: DENY"), "bridge cannot be embedded by external frames");
            String worker = request(port, "GET", "/assets/module.js", host);
            check(worker.contains("text/javascript; charset=utf-8") && worker.contains("export const"), "ESM worker MIME");
            check(worker.contains("immutable"), "content-hashed bundle cache");
            check(request(port, "GET", "/models/unit.glb", host).contains("model/gltf-binary"), "GLB MIME");
            check(!request(port, "HEAD", "/", host).contains("<html>"), "HEAD has no body");
            check(request(port, "GET", "/missing.js", host).startsWith("HTTP/1.1 404"), "missing asset stays missing");
            check(request(port, "POST", "/", host).startsWith("HTTP/1.1 405"), "no write API exposed");
            check(request(port, "GET", "/", "attacker.example").startsWith("HTTP/1.1 403"), "DNS-rebinding host rejected");
            for (String path : new String[]{"/../secret", "/%2e%2e/secret", "/assets/%2e%2e/index.html", "/%00x", "/assets%5csecret", "//index.html", "/%zz"})
                check(request(port, "GET", path, host).startsWith("HTTP/1.1 400"), "path rejected: " + path);
            ExecutorService parallel = Executors.newFixedThreadPool(8);
            try {
                java.util.List<Future<Boolean>> responses = new java.util.ArrayList<>();
                for (int i = 0; i < 24; i++) responses.add(parallel.submit(() -> request(port, "GET", "/assets/module.js", host).contains("export const ready=true;")));
                for (Future<Boolean> result : responses) check(result.get(), "parallel module load completes");
            } finally { parallel.shutdownNow(); }
            check(server.origin().startsWith("http://127.0.0.1:"), "loopback-only origin");
        }
        try (LocalAssetServer restarted = new LocalAssetServer(assets, port)) {
            check(new URI(restarted.origin()).getPort() == port, "same origin is immediately reusable after clean shutdown");
        }
        System.out.println("PASS " + checks + " local asset server checks");
    }
}
