<?php
// Audio stream resolver & chunked range proxy for Mochy Music Web
// Primary: VISIONOS with minted visitorData (serves full track without PoToken, matching Mochy Android).
// Fallback: IOS / ANDROID_VR / Piped with bounded 1MB range chunks.

@set_time_limit(0);
@ini_set('zlib.output_compression', 'Off');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, HEAD, OPTIONS');
header('Access-Control-Allow-Headers: Range, Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$videoId = preg_replace('/[^a-zA-Z0-9_-]/', '', $_GET['id'] ?? '');
$pipedBase = rtrim($_GET['piped'] ?? '', '/');
$infoOnly = isset($_GET['info']) && $_GET['info'] === '1';

if ($videoId === '') {
    http_response_code(400);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Missing video id']);
    exit;
}

define('CHUNK_SIZE', 1048576); // 1MB
define('VISIONOS_UA', 'com.google.visionos.youtube/1.04(RealityDevice17,1; U; CPU visionOS 26_6_0 like Mac OS X; US)');

function visionOsClientContext(?string $visitorData = null): array {
    $c = [
        'clientName' => 'VISIONOS',
        'clientVersion' => '1.04',
        'clientScreen' => 'WATCH',
        'platform' => 'MOBILE',
        'osName' => 'visionOS',
        'osVersion' => '26.6.0.23O770',
        'deviceMake' => 'Apple',
        'deviceModel' => 'RealityDevice17,1',
        'gl' => 'US',
        'hl' => 'en',
        'utcOffsetMinutes' => 0,
    ];
    if ($visitorData !== null) {
        $c['visitorData'] = $visitorData;
    }
    return $c;
}

function getVisionOsVisitorId(bool $forceRefresh = false): ?string {
    $cacheFile = rtrim(sys_get_temp_dir(), '/\\') . '/mochy_visionos_visitor.json';
    if (!$forceRefresh && is_file($cacheFile)) {
        $raw = @file_get_contents($cacheFile);
        $cached = $raw ? json_decode($raw, true) : null;
        if (is_array($cached) && ($cached['expiresAt'] ?? 0) > time() && !empty($cached['id'])) {
            return $cached['id'];
        }
    }

    $ch = curl_init('https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode(['context' => ['client' => visionOsClientContext()]]),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'User-Agent: ' . VISIONOS_UA,
            'X-Goog-Api-Format-Version: 2',
            'X-YouTube-Client-Name: 101',
            'X-YouTube-Client-Version: 1.04',
        ],
    ]);
    $res = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($code !== 200 || !$res) return null;
    $json = json_decode($res, true);
    $id = $json['responseContext']['visitorData'] ?? null;
    if (is_string($id) && $id !== '') {
        @file_put_contents($cacheFile, json_encode(['id' => $id, 'expiresAt' => time() + 1800]));
        return $id;
    }
    return null;
}

function requestPlayer(string $videoId, array $client, string $userAgent, array $extraHeaders = []): ?array {
    $payload = [
        'context' => ['client' => $client],
        'videoId' => $videoId,
        'contentCheckOk' => true,
        'racyCheckOk' => true,
    ];

    $headers = array_merge([
        'Content-Type: application/json',
        'User-Agent: ' . $userAgent,
    ], $extraHeaders);

    $ch = curl_init('https://www.youtube.com/youtubei/v1/player?prettyPrint=false');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($payload),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_HTTPHEADER => $headers,
    ]);
    $res = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($code !== 200 || !$res) return null;
    $json = json_decode($res, true);
    return is_array($json) ? $json : null;
}

function probeRange(string $url, string $ua, string $range): ?int {
    $ch = curl_init($url);
    $total = 0;
    curl_setopt_array($ch, [
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => [
            'User-Agent: ' . $ua,
            'Range: ' . $range,
        ],
        CURLOPT_HEADERFUNCTION => function ($curl, $line) use (&$total) {
            if (stripos($line, 'content-range:') === 0 && preg_match('/\/(\d+)/', $line, $m)) {
                $total = (int)$m[1];
            }
            return strlen($line);
        },
    ]);
    curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($code !== 200 && $code !== 206) return null;
    return $total;
}

