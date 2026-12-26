<#
.SYNOPSIS
  Google AI Studio（Gemini TTS API）を使い、熱血アナウンサー実況の不足分11セリフを
  audio/voices-announcer/ へ一括自動生成して WAV 保存＆マニフェスト更新します。

.DESCRIPTION
  ffmpeg 不要・Windows 標準 PowerShell のみで動作します。
  Google AI Studio（https://aistudio.google.com/apikey）で取得した無料 API キーを指定して実行してください。

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\tools\generate-gemini-voices.ps1 -ApiKey "AIza..."
  powershell -ExecutionPolicy Bypass -File .\tools\generate-gemini-voices.ps1 -ApiKey "AIza..." -Voice "Fenrir" -Overwrite
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ApiKey,
  [string]$Voice = "Puck",
  [string]$Model = "gemini-2.5-flash-preview-tts",
  [switch]$Overwrite
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$rootDir = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $rootDir "audio\voices-announcer"
if (-not (Test-Path -LiteralPath $outDir)) {
  New-Item -ItemType Directory -Force -Path $outDir | Out-Null
}

# PCM（16bit / 24kHz / モノラル）に標準WAVヘッダを付与して保存するヘルパー
function Save-PcmAsWav {
  param([byte[]]$PcmBytes, [string]$OutPath, [int]$SampleRate = 24000)
  $channels = 1
  $bitsPerSample = 16
  $byteRate = $SampleRate * $channels * ($bitsPerSample / 8)
  $blockAlign = $channels * ($bitsPerSample / 8)
  $dataSize = $PcmBytes.Length
  $riffSize = 36 + $dataSize

  $ms = New-Object System.IO.MemoryStream
  $bw = New-Object System.IO.BinaryWriter($ms)
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("RIFF"))
  $bw.Write([UInt32]$riffSize)
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("WAVE"))
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("fmt "))
  $bw.Write([UInt32]16)
  $bw.Write([UInt16]1) # PCM
  $bw.Write([UInt16]$channels)
  $bw.Write([UInt32]$SampleRate)
  $bw.Write([UInt32]$byteRate)
  $bw.Write([UInt16]$blockAlign)
  $bw.Write([UInt16]$bitsPerSample)
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("data"))
  $bw.Write([UInt32]$dataSize)
  $bw.Write($PcmBytes)
  $bw.Flush()
  [System.IO.File]::WriteAllBytes($OutPath, $ms.ToArray())
  $bw.Dispose()
  $ms.Dispose()
}

# 不足している独自シーン 11 セリフ（熱血スポーツ実況スタイル指示付き）
$lines = @(
  @{ id = "vo_foul";          mood = "驚いて勢いよく叫ぶように";           text = "ピーッ！後ろからのスライディング！ファウルだー！" },
  @{ id = "vo_foul_pk";       mood = "大興奮して叫ぶように";               text = "ピーッ！ペナルティエリア内のファウル！ピーケーだーっ！" },
  @{ id = "vo_yellow_card";   mood = "ハラハラしながら叫ぶように";         text = "あーっと！イエローカードが出たー！気をつけて！" },
  @{ id = "vo_red_card";      mood = "衝撃を受けて思い切り叫ぶように";     text = "なんとレッドカード！一発退場だーっ！" },
  @{ id = "vo_second_yellow"; mood = "衝撃を受けて勢いよく叫ぶように";     text = "イエローカード2枚目！退場になってしまったーっ！" },
  @{ id = "vo_free_kick";       mood = "ワクワクと気合いを込めて";           text = "さあ、フリーキックだ！パスかシュートを狙おう！" },
  @{ id = "vo_free_kick_enemy"; mood = "ハラハラ緊張感いっぱいに叫ぶように";   text = "ピンチ！ライバルのフリーキックだ！しっかり守ろう！" },
  @{ id = "vo_lob_pass";      mood = "軽快で楽しそうに勢いよく";           text = "フワッと浮き球パス！スペースへ出したー！" },
  @{ id = "vo_centering";     mood = "ワクワク期待感を込めて勢いよく";     text = "ゴール前へナイスセンタリングだーっ！" },
  @{ id = "vo_pass_combo";    mood = "大興奮でテンポよく称賛するように";   text = "お見事！華麗なパスコンボがつながったーっ！" },
  @{ id = "vo_post_hit";      mood = "惜しそうに叫ぶように";               text = "カーン！なんとポストにはじかれたー！" },
  @{ id = "vo_shot_miss";     mood = "惜しそうに勢いよく";                 text = "おしいっ！シュートはゴールのわくの外だー！" },
  @{ id = "vo_gk_throw";             mood = "テンポよく元気いっぱいに";                   text = "キーパー、すかさず味方へスロー！" },
  @{ id = "vo_replay";               mood = "明るくワクワクした実況トーンで";             text = "もういちどスローリプレイで見てみよう！" },
  @{ id = "vo_special_clash";        mood = "大興奮してハラハラドキドキを煽るように叫んで"; text = "うおおっ！キーパーが受け止めたー！しかしボールがまだ唸っている！耐えられるかーっ！？" },
  @{ id = "vo_special_breakthrough"; mood = "限界突破の衝撃と大興奮で思い切り叫ぶように"; text = "耐えきれなーい！キーパーごと吹っ飛ばして、ゴーーール！！" },
  @{ id = "vo_special_miracle_save"; mood = "信じられない奇跡に大感激して叫ぶように";     text = "止めたーっ！なんとひっさつシュートを完全にキャッチしたーっ！ミラクルセーブだーっ！" },
  @{ id = "vo_last_10sec";           mood = "残りわずかの興奮で元気よく叫ぶように";       text = "残り10秒！ラストスパートだーっ！" }
)

