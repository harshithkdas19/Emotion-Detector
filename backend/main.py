"""
FastAPI server for Emotion Detector.
"""

import base64
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from detector import analyze_emotion

app = FastAPI(
    title="Emotion Detector API",
    description="Real-time face emotion detection using DeepFace",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ImageRequest(BaseModel):
    image: str  # base64 encoded image


@app.get("/")
def root():
    return {"message": "Emotion Detector API 🎭", "docs": "/docs"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/detect")
def detect_endpoint(req: ImageRequest):
    """Detect emotions from base64 image."""
    try:
        result = analyze_emotion(req.image)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/detect/upload")
async def detect_upload(file: UploadFile = File(...)):
    """Detect emotions from uploaded image file."""
    try:
        contents = await file.read()
        b64 = base64.b64encode(contents).decode("utf-8")
        result = analyze_emotion(b64)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