function validateFormat(array $cand, string $ua, bool $verifyEndByte): ?array {
    $probedTotal = probeRange($cand['url'], $ua, 'bytes=0-0');
    if ($probedTotal === null) return null;

    $total = (int)($cand['contentLength'] ?? $probedTotal);
    if ($total <= 0) return null;

    if ($verifyEndByte && $total > 1) {
        $last = $total - 1;
        if (probeRange($cand['url'], $ua, "bytes=$last-$last") === null) {
            return null;
        }
    }

    $mime = trim(explode(';', $cand['mimeType'] ?? 'audio/mp4')[0]);
    return [
        'url' => $cand['url'],
        'ua' => $ua,
        'mimeType' => $mime ?: 'audio/mp4',
        'contentLength' => $total,
        'bitrate' => $cand['bitrate'] ?? null,
        'expiresAt' => time() + 300,
    ];
}

function extractSortedAudioFormats(array $playerData): array {
    $formats = $playerData['streamingData']['adaptiveFormats'] ?? [];
    $candidates = [];
    foreach ($formats as $f) {
        if (!empty($f['url']) && isset($f['mimeType']) && strpos($f['mimeType'], 'audio/') === 0) {
            $candidates[] = $f;
        }
    }
    usort($candidates, function ($a, $b) {
        $aMp4 = strpos($a['mimeType'], 'audio/mp4') === 0 ? 1 : 0;
        $bMp4 = strpos($b['mimeType'], 'audio/mp4') === 0 ? 1 : 0;
        if ($aMp4 !== $bMp4) return $bMp4 <=> $aMp4;
        return ($b['bitrate'] ?? 0) <=> ($a['bitrate'] ?? 0);
    });
    return $candidates;
}

function resolveStream(string $videoId, string $pipedBase, bool $forceRefresh = false): ?array {
    $cacheFile = rtrim(sys_get_temp_dir(), '/\\') . '/mochy_stream_' . $videoId . '.json';
    if (!$forceRefresh && is_file($cacheFile)) {
        $raw = @file_get_contents($cacheFile);
        $cached = $raw ? json_decode($raw, true) : null;
        if (is_array($cached) && ($cached['expiresAt'] ?? 0) > time()) {
            return $cached;
        }
    }

    $chosen = null;

    // 1. Primary: VISIONOS with minted visitorData
    for ($attempt = 0; $attempt < 2; $attempt++) {
        $visitorData = getVisionOsVisitorId($attempt > 0);
        if (!$visitorData) break;
        $data = requestPlayer($videoId, visionOsClientContext($visitorData), VISIONOS_UA, [
            'X-Goog-Api-Format-Version: 2',
            'X-YouTube-Client-Name: 101',
            'X-YouTube-Client-Version: 1.04',
            'X-Goog-Visitor-Id: ' . $visitorData,
        ]);
        if (!$data) continue;
        if (($data['playabilityStatus']['status'] ?? '') === 'LOGIN_REQUIRED') {
            continue;
        }
        foreach (extractSortedAudioFormats($data) as $cand) {
            $validated = validateFormat($cand, VISIONOS_UA, true);
            if ($validated) {
                $chosen = $validated;
                break 2;
            }
        }
        break;
    }

    // 2. Fallback: IOS & ANDROID_VR
    if (!$chosen) {
        $clients = [
            [
                'client' => [
                    'clientName' => 'IOS',
                    'clientVersion' => '21.03.1',
                    'deviceMake' => 'Apple',
                    'deviceModel' => 'iPhone16,2',
                    'osName' => 'iPhone',
                    'osVersion' => '18.2.22C152',
                    'hl' => 'en',
                    'gl' => 'US',
                ],
                'ua' => 'com.google.ios.youtube/21.03.1 (iPhone16,2; U; CPU iOS 18_2 like Mac OS X;)',
            ],
            [
                'client' => [
                    'clientName' => 'ANDROID_VR',
                    'clientVersion' => '1.61.48',
                    'deviceMake' => 'Oculus',
                    'deviceModel' => 'Quest 3',
                    'osName' => 'Android',
                    'osVersion' => '12',
                    'hl' => 'en',
                    'gl' => 'US',
                ],
                'ua' => 'com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12; en_US; Oculus Quest 3; Build/SQ3A.220605.009.A1; Cronet/132.0.6808.3)',
            ],
        ];

        foreach ($clients as $c) {
            $data = requestPlayer($videoId, $c['client'], $c['ua']);
            if (!$data) continue;
            foreach (extractSortedAudioFormats($data) as $cand) {
                $validated = validateFormat($cand, $c['ua'], false);
                if ($validated) {
                    $chosen = $validated;
                    break 2;
                }
            }
        }
    }

    // 3. Optional Piped fallback
    if (!$chosen && $pipedBase !== '') {
        $ch = curl_init($pipedBase . '/streams/' . urlencode($videoId));
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
            CURLOPT_TIMEOUT => 10,
        ]);
        $pRes = curl_exec($ch);
        curl_close($ch);
        if ($pRes) {
            $pJson = json_decode($pRes, true);
            $audioStreams = $pJson['audioStreams'] ?? [];
            if (!empty($audioStreams)) {
                usort($audioStreams, fn($a, $b) => ($b['bitrate'] ?? 0) <=> ($a['bitrate'] ?? 0));
                $top = $audioStreams[0];
                $ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
                $validated = validateFormat($top, $ua, false);
                if ($validated) {
                    $chosen = $validated;
                }
            }
        }
    }

    if ($chosen) {
        @file_put_contents($cacheFile, json_encode($chosen));
    }

    return $chosen;
}

