<#
.SYNOPSIS
    Standalone X (Twitter) video & GIF downloader for Windows (zero dependencies).
.DESCRIPTION
    Extracts all videos, animated GIFs, and photos from an X/Twitter post URL via
    public metadata APIs (FxTwitter -> VxTwitter -> Twitter Syndication fallback),
    downloads the highest-quality MP4/images, and optionally converts videos/GIFs
    to high-quality animated .gif files using FFmpeg.
.EXAMPLE
    .\x-dl.ps1 "https://x.com/user/status/1234567890"
.EXAMPLE
    .\x-dl.ps1 "https://x.com/user/status/1234567890" -Mode gif -OutputDir .\downloads
#>
param(
    [Parameter(Position = 0)]
    [string]$Url,

    [ValidateSet('', 'mp4', 'gif', 'both')]
    [string]$Mode = '',

    [string]$OutputDir = '',

    [string]$Prefix = '',

    [int]$Fps = 0,

    [int]$MaxWidth = 0,

    [string]$FfmpegPath = '',

    [switch]$Json
)

$ErrorActionPreference = 'Stop'

try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
} catch {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
}

function Write-Info {
    param([string]$Message)
    if (-not $Json) {
        Write-Host $Message
    }
}

function Find-Ffmpeg {
    param([string]$ExplicitPath)

    if ($ExplicitPath) {
        if (Test-Path -LiteralPath $ExplicitPath) { return $ExplicitPath }
        throw "Specified ffmpeg path not found: $ExplicitPath"
    }

    if ($env:FFMPEG_PATH -and (Test-Path -LiteralPath $env:FFMPEG_PATH)) {
        return $env:FFMPEG_PATH
    }

    $cmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if ($cmd -and (Test-Path -LiteralPath $cmd.Source)) {
        return $cmd.Source
    }

    $candidates = @(
        'C:\ffmpeg\bin\ffmpeg.exe',
        'C:\Program Files\ffmpeg\bin\ffmpeg.exe',
        (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\ffmpeg.exe'),
        (Join-Path $env:USERPROFILE 'scoop\shims\ffmpeg.exe'),
        'C:\ProgramData\chocolatey\bin\ffmpeg.exe'
    )

    foreach ($c in $candidates) {
        if ($c -and (Test-Path -LiteralPath $c)) {
            return $c
        }
    }

    # Generic shallow lookup in Program Files for bundled ffmpeg.exe
    foreach ($root in @('C:\Program Files', 'C:\Program Files (x86)')) {
        if (Test-Path -LiteralPath $root) {
            $found = Get-ChildItem -Path $root -Filter 'ffmpeg.exe' -Recurse -Depth 2 -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($found) {
                return $found.FullName
            }
        }
    }

    return $null
}

function Parse-XUrl {
    param([string]$RawUrl)

    if ($RawUrl -match '(?:https?://)?(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com)/([^/\s?]+)/status/(\d+)') {
        return [pscustomobject]@{
            User    = $Matches[1]
            TweetId = $Matches[2]
        }
    }
    throw "Invalid X / Twitter status URL: $RawUrl"
}

function Get-BestVariantUrl {
    param($MediaItem)

    if ($MediaItem.variants) {
        $mp4Variants = @($MediaItem.variants | Where-Object {
            $_.content_type -eq 'video/mp4' -or ($_.url -and $_.url -match '\.mp4(\?|$)')
        })
        if ($mp4Variants.Count -gt 0) {
            $best = $mp4Variants | Sort-Object -Property @{ Expression = { if ($_.bitrate) { [int64]$_.bitrate } else { 0 } }; Descending = $true } | Select-Object -First 1
            if ($best -and $best.url) { return $best.url }
        }
    }
    if ($MediaItem.url) { return $MediaItem.url }
    return $null
}

function Fetch-TweetMedia {
    param(
        [string]$User,
        [string]$TweetId
    )

    $headers = @{ 'User-Agent' = 'x-media-downloader/1.1 (+https://github.com/Mistral0402/x-media-downloader)' }
    $items = @()
    $sourceApi = ''

    # 1. FxTwitter API (primary — cleanest JSON with all variants)
    try {
        $fxUrl = "https://api.fxtwitter.com/$User/status/$TweetId"
        $fx = Invoke-RestMethod -Uri $fxUrl -Headers $headers -TimeoutSec 20
        if ($fx -and $fx.tweet -and $fx.tweet.media) {
            $all = @()
            if ($fx.tweet.media.all) {
                $all = @($fx.tweet.media.all)
            } else {
                if ($fx.tweet.media.videos) { $all += @($fx.tweet.media.videos) }
                if ($fx.tweet.media.photos) { $all += @($fx.tweet.media.photos) }
            }
            foreach ($m in $all) {
                $kind = if ($m.type) { [string]$m.type } else { 'video' }
                if ($kind -eq 'photo') {
                    $imgUrl = [string]$m.url
                    if ($imgUrl -and $imgUrl -notmatch 'name=') {
                        $sep = if ($imgUrl.Contains('?')) { '&' } else { '?' }
                        $imgUrl = "${imgUrl}${sep}name=orig"
                    }
                    $items += [pscustomobject]@{
                        Kind        = 'photo'
                        Url         = $imgUrl
                        Width       = [int]($m.width)
                        Height      = [int]($m.height)
                        DurationSec = 0.0
                    }
                } else {
                    $bestUrl = Get-BestVariantUrl -MediaItem $m
                    if ($bestUrl) {
                        $items += [pscustomobject]@{
                            Kind        = if ($kind -eq 'gif' -or $kind -eq 'animated_gif') { 'gif' } else { 'video' }
                            Url         = [string]$bestUrl
                            Width       = [int]($m.width)
                            Height      = [int]($m.height)
                            DurationSec = if ($m.duration) { [math]::Round([double]$m.duration, 2) } else { 0.0 }
                        }
                    }
                }
            }
            if ($items.Count -gt 0) { $sourceApi = 'fxtwitter' }
        }
    } catch {
        # Fall through to VxTwitter
    }

    # 2. VxTwitter API (fallback)
    if ($items.Count -eq 0) {
        try {
            $vxUrl = "https://api.vxtwitter.com/$User/status/$TweetId"
            $vx = Invoke-RestMethod -Uri $vxUrl -Headers $headers -TimeoutSec 20
            if ($vx -and $vx.media_extended) {
                foreach ($m in @($vx.media_extended)) {
                    $kind = [string]$m.type
                    if ($kind -eq 'image') {
                        $items += [pscustomobject]@{
                            Kind        = 'photo'
                            Url         = [string]$m.url
                            Width       = if ($m.size) { [int]$m.size.width } else { 0 }
                            Height      = if ($m.size) { [int]$m.size.height } else { 0 }
                            DurationSec = 0.0
                        }
                    } elseif ($m.url) {
                        $items += [pscustomobject]@{
                            Kind        = if ($kind -eq 'gif') { 'gif' } else { 'video' }
                            Url         = [string]$m.url
                            Width       = if ($m.size) { [int]$m.size.width } else { 0 }
                            Height      = if ($m.size) { [int]$m.size.height } else { 0 }
                            DurationSec = if ($m.duration_millis) { [math]::Round([double]$m.duration_millis / 1000.0, 2) } else { 0.0 }
                        }
                    }
                }
                if ($items.Count -gt 0) { $sourceApi = 'vxtwitter' }
            }
        } catch {
            # Fall through to Syndication
        }
    }

    # 3. Twitter Syndication API (fallback)
    if ($items.Count -eq 0) {
        try {
            $synUrl = "https://cdn.syndication.twimg.com/tweet-result?id=$TweetId&lang=en&token=x"
            $syn = Invoke-RestMethod -Uri $synUrl -Headers $headers -TimeoutSec 20
            if ($syn -and $syn.mediaDetails) {
                foreach ($m in @($syn.mediaDetails)) {
                    if ($m.type -eq 'photo' -and $m.media_url_https) {
                        $items += [pscustomobject]@{
                            Kind        = 'photo'
                            Url         = "$($m.media_url_https)?name=orig"
                            Width       = if ($m.original_info) { [int]$m.original_info.width } else { 0 }
                            Height      = if ($m.original_info) { [int]$m.original_info.height } else { 0 }
                            DurationSec = 0.0
                        }
                    } elseif ($m.video_info -and $m.video_info.variants) {
                        $bestUrl = Get-BestVariantUrl -MediaItem $m.video_info
                        if ($bestUrl) {
                            $items += [pscustomobject]@{
                                Kind        = if ($m.type -eq 'animated_gif') { 'gif' } else { 'video' }
                                Url         = [string]$bestUrl
                                Width       = if ($m.original_info) { [int]$m.original_info.width } else { 0 }
                                Height      = if ($m.original_info) { [int]$m.original_info.height } else { 0 }
                                DurationSec = if ($m.video_info.duration_millis) { [math]::Round([double]$m.video_info.duration_millis / 1000.0, 2) } else { 0.0 }
                            }
                        }
                    }
                }
                if ($items.Count -gt 0) { $sourceApi = 'syndication' }
            }
        } catch {
            # All APIs failed
        }
    }

    return [pscustomobject]@{
        SourceApi = $sourceApi
        Items     = $items
    }
}

function Get-FfmpegMediaInfo {
    param(
        [string]$FfmpegBin,
        [string]$FilePath
    )

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $raw = (& $FfmpegBin -i $FilePath 2>&1) | ForEach-Object { $_.ToString() } | Out-String
    } finally {
        $ErrorActionPreference = $prevEap
    }

    $durationSec = 0.0
    if ($raw -match 'Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)') {
        $durationSec = ([double]$Matches[1] * 3600.0) + ([double]$Matches[2] * 60.0) + [double]$Matches[3]
    }
    $width = 0; $height = 0
    if ($raw -match 'Video:[^\r\n]*?,\s*(\d{2,5})x(\d{2,5})(?:[\s,\[])') {
        $width = [int]$Matches[1]; $height = [int]$Matches[2]
    }
    $fpsVal = 0.0
    if ($raw -match '(\d+(?:\.\d+)?)\s*fps') {
        $fpsVal = [double]$Matches[1]
    }

    return [pscustomobject]@{
        DurationSec = [math]::Round($durationSec, 2)
        Width       = $width
        Height      = $height
        Fps         = $fpsVal
    }
}

