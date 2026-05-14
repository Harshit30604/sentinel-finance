import joblib
import pandas as pd
import numpy as np
from sklearn.ensemble import RandomForestClassifier, IsolationForest, HistGradientBoostingClassifier
from sklearn.preprocessing import StandardScaler
import os

def create_models():
    print("Loading real dataset (creditcard.csv)...")
    try:
        df = pd.read_csv('../creditcard.csv')
    except FileNotFoundError:
        print("Error: ../creditcard.csv not found! Please ensure it is in the root directory.")
        return

    # Extract features in the correct order expected by the API: V1-V28, Amount, Time
    feature_cols = [f"V{i}" for i in range(1, 29)] + ["Amount", "Time"]
    
    print("Preprocessing data...")
    X = df[feature_cols].copy()
    y = df['Class'].values
    
    # Fit scaler on Amount and Time
    scaler = StandardScaler()
    scaler.fit(X[['Amount', 'Time']])
    
    # Transform X to match how API will feed data to the model
    X_scaled = X.copy()
    X_scaled[['Amount', 'Time']] = scaler.transform(X[['Amount', 'Time']])

    # To speed up training locally while keeping accuracy, let's use the fast HistGradientBoostingClassifier
    # and a subset for IsolationForest.
    print("Training XGBoost (HistGradientBoosting) model...")
    xgb_model = HistGradientBoostingClassifier(random_state=42)
    xgb_model.fit(X_scaled, y)

    print("Training Random Forest model (Subset for speed)...")
    # Training RF on a smaller subset so it doesn't take forever locally
    subset_idx = np.random.choice(len(X_scaled), 50000, replace=False)
    rf_model = RandomForestClassifier(n_estimators=20, max_depth=10, random_state=42, n_jobs=-1)
    rf_model.fit(X_scaled.iloc[subset_idx], y[subset_idx])

    print("Training Isolation Forest model (Subset for speed)...")
    iso_forest = IsolationForest(contamination=0.005, random_state=42, n_jobs=-1)
    # Fit on mostly normal data subset
    iso_forest.fit(X_scaled.iloc[subset_idx])

    feature_names = feature_cols

    os.makedirs('fraud_detection_models', exist_ok=True)
    print("Saving models...")
    joblib.dump(xgb_model, 'fraud_detection_models/xgboost_fraud_model.pkl')
    joblib.dump(rf_model, 'fraud_detection_models/random_forest_model.pkl')
    joblib.dump(iso_forest, 'fraud_detection_models/isolation_forest_model.pkl')
    joblib.dump(scaler, 'fraud_detection_models/scaler.pkl')
    joblib.dump(feature_names, 'fraud_detection_models/feature_names.pkl')

    print("Models created and saved successfully in fraud_detection_models directory.")

if __name__ == "__main__":
    create_models()
