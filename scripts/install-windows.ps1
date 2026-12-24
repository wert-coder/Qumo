#requires -Version 5.1
<#
Qumo fast Windows installer (no Node.js, no administrator rights).

Downloads the latest download-once release zip from GitHub (or uses -ZipFile for
a zip you already downloaded), verifies it when GitHub reports a SHA-256 digest,
extracts it to a per-user folder, copies the folder path, tries to open the
extensions page in an installed Chromium browser, and prints the final Load
unpacked steps. Set GITHUB_TOKEN only when installing from a private repository.
The script asks for explicit confirmation before downloading or writing
anything; pass -Yes to skip that prompt in a terminal.

The browser always requires the final Developer mode > Load unpacked clicks;
this script cannot bypass that with administrator rights.
#>
[CmdletBinding()]
param(
  [string]$InstallDir = '',
  [string]$ZipFile = '',
  [switch]$NoOpen,
  [switch]$Yes
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# Hiding the progress bar makes Invoke-WebRequest/Expand-Archive much faster in Windows PowerShell 5.1.
$ProgressPreference = 'SilentlyContinue'

$Repo = 'wert-coder/Qumo'
$ReleasesUrl = "https://github.com/$Repo/releases/latest"
$ApiUrl = "https://api.github.com/repos/$Repo/releases/latest"
$DefaultInstallDir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\Qumo'
$RequiredFiles = @(
  'manifest.json', 'background.js', 'popup.js', 'offscreen.js', 'worker.js',
  'popup.html', 'offscreen.html', 'styles.css', 'LICENSE', 'THIRD_PARTY_NOTICES.md'
)

function Write-Info([string]$Message) {
  Write-Host "[Qumo] $Message"
}

function Stop-Setup([string]$Message) {
  throw $Message
}

function Confirm-QumoSetup([string]$Dir, [string]$Source, [string]$NextStep) {
  if ($Yes) { return $true }
  Write-Host ''
  Write-Host 'Qumo setup will:'
  Write-Host "  - Put the extension files in: $Dir"
  Write-Host "  - Use: $Source"
  Write-Host $NextStep
  Write-Host '  - Never request administrator rights or change browser policies.'
  Write-Host 'You will still confirm Developer mode and click Load unpacked in your browser yourself.'
  Write-Host ''
  try {
    $answer = Read-Host 'Install Qumo now? Type Y to continue (anything else cancels)'
  } catch {
    return $false
  }
  return ([string]$answer).Trim() -match '^(?i:y|yes)$'
}

function Get-Manifest([string]$Dir) {
  $manifestPath = Join-Path $Dir 'manifest.json'
  if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) { return $null }
  try {
    return (Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json)
  } catch {
    return $null
  }
}

function Test-QumoDir([string]$Dir) {
  $manifest = Get-Manifest $Dir
  if ($null -eq $manifest) { return $false }
  $nameProp = $manifest.PSObject.Properties['name']
  return ($null -ne $nameProp -and [string]$nameProp.Value -eq 'Qumo')
}

function Assert-SafeArchive([string]$ZipPath, [string]$Destination) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $destFull = [System.IO.Path]::GetFullPath($Destination).TrimEnd([char]'\') + [char]'\'
  $archive = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
  try {
    foreach ($entry in $archive.Entries) {
      $name = [string]$entry.FullName
      if (-not $name) { continue }
      if ($name -match '^[\\/]' -or $name -match '^[A-Za-z]:' -or $name -match '(^|[\\/])\.\.([\\/]|$)') {
        Stop-Setup "The archive contains an unsafe file path: $name"
      }
      $target = [System.IO.Path]::GetFullPath((Join-Path $destFull $name))
      if (-not $target.StartsWith($destFull, [System.StringComparison]::OrdinalIgnoreCase)) {
        Stop-Setup "The archive contains an unsafe file path: $name"
      }
    }
  } finally {
    $archive.Dispose()
  }
}

