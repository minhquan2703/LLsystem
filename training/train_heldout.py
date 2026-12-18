"""
Huấn luyện có tập kiểm định tách theo người nói (khắc phục lỗi chọn epoch trên tập test
của train_pronunciation.py), kèm tùy chọn mở khóa CNN (E2) và nhiều seed.

Quy trình mỗi lượt chạy:
  1. Tách 10% người nói của tập train (cố định bằng seed 0, giống nhau mọi lượt) làm tập kiểm định.
  2. Mỗi epoch chỉ đo trên tập kiểm định; chọn epoch theo PCC trung bình 4 chỉ số
     (accuracy, fluency, prosodic, total; bỏ completeness vì gần như hằng số).
  3. Sau khi train xong mới nạp checkpoint tốt nhất và đo tập test ĐÚNG MỘT LẦN.

Chạy:
    python train_heldout.py --seed 42                       # E3: đóng băng CNN
    python train_heldout.py --seed 42 --unfreeze-extractor  # E2: tinh chỉnh toàn bộ
"""
from __future__ import annotations

import argparse
import json
import math
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader

import train_pronunciation as tp  # noqa: E402  (đặt HF_HOME, ép UTF-8)
from datasets import load_dataset  # noqa: E402
from transformers import AutoFeatureExtractor  # noqa: E402

FIELDS4 = ["accuracy", "fluency", "prosodic", "total"]


def pcc4(m: dict) -> float:
    return float(np.mean([m[f"pcc_{f}"] for f in FIELDS4]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="facebook/wav2vec2-base")
    ap.add_argument("--epochs", type=int, default=8)
    ap.add_argument("--batch-size", type=int, default=8)
    ap.add_argument("--grad-accum", type=int, default=2)
    ap.add_argument("--lr", type=float, default=3e-5)
    ap.add_argument("--warmup-ratio", type=float, default=0.1)
    ap.add_argument("--weight-decay", type=float, default=0.005)
    ap.add_argument("--num-workers", type=int, default=2)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--unfreeze-extractor", action="store_true")
    ap.add_argument("--val-frac", type=float, default=0.1)
    args = ap.parse_args()

    name = f"{'E2full' if args.unfreeze_extractor else 'E3frozen'}_lr{args.lr:g}_bs{args.batch_size}_seed{args.seed}"
    out_dir = tp.BASE_DIR / "checkpoints_heldout" / name
    out_dir.mkdir(parents=True, exist_ok=True)
    logs = tp.BASE_DIR / "logs"
    result_path = logs / f"heldout_{name}.json"

    torch.manual_seed(args.seed)
    np.random.seed(args.seed)
    device = torch.device("cuda")
    amp = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    print(f"[cấu hình] {json.dumps(vars(args))} · {name} · amp={amp}", flush=True)

    ds = load_dataset("mispeech/speechocean762")
    speakers = sorted(set(ds["train"]["speaker"]))
    rng = np.random.RandomState(0)
    n_val = max(1, int(round(len(speakers) * args.val_frac)))
    val_spk = set(rng.choice(speakers, size=n_val, replace=False).tolist())
    spk_col = ds["train"]["speaker"]
    tr_idx = [i for i, s in enumerate(spk_col) if s not in val_spk]
    va_idx = [i for i, s in enumerate(spk_col) if s in val_spk]
    train_ds = tp.SpeechOceanDataset(ds["train"]); train_ds.indices = tr_idx
    val_ds = tp.SpeechOceanDataset(ds["train"]); val_ds.indices = va_idx
    test_ds = tp.SpeechOceanDataset(ds["test"])
    print(f"[dữ liệu] train={len(train_ds)} ({len(speakers)-n_val} người) · "
          f"val={len(val_ds)} ({n_val} người) · test={len(test_ds)}", flush=True)

    fe = AutoFeatureExtractor.from_pretrained(args.model)
    collate = tp.Collator(fe)
    mk = lambda d, sh, dl: DataLoader(d, batch_size=args.batch_size, shuffle=sh, collate_fn=collate,
                                      num_workers=args.num_workers, pin_memory=True, drop_last=dl)
    train_loader, val_loader, test_loader = mk(train_ds, True, True), mk(val_ds, False, False), mk(test_ds, False, False)

    model = tp.PronunciationScorer(args.model, freeze_extractor=not args.unfreeze_extractor).to(device)
    n_params = sum(p.numel() for p in model.parameters())
    n_train = sum(p.numel() for p in model.parameters() if p.requires_grad)
    opt = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=args.lr, weight_decay=args.weight_decay)
    steps_per_epoch = math.ceil(len(train_loader) / args.grad_accum)
    total_steps = steps_per_epoch * args.epochs
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=args.lr, total_steps=total_steps,
                                                pct_start=args.warmup_ratio, anneal_strategy="linear")
    scaler = torch.amp.GradScaler("cuda", enabled=(amp == torch.float16))
    crit = nn.MSELoss()

    history, best, best_epoch, step = [], -9.0, 0, 0
    started = time.time()
    for epoch in range(args.epochs):
        model.train(); t0 = time.time(); run = 0.0; seen = 0
        for i, (x, m, y) in enumerate(train_loader):
            x, m, y = x.to(device), m.to(device), y.to(device)
            with torch.autocast("cuda", dtype=amp, enabled=True):
                loss = crit(model(x, m), y) / args.grad_accum
            scaler.scale(loss).backward()
            run += loss.item() * args.grad_accum; seen += 1
            if (i + 1) % args.grad_accum == 0:
                scaler.unscale_(opt)
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                scaler.step(opt); scaler.update(); opt.zero_grad(set_to_none=True)
                if sched.last_epoch < total_steps - 1:
                    sched.step()
                step += 1
        vm = tp.evaluate(model, val_loader, device, amp)
        row = {"epoch": epoch + 1, "train_loss": run / max(seen, 1), "val_loss": vm["val_loss"],
               "val_pcc4": pcc4(vm), "val_pcc_total": vm["pcc_total"], "minutes": (time.time() - t0) / 60}
        history.append(row)
        print(f"[epoch {epoch+1}] train {row['train_loss']:.5f} · val {row['val_loss']:.5f} · "
              f"valPCC4 {row['val_pcc4']:.4f} (total {row['val_pcc_total']:.4f}) · {row['minutes']:.1f} phút", flush=True)
        if row["val_pcc4"] > best:
            best, best_epoch = row["val_pcc4"], epoch + 1
            torch.save(model.state_dict(), out_dir / "best.pt")

    vram = torch.cuda.max_memory_allocated() / 1024**3
    train_minutes = (time.time() - started) / 60
    model.load_state_dict(torch.load(out_dir / "best.pt", map_location=device))
    tm = tp.evaluate(model, test_loader, device, amp)  # tập test: đo đúng một lần
    result = {
        "name": name, "args": vars(args), "n_params": n_params, "n_trainable": n_train,
        "n_train": len(train_ds), "n_val": len(val_ds), "n_test": len(test_ds), "val_speakers": sorted(val_spk),
        "best_epoch": best_epoch, "best_val_pcc4": best, "history": history,
        "train_minutes": train_minutes, "vram_gb": vram,
        "test": {k: float(v) for k, v in tm.items()}, "test_pcc4": pcc4(tm),
    }
    result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[TEST] epoch {best_epoch} · PCC total {tm['pcc_total']:.4f} · PCC4 {pcc4(tm):.4f} · "
          f"MSE total {tm['mse_total']:.3f} · {train_minutes:.1f} phút · VRAM {vram:.1f} GB", flush=True)


if __name__ == "__main__":
    main()
