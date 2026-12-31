@echo off
setlocal
chcp 65001 >nul
set "PYTHONUTF8=1"
pushd "%~dp0" || exit /b 1
where git >nul 2>nul
if errorlevel 1 goto nogit
where py >nul 2>nul
if not errorlevel 1 (
    py -3 -B "scripts\push_gitee.py"
    goto done
)
where python >nul 2>nul
if errorlevel 1 goto nopy
python -B "scripts\push_gitee.py"
:done
set "rc=%errorlevel%"
goto end
:nogit
echo 请先安装 Git，再重新打开此脚本。
set "rc=1"
goto end
:nopy
echo 请先安装 Python 3.10 或更高版本，再重新打开此脚本。
set "rc=1"
:end
popd
pause
exit /b %rc%
