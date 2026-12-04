<?php
header('Content-Type: application/json; charset=utf-8');

$storefront = $_GET['storefront'] ?? '';
$id = $_GET['id'] ?? '';
$type = $_GET['type'] ?? '';
$validId = is_string($id) && ($type === 'album'
    ? preg_match('/\A[0-9]{1,20}\z/', $id)
    : ($type === 'playlist' && preg_match('/\Apl\.[a-zA-Z0-9_.-]{1,100}\z/', $id)));
if (!is_string($storefront) || !preg_match('/\A[a-z]{2}\z/', $storefront) || !$validId) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid Apple Music collection']);
    exit;
}

$url = "https://music.apple.com/$storefront/$type/$id";
$deadline = microtime(true) + 12;
for ($hop = 0; $hop <= 3 && microtime(true) < $deadline; $hop++) {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT_MS => max(1, (int)(($deadline - microtime(true)) * 1000)),
    ]);
    $html = curl_exec($ch);
    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $target = (string)curl_getinfo($ch, CURLINFO_REDIRECT_URL);
    curl_close($ch);

    if ($status === 200 && is_string($html)
        && preg_match('~<script\b[^>]*\bid="serialized-server-data"[^>]*>(.*?)</script>~is', $html, $match)) {
        $data = json_decode($match[1], true);
        $page = $data['data'][0] ?? [];
        $descriptor = $page['intent']['contentDescriptor'] ?? [];
        if (($descriptor['kind'] ?? '') !== $type || ($descriptor['identifiers']['storeAdamID'] ?? '') !== $id) {
            break;
        }

        $title = '';
        $tracks = [];
        foreach ($page['data']['sections'] ?? [] as $section) {
            $kind = $section['itemKind'] ?? '';
            if ($kind === 'containerDetailHeaderLockup') {
                $title = $section['items'][0]['title'] ?? '';
            } elseif ($kind === 'trackLockup') {
                foreach ($section['items'] ?? [] as $track) {
                    if (!empty($track['title']) && !empty($track['artistName'])) {
                        $tracks[] = [
                            'title' => $track['title'],
                            'artist' => $track['artistName'],
                            'duration' => ($track['duration'] ?? 0) / 1000,
                        ];
                    }
                }
            }
        }
        if ($title && $tracks) {
            echo json_encode(['title' => $title, 'tracks' => $tracks]);
            exit;
        }
        break;
    }

    $parts = parse_url($target);
    if ($status < 300 || $status >= 400 || ($parts['scheme'] ?? '') !== 'https'
        || ($parts['host'] ?? '') !== 'music.apple.com'
        || isset($parts['port']) || isset($parts['user']) || isset($parts['pass'])) {
        break;
    }
    $url = $target;
}

http_response_code(502);
echo json_encode(['error' => 'Apple Music collection unavailable']);
