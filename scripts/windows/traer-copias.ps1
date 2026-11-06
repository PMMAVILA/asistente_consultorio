<#
  Descarga a este equipo las copias de seguridad cifradas de DentAssist guardadas en Backblaze B2.
  - Solo AGREGA archivos: usa "rclone copy", nunca borra lo que ya bajó (salvo la limpieza opcional -ConservarDias).
  - Los archivos ya vienen cifrados: no hace falta (ni se guarda) ninguna contraseña aquí.
  - Escribe el resultado en ultimo-resultado.txt dentro de la carpeta de destino y deja el detalle en log.txt.

  Uso (PowerShell):
    .\traer-copias.ps1 -Bucket NOMBRE-DEL-BUCKET
    .\traer-copias.ps1 -Bucket NOMBRE-DEL-BUCKET -Destino D:\respaldos-dentassist -ConservarDias 90
#>
param(
  [Parameter(Mandatory = $true)][string]$Bucket,
  [string]$Destino = "D:\respaldos-dentassist",
  [string]$Remoto = "b2",
  # 0 = no borrar nada. Con un número, borra de esta carpeta las copias DIARIAS más viejas que esos días (se conserva siempre la del día 1 de cada mes).
  [int]$ConservarDias = 0,
  # Antigüedad máxima (en horas, contada desde la medianoche del día de la última copia) antes de avisar que el servidor dejó de generar copias.
  [int]$MaxHoras = 26
)
$ErrorActionPreference = "Stop"

if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) {
  Write-Error "No se encontró rclone. Instálalo con: winget install Rclone.Rclone"
  exit 2
}
New-Item -ItemType Directory -Force -Path $Destino | Out-Null
$log = Join-Path $Destino "log.txt"
$resumen = Join-Path $Destino "ultimo-resultado.txt"
$ahora = Get-Date -Format "yyyy-MM-dd HH:mm:ss"

# Descarga solo lo nuevo (reintenta si la red falla).
& rclone copy "${Remoto}:$Bucket" $Destino --log-file $log --log-level INFO --retries 5 --low-level-retries 10 --exclude "log.txt" --exclude "ultimo-resultado.txt"
$codigo = $LASTEXITCODE

# Limpieza opcional de copias diarias antiguas (nunca toca la carpeta archivos/ ni las copias del día 1 de cada mes).
if ($codigo -eq 0 -and $ConservarDias -gt 0) {
  $limite = (Get-Date).AddDays(-$ConservarDias)
  Get-ChildItem -Path $Destino -Recurse -File -Filter "respaldo-*.cifrado.json" |
    Where-Object { $_.FullName -notmatch "[\\/]archivos[\\/]" -and $_.Name -match "respaldo-\d{4}-\d{2}-(\d{2})\.cifrado\.json" -and $Matches[1] -ne "01" -and $_.LastWriteTime -lt $limite } |
    Remove-Item -Force
}

# ¿Hay una copia reciente? Si la última tiene más de $MaxHoras horas, algo falló en el servidor.
$ultima = Get-ChildItem -Path $Destino -Recurse -File -Filter "respaldo-*.cifrado.json" -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
$nCopias = (Get-ChildItem -Path $Destino -Recurse -File -Filter "respaldo-*.cifrado.json" -ErrorAction SilentlyContinue | Measure-Object).Count
$nArchivos = (Get-ChildItem -Path $Destino -Recurse -File -Filter "*.cifrado.bin" -ErrorAction SilentlyContinue | Measure-Object).Count
$estado = "OK"
$detalle = ""
if ($codigo -ne 0) { $estado = "FALLO"; $detalle = "rclone terminó con código $codigo (revisa log.txt)." }
elseif (-not $ultima) { $estado = "FALLO"; $detalle = "No hay ninguna copia en la carpeta." }
else {
  $fechaEnNombre = if ($ultima.Name -match "respaldo-(\d{4}-\d{2}-\d{2})") { [datetime]::ParseExact($Matches[1], "yyyy-MM-dd", $null) } else { $ultima.LastWriteTime }
  $horas = ((Get-Date) - $fechaEnNombre).TotalHours
  if ($horas -gt $MaxHoras) { $estado = "AVISO"; $detalle = "La última copia es del $($fechaEnNombre.ToString('yyyy-MM-dd')): el servidor no está generando copias nuevas." }
}
$texto = @(
  "Fecha de la revisión: $ahora",
  "Estado: $estado",
  "Última copia: $(if ($ultima) { $ultima.Name } else { '(ninguna)' })",
  "Copias diarias guardadas: $nCopias",
  "Documentos de pacientes guardados: $nArchivos",
  $detalle
) -join "`r`n"
Set-Content -Path $resumen -Value $texto -Encoding UTF8
Write-Output $texto
if ($estado -eq "FALLO") { exit 1 }
exit 0
