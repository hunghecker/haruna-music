package vn.id.qhung.playback;

import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.net.MalformedURLException;
import java.net.URL;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class HarunaClient extends BridgeWebViewClient {
    private static final Pattern RANGE = Pattern.compile("bytes ([0-9]+)-([0-9]+)/([0-9]+)");

    public HarunaClient(Bridge bridge) { super(bridge); }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        // Capacitor validates the origin and serves the original request first.
        WebResourceResponse response = super.shouldInterceptRequest(view, request);
        if (response == null || response.getData() == null || !"GET".equals(request.getMethod())
                || !"/_capacitor_http_interceptor_".equals(request.getUrl().getPath())) return response;
        String target = request.getUrl().getQueryParameter("u");
        String mime = response.getMimeType();
        if (target == null || !target.startsWith("https://qhung.id.vn/api/stream.php?")
                || mime == null || !mime.startsWith("audio/")) return response;

        Map<String, String> headers = response.getResponseHeaders();
        if (headers == null) return response;
        String range = "", length = "";
        for (Map.Entry<String, String> h : headers.entrySet()) {
            if ("Content-Range".equalsIgnoreCase(h.getKey())) range = h.getValue();
            if ("Content-Length".equalsIgnoreCase(h.getKey())) length = h.getValue();
        }
        try {
            long size = Long.parseLong(length);
            if (size <= 0) return response;
            long first = 0, last = size - 1, total = size;
            if (response.getStatusCode() == 206) {
                Matcher match = RANGE.matcher(range);
                if (!match.matches()) return response;
                first = Long.parseLong(match.group(1));
                last = Long.parseLong(match.group(2));
                total = Long.parseLong(match.group(3));
                if (last >= total || last - first + 1 != size) return response;
            } else if (response.getStatusCode() != 200) return response;
            response.setData(new RangeStream(response.getData(), new URL(target), first, last, total, mime));
        } catch (NumberFormatException | MalformedURLException ignored) {
            // Pass through responses that cannot be resumed safely.
        }
        return response;
    }
}
