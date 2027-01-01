@echo off
setlocal
cd /d "%~dp0" || goto fail
if not exist package.json (
  echo Run this script from the Template Studio project folder, not Downloads.
  goto fail
)
where node.exe >nul 2>&1
if not errorlevel 1 (
  set "NODE=node.exe"
) else (
  if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
  if not defined NODE for /f "usebackq delims=" %%D in (`powershell.exe -NoProfile -Command "(Get-AppxPackage -Name OpenAI.CodexPrimaryRuntime*).InstallLocation"`) do if exist "%%D\dependencies\node\bin\node.exe" set "NODE=%%D\dependencies\node\bin\node.exe"
)
if not defined NODE (
  echo Node.js was not found. Install Node.js 24 LTS and restart this script.
  if exist GridStudio.html (
    echo Opening the offline build instead. No localhost server is running.
    start "" "%~dp0GridStudio.html"
  )
  goto fail
)
"%NODE%" -e "if (!(+process.versions.node.split('.')[0] >= 24)) process.exit(1)" || (
  echo Node.js 24 or later is required.
  goto fail
)
if not exist node_modules\vite\bin\vite.js (
  echo Installing dependencies from the pnpm lockfile...
  where pnpm.cmd >nul 2>&1
  if not errorlevel 1 (
    call pnpm.cmd install --frozen-lockfile || goto fail
  ) else (
    where npm.cmd >nul 2>&1 || (
      echo npm or pnpm was not found. Install Node.js 24 LTS with npm.
      goto fail
    )
    call npm.cmd exec --yes --package=pnpm@10 -- pnpm install --frozen-lockfile || goto fail
  )
)
echo Starting Template Studio. Open the Local URL printed below.
echo Keep this window open while using the site. Press Ctrl+C to stop.
"%NODE%" node_modules\vite\bin\vite.js --open
if errorlevel 1 goto fail
pause
exit /b 0
:fail
echo Template Studio could not start. Review the error above.
pause
exit /b 1



