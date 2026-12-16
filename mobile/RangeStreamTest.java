package vn.id.qhung.playback;

import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URL;
import java.util.Arrays;
import java.util.Random;
import java.util.concurrent.atomic.AtomicInteger;

public class RangeStreamTest {
    public static void main(String[] args) throws Exception {
        int split = 1048576;
        byte[] track = new byte[2575293];
        new Random(42).nextBytes(track);
        AtomicInteger calls = new AtomicInteger();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        int last = track.length - 1;
        server.createContext("/stream", x -> {
            int call = calls.incrementAndGet();
            if (!("bytes=" + split + "-" + last).equals(x.getRequestHeaders().getFirst("Range"))) {
                x.sendResponseHeaders(416, -1);
                x.close();
                return;
            }
            x.getResponseHeaders().set("Content-Type", "audio/mp4");
            x.getResponseHeaders().set("Content-Range", "bytes " + (call == 1 ? split : 0) + "-" + last + "/" + track.length);
            x.sendResponseHeaders(206, track.length - split);
            try (var out = x.getResponseBody()) { out.write(track, split, track.length - split); }
        });
        server.start();
        try {
            URL url = new URL("http://127.0.0.1:" + server.getAddress().getPort() + "/stream");
            try (var audio = new RangeStream(new ByteArrayInputStream(track, 0, split), url, 0, last, track.length, "audio/mp4")) {
                if (!Arrays.equals(track, audio.readAllBytes()) || calls.get() != 1) throw new AssertionError("Incorrect resumed data");
            }
            try (var audio = new RangeStream(new ByteArrayInputStream(track, 100, split - 100), url, 100, last, track.length, "audio/mp4")) {
                audio.readAllBytes();
                throw new AssertionError("Accepted wrong offset");
            } catch (IOException e) {
                if (!"Mismatched audio range".equals(e.getMessage()) || calls.get() != 2) throw e;
            }
            System.out.println("Recovered all 2575293 bytes after a cut at 1 MiB and rejected the wrong range");
        } finally { server.stop(0); }
    }
}
