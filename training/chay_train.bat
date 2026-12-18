@echo off
REM ======================================================================
REM  Chay train qua dem. Double-click la chay.
REM  Sau khi chay, mo them theo_doi.bat o cua so khac de xem tien trinh.
REM
REM  Doi cau hinh: sua 3 dong SET ben duoi.
REM ======================================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"

set EPOCHS=8
set BATCH_SIZE=4
set LR=3e-5

REM ---- dau thoi gian cho ten file log, khong de lan chay sau ghi de lan truoc ----
for /f "tokens=2 delims==" %%a in ('wmic OS Get localdatetime /value') do set DT=%%a
set STAMP=%DT:~0,8%_%DT:~8,4%
set RUN_NAME=lr%LR%_bs%BATCH_SIZE%
set LOGFILE=logs\train_%RUN_NAME%_%STAMP%.log
set GPULOG=logs\gpu_%RUN_NAME%_%STAMP%.csv

if not exist logs mkdir logs

title Train cham phat am - %RUN_NAME%
echo ======================================================================
echo   TRAIN CHAM PHAT AM - wav2vec2 tren speechocean762
echo ======================================================================
echo   Cau hinh : epochs=%EPOCHS%  batch=%BATCH_SIZE%  lr=%LR%
echo   Log      : %LOGFILE%
echo   GPU log  : %GPULOG%
echo.
echo   Mo theo_doi.bat o cua so khac de xem tien trinh.
echo   KHONG dong cua so nay - dong la job dung.
echo ======================================================================
echo.

REM ---- ghi nvidia-smi moi 10s ra CSV: so lieu giam sat tai nguyen that cho bao cao Linux ----
start "gpu-log" /min cmd /c "nvidia-smi --query-gpu=timestamp,utilization.gpu,memory.used,temperature.gpu,power.draw --format=csv -l 10 > %GPULOG%"

REM ---- co checkpoint cu thi chay tiep, khong train lai tu dau (mat dien / lo dong cua so) ----
set RESUME=
if exist "checkpoints\%RUN_NAME%\last.pt" (
    echo   Tim thay checkpoint cu - se chay tiep tu do.
    echo.
    set RESUME=--resume checkpoints\%RUN_NAME%\last.pt
)

".venv\Scripts\python.exe" -u train_pronunciation.py --epochs %EPOCHS% --batch-size %BATCH_SIZE% --lr %LR% --run-name %RUN_NAME% --log-file "%LOGFILE%" %RESUME%

echo.
echo ======================================================================
echo   KET THUC luc %TIME%
echo   So lieu tung epoch: logs\%RUN_NAME%_metrics.csv
echo ======================================================================

REM ---- dung tien trinh ghi log GPU ----
taskkill /fi "WINDOWTITLE eq gpu-log*" /f >nul 2>&1

pause