function Convert-Mp4ToGif {
    param(
        [string]$FfmpegBin,
        [string]$InFile,
        [string]$OutGif,
        [int]$OverrideFps,
        [int]$OverrideMaxWidth
    )

    $info = Get-FfmpegMediaInfo -FfmpegBin $FfmpegBin -FilePath $InFile
    $filters = @()

    $targetFps = $OverrideFps
    if ($targetFps -le 0) {
        if ($info.DurationSec -gt 12) {
            $targetFps = 15
        } elseif ($info.Fps -gt 25) {
            $targetFps = 25
        }
    }
    if ($targetFps -gt 0) { $filters += "fps=$targetFps" }

    $targetWidth = $OverrideMaxWidth
    if ($targetWidth -le 0) {
        if ($info.DurationSec -gt 12 -and $info.Width -gt 480) {
            $targetWidth = 480
        } elseif ($info.Width -gt 720) {
            $targetWidth = 720
        }
    }
    if ($targetWidth -gt 0) { $filters += "scale=${targetWidth}:-1:flags=lanczos" }

    $preFilter = if ($filters.Count -gt 0) { ($filters -join ',') + ',' } else { '' }
    $vf = "${preFilter}split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3"

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $FfmpegBin -y -v error -i $InFile -vf $vf -loop 0 $OutGif 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "ffmpeg GIF conversion failed (exit code $LASTEXITCODE)" }
        & $FfmpegBin -v error -i $OutGif -f null - 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Generated GIF verification failed (exit code $LASTEXITCODE)" }
    } finally {
        $ErrorActionPreference = $prevEap
    }

    return $info
}

