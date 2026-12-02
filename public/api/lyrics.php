<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$title = trim($_GET['title'] ?? '');
$artist = trim($_GET['artist'] ?? '');
$album = trim($_GET['album'] ?? '');
$duration = isset($_GET['duration']) ? (int)$_GET['duration'] : 0;

if ($title === '' && $artist === '') {
    http_response_code(400);
    echo json_encode(['error' => 'Missing title or artist']);
    exit;
}

function fetchUrl(string $url): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => [
            'User-Agent: MochyMusicWeb/1.0 (https://github.com/realidkroo/mochy-music)',
            'Accept: application/json',
        ],
    ]);
    $body = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return [$code, $body];
}

// 1. Try exact match on lrclib.net/api/get
$params = ['track_name' => $title, 'artist_name' => $artist];
if ($album !== '') $params['album_name'] = $album;
if ($duration > 0) $params['duration'] = $duration;

[$code, $body] = fetchUrl('https://lrclib.net/api/get?' . http_build_query($params));
$plainResult = null;
if ($code === 200 && $body) {
    $data = json_decode($body, true);
    if (is_array($data) && !empty($data['syncedLyrics'])) {
        echo json_encode(['source' => 'lrclib', 'data' => $data]);
        exit;
    }
    if (!empty($data['plainLyrics'])) $plainResult = $data;
}

// 2. Fallback to lrclib.net/api/search
$q = $title;
[$sCode, $sBody] = fetchUrl('https://lrclib.net/api/search?' . http_build_query(['q' => $q]));
if ($sCode === 200 && $sBody) {
    $list = json_decode($sBody, true);
    if (is_array($list) && count($list) > 0) {
        echo json_encode(['source' => 'lrclib-search', 'data' => $plainResult, 'candidates' => $list]);
        exit;
    }
}

echo json_encode(['source' => $plainResult ? 'lrclib' : 'none', 'data' => $plainResult]);
