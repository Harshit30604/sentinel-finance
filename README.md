# Sentinel Finance - Advanced Financial Fraud Detection

Sentinel Finance is an enterprise-grade, real-time financial fraud detection pipeline. It is a full-stack web application designed to process massive financial datasets, utilizing a hybrid Artificial Intelligence approach to detect both known fraud patterns and novel zero-day anomalies.

## Features
- **Hybrid AI Architecture**: Utilizes **XGBoost** (supervised learning) to detect historical fraud patterns and **Isolation Forest** (unsupervised learning) to flag novel anomalies.
- **Explainable AI (XAI)**: Extracts and displays the top mathematical features contributing to a fraud flag, providing transparency to human analysts.
- **Human-in-the-Loop Review Queue**: Analysts can manually approve or block flagged transactions through an interactive UI.
- **Dynamic Dataset Cleansing**: Blocked transactions are mathematically dropped from the dataset in server memory, allowing users to download a scrubbed CSV instantly.
- **Generative AI Integration**: Integrates the **Google Gemini API** to autonomously generate professional, executive-level risk reports based on batch statistics.

## Tech Stack
- **Backend**: FastAPI (Python), Pandas, NumPy, Scikit-Learn, XGBoost
- **Frontend**: Vanilla JavaScript, HTML5, CSS3, Chart.js
- **Generative AI**: Google Gemini REST API

## Getting Started

### Prerequisites
- Python 3.8+
- Google Gemini API Key

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/Harshit30604/sentinel-finance.git
   cd sentinel-finance
   ```

2. Install backend dependencies:
   ```bash
   cd backend
   pip install -r requirements.txt
   ```

3. Run the application:
   You can start the backend by running the provided batch file:
   ```bash
   ./start_pipeline.bat
   ```
   Or manually run the FastAPI server:
   ```bash
   cd backend
   uvicorn main:app --reload
   ```

4. Open the frontend:
   Simply open `frontend/index.html` in your web browser.

## Usage
1. Upload a financial dataset (CSV format) using the drag-and-drop zone.
2. Enter your Gemini API key to enable executive summaries.
3. Review flagged transactions in the Review Queue.
4. Block malicious transactions and click "Download Cleaned Dataset" to export the scrubbed file.

## Disclaimer
This project was developed as a capstone internship project. It is intended for educational and demonstration purposes.
