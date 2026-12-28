# Installs a user-level Windows Scheduled Task so KEYFLOW Universal Stream Hub
# starts automatically at Windows logon on 127.0.0.1:4310 (no Admin prompt needed).
$ErrorActionPreference = 'Stop'

$TaskName = 'KEYFLOW-Stream-Hub'
$NodeExe = 'C:\Program Files\nodejs\node.exe'
$HubMain = 'C:\Users\sachd\KEYFLOWOS\apps\stream-hub\dist\src\main.js'
$WorkDir = 'C:\Users\sachd\KEYFLOWOS\apps\stream-hub'

if (-not (Test-Path $NodeExe)) {
  throw "Node executable not found at $NodeExe"
}
if (-not (Test-Path $HubMain)) {
  throw "Built Stream Hub entry not found at $HubMain (run pnpm --filter @keyflow/stream-hub build first)"
}

$Action = New-ScheduledTaskAction -Execute $NodeExe -Argument "`"$HubMain`"" -WorkingDirectory $WorkDir
$Trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$Settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Seconds 0)

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $Action `
  -Trigger $Trigger `
  -Settings $Settings `
  -Description 'KEYFLOWOS Always-On Universal Stream Hub (127.0.0.1:4310)' `
  -Force | Out-Null

Write-Output "Registered Windows auto-start task '$TaskName' for user $env:USERNAME."
