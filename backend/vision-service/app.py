import io
import logging
import os
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from huggingface_hub import hf_hub_download
from PIL import Image, UnidentifiedImageError
from ultralytics import YOLO

MODEL_REPO = os.getenv("POTHOLE_MODEL_REPO", "Harisanth/Pothole-Finetuned-YOLOv8")
MODEL_FILE = os.getenv("POTHOLE_MODEL_FILE", "best.pt")
CONFIDENCE_THRESHOLD = float(os.getenv("POTHOLE_CONFIDENCE", "0.28"))
IMAGE_SIZE = int(os.getenv("POTHOLE_IMAGE_SIZE", "640"))
model = None
inference_lock = threading.Lock()
logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global model
    weights_path = hf_hub_download(repo_id=MODEL_REPO, filename=MODEL_FILE)
    model = YOLO(weights_path)
    yield
    model = None


app = FastAPI(title="Roadwise pothole detector", lifespan=lifespan)


@app.get("/health")
def health():
    return {"ready": model is not None, "model": MODEL_REPO}


@app.post("/detect")
async def detect(request: Request):
    if model is None:
        raise HTTPException(status_code=503, detail="Pothole model is still loading")

    content_type = request.headers.get("content-type", "")
    if not content_type.startswith("image/"):
        raise HTTPException(status_code=415, detail="Send a JPEG, PNG, or WebP image")

    payload = await request.body()
    logger.info("Pothole inference request: contentType=%s, bytes=%s", content_type, len(payload))
    if not payload:
        raise HTTPException(status_code=400, detail="Image body is empty")
    if len(payload) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image exceeds the 10 MB limit")

    try:
        image = Image.open(io.BytesIO(payload)).convert("RGB")
    except (UnidentifiedImageError, OSError):
        raise HTTPException(status_code=400, detail="Uploaded data is not a readable image")

    try:
        with inference_lock:
            prediction = model.predict(
                source=image,
                conf=CONFIDENCE_THRESHOLD,
                imgsz=IMAGE_SIZE,
                device="cpu",
                verbose=False,
            )[0]
    except Exception as error:
        raise HTTPException(status_code=500, detail="Model inference failed") from error

    boxes = []
    if prediction.boxes is not None:
        for box in prediction.boxes:
            confidence = float(box.conf[0].item())
            x_min, y_min, x_max, y_max = [float(value) for value in box.xyxy[0].tolist()]
            boxes.append({
                "confidence": confidence,
                "xMin": x_min,
                "yMin": y_min,
                "xMax": x_max,
                "yMax": y_max,
            })

    best_confidence = max((box["confidence"] for box in boxes), default=0.0)
    detected = bool(boxes)
    return {
        "detected": detected,
        "confidence": best_confidence,
        "severity": "UNASSESSED" if detected else "NONE",
        "imageWidth": image.width,
        "imageHeight": image.height,
        "detectionCount": len(boxes),
        "boxes": boxes,
        "model": MODEL_REPO,
    }
