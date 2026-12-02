<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

echo json_encode([
    'ok' => true,
    'service' => 'haruna-api',
    'php' => PHP_VERSION,
    'curl' => function_exists('curl_init'),
]);
