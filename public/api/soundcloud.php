<?php
// Public tracks only. The browser streams from SoundCloud's CDN, never through PHP.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');

function scReply(array $body, int $status = 200): void {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function scGet(string $url): string {
    global $deadline;
    $remaining = (int)(($deadline - microtime(true)) * 1000);
    if ($remaining < 1) throw new RuntimeException();
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_ENCODING => '',
        CURLOPT_CONNECTTIMEOUT_MS => min(4000, $remaining),
        CURLOPT_TIMEOUT_MS => $remaining,
        CURLOPT_USERAGENT => 'Haruna Music',
    ]);
    $body = curl_exec($ch);
    if (!is_string($body) || curl_getinfo($ch, CURLINFO_HTTP_CODE) !== 200) throw new RuntimeException();
    return $body;
}

function scApi(string $url, array $params = []): array {
    global $clientId;
    $params['client_id'] = $clientId;
    $query = http_build_query($params, '', '&', PHP_QUERY_RFC3986);
    return json_decode(scGet($url . (str_contains($url, '?') ? '&' : '?') . $query), true, 128, JSON_THROW_ON_ERROR);
}

function scFormats(array $track): array {
    if (($track['policy'] ?? '') !== 'ALLOW' || ($track['streamable'] ?? true) === false) return [];
    $formats = [];
    foreach ($track['media']['transcodings'] ?? [] as $f) {
        $url = $f['url'] ?? '';
        if (!str_starts_with($url, 'https://api-v2.soundcloud.com/media/') || str_contains($url, '/preview')
            || !empty($f['snipped']) || !in_array($f['format']['protocol'] ?? '', ['hls', 'http', 'progressive'], true)
            || !preg_match('~^audio/(mp4|mpeg|ogg)(;|$)~', $f['format']['mime_type'] ?? '')) continue;
        $formats[] = $f;
    }
    usort($formats, fn($a, $b) => ($a['format']['protocol'] === 'hls') <=> ($b['format']['protocol'] === 'hls'));
    return $formats;
}

$q = is_string($_GET['q'] ?? null) ? trim($_GET['q']) : '';
$id = $_GET['id'] ?? null;
if ($_SERVER['REQUEST_METHOD'] !== 'GET' || ($q !== ''
    ? $id !== null || !preg_match('/^.{1,180}$/usD', $q)
    : !is_string($id) || !preg_match('/^\d{1,16}$/D', $id))) {
    scReply(['error' => 'Invalid SoundCloud request'], 400);
}

$deadline = microtime(true) + 15;
$api = 'https://api-v2.soundcloud.com';
try {
    $home = scGet('https://soundcloud.com/');
    if (!preg_match('/"hydratable"\s*:\s*"apiClient"\s*,\s*"data"\s*:\s*\{\s*"id"\s*:\s*"([a-zA-Z0-9]{24,40})"/', $home, $matches)) {
        throw new RuntimeException();
    }
    unset($home);
    $clientId = $matches[1];
    if ($q !== '') {
        $data = scApi("$api/search/tracks", ['q' => $q, 'limit' => 30, 'access' => 'playable', 'linked_partitioning' => 1]);
        if (!is_array($data['collection'] ?? null)) throw new RuntimeException();
        $songs = [];
        foreach ($data['collection'] as $t) {
            if (empty($t['title']) || empty($t['id']) || !scFormats($t)) continue;
            $seconds = (int)round(($t['duration'] ?? 0) / 1000);
            $cover = ($t['artwork_url'] ?? '') ?: ($t['user']['avatar_url'] ?? '');
            $songs[$t['id']] = [
                'id' => 'sc:' . $t['id'], 'title' => $t['title'],
                'artist' => $t['user']['username'] ?? 'SoundCloud',
                'thumbnail' => preg_match('~^https://[\w-]+\.sndcdn\.com/~', $cover) ? str_replace('-large.', '-t500x500.', $cover) : '',
                'duration' => $seconds, 'durationText' => $seconds ? sprintf('%d:%02d', intdiv($seconds, 60), $seconds % 60) : '',
                'isMusicVideo' => false,
                'soundCloudUrl' => str_starts_with($t['permalink_url'] ?? '', 'https://soundcloud.com/') ? $t['permalink_url'] : null,
            ];
        }
        scReply(['songs' => array_values($songs)]);
    }
    $track = scApi("$api/tracks/$id");
    if ((string)($track['id'] ?? '') !== $id) throw new RuntimeException();
    foreach (array_slice(scFormats($track), 0, 4) as $format) {
        try {
            $media = scApi($format['url'], ['track_authorization' => $track['track_authorization'] ?? null]);
            if (preg_match('~^https://[\w.-]+\.(sndcdn\.com|soundcloud\.cloud)/~', $media['url'] ?? '')) {
                scReply(['url' => $media['url'], 'hls' => $format['format']['protocol'] === 'hls']);
            }
        } catch (Throwable $e) { continue; }
    }
} catch (Throwable $e) { /* Do not return temporary credentials in errors. */ }
scReply(['error' => 'SoundCloud unavailable'], 502);
