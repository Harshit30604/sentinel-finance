import time
import random
import requests
import pandas as pd
import numpy as np

API_URL = "http://localhost:8000/predict"

def run_simulator():
    print("Loading real dataset for simulation...")
    try:
        df = pd.read_csv('../creditcard.csv')
    except FileNotFoundError:
        print("Error: ../creditcard.csv not found! Simulator cannot run.")
        return

    # Split into normal and fraud
    fraud_df = df[df['Class'] == 1]
    normal_df = df[df['Class'] == 0]
    
    print(f"Loaded {len(normal_df)} normal and {len(fraud_df)} fraud transactions.")
    print("Starting transaction simulator...")
    print(f"Sending real transactions to {API_URL}")

    while True:
        # For a better demo experience, we'll artificially increase the chance of seeing a fraud
        # so the user actually sees anomalies in the dashboard.
        # Let's give it a 3% chance to pick a fraud transaction.
        if random.random() < 0.03 and len(fraud_df) > 0:
            sample = fraud_df.sample(1).iloc[0]
            is_fraud_actual = True
        else:
            sample = normal_df.sample(1).iloc[0]
            is_fraud_actual = False

        txn = {
            **{f"V{i}": float(sample[f"V{i}"]) for i in range(1, 29)},
            "Amount": float(sample["Amount"]),
            "Time": float(sample["Time"])
        }
        
        try:
            response = requests.post(API_URL, json=txn)
            if response.status_code == 200:
                res = response.json()
                # Print result. Add [ACTUAL FRAUD] if it was really fraud in the dataset
                actual_label = "[ACTUAL FRAUD]" if is_fraud_actual else "[NORMAL]"
                print(f"Sent TXN: {res['transaction_id']} | Amount: ${txn['Amount']:.2f} | Risk: {res['risk_level']} | Predicted Fraud: {res['fraud_prediction']} {actual_label}")
            else:
                print(f"Error: {response.status_code} - {response.text}")
        except Exception as e:
            print(f"Connection error: {e}. Is the backend running?")
        
        # Wait 0.5 - 2 seconds before next transaction
        time.sleep(random.uniform(0.5, 2.0))

if __name__ == "__main__":
    run_simulator()
