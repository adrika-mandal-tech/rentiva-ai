"""
Flask Backend Server for RENTIVA.ai AI Data Analyst
Integrates with ai_data_analyst.py functionality and provides REST API endpoints
"""

import os
import io
import json
import re
import textwrap
import base64
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
import pandas as pd
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.ticker as mticker
import seaborn as sns
from scipy import stats
from dotenv import load_dotenv

# ─── AI / LLM (guarded import — server runs even without groq) ───────────────
try:
    from groq import Groq
    HAS_GROQ = True
except ImportError:
    Groq = None
    HAS_GROQ = False
    print("[Flask] WARNING: groq package not installed. AI Q&A will be disabled.")

# Load environment variables
load_dotenv()

# Initialize Flask app
app = Flask(__name__)
CORS(app)  # Enable CORS for all routes

# Configuration
sns.set_theme(style="darkgrid", palette="muted")
plt.rcParams.update({
    "figure.facecolor": "#0f172a",
    "axes.facecolor": "#1e293b",
    "axes.edgecolor": "#334155",
    "axes.labelcolor": "#94a3b8",
    "text.color": "#f1f5f9",
    "xtick.color": "#94a3b8",
    "ytick.color": "#94a3b8",
    "grid.color": "#334155",
    "legend.facecolor": "#1e293b",
    "legend.edgecolor": "#334155",
    "figure.dpi": 110,
})

ACCENT = "#3b82f6"
ACCENT2 = "#a78bfa"
ACCENT3 = "#34d399"
PALETTE = [ACCENT, ACCENT2, ACCENT3, "#f59e0b", "#f87171", "#38bdf8"]

# Global variables to store current dataset
current_df = None
current_file_info = None

def load_file_from_upload(file) -> pd.DataFrame:
    """Load and process uploaded file - supports all file types"""
    try:
        filename = file.filename.lower()
        
        # Handle different file types
        if filename.endswith(".xlsx") or filename.endswith(".xls"):
            # Excel files
            df = pd.read_excel(file, na_values=["NA", "N/A", "missing", ""])
        elif filename.endswith(".csv"):
            # CSV files
            df = pd.read_csv(file, na_values=["NA", "N/A", "missing", ""])
        elif filename.endswith(".json"):
            # JSON files
            df = pd.read_json(file, na_values=["NA", "N/A", "missing", ""])
        elif filename.endswith(".txt"):
            # Text files - try to parse as CSV first, then as delimited
            content = file.read().decode('utf-8')
            try:
                from io import StringIO
                df = pd.read_csv(StringIO(content), na_values=["NA", "N/A", "missing", ""])
            except:
                # If CSV parsing fails, treat as simple text
                lines = content.split('\n')
                data = [{'line_num': i+1, 'content': line.strip()} for i, line in enumerate(lines) if line.strip()]
                df = pd.DataFrame(data)
        elif filename.endswith(".xml"):
            # XML files - basic parsing
            import xml.etree.ElementTree as ET
            tree = ET.parse(file)
            root = tree.getroot()
            data = []
            for child in root:
                row = {}
                for subchild in child:
                    row[subchild.tag] = subchild.text
                data.append(row)
            df = pd.DataFrame(data)
        else:
            # For other file types (exe, zip, images, media, etc.)
            # Create a basic info dataframe
            file_info = {
                'filename': [file.filename],
                'size_bytes': [len(file.read())],
                'content_type': [file.content_type or 'unknown'],
                'upload_time': [pd.Timestamp.now()],
                'processed': ['Basic file info only']
            }
            # Reset file pointer
            file.seek(0)
            df = pd.DataFrame(file_info)
            
    except Exception as e:
        # For unsupported files, create basic info dataframe
        try:
            file_content = file.read()
            file_info = {
                'filename': [file.filename],
                'size_bytes': [len(file_content)],
                'content_type': [file.content_type or 'unknown'],
                'upload_time': [pd.Timestamp.now()],
                'processed': ['File could not be parsed as data'],
                'error': [str(e)]
            }
            df = pd.DataFrame(file_info)
        except:
            df = pd.DataFrame({'error': ['File processing failed']})

    # Smart type coercion for data files (runs for ALL loaded dataframes)
    if len(df) > 1 or 'filename' not in df.columns:
        for col in df.columns:
            if "date" in col.lower() or "time" in col.lower():
                df[col] = pd.to_datetime(df[col], errors="coerce")
            elif df[col].dtype == object:
                # Try stripping currency symbols then convert
                cleaned = df[col].astype(str).str.replace(r"[₹$\s,]", "", regex=True)
                numeric = pd.to_numeric(cleaned, errors="coerce")
                if numeric.notna().mean() > 0.7:
                    df[col] = numeric

    return df

