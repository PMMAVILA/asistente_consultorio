<#
  Crea en el Programador de tareas de Windows la tarea diaria que ejecuta traer-copias.ps1.
  Ejecutar UNA vez, en PowerShell como administrador:
    .\registrar-tarea.ps1 -Bucket NOMBRE-DEL-BUCKET
  Hora por defecto: 04:00 (la copia de la clínica se genera a las 03:00 hora de Lima).
  Si el equipo estaba apagado a esa hora, la tarea corre en cuanto se encienda.
#>
param(
  [Parameter(Mandatory = $true)][string]$Bucket,
  [string]$Destino = "D:\respaldos-dentassist",
  [string]$Hora = "04:00",
  [string]$Nombre = "DentAssist - traer copias de seguridad"
)
$ErrorActionPreference = "Stop"
$script = Join-Path $PSScriptRoot "traer-copias.ps1"
if (-not (Test-Path $script)) { Write-Error "No encuentro $script"; exit 1 }
$args = "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Bucket `"$Bucket`" -Destino `"$Destino`""
$accion = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $args
$disparador = New-ScheduledTaskTrigger -Daily -At $Hora
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2)
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType S4U -RunLevel Limited
Register-ScheduledTask -TaskName $Nombre -Action $accion -Trigger $disparador -Settings $ajustes -Principal $principal -Force | Out-Null
Write-Output "Tarea creada: '$Nombre' todos los días a las $Hora."
Write-Output "Para probarla ahora: Start-ScheduledTask -TaskName '$Nombre'  y luego revisa $Destino\ultimo-resultado.txt"
