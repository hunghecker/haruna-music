param([string]$OutputDirectory)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
if(-not $OutputDirectory){$OutputDirectory=Join-Path $projectRoot 'release-desktop/rust'}
$OutputDirectory=[System.IO.Path]::GetFullPath($OutputDirectory)
$version=(Get-Content (Join-Path $projectRoot 'src-tauri/tauri.conf.json') -Raw | ConvertFrom-Json).version
$release=Join-Path $projectRoot 'src-tauri/target/release'
$vendor=Join-Path $projectRoot 'desktop/vendor/dynamic-rust'
$installer=Join-Path $release "bundle/nsis/Haruna Music Rust_${version}_x64-setup.exe"
$executable=Join-Path $release 'haruna-rust.exe'
if(-not (Test-Path -LiteralPath $installer)){throw 'Run npm run rust:build before packaging.'}
if(-not (Test-Path -LiteralPath $executable)){throw 'Rust executable missing.'}
New-Item -ItemType Directory -Force $OutputDirectory | Out-Null
$name="Haruna-Music-Rust-${version}-Windows-x64"
$portable=Join-Path $OutputDirectory $name
New-Item -ItemType Directory -Force (Join-Path $portable 'dynamic-rust') | Out-Null
$setup=Join-Path $OutputDirectory "$name-Setup.exe"
Copy-Item -LiteralPath $installer -Destination $setup -Force
Copy-Item -LiteralPath $executable -Destination (Join-Path $portable 'haruna-rust.exe') -Force
$payload=@('haruna-rust.exe','LICENSE','NOTICE','README-RUST.md')
foreach($file in @('LICENSE','NOTICE','README-RUST.md')){Copy-Item -LiteralPath (Join-Path $projectRoot $file) -Destination (Join-Path $portable $file) -Force}
foreach($file in @('DynamicRust.exe','DynamicRust-source.zip','LICENSE','NOTICE','README.txt')){
    Copy-Item -LiteralPath (Join-Path $vendor $file) -Destination (Join-Path $portable "dynamic-rust/$file") -Force
    $payload+="dynamic-rust/$file"
}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipPath=Join-Path $OutputDirectory "$name-portable.zip"
$stream=[System.IO.File]::Open($zipPath,[System.IO.FileMode]::Create)
try{
    $zip=[System.IO.Compression.ZipArchive]::new($stream,[System.IO.Compression.ZipArchiveMode]::Create,$true)
    try{
        foreach($entry in $payload){[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $portable $entry),$entry,[System.IO.Compression.CompressionLevel]::Optimal) | Out-Null}
    }finally{$zip.Dispose()}
}finally{$stream.Dispose()}
$checksums=@($setup,$zipPath) | ForEach-Object {"$((Get-FileHash -LiteralPath $_ -Algorithm SHA256).Hash.ToLowerInvariant())  $([System.IO.Path]::GetFileName($_))"}
[System.IO.File]::WriteAllLines((Join-Path $OutputDirectory 'SHA256SUMS.txt'),[string[]]$checksums,[System.Text.UTF8Encoding]::new($false))
Get-Item -LiteralPath $setup,$zipPath,(Join-Path $OutputDirectory 'SHA256SUMS.txt') | Select-Object Name,Length
