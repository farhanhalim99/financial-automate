# Financial Automate — Zero-Install Local Server & Webhook Receiver
# Run in PowerShell: .\start-server.ps1
param(
  [int]$Port = 8787
)

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DataDir = Join-Path $RootDir "data"
if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir | Out-Null }
$CapturesFile = Join-Path $DataDir "captures.json"
if (-not (Test-Path $CapturesFile)) { "[]" | Set-Content -Path $CapturesFile -Encoding UTF8 }

$Listener = New-Object System.Net.HttpListener
$Prefix = "http://localhost:$Port/"
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host ""
Write-Host "  Financial Automate running at $Prefix" -ForegroundColor Cyan
Write-Host "  Webhook endpoint: POST ${Prefix}api/capture" -ForegroundColor Green
Write-Host "  Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
}

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $Req = $Context.Request
    $Res = $Context.Response
    $Path = $Req.Url.AbsolutePath

    try {
      if ($Path -eq "/api/captures" -and $Req.HttpMethod -eq "GET") {
        $Json = Get-Content -Path $CapturesFile -Raw -Encoding UTF8
        if ([string]::IsNullOrWhiteSpace($Json)) { $Json = "[]" }
        $Body = "{`"items`":$Json}"
        $Bytes = [System.Text.Encoding]::UTF8.GetBytes($Body)
        $Res.ContentType = "application/json; charset=utf-8"
        $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
      }
      elseif ($Path -eq "/api/capture" -and $Req.HttpMethod -eq "POST") {
        $Reader = New-Object System.IO.StreamReader($Req.InputStream, [System.Text.Encoding]::UTF8)
        $RawBody = $Reader.ReadToEnd()
        $Payload = $RawBody | ConvertFrom-Json
        $Existing = Get-Content -Path $CapturesFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $List = @()
        if ($Existing) { $List += $Existing }
        $List += $Payload
        $List | ConvertTo-Json -Depth 5 | Set-Content -Path $CapturesFile -Encoding UTF8

        $Bytes = [System.Text.Encoding]::UTF8.GetBytes("{`"ok`":true}")
        $Res.ContentType = "application/json; charset=utf-8"
        $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
      }
      else {
        $RelPath = if ($Path -eq "/") { "index.html" } else { $Path.TrimStart('/') -replace '/', '\' }
        $FullPath = [System.IO.Path]::GetFullPath((Join-Path $RootDir $RelPath))
        if ($FullPath.StartsWith($RootDir) -and (Test-Path $FullPath -PathType Leaf)) {
          $Ext = [System.IO.Path]::GetExtension($FullPath).ToLower()
          $Res.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
          $Bytes = [System.IO.File]::ReadAllBytes($FullPath)
          $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
        } else {
          $Res.StatusCode = 404
        }
      }
    } catch {
      $Res.StatusCode = 500
    } finally {
      $Res.Close()
    }
  }
} finally {
  $Listener.Stop()
}