def build_stats_context(df: pd.DataFrame) -> str:
    """Build a compact text summary of dataframe for AI analysis"""
    numeric_cols = df.select_dtypes(include="number").columns.tolist()
    cat_cols = df.select_dtypes(include="object").columns.tolist()
    date_cols = df.select_dtypes(include="datetime").columns.tolist()

    lines = [
        f"Dataset has {len(df)} rows and {len(df.columns)} columns.",
        f"Numeric columns: {numeric_cols}",
        f"Categorical columns: {cat_cols}",
        f"Date columns: {date_cols}",
    ]

    if numeric_cols:
        desc = df[numeric_cols].describe().round(2)
        lines.append("\nNumeric summary (count/mean/std/min/max):")
        lines.append(desc.to_string())

    for col in cat_cols[:5]:
        vc = df[col].value_counts().head(5)
        lines.append(f"\nTop values for '{col}': {vc.to_dict()}")

    return "\n".join(lines)

def ask_groq(client, model_id: str, context: str, question: str) -> str:
    """Send context + question to Groq"""
    if client is None:
        return "⚠️ AI Q&A is unavailable — Groq SDK not installed or API key not set."

    system_prompt = textwrap.dedent(f"""
        You are RENTIVA AI Data Analyst, an expert in property management analytics.
        You have access to a dataset summary below. Answer the user's question
        using ONLY the data facts provided. Do not attempt to run code or
        generate SQL — just reason over the summary and give a clear, concise answer.
        Use ₹ for currency. Use markdown formatting.

        === DATASET SUMMARY ===
        {context}
        =======================
    """).strip()

    try:
        response = client.chat.completions.create(
            model=model_id,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": question},
            ],
            temperature=0.3,
            max_tokens=1200,
        )
        if hasattr(response, 'choices') and len(response.choices) > 0 and hasattr(response.choices[0], 'message'):
            return response.choices[0].message.content
        return "⚠️ Data Analyst was unable to generate a response due to an API format error."
    except Exception as e:
        return f"⚠️ AI Query Error: {str(e)}"

def fig_to_base64(fig) -> str:
    """Convert matplotlib figure to base64 string"""
    buf = io.BytesIO()
    fig.savefig(buf, format="png", bbox_inches="tight", facecolor=fig.get_facecolor())
    plt.close(fig)
    buf.seek(0)
    return base64.b64encode(buf.getvalue()).decode('utf-8')

