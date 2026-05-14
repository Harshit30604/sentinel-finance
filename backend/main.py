from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from pydantic import BaseModel
import joblib
import numpy as np
import os
import pandas as pd
import io
import uuid
import tempfile
from typing import List

# Initialize FastAPI app
app = FastAPI(
    title="Sentinel Finance - Dataset Scanner API",
    description="Batch fraud detection service for financial datasets",
    version="1.0.0"
)

# Enable CORS for the frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load models on startup
models_dir = 'fraud_detection_models'

try:
    xgb_model = joblib.load(f'{models_dir}/xgboost_fraud_model.pkl')
    rf_model = joblib.load(f'{models_dir}/random_forest_model.pkl')
    iso_forest = joblib.load(f'{models_dir}/isolation_forest_model.pkl')
    scaler = joblib.load(f'{models_dir}/scaler.pkl')
    feature_names = joblib.load(f'{models_dir}/feature_names.pkl')
    print("Credit Card models loaded!")
except Exception as e:
    print(f"Warning: Error loading credit card models: {e}")
    xgb_model = None
    iso_forest = None
    scaler = None

try:
    paysim_xgb = joblib.load(f'{models_dir}/paysim_xgb.pkl')
    paysim_le = joblib.load(f'{models_dir}/paysim_le.pkl')
    paysim_features = joblib.load(f'{models_dir}/paysim_features.pkl')
    print("Paysim models loaded!")
except Exception as e:
    print(f"Warning: Error loading paysim models: {e}")
    paysim_xgb = None
    paysim_le = None
    paysim_features = None

# Global dictionary to store datasets temporarily in memory
session_datasets = {}

def get_risk_level(fraud_score: float) -> str:
    if fraud_score < 0.3: return "LOW"
    elif fraud_score < 0.6: return "MEDIUM"
    elif fraud_score < 0.85: return "HIGH"
    else: return "CRITICAL"

class HealthResponse(BaseModel):
    status: str
    models_loaded: bool

@app.get("/", response_model=HealthResponse)
async def root():
    return HealthResponse(
        status="healthy",
        models_loaded=(xgb_model is not None)
    )

@app.post("/upload/csv")
async def upload_csv(file: UploadFile = File(...)):
    if xgb_model is None or iso_forest is None or scaler is None:
        raise HTTPException(status_code=503, detail="Models not loaded")
    try:
        contents = await file.read()
        df = pd.read_csv(io.BytesIO(contents))
        
        session_id = str(uuid.uuid4())
        session_datasets[session_id] = df
    except Exception as e:
        raise HTTPException(status_code=400, detail="Invalid CSV file format")
        
    expected_cols_credit = [f"V{i}" for i in range(1, 29)] + ["Amount", "Time"]
    expected_cols_paysim = paysim_features if paysim_features else []
    
    is_credit = all(col in df.columns for col in expected_cols_credit)
    is_paysim = all(col in df.columns for col in expected_cols_paysim)
    
    if not is_credit and not is_paysim:
        raise HTTPException(status_code=400, detail="Dataset format not recognized. Please upload CreditCard or Paysim format.")
        
    try:
        if is_credit:
            X = df[expected_cols_credit].copy()
            X[['Amount', 'Time']] = scaler.transform(X[['Amount', 'Time']])
            
            xgb_preds = xgb_model.predict_proba(X)
            fraud_probs = xgb_preds[:, 1] if len(xgb_preds.shape) > 1 else xgb_preds.ravel()
            fraud_preds = (fraud_probs >= 0.5).astype(int)
            
            anomaly_scores = iso_forest.score_samples(X)
            is_anomaly = iso_forest.predict(X) == -1
            
            flagged_indices = np.where((fraud_preds == 1) | is_anomaly)[0]
            feature_names_arr = np.array(expected_cols_credit)
            
            results = []
            for idx in flagged_indices:
                row_values = X.iloc[idx].values
                top_3_idx = np.argsort(np.abs(row_values))[-3:][::-1]
                results.append({
                    "row_id": int(idx),
                    "amount": float(df.iloc[idx]["Amount"]),
                    "time": float(df.iloc[idx]["Time"]),
                    "fraud_score": float(fraud_probs[idx]),
                    "is_anomaly": bool(is_anomaly[idx]),
                    "risk_level": get_risk_level(float(fraud_probs[idx])),
                    "top_features": feature_names_arr[top_3_idx].tolist()
                })
                
        elif is_paysim:
            X = df[expected_cols_paysim].copy()
            # Handle unseen labels by mapping them to a known label or dropping
            X['type'] = X['type'].map(lambda s: s if s in paysim_le.classes_ else paysim_le.classes_[0])
            X['type'] = paysim_le.transform(X['type'])
            
            xgb_preds = paysim_xgb.predict_proba(X)
            fraud_probs = xgb_preds[:, 1] if len(xgb_preds.shape) > 1 else xgb_preds.ravel()
            fraud_preds = (fraud_probs >= 0.5).astype(int)
            
            flagged_indices = np.where(fraud_preds == 1)[0]
            feature_names_arr = np.array(expected_cols_paysim)
            
            results = []
            for idx in flagged_indices:
                row_values = X.iloc[idx].values
                top_3_idx = np.argsort(np.abs(row_values))[-3:][::-1]
                results.append({
                    "row_id": int(idx),
                    "amount": float(df.iloc[idx]["amount"]),
                    "time": float(df.iloc[idx]["step"]),
                    "fraud_score": float(fraud_probs[idx]),
                    "is_anomaly": False,
                    "risk_level": get_risk_level(float(fraud_probs[idx])),
                    "top_features": feature_names_arr[top_3_idx].tolist()
                })
            
        return {
            "session_id": session_id,
            "total_processed": len(df),
            "total_flagged": len(results),
            "flagged_transactions": results
        }
    except Exception as e:
        print(f"Batch prediction error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Prediction error: {str(e)}")

class CleanRequest(BaseModel):
    session_id: str
    blocked_rows: List[int]

@app.post("/download-clean")
async def download_clean_dataset(req: CleanRequest):
    if req.session_id not in session_datasets:
        raise HTTPException(status_code=404, detail="Session expired or not found. Please upload the file again.")
        
    df = session_datasets[req.session_id]
    
    # Drop the blocked rows from the dataframe
    df_clean = df.drop(index=req.blocked_rows, errors='ignore')
    
    # Save the cleaned dataframe to a temporary file
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".csv")
    df_clean.to_csv(temp_file.name, index=False)
    
    return FileResponse(
        temp_file.name, 
        media_type="text/csv", 
        filename="cleaned_dataset.csv"
    )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
