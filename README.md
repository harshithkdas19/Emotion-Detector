# 🎭 Real-Time Face Emotion Detector

Detects face emotions in real-time using webcam or uploaded images.

## ✨ Features
- 📷 **Live Webcam** — Real-time emotion detection every 1.5 seconds
- 🖼️ **Image Upload** — Detect emotions from any photo
- 📊 **Live Stats** — Session emotion history chart
- 👤 **Multi-face** — Detects multiple faces at once
- 🎂 **Age & Gender** — Estimates age and gender too

## 🚀 Setup

### Backend
```bash
cd backend
python -m venv venv
venv\Scripts\activate        # Windows
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

⚠️ First run downloads DeepFace models (~500MB). Be patient!

### Frontend
```bash
cd frontend
npm install
npm run dev                  # Runs on http://localhost:5176
```

## 🛠️ Tech Stack
- **Frontend**: React + Vite
- **Backend**: FastAPI
- **CV**: OpenCV + DeepFace
- **Emotions**: happy, sad, angry, surprise, fear, disgust, neutral
