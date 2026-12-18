"""
Bảng theo dõi tiến trình train — đọc logs/status.json do train_pronunciation.py ghi ra,
cộng thêm số liệu GPU thật từ nvidia-smi. Chỉ đọc, không đụng gì vào job đang chạy.

Chạy: theo_doi.bat   (hoặc python theo_doi.py)
Thoát: Ctrl+C
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

#console Windows mặc định cp1252 — không in được tiếng Việt lẫn ký tự vẽ thanh tiến trình
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
STATUS = BASE_DIR / "logs" / "status.json"
REFRESH_SECONDS = 5
BAR_WIDTH = 44


def clear():
    os.system("cls" if os.name == "nt" else "clear")


def gpu_stats() -> dict | None:
    """Số liệu GPU thật — cũng chính là dữ liệu dùng cho phần giám sát tài nguyên của báo cáo Linux."""
    try:
        out = subprocess.run(
            ["nvidia-smi",
             "--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5,
        )
        if out.returncode != 0:
            return None
        util, mem_used, mem_total, temp, power = [x.strip() for x in out.stdout.strip().split(",")]
        return {
            "util": float(util), "mem_used": float(mem_used), "mem_total": float(mem_total),
            "temp": float(temp), "power": float(power),
        }
    except Exception:
        return None


def bar(percent: float, width: int = BAR_WIDTH) -> str:
    filled = int(width * max(0.0, min(100.0, percent)) / 100)
    return "█" * filled + "·" * (width - filled)


def humanize(minutes: float) -> str:
    if minutes < 60:
        return f"{minutes:.0f} phút"
    return f"{int(minutes // 60)}h{int(minutes % 60):02d}"


PHASE_LABEL = {
    "train": "ĐANG HUẤN LUYỆN",
    "eval": "ĐANG ĐÁNH GIÁ trên tập test",
    "epoch_done": "XONG MỘT EPOCH",
    "done": "HOÀN TẤT",
}


def render(status: dict | None, gpu: dict | None, stale_seconds: float | None):
    now = datetime.now().strftime("%H:%M:%S")
    print("=" * 62)
    print(f"  THEO DÕI TRAIN — CHẤM PHÁT ÂM wav2vec2        {now}")
    print("=" * 62)

    if status is None:
        print()
        print("  Chưa có tiến trình train nào ghi trạng thái.")
        print(f"  Đang chờ file: {STATUS}")
        print()
        print("  Nếu đã chạy train mà vẫn hiện dòng này, xem logs/train_*.log")
        print("  để biết job có chết ngay lúc khởi động không.")
    else:
        phase = PHASE_LABEL.get(status.get("phase", ""), status.get("phase", "?"))
        percent = status.get("percent", 0.0)
        print()
        print(f"  Cấu hình : {status.get('run_name', '?')}")
        print(f"  Trạng thái: {phase}")
        print()
        print(f"  [{bar(percent)}] {percent:5.1f}%")
        print(f"  Epoch {status.get('epoch', '?')}/{status.get('epochs', '?')}"
              f"   ·   bước {status.get('step', '?')}/{status.get('total_steps', '?')}")
        print()

        if status.get("train_loss") is not None:
            line = f"  Loss train : {status['train_loss']:.5f}"
            if status.get("lr"):
                line += f"      LR: {status['lr']:.2e}"
            print(line)
        if status.get("val_loss") is not None:
            print(f"  Loss test  : {status['val_loss']:.5f}")
        if status.get("pcc_mean") is not None:
            print(f"  PCC epoch  : {status['pcc_mean']:.4f}")
        if status.get("best_pcc") is not None and status["best_pcc"] > -1:
            print(f"  PCC tốt nhất: {status['best_pcc']:.4f}   <- chỉ số chính của báo cáo")

        print()
        if status.get("elapsed_min") is not None:
            print(f"  Đã chạy   : {humanize(status['elapsed_min'])}")
        if status.get("eta_min") is not None and status.get("phase") == "train":
            done_at = datetime.fromtimestamp(time.time() + status["eta_min"] * 60)
            print(f"  Còn lại   : {humanize(status['eta_min'])}  (xong lúc ~{done_at.strftime('%H:%M')})")

        if stale_seconds is not None and stale_seconds > 180:
            print()
            print(f"  ⚠ CẢNH BÁO: trạng thái không đổi {stale_seconds/60:.0f} phút.")
            print("    Job có thể đã treo hoặc chết. Kiểm tra cửa sổ train / logs/train_*.log")

    print()
    print("-" * 62)
    if gpu:
        vram_pct = gpu["mem_used"] / gpu["mem_total"] * 100
        print(f"  GPU  {gpu['util']:5.1f}% tải   |   VRAM {gpu['mem_used']/1024:.1f}/{gpu['mem_total']/1024:.1f} GB ({vram_pct:.0f}%)")
        print(f"       {gpu['temp']:.0f}°C          |   {gpu['power']:.0f}W")
        if gpu["util"] < 5:
            print("       ⚠ GPU gần như không tải — job có đang thật sự chạy không?")
    else:
        print("  Không đọc được nvidia-smi")
    print("-" * 62)
    print(f"  Tự làm mới mỗi {REFRESH_SECONDS}s · Ctrl+C để thoát (KHÔNG ảnh hưởng job train)")


def main():
    last_payload = None
    last_change = time.time()
    try:
        while True:
            status = None
            if STATUS.exists():
                try:
                    status = json.loads(STATUS.read_text(encoding="utf-8"))
                except (json.JSONDecodeError, OSError):
                    status = last_payload  # đọc trúng lúc đang ghi — giữ bản cũ

            if status != last_payload:
                last_change = time.time()
                last_payload = status

            stale = time.time() - last_change if status else None
            clear()
            render(status, gpu_stats(), stale)
            time.sleep(REFRESH_SECONDS)
    except KeyboardInterrupt:
        print("\nĐã thoát bảng theo dõi. Job train vẫn đang chạy.")
        sys.exit(0)


if __name__ == "__main__":
    main()
