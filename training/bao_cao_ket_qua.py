"""
Gộp CSV của mọi cấu hình đã train thành 1 bảng so sánh + vẽ loss curve.
Đây là thứ dán thẳng vào báo cáo (bảng so sánh siêu tham số kiểu Lab 5).

Chạy: bao_cao_ket_qua.bat
Xuất : logs/bang_so_sanh.csv · logs/loss_curve.png · logs/pcc_curve.png
"""
from __future__ import annotations

import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import pandas as pd
import matplotlib
matplotlib.use("Agg")  # không cần cửa sổ đồ họa, chỉ xuất file
import matplotlib.pyplot as plt

BASE_DIR = Path(__file__).resolve().parent
LOGS = BASE_DIR / "logs"


def main():
    files = sorted(LOGS.glob("*_metrics.csv"))
    if not files:
        print("Chưa có file *_metrics.csv nào trong logs/ — chạy train trước đã.")
        return

    frames = []
    for path in files:
        run = path.stem.replace("_metrics", "")
        df = pd.read_csv(path)
        df["run"] = run
        frames.append(df)
    allruns = pd.concat(frames, ignore_index=True)

    #completeness gần như hằng số trong speechocean762 (99.4% mẫu = 10 điểm, std 0.51 so với
    #1.4-1.5 của các chỉ số khác) -> PCC của nó luôn ~0 và kéo trung bình xuống một cách sai lệch.
    #Báo cáo cả 2 con số: có và không có completeness, để so được với các bài công bố.
    four = ["pcc_accuracy", "pcc_fluency", "pcc_prosodic", "pcc_total"]
    if all(c in allruns.columns for c in four):
        allruns["pcc_4chiso"] = allruns[four].mean(axis=1)

    # ---- bảng so sánh: lấy epoch tốt nhất của mỗi cấu hình ----
    rank_by = "pcc_4chiso" if "pcc_4chiso" in allruns.columns else "pcc_mean"
    best = (
        allruns.sort_values(rank_by, ascending=False)
        .groupby("run", as_index=False)
        .first()
        .sort_values(rank_by, ascending=False)
    )
    cols = ["run", "epoch", "lr", "batch_size", "train_loss", "val_loss",
            "pcc_4chiso", "pcc_mean",
            "pcc_total", "pcc_accuracy", "pcc_fluency", "pcc_prosodic", "minutes"]
    cols = [c for c in cols if c in best.columns]
    table = best[cols]

    out_csv = LOGS / "bang_so_sanh.csv"
    table.to_csv(out_csv, index=False)

    print()
    print("=" * 78)
    print("  BẢNG SO SÁNH CÁC CẤU HÌNH (epoch tốt nhất của mỗi lần chạy)")
    print("=" * 78)
    print(table.to_string(index=False))
    print()
    print("  pcc_4chiso = trung bình 4 chỉ số CÓ Ý NGHĨA (accuracy/fluency/prosodic/total).")
    print("               Dùng con số này khi so với các bài nghiên cứu công bố.")
    print("  pcc_mean   = trung bình cả 5, bao gồm completeness — chỉ số này gần như")
    print("               hằng số trong speechocean762 (99.4% mẫu = 10 điểm) nên PCC của")
    print("               nó luôn ~0 và kéo trung bình xuống một cách sai lệch.")
    print()
    print(f"  Đã lưu: {out_csv}")

    # ---- loss curve: thứ báo cáo Học sâu bắt buộc phải có ----
    fig, ax = plt.subplots(figsize=(9, 5))
    for run, grp in allruns.groupby("run"):
        grp = grp.sort_values("epoch")
        ax.plot(grp["epoch"], grp["train_loss"], marker="o", label=f"{run} · train")
        ax.plot(grp["epoch"], grp["val_loss"], marker="s", linestyle="--", label=f"{run} · test")
    ax.set_xlabel("Epoch")
    ax.set_ylabel("MSE loss")
    ax.set_title("Đường cong loss theo epoch")
    ax.grid(alpha=0.3)
    ax.legend(fontsize=8)
    fig.tight_layout()
    fig.savefig(LOGS / "loss_curve.png", dpi=150)
    print(f"  Đã lưu: {LOGS / 'loss_curve.png'}")

    fig, ax = plt.subplots(figsize=(9, 5))
    for run, grp in allruns.groupby("run"):
        grp = grp.sort_values("epoch")
        ax.plot(grp["epoch"], grp[rank_by], marker="o", label=run)
    ax.set_xlabel("Epoch")
    ax.set_ylabel("PCC trung bình (4 chỉ số có ý nghĩa)")
    ax.set_title("Tương quan Pearson với điểm chuyên gia (càng cao càng tốt)")
    ax.grid(alpha=0.3)
    ax.legend(fontsize=8)
    fig.tight_layout()
    fig.savefig(LOGS / "pcc_curve.png", dpi=150)
    print(f"  Đã lưu: {LOGS / 'pcc_curve.png'}")
    print()


if __name__ == "__main__":
    main()
