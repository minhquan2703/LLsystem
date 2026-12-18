"""
Đóng gói checkpoint train xong -> thư mục gọn để cắm vào prosody-service.

Vì sao cần bước này: best.pt nặng ~1.1GB nhưng 2/3 trong đó là trạng thái optimizer
(AdamW giữ 2 moment cho MỖI tham số) — thứ chỉ dùng khi train tiếp, hoàn toàn vô dụng
lúc chạy thật. Lọc bỏ đi còn ~380MB.

Chạy: dong_goi_model.bat
      python dong_goi_model.py --checkpoint checkpoints/lr3e-5_bs4/best.pt
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import torch

BASE_DIR = Path(__file__).resolve().parent
SCORE_FIELDS = ["accuracy", "completeness", "fluency", "prosodic", "total"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--checkpoint", default="checkpoints/lr3e-5_bs4/best.pt")
    parser.add_argument("--out", default="models/export/pronunciation_scorer")
    args = parser.parse_args()

    ckpt_path = (BASE_DIR / args.checkpoint) if not Path(args.checkpoint).is_absolute() else Path(args.checkpoint)
    out_dir = (BASE_DIR / args.out) if not Path(args.out).is_absolute() else Path(args.out)

    if not ckpt_path.exists():
        print(f"Không thấy checkpoint: {ckpt_path}")
        print("Train xong chưa? Xem thư mục checkpoints/")
        return 1

    print(f"[đọc]  {ckpt_path}  ({ckpt_path.stat().st_size / 1024**2:.0f} MB)")
    ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=False)

    train_args = ckpt.get("args", {})
    base_model = train_args.get("model", "facebook/wav2vec2-base")
    metrics = ckpt.get("metrics", {})

    out_dir.mkdir(parents=True, exist_ok=True)

    #CHỈ lấy trọng số model, bỏ optimizer/scheduler
    weights_path = out_dir / "weights.pt"
    torch.save(ckpt["model"], weights_path)
    size_mb = weights_path.stat().st_size / 1024**2
    print(f"[lưu]  {weights_path}  ({size_mb:.0f} MB)")

    #chỉ số 4 chỉ số có ý nghĩa — completeness gần như hằng số trong speechocean762 nên bỏ
    four = ["pcc_accuracy", "pcc_fluency", "pcc_prosodic", "pcc_total"]
    pcc_4 = None
    if all(k in metrics for k in four):
        pcc_4 = sum(metrics[k] for k in four) / 4

    meta = {
        "base_model": base_model,
        "score_fields": SCORE_FIELDS,
        "score_scale": "0-10 (đầu ra model là 0-1, nhân 10 để về thang gốc)",
        "sample_rate": 16000,
        "max_seconds": 12.0,
        "trained_on": "mispeech/speechocean762",
        "train_args": train_args,
        "metrics": {k: round(v, 4) for k, v in metrics.items()},
        "pcc_4chiso": round(pcc_4, 4) if pcc_4 is not None else None,
        "ghi_chu": (
            "completeness gần như hằng số trong speechocean762 (99.4% mẫu = 10 điểm) "
            "nên PCC của nó ~0 và không nên dùng để đánh giá."
        ),
    }
    meta_path = out_dir / "meta.json"
    meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[lưu]  {meta_path}")

    #copy luôn file định nghĩa kiến trúc: prosody-service cần class y hệt để nạp trọng số
    shutil.copy(BASE_DIR / "model_def.py", out_dir / "model_def.py")
    print(f"[lưu]  {out_dir / 'model_def.py'}")

    print()
    print("=" * 70)
    print("  ĐÓNG GÓI XONG")
    print("=" * 70)
    print(f"  Thư mục : {out_dir}")
    print(f"  Kích thước: {size_mb:.0f} MB (từ {ckpt_path.stat().st_size / 1024**2:.0f} MB)")
    if pcc_4 is not None:
        print(f"  PCC 4 chỉ số: {pcc_4:.4f}")
    print()
    print("  Bước tiếp theo: copy cả thư mục này vào")
    print("     b:\\LLsystem\\prosody-service\\models\\pronunciation_scorer\\")
    print("=" * 70)
    return 0


if __name__ == "__main__":
    sys.exit(main())
