package local.wanxiang.legion;

import java.io.*;

/** Keeps a single export across Activity/process recreation while Android's picker is open. */
final class PendingExport {
    private static final int MAGIC = 0x57585331;
    final String name;
    final String mime;
    private final File file;
    private final int size;

    private PendingExport(File file, String name, String mime, int size) {
        this.file = file; this.name = name; this.mime = mime; this.size = size;
    }

    private static File path(File directory) { return new File(directory, "pending-export.bin"); }

    static PendingExport create(File directory, String name, String mime, byte[] bytes) throws IOException {
        if (bytes.length > DocumentPolicy.MAX_BYTES) throw new IOException("Export exceeds limit");
        File target = path(directory), temporary = new File(directory, "pending-export.tmp");
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Cannot create export directory");
        try {
            try (FileOutputStream stream = new FileOutputStream(temporary); DataOutputStream data = new DataOutputStream(stream)) {
                data.writeInt(MAGIC); data.writeUTF(name); data.writeUTF(mime); data.writeInt(bytes.length); data.write(bytes); data.flush();
                stream.getFD().sync();
            }
            if (!temporary.renameTo(target)) throw new IOException("Cannot commit export");
            return new PendingExport(target, name, mime, bytes.length);
        } finally { temporary.delete(); }
    }

    static PendingExport restore(File directory) throws IOException {
        File file = path(directory); if (!file.exists()) return null;
        try (DataInputStream input = new DataInputStream(new FileInputStream(file))) {
            if (input.readInt() != MAGIC) throw new IOException("Invalid export header");
            String name = input.readUTF(), mime = input.readUTF(); int length = input.readInt();
            if (length < 0 || length > DocumentPolicy.MAX_BYTES || input.available() != length) throw new IOException("Incomplete export");
            if (!name.equals(DocumentPolicy.filename(name)) || !mime.equals(DocumentPolicy.mime(mime))) throw new IOException("Invalid export metadata");
            return new PendingExport(file, name, mime, length);
        }
    }

    void copyTo(OutputStream output) throws IOException {
        try (DataInputStream input = new DataInputStream(new FileInputStream(file))) {
            if (input.readInt() != MAGIC || !input.readUTF().equals(name) || !input.readUTF().equals(mime) || input.readInt() != size) throw new IOException("Export changed");
            byte[] chunk = new byte[16384]; int remaining = size;
            while (remaining > 0) {
                int read = input.read(chunk, 0, Math.min(chunk.length, remaining));
                if (read < 0) throw new EOFException("Incomplete export");
                output.write(chunk, 0, read); remaining -= read;
            }
            if (input.read() != -1) throw new IOException("Trailing export bytes");
        }
    }

    static void clear(File directory) { path(directory).delete(); new File(directory, "pending-export.tmp").delete(); }
}
