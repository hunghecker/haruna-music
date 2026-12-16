package vn.id.qhung.playback;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// Resume at the next unread byte without replacing the audio element or resetting its decoder.
final class RangeStream extends InputStream {
    private final URL url;
    private final long last, total;
    private final String mime;
    private volatile InputStream input;
    private volatile boolean closed;
    private long offset;
    private int retries;

    RangeStream(InputStream input, URL url, long first, long last, long total, String mime) {
        this.input = input;
        this.url = url;
        this.offset = first;
        this.last = last;
        this.total = total;
        this.mime = mime;
    }

    private void resume() throws IOException {
        try { input.close(); } catch (IOException ignored) {}
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setConnectTimeout(4000);
        connection.setReadTimeout(6000);
        connection.setRequestProperty("Accept-Encoding", "identity");
        connection.setRequestProperty("Range", "bytes=" + offset + "-" + last);
        try {
            String expected = "bytes " + offset + "-" + last + "/" + total;
            String type = connection.getContentType();
            if (connection.getResponseCode() != 206 || !expected.equals(connection.getHeaderField("Content-Range"))
                    || type == null || !mime.equalsIgnoreCase(type.split(";")[0].trim())
                    || connection.getContentLengthLong() != last - offset + 1) {
                throw new IOException("Mismatched audio range");
            }
            input = connection.getInputStream();
            if (closed) {
                input.close();
                throw new IOException("Playback cancelled");
            }
        } catch (IOException e) {
            connection.disconnect();
            throw e;
        }
    }

    @Override public int read(byte[] buffer, int start, int length) throws IOException {
        if (length == 0) return 0;
        while (!closed && offset <= last) {
            try {
                int count = input.read(buffer, start, (int) Math.min(length, last - offset + 1));
                if (count > 0) {
                    offset += count;
                    return count;
                }
            } catch (IOException e) {
                if (closed || retries >= 2) throw e;
            }
            if (closed || retries >= 2) throw new IOException("Incomplete audio");
            retries++;
            resume();
        }
        return -1;
    }

    @Override public int read() throws IOException {
        byte[] one = new byte[1];
        return read(one, 0, 1) < 0 ? -1 : one[0] & 255;
    }

    @Override public int available() throws IOException { return closed ? 0 : input.available(); }

    @Override public void close() throws IOException {
        closed = true;
        input.close();
    }
}
