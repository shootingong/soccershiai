<#
.SYNOPSIS
  audio/voices-announcer/ フォルダ内の実況音声ファイル（.mp3 / .ogg / .m4a / .wav）を自動検出し、
  audio/voices-announcer/announcer-manifest.js を最新状態へ更新します。

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\tools\scan-voices.ps1
#>
param(
  [string]$AnnouncerDir = (Join-Path (Split-Path -Parent $PSScriptRoot) "audio\voices-announcer")
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $AnnouncerDir)) {
  throw "フォルダが見つかりません: $AnnouncerDir"
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$manifestPath = Join-Path $AnnouncerDir "announcer-manifest.js"

# 必要スロット一覧（今後新しいセリフを追加した際もここへ追記）
$requiredSlots = @(
  "vo_kickoff", "vo_second_half", "vo_extratime", "vo_pk",
  "vo_pass", "vo_lob_pass", "vo_centering", "vo_pass_combo", "vo_free_kick", "vo_free_kick_enemy",
  "vo_trap_miss", "vo_corner_kick_player", "vo_corner_kick_enemy",
  "vo_goal_kick_player", "vo_goal_kick_enemy",
  "vo_throw_in_player", "vo_throw_in_enemy",
  "vo_steal_player", "vo_steal_enemy", "vo_dodge",
  "vo_foul", "vo_foul_pk", "vo_yellow_card", "vo_red_card", "vo_second_yellow",
  "vo_shot_player", "vo_shot_enemy", "vo_header_shot", "vo_volley_shot",
  "vo_special_player", "vo_special_enemy",
  "vo_special_clash", "vo_special_breakthrough", "vo_special_miracle_save",
  "vo_save_player", "vo_save_enemy", "vo_gk_throw",
  "vo_post_hit", "vo_shot_miss",
  "vo_goal_player", "vo_goal_enemy", "vo_tension_max", "vo_last_10sec",
  "vo_halftime", "vo_replay", "vo_win", "vo_lose"
)

# 拡張子の優先順位（軽量な mp3 を最優先）
$extPriority = @{ ".mp3" = 1; ".ogg" = 2; ".m4a" = 3; ".wav" = 4 }
$found = @{}

Get-ChildItem -LiteralPath $AnnouncerDir -File | ForEach-Object {
  $ext = $_.Extension.ToLowerInvariant()
  if (-not $extPriority.ContainsKey($ext)) { return }
  $id = [System.IO.Path]::GetFileNameWithoutExtension($_.Name)
  if (-not $found.ContainsKey($id)) {
    $found[$id] = $_.Name
  } else {
    $curExt = [System.IO.Path]::GetExtension($found[$id]).ToLowerInvariant()
    if ($extPriority[$ext] -lt $extPriority[$curExt]) {
      $found[$id] = $_.Name
    }
  }
}

$keys = @($found.Keys | Sort-Object)
$entries = @()
foreach ($k in $keys) {
  $f = $found[$k] -replace '"', '\"'
  $entries += "    `"$k`": `"$f`""
}

$body = if ($entries.Count -gt 0) { "`n" + ($entries -join ",`n") + "`n  " } else { "" }
$jsContent = @"
/**
 * 熱血アナウンサー実況ファイルマニフェスト（tools/scan-voices.ps1 で自動生成）
 * 登録済み音声: $($keys.Count) 件 / 全 $($requiredSlots.Count) スロット
 */
window.SOCCER_ANNOUNCER_MANIFEST = {
  basePath: './audio/voices-announcer/',
  files: {$body}
};
"@

[System.IO.File]::WriteAllText($manifestPath, $jsContent, $utf8NoBom)
Write-Host "更新完了: $manifestPath" -ForegroundColor Green
Write-Host ("登録済み実況音声: {0} 件 / 必要全 {1} スロット" -f $keys.Count, $requiredSlots.Count) -ForegroundColor Cyan

$missing = @($requiredSlots | Where-Object { -not $found.ContainsKey($_) })
if ($missing.Count -gt 0) {
  Write-Host ("未作成のスロット ({0} 件): {1}" -f $missing.Count, ($missing -join ", ")) -ForegroundColor Yellow
} else {
  Write-Host "全スロットの音声ファイルが揃っています！" -ForegroundColor Green
}
