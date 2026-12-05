# Builds the report and writes it to docs/3962_endterm_report.pdf.
# Needs pdflatex and bibtex on PATH (MiKTeX or TeX Live). Build files go to a temp folder.
$ErrorActionPreference = "Stop"
$src = $PSScriptRoot
$out = Join-Path ([System.IO.Path]::GetTempPath()) "kibo_report_build"
New-Item -ItemType Directory -Force $out | Out-Null
Push-Location $src
try {
    pdflatex -interaction=nonstopmode -output-directory="$out" main.tex | Out-Null
    $env:BIBINPUTS = $src
    Push-Location $out; bibtex main | Out-Null; Pop-Location
    pdflatex -interaction=nonstopmode -output-directory="$out" main.tex | Out-Null
    pdflatex -interaction=nonstopmode -output-directory="$out" main.tex | Out-Null
    Copy-Item (Join-Path $out "main.pdf") (Join-Path $src "..\3962_endterm_report.pdf") -Force
    Write-Output "Wrote docs/3962_endterm_report.pdf"
} finally { Pop-Location }
