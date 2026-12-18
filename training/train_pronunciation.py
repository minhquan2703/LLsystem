"""
Fine-tune wav2vec2 để chấm điểm phát âm trên speechocean762.

Bài toán: hồi quy (regression) 5 điểm mức câu — accuracy, completeness, fluency,
prosodic, total (thang 0-10 của chuyên gia) — từ sóng âm thô.

Vì sao hồi quy mức câu chứ không phải GOP mức âm vị: mức câu cho ra đúng thứ báo cáo
cần (loss curve, PCC/MSE so sánh trước–sau, quét siêu tham số kiểu Lab 5) mà vẫn train
gọn trên 12GB VRAM. GOP mức âm vị làm sau, dựa trên chính encoder đã fine-tune ở đây.

Chạy:
    python train_pronunciation.py --epochs 8 --batch-size 4 --lr 3e-5
    python train_pronunciation.py --resume checkpoints/lr3e-05_bs4/last.pt
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
import signal
import sys
import time
from dataclasses import dataclass, asdict
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset

#console Windows mặc định cp1252, không in được tiếng Việt có dấu -> ép UTF-8 trước mọi print
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
os.environ.setdefault("HF_HOME", str(BASE_DIR / "models" / "hf"))
#Windows không cho tạo symlink nếu chưa bật Developer Mode (WinError 1314) — buộc HF copy file thật.
#Tốn thêm dung lượng nhưng đổi lại không phụ thuộc quyền hệ thống.
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS", "1")

from datasets import load_dataset  # noqa: E402  (phải đặt sau HF_HOME)
from transformers import AutoFeatureExtractor, AutoModel  # noqa: E402

#5 điểm mức câu mà chuyên gia chấm, tất cả thang 0-10
SCORE_FIELDS = ["accuracy", "completeness", "fluency", "prosodic", "total"]
SAMPLE_RATE = 16_000
#cắt còn 12s: speechocean762 hầu hết dưới 10s, cắt để VRAM không phụ thuộc câu dài nhất trong batch
MAX_SECONDS = 12.0


# --------------------------------------------------------------------------------------
# Dữ liệu
# --------------------------------------------------------------------------------------

class SpeechOceanDataset(Dataset):
    """Bọc split của speechocean762, trả (sóng âm, vector 5 điểm đã chuẩn hóa về 0-1)."""

    def __init__(self, split_data, max_samples: int | None = None):
        self.data = split_data
        self.max_len = int(MAX_SECONDS * SAMPLE_RATE)
        self.indices = list(range(len(split_data)))
        if max_samples:
            self.indices = self.indices[:max_samples]

    def __len__(self) -> int:
        return len(self.indices)

    def __getitem__(self, i: int):
        row = self.data[self.indices[i]]
        audio = row["audio"]["array"]
        if len(audio) > self.max_len:
            audio = audio[: self.max_len]
        #chia 10 để đưa về 0-1: giữ 5 đầu ra cùng thang, loss không bị điểm lớn lấn át
        scores = np.array([float(row[f]) / 10.0 for f in SCORE_FIELDS], dtype=np.float32)
        return torch.from_numpy(np.asarray(audio, dtype=np.float32)), torch.from_numpy(scores)


class Collator:
    """Pad theo batch (không pad theo câu dài nhất toàn tập) + trả attention mask.

    Viết thành class chứ KHÔNG phải closure: Windows dùng spawn cho DataLoader worker,
    collate_fn phải pickle được — closure lồng trong hàm thì không, và job sẽ chết ngay
    khi num_workers > 0.
    """

    def __init__(self, feature_extractor):
        self.feature_extractor = feature_extractor

    def __call__(self, batch):
        waves = [item[0].numpy() for item in batch]
        scores = torch.stack([item[1] for item in batch])
        encoded = self.feature_extractor(
            waves,
            sampling_rate=SAMPLE_RATE,
            return_tensors="pt",
            padding=True,
            return_attention_mask=True,
        )
        return encoded.input_values, encoded.attention_mask, scores


# --------------------------------------------------------------------------------------
# Mô hình
# --------------------------------------------------------------------------------------

class PronunciationScorer(nn.Module):
    """wav2vec2 encoder + mean-pooling + đầu hồi quy 5 chiều."""

    def __init__(self, model_name: str, freeze_extractor: bool = True, dropout: float = 0.1):
        super().__init__()
        self.encoder = AutoModel.from_pretrained(model_name)
        if freeze_extractor:
            #đóng băng CNN trích đặc trưng: chuẩn của fine-tune wav2vec2, đỡ ~15% VRAM
            #và tránh phá hỏng đặc trưng tầng thấp khi dữ liệu chỉ 2.5k câu
            self.encoder.feature_extractor._freeze_parameters()
        hidden = self.encoder.config.hidden_size
        self.head = nn.Sequential(
            nn.Dropout(dropout),
            nn.Linear(hidden, 256),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(256, len(SCORE_FIELDS)),
        )

    def forward(self, input_values, attention_mask=None):
        out = self.encoder(input_values, attention_mask=attention_mask).last_hidden_state
        if attention_mask is not None:
            #mask theo độ dài THẬT sau khi CNN hạ tần số, nếu không phần pad sẽ kéo lệch trung bình
            frame_mask = self.encoder._get_feature_vector_attention_mask(
                out.shape[1], attention_mask
            ).unsqueeze(-1)
            pooled = (out * frame_mask).sum(1) / frame_mask.sum(1).clamp(min=1)
        else:
            pooled = out.mean(1)
        #sigmoid ép đầu ra vào 0-1 đúng miền nhãn — model không phí sức học chặn biên
        return torch.sigmoid(self.head(pooled))


# --------------------------------------------------------------------------------------
# Đo lường
# --------------------------------------------------------------------------------------

def pearson(pred: np.ndarray, target: np.ndarray) -> float:
    """PCC — chỉ số chuẩn của speechocean762, quan trọng hơn MSE vì đo tương quan xếp hạng."""
    if pred.std() < 1e-8 or target.std() < 1e-8:
        return 0.0
    return float(np.corrcoef(pred, target)[0, 1])


@torch.no_grad()
def evaluate(model, loader, device, amp_dtype) -> dict:
    model.eval()
    preds, targets, losses = [], [], []
    criterion = nn.MSELoss()
    for input_values, attention_mask, scores in loader:
        input_values = input_values.to(device, non_blocking=True)
        attention_mask = attention_mask.to(device, non_blocking=True)
        scores = scores.to(device, non_blocking=True)
        with torch.autocast("cuda", dtype=amp_dtype, enabled=amp_dtype is not None):
            out = model(input_values, attention_mask)
            losses.append(criterion(out, scores).item())
        preds.append(out.float().cpu().numpy())
        targets.append(scores.float().cpu().numpy())

    preds = np.concatenate(preds)
    targets = np.concatenate(targets)
    #nhân lại 10 để báo cáo trên đúng thang gốc của chuyên gia
    metrics = {"val_loss": float(np.mean(losses))}
    for i, field in enumerate(SCORE_FIELDS):
        metrics[f"pcc_{field}"] = pearson(preds[:, i], targets[:, i])
        metrics[f"mse_{field}"] = float(np.mean((preds[:, i] * 10 - targets[:, i] * 10) ** 2))
    metrics["pcc_mean"] = float(np.mean([metrics[f"pcc_{f}"] for f in SCORE_FIELDS]))
    return metrics


# --------------------------------------------------------------------------------------
# Vòng huấn luyện
# --------------------------------------------------------------------------------------

@dataclass
class TrainState:
    epoch: int = 0
    global_step: int = 0
    best_pcc: float = -1.0


def log_row(csv_path: Path, row: dict):
    exists = csv_path.exists()
    with csv_path.open("a", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(row.keys()))
        if not exists:
            writer.writeheader()
        writer.writerow(row)


def write_status(status_path: Path, payload: dict):
    """Ghi trạng thái ra JSON cho theo_doi.bat đọc — ghi tạm rồi đổi tên để không đọc trúng file dở."""
    tmp = status_path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(status_path)


class Tee:
    """In ra màn hình VÀ ghi vào file cùng lúc — làm trong Python thay vì pipe trong .bat
    (pipe lồng quote trong batch rất dễ vỡ, và mất luôn log khi vỡ)."""

    def __init__(self, path: Path):
        self.terminal = sys.stdout
        self.file = path.open("a", encoding="utf-8", buffering=1)

    def write(self, message: str):
        self.terminal.write(message)
        self.file.write(message)

    def flush(self):
        self.terminal.flush()
        self.file.flush()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="facebook/wav2vec2-base")
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument("--grad-accum", type=int, default=2)
    parser.add_argument("--lr", type=float, default=3e-5)
    parser.add_argument("--warmup-ratio", type=float, default=0.1)
    parser.add_argument("--weight-decay", type=float, default=0.005)
    parser.add_argument("--num-workers", type=int, default=2)
    parser.add_argument("--max-train", type=int, default=None, help="giới hạn số mẫu train để chạy thử nhanh")
    parser.add_argument("--max-val", type=int, default=None, help="giới hạn số mẫu test để chạy thử nhanh")
    parser.add_argument("--resume", type=str, default=None)
    parser.add_argument("--run-name", type=str, default=None)
    parser.add_argument("--log-file", type=str, default=None)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    if args.log_file:
        log_path = Path(args.log_file)
        log_path.parent.mkdir(parents=True, exist_ok=True)
        sys.stdout = Tee(log_path)

    torch.manual_seed(args.seed)
    np.random.seed(args.seed)

    run_name = args.run_name or f"lr{args.lr:g}_bs{args.batch_size}"
    ckpt_dir = BASE_DIR / "checkpoints" / run_name
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    logs_dir = BASE_DIR / "logs"
    logs_dir.mkdir(exist_ok=True)
    metrics_csv = logs_dir / f"{run_name}_metrics.csv"
    status_path = logs_dir / "status.json"

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    if device.type != "cuda":
        print("!! Không thấy GPU — train trên CPU sẽ rất chậm. Kiểm tra torch CUDA build.")
    #bf16 ổn định hơn fp16 (không cần GradScaler), nhưng Ampere/RTX 3060 mới có
    amp_dtype = None
    if device.type == "cuda":
        amp_dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16

    print(f"[cấu hình] {json.dumps(vars(args), ensure_ascii=False)}")
    print(f"[thiết bị] {device} · amp={amp_dtype}")

    print("[dữ liệu] nạp speechocean762 ...")
    ds = load_dataset("mispeech/speechocean762")
    train_ds = SpeechOceanDataset(ds["train"], args.max_train)
    val_ds = SpeechOceanDataset(ds["test"], args.max_val)
    print(f"[dữ liệu] train={len(train_ds)} · test={len(val_ds)}")

    feature_extractor = AutoFeatureExtractor.from_pretrained(args.model)
    collate = Collator(feature_extractor)
    train_loader = DataLoader(
        train_ds, batch_size=args.batch_size, shuffle=True, collate_fn=collate,
        num_workers=args.num_workers, pin_memory=True, drop_last=True,
    )
    val_loader = DataLoader(
        val_ds, batch_size=args.batch_size, shuffle=False, collate_fn=collate,
        num_workers=args.num_workers, pin_memory=True,
    )

    model = PronunciationScorer(args.model).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=args.weight_decay)
    steps_per_epoch = math.ceil(len(train_loader) / args.grad_accum)
    total_steps = steps_per_epoch * args.epochs
    scheduler = torch.optim.lr_scheduler.OneCycleLR(
        optimizer, max_lr=args.lr, total_steps=total_steps,
        pct_start=args.warmup_ratio, anneal_strategy="linear",
    )
    scaler = torch.amp.GradScaler("cuda", enabled=(amp_dtype == torch.float16))
    criterion = nn.MSELoss()
    state = TrainState()

    if args.resume and Path(args.resume).exists():
        print(f"[khôi phục] {args.resume}")
        ckpt = torch.load(args.resume, map_location=device)
        model.load_state_dict(ckpt["model"])
        optimizer.load_state_dict(ckpt["optimizer"])
        scheduler.load_state_dict(ckpt["scheduler"])
        state = TrainState(**ckpt["state"])
        print(f"[khôi phục] tiếp tục từ epoch {state.epoch}")

    #Ctrl+C giữa chừng vẫn lưu checkpoint thay vì mất sạch
    interrupted = {"flag": False}

    def handle_sigint(signum, frame):
        print("\n[dừng] nhận tín hiệu dừng — lưu checkpoint rồi thoát ...")
        interrupted["flag"] = True

    signal.signal(signal.SIGINT, handle_sigint)

    def save(path: Path, extra: dict | None = None):
        torch.save({
            "model": model.state_dict(),
            "optimizer": optimizer.state_dict(),
            "scheduler": scheduler.state_dict(),
            "state": asdict(state),
            "args": vars(args),
            **(extra or {}),
        }, path)

    started = time.time()
    print(f"[bắt đầu] {args.epochs} epoch · {steps_per_epoch} bước/epoch · tổng {total_steps} bước")

    for epoch in range(state.epoch, args.epochs):
        model.train()
        epoch_started = time.time()
        running = 0.0
        seen = 0

        for i, (input_values, attention_mask, scores) in enumerate(train_loader):
            input_values = input_values.to(device, non_blocking=True)
            attention_mask = attention_mask.to(device, non_blocking=True)
            scores = scores.to(device, non_blocking=True)

            with torch.autocast("cuda", dtype=amp_dtype, enabled=amp_dtype is not None):
                out = model(input_values, attention_mask)
                loss = criterion(out, scores) / args.grad_accum

            scaler.scale(loss).backward()
            running += loss.item() * args.grad_accum
            seen += 1

            if (i + 1) % args.grad_accum == 0:
                scaler.unscale_(optimizer)
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                scaler.step(optimizer)
                scaler.update()
                optimizer.zero_grad(set_to_none=True)
                if scheduler.last_epoch < total_steps - 1:
                    scheduler.step()
                state.global_step += 1

                if state.global_step % 10 == 0:
                    elapsed = time.time() - started
                    done_frac = state.global_step / total_steps
                    eta = elapsed / done_frac - elapsed if done_frac > 0 else 0
                    vram = torch.cuda.max_memory_allocated() / 1024**3 if device.type == "cuda" else 0
                    avg_loss = running / max(seen, 1)
                    print(
                        f"  epoch {epoch+1}/{args.epochs} · bước {state.global_step}/{total_steps} "
                        f"· loss {avg_loss:.5f} · lr {scheduler.get_last_lr()[0]:.2e} "
                        f"· VRAM {vram:.1f}GB · ETA {eta/60:.0f}p",
                        flush=True,
                    )
                    write_status(status_path, {
                        "run_name": run_name,
                        "phase": "train",
                        "epoch": epoch + 1,
                        "epochs": args.epochs,
                        "step": state.global_step,
                        "total_steps": total_steps,
                        "percent": round(done_frac * 100, 1),
                        "train_loss": round(avg_loss, 6),
                        "lr": scheduler.get_last_lr()[0],
                        "vram_gb": round(vram, 2),
                        "elapsed_min": round(elapsed / 60, 1),
                        "eta_min": round(eta / 60, 1),
                        "best_pcc": round(state.best_pcc, 4),
                        "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
                    })

            if interrupted["flag"]:
                break

        train_loss = running / max(seen, 1)
        print(f"[epoch {epoch+1}] đánh giá trên tập test ...", flush=True)
        write_status(status_path, {
            "run_name": run_name, "phase": "eval", "epoch": epoch + 1, "epochs": args.epochs,
            "step": state.global_step, "total_steps": total_steps,
            "percent": round(state.global_step / total_steps * 100, 1),
            "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
        })
        metrics = evaluate(model, val_loader, device, amp_dtype)
        state.epoch = epoch + 1

        row = {
            "epoch": state.epoch,
            "train_loss": round(train_loss, 6),
            "val_loss": round(metrics["val_loss"], 6),
            "pcc_mean": round(metrics["pcc_mean"], 4),
            **{k: round(v, 4) for k, v in metrics.items() if k.startswith(("pcc_", "mse_"))},
            "lr": args.lr,
            "batch_size": args.batch_size,
            "minutes": round((time.time() - epoch_started) / 60, 1),
        }
        log_row(metrics_csv, row)
        print(
            f"[epoch {state.epoch}] train {train_loss:.5f} · val {metrics['val_loss']:.5f} "
            f"· PCC {metrics['pcc_mean']:.4f} (total {metrics['pcc_total']:.4f}) "
            f"· {row['minutes']:.1f} phút",
            flush=True,
        )

        save(ckpt_dir / "last.pt")
        if metrics["pcc_mean"] > state.best_pcc:
            state.best_pcc = metrics["pcc_mean"]
            save(ckpt_dir / "best.pt", {"metrics": metrics})
            print(f"[epoch {state.epoch}] ✓ tốt nhất tới giờ — đã lưu best.pt", flush=True)

        write_status(status_path, {
            "run_name": run_name, "phase": "epoch_done", "epoch": state.epoch, "epochs": args.epochs,
            "step": state.global_step, "total_steps": total_steps,
            "percent": round(state.global_step / total_steps * 100, 1),
            "train_loss": round(train_loss, 6), "val_loss": round(metrics["val_loss"], 6),
            "pcc_mean": round(metrics["pcc_mean"], 4), "best_pcc": round(state.best_pcc, 4),
            "elapsed_min": round((time.time() - started) / 60, 1),
            "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
        })

        if interrupted["flag"]:
            print("[dừng] đã lưu checkpoint. Chạy lại với --resume để tiếp tục.")
            sys.exit(0)

    total_min = (time.time() - started) / 60
    print(f"\n[xong] {args.epochs} epoch trong {total_min:.1f} phút · PCC tốt nhất {state.best_pcc:.4f}")
    print(f"[xong] checkpoint: {ckpt_dir}")
    print(f"[xong] số liệu:   {metrics_csv}")
    write_status(status_path, {
        "run_name": run_name, "phase": "done", "epoch": state.epoch, "epochs": args.epochs,
        "step": state.global_step, "total_steps": total_steps, "percent": 100.0,
        "best_pcc": round(state.best_pcc, 4), "elapsed_min": round(total_min, 1),
        "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
    })


if __name__ == "__main__":
    main()
