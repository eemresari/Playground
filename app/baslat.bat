@echo off
REM Projeksiyon Studyosu - cift tikla: sunucuyu baslatir, tarayicida acar (http://localhost:5173).
REM Kapatmak icin bu pencereyi kapat.
cd /d "%~dp0"
if not exist node_modules (
  echo Bagimliliklar kuruluyor...
  call npm install
)
call npm run dev
pause
