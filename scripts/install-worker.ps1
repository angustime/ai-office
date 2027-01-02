# 安裝或移除「自動開工」。安裝：執行這個檔案。移除：加上 -Remove
param([switch]$Remove)
$name = 'AI虛擬辦公室自動開工'
$old = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if ($old) { Stop-ScheduledTask -TaskName $name; Unregister-ScheduledTask -TaskName $name -Confirm:$false }
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'ai-office\\scripts\\worker\.mjs' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
if ($Remove) { "已移除：$name"; return }

$home2 = Join-Path $env:USERPROFILE 'AI_Projects_Tools\office'
New-Item -ItemType Directory -Force $home2 | Out-Null
$node = (Get-Command node).Source
$worker = Join-Path $PSScriptRoot 'worker.mjs'
# 用小程式在背後啟動，不會跳出黑色視窗
$vbs = Join-Path $home2 'start.vbs'
"CreateObject(""WScript.Shell"").Run """"""$node"""" """"$worker"""""", 0, True" | Out-File -LiteralPath $vbs -Encoding Unicode

$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "//B ""$vbs""" -WorkingDirectory $home2
# 登入 Windows 時啟動；之後每分鐘看一次，停掉了就重新啟動，已經在跑就不重複
$user = "$env:USERDOMAIN\$env:USERNAME"
$logon = New-ScheduledTaskTrigger -AtLogOn -User $user
$every = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
$set = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$who = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger $logon, $every -Settings $set -Principal $who -Description 'Angus 在辦公室網頁派工後，叫 AI 開始做' | Out-Null
Start-ScheduledTask -TaskName $name
"已安裝並啟動：$name"
