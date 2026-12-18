@echo off
REM Gop ket qua moi cau hinh thanh 1 bang so sanh + ve loss curve.
REM Chay sau khi train xong. Xuat ra logs\bang_so_sanh.csv va 2 file .png
chcp 65001 >nul
title Bao cao ket qua train
cd /d "%~dp0"
".venv\Scripts\python.exe" bao_cao_ket_qua.py
echo.
pause
