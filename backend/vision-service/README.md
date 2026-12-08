# Roadwise pothole detector

This local Python service runs a YOLOv8 pothole detector and exposes the image endpoint consumed by the Spring Boot API. On first start it downloads the model weights from Hugging Face into the user's model cache. The selected model is MIT-licensed and detects one class: pothole.

## Run on Linux or macOS

Use Python 3.10–3.12. From this directory:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8001
```

The first start requires internet access to download the approximately 22.5 MB weights file. Wait for the model to load, then check `http://127.0.0.1:8001/health` for `{"ready":true,...}`. Keep this service running alongside Spring Boot.

The `/detect` endpoint accepts the raw image bytes with the image MIME type as `Content-Type`. It responds with detection state, highest confidence, detection count, and bounding boxes in pixel coordinates. Severity is `UNASSESSED` when a pothole is found because image detections alone do not measure physical depth or establish repair severity.

Set `POTHOLE_CONFIDENCE` to adjust the detector threshold (default `0.28`); lower values can find more candidates and may increase false positives. This model is a starting point, not a safety-certified road inspection system. Evaluate it on representative local road photos before relying on its results.

Model: [Harisanth/Pothole-Finetuned-YOLOv8](https://huggingface.co/Harisanth/Pothole-Finetuned-YOLOv8), MIT license.
