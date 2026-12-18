@echo off
REM ======================================================================
REM  CHAY QUA DEM - bam 1 lan roi di ngu.
REM
REM  Lam tuan tu:
REM    1. Quet 5 cau hinh tren wav2vec2-base  (~1h40)
REM    2. Train wav2vec2-large de so sanh     (~1h)
REM    3. Tu gop ket qua thanh bang + bieu do
REM
REM  Mat dien / lo dong cua so: bam lai file nay, tu chay tiep tu checkpoint.
REM
REM  CO Y viet thang 5 lenh thay vi dung vong lap FOR:
REM  trong cmd, "for %%C in (a,b c,d)" tach CA dau phay lan dau cach,
REM  nen cap "lr,batch" bi vo thanh 2 manh roi -> tung chay sai (2026-08-25).
REM ======================================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"

set EPOCHS=8
if not exist logs mkdir logs

for /f "tokens=2 delims==" %%a in ('wmic OS Get localdatetime /value') do set DT=%%a
set STAMP=%DT:~0,8%_%DT:~8,4%

title CHAY QUA DEM - train cham phat am
echo ======================================================================
echo   CHAY QUA DEM  -  bat dau luc %TIME%
echo ======================================================================
echo.
echo   Uoc tinh xong sau ~2 tieng 45 phut.
echo   Mo theo_doi.bat o cua so khac neu muon nhin tien trinh.
echo.
echo   NHO tat che do ngu cua Windows - may ngu la moi thu dung lai.
echo ======================================================================

REM ---- ghi nvidia-smi suot dem: so lieu giam sat tai nguyen cho bao cao Linux ----
start "gpu-log" /min cmd /c "nvidia-smi --query-gpu=timestamp,utilization.gpu,memory.used,temperature.gpu,power.draw --format=csv -l 10 > logs\gpu_quadem_%STAMP%.csv"

REM ================= PHAN 1: quet cau hinh tren model base =================
echo.
echo ----------------------------------------------------------------------
echo   [BASE 1/5] lr=1e-5 batch=8   -   %TIME%
echo ----------------------------------------------------------------------
call :train facebook/wav2vec2-base %EPOCHS% 1e-5 8 lr1e-5_bs8

echo.
echo ----------------------------------------------------------------------
echo   [BASE 2/5] lr=3e-5 batch=8   -   %TIME%
echo ----------------------------------------------------------------------
call :train facebook/wav2vec2-base %EPOCHS% 3e-5 8 lr3e-5_bs8

echo.
echo ----------------------------------------------------------------------
echo   [BASE 3/5] lr=1e-4 batch=8   -   %TIME%
echo ----------------------------------------------------------------------
call :train facebook/wav2vec2-base %EPOCHS% 1e-4 8 lr1e-4_bs8

echo.
echo ----------------------------------------------------------------------
echo   [BASE 4/5] lr=3e-5 batch=16  -   %TIME%
echo ----------------------------------------------------------------------
call :train facebook/wav2vec2-base %EPOCHS% 3e-5 16 lr3e-5_bs16

echo.
echo ----------------------------------------------------------------------
echo   [BASE 5/5] lr=3e-5 batch=32  -   %TIME%
echo ----------------------------------------------------------------------
call :train facebook/wav2vec2-base %EPOCHS% 3e-5 32 lr3e-5_bs32

REM ================= PHAN 2: model large de so sanh kien truc =================
REM  lr thap hon base 3 lan: model lon nhay cam hon, de bi pha hong neu chinh manh.
REM  batch 4 cho vua VRAM (large nang gap ~3.3 lan base).
echo.
echo ----------------------------------------------------------------------
echo   [LARGE] wav2vec2-large 317M  -   %TIME%
echo ----------------------------------------------------------------------
call :train facebook/wav2vec2-large-lv60 6 1e-5 4 LARGE_lr1e-5_bs4

REM ================= PHAN 3: tong ket =================
echo.
echo ======================================================================
echo   Gop ket qua...
echo ======================================================================
".venv\Scripts\python.exe" bao_cao_ket_qua.py

taskkill /fi "WINDOWTITLE eq gpu-log*" /f >nul 2>&1

echo.
echo ======================================================================
echo   XONG HET luc %TIME%
echo.
echo   Sang day xem:
echo     logs\bang_so_sanh.csv   - bang so sanh moi cau hinh
echo     logs\loss_curve.png     - duong cong loss
echo     logs\pcc_curve.png      - do chinh xac theo epoch
echo     logs\gpu_quadem_*.csv   - giam sat GPU suot dem (bao cao Linux)
echo ======================================================================
pause
exit /b

REM ---------------------------------------------------------------
REM  :train <model> <epochs> <lr> <batch_size> <run_name>
REM ---------------------------------------------------------------
:train
set MODEL=%~1
set EP=%~2
set LR=%~3
set BS=%~4
set RUN=%~5
set RESUME=
if exist "checkpoints\%RUN%\last.pt" (
    echo    (co checkpoint cu - chay tiep tu do)
    set RESUME=--resume checkpoints\%RUN%\last.pt
)
".venv\Scripts\python.exe" -u train_pronunciation.py --model %MODEL% --epochs %EP% --batch-size %BS% --lr %LR% --run-name %RUN% --log-file "logs\train_%RUN%_%STAMP%.log" %RESUME%
exit /b
