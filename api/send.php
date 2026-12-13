<?php
// Contact form -> Telegram. Works on any hosting with PHP 7.4+ (curl or allow_url_fopen).
header('Content-Type: application/json; charset=utf-8');

function out($code, $data) { http_response_code($code); echo json_encode($data); exit; }

if ($_SERVER['REQUEST_METHOD'] !== 'POST') { header('Allow: POST'); out(405, ['ok' => false, 'error' => 'method']); }

$cfgFile = __DIR__ . '/config.php';
if (!is_file($cfgFile)) out(500, ['ok' => false, 'error' => 'config']);
$cfg = require $cfgFile;
$token = $cfg['bot_token'] ?? '';
$chats = array_filter(array_map('trim', (array)($cfg['chat_ids'] ?? [])));
if (!$token || !$chats) out(500, ['ok' => false, 'error' => 'config']);

$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) $in = $_POST;

// honeypot: bots fill the hidden "website" field
if (!empty($in['website'])) out(200, ['ok' => true]);

$clip = function ($v, $n) { return mb_substr(trim((string)($v ?? '')), 0, $n, 'UTF-8'); };
$name    = $clip($in['name'] ?? '', 100);
$phone   = $clip($in['phone'] ?? '', 40);
$message = $clip($in['message'] ?? '', 2000);
$langs   = ['uz' => "O'zbekcha", 'ru' => 'Русский', 'en' => 'English'];
$lang    = $langs[$in['lang'] ?? ''] ?? '—';

if (mb_strlen($name, 'UTF-8') < 2 || strlen(preg_replace('/\D/', '', $phone)) < 7) {
    out(400, ['ok' => false, 'error' => 'validation']);
}

// simple rate limit: 1 message / 20 s per IP
$ip = $_SERVER['REMOTE_ADDR'] ?? 'x';
$lock = sys_get_temp_dir() . '/atles_' . md5($ip);
if (is_file($lock) && time() - filemtime($lock) < 20) out(429, ['ok' => false, 'error' => 'rate']);
@touch($lock);

$dt = new DateTime('now', new DateTimeZone('Asia/Tashkent'));
$text = implode("\n", [
    '🧵 Yangi ariza — atles saytidan',
    '',
    "👤 Ism: $name",
    "📞 Telefon: $phone",
    '💬 Xabar: ' . ($message !== '' ? $message : '—'),
    '',
    "🌐 Til: $lang",
    '🕒 ' . $dt->format('d.m.Y H:i') . ' (Toshkent)',
]);

$api = $cfg['api_base'] ?? 'https://api.telegram.org';
$allOk = true;
foreach ($chats as $chat) {
    $payload = json_encode(['chat_id' => $chat, 'text' => $text, 'disable_web_page_preview' => true]);
    $url = "$api/bot$token/sendMessage";
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload, CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_TIMEOUT => 10]);
        $resp = curl_exec($ch);
        curl_close($ch);
    } else {
        $resp = @file_get_contents($url, false, stream_context_create(['http' => [
            'method' => 'POST', 'header' => "Content-Type: application/json\r\n", 'content' => $payload, 'timeout' => 10]]));
    }
    $r = json_decode((string)$resp, true);
    if (empty($r['ok'])) { $allOk = false; error_log('Telegram error: ' . $resp); }
}

$allOk ? out(200, ['ok' => true]) : out(502, ['ok' => false, 'error' => 'telegram']);
