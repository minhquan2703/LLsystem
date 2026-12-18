#!/usr/bin/env bash
# Tải toàn bộ thứ nặng cần cho Phase 1-3 của đồ án, chạy một mạch qua đêm.
# Chỉ TẢI VỀ + kiểm tra, không train gì — script fine-tune do chính chủ viết (mentor mode).
set -u

PY="/b/LLsystem/training/.venv/Scripts/python.exe"
LOG_DIR="/b/LLsystem/training/logs"
mkdir -p "$LOG_DIR"

step() {
    echo ""
    echo "======================================================================"
    echo "[$(date '+%H:%M:%S')] $1"
    echo "======================================================================"
}

step "1/5 · Nâng pip"
"$PY" -m pip install --upgrade pip 2>&1 | tail -2

# cu124 khớp driver CUDA 12.6 (driver mới hơn runtime là hợp lệ).
# Ghim torch 2.4.1 cho khớp prosody-service để sau này bê model đã fine-tune về service không lệch phiên bản.
step "2/5 · Cài torch CUDA (~2.5GB, lâu nhất)"
"$PY" -m pip install torch==2.4.1 torchaudio==2.4.1 --index-url https://download.pytorch.org/whl/cu124 2>&1 | tail -5

step "3/5 · Cài thư viện dữ liệu + huấn luyện"
"$PY" -m pip install \
    "transformers==4.44.2" \
    "datasets>=2.20,<3" \
    "librosa>=0.10" \
    "soundfile>=0.12" \
    "pandas>=2.0" \
    "matplotlib>=3.8" \
    "seaborn>=0.13" \
    "jiwer>=3.0" \
    "tensorboard>=2.17" \
    "accelerate>=0.33" 2>&1 | tail -5

step "4/5 · Kiểm tra GPU có dùng được thật không"
"$PY" - <<'PYEOF'
import torch
print("torch          :", torch.__version__)
print("CUDA build     :", torch.version.cuda)
print("CUDA available :", torch.cuda.is_available())
if torch.cuda.is_available():
    print("GPU            :", torch.cuda.get_device_name(0))
    total = torch.cuda.get_device_properties(0).total_memory / 1024**3
    print(f"VRAM           : {total:.1f} GB")
    # phép nhân ma trận thật để chắc chắn kernel chạy được, không chỉ "nhìn thấy" card
    a = torch.randn(4000, 4000, device="cuda")
    b = torch.randn(4000, 4000, device="cuda")
    import time
    torch.cuda.synchronize(); t0 = time.time()
    for _ in range(10):
        c = a @ b
    torch.cuda.synchronize()
    dt = time.time() - t0
    tflops = (2 * 4000**3 * 10) / dt / 1e12
    print(f"matmul check   : OK ({tflops:.1f} TFLOPS fp32)")
else:
    print("!! GPU KHONG DUNG DUOC — xem lai driver/torch build")
PYEOF

step "5/5 · Tải dataset speechocean762 + model pretrained"
"$PY" - <<'PYEOF'
import os, traceback
os.environ.setdefault("HF_HOME", r"B:\LLsystem\training\models\hf")

try:
    from datasets import load_dataset
    print(">> speechocean762 ...")
    ds = load_dataset("mispeech/speechocean762")
    print("   splits:", {k: len(v) for k, v in ds.items()})
    print("   cot   :", ds["train"].column_names)
except Exception:
    print("!! tai dataset that bai:")
    traceback.print_exc()

for repo in ("facebook/wav2vec2-base", "facebook/wav2vec2-lv-60-espeak-cv-ft"):
    try:
        from huggingface_hub import snapshot_download
        print(f">> model {repo} ...")
        snapshot_download(repo_id=repo, allow_patterns=["*.json", "*.txt", "*.bin", "*.safetensors"])
        print("   xong")
    except Exception:
        print(f"!! tai {repo} that bai:")
        traceback.print_exc()
PYEOF

step "HOÀN TẤT — $(date '+%H:%M:%S')"
