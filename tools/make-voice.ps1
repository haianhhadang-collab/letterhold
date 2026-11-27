# Tạo tệp đọc to cho chữ cái A–Z và mọi từ trong data.js bằng giọng SAPI có sẵn của Windows (Microsoft Zira, en-US),
# rồi nén sang MP3 bằng ffmpeg. Chạy:  powershell -ExecutionPolicy Bypass -File letterhold\tools\make-voice.ps1
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $here
$out = Join-Path $root "www\voice"
New-Item -ItemType Directory -Force $out | Out-Null
$tmp = Join-Path $env:TEMP "lh-voice"
New-Item -ItemType Directory -Force $tmp | Out-Null

# Lấy danh sách từ từ data.js (khóa của LH.WORDS)
$data = Get-Content (Join-Path $root "www\js\data.js") -Raw -Encoding UTF8
$block = [regex]::Match($data, 'LH\.WORDS = \{([\s\S]*?)\n\};').Groups[1].Value
$words = [regex]::Matches($block, '^\s*([A-Z]+):', 'Multiline') | ForEach-Object { $_.Groups[1].Value }

Add-Type -AssemblyName System.Speech
$syn = New-Object System.Speech.Synthesis.SpeechSynthesizer
try { $syn.SelectVoice("Microsoft Zira Desktop") } catch { }
$syn.Rate = -1
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)

$items = @()
foreach ($c in [char[]]"ABCDEFGHIJKLMNOPQRSTUVWXYZ") { $items += ,@("$c".ToLower(), "$c.") }
foreach ($w in $words) { $items += ,@($w.ToLower(), $w.ToLower()) }

foreach ($it in $items) {
  $name = $it[0]; $text = $it[1]
  $wav = Join-Path $tmp "$name.wav"
  $mp3 = Join-Path $out "$name.mp3"
  $syn.SetOutputToWaveFile($wav, $fmt)
  $syn.Speak($text)
  $syn.SetOutputToNull()
  # cắt lặng đầu/cuối, chuẩn hóa âm lượng, nén mp3 mono 48 kbps
  & ffmpeg -y -loglevel error -i $wav -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-16:TP=-1.5" -ac 1 -ar 22050 -b:a 48k $mp3
}
$syn.Dispose()
Write-Host ("Xong: " + $items.Count + " tệp trong " + $out)
