@echo off
REM ======================================================================
REM  QUET SIEU THAM SO - chay 5 cau hinh TUAN TU tren wav2vec2-base.
REM
REM  3 cau hinh dau doi LEARNING RATE (giu batch=8) -> lr anh huong the nao
REM  2 cau hinh cuoi doi BATCH SIZE   (giu lr=3e-5) -> batch anh huong the nao
REM  Doi 1 bien 1 lan, dung kieu Lab 5.
REM
REM  CO Y viet thang 5 lenh thay vi dung vong lap FOR:
REM  trong cmd, "for %%C in (a,b c,d)" tach CA dau phay lan dau cach,
REM  nen cap "lr,batch" bi vo thanh 2 manh roi -> tung chay sai (2026-08-25).
REM  Viet thang thi dai hon nhung khong the sai kieu do nua.
REM ======================================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"

set EPOCHS=8
if not exist logs mkdir logs

for /f "tokens=2 delims==" %%a in ('wmic OS Get localdatetime /value') do set DT=%%a
set STAMP=%DT:~0,8%_%DT:~8,4%

title Quet sieu tham so
echo ======================================================================
echo   QUET SIEU THAM SO - 5 cau hinh x %EPOCHS% epoch
echo   Bat dau %TIME% - uoc tinh ~1 tieng 40 phut
echo ======================================================================

start "gpu-log" /min cmd /c "nvidia-smi --query-gpu=timestamp,utilization.gpu,memory.used,temperature.gpu,power.draw --format=csv -l 10 > logs\gpu_quet_%STAMP%.csv"

echo.
echo [1/5] lr=1e-5 batch=8
call :train 1e-5 8
echo.
echo [2/5] lr=3e-5 batch=8
call :train 3e-5 8
echo.
echo [3/5] lr=1e-4 batch=8
call :train 1e-4 8
echo.
echo [4/5] lr=3e-5 batch=16
call :train 3e-5 16
echo.
echo [5/5] lr=3e-5 batch=32
call :train 3e-5 32

echo.
echo ======================================================================
echo   QUET XONG %TIME% - dang gop ket qua...
echo ======================================================================
".venv\Scripts\python.exe" bao_cao_ket_qua.py

taskkill /fi "WINDOWTITLE eq gpu-log*" /f >nul 2>&1
pause
exit /b

REM ---------------------------------------------------------------
REM  :train <lr> <batch_size>
REM ---------------------------------------------------------------
:train
set LR=%~1
set BS=%~2
set RUN=lr%LR%_bs%BS%
set RESUME=
if exist "checkpoints\%RUN%\last.pt" (
    echo    (co checkpoint cu - chay tiep)
    set RESUME=--resume checkpoints\%RUN%\last.pt
)
".venv\Scripts\python.exe" -u train_pronunciation.py --epochs %EPOCHS% --batch-size %BS% --lr %LR% --run-name %RUN% --log-file "logs\train_%RUN%_%STAMP%.log" %RESUME%
exit /b
