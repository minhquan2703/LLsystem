@echo off
REM ======================================================================
REM  CHAY MODEL LON (wav2vec2-large, 317M tham so)
REM
REM  CHAY CAI NAY SAU KHI da co ket qua quet_cau_hinh.bat.
REM  Muc dich: dong "so sanh kien truc" cua bao cao
REM            (base 95M vs large 317M - PCC bao nhieu, cham gap may lan).
REM
REM  >>> TRUOC KHI CHAY: mo logs\bang_so_sanh.csv, xem lr nao cho PCC cao
REM      nhat o base, roi sua dong SET LR ben duoi.
REM      Kinh nghiem: model lon thuong can lr THAP HON base khoang 2-3 lan.
REM      Vd base tot nhat o 3e-5  ->  large thu 1e-5.
REM ======================================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"

set MODEL=facebook/wav2vec2-large-lv60
set EPOCHS=6
set BATCH_SIZE=4
set LR=1e-5

REM  Vi sao batch nho hon base: large nang gap ~3.3 lan, batch 4 de con cho
REM  trong 12GB VRAM. Neu chay thay VRAM con du nhieu (xem theo_doi.bat),
REM  tang len 8 se nhanh hon. Neu bao loi "CUDA out of memory" thi ha xuong 2.

for /f "tokens=2 delims==" %%a in ('wmic OS Get localdatetime /value') do set DT=%%a
set STAMP=%DT:~0,8%_%DT:~8,4%
set RUN_NAME=LARGE_lr%LR%_bs%BATCH_SIZE%
set LOGFILE=logs\train_%RUN_NAME%_%STAMP%.log
set GPULOG=logs\gpu_%RUN_NAME%_%STAMP%.csv

if not exist logs mkdir logs

title Train LARGE - %RUN_NAME%
echo ======================================================================
echo   TRAIN MODEL LON - wav2vec2-large (317M tham so)
echo ======================================================================
echo   Model    : %MODEL%
echo   Cau hinh : epochs=%EPOCHS%  batch=%BATCH_SIZE%  lr=%LR%
echo   Log      : %LOGFILE%
echo.
echo   Cham hon base khoang 3-4 lan. Uoc tinh ~1 gio.
echo   Mo theo_doi.bat de xem tien trinh + VRAM.
echo ======================================================================
echo.

start "gpu-log" /min cmd /c "nvidia-smi --query-gpu=timestamp,utilization.gpu,memory.used,temperature.gpu,power.draw --format=csv -l 10 > %GPULOG%"

set RESUME=
if exist "checkpoints\%RUN_NAME%\last.pt" (
    echo   Tim thay checkpoint cu - chay tiep tu do.
    echo.
    set RESUME=--resume checkpoints\%RUN_NAME%\last.pt
)

".venv\Scripts\python.exe" -u train_pronunciation.py --model %MODEL% --epochs %EPOCHS% --batch-size %BATCH_SIZE% --lr %LR% --run-name %RUN_NAME% --log-file "%LOGFILE%" %RESUME%

echo.
echo ======================================================================
echo   XONG luc %TIME%
echo   Chay bao_cao_ket_qua.bat de gop base + large thanh 1 bang.
echo ======================================================================

taskkill /fi "WINDOWTITLE eq gpu-log*" /f >nul 2>&1
pause
