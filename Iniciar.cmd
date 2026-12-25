@echo off
setlocal
cd /d "%~dp0" || exit /b 1

rem Usa las herramientas portatiles de este equipo solo durante el arranque.
set "tools=%~dp0..\investment-tracker-tools\node-v24.13.0-win-x64"
if exist "%tools%\node.exe" if exist "%tools%\pnpm.cmd" set "PATH=%tools%;%PATH%"

node -e "const [major,minor]=process.versions.node.split('.').map(Number); process.exit(major<22 || (major===22 && minor<13) ? 1 : 0)" 2>nul
if errorlevel 1 (
    echo Instala Node.js 22.13 o superior y vuelve a intentarlo.
    goto error
)
where.exe pnpm.cmd >nul 2>&1 || (
    echo Instala pnpm con npm install -g pnpm@11.5.2
    goto error
)
if not exist "node_modules\.bin\next.cmd" (
    echo Instalando dependencias por primera vez...
    call pnpm.cmd install --frozen-lockfile || goto error
)

if /i "%~1"=="demo" goto demo
if not exist ".env.local" (
    echo Falta .env.local. Consulta el README para configurar Supabase.
    echo Para probar la app con datos ficticios, abre Demo.cmd.
    goto error
)

set "options="
if /i "%~1"=="--sin-navegador" set "options=--sin-navegador"
node scripts\iniciar.mjs %options%
if errorlevel 1 goto error
exit /b 0

:demo
call pnpm.cmd dev:preview
if errorlevel 1 goto error
exit /b 0

:error
pause
exit /b 1
