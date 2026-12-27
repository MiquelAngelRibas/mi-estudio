# Publica los cambios de mi-biblioteca y sube mi-estudio a GitHub
# Requisito: tener creado el repo vacío https://github.com/MiquelAngelRibas/mi-estudio

$ErrorActionPreference = "Stop"

Write-Host "1/2 · Subiendo estanterías Estudios + filtro URL a mi-biblioteca..." -ForegroundColor Cyan
Set-Location "G:\Mi unidad\Desarrollos\mi-biblioteca"
git add index.html app.js
git commit -m "feat(estudios): estanterías MB-820 y UNED AEF + filtro por URL (?estanteria=)"
git push origin main

Write-Host "2/2 · Publicando PWA mi-estudio..." -ForegroundColor Cyan
Set-Location "G:\Mi unidad\Desarrollos\mi-estudio"
if (-not (Test-Path ".git")) {
  git init
  git branch -M main
  git remote add origin https://github.com/MiquelAngelRibas/mi-estudio.git
}
git add .
git commit -m "feat: PWA mi-estudio v1 (UNED AEF + MB-820 20/11/2026 + Modo Android/Bigme E-Ink)"
git push -u origin main

Write-Host "Listo. Activa GitHub Pages en: https://github.com/MiquelAngelRibas/mi-estudio/settings/pages (Branch: main / root)" -ForegroundColor Green
