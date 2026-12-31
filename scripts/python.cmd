@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "PYTHONUTF8=1"
set "probe=import sys; sys.exit(sys.version_info < (3, 10))"
rem A registered py launcher can still point at an uninstalled interpreter.
py.exe -3 -I -c "%probe%" >nul 2>nul
if not errorlevel 1 goto launcher
for /f "delims=" %%P in ('where.exe python.exe 2^>nul') do (
    if /i not "%%~dpP"=="%LOCALAPPDATA%\Microsoft\WindowsApps\" (
        "%%P" -I -c "%probe%" >nul 2>nul
        if not errorlevel 1 (
            set "exe=%%P"
            goto found
        )
    )
)
rem Standard per-user installations need not be on PATH.
for /d %%D in ("%USERPROFILE%\AppData\Local\Programs\Python\Python3*" "%ProgramFiles%\Python3*") do (
    if exist "%%D\python.exe" (
        "%%D\python.exe" -I -c "%probe%" >nul 2>nul
        if not errorlevel 1 (
            set "exe=%%D\python.exe"
            goto found
        )
    )
)
echo 未找到可运行的 Python 3.10 或更高版本。可先打开 LexiGraph-Research.html 使用离线图谱。
exit /b 1
:launcher
py.exe -3 -B %*
exit /b %errorlevel%
:found
"%exe%" -B %*
exit /b %errorlevel%
