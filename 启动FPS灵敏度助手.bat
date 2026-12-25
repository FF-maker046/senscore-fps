@echo off
chcp 65001 >nul
title SensCore - CS2 灵敏度助手
cd /d "%~dp0"
py -3.12 "%~dp0app.py"
if errorlevel 1 (
    echo.
    echo [错误] 启动失败，请确认已安装 Python 3.12 与 fastapi/uvicorn 依赖。
    pause
)
