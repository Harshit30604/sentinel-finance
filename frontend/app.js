const API_BASE = 'https://harshit30604-sentinel-finance-api.hf.space';
let currentFlaggedTransactions = [];
let pendingReviewCount = 0;
let currentSessionId = null;
let blockedRowIds = [];
let reviewedRowIds = new Set();

// File Upload Logic
const uploadZone = document.getElementById('upload-zone');
const fileInput = document.getElementById('csv-file-input');
const apiKeyInput = document.getElementById('gemini-api-key');

// Load saved API key on startup
const savedKey = localStorage.getItem('gemini_api_key');
if (savedKey) {
    apiKeyInput.value = savedKey;
}

uploadZone.addEventListener('click', () => fileInput.click());

uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadZone.style.borderColor = 'var(--accent-blue)';
    uploadZone.style.background = 'rgba(59, 130, 246, 0.1)';
});

uploadZone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    uploadZone.style.borderColor = 'rgba(59, 130, 246, 0.4)';
    uploadZone.style.background = 'rgba(59, 130, 246, 0.05)';
});

uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.style.borderColor = 'rgba(59, 130, 246, 0.4)';
    uploadZone.style.background = 'rgba(59, 130, 246, 0.05)';
    if (e.dataTransfer.files.length) {
        handleFileUpload(e.dataTransfer.files[0]);
    }
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) {
        handleFileUpload(e.target.files[0]);
    }
});

async function handleFileUpload(file) {
    if (!file.name.endsWith('.csv')) {
        alert('Please upload a valid CSV file.');
        return;
    }

    const formData = new FormData();
    formData.append('file', file);
    
    // Reset state
    currentSessionId = null;
    blockedRowIds = [];
    reviewedRowIds.clear();
    document.getElementById('download-clean-btn').style.display = 'none';
    document.getElementById('sort-queue-select').value = 'original';

    const container = document.getElementById('batch-results-container');
    const list = document.getElementById('batch-flagged-list');
    
    container.style.display = 'block';
    list.innerHTML = `
        <div class="loading-container">
            <div class="spinner"></div>
            <div>Analyzing dataset at warp speed... Please wait.</div>
        </div>
    `;
    document.getElementById('batch-total-rows').innerText = '...';
    document.getElementById('batch-flagged-rows').innerText = '...';

    try {
        const res = await fetch(`${API_BASE}/upload/csv`, {
            method: 'POST',
            body: formData
        });

        if (!res.ok) {
            const errData = await res.json();
            throw new Error(errData.detail || 'Upload failed');
        }

        const data = await res.json();
        
        document.getElementById('batch-total-rows').innerText = data.total_processed.toLocaleString();
        document.getElementById('batch-flagged-rows').innerText = data.total_flagged.toLocaleString();
        
        currentFlaggedTransactions = data.flagged_transactions;
        currentSessionId = data.session_id;

        const apiKey = apiKeyInput.value.trim();
        if (apiKey) {
            // Save the key permanently in the browser so they never have to type it again
            localStorage.setItem('gemini_api_key', apiKey);
        }
        
        const activeKey = apiKey || localStorage.getItem('gemini_api_key');

        if (activeKey && data.total_flagged > 0) {
            generateGenAISummary(activeKey, data);
        } else {
            document.getElementById('ai-summary-box').style.display = 'none';
        }

        pendingReviewCount = data.total_flagged;
        document.getElementById('pending-review-count').innerText = pendingReviewCount;

        if (data.flagged_transactions.length === 0) {
            list.innerHTML = '<div class="empty-state">No frauds or anomalies detected in this dataset!</div>';
            document.getElementById('export-csv-btn').style.display = 'none';
            renderChart([]);
        } else {
            document.getElementById('export-csv-btn').style.display = 'inline-flex';
            renderChart(data.flagged_transactions);
            renderFlaggedList();
        }
    } catch (err) {
        list.innerHTML = `<div class="empty-state" style="color: var(--accent-red)">Error: ${err.message}</div>`;
    }
}

