# Builds Hushwork.exe with the C# compiler that is already in Windows. Nothing to install.
#   powershell -ExecutionPolicy Bypass -File desktop\build.ps1
# It writes hushwork-app\public\download\Hushwork.exe, which the site offers as "Get the Windows app".
$ErrorActionPreference = 'Stop'
$version = '1.0.4402.50'
$sha256 = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
$here = $PSScriptRoot
$work = Join-Path $env:TEMP "hushwork-build-$version"
$out = Join-Path (Split-Path $here) 'hushwork-app\public\download'
New-Item -ItemType Directory -Force $work, $out | Out-Null

# Microsoft's WebView2 package, checked against the hash above
$zip = Join-Path $work 'webview2.zip'
if (-not (Test-Path $zip)) { Invoke-WebRequest "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/$version" -OutFile $zip -UseBasicParsing }
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $sha256) { Remove-Item $zip; throw 'The WebView2 package is not the expected file.' }
Add-Type -AssemblyName System.IO.Compression.FileSystem, System.Drawing
$parts = @{ 'Microsoft.Web.WebView2.Core.dll' = 'lib/net462/Microsoft.Web.WebView2.Core.dll'; 'Microsoft.Web.WebView2.WinForms.dll' = 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'; 'WebView2Loader.dll' = 'runtimes/win-x64/native/WebView2Loader.dll'; 'WebView2-LICENSE.txt' = 'LICENSE.txt' }
$package = [IO.Compression.ZipFile]::OpenRead($zip)
foreach ($name in $parts.Keys) { [IO.Compression.ZipFileExtensions]::ExtractToFile($package.GetEntry($parts[$name]), (Join-Path $work $name), $true) }
$package.Dispose()

# The icon: the same purple square with an H as the logo
$images = foreach ($size in 256, 48, 32, 16) {
  $bitmap = New-Object Drawing.Bitmap $size, $size
  $g = [Drawing.Graphics]::FromImage($bitmap); $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
  $r = [int]($size * 0.44); $path = New-Object Drawing.Drawing2D.GraphicsPath; $e = $size - 1
  $path.AddArc(0, 0, $r, $r, 180, 90); $path.AddArc($e - $r, 0, $r, $r, 270, 90); $path.AddArc($e - $r, $e - $r, $r, $r, 0, 90); $path.AddArc(0, $e - $r, $r, $r, 90, 90); $path.CloseFigure()
  $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(124, 58, 237))), $path)
  $font = New-Object Drawing.Font 'Segoe UI', ($size * 0.56), ([Drawing.FontStyle]::Bold), ([Drawing.GraphicsUnit]::Pixel)
  $middle = New-Object Drawing.StringFormat; $middle.Alignment = 'Center'; $middle.LineAlignment = 'Center'
  $g.DrawString('H', $font, [Drawing.Brushes]::White, (New-Object Drawing.RectangleF 0, 0, $size, $size), $middle); $g.Dispose()
  $png = New-Object IO.MemoryStream; $bitmap.Save($png, [Drawing.Imaging.ImageFormat]::Png)
  [pscustomobject]@{ Size = $size; Bytes = $png.ToArray() }
}
$ico = New-Object IO.BinaryWriter ([IO.File]::Create((Join-Path $work 'icon.ico')))
$ico.Write([uint16]0); $ico.Write([uint16]1); $ico.Write([uint16]$images.Count); $at = 6 + 16 * $images.Count
foreach ($i in $images) { $ico.Write([byte]($i.Size % 256)); $ico.Write([byte]($i.Size % 256)); $ico.Write([uint16]0); $ico.Write([uint16]1); $ico.Write([uint16]32); $ico.Write([uint32]$i.Bytes.Length); $ico.Write([uint32]$at); $at += $i.Bytes.Length }
foreach ($i in $images) { $ico.Write([byte[]]$i.Bytes) }
$ico.Close()

$wpf = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\WPF" # UI Automation (Pilot reads the names of on-screen controls)
$options = @('/nologo', '/target:winexe', '/platform:x64', '/optimize+', "/win32icon:$work\icon.ico", "/win32manifest:$here\app.manifest", "/out:$out\Hushwork.exe",
  '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.Web.Extensions.dll', "/r:$work\Microsoft.Web.WebView2.Core.dll", "/r:$work\Microsoft.Web.WebView2.WinForms.dll",
  "/r:$wpf\UIAutomationClient.dll", "/r:$wpf\UIAutomationTypes.dll", "/r:$wpf\WindowsBase.dll")
$options += $parts.Keys | ForEach-Object { "/resource:$work\$_,$_" }
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" $options "$here\Hushwork.cs" "$here\Pilot.cs" "$here\PilotSight.cs"
if ($LASTEXITCODE) { throw 'The build failed.' }
Get-Item "$out\Hushwork.exe" | Select-Object FullName, Length
