"""
Định nghĩa kiến trúc model chấm phát âm.

File này CỐ TÌNH tách riêng và không phụ thuộc gì ngoài torch + transformers:
cả script train lẫn prosody-service đều import nó. Nạp trọng số đòi hỏi kiến trúc
phải giống hệt lúc train — để hai nơi định nghĩa hai bản là nguồn lỗi kinh điển.

Khi đóng gói model, file này được copy kèm theo trọng số.
"""
from __future__ import annotations

import torch
import torch.nn as nn
from transformers import AutoModel

#5 điểm mức câu mà chuyên gia speechocean762 chấm, tất cả thang 0-10
SCORE_FIELDS = ["accuracy", "completeness", "fluency", "prosodic", "total"]
SAMPLE_RATE = 16_000
#cắt còn 12s: speechocean762 hầu hết dưới 10s; cắt để VRAM không phụ thuộc câu dài nhất
MAX_SECONDS = 12.0


class PronunciationScorer(nn.Module):
    """wav2vec2 encoder + mean-pooling có mask + đầu hồi quy 5 chiều."""

    def __init__(self, model_name: str = "facebook/wav2vec2-base",
                 freeze_extractor: bool = True, dropout: float = 0.1):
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
            #mask theo độ dài THẬT sau khi CNN hạ tần số, nếu không phần pad kéo lệch trung bình
            frame_mask = self.encoder._get_feature_vector_attention_mask(
                out.shape[1], attention_mask
            ).unsqueeze(-1)
            pooled = (out * frame_mask).sum(1) / frame_mask.sum(1).clamp(min=1)
        else:
            pooled = out.mean(1)
        #sigmoid ép đầu ra vào 0-1 đúng miền nhãn — model không phí sức học chặn biên
        return torch.sigmoid(self.head(pooled))


@torch.no_grad()
def score_waveform(model, feature_extractor, waveform, device="cpu") -> dict:
    """Chấm 1 đoạn ghi âm -> dict 5 điểm thang 0-10.

    waveform: mảng 1 chiều float32, đã resample về 16kHz mono.
    """
    max_len = int(MAX_SECONDS * SAMPLE_RATE)
    if len(waveform) > max_len:
        waveform = waveform[:max_len]

    encoded = feature_extractor(
        [waveform], sampling_rate=SAMPLE_RATE, return_tensors="pt",
        padding=True, return_attention_mask=True,
    )
    out = model(
        encoded.input_values.to(device),
        encoded.attention_mask.to(device),
    )[0]
    #model trả 0-1, nhân 10 để về đúng thang chuyên gia
    return {field: round(float(value) * 10, 2) for field, value in zip(SCORE_FIELDS, out)}
