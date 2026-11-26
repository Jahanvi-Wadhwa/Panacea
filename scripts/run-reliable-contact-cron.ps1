$ErrorActionPreference = "Stop"

$project = "D:\PROJECTS\Panacea"
$envFile = Join-Path $project ".env.local"

$line = Get-Content $envFile |
    Where-Object { $_ -match '^CRON_SECRET=' } |
    Select-Object -First 1

if (-not $line) {
    throw "CRON_SECRET was not found in .env.local"
}

$secret = ($line -replace '^CRON_SECRET=', '').Trim().Trim('"').Trim("'")

if (-not $secret) {
    throw "CRON_SECRET is empty"
}

try {
    $response = Invoke-RestMethod `
        -Uri "http://localhost:3000/api/cron/escalations" `
        -Method POST `
        -Headers @{ Authorization = "Bearer $secret" } `
        -TimeoutSec 60

    $log = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') SUCCESS " +
        ($response | ConvertTo-Json -Compress)

    Add-Content -Path (Join-Path $project "reliable-contact-cron.log") -Value $log
}
catch {
    $log = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ERROR $($_.Exception.Message)"
    Add-Content -Path (Join-Path $project "reliable-contact-cron.log") -Value $log
}
