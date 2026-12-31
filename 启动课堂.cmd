@echo off
setlocal
chcp 65001 >nul
set "PYTHONUTF8=1"
pushd "%~dp0" || exit /b 1
where py >nul 2>nul
if errorlevel 1 goto plain
py -3 -B run.py --open --lan
goto done
:plain
where python >nul 2>nul
if errorlevel 1 goto pyerror
python -B run.py --open --lan
goto done
:pyerror
echo 请安装 Python 3.10 或更高版本，也可直接打开 LexiGraph-Research.html 使用离线图谱。
pause
popd
exit /b 1
:done
set "rc=%errorlevel%"
popd
if not "%rc%"=="0" pause
exit /b %rc%
