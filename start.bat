@echo off
chcp 65001 >nul
title 消痕工坊
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo 没有找到 Node.js，请先安装 Node 18 或更高版本：https://nodejs.org/
  pause
  exit /b 1
)

echo 正在启动消痕工坊 ...
start "" http://127.0.0.1:5180/
node server.mjs
pause
