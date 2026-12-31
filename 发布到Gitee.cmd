@echo off
setlocal
chcp 65001 >nul
set "PYTHONUTF8=1"
pushd "%~dp0" || exit /b 1
where git >nul 2>nul
if errorlevel 1 goto nogit
call scripts\python.cmd scripts\push_gitee.py %*
set "rc=%errorlevel%"
goto end
:nogit
echo 请先安装 Git，再重新打开此脚本。
set "rc=1"
goto end
:end
popd
pause
exit /b %rc%
