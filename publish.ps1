# Publica actualizaciones de mi-estudio a GitHub Pages (copiando el banco oficial AEF actualizado)

$ErrorActionPreference = "Stop"

Set-Location "G:\Mi unidad\Desarrollos\mi-estudio"

# 1. Copiar banco oficial de 290 preguntas reales UNED AEF
New-Item -ItemType Directory -Force -Path ".\data" | Out-Null
$aefSources = @(
  "G:\Mi unidad\Estudios\Análisis\banco_preguntas_oficiales_aef.json",
  "G:\Mi unidad\Estudios\Análisis \banco_preguntas_oficiales_aef.json"
)
$copied = $false
foreach ($src in $aefSources) {
  if (Test-Path $src) {
    Copy-Item -Path $src -Destination ".\data\aef-banco.json" -Force
    Write-Host "Banco oficial AEF copiado desde: $src" -ForegroundColor Green
    $copied = $true
    break
  }
}
if (-not $copied) {
  Write-Host "Aviso: no se encontró banco_preguntas_oficiales_aef.json" -ForegroundColor Yellow
}

# 2. Commit y push a GitHub Pages
git add .
git commit -m "feat(v3): intentos de examen UNED, evaluación sobre 10, claves editables y evolución"
git push origin main

Write-Host "Publicado en https://miquelangelribas.github.io/mi-estudio/ (~30 s en refrescar)" -ForegroundColor Cyan
