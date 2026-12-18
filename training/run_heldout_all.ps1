# Chạy lần lượt 6 lượt: E3 (đóng băng CNN) và E2 (tinh chỉnh toàn bộ) x 3 seed, có tập kiểm định tách theo người nói.
Set-Location $PSScriptRoot
$env:PYTHONIOENCODING = "utf-8"
$env:HF_HUB_OFFLINE = "1"
$env:HF_DATASETS_OFFLINE = "1"
$runs = @(@('42',''), @('42','--unfreeze-extractor'), @('43',''), @('44',''), @('43','--unfreeze-extractor'), @('44','--unfreeze-extractor'))
foreach ($r in $runs) {
    $a = @('-W', 'ignore', 'train_heldout.py', '--seed', $r[0])
    if ($r[1]) { $a += $r[1] }
    $tag = if ($r[1]) { 'E2' } else { 'E3' }
    & .\.venv\Scripts\python.exe @a *> "logs\heldout_${tag}_seed$($r[0]).log"
}
"ALL DONE $(Get-Date)" | Out-File logs\heldout_ALLDONE.txt
