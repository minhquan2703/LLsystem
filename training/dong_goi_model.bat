@echo off
REM Dong goi checkpoint da train -> thu muc gon de cam vao prosody-service.
REM Bo phan optimizer (~2/3 dung luong), chi giu trong so model.
REM
REM Doi checkpoint khac: sua duong dan sau --checkpoint
chcp 65001 >nul
title Dong goi model
cd /d "%~dp0"

set CHECKPOINT=checkpoints\lr3e-5_bs4\best.pt

".venv\Scripts\python.exe" dong_goi_model.py --checkpoint "%CHECKPOINT%"
echo.
pause