function renderFlaggedList() {
    const list = document.getElementById('batch-flagged-list');
    const sortVal = document.getElementById('sort-queue-select').value;
    
    let sortedTxns = currentFlaggedTransactions.filter(t => !reviewedRowIds.has(t.row_id));
    
    if (sortVal === 'amount-high') {
        sortedTxns.sort((a, b) => b.amount - a.amount);
    } else if (sortVal === 'amount-low') {
        sortedTxns.sort((a, b) => a.amount - b.amount);
    } else if (sortVal === 'risk-high') {
        sortedTxns.sort((a, b) => b.fraud_score - a.fraud_score);
    }

    if (sortedTxns.length === 0) {
        list.innerHTML = '<div class="empty-state">All transactions have been reviewed! Excellent work.</div>';
        return;
    }

    list.innerHTML = sortedTxns.map(txn => {
        const isFraud = txn.fraud_score >= 0.5;
        const isAnomaly = txn.is_anomaly;
        
        let badges = '';
        if (isFraud) badges += `<span class="fraud-badge" style="margin-right: 5px;">FRAUD DETECTED</span>`;
        if (isAnomaly) badges += `<span class="fraud-badge" style="background: rgba(139, 92, 246, 0.2); color: var(--accent-purple);">NOVEL ANOMALY</span>`;

        let explanation = '';
        if (txn.top_features) {
            explanation = `<div style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 8px; background: rgba(255,255,255,0.05); padding: 5px 10px; border-radius: 5px; border-left: 3px solid var(--accent-blue);">
                <i class="fa-solid fa-microchip"></i> <b>AI Explanation:</b> Anomaly driven by unusual values in features: <span style="color: #fff">${txn.top_features.join(', ')}</span>
            </div>`;
        }

        return `
            <div class="txn-item fraud" style="margin-bottom: 0.75rem;">
                <div class="txn-details" style="flex-grow: 1;">
                    <span class="txn-id">Row #${txn.row_id}</span>
                    <span class="txn-time" style="margin-left: 10px;">Time feature: ${txn.time} | Risk: ${txn.risk_level}</span>
                    <div style="margin-top: 4px;">${badges}</div>
                    ${explanation}
                </div>
                <div style="display: flex; flex-direction: column; align-items: flex-end;">
                    <div class="txn-amount" style="color: #ef4444; margin-bottom: 0.5rem;">
                        $${txn.amount.toFixed(2)}
                    </div>
                    <div class="review-actions">
                        <button class="action-btn approve-btn" onclick="reviewTxn(this, ${txn.row_id}, 'approve')"><i class="fa-solid fa-check"></i> Approve</button>
                        <button class="action-btn block-btn" onclick="reviewTxn(this, ${txn.row_id}, 'block')"><i class="fa-solid fa-ban"></i> Block</button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

document.getElementById('sort-queue-select').addEventListener('change', () => {
    if (currentFlaggedTransactions.length > 0) {
        renderFlaggedList();
    }
});

let resultsChartInstance = null;

function renderChart(flaggedTransactions) {
    const ctx = document.getElementById('resultsChart').getContext('2d');
    
    if (resultsChartInstance) {
        resultsChartInstance.destroy();
    }

    if (flaggedTransactions.length === 0) return;

    // Separate data by model to color code
    const fraudData = flaggedTransactions.filter(t => t.fraud_score >= 0.5).map(t => ({ x: t.time, y: t.amount }));
    const anomalyData = flaggedTransactions.filter(t => t.fraud_score < 0.5 && t.is_anomaly).map(t => ({ x: t.time, y: t.amount }));

    resultsChartInstance = new Chart(ctx, {
        type: 'scatter',
        data: {
            datasets: [
                {
                    label: 'Known Fraud (XGBoost)',
                    data: fraudData,
                    backgroundColor: '#ef4444',
                    borderColor: 'rgba(239, 68, 68, 0.5)',
                    pointRadius: 5,
                    pointHoverRadius: 8
                },
                {
                    label: 'Novel Anomaly (Isolation Forest)',
                    data: anomalyData,
                    backgroundColor: '#8b5cf6',
                    borderColor: 'rgba(139, 92, 246, 0.5)',
                    pointRadius: 5,
                    pointHoverRadius: 8
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: { color: '#94a3b8' }
                },
                tooltip: {
                    backgroundColor: 'rgba(11, 15, 25, 0.9)',
                    titleColor: '#fff',
                    bodyColor: '#fff',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 1,
                    callbacks: {
                        label: function(ctx) {
                            return `Time: ${ctx.raw.x}, Amount: $${ctx.raw.y.toFixed(2)}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    title: { display: true, text: 'Time Feature', color: '#94a3b8' },
                    grid: { color: 'rgba(255, 255, 255, 0.05)' },
                    ticks: { color: '#94a3b8' }
                },
                y: {
                    title: { display: true, text: 'Transaction Amount ($)', color: '#94a3b8' },
                    grid: { color: 'rgba(255, 255, 255, 0.05)' },
                    ticks: { color: '#94a3b8' }
                }
            }
        }
    });
}

