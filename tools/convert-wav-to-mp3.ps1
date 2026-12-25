<#
.SYNOPSIS
  audio/voices-announcer/ 内の未圧縮 WAV ファイルを Windows 標準エンコーダ（MediaTranscoder）で
  軽量な MP3（128kbps 相当）へ一括変換し、announcer-manifest.js を最新化します。

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\tools\convert-wav-to-mp3.ps1 -DeleteWav
#>
param(
  [string]$AnnouncerDir = (Join-Path (Split-Path -Parent $PSScriptRoot) "audio\voices-announcer"),
  [switch]$DeleteWav
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $AnnouncerDir)) {
  throw "フォルダが見つかりません: $AnnouncerDir"
}

# Windows 標準 WinRT メディア変換 API をロード（FFmpeg 不要・メモリ内ストリーム処理で高速変換）
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.DataWriter, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType=WindowsRuntime]
$null = [Windows.Media.Transcoding.MediaTranscoder, Windows.Media.Transcoding, ContentType=WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
$asTaskProg = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncActionWithProgress`1'
})[0]

function Await-WinRtOp($op, $resType) {
  $t = $asTaskGeneric.MakeGenericMethod($resType).Invoke($null, @($op))
  $t.Wait()
  return $t.Result
}

$wavFiles = @(Get-ChildItem -LiteralPath $AnnouncerDir -Filter "*.wav" -File | Sort-Object Name)
if ($wavFiles.Count -eq 0) {
  Write-Host "変換対象の WAV ファイルはありません。" -ForegroundColor Cyan
  exit 0
}

$totalIn = 0L
$totalOut = 0L
$converted = 0
$profile = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp3([Windows.Media.MediaProperties.AudioEncodingQuality]::Medium)
$transcoder = New-Object Windows.Media.Transcoding.MediaTranscoder

foreach ($wf in $wavFiles) {
  $baseName = [System.IO.Path]::GetFileNameWithoutExtension($wf.Name)
  $mp3Path = Join-Path $AnnouncerDir ($baseName + ".mp3")

  $wavBytes = [System.IO.File]::ReadAllBytes($wf.FullName)
  $totalIn += $wavBytes.Length

  $inStream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  $writer = New-Object Windows.Storage.Streams.DataWriter($inStream)
  $writer.WriteBytes($wavBytes)
  $null = Await-WinRtOp ($writer.StoreAsync()) ([uint32])
  $null = $writer.DetachStream()
  $inStream.Seek(0)

  $outStream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  $prep = Await-WinRtOp ($transcoder.PrepareStreamTranscodeAsync($inStream, $outStream, $profile)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
  if (-not $prep.CanTranscode) {
    $inStream.Dispose()
    $outStream.Dispose()
    throw "変換に失敗しました: $($wf.Name) (理由: $($prep.FailureReason))"
  }

  $t2 = $asTaskProg.MakeGenericMethod([double]).Invoke($null, @($prep.TranscodeAsync()))
  $t2.Wait()

  $outSize = [uint32]$outStream.Size
  $outStream.Seek(0)
  $reader = New-Object Windows.Storage.Streams.DataReader($outStream)
  $null = Await-WinRtOp ($reader.LoadAsync($outSize)) ([uint32])
  $outBytes = New-Object byte[] $outSize
  $reader.ReadBytes($outBytes)

  $inStream.Dispose()
  $outStream.Dispose()

  # 有効な MP3 ヘッダ（ID3 または MPEG フレーム同期）とサイズを検証してから保存
  $validHeader = ($outBytes.Length -ge 2048) -and (
    ($outBytes[0] -eq 73 -and $outBytes[1] -eq 68 -and $outBytes[2] -eq 51) -or
    ($outBytes[0] -eq 255 -and ($outBytes[1] -band 224) -eq 224)
  )
  if (-not $validHeader) {
    throw "出力MP3の検証に失敗しました: $($wf.Name) (size=$($outBytes.Length))"
  }

  [System.IO.File]::WriteAllBytes($mp3Path, $outBytes)
  $totalOut += $outBytes.Length
  $converted++

  if ($DeleteWav) {
    Remove-Item -LiteralPath $wf.FullName -Force
  }

  Write-Host ("  OK: {0} ({1:N1} KB -> {2:N1} KB)" -f $wf.Name, ($wavBytes.Length / 1KB), ($outBytes.Length / 1KB))
}

$savedPct = if ($totalIn -gt 0) { (1.0 - ($totalOut / $totalIn)) * 100.0 } else { 0 }
Write-Host ("変換完了: {0} 件 / {1:N1} KB -> {2:N1} KB ({3:N1}% 削減)" -f $converted, ($totalIn / 1KB), ($totalOut / 1KB), $savedPct) -ForegroundColor Green

# マニフェスト自動再生成
$scanScript = Join-Path $PSScriptRoot "scan-voices.ps1"
if (Test-Path -LiteralPath $scanScript) {
  & $scanScript -AnnouncerDir $AnnouncerDir
}
