# 사용자 알림: NOTIFY_WEBHOOK > Windows 토스트 > pending/questions.md 기록. 실패해도 종료 코드 0.
param([Parameter(Mandatory)][string]$Message)
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path $PSScriptRoot -Parent
$utf8 = [Text.UTF8Encoding]::new($false)

# 항상 먼저 기록해 알림 채널이 모두 실패해도 질문이 남게 한다
$q = Join-Path $root 'pending/questions.md'
$line = "- [$(Get-Date -Format 'yyyy-MM-dd HH:mm')] $Message"
$t = if (Test-Path $q) { [IO.File]::ReadAllText($q, $utf8) } else { "## 미답변`n`n## 답변됨`n" }
$t = [regex]::Replace($t, '(?m)^## 답변됨', "$line`n`n## 답변됨", 1)
[IO.File]::WriteAllText($q, $t, $utf8)

$hook = $env:NOTIFY_WEBHOOK
$envFile = Join-Path $root '.env'
if (-not $hook -and (Test-Path $envFile)) {
  $m = Select-String -Path $envFile -Pattern '^\s*NOTIFY_WEBHOOK\s*=\s*(.+?)\s*$' | Select-Object -First 1
  if ($m) { $hook = $m.Matches[0].Groups[1].Value.Trim('"', "'") }
}

# 웹훅 서비스마다 본문 키가 달라 text/content 를 함께 보낸다 (슬랙·디스코드 호환; 텔레그램은 URL에 chat_id 필요)
if ($hook) {
  $body = @{ text = $Message; content = $Message } | ConvertTo-Json -Compress
  Invoke-RestMethod -Uri $hook -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) | Out-Null
  if ($?) { exit 0 }
}

try {
  [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent('ToastText02')
  $n = $xml.GetElementsByTagName('text')
  $n[0].AppendChild($xml.CreateTextNode('핀다유입봇')) | Out-Null
  $n[1].AppendChild($xml.CreateTextNode($Message)) | Out-Null
  $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
} catch {}
exit 0