def generate_visualizations(df: pd.DataFrame):
    """Generate all visualizations for the dataset"""
    numeric_cols = df.select_dtypes(include="number").columns.tolist()
    cat_cols = df.select_dtypes(include="object").columns.tolist()
    date_cols = df.select_dtypes(include="datetime").columns.tolist()
    
    visualizations = {
        'overview': [],
        'distribution': [],
        'correlation': [],
        'advanced': []
    }

    # 1. Overview - Dataset metrics
    overview_data = {
        'Total Records': len(df),
        'Total Columns': len(df.columns),
        'Numeric Columns': len(numeric_cols),
        'Categorical Columns': len(cat_cols),
        'Complete Records': len(df.dropna()),
        'Data Quality': f"{round((len(df.dropna()) / len(df)) * 100)}%"
    }
    visualizations['overview'].append({
        'type': 'bar',
        'data': overview_data,
        'title': 'Dataset Overview Dashboard'
    })

    # 2. Distribution charts
    for col in numeric_cols[:4]:
        values = df[col].dropna()
        hist_data = {
            'x': values.tolist(),
            'type': 'histogram',
            'name': col,
            'title': f'{col} Distribution'
        }
        visualizations['distribution'].append(hist_data)

    # 3. Correlation heatmap
    if len(numeric_cols) >= 2:
        corr_matrix = df[numeric_cols].corr()
        corr_data = {
            'z': corr_matrix.values.tolist(),
            'x': numeric_cols,
            'y': numeric_cols,
            'type': 'heatmap',
            'title': 'Correlation Matrix'
        }
        visualizations['correlation'].append(corr_data)

    # 4. Advanced charts - Scatter plots
    for i in range(min(len(numeric_cols) - 1, 3)):
        col1 = numeric_cols[i]
        col2 = numeric_cols[i + 1]
        scatter_data = {
            'x': df[col1].dropna().tolist(),
            'y': df[col2].dropna().tolist(),
            'type': 'scatter',
            'name': f'{col1} vs {col2}',
            'title': f'{col1} vs {col2} Analysis',
            'xaxis': col1,
            'yaxis': col2
        }
        visualizations['advanced'].append(scatter_data)

    return visualizations

def generate_text_insight(df: pd.DataFrame) -> str:
    """Generate text-based insights from the data"""
    numeric_cols = df.select_dtypes(include="number").columns.tolist()
    cat_cols = df.select_dtypes(include="object").columns.tolist()
    
    lines = [f"**Rows:** {len(df):,} | **Columns:** {len(df.columns)}"]

    if numeric_cols:
        desc = df[numeric_cols].describe()
        for col in numeric_cols[:4]:
            mean = desc[col]["mean"]
            mx = desc[col]["max"]
            mn = desc[col]["min"]
            lines.append(f"- **{col}**: mean `{mean:,.2f}`, range `{mn:,.2f}` → `{mx:,.2f}`")

        # skewness insight
        try:
            skews = df[numeric_cols].skew().abs().sort_values(ascending=False)
            if len(skews) > 0 and skews.iloc[0] > 1:
                lines.append(f"- ⚠️ **{skews.index[0]}** is highly skewed (skew={skews.iloc[0]:.2f})")
        except Exception:
            pass

    if cat_cols:
        for col in cat_cols[:2]:
            top = df[col].value_counts().index[0]
            pct = df[col].value_counts(normalize=True).iloc[0] * 100
            lines.append(f"- Most common **{col}**: `{top}` ({pct:.1f}% of records)")

    miss = df.isna().sum()
    miss = miss[miss > 0]
    if not miss.empty:
        lines.append(f"- 🔴 Missing values in: {', '.join(f'**{c}** ({n})' for c, n in miss.items())}")
    else:
        lines.append("- ✅ No missing values detected.")

    return "\n".join(lines)

# API Routes
@app.route('/api/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'message': 'Flask AI Backend is running',
        'dataset_loaded': current_df is not None,
        'groq_available': HAS_GROQ,
        'groq_key_set': bool(os.getenv('GROQ_API_KEY')),
    })

@app.route('/')
def home():
    return jsonify({
        "status": "AI Analyst Backend Online",
        "port": int(os.environ.get('PORT', 5005)),
        "dataset_loaded": current_df is not None,
        "groq_available": HAS_GROQ
    })

