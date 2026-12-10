@echo off
setlocal
cd /d "F:\AutoReelStudio"
if exist "F:\nodejs\node.exe" set "PATH=F:\nodejs;%PATH%"
if not exist "dist-electron\main\index.js" (
  echo [AutoReel] Building app for first launch...
  call npm run build
  if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
  )
)
if not exist "dist\index.html" (
  echo [AutoReel] Building UI...
  call npm run build:renderer
  if errorlevel 1 (
    echo [ERROR] UI build failed.
    pause
    exit /b 1
  )
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo [ERROR] Electron not found. Please run npm install in F:\AutoReelStudio.
  pause
  exit /b 1
)
echo [AutoReel] Launching AutoReel Studio...
start "" /D "F:\AutoReelStudio" "F:\AutoReelStudio\node_modules\electron\dist\electron.exe" .
endlocal
