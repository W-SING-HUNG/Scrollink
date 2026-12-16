@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "check_only="
if /i "%~1"=="--check" set "check_only=1"
if not defined check_only if not "%~1"=="" goto :usage
if not "%~2"=="" goto :usage
if not defined check_only chcp 65001 >nul
pushd "%~dp0" || goto :directory
where node >nul 2>&1 || goto :neednode
where npm >nul 2>&1 || goto :neednode
node tests\trial.mjs --check
if not errorlevel 0 goto :fail
if errorlevel 3 goto :fail
if errorlevel 2 goto :dependencies
if errorlevel 1 goto :fail
if defined check_only goto :end
goto :run

:dependencies
if defined check_only goto :missing
echo 将按锁文件重装当前项目的依赖（替换 node_modules），首次安装需要联网。
choice /C YN /N /M "安装依赖 [Y/N] "
if errorlevel 2 goto :cancel
if not errorlevel 1 goto :cancel
call npm ci --include=optional --ignore-scripts --no-fund --no-audit || goto :fail
:run
node tests\trial.mjs --open || goto :fail
goto :end

:neednode
if defined check_only goto :missingnode
echo 请先从 https://nodejs.org/ 安装 Node.js 24.x（至少 24.15）及 npm，再重新双击。
goto :fail
:missingnode
>&2 echo Install Node.js 24.x ^(at least 24.15^) with npm: https://nodejs.org/
goto :fail
:cancel
echo 已取消，未安装依赖。
goto :end
:fail
if defined check_only goto :failed
echo 请查看上方提示和 docs\getting-started.md。
pause
:failed
popd
endlocal
exit /b 1
:end
popd
endlocal
exit /b 0
:missing
popd
endlocal
exit /b 2
:directory
>&2 echo Cannot open the project directory.
endlocal
exit /b 1
:usage
>&2 echo Usage: Start-Trial.cmd [--check]
endlocal
exit /b 1
