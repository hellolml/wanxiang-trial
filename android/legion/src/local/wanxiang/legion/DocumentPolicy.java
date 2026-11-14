package local.wanxiang.legion;

import java.util.Base64;

/** Limits apply before opening the Android system document picker. */
final class DocumentPolicy {
    static final int MAX_BYTES = 25 * 1024 * 1024;
    static String filename(String value) {
        if (value == null) throw new IllegalArgumentException("Missing filename");
        String name = value.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1).replaceAll("[\\x00-\\x1f\\x7f]", "").trim();
        if (name.isEmpty() || name.equals(".") || name.equals("..")) name = "wanxiang-save.json";
        return name.length() > 120 ? name.substring(name.length() - 120) : name;
    }
    static String mime(String value) {
        String mime = value == null ? "application/json" : value.split(";", 2)[0].trim();
        return mime.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+") ? mime : "application/octet-stream";
    }
    static byte[] decode(String value) {
        if (value == null || value.length() > ((MAX_BYTES + 2) / 3) * 4) throw new IllegalArgumentException("Export exceeds 25 MiB");
        byte[] bytes = Base64.getDecoder().decode(value);
        if (bytes.length > MAX_BYTES) throw new IllegalArgumentException("Export exceeds 25 MiB");
        return bytes;
    }
}
