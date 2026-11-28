# Build APK Letterhold.
# Thu muc du an co dau tieng Viet nen Gradle wrapper khong chay truc tiep duoc;
# script tam gan mot o dia ao (subst) de co duong dan khong dau, build xong thi go.
# Dung o K/A/B/E rieng cho Letterhold (Word Runners: R/Q/P, Word Arena: W/X/Y/Z, Lumi: L/M/N/O, Brick Keep: G/H/I/J, Word Fever: S/T/U/V).
$ErrorActionPreference = "Continue"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$letter = @("K:", "A:", "B:", "E:") | Where-Object { -not (Test-Path "$_\") } | Select-Object -First 1
if (-not $letter) { throw "Khong con o dia trong de gan tam." }
subst $letter $here
try {
    Push-Location "$letter\android"
    .\gradlew.bat assembleRelease --console=plain --no-watch-fs
    if ($LASTEXITCODE -ne 0) { throw "Build loi." }
    Pop-Location
    # ban 1.8: moi ban mot tep rieng (Letterhold-1.8.apk...), khong ghi de ban cu
    $ver = [regex]::Match((Get-Content "$here\android\app\build.gradle" -Raw), 'versionName "([^"]+)"').Groups[1].Value
    $out = Join-Path (Split-Path -Parent $here) ("Letterhold-" + $ver + ".apk")
    Copy-Item "$here\android\app\build\outputs\apk\release\app-release.apk" $out -Force
    Write-Host "Xong: $out"
} finally {
    if ((Get-Location).Path -like "$letter*") { Pop-Location }
    subst $letter /D
}