@app.route('/api/upload', methods=['POST'])
def upload_file():
    """Handle file upload"""
    global current_df, current_file_info
    
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'No file provided'}), 400
        
        file = request.files['file']
        if file.filename == '':
            return jsonify({'error': 'No file selected'}), 400
        
        # Load and process the file
        df = load_file_from_upload(file)
        current_df = df
        current_file_info = {
            'name': file.filename,
            'size': len(df.to_string()),
            'type': file.filename.split('.')[-1].upper()
        }
        
        # Generate data info
        data_info = {
            'rows': len(df),
            'columns': len(df.columns),
            'numeric_columns': df.select_dtypes(include="number").columns.tolist(),
            'categorical_columns': df.select_dtypes(include="object").columns.tolist(),
            'head': df.head().to_dict('records'),
            'description': df.describe().to_dict() if not df.empty else {}
        }
        
        # Generate visualizations
        visualizations = generate_visualizations(df)
        
        # Generate text insights
        insights = generate_text_insight(df)
        
        return jsonify({
            'success': True,
            'message': 'File uploaded successfully',
            'data': df.to_dict('records'),
            'data_info': data_info,
            'visualizations': visualizations,
            'insights': insights,
            'file_info': current_file_info
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/query', methods=['POST'])
def query_data():
    """Handle AI queries about the data"""
    global current_df
    
    try:
        if current_df is None:
            return jsonify({'error': 'No dataset loaded'}), 400
        
        data = request.get_json()
        query = data.get('query', '')
        api_type = data.get('api_type', 'groq')
        
        if not query:
            return jsonify({'error': 'No query provided'}), 400
        
        # Build context for AI
        context = build_stats_context(current_df)
        
        # Get API key from environment
        if api_type == 'groq':
            if not HAS_GROQ:
                return jsonify({'error': 'Groq SDK not installed. Run: pip install groq'}), 400
            api_key = os.getenv('GROQ_API_KEY')
            if not api_key:
                return jsonify({'error': 'Groq API key not configured. Set GROQ_API_KEY in .env'}), 400
            
            client = Groq(api_key=api_key)
            model_id = "llama-3.3-70b-versatile"
            response = ask_groq(client, model_id, context, query)
        else:
            # For other APIs, return a local analysis response
            response = generate_local_analysis(current_df, query)
        
        return jsonify({
            'success': True,
            'response': response,
            'query': query
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500

def generate_local_analysis(df, query):
    """Generate local analysis response when AI APIs are not available"""
    query_lower = query.lower()
    numeric_cols = df.select_dtypes(include="number").columns.tolist()
    cat_cols = df.select_dtypes(include="object").columns.tolist()
    
    if 'summary' in query_lower or 'overview' in query_lower:
        return f"**Dataset Summary:**\n\n{generate_text_insight(df)}"
    elif 'average' in query_lower or 'mean' in query_lower:
        if numeric_cols:
            avg_info = []
            for col in numeric_cols[:3]:
                avg_val = df[col].mean()
                avg_info.append(f"- {col}: {avg_val:.2f}")
            return f"**Average Values:**\n" + "\n".join(avg_info)
        else:
            return "No numeric columns found for average calculation."
    elif 'correlation' in query_lower:
        if len(numeric_cols) >= 2:
            corr = df[numeric_cols].corr()
            return f"**Correlation Analysis:**\n{corr.round(2).to_string()}"
        else:
            return "Need at least 2 numeric columns for correlation analysis."
    else:
        return f"**Analysis Request:** {query}\n\nI can help with:\n- Summary statistics\n- Average values\n- Correlation analysis\n- Data quality checks\n\nPlease specify what you'd like to know about your dataset."

@app.route('/api/sample_data/<dataset_type>', methods=['GET'])
def get_sample_data(dataset_type):
    """Generate sample datasets"""
    try:
        if dataset_type == 'properties':
            data = generate_property_data()
        elif dataset_type == 'tenants':
            data = generate_tenant_data()
        elif dataset_type == 'payments':
            data = generate_payment_data()
        else:
            return jsonify({'error': 'Invalid dataset type'}), 400
        
        return jsonify({
            'success': True,
            'data': data,
            'dataset_type': dataset_type
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500

def generate_property_data():
    """Generate sample property data"""
    properties = []
    types = ['Apartment', 'House', 'Condo', 'Townhouse', 'Studio']
    statuses = ['Available', 'Occupied', 'Maintenance', 'Reserved']
    neighborhoods = ['Downtown', 'Suburbs', 'Waterfront', 'City Center', 'Uptown']
    
    for i in range(100):
        properties.append({
            'id': i + 1,
            'address': f"{100 + i} Main St",
            'type': types[np.random.randint(0, len(types))],
            'bedrooms': np.random.randint(1, 6),
            'bathrooms': np.random.randint(1, 4),
            'sqft': np.random.randint(600, 3100),
            'rent': np.random.randint(1000, 5000),
            'status': statuses[np.random.randint(0, len(statuses))],
            'year_built': np.random.randint(1988, 2024),
            'neighborhood': neighborhoods[np.random.randint(0, len(neighborhoods))],
            'parking': 'Yes' if np.random.random() > 0.3 else 'No',
            'pet_friendly': 'Yes' if np.random.random() > 0.4 else 'No',
            'last_renovated': np.random.randint(2014, 2024),
            'occupancy_rate': np.random.randint(70, 100)
        })
    
    return properties

def generate_tenant_data():
    """Generate sample tenant data"""
    tenants = []
    statuses = ['Active', 'Inactive', 'Pending', 'Expired']
    payment_histories = ['Excellent', 'Good', 'Fair', 'Poor']
    
    for i in range(50):
        tenants.append({
            'id': i + 1,
            'name': f"Tenant {i + 1}",
            'email': f"tenant{i + 1}@example.com",
            'phone': f"555-01{i:03d}",
            'property_id': np.random.randint(1, 101),
            'lease_start': f"2023-{np.random.randint(1, 13):02d}-01",
            'lease_end': f"2024-{np.random.randint(1, 13):02d}-01",
            'monthly_rent': np.random.randint(1000, 5000),
            'status': statuses[np.random.randint(0, len(statuses))],
            'payment_history': payment_histories[np.random.randint(0, len(payment_histories))],
            'credit_score': np.random.randint(600, 850),
            'years_at_property': np.random.randint(0, 6),
            'complaints': np.random.randint(0, 4),
            'maintenance_requests': np.random.randint(0, 9)
        })
    
    return tenants

def generate_payment_data():
    """Generate sample payment data"""
    payments = []
    statuses = ['Paid', 'Pending', 'Overdue', 'Partial']
    methods = ['Bank Transfer', 'Check', 'Cash', 'Online', 'Auto-debit']
    
    for i in range(200):
        due_date = pd.Timestamp(2024, np.random.randint(1, 13), np.random.randint(1, 29))
        is_late = np.random.random() > 0.7
        payment_date = due_date + pd.Timedelta(days=np.random.randint(0, 30) if is_late else 0)
        
        payments.append({
            'id': i + 1,
            'tenant_id': np.random.randint(1, 51),
            'property_id': np.random.randint(1, 101),
            'amount': np.random.randint(1000, 5000),
            'due_date': due_date.strftime('%Y-%m-%d'),
            'payment_date': payment_date.strftime('%Y-%m-%d'),
            'status': 'Overdue' if is_late else statuses[np.random.randint(0, len(statuses)-1)],
            'payment_method': methods[np.random.randint(0, len(methods))],
            'late_fee': np.random.randint(0, 201) if is_late else 0,
            'days_late': (payment_date - due_date).days if is_late else 0
        })
    
    return payments

print("[Flask Backend] ✅ All modules loaded. Flask server ready.")

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5005))  # Default to 5005 to avoid conflicts
    print(f"[Flask Backend] Starting on port {port}...")
    app.run(host='0.0.0.0', port=port, debug=True)