// Gemini AI Summary Logic
async function generateGenAISummary(apiKey, data) {
    const summaryBox = document.getElementById('ai-summary-box');
    const summaryContent = document.getElementById('ai-summary-content');
    summaryBox.style.display = 'block';
    summaryContent.innerHTML = 'Generating summary... <i class="fa-solid fa-circle-notch fa-spin"></i>';
    
    try {
        const features = data.flagged_transactions.map(t => t.top_features || []).flat();
        const featureCounts = features.reduce((acc, curr) => { acc[curr] = (acc[curr] || 0) + 1; return acc; }, {});
        const topFeatures = Object.keys(featureCounts).sort((a, b) => featureCounts[b] - featureCounts[a]).slice(0, 3).join(', ');
        
        const promptText = `You are a senior fraud analyst. I just ran a batch scan on a financial dataset. Rows processed: ${data.total_processed}. Anomalies found: ${data.total_flagged}. The most common anomalous features were: ${topFeatures}. Write a short, professional, 2-paragraph executive summary of these results, highlighting the potential risk. No pleasantries, just the report.`;

        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: promptText }] }]
            })
        });

        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error?.message || `HTTP error! status: ${response.status}`);
        }
        
        const result = await response.json();
        if (!result.candidates || result.candidates.length === 0) {
            throw new Error("No response generated. The prompt might have triggered safety filters.");
        }
        
        const summaryText = result.candidates[0].content.parts[0].text.replace(/\n/g, '<br>');
        summaryContent.innerHTML = summaryText;
    } catch (err) {
        console.error("Gemini Error:", err);
        summaryContent.innerHTML = `<span style="color: var(--accent-red);">Failed to generate summary: <b>${err.message}</b></span>`;
    }
}

// Review Queue Actions
window.reviewTxn = function(btnElement, rowId, action) {
    const txnItem = btnElement.closest('.txn-item');
    txnItem.style.opacity = '0';
    txnItem.style.transform = 'translateX(20px)';
    
    reviewedRowIds.add(rowId);
    
    if (action === 'block') {
        blockedRowIds.push(rowId);
        document.getElementById('download-clean-btn').style.display = 'inline-flex';
    }
    
    setTimeout(() => {
        txnItem.remove();
        pendingReviewCount = Math.max(0, pendingReviewCount - 1);
        document.getElementById('pending-review-count').innerText = pendingReviewCount;
        
        if (pendingReviewCount === 0) {
            document.getElementById('batch-flagged-list').innerHTML = '<div class="empty-state">All transactions have been reviewed! Excellent work.</div>';
        }
    }, 300);
};

// Download Cleaned Dataset Logic
document.getElementById('download-clean-btn').addEventListener('click', async () => {
    if (!currentSessionId || blockedRowIds.length === 0) return;
    
    const btn = document.getElementById('download-clean-btn');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Cleaning Dataset...';
    btn.disabled = true;
    
    try {
        const response = await fetch(`${API_BASE}/download-clean`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: currentSessionId,
                blocked_rows: blockedRowIds
            })
        });
        
        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.detail || 'Failed to download clean dataset');
        }
        
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cleaned_dataset_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        a.remove();
        
    } catch (error) {
        alert("Error downloading cleaned dataset: " + error.message);
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
});

// Export Report Logic
document.getElementById('export-csv-btn').addEventListener('click', () => {
    if (!currentFlaggedTransactions.length) return;
    
    const headers = ['Row ID', 'Time', 'Amount', 'Risk Level', 'Is Fraud', 'Is Anomaly', 'AI Explanation Features'];
    const rows = currentFlaggedTransactions.map(t => [
        t.row_id,
        t.time,
        t.amount,
        t.risk_level,
        t.fraud_score >= 0.5,
        t.is_anomaly,
        (t.top_features || []).join(';')
    ]);
    
    let csvContent = "data:text/csv;charset=utf-8," 
        + headers.join(",") + "\n"
        + rows.map(e => e.join(",")).join("\n");
        
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `fraud_report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
});

// Theme Logic
const themeBtn = document.getElementById('theme-toggle');
const currentTheme = localStorage.getItem('theme') || 'dark';
if (currentTheme === 'light') {
    document.body.setAttribute('data-theme', 'light');
    themeBtn.innerHTML = '<i class="fa-solid fa-sun"></i>';
}

themeBtn.addEventListener('click', () => {
    const isLight = document.body.getAttribute('data-theme') === 'light';
    if (isLight) {
        document.body.removeAttribute('data-theme');
        localStorage.setItem('theme', 'dark');
        themeBtn.innerHTML = '<i class="fa-solid fa-moon"></i>';
    } else {
        document.body.setAttribute('data-theme', 'light');
        localStorage.setItem('theme', 'light');
        themeBtn.innerHTML = '<i class="fa-solid fa-sun"></i>';
    }
});