function Resolve-InstallDir([string]$Dir) {
  if ([string]::IsNullOrWhiteSpace($Dir)) { $Dir = $DefaultInstallDir }
  $expanded = [Environment]::ExpandEnvironmentVariables($Dir.Trim())
  if (-not [System.IO.Path]::IsPathRooted($expanded)) {
    $expanded = Join-Path (Get-Location).Path $expanded
  }
  $full = [System.IO.Path]::GetFullPath($expanded)
  $root = [System.IO.Path]::GetPathRoot($full)
  $trimmed = $full.TrimEnd([char]'\')
  if (-not $trimmed -or $trimmed -eq $root.TrimEnd([char]'\')) {
    Stop-Setup 'The install folder cannot be a drive root.'
  }
  $shared = @(
    [Environment]::GetFolderPath('UserProfile'),
    [Environment]::GetFolderPath('LocalApplicationData'),
    [Environment]::GetFolderPath('ApplicationData'),
    [Environment]::GetFolderPath('ProgramFiles'),
    [Environment]::GetEnvironmentVariable('ProgramFiles(x86)'),
    (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs')
  )
  foreach ($path in $shared) {
    if (-not $path) { continue }
    $sharedFull = [System.IO.Path]::GetFullPath($path).TrimEnd([char]'\')
    if ($trimmed.Equals($sharedFull, [System.StringComparison]::OrdinalIgnoreCase)) {
      Stop-Setup "Choose a dedicated folder instead of a shared folder such as $path (for example $DefaultInstallDir)."
    }
  }
  return $trimmed
}

function Get-DefaultBrowserKey {
  try {
    $choice = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice' -Name ProgId -ErrorAction Stop
    $progId = [string]$choice.ProgId
    if ($progId -match '(?i)brave') { return 'brave' }
    if ($progId -match '(?i)vivaldi') { return 'vivaldi' }
    if ($progId -match '(?i)opera') { return 'opera' }
    if ($progId -match '(?i)chromium') { return 'chromium' }
    if ($progId -match '(?i)msedge|edge') { return 'edge' }
    if ($progId -match '(?i)chrome') { return 'chrome' }
  } catch { }
  return ''
}

function Open-ExtensionsPage {
  $defs = @(
    @{ Key = 'brave'; Name = 'Brave'; Page = 'brave://extensions'; Folder = 'BraveSoftware\Brave-Browser\Application'; Exe = 'brave.exe' },
    @{ Key = 'chrome'; Name = 'Google Chrome'; Page = 'chrome://extensions'; Folder = 'Google\Chrome\Application'; Exe = 'chrome.exe' },
    @{ Key = 'edge'; Name = 'Microsoft Edge'; Page = 'edge://extensions'; Folder = 'Microsoft\Edge\Application'; Exe = 'msedge.exe' },
    @{ Key = 'chromium'; Name = 'Chromium'; Page = 'chrome://extensions'; Folder = 'Chromium\Application'; Exe = 'chrome.exe' },
    @{ Key = 'vivaldi'; Name = 'Vivaldi'; Page = 'vivaldi://extensions'; Folder = 'Vivaldi\Application'; Exe = 'vivaldi.exe' },
    @{ Key = 'opera'; Name = 'Opera'; Page = 'opera://extensions'; Folder = 'Programs\Opera'; Exe = 'opera.exe' }
  )
  $roots = @(
    [Environment]::GetEnvironmentVariable('ProgramFiles'),
    [Environment]::GetEnvironmentVariable('ProgramFiles(x86)'),
    [Environment]::GetFolderPath('LocalApplicationData')
  ) | Where-Object { $_ }

  $defaultKey = Get-DefaultBrowserKey
  $ordered = @()
  $defaultDef = @($defs | Where-Object { $_.Key -eq $defaultKey })
  if ($defaultDef.Count -gt 0) { $ordered += $defaultDef[0] }
  foreach ($def in $defs) {
    if ($def.Key -ne $defaultKey) { $ordered += $def }
  }

  foreach ($def in $ordered) {
    foreach ($root in $roots) {
      $exe = Join-Path (Join-Path $root $def.Folder) $def.Exe
      if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { continue }
      try {
        Start-Process -FilePath $exe -ArgumentList $def.Page | Out-Null
        Write-Info "Opened $($def.Name) at $($def.Page)."
        return $true
      } catch { }
    }
  }
  return $false
}

$exitCode = 0
$tempRoot = $null
try {
  if (-not $env:LOCALAPPDATA) {
    Stop-Setup 'LOCALAPPDATA is not set. Run this installer from a normal Windows user account.'
  }
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $installPath = Resolve-InstallDir $InstallDir

  if (Test-Path -LiteralPath $installPath) {
    if (-not (Test-Path -LiteralPath $installPath -PathType Container)) {
      Stop-Setup "The install path exists but is not a folder: $installPath"
    }
    $existing = @(Get-ChildItem -LiteralPath $installPath -Force)
    if ($existing.Count -gt 0 -and -not (Test-QumoDir $installPath)) {
      Stop-Setup "The folder already exists and is not a Qumo install: $installPath. Choose an empty or new folder with -InstallDir."
    }
  }

  $zipPath = ''
  $tag = ''
  $expectedDigest = ''
  if ($ZipFile) {
    $expandedZip = [Environment]::ExpandEnvironmentVariables($ZipFile.Trim())
    if (-not [System.IO.Path]::IsPathRooted($expandedZip)) {
      $expandedZip = Join-Path (Get-Location).Path $expandedZip
    }
    $zipPath = [System.IO.Path]::GetFullPath($expandedZip)
    if (-not (Test-Path -LiteralPath $zipPath -PathType Leaf)) {
      Stop-Setup "Zip file not found: $zipPath"
    }
    Write-Info "Using local release zip $zipPath"
  }

  $githubToken = ([string]$env:GITHUB_TOKEN).Trim()
  $sourceText = if ($zipPath) {
    "local release zip $zipPath"
  } elseif ($githubToken) {
    'the latest GitHub release (authenticated with GITHUB_TOKEN)'
  } else {
    'the latest public GitHub release'
  }
  $pageStep = if ($NoOpen) {
    'Copy the folder path to the clipboard and open your browser extensions page yourself.'
  } else {
    'Copy the folder path and try to open your browser extensions page.'
  }
  $downloadLine = if ($zipPath) {
    "  - $pageStep"
  } elseif ($NoOpen) {
    '  - Download only from GitHub, copy the folder path, and open your browser extensions page yourself.'
  } else {
    '  - Download only from GitHub, copy the folder path, and try to open your browser extensions page.'
  }
  if (-not (Confirm-QumoSetup $installPath $sourceText $downloadLine)) {
    Write-Info 'Setup cancelled. Nothing was changed.'
    exit 0
  }
  if (-not $zipPath) {
    Write-Info 'Checking the latest Qumo release...'
    $publicApiHeaders = @{
      'User-Agent' = 'Qumo-Windows-Installer'
      'Accept' = 'application/vnd.github+json'
    }
    $apiHeaders = @{}
    foreach ($key in $publicApiHeaders.Keys) { $apiHeaders[$key] = $publicApiHeaders[$key] }
    if ($githubToken) { $apiHeaders['Authorization'] = "Bearer $githubToken" }
    try {
      $release = Invoke-RestMethod -Uri $ApiUrl -Headers $apiHeaders -UseBasicParsing -TimeoutSec 60
    } catch {
      $status = 0
      try { $status = [int]$_.Exception.Response.StatusCode } catch { }
      if (-not $githubToken -or @(401, 403, 404) -notcontains $status) { throw }
      Write-Warning "GITHUB_TOKEN could not read the latest release (HTTP $status); trying the public release."
      $release = Invoke-RestMethod -Uri $ApiUrl -Headers $publicApiHeaders -UseBasicParsing -TimeoutSec 60
    }
    $tag = [string]$release.tag_name
    $assets = @($release.assets)
    $asset = $assets | Where-Object { $_.name -match '^qumo-v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?-download-once\.zip$' } | Select-Object -First 1
    if (-not $asset) { Stop-Setup "No download-once zip asset was found in the latest release ($tag)." }
    $zipName = [string]$asset.name
    $sizeMb = [math]::Round(([double]$asset.size / 1MB), 1)

    $tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('qumo-install-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null
    $zipPath = Join-Path $tempRoot $zipName
    Write-Info "Downloading Qumo $tag ($zipName, $sizeMb MB)..."
    $downloaded = $false
    if ($githubToken) {
      $assetId = [string]$asset.id
      if ($assetId -notmatch '^\d+$') { Stop-Setup 'The release asset ID is missing.' }
      $assetUrl = "https://api.github.com/repos/$Repo/releases/assets/$assetId"
      try {
        Invoke-WebRequest -Uri $assetUrl -Headers @{
          'User-Agent' = 'Qumo-Windows-Installer'
          'Accept' = 'application/octet-stream'
          'Authorization' = "Bearer $githubToken"
        } -OutFile $zipPath -UseBasicParsing -TimeoutSec 600
        $downloaded = $true
      } catch {
        $status = 0
        try { $status = [int]$_.Exception.Response.StatusCode } catch { }
        if (@(401, 403, 404) -notcontains $status) { throw }
        Write-Warning "GITHUB_TOKEN could not download the release asset (HTTP $status); trying the public download URL."
        if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue }
      }
    }
    if (-not $downloaded) {
      $downloadUrl = [string]$asset.browser_download_url
      if (-not $downloadUrl.StartsWith("https://github.com/$Repo/releases/download/", [System.StringComparison]::OrdinalIgnoreCase)) {
        Stop-Setup "Unexpected release download URL: $downloadUrl"
      }
      Invoke-WebRequest -Uri $downloadUrl -OutFile $zipPath -UseBasicParsing -TimeoutSec 600
    }

    $actualSize = (Get-Item -LiteralPath $zipPath).Length
    $sizeProp = $asset.PSObject.Properties['size']
    if ($null -ne $sizeProp -and [int64]$sizeProp.Value -gt 0 -and $actualSize -ne [int64]$sizeProp.Value) {
      Stop-Setup "The downloaded zip is $actualSize bytes; GitHub reports $([int64]$sizeProp.Value) bytes."
    }
    if ($asset.PSObject.Properties.Name -contains 'digest' -and $asset.digest) {
      $expectedDigest = [string]$asset.digest
    }
    if ($expectedDigest) {
      if ($expectedDigest -notmatch '^sha256:([0-9a-fA-F]{64})$') {
        Stop-Setup "The release asset reported an unsupported digest format: $expectedDigest"
      }
      $expectedHash = $Matches[1].ToLowerInvariant()
      $actualHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($actualHash -ne $expectedHash) {
        Stop-Setup 'The downloaded zip failed SHA-256 verification. Please try again.'
      }
      Write-Info 'SHA-256 checksum verified.'
    } else {
      Write-Warning 'GitHub did not report a SHA-256 digest for this release asset; skipping checksum verification.'
    }
  }

  $parent = Split-Path -Parent $installPath
  if (-not (Test-Path -LiteralPath $parent -PathType Container)) {
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
  }
  $staging = Join-Path $parent ('.qumo-staging-' + [guid]::NewGuid().ToString('N'))
  $backup = $null
  try {
    Assert-SafeArchive $zipPath $staging
    Write-Info "Extracting to $installPath..."
    Expand-Archive -LiteralPath $zipPath -DestinationPath $staging -Force
    $manifest = Get-Manifest $staging
    if ($null -eq $manifest) {
      Stop-Setup 'The downloaded archive is not a Qumo extension (missing or invalid manifest.json).'
    }
    $nameProp = $manifest.PSObject.Properties['name']
    $versionProp = $manifest.PSObject.Properties['version']
    if ($null -eq $nameProp -or [string]$nameProp.Value -ne 'Qumo') {
      Stop-Setup 'The downloaded archive is not a Qumo extension.'
    }
    $manifestVersion = if ($null -ne $versionProp) { [string]$versionProp.Value } else { '' }
    if (-not $manifestVersion) { Stop-Setup 'The downloaded manifest has no version.' }
    if ($tag -and $tag -ne ('v' + $manifestVersion)) {
      Stop-Setup "Release $tag does not match the bundled manifest version $manifestVersion."
    }
    foreach ($file in $RequiredFiles) {
      if (-not (Test-Path -LiteralPath (Join-Path $staging $file) -PathType Leaf)) {
        Stop-Setup "The downloaded archive is missing $file."
      }
    }
    $manifestIcons = @()
    if ($manifest.PSObject.Properties['icons'] -and $manifest.icons) {
      $manifestIcons += @($manifest.icons.PSObject.Properties | ForEach-Object { [string]$_.Value })
    }
    if ($manifest.PSObject.Properties['action'] -and $manifest.action -and $manifest.action.PSObject.Properties['default_icon'] -and $manifest.action.default_icon) {
      $manifestIcons += @($manifest.action.default_icon.PSObject.Properties | ForEach-Object { [string]$_.Value })
    }
    foreach ($iconPath in ($manifestIcons | Select-Object -Unique)) {
      if (-not $iconPath) { continue }
      if ($iconPath -match '^[\\/]' -or $iconPath -match '^[A-Za-z]:' -or $iconPath -match '\.\.') {
        Stop-Setup "The manifest references an unsafe icon path: $iconPath"
      }
      $iconFull = Join-Path $staging $iconPath
      if (-not (Test-Path -LiteralPath $iconFull -PathType Leaf) -or (Get-Item -LiteralPath $iconFull).Length -le 0) {
        Stop-Setup "The downloaded archive is missing $iconPath."
      }
    }
    $wasmFiles = @(Get-ChildItem -LiteralPath (Join-Path $staging 'wasm') -Filter '*.wasm' -File -ErrorAction SilentlyContinue)
    if ($wasmFiles.Count -eq 0) {
      Stop-Setup 'The downloaded archive is missing its WebAssembly runtime files (wasm/*.wasm).'
    }

    if (Test-Path -LiteralPath $installPath) {
      $backup = Join-Path $parent ('.qumo-old-' + [guid]::NewGuid().ToString('N'))
      Move-Item -LiteralPath $installPath -Destination $backup
    }
    try {
      Move-Item -LiteralPath $staging -Destination $installPath
    } catch {
      if ($backup -and (Test-Path -LiteralPath $backup) -and -not (Test-Path -LiteralPath $installPath)) {
        try {
          Move-Item -LiteralPath $backup -Destination $installPath -ErrorAction Stop
          Write-Info 'Restored the previous Qumo files.'
        } catch {
          Write-Warning "Could not restore the previous Qumo files automatically. They are kept at: $backup"
        }
      }
      throw
    }
    if ($backup -and (Test-Path -LiteralPath $backup)) {
      try {
        Remove-Item -LiteralPath $backup -Recurse -Force -ErrorAction Stop
      } catch {
        Write-Warning "Qumo was updated, but the old backup could not be removed: $backup"
      }
    }
  } finally {
    if (Test-Path -LiteralPath $staging) {
      Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  $copied = $false
  try {
    Set-Clipboard -Value $installPath
    $copied = $true
  } catch {
    if (-not ($installPath -match '[^\x20-\x7E]')) {
      try {
        $installPath | & clip.exe
        if ($LASTEXITCODE -eq 0) { $copied = $true }
      } catch { }
    }
  }

  Write-Host ''
  Write-Host "Qumo v$manifestVersion is ready in:" -ForegroundColor Green
  Write-Host "  $installPath"
  if ($copied) {
    Write-Host 'The folder path is copied to your clipboard.'
  } else {
    Write-Host 'Copy the folder path above.'
  }
  Write-Host ''
  Write-Host 'Finish in your browser (the browser requires this last confirmation):'
  Write-Host '  1. On the extensions page, turn on Developer mode (top right).'
  Write-Host '  2. Click Load unpacked.'
  Write-Host '  3. Paste the folder path above and press Enter.'
  Write-Host '  4. Pin Qumo to the toolbar. Alt+Shift+P opens it; Alt+Shift+Q toggles Minimal mode.'
  Write-Host ''

  if (-not $NoOpen) {
    if (Open-ExtensionsPage) {
      Write-Info 'If the extensions page did not open, open brave://extensions, chrome://extensions, or edge://extensions yourself.'
    } else {
      Write-Info 'No installed Chromium browser was found automatically. Open brave://extensions, chrome://extensions, or edge://extensions yourself.'
    }
    Write-Host ''
  }
} catch {
  $exitCode = 1
  Write-Host ''
  Write-Host "[Qumo] Setup failed: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "[Qumo] If the repository is private, set GITHUB_TOKEN to a token that can read releases, or pass -ZipFile with a downloaded release zip."
  Write-Host "[Qumo] Manual install: $ReleasesUrl"
  Write-Host ''
} finally {
  if ($tempRoot -and (Test-Path -LiteralPath $tempRoot)) {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}
exit $exitCode