# --- Main flow ---
if (-not $Url) {
    if ($Json) {
        throw 'Missing required -Url parameter.'
    }
    $Url = Read-Host 'Paste X / Twitter post URL'
}

$parsed = Parse-XUrl -RawUrl $Url
Write-Info "Extracting media from tweet $($parsed.TweetId) (@$($parsed.User))..."

$fetched = Fetch-TweetMedia -User $parsed.User -TweetId $parsed.TweetId
if ($fetched.Items.Count -eq 0) {
    throw "No downloadable media found for tweet $($parsed.TweetId). The post may be private, deleted, age-restricted (requires login), or contain text only."
}

$videoItems = @($fetched.Items | Where-Object { $_.Kind -ne 'photo' })
$photoItems = @($fetched.Items | Where-Object { $_.Kind -eq 'photo' })

Write-Info "Found $($fetched.Items.Count) media item(s) via $($fetched.SourceApi):"
$n = 0
foreach ($it in $fetched.Items) {
    $n++
    $res = if ($it.Width -gt 0) { "$($it.Width)x$($it.Height)" } else { 'unknown' }
    $dur = if ($it.DurationSec -gt 0) { " $($it.DurationSec)s" } else { '' }
    Write-Info "  [$n] $($it.Kind) ($res$dur)"
}

