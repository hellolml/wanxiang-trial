package local.wanxiang.legion;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;

public final class DocumentPolicyTest {
    private static int checks;
    private static void check(boolean condition, String label) { if (!condition) throw new AssertionError(label); checks++; }
    public static void main(String[] args) {
        check(DocumentPolicy.filename("../../存档.json").equals("存档.json"), "only basename is suggested");
        check(DocumentPolicy.filename("C:\\private\\save.json").equals("save.json"), "Windows path is stripped");
        check(DocumentPolicy.filename("save\u0000\r\n.json").equals("save.json"), "control characters removed");
        check(DocumentPolicy.filename("..").equals("wanxiang-save.json"), "dot path gets usable fallback");
        check(DocumentPolicy.filename(" ").equals("wanxiang-save.json"), "empty name fallback");
        char[] longName = new char[150]; Arrays.fill(longName, 'x');
        check(DocumentPolicy.filename(new String(longName)).length() == 120, "suggested filename bounded");
        check(DocumentPolicy.mime("application/json; charset=utf-8").equals("application/json"), "MIME parameters removed");
        check(DocumentPolicy.mime("invalid\r\nvalue").equals("application/octet-stream"), "invalid MIME rejected");
        byte[] save = "{\"map\":\"九曲河湾\"}".getBytes(StandardCharsets.UTF_8);
        check(Arrays.equals(save, DocumentPolicy.decode(Base64.getEncoder().encodeToString(save))), "JSON UTF-8 export bytes preserved");
        try { DocumentPolicy.decode("%not-base64%"); throw new AssertionError("Malformed base64 accepted"); } catch (IllegalArgumentException expected) { checks++; }
        byte[] boundary = new byte[DocumentPolicy.MAX_BYTES];
        check(DocumentPolicy.decode(Base64.getEncoder().encodeToString(boundary)).length == boundary.length, "25 MiB maximum accepted");
        try { DocumentPolicy.decode(Base64.getEncoder().encodeToString(new byte[DocumentPolicy.MAX_BYTES + 1])); throw new AssertionError("Oversized data accepted"); } catch (IllegalArgumentException expected) { checks++; }
        System.out.println("PASS " + checks + " Android document policy checks");
    }
}
