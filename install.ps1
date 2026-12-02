# Installs or updates kata-herdr for Herdr on Windows: irm https://raw.githubusercontent.com/Dangerboi/kata-herdr/main/install.ps1 | iex
# $env:KATA_HERDR_BASE_URL replaces the download location (default: the latest GitHub release); $env:HERDR_APP_HOME is the
# Herdr home it installs into (default %USERPROFILE%\.config\herdr-app).

# One function called last, so a download cut short runs nothing; errors throw (not exit) so `| iex` leaves the shell open.
function Install-KataHerdr {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    $base = if ($env:KATA_HERDR_BASE_URL) { $env:KATA_HERDR_BASE_URL } else { 'https://github.com/Dangerboi/kata-herdr/releases/latest/download' }
    $home_ = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $env:USERPROFILE '.config\herdr-app' }
    $asset = 'kata-herdr.zip'

    $tmp = Join-Path ([IO.Path]::GetTempPath()) ([IO.Path]::GetRandomFileName())
    New-Item -ItemType Directory -Path $tmp | Out-Null
    try {
        Write-Host "Downloading $asset"
        Invoke-WebRequest -UseBasicParsing -Uri "$base/$asset" -OutFile (Join-Path $tmp $asset)
        Invoke-WebRequest -UseBasicParsing -Uri "$base/checksums.txt" -OutFile (Join-Path $tmp 'checksums.txt')
        $want = $null
        foreach ($line in Get-Content (Join-Path $tmp 'checksums.txt')) {
            $fields = $line.Trim() -split '\s+'
            if ($fields.Count -eq 2 -and $fields[1] -eq $asset) { $want = $fields[0] }
        }
        if (-not $want) { throw "install.ps1: checksums.txt has no entry for $asset" }
        $got = (Get-FileHash -Algorithm SHA256 -Path (Join-Path $tmp $asset)).Hash
        if ($got -ne $want) { throw "install.ps1: checksum mismatch for $asset (expected $want, got $got); nothing was installed" }

        $x = Join-Path $tmp 'x'
        Expand-Archive -Path (Join-Path $tmp $asset) -DestinationPath $x -Force
        $version = (Get-Content -Raw (Join-Path $x 'version.txt')).Trim()
        $src = Join-Path $x 'mods\kata-herdr'
        if (-not (Test-Path (Join-Path $src 'main.js'))) { throw "install.ps1: $asset holds no mods\kata-herdr; nothing was installed" }

        $mods = Join-Path $home_ 'mods'
        $layouts = Join-Path $home_ 'layouts'
        New-Item -ItemType Directory -Path $mods, $layouts -Force | Out-Null
        foreach ($f in 'kata-herdr.json', 'kata-herdr.svg') {
            Copy-Item -LiteralPath (Join-Path $x "layouts\$f") -Destination (Join-Path $layouts ".$f.new") -Force
            Move-Item -LiteralPath (Join-Path $layouts ".$f.new") -Destination (Join-Path $layouts $f) -Force
        }

        $need = (Select-String -LiteralPath (Join-Path $src 'lib\release.js') -Pattern '^export const TERN_KATA_MIN = "(.*)";$').Matches[0].Groups[1].Value
        if (Get-Command tern-kata -ErrorAction SilentlyContinue) {
            # A development build prints no version and is taken as new enough.
            $line = (& tern-kata --version 2>$null | Out-String)
            if ($line -match '(\d+\.\d+\.\d+)' -and [version]$Matches[1] -lt [version]$need) {
                Write-Host "tern-kata v$($Matches[1]) is older than v$need, which kata-herdr needs: run tern-kata update"
            }
        } else {
            Write-Host "kata-herdr needs tern-kata v$need or newer on the PATH, on this machine and on each machine with spaces you open Kata in:"
            Write-Host '  irm https://raw.githubusercontent.com/Dangerboi/tern-kata/main/install.ps1 | iex'
        }

        # Herdr reloads a mod when a file in its folder changes, and loads every folder in mods\, so the new folder is put
        # together beside mods\ under a hidden name, with the installer's marker already in it, and renamed into place last: the
        # reload it sets off may end the Update kata-herdr tab that runs this script.
        $new = Join-Path $home_ '.kata-herdr.new'
        $old = Join-Path $home_ '.kata-herdr.old'
        $dest = Join-Path $mods 'kata-herdr'
        foreach ($p in $new, $old) { if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force } }
        Copy-Item -LiteralPath $src -Destination $new -Recurse
        $stamp = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture)
        [IO.File]::WriteAllText((Join-Path $new '.installed'), "{`"version`": `"$version`", `"installed`": `"$stamp`"}`n")
        if (Test-Path -LiteralPath $dest) { Move-Item -LiteralPath $dest -Destination $old }
        try {
            Move-Item -LiteralPath $new -Destination $dest
        } catch {
            if (Test-Path -LiteralPath $old) { Move-Item -LiteralPath $old -Destination $dest }
            throw "install.ps1: could not move the new kata-herdr into ${mods}; the one you had is back in place: $_"
        }
        if (Test-Path -LiteralPath $old) {
            # A link to a clone goes, and the clone stays: Remove-Item -Recurse would empty the folder it points to.
            if ((Get-Item -LiteralPath $old -Force).LinkType) { [IO.Directory]::Delete($old) }
            else { Remove-Item -LiteralPath $old -Recurse -Force -ErrorAction SilentlyContinue }
        }
        Write-Host "Installed kata-herdr v$version to $dest, and the kata-herdr layout"

        # Continue, not Stop: under Windows PowerShell 5.1 a native command's stderr line is an error record, which Stop throws.
        $ErrorActionPreference = 'Continue'
        if (Get-Command herdr-app -ErrorAction SilentlyContinue) {
            $saved = $env:HERDR_APP_HOME
            $env:HERDR_APP_HOME = $home_
            # An empty stderr line comes back as an error record whose text is its type name.
            $out = (& herdr-app check $dest 2>&1 | ForEach-Object { "$_" } | Where-Object { $_ -ne 'System.Management.Automation.RemoteException' } | Out-String).Trim()
            $env:HERDR_APP_HOME = $saved
            if ($LASTEXITCODE -eq 0) { Write-Host 'herdr-app check passed' } else { Write-Host "herdr-app check failed:`n$out" }
        } else {
            Write-Host "herdr-app is not on this PATH, so the mod wasn't checked; Herdr loads it when it starts"
        }

        Write-Host "In Herdr: the palette's Open Kata opens a Kata pane; Ctrl+Shift+L until the kata-herdr layout shows switches to it."
    } finally {
        Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Install-KataHerdr
