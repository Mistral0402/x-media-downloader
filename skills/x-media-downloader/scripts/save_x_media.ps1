param(
    [Parameter(Mandatory = $true)]
    [string[]]$InputFiles,

    [Parameter(Mandatory = $true)]
    [string]$OutputDir,

    [Parameter(Mandatory = $true)]
    [ValidateSet('mp4', 'gif', 'both')]
    [string]$Mode,

    [string]$Prefix = 'media',

    [int]$Fps = 0,

    [int]$MaxWidth = 0,

    [string]$FfmpegPath = ''
)

$ErrorActionPreference = 'Stop'

function Find-Ffmpeg {
    param([string]$ExplicitPath)

    if ($ExplicitPath) {
        if (Test-Path -LiteralPath $ExplicitPath) {
            return $ExplicitPath
        }
        throw "Specified ffmpeg path not found: $ExplicitPath"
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

    return $null
}

function Get-MediaInfo {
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

    $width = 0
    $height = 0
    if ($raw -match 'Video:[^\r\n]*?,\s*(\d{2,5})x(\d{2,5})(?:[\s,\[])') {
        $width = [int]$Matches[1]
        $height = [int]$Matches[2]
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

$ffmpeg = Find-Ffmpeg -ExplicitPath $FfmpegPath
if (($Mode -eq 'gif' -or $Mode -eq 'both') -and -not $ffmpeg) {
    throw 'ffmpeg.exe not found. Install FFmpeg (e.g. "winget install Gyan.FFmpeg") or pass -FfmpegPath.'
}

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

# Normalize InputFiles in case a single comma-separated string was passed via -File
$normalizedInputs = @()
foreach ($entry in $InputFiles) {
    if ($entry -and (Test-Path -LiteralPath $entry)) {
        $normalizedInputs += $entry
    } elseif ($entry -and $entry.Contains(',')) {
        $normalizedInputs += ($entry -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    } elseif ($entry) {
        $normalizedInputs += $entry
    }
}

$results = @()
$index = 0

foreach ($inFile in $normalizedInputs) {
    $index++
    if (-not (Test-Path -LiteralPath $inFile)) {
        throw "Input file not found: $inFile"
    }

    $baseName = "${Prefix}_${index}"
    $mp4Path = $null
    $mp4Size = 0
    $gifPath = $null
    $gifSize = 0

    $info = if ($ffmpeg) {
        Get-MediaInfo -FfmpegBin $ffmpeg -FilePath $inFile
    } else {
        [pscustomobject]@{ DurationSec = 0; Width = 0; Height = 0; Fps = 0 }
    }

    if ($Mode -eq 'mp4' -or $Mode -eq 'both') {
        $mp4Path = Join-Path $OutputDir ($baseName + '.mp4')
        Copy-Item -Force -LiteralPath $inFile -Destination $mp4Path
        $mp4Size = (Get-Item -LiteralPath $mp4Path).Length
    }

    if ($Mode -eq 'gif' -or $Mode -eq 'both') {
        $gifPath = Join-Path $OutputDir ($baseName + '.gif')

        $filters = @()

        $targetFps = $Fps
        if ($targetFps -le 0) {
            if ($info.DurationSec -gt 12) {
                $targetFps = 15
            } elseif ($info.Fps -gt 25) {
                $targetFps = 25
            }
        }
        if ($targetFps -gt 0) {
            $filters += "fps=$targetFps"
        }

        $targetWidth = $MaxWidth
        if ($targetWidth -le 0) {
            if ($info.DurationSec -gt 12 -and $info.Width -gt 480) {
                $targetWidth = 480
            } elseif ($info.Width -gt 720) {
                $targetWidth = 720
            }
        }
        if ($targetWidth -gt 0) {
            $filters += "scale=${targetWidth}:-1:flags=lanczos"
        }

        $preFilter = if ($filters.Count -gt 0) { ($filters -join ',') + ',' } else { '' }
        $vf = "${preFilter}split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3"

        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            & $ffmpeg -y -v error -i $inFile -vf $vf -loop 0 $gifPath 2>&1 | Out-Null
            $convCode = $LASTEXITCODE
            if ($convCode -ne 0) {
                throw "ffmpeg GIF conversion failed for $inFile (exit code $convCode)"
            }

            & $ffmpeg -v error -i $gifPath -f null - 2>&1 | Out-Null
            $verifyCode = $LASTEXITCODE
            if ($verifyCode -ne 0) {
                throw "Generated GIF verification failed for $gifPath (exit code $verifyCode)"
            }
        } finally {
            $ErrorActionPreference = $prevEap
        }

        $gifSize = (Get-Item -LiteralPath $gifPath).Length
        if ($gifSize -le 0) {
            throw "Generated GIF is empty: $gifPath"
        }
    }

    $results += [pscustomobject]@{
        Index       = $index
        Source      = $inFile
        DurationSec = $info.DurationSec
        Resolution  = if ($info.Width -gt 0) { "$($info.Width)x$($info.Height)" } else { 'unknown' }
        Mp4Path     = $mp4Path
        Mp4Bytes    = $mp4Size
        GifPath     = $gifPath
        GifBytes    = $gifSize
    }
}

[pscustomobject]@{
    OutputDir = $OutputDir
    Mode      = $Mode
    Ffmpeg    = $ffmpeg
    Count     = $results.Count
    Items     = $results
} | ConvertTo-Json -Depth 4
