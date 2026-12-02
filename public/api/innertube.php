<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

$raw = file_get_contents('php://input');
$input = json_decode($raw, true);
if (!is_array($input)) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid JSON payload']);
    exit;
}

$endpoint = $input['endpoint'] ?? '';
$allowed = ['browse', 'search', 'next', 'player', 'music/get_search_suggestions'];
if (!in_array($endpoint, $allowed, true)) {
    http_response_code(400);
    echo json_encode(['error' => 'Unsupported endpoint']);
    exit;
}

$body = $input['body'] ?? [];
$hl = $input['hl'] ?? 'en';
$gl = $input['gl'] ?? 'US';

if (!isset($body['context'])) {
    $body['context'] = [
        'client' => [
            'clientName' => 'WEB_REMIX',
            'clientVersion' => '1.20250101.01.00',
            'hl' => $hl,
            'gl' => $gl,
        ],
    ];
}

$url = 'https://music.youtube.com/youtubei/v1/' . $endpoint . '?prettyPrint=false';

$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => json_encode($body),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'Origin: https://music.youtube.com',
        'Referer: https://music.youtube.com/',
        'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'X-Goog-Visitor-Id: CgtlVnN0a2hYQ0xHbyjK2_e9BjIKCgJVUxIEGgAgQw%3D%3D',
    ],
]);

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$err = curl_error($ch);
curl_close($ch);

if ($response === false) {
    http_response_code(502);
    echo json_encode(['error' => 'Upstream InnerTube error: ' . $err]);
    exit;
}

http_response_code($httpCode ?: 200);
echo $response;