$endpoint = "https://generativelanguage.googleapis.com/v1beta/models/${Model}:generateContent?key=${ApiKey}"
Write-Host ("Gemini TTS 生成開始（ボイス: {0} / 全 {1} セリフ）" -f $Voice, $lines.Count) -ForegroundColor Cyan

$success = 0
foreach ($item in $lines) {
  $outPath = Join-Path $outDir ($item.id + ".wav")
  if ((Test-Path -LiteralPath $outPath) -and (-not $Overwrite)) {
    Write-Host ("  [スキップ] 既存あり: {0}.wav" -f $item.id) -ForegroundColor DarkGray
    $success++
    continue
  }

  $prompt = "日本の子供向けアニメサッカー中継の熱血男性アナウンサーになりきって、$($item.mood)次のセリフだけを一気に読み上げてください：`n$($item.text)"
  $bodyObj = @{
    contents = @(
      @{
        parts = @(
          @{ text = $prompt }
        )
      }
    )
    generationConfig = @{
      responseModalities = @("AUDIO")
      speechConfig = @{
        voiceConfig = @{
          prebuiltVoiceConfig = @{
            voiceName = $Voice
          }
        }
      }
    }
  }
  $jsonBody = $bodyObj | ConvertTo-Json -Depth 10
  $utf8Bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonBody)

  try {
    Write-Host ("  [生成中] {0}.wav : {1}" -f $item.id, $item.text) -ForegroundColor Yellow
    $resp = Invoke-RestMethod -Method Post -Uri $endpoint -ContentType "application/json; charset=utf-8" -Body $utf8Bytes
    $inline = $resp.candidates[0].content.parts[0].inlineData
    if (-not $inline -or -not $inline.data) {
      throw "音声データが返却されませんでした。"
    }
    $pcm = [System.Convert]::FromBase64String($inline.data)
    $sr = 24000
    if ($inline.mimeType -match "rate=(\d+)") {
      $sr = [int]$Matches[1]
    }
    Save-PcmAsWav -PcmBytes $pcm -OutPath $outPath -SampleRate $sr
    Write-Host ("  [完了]   {0}.wav ({1:N0} bytes)" -f $item.id, (Get-Item $outPath).Length) -ForegroundColor Green
    $success++
    # 無料枠レート制限に配慮して少し待機
    Start-Sleep -Milliseconds 1500
  } catch {
    Write-Host ("  [失敗]   {0}: {1}" -f $item.id, $_.Exception.Message) -ForegroundColor Red
  }
}

Write-Host ""
Write-Host ("生成結果: {0} / {1} 件 成功" -f $success, $lines.Count) -ForegroundColor Cyan

# マニフェストを自動更新
& (Join-Path $PSScriptRoot "scan-voices.ps1")
