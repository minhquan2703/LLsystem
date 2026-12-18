@echo off
REM Bang theo doi tien trinh train. Chi doc trang thai, khong anh huong job dang chay.
REM Dong cua so nay bat cu luc nao cung duoc.
chcp 65001 >nul
title Theo doi train - cham phat am
cd /d "%~dp0"
".venv\Scripts\python.exe" theo_doi.py
pause
