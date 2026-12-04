import base64
import io
import numpy as np
import torch
import torch.nn as nn
from fastapi import FastAPI, File, UploadFile
from PIL import Image, ImageOps
from transformers import AutoModelForSemanticSegmentation, SegformerImageProcessor

MODEL_ID = "mattmdjaga/segformer_b2_clothes"

CLOTHING_LABELS = {
    1: "Hat",
    3: "Sunglasses",
    4: "Upper-clothes",
    5: "Skirt",
    6: "Pants",
    7: "Dress",
    8: "Belt",
    9: "Left-shoe",
    10: "Right-shoe",
    16: "Bag",
    17: "Scarf",
}

app = FastAPI(title="FindYourFashion Segmentation API")
processor = SegformerImageProcessor.from_pretrained(MODEL_ID)
model = AutoModelForSemanticSegmentation.from_pretrained(MODEL_ID)
model.eval()


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/segment")
async def segment_clothing(file: UploadFile = File(...)):
    contents = await file.read()
    orig_img = ImageOps.exif_transpose(Image.open(io.BytesIO(contents))).convert("RGBA")
    rgb_img = orig_img.convert("RGB")

    inputs = processor(images=rgb_img, return_tensors="pt")
    with torch.no_grad():
        outputs = model(**inputs)

    upsampled_logits = nn.functional.interpolate(
        outputs.logits.cpu(),
        size=rgb_img.size[::-1],
        mode="bilinear",
        align_corners=False,
    )
    pred_seg = upsampled_logits.argmax(dim=1)[0].numpy()

    pieces = []
    for class_id, label in CLOTHING_LABELS.items():
        mask = (pred_seg == class_id).astype(np.uint8) * 255
        if np.count_nonzero(mask) < 150:
            continue

        mask_img = Image.fromarray(mask, mode="L")
        bbox = mask_img.getbbox()
        if not bbox:
            continue

        cropped_orig = orig_img.crop(bbox)
        cropped_mask = mask_img.crop(bbox)

        # Composite onto a clean white background with 20px padding
        pad = 20
        canvas = Image.new(
            "RGB",
            (cropped_orig.width + pad * 2, cropped_orig.height + pad * 2),
            (255, 255, 255),
        )
        canvas.paste(cropped_orig.convert("RGB"), (pad, pad), cropped_mask)

        buf = io.BytesIO()
        canvas.save(buf, format="JPEG", quality=92)
        encoded = base64.b64encode(buf.getvalue()).decode("utf-8")
        pieces.append({
            "category": label,
            "image": f"data:image/jpeg;base64,{encoded}",
            "bbox": [
                round(bbox[0] / orig_img.width, 4),
                round(bbox[1] / orig_img.height, 4),
                round(bbox[2] / orig_img.width, 4),
                round(bbox[3] / orig_img.height, 4),
            ],
        })

    return {"pieces": pieces}