$chosen = resolveStream($videoId, $pipedBase, isset($_GET['retry']));

if (!$chosen || empty($chosen['url'])) {
    http_response_code(404);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'No playable audio stream found']);
    exit;
}

if ($infoOnly) {
    header('Content-Type: application/json');
    echo json_encode([
        'mimeType' => $chosen['mimeType'],
        'bitrate' => $chosen['bitrate'],
        'contentLength' => $chosen['contentLength'],
    ]);
    exit;
}

$total = (int)$chosen['contentLength'];
$start = 0;
$end = $total - 1;
$isPartial = false;

if (!empty($_SERVER['HTTP_RANGE'])) {
    if (!preg_match('/^bytes=(\d*)-(\d*)$/i', trim($_SERVER['HTTP_RANGE']), $m)) {
        http_response_code(416);
        header("Content-Range: bytes */$total");
        exit;
    }
    $sStr = $m[1];
    $eStr = $m[2];
    if ($sStr === '' && $eStr !== '') {
        $start = max(0, $total - (int)$eStr);
        $end = $total - 1;
    } elseif ($sStr !== '') {
        $start = (int)$sStr;
        $end = $eStr !== '' ? min((int)$eStr, $total - 1) : ($total - 1);
    }
    if ($start < 0 || $start >= $total || $start > $end) {
        http_response_code(416);
        header("Content-Range: bytes */$total");
        exit;
    }
    $isPartial = true;
}

http_response_code($isPartial ? 206 : 200);
header('Content-Type: ' . $chosen['mimeType']);
header('Accept-Ranges: bytes');
header('Content-Length: ' . ($end - $start + 1));
if ($isPartial) {
    header("Content-Range: bytes $start-$end/$total");
}

if ($_SERVER['REQUEST_METHOD'] === 'HEAD') {
    exit;
}

while (ob_get_level() > 0) {
    @ob_end_flush();
}

$offset = $start;
$refreshed = false;

while ($offset <= $end && !connection_aborted()) {
    $chunkEnd = min($offset + CHUNK_SIZE - 1, $end);
    $chunk = '';
    $expectedLength = $chunkEnd - $offset + 1;
    $actualRange = '';

    $ch = curl_init($chosen['url']);
    curl_setopt_array($ch, [
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
        CURLOPT_HTTPHEADER => [
            'User-Agent: ' . $chosen['ua'],
            "Range: bytes=$offset-$chunkEnd",
        ],
        CURLOPT_RETURNTRANSFER => false,
        CURLOPT_HEADER => false,
        CURLOPT_HEADERFUNCTION => function ($curl, $header) use (&$actualRange) {
            if (stripos($header, 'HTTP/') === 0) $actualRange = '';
            if (stripos($header, 'Content-Range:') === 0) $actualRange = trim(substr($header, 14));
            return strlen($header);
        },
        CURLOPT_TIMEOUT => 30,
        CURLOPT_WRITEFUNCTION => function ($curl, $data) use (&$chunk, $expectedLength) {
            if (connection_aborted()) return 0;
            $len = strlen($data);
            if (strlen($chunk) + $len > $expectedLength) return 0;
            $chunk .= $data;
            return $len;
        },
    ]);

    $ok = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if (($code === 403 || $code === 410) && !$refreshed) {
        $refreshed = true;
        $newChosen = resolveStream($videoId, $pipedBase, true);
        if ($newChosen && (int)$newChosen['contentLength'] === $total && $newChosen['mimeType'] === $chosen['mimeType']) {
            $chosen = $newChosen;
            continue;
        }
    }

    if (!$ok || $code !== 206 || $actualRange !== "bytes $offset-$chunkEnd/$total" || strlen($chunk) !== $expectedLength) {
        if (!headers_sent()) {
            http_response_code(502);
            header_remove('Content-Length');
            header_remove('Content-Range');
        }
        break;
    }
    echo $chunk;
    flush();
    $offset += $expectedLength;
}
