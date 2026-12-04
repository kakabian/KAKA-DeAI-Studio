@echo off
chcp 65001 >nul
title KAKA 消痕工坊
cd /d "%~dp0"
echo 请先在旧服务窗口按 Ctrl+C 停止，再启动本入口。
echo 本脚本不会按端口强制结束未知进程。
call start.bat