if ($videoItems.Count -gt 0 -and -not $Mode) {
    if ($Json) {
        $Mode = 'both'
    } else {
        Write-Host ''
        Write-Host 'Choose download format:'
        Write-Host '  [1] Both - Original MP4 + High-Quality GIF (default)'
        Write-Host '  [2] GIF only (.gif)'
        Write-Host '  [3] Video only (.mp4)'
        $choice = Read-Host 'Enter 1, 2, or 3 [1]'
        switch ($choice.Trim()) {
            '2' { $Mode = 'gif' }
            '3' { $Mode = 'mp4' }
            default { $Mode = 'both' }
        }
    }
}

$ffmpeg = $null
if ($videoItems.Count -gt 0 -and ($Mode -eq 'gif' -or $Mode -eq 'both')) {
    $ffmpeg = Find-Ffmpeg -ExplicitPath $FfmpegPath
    if (-not $ffmpeg) {
        throw 'ffmpeg.exe not found. Install FFmpeg (e.g. "winget install Gyan.FFmpeg"), add it to PATH, or pass -FfmpegPath. Use -Mode mp4 to download without FFmpeg.'
    }
} else {
    $ffmpeg = Find-Ffmpeg -ExplicitPath $FfmpegPath
}

if (-not $OutputDir) {
    $OutputDir = Join-Path (Get-Location).Path "x-media-$($parsed.TweetId)"
}
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
$OutputDir = (Resolve-Path -LiteralPath $OutputDir).Path

if (-not $Prefix) {
    if ($videoItems.Count -gt 0 -and ($videoItems | Where-Object { $_.Kind -ne 'gif' }).Count -eq 0) {
        $Prefix = 'gif'
    } else {
        $Prefix = 'media'
    }
}

$results = @()
$idx = 0
$dlHeaders = @{ 'User-Agent' = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }

