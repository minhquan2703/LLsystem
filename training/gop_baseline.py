"""
E1: baseline GOP (không huấn luyện thêm mô hình âm học).

Mô hình âm học: facebook/wav2vec2-lv-60-espeak-cv-ft (CTC trên âm vị IPA), dùng nguyên bản.
Chuỗi âm vị tham chiếu lấy từ nhãn ARPAbet có sẵn của speechocean762 (đổi sang IPA bằng bảng ARPA2IPA),
nên không cần espeak.

Với mỗi âm vị: căn chỉnh CTC (forced alignment), rồi tính trên đoạn frame của âm vị đó
  LPP = trung bình log hậu nghiệm của âm vị đích
  LPR = trung bình (log hậu nghiệm đích - log hậu nghiệm lớn nhất trong các âm vị không-blank)
Điểm câu:
  (a) GOP thô: trung bình LPR của câu, tính PCC trực tiếp với điểm chuyên gia (không học gì từ nhãn);
  (b) GOP + hồi quy ridge: 6 đặc trưng GOP gộp theo câu, ridge học trên tập train, đo trên tập test.
Tập test chỉ đo một lần (alpha chọn bằng kiểm chứng chéo theo người nói trên tập train).
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path

import numpy as np
import torch
from torchaudio.functional import forced_align, merge_tokens

BASE = Path(__file__).resolve().parent
os.environ.setdefault("HF_HOME", str(BASE / "models" / "hf"))
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("HF_DATASETS_OFFLINE", "1")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS", "1")

from datasets import load_dataset  # noqa: E402
from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor  # noqa: E402

MODEL = "facebook/wav2vec2-lv-60-espeak-cv-ft"
# mỗi âm vị ARPAbet -> danh sách token IPA chấp nhận được; token đầu tiên dùng để căn chỉnh
ARPA2IPA = {
    "AA": ["ɑ", "ɑː"], "AE": ["æ"], "AH": ["ʌ", "ə"], "AO": ["ɔ", "ɔː"], "AW": ["aʊ"], "AY": ["aɪ"],
    "B": ["b"], "CH": ["tʃ"], "D": ["d"], "DH": ["ð"], "EH": ["ɛ"], "ER": ["ɚ", "ɜː", "ɜ"], "EY": ["eɪ"],
    "F": ["f"], "G": ["ɡ"], "HH": ["h"], "IH": ["ɪ"], "IY": ["iː", "i"], "JH": ["dʒ"], "K": ["k"],
    "L": ["l", "ɫ"], "M": ["m"], "N": ["n"], "NG": ["ŋ"], "OW": ["oʊ"], "OY": ["ɔɪ"], "P": ["p"],
    "R": ["ɹ"], "S": ["s"], "SH": ["ʃ"], "T": ["t"], "TH": ["θ"], "UH": ["ʊ"], "UW": ["uː", "u"],
    "V": ["v"], "W": ["w"], "Y": ["j"], "Z": ["z"], "ZH": ["ʒ"],
}
FIELDS = ["accuracy", "fluency", "prosodic", "total"]


def phones_of(row, vocab):
    out = []
    for w in row["words"]:
        for p in w["phones"]:
            base = "".join(c for c in p if c.isalpha()).upper()
            if p.endswith("0") and base == "AH":
                cand = ["ə", "ʌ"]  # AH0 = schwa
            else:
                cand = ARPA2IPA.get(base)
            if not cand:
                continue
            ids = [vocab[c] for c in cand if c in vocab]
            if ids:
                out.append(ids)
    return out


@torch.no_grad()
def utt_features(model, proc, wav, phone_ids, device):
    x = proc(wav, sampling_rate=16000, return_tensors="pt").input_values.to(device)
    lp = torch.log_softmax(model(x).logits.float(), dim=-1)[0]  # (T, V)
    blank = model.config.pad_token_id
    T = lp.shape[0]
    tgt = torch.tensor([[p[0] for p in phone_ids]], dtype=torch.int32, device=device)
    if tgt.shape[1] >= T:
        return None
    ali, _ = forced_align(lp[None], tgt, blank=blank)
    spans = merge_tokens(ali[0], torch.zeros(T), blank=blank)
    if len(spans) != len(phone_ids):
        return None
    nb = lp.clone(); nb[:, blank] = -1e9
    best = nb.max(dim=-1).values  # (T,)
    lpp, lpr = [], []
    for i, sp in enumerate(spans):
        a = sp.start
        b = spans[i + 1].start if i + 1 < len(spans) else min(T, sp.end + 1)
        b = max(b, a + 1)
        tgt_lp = torch.logsumexp(lp[a:b][:, phone_ids[i]], dim=-1)
        lpp.append(tgt_lp.mean().item())
        lpr.append((tgt_lp - best[a:b]).mean().item())
    lpp, lpr = np.array(lpp), np.array(lpr)
    dur = (spans[-1].end - spans[0].start) * 0.02
    return [lpr.mean(), lpp.mean(), lpr.min(), lpr.std(), float((lpr > -1.0).mean()), len(lpr) / max(dur, 0.1)]


def pcc(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    return float(np.corrcoef(a, b)[0, 1]) if a.std() > 1e-8 and b.std() > 1e-8 else 0.0


def ridge_fit(X, Y, alpha):
    mu, sd = X.mean(0), X.std(0) + 1e-8
    Z = np.c_[(X - mu) / sd, np.ones(len(X))]
    I = np.eye(Z.shape[1]); I[-1, -1] = 0
    W = np.linalg.solve(Z.T @ Z + alpha * I, Z.T @ Y)
    return lambda Xn: np.c_[(Xn - mu) / sd, np.ones(len(Xn))] @ W


def main():
    device = torch.device("cuda")
    # không dùng Wav2Vec2Processor vì tokenizer âm vị đòi thư viện phonemizer (cần espeak); chỉ cần feature extractor + vocab
    from huggingface_hub import hf_hub_download
    from transformers import Wav2Vec2FeatureExtractor
    proc = Wav2Vec2FeatureExtractor.from_pretrained(MODEL)
    model = Wav2Vec2ForCTC.from_pretrained(MODEL).to(device).eval()
    vocab = json.load(open(hf_hub_download(MODEL, "vocab.json"), encoding="utf-8"))
    ds = load_dataset("mispeech/speechocean762")
    cache = BASE / "logs" / "gop_features.npz"
    feats = {}
    t0 = time.time()
    for split in ("train", "test"):
        X, Y, S, skipped = [], [], [], 0
        for i, row in enumerate(ds[split]):
            ph = phones_of(row, vocab)
            f = utt_features(model, proc, np.asarray(row["audio"]["array"], dtype=np.float32), ph, device) if len(ph) >= 2 else None
            if f is None:
                skipped += 1
                continue
            X.append(f); Y.append([row[k] for k in FIELDS]); S.append(row["speaker"])
            if (i + 1) % 500 == 0:
                print(f"[{split}] {i+1}/{len(ds[split])} · bỏ qua {skipped} · {time.time()-t0:.0f}s", flush=True)
        feats[split] = (np.array(X), np.array(Y, float), np.array(S), skipped)
        print(f"[{split}] xong: {len(X)} câu, bỏ qua {skipped}", flush=True)
    np.savez(cache, **{f"{s}_{n}": feats[s][j] for s in feats for j, n in enumerate(["X", "Y", "S", "skipped"])})

    Xtr, Ytr, Str, _ = feats["train"]
    Xte, Yte, _, skip_te = feats["test"]
    res = {"model": MODEL, "n_train": len(Xtr), "n_test": len(Xte), "test_skipped": int(skip_te)}
    # (a) GOP thô: đặc trưng 0 = trung bình LPR; đặc trưng 1 = trung bình LPP
    res["raw_mean_LPR"] = {f: pcc(Xte[:, 0], Yte[:, j]) for j, f in enumerate(FIELDS)}
    res["raw_mean_LPP"] = {f: pcc(Xte[:, 1], Yte[:, j]) for j, f in enumerate(FIELDS)}
    # (b) ridge: alpha chọn bằng CV 5 nhóm theo người nói trên tập train
    spk = sorted(set(Str)); rng = np.random.RandomState(0); rng.shuffle(spk)
    folds = [set(spk[i::5]) for i in range(5)]
    best_a, best_s = None, -9
    for a in (0.1, 1, 10, 100, 1000):
        sc = []
        for fo in folds:
            te = np.array([s in fo for s in Str]); tr = ~te
            pr = ridge_fit(Xtr[tr], Ytr[tr], a)(Xtr[te])
            sc.append(np.mean([pcc(pr[:, j], Ytr[te][:, j]) for j in range(4)]))
        if np.mean(sc) > best_s:
            best_a, best_s = a, float(np.mean(sc))
    pred = ridge_fit(Xtr, Ytr, best_a)(Xte)
    res["ridge_alpha"] = best_a
    res["ridge_cv_pcc4"] = best_s
    res["ridge_test"] = {f: pcc(pred[:, j], Yte[:, j]) for j, f in enumerate(FIELDS)}
    res["ridge_test_pcc4"] = float(np.mean(list(res["ridge_test"].values())))
    res["ridge_test_mse"] = {f: float(np.mean((pred[:, j] - Yte[:, j]) ** 2)) for j, f in enumerate(FIELDS)}
    res["raw_mean_LPR_pcc4"] = float(np.mean(list(res["raw_mean_LPR"].values())))
    (BASE / "logs" / "E1_gop.json").write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
