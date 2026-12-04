<?php
header('Content-Type: application/json; charset=utf-8');
$id = $_GET['id'] ?? '';
$type = $_GET['type'] ?? 'album';
if (!is_string($id) || !preg_match('/\A[a-zA-Z0-9]{22}\z/', $id) || !in_array($type, ['album', 'playlist'], true)) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid Spotify collection']);
    exit;
}
$ch = curl_init('https://open.spotify.com/embed/' . $type . '/' . $id);
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 12]);
$html = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
if ($status === 200 && is_string($html) && preg_match('~<script id="__NEXT_DATA__"[^>]*>(.*?)</script>~s', $html, $match)) {
    $page = json_decode($match[1], true);
    $album = $page['props']['pageProps']['state']['data']['entity'] ?? [];
    if (($album['type'] ?? '') === $type && !empty($album['trackList'])) {
        $tracks = array_map(static function ($track) {
            return ['title' => $track['title'] ?? '', 'artist' => $track['subtitle'] ?? '', 'duration' => ($track['duration'] ?? 0) / 1000];
        }, $album['trackList']);
        echo json_encode(['title' => $album['title'] ?? $album['name'] ?? '', 'tracks' => $tracks]);
        exit;
    }
}
http_response_code(502);
echo json_encode(['error' => 'Spotify collection unavailable']);
