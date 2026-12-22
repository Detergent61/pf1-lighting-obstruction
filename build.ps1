# Run from this project or from its parent. Only the add-on is packaged.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = $PSScriptRoot
$manifestPath = Join-Path $root 'module.json'
$manifest = Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json
$package = Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json
if ($manifest.id -ne 'pf1-lighting-obstruction' -or $manifest.version -ne $package.version) { throw 'Inconsistent package identity.' }
if ($manifest.relationships.requires.id -notcontains 'pf1-lighting') { throw 'Missing PF1 Lighting dependency.' }
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Path $dist -Force | Out-Null
$stem = "$($manifest.id)-$($manifest.version)"
$archive = Join-Path $dist "$stem-pf1-v12.zip"
$project = Join-Path $dist "$stem-project.zip"
$runtime = @('module.json','README.md','LICENSE','scripts','lang','styles')
function Write-ObstructionArchive {
  param([string]$Destination, [string[]]$Entries, [string]$Prefix = '')
  $buffer = [System.IO.MemoryStream]::new()
  try {
    $zip = [System.IO.Compression.ZipArchive]::new($buffer, [System.IO.Compression.ZipArchiveMode]::Create, $true)
    try {
      foreach ($entry in $Entries) {
        $files = Get-ChildItem -LiteralPath (Join-Path $root $entry) -Recurse -File | Sort-Object FullName
        foreach ($file in $files) {
          $relative = $file.FullName.Substring($root.Length+1).Replace('\','/')
          $item = $zip.CreateEntry($Prefix + $relative)
          $item.LastWriteTime = [DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero)
          $stream = $item.Open()
          try {
            $bytes = [System.IO.File]::ReadAllBytes($file.FullName)
            $stream.Write($bytes, 0, $bytes.Length)
          } finally { $stream.Dispose() }
        }
      }
    } finally { $zip.Dispose() }
    [System.IO.File]::WriteAllBytes($Destination, $buffer.ToArray())
  } finally { $buffer.Dispose() }
  Write-Output $Destination
}
Write-ObstructionArchive -Destination $archive -Entries $runtime
Copy-Item -LiteralPath $manifestPath -Destination (Join-Path $dist 'module.json') -Force
$projectFiles = $runtime + @('package.json','build.ps1','tests','dist/module.json',"dist/$stem-pf1-v12.zip")
Write-ObstructionArchive -Destination $project -Entries $projectFiles -Prefix "$($manifest.id)/"
