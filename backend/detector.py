"""
Emotion Detector — uses DeepFace to detect faces and emotions.
"""

import cv2
import numpy as np
import base64
from PIL import Image
import io


EMOTION_CONFIG = {
    "happy":     {"emoji": "😊", "color": "#FFD700", "label": "Happy"},
    "sad":       {"emoji": "😢", "color": "#6495ED", "label": "Sad"},
    "angry":     {"emoji": "😠", "color": "#FF4500", "label": "Angry"},
    "surprise":  {"emoji": "😲", "color": "#FF69B4", "label": "Surprised"},
    "fear":      {"emoji": "😨", "color": "#9370DB", "label": "Fearful"},
    "disgust":   {"emoji": "🤢", "color": "#32CD32", "label": "Disgusted"},
    "neutral":   {"emoji": "😐", "color": "#A9A9A9", "label": "Neutral"},
}


def decode_image(image_data: str) -> np.ndarray:
    """Decode base64 image to numpy array."""
    if "," in image_data:
        image_data = image_data.split(",")[1]
    image_bytes = base64.b64decode(image_data)
    image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    return np.array(image)


def analyze_emotion(image_data: str) -> dict:
    """
    Analyze emotions in an image.
    Returns list of detected faces with emotions.
    """
    from deepface import DeepFace

    img_array = decode_image(image_data)

    try:
        results = DeepFace.analyze(
            img_path=img_array,
            actions=["emotion"],        # ← remove age & gender, only emotion
            enforce_detection=False,    # ← don't throw error if no face
            detector_backend="opencv",
            silent=True,
    )
    except Exception as e:
        if "Face could not be detected" in str(e) or "No face" in str(e).lower():
            return {"faces": [], "message": "No face detected. Please ensure your face is clearly visible."}
        raise e

    if not isinstance(results, list):
        results = [results]

    faces = []
    for r in results:
        dominant = r.get("dominant_emotion", "neutral").lower()
        emotions = r.get("emotion", {})
        age = r.get("age", "?")
        gender = r.get("dominant_gender", r.get("gender", "?"))
        if isinstance(gender, dict):
            gender = max(gender, key=gender.get)
        region = r.get("region", {})

        config = EMOTION_CONFIG.get(dominant, EMOTION_CONFIG["neutral"])

        # Sort emotions by confidence
        sorted_emotions = sorted(
            [{"name": k, "score": round(v, 1), **EMOTION_CONFIG.get(k, EMOTION_CONFIG["neutral"])}
             for k, v in emotions.items()],
            key=lambda x: x["score"], reverse=True
        )

        faces.append({
            "dominant_emotion": dominant,
            "emoji": config["emoji"],
            "color": config["color"],
            "label": config["label"],
            "emotions": sorted_emotions,
            "age": age,
            "gender": gender,
            "region": region,
        })

    return {"faces": faces, "message": f"Detected {len(faces)} face(s)"}
