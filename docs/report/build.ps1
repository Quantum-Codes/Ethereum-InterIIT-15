# Builds the report and writes it to docs/3962_endterm_report.pdf.
# Needs pdflatex and bibtex on PATH (MiKTeX or TeX Live). Build files go to a temp folder.
$ErrorActionPreference = "Continue"
$src = $PSScriptRoot
$out = Join-Path ([System.IO.Path]::GetTempPath()) "kibo_report_build"
New-Item -ItemType Directory -Force $out | Out-Null
Push-Location $src
try {
    cmd /c "pdflatex -interaction=nonstopmode -output-directory=`"$out`" main.tex >nul 2>&1"
    $env:BIBINPUTS = $src
    Push-Location $out; cmd /c "bibtex main >nul 2>&1"; Pop-Location
    cmd /c "pdflatex -interaction=nonstopmode -output-directory=`"$out`" main.tex >nul 2>&1"
    cmd /c "pdflatex -interaction=nonstopmode -output-directory=`"$out`" main.tex >nul 2>&1"
    $pdf = Join-Path $out "main.pdf"
    if (-not (Test-Path $pdf)) { throw "Build failed; see $out\main.log" }
    Copy-Item $pdf (Join-Path $src "..\3962_endterm_report.pdf") -Force
    $errors = (Select-String -Path (Join-Path $out "main.log") -Pattern "^!").Count
    Write-Output "Wrote docs/3962_endterm_report.pdf ($errors LaTeX errors; log: $out\main.log)"
} finally { Pop-Location }