foreach ($item in $fetched.Items) {
    $idx++
    $baseName = "${Prefix}_${idx}"

    if ($item.Kind -eq 'photo') {
        $ext = 'jpg'
        if ($item.Url -match 'format=(\w+)') { $ext = $Matches[1] }
        elseif ($item.Url -match '\.(png|webp|jpg|jpeg)(\?|$)') { $ext = $Matches[1] }
        $photoPath = Join-Path $OutputDir "$baseName.$ext"
        Invoke-WebRequest -Uri $item.Url -OutFile $photoPath -Headers $dlHeaders -UseBasicParsing
        $photoBytes = (Get-Item -LiteralPath $photoPath).Length
        Write-Info "Saved photo: $photoPath ($([math]::Round($photoBytes / 1KB, 1)) KB)"
        $results += [pscustomobject]@{
            Index       = $idx
            Kind        = 'photo'
            Resolution  = if ($item.Width -gt 0) { "$($item.Width)x$($item.Height)" } else { 'unknown' }
            DurationSec = 0.0
            PhotoPath   = $photoPath
            PhotoBytes  = $photoBytes
            Mp4Path     = $null
            Mp4Bytes    = 0
            GifPath     = $null
            GifBytes    = 0
        }
        continue
    }

    $tempMp4 = Join-Path $OutputDir "$baseName.tmp.mp4"
    $finalMp4 = Join-Path $OutputDir "$baseName.mp4"
    $finalGif = Join-Path $OutputDir "$baseName.gif"

    Invoke-WebRequest -Uri $item.Url -OutFile $tempMp4 -Headers $dlHeaders -UseBasicParsing

    $mp4Out = $null
    $mp4Bytes = 0
    $gifOut = $null
    $gifBytes = 0
    $durationSec = $item.DurationSec
    $resolution = if ($item.Width -gt 0) { "$($item.Width)x$($item.Height)" } else { 'unknown' }

    if ($Mode -eq 'gif' -or $Mode -eq 'both') {
        $ffInfo = Convert-Mp4ToGif -FfmpegBin $ffmpeg -InFile $tempMp4 -OutGif $finalGif -OverrideFps $Fps -OverrideMaxWidth $MaxWidth
        $gifOut = $finalGif
        $gifBytes = (Get-Item -LiteralPath $finalGif).Length
        if ($ffInfo.DurationSec -gt 0) { $durationSec = $ffInfo.DurationSec }
        if ($ffInfo.Width -gt 0) { $resolution = "$($ffInfo.Width)x$($ffInfo.Height)" }
        Write-Info "Saved GIF:   $finalGif ($([math]::Round($gifBytes / 1KB, 1)) KB)"
    }

    if ($Mode -eq 'mp4' -or $Mode -eq 'both') {
        Move-Item -Force -LiteralPath $tempMp4 -Destination $finalMp4
        $mp4Out = $finalMp4
        $mp4Bytes = (Get-Item -LiteralPath $finalMp4).Length
        Write-Info "Saved MP4:   $finalMp4 ($([math]::Round($mp4Bytes / 1KB, 1)) KB)"
    } else {
        Remove-Item -Force -LiteralPath $tempMp4 -ErrorAction SilentlyContinue
    }

    $results += [pscustomobject]@{
        Index       = $idx
        Kind        = $item.Kind
        Resolution  = $resolution
        DurationSec = $durationSec
        PhotoPath   = $null
        PhotoBytes  = 0
        Mp4Path     = $mp4Out
        Mp4Bytes    = $mp4Bytes
        GifPath     = $gifOut
        GifBytes    = $gifBytes
    }
}

$summary = [pscustomobject]@{
    TweetId   = $parsed.TweetId
    User      = $parsed.User
    SourceApi = $fetched.SourceApi
    Mode      = if ($videoItems.Count -gt 0) { $Mode } else { 'photo' }
    OutputDir = $OutputDir
    Ffmpeg    = $ffmpeg
    Count     = $results.Count
    Items     = $results
}

if ($Json) {
    $summary | ConvertTo-Json -Depth 5
} else {
    Write-Host ''
    Write-Host "Done! Saved $($results.Count) item(s) to: $OutputDir"
}
