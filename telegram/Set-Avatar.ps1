param([switch]$Apply)
$ErrorActionPreference = 'Stop'
$stage = 'local setup'
$client = $null
$form = $null
try {
    Add-Type -AssemblyName System.Security.Cryptography.ProtectedData
    $handler = [Net.Http.HttpClientHandler]::new()
    $handler.AllowAutoRedirect = $false
    $route = [Net.Http.HttpClient]::DefaultProxy.GetProxy([uri]'https://api.telegram.org')
    $handler.UseProxy = $false
    if ($route.IsLoopback -and $route.Scheme -eq 'http') {
        $handler.Proxy = [Net.WebProxy]::new($route)
        $handler.UseProxy = $true
    }
    $client = [Net.Http.HttpClient]::new($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(30)
    $stage = 'glowly credentials'
    $path = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'glowly\bot.dat'
    $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    $key = [Text.Encoding]::UTF8.GetString($bytes).Trim()
    [Array]::Clear($bytes, 0, $bytes.Length)
    if ($key -notmatch '^\d+:[a-zA-Z0-9_-]+$') { throw 'Invalid key' }
    $client.BaseAddress = [uri]"https://api.telegram.org/bot$key/"
    $key = $null
    function Invoke-GlowlyApi($method, $body = $null) {
        $response = $client.PostAsync($method, $body).GetAwaiter().GetResult()
        try {
            $data = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
            if (!$response.IsSuccessStatusCode -or !$data.ok) {
                Write-Host ('Telegram HTTP ' + [int]$response.StatusCode)
                throw 'Request failed'
            }
            return $data.result
        } finally { $response.Dispose() }
    }
    $stage = 'verify bot identity'
    $me = Invoke-GlowlyApi 'getMe'
    if (!$me.is_bot -or $me.username -cne 'glowly_care_calendar_bot') { throw 'Wrong account' }
    Write-Host 'Verified @glowly_care_calendar_bot'
    function Get-GlowlyAvatar {
        $photos = Invoke-GlowlyApi "getUserProfilePhotos?user_id=$($me.id)&limit=1"
        if ($photos.total_count -gt 0) { return $photos.photos[0][-1] }
    }
    $stage = 'read current avatar'
    $before = Get-GlowlyAvatar
    if ($Apply) {
        $stage = 'upload avatar'
        $form = [Net.Http.MultipartFormDataContent]::new()
        $form.Add([Net.Http.StringContent]::new('{"type":"static","photo":"attach://avatar"}'), 'photo')
        $photo = [Net.Http.ByteArrayContent]::new([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'glowly.jpg')))
        $photo.Headers.ContentType = [Net.Http.Headers.MediaTypeHeaderValue]::new('image/jpeg')
        $form.Add($photo, 'avatar', 'glowly.jpg')
        if ((Invoke-GlowlyApi 'setMyProfilePhoto' $form) -ne $true) { throw 'Upload failed' }
        Write-Host 'Telegram accepted the avatar'
        $stage = 'verify changed avatar'
        foreach ($attempt in 1..5) {
            Start-Sleep -Seconds 2
            $current = Get-GlowlyAvatar
            if ($current -and $current.file_unique_id -ne $before.file_unique_id) { break }
        }
        if (!$current -or $current.file_unique_id -eq $before.file_unique_id) { throw 'Change pending' }
        Write-Host 'New avatar verified'
    } else { $current = $before }
    if ($current) { Write-Host "Avatar size $($current.width)x$($current.height)" }
    else { Write-Host 'No current avatar' }
} catch {
    Write-Host "Failed during $stage ($($_.Exception.GetBaseException().GetType().Name))"
    exit 1
} finally {
    $key = $null
    if ($form) { $form.Dispose() }
    if ($client) { $client.Dispose() }
}
