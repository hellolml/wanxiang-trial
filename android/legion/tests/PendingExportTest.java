package local.wanxiang.legion;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;

public final class PendingExportTest {
    private static int checks;
    private static void check(boolean value, String label) { if (!value) throw new AssertionError(label); checks++; }
    public static void main(String[] args) throws Exception {
        File directory = Files.createTempDirectory("wanxiang-export-test").toFile();
        try {
            check(PendingExport.restore(directory) == null, "fresh application has no pending export");
            byte[] json = "{\"地图\":\"九曲河湾\",\"部队\":[1,2,3]}".getBytes(StandardCharsets.UTF_8);
            PendingExport.create(directory, "万象-存档.json", "application/json", json);
            // No live object is retained: this is the exact recovery path used
            // by a new Android Activity after its predecessor is reclaimed.
            PendingExport restored = PendingExport.restore(directory);
            check(restored.name.equals("万象-存档.json") && restored.mime.equals("application/json"), "metadata survives process recreation");
            ByteArrayOutputStream output = new ByteArrayOutputStream(); restored.copyTo(output);
            check(Arrays.equals(json, output.toByteArray()), "UTF-8 bytes survive process recreation");
            check(!new File(directory, "pending-export.tmp").exists(), "committed export leaves no partial temporary file");
            PendingExport.clear(directory);
            check(PendingExport.restore(directory) == null, "completion/cancellation clears recovery data");
            byte[] large = new byte[DocumentPolicy.MAX_BYTES]; for (int i = 0; i < large.length; i++) large[i] = (byte)(i % 251);
            PendingExport.create(directory, "maximum.json", "application/json", large);
            final int[] offset = {0};
            PendingExport.restore(directory).copyTo(new OutputStream() {
                @Override public void write(int value) { if (value != (large[offset[0]++] & 255)) throw new AssertionError("corrupt byte"); }
                @Override public void write(byte[] bytes, int start, int length) {
                    if (length > 16384) throw new AssertionError("unbounded export chunk");
                    for (int i = start; i < start + length; i++) if (bytes[i] != large[offset[0]++]) throw new AssertionError("corrupt stream");
                }
            });
            check(offset[0] == large.length, "maximum save is streamed completely");
            try { PendingExport.create(directory, "too-big.json", "application/json", new byte[DocumentPolicy.MAX_BYTES + 1]); throw new AssertionError("Accepted oversized save"); }
            catch (IOException expected) { checks++; }
            check(PendingExport.restore(directory).name.equals("maximum.json"), "rejected export preserves prior committed data");
            try (RandomAccessFile corrupt = new RandomAccessFile(new File(directory, "pending-export.bin"), "rw")) { corrupt.setLength(11); }
            try { PendingExport.restore(directory); throw new AssertionError("Accepted truncated data"); }
            catch (IOException expected) { checks++; }
            PendingExport.clear(directory);
            PendingExport item = PendingExport.create(directory, "failure.json", "application/json", json);
            try { item.copyTo(new OutputStream() { @Override public void write(int value) throws IOException { throw new IOException("document provider unavailable"); } }); throw new AssertionError("Suppressed write failure"); }
            catch (IOException expected) { checks++; }
            check(PendingExport.restore(directory) != null, "failed destination write does not silently remove source bytes");
        } finally { PendingExport.clear(directory); directory.delete(); }
        System.out.println("PASS " + checks + " Android export recovery and stream checks");
    }
}
