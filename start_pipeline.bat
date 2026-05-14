@echo off
echo ===================================================
echo Sentinel Finance - Real-Time Fraud Detection Pipeline
echo ===================================================
echo.

cd backend

echo [1/4] Installing dependencies...
pip install -r requirements.txt

echo.
echo [2/4] Generating machine learning models...
python create_models.py

echo.
echo [3/4] Starting FastAPI Backend Server...
start "Sentinel Finance - Backend API" cmd /c "python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload"

echo ===================================================
echo Server started! 
echo Opening the Frontend Dashboard...
echo ===================================================

cd ../frontend
start index.html

echo.
echo Press any key to exit this launcher (services will keep running in their own windows).
pause > nul
