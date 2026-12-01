#requires -Version 5.1
# Ejecutar en un proceso PowerShell propio: se desacopla de la consola llamante.
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Esta prueba requiere Windows.' }

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class PreviewConsole {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct Startup {
    public int Size;
    public string Reserved, Desktop, Title;
    public int X,Y,XSize,YSize,XChars,YChars,Fill,Flags;
    public short Show, ReservedSize;
    public IntPtr Reserved2, Input, Output, Error;
  }
  [StructLayout(LayoutKind.Sequential)] public struct Proc {
    public IntPtr Handle, Thread;
    public uint Pid, Tid;
  }
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool CreateProcessW(string app, StringBuilder args, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref Startup startup, out Proc proc);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll")] public static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError=true)] public static extern uint GetConsoleProcessList(uint[] ids, uint size);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool GenerateConsoleCtrlEvent(uint code, uint group);
  [DllImport("kernel32.dll")] public static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
  [DllImport("kernel32.dll")] public static extern bool GetExitCodeProcess(IntPtr handle, out uint code);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
}
'@

function Require($condition, $message) { if (-not $condition) { throw $message } }
function Native($operation) { throw "${operation}: Win32 $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }
function Descendants($rootPid) {
  $list = Get-CimInstance Win32_Process
  $parents = @([uint32]$rootPid)
  $result = @()
  while ($parents.Count) {
    $children = @($list | Where-Object { $_.ParentProcessId -in $parents })
    $result += $children
    $parents = @($children | ForEach-Object ProcessId)
  }
  $result
}

$root = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('preview-win32-test-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -Path $scratch -ItemType Directory
$log = Join-Path $scratch 'console.log'
$terminal = New-Object PreviewConsole+Proc
$out = ''
$owned = @()
$app = $null
$backend = $null
$ready = 'Vista previa sintética y de solo lectura.'
$other = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$other.Start()
$otherPort = $other.LocalEndpoint.Port
$envNames = @('TEMP', 'TMP', 'NODE_OPTIONS', 'PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN')
$original = @{}
foreach ($name in $envNames) { $original[$name] = [Environment]::GetEnvironmentVariable($name) }
try {
  $env:TEMP = $scratch
  $env:TMP = $scratch
  $env:PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN = 'false'
  Remove-Item Env:NODE_OPTIONS -ErrorAction SilentlyContinue
  $cmd = Join-Path $env:SystemRoot 'System32/cmd.exe'
  $command = [Text.StringBuilder]::new('"' + $cmd + '" /d /s /c "pnpm dev:preview >"' + $log + '" 2>&1"')
  $startup = New-Object PreviewConsole+Startup
  $startup.Size = [Runtime.InteropServices.Marshal]::SizeOf($startup)
  # No transmitir al comando un atributo heredado de ignorar Ctrl+C.
  $null = [PreviewConsole]::FreeConsole()
  $null = [PreviewConsole]::SetConsoleCtrlHandler([IntPtr]::Zero, $false)
  if (-not [PreviewConsole]::CreateProcessW($cmd, $command, [IntPtr]::Zero, [IntPtr]::Zero, $false, 16, [IntPtr]::Zero, $root, [ref]$startup, [ref]$terminal)) { Native 'CreateProcessW(CREATE_NEW_CONSOLE)' }
  Write-Output "Consola Win32 PID $($terminal.Pid) · pnpm dev:preview · $([DateTime]::UtcNow.ToString('o')); test PID $PID; testigo $otherPort"
  $deadline = [DateTime]::UtcNow.AddSeconds(125)
  while ([DateTime]::UtcNow -lt $deadline) {
    if (Test-Path -LiteralPath $log) { $out = [string](Get-Content -LiteralPath $log -Raw -Encoding UTF8) }
    if ($out -like "*$ready*" -or [PreviewConsole]::WaitForSingleObject($terminal.Handle, 0) -eq 0) { break }
    Start-Sleep -Milliseconds 150
  }
  Write-Output $out
  Require ($out -like "*$ready*") 'El comando no abrió el preview.'
  $backend = [regex]::Match($out, 'Doble sintético http://127\.0\.0\.1:(\d+); PID (\d+)')
  $app = [regex]::Match($out, 'Next dev http://127\.0\.0\.1:(\d+); PID (\d+)')
  $chrome = [regex]::Match($out, 'Chrome dedicado PID (\d+)')
  Require ($backend.Success -and $app.Success -and $chrome.Success) 'Faltan PID/puertos de recursos propios.'
  $owned = @(Descendants $terminal.Pid)
  $launcherPid = [uint32]$backend.Groups[2].Value
  $resources = @($launcherPid, [uint32]$app.Groups[2].Value, [uint32]$chrome.Groups[1].Value)
  foreach ($id in $resources) { Require ($id -in $owned.ProcessId) "PID $id no pertenece al árbol de prueba." }
  $null = [PreviewConsole]::FreeConsole()
  if (-not [PreviewConsole]::AttachConsole($terminal.Pid)) { Native 'AttachConsole' }
  try {
    $ids = New-Object uint32[] 64
    $count = [PreviewConsole]::GetConsoleProcessList($ids, $ids.Length)
    Require ($count -gt 0 -and $count -le $ids.Length) 'No se pudo identificar la consola aislada.'
    $members = $ids[0..($count - 1)]
    Require ($terminal.Pid -in $members -and $launcherPid -in $members -and -not @($members | Where-Object { $_ -ne $PID -and $_ -ne $terminal.Pid -and $_ -notin $owned.ProcessId }).Count) 'Consola no exclusiva o launcher no conectado.'
    Write-Output "Consola comprobada: $($members -join ', '); se envía CTRL_C_EVENT."
    if (-not [PreviewConsole]::SetConsoleCtrlHandler([IntPtr]::Zero, $true)) { Native 'Ignorar Ctrl+C solo en el emisor' }
    $elapsed = [Diagnostics.Stopwatch]::StartNew()
    if (-not [PreviewConsole]::GenerateConsoleCtrlEvent(0, 0)) { Native 'GenerateConsoleCtrlEvent(CTRL_C_EVENT)' }
    # cmd.exe puede salir antes que el launcher; no cerrar sus hijos antes de verificar su limpieza.
    do {
      $wait = [PreviewConsole]::WaitForSingleObject($terminal.Handle, 0)
      $out = [string](Get-Content -LiteralPath $log -Raw -Encoding UTF8)
      if ($wait -eq 0 -and $out -like '*puertos liberados y temporal eliminado*') { break }
      Start-Sleep -Milliseconds 100
    } while ($elapsed.Elapsed.TotalSeconds -lt 18)
  } finally { $null = [PreviewConsole]::FreeConsole() }
  $out = Get-Content -LiteralPath $log -Raw -Encoding UTF8
  Write-Output $out
  $code = [uint32]0
  $null = [PreviewConsole]::GetExitCodeProcess($terminal.Handle, [ref]$code)
  Require ($out.Contains('puertos liberados y temporal eliminado')) "No confirmó limpieza (consola exit $code)."
  Require (-not @(Get-ChildItem -LiteralPath $scratch -Directory -Filter 'investment-preview-*').Count) 'Quedó un perfil o árbol temporal.'
  foreach ($id in $resources) { Require (-not (Get-Process -Id $id -ErrorAction SilentlyContinue)) "Quedó activo el PID $id." }
  foreach ($port in @($backend.Groups[1].Value, $app.Groups[1].Value)) {
    $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, [int]$port)
    try { $probe.Start() } finally { $probe.Stop() }
  }
  $client = [Net.Sockets.TcpClient]::new()
  try { $client.Connect('127.0.0.1', $otherPort); Require $client.Connected 'Se cerró el listener ajeno.' } finally { $client.Dispose() }
  Write-Output 'Launcher, Next y Chrome terminaron; puertos de preview libres, temporal eliminado y testigo activo.'
  Require ($wait -eq 0) 'El comando no salió en 18 s tras Ctrl+C, aunque el preview confirmó su limpieza.'
  Write-Output ("Ctrl+C Win32: salida en {0:n2} s, código {1}; PID y puertos libres, sin temporales, testigo activo." -f $elapsed.Elapsed.TotalSeconds, $code)
} finally {
  $other.Stop()
  foreach ($name in $envNames) { [Environment]::SetEnvironmentVariable($name, $original[$name]) }
  if ($terminal.Handle -ne [IntPtr]::Zero) {
    if ([PreviewConsole]::WaitForSingleObject($terminal.Handle, 0) -ne 0) {
      Write-Output 'Emergencia: el comando sigue activo; cerrar únicamente el árbol de esta consola.'
      $killer = [Diagnostics.ProcessStartInfo]::new((Join-Path $env:SystemRoot 'System32/taskkill.exe'), "/PID $($terminal.Pid) /T /F")
      $killer.UseShellExecute = $false
      $killer.CreateNoWindow = $true
      $job = [Diagnostics.Process]::Start($killer)
      $null = $job.WaitForExit(5000)
      $job.Dispose()
      $null = [PreviewConsole]::WaitForSingleObject($terminal.Handle, 5000)
    }
    foreach ($entry in $owned) {
      $live = Get-CimInstance Win32_Process -Filter "ProcessId=$($entry.ProcessId)"
      if ($live -and $live.CreationDate -eq $entry.CreationDate) { Stop-Process -Id $entry.ProcessId -Force -ErrorAction SilentlyContinue }
    }
    $null = [PreviewConsole]::CloseHandle($terminal.Thread)
    $null = [PreviewConsole]::CloseHandle($terminal.Handle)
  }
  Remove-Item -LiteralPath $scratch -Recurse -Force
}
