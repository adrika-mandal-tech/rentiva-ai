"""
ai_data_analyst.py
RENTIVA.ai – AI Data Analyst (Groq + Pandas + Matplotlib)

Architecture:
  • File Upload   → pandas reads CSV/Excel
  • Auto Analyse  → generates 4–6 charts via matplotlib/seaborn
  • Chat Q&A      → Groq (Llama-3.3-70b) interprets natural-language queries
                    The model receives a concise stats summary as context and
                    returns a textual answer.  No tool-calling is used, so
                    Groq never tries to invoke unregistered functions.
"""

# ─── Standard Library ─────────────────────────────────────────────────────────
import os
import io
import textwrap
import warnings

warnings.filterwarnings("ignore", category=FutureWarning)
warnings.filterwarnings("ignore", category=UserWarning)

# ─── Core Data Libraries ─────────────────────────────────────────────────────
import pandas as pd
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.ticker as mticker
import seaborn as sns
from scipy import stats

# ─── Streamlit ────────────────────────────────────────────────────────────────
import streamlit as st
from dotenv import load_dotenv

# ─── AI / LLM ─────────────────────────────────────────────────────────────────
try:
    from groq import Groq
except ImportError:
    Groq = None
    print("[WARNING] groq package not installed. AI Q&A will be disabled.")

# ─── ML Libraries (optional but enhanced) ─────────────────────────────────────
try:
    from sklearn.cluster import KMeans
    from sklearn.preprocessing import StandardScaler
    from sklearn.ensemble import IsolationForest
    HAS_SKLEARN = True
except ImportError:
    HAS_SKLEARN = False
    KMeans = StandardScaler = IsolationForest = None
    print("[WARNING] scikit-learn not installed. ML features will be limited.")

# ─── Optional: chardet for encoding detection ─────────────────────────────────
try:
    # pyrefly: ignore [missing-import]
    import chardet
    HAS_CHARDET = True
except ImportError:
    HAS_CHARDET = False
    chardet = None

# ─── Optional: openpyxl for Excel ─────────────────────────────────────────────
try:
    import openpyxl  # noqa: F401 # pylint: disable=unused-import
    HAS_OPENPYXL = True
except ImportError:
    HAS_OPENPYXL = False
    print("[WARNING] openpyxl not installed. Excel file support may be limited.")

# ─── Optional: plotly ─────────────────────────────────────────────────────────
try:
    # pyrefly: ignore [missing-import]
    import plotly.express as px  # noqa: F401 # pylint: disable=unused-import
    # pyrefly: ignore [missing-import]
    import plotly.graph_objects as go  # noqa: F401 # pylint: disable=unused-import
    HAS_PLOTLY = True
except ImportError:
    HAS_PLOTLY = False

# ─── Optional: statsmodels for trend decomposition ───────────────────────────
try:
    # pyrefly: ignore [missing-import]
    import statsmodels.api as sm  # noqa: F401 # pylint: disable=unused-import
    HAS_STATSMODELS = True
except ImportError:
    HAS_STATSMODELS = False

# ─── Optional: xlrd for legacy .xls ──────────────────────────────────────────
try:
    import xlrd  # noqa: F401 # pylint: disable=unused-import
    HAS_XLRD = True
except ImportError:
    HAS_XLRD = False

# ─── Optional: tabulate for markdown tables ──────────────────────────────────
try:
    from tabulate import tabulate as tabulate_fn  # noqa: F401
    HAS_TABULATE = True
except ImportError:
    HAS_TABULATE = False

try:
    from PIL import Image  # noqa: F401 # pylint: disable=unused-import
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

# ─── Enhanced AI and Data Analysis (PERMANENT) ──────────────────────────────
# Each import is individually guarded so one missing package
# doesn't block the rest from loading.
try:
    # pyrefly: ignore [missing-import]
    import langchain  # noqa: F401
except ImportError:
    langchain = None  # type: ignore
try:
    import networkx as nx  # noqa: F401
except ImportError:
    nx = None  # type: ignore
try:
    # pyrefly: ignore [missing-import]
    from textblob import TextBlob  # noqa: F401
except ImportError:
    TextBlob = None  # type: ignore
try:
    # pyrefly: ignore [missing-import]
    import pdfplumber  # noqa: F401
except ImportError:
    pdfplumber = None  # type: ignore
try:
    # pyrefly: ignore [missing-import]
    import sweetviz as sv  # noqa: F401
except ImportError:
    sv = None  # type: ignore
try:
    # pyrefly: ignore [missing-import]
    from bs4 import BeautifulSoup  # noqa: F401
except ImportError:
    BeautifulSoup = None  # type: ignore
try:
    # pyrefly: ignore [missing-import]
    import sqlalchemy  # noqa: F401
except ImportError:
    sqlalchemy = None  # type: ignore

load_dotenv()

# ─── Seaborn / Matplotlib defaults ───────────────────────────────────────────
sns.set_theme(style="darkgrid", palette="muted")
plt.rcParams.update({
    "figure.facecolor":  "#0f172a",
    "axes.facecolor":    "#1e293b",
    "axes.edgecolor":    "#450a0a",
    "axes.labelcolor":   "#fef3c7",
    "text.color":        "#fef3c7",
    "xtick.color":       "#9a3412",
    "ytick.color":       "#9a3412",
    "grid.color":        "#450a0a",
    "legend.facecolor":  "#1e293b",
    "legend.edgecolor":  "#450a0a",
    "figure.dpi":        110,
})
ACCENT  = "#ef4444"
ACCENT2 = "#f97316"
ACCENT3 = "#fbbf24"
PALETTE = [ACCENT, ACCENT2, ACCENT3, "#f87171", "#fb923c", "#fcd34d"]

# ─── Page Config ─────────────────────────────────────────────────────────────
st.set_page_config(
    page_title="RENTIVA.ai | AI Data Analyst",
    page_icon="📊",
    layout="wide",
    initial_sidebar_state="expanded",
)

# ─── Premium CSS ─────────────────────────────────────────────────────────────
st.markdown("""
<style>
@keyframes gradientBG {
    0% { background-position: 0% 50%; }
    50% { background-position: 100% 50%; }
    100% { background-position: 0% 50%; }
}
[data-testid="stAppViewContainer"] {
    background: linear-gradient(-45deg, #450a0a, #1e293b, #7f1d1d, #0f172a);
    background-size: 400% 400%;
    animation: gradientBG 15s ease infinite;
    color: #fef3c7;
}
[data-testid="stSidebar"] {
    background: rgba(69,10,10,0.95);
    border-right: 1px solid #ef4444;
}
section.main > div { padding-top: 1.2rem; }
h1 { background: linear-gradient(90deg, #ef4444, #f97316, #fbbf24); -webkit-background-clip:text;
     -webkit-text-fill-color:transparent; font-weight:900; }
h2, h3 { color: #fbbf24; }
.stButton > button {
    background: linear-gradient(90deg,#ef4444,#f97316);
    color: white; border: none; border-radius: 10px;
    padding: .5rem 1.4rem; font-weight: 700;
    transition: transform .15s, box-shadow .15s;
}
.stButton > button:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(249,115,22,.4);
}
.stTextInput > div > div > input, .stTextArea textarea {
    background: rgba(69,10,10,.7); color: #fef3c7;
    border: 1px solid #ef4444; border-radius: 8px;
}
.stDataFrame { border: 1px solid #f97316; border-radius: 12px; overflow:hidden; }
.metric-card {
    background: linear-gradient(135deg,rgba(239,68,68,.15),rgba(249,115,22,.1));
    border: 1px solid #ef4444; border-radius: 14px;
    padding: 1rem 1.2rem; text-align:center;
}
.insight-box {
    background: rgba(69,10,10,.6); border-left: 4px solid #fbbf24;
    border-radius: 10px; padding: 1.2rem 1.5rem; margin-top: .8rem;
    line-height: 1.7;
}
.chart-title { color: #fbbf24; font-size:.85rem; text-align:center; margin-top:.3rem; }
</style>
""", unsafe_allow_html=True)

# ─── Helpers ──────────────────────────────────────────────────────────────────

@st.cache_data(show_spinner=False)
def load_file(uploaded_file) -> pd.DataFrame | None:
    """Load CSV/Excel files with robust encoding detection and type coercion."""
    try:
        name_lower = uploaded_file.name.lower()
        if name_lower.endswith(".xlsx") or name_lower.endswith(".xls"):
            df = pd.read_excel(uploaded_file, na_values=["NA","N/A","missing","","null","NULL","None"])
        elif name_lower.endswith(".json"):
            uploaded_file.seek(0)
            df = pd.read_json(uploaded_file)
        else:
            # CSV: Auto-detect encoding
            uploaded_file.seek(0)
            raw_bytes = uploaded_file.read()
            encoding = 'utf-8'
            if HAS_CHARDET and chardet is not None and raw_bytes:
                detected = chardet.detect(raw_bytes[:10000])
                encoding = detected.get('encoding', 'utf-8') or 'utf-8'
            try:
                df = pd.read_csv(
                    io.BytesIO(raw_bytes),
                    encoding=encoding,
                    na_values=["NA","N/A","missing","","null","NULL","None"],
                    on_bad_lines='skip'
                )
            except (UnicodeDecodeError, Exception):
                # Fallback encodings
                for enc in ['latin-1', 'cp1252', 'iso-8859-1']:
                    try:
                        df = pd.read_csv(
                            io.BytesIO(raw_bytes),
                            encoding=enc,
                            na_values=["NA","N/A","missing","","null","NULL","None"],
                            on_bad_lines='skip'
                        )
                        break
                    except Exception:
                        continue
                else:
                    st.error("❌ Could not detect file encoding. Try saving as UTF-8.")
                    return None
    except Exception as e:
        st.error(f"❌ Could not read file: {e}")
        return None

    if df.empty:
        st.warning("⚠️ The file appears to be empty.")
        return None

    # Smart type coercion
    for col in df.columns:
        if "date" in col.lower() or "time" in col.lower():
            df[col] = pd.to_datetime(df[col], errors="coerce")
        elif df[col].dtype == object:
            # Try stripping currency symbols then convert
            cleaned = df[col].astype(str).str.replace(
                r"[₹$,\s]", "", regex=True
            )
            numeric_s = pd.to_numeric(cleaned, errors="coerce")
            if isinstance(numeric_s, pd.Series):
                if numeric_s.notna().mean() > 0.7:
                    df[col] = numeric_s

    return df


def build_stats_context(df: pd.DataFrame) -> str:
    """
    Build a compact text summary of the dataframe so the LLM can answer
    questions without needing to execute code.
    """
    numeric_cols = df.select_dtypes(include="number").columns.tolist()
    cat_cols     = df.select_dtypes(include=["object", "str"]).columns.tolist()
    date_cols    = df.select_dtypes(include="datetime").columns.tolist()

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


def ask_groq(client, model_id: str, context: str, question: str):
    """
    Send context + question to Groq (pure text, NO tool_choice, NO tools).
    This sidesteps the 'tool call validation failed' error entirely.
    """
    if client is None:
        yield "⚠️ AI Q&A is unavailable — Groq SDK not installed or API key not set."
        return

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
                {"role": "system",  "content": system_prompt},
                {"role": "user",    "content": question},
            ],
            temperature=0.3,
            max_tokens=1200,
            stream=True
            # ⚠️ No `tools` parameter → Groq cannot hallucinate tool calls
        )
        
        for chunk in response:
            if hasattr(chunk, 'choices') and len(chunk.choices) > 0:
                delta = chunk.choices[0].delta
                if hasattr(delta, 'content') and delta.content is not None:
                    yield delta.content
    except Exception as e:
        yield f"\n\n**⚠️ Stream interrupted:** {e}"


# ─── Auto Analysis Charts ────────────────────────────────────────────────────

def fig_to_bytes(fig) -> bytes:
    buf = io.BytesIO()
    fig.savefig(buf, format="png", bbox_inches="tight", facecolor=fig.get_facecolor())
    plt.close(fig)
    return buf.getvalue()


def auto_analyse(df: pd.DataFrame):
    numeric_cols = df.select_dtypes(include="number").columns.tolist()
    cat_cols     = df.select_dtypes(include=["object", "str"]).columns.tolist()
    date_cols    = df.select_dtypes(include="datetime").columns.tolist()
    charts = []   # list of (title, image_bytes)

    # ── 1. Distribution of first numeric column ───────────────────────────────
    if numeric_cols:
        col = numeric_cols[0]
        fig, ax = plt.subplots(figsize=(7, 4))
        valid = df[col].dropna()
        ax.hist(valid, bins=30, color=ACCENT, edgecolor="#0f172a", alpha=.85)
        ax.set_xlabel(col)
        ax.set_ylabel("Count")
        ax.set_title(f"Distribution of {col}", color="#f1f5f9", fontsize=13)
        # overlay KDE
        try:
            sns.kdeplot(x=df[col].dropna(), fill=True, color="#ef4444", ax=ax)
        except Exception:
            pass
        charts.append((f"Distribution – {col}", fig_to_bytes(fig)))

    # ── 2. Correlation heatmap (if ≥3 numeric columns) ───────────────────────
    if len(numeric_cols) >= 3:
        corr_df = df[numeric_cols]
        if isinstance(corr_df, pd.DataFrame):
            corr = corr_df.corr(numeric_only=True)
            fig, ax = plt.subplots(figsize=(min(10, len(numeric_cols)+2), min(8, len(numeric_cols)+1)))
            mask = np.triu(np.ones_like(corr, dtype=bool))
            sns.heatmap(corr, mask=mask, annot=True, fmt=".2f", cmap="coolwarm",
                        linewidths=.5, linecolor="#0f172a", ax=ax,
                        annot_kws={"size": 9})
            ax.set_title("Correlation Heatmap", color="#f1f5f9", fontsize=13)
            charts.append(("Correlation Heatmap", fig_to_bytes(fig)))

    # ── 3. Top category bar chart ─────────────────────────────────────────────
    if cat_cols and numeric_cols:
        cat = cat_cols[0]
        num = numeric_cols[0]
        grouped_s = df.groupby(cat)[num].sum()
        if isinstance(grouped_s, pd.Series):
            agg = grouped_s.nlargest(10).sort_values()
            fig, ax = plt.subplots(figsize=(7, max(4, len(agg)*0.45)))
            bars = ax.barh(list(agg.index.astype(str)), list(agg.values), color=PALETTE[:len(agg)])
            ax.bar_label(bars, labels=[f"{v:,.0f}" for v in list(agg.values)],
                         padding=4, color="#f1f5f9", fontsize=9)
            ax.set_xlabel(num)
            ax.set_title(f"Sum of {num} by {cat} (Top 10)", color="#f1f5f9", fontsize=13)
            charts.append((f"{num} by {cat}", fig_to_bytes(fig)))

    # ── 4. Time-series trend ──────────────────────────────────────────────────
    if date_cols and numeric_cols:
        dcol = date_cols[0]
        ncol = numeric_cols[0]
        ts = df.dropna(subset=[dcol]).set_index(dcol)[ncol].resample("ME").sum()
        if len(ts) > 1:
            fig, ax = plt.subplots(figsize=(9, 4))
            ax.plot(ts.index, ts.values, color=ACCENT, lw=2.5, marker="o", markersize=5)
            ax.fill_between(ts.index, ts.values, alpha=.15, color=ACCENT)
            # trend line
            x_num = np.arange(len(ts))
            res = stats.linregress(x_num, ts.values)
            slope = float(res.slope)  # type: ignore
            intercept = float(res.intercept)  # type: ignore
            trend = slope * x_num + intercept
            ax.plot(ts.index, trend, "--", color=ACCENT2, lw=1.5, label="Trend")
            ax.legend()
            ax.yaxis.set_major_formatter(mticker.FuncFormatter(lambda v, _: f"₹{v:,.0f}"))
            ax.set_title(f"Monthly {ncol} Trend", color="#f1f5f9", fontsize=13)
            charts.append((f"Monthly Trend – {ncol}", fig_to_bytes(fig)))

    # ── 5. Numeric box-plots (outlier detection) ──────────────────────────────
    if len(numeric_cols) >= 2:
        cols_to_plot = numeric_cols[:6]
        fig, axes = plt.subplots(1, len(cols_to_plot), figsize=(max(8, len(cols_to_plot)*2.2), 4))
        if len(cols_to_plot) == 1:
            axes = [axes]
        for ax, col in zip(axes, cols_to_plot):
            sns.boxplot(y=df[col].dropna(), color="#f97316", width=0.4, ax=ax,
                        boxprops={"alpha": 0.8},
                        flierprops={"marker": "o", "markersize": 4, "alpha": 0.5})
            ax.set_title(col, color="#94a3b8", fontsize=9)
        fig.suptitle("Outlier Detection (Box Plots)", color="#f1f5f9", fontsize=13)
        charts.append(("Outlier Detection", fig_to_bytes(fig)))

    # ── 6. Category count pie chart ───────────────────────────────────────────
    if cat_cols:
        col = cat_cols[0]
        vc  = df[col].value_counts().head(8)
        fig, ax = plt.subplots(figsize=(6, 5))
        pie_result = ax.pie(
            list(vc.values), labels=list(vc.index.astype(str)), autopct="%1.1f%%",
            colors=PALETTE[:len(vc)], startangle=140,
            textprops={"color": "#f1f5f9", "fontsize": 9})
        if len(pie_result) == 3:
            _, _, autotexts = pie_result
            if autotexts is not None:
                for at in autotexts:
                    at.set_fontsize(8)
        ax.set_title(f"Breakdown by {col}", color="#f1f5f9", fontsize=13)
        charts.append((f"Breakdown by {col}", fig_to_bytes(fig)))

    return charts


def generate_text_insight(df: pd.DataFrame) -> str:
    """
    Generate a bullet-point summary purely from pandas — no LLM needed.
    """
    numeric_cols = df.select_dtypes(include="number").columns.tolist()
    cat_cols     = df.select_dtypes(include=["object", "str"]).columns.tolist()
    date_cols    = df.select_dtypes(include="datetime").columns.tolist()
    lines = [f"**Rows:** {len(df):,} &nbsp;|&nbsp; **Columns:** {len(df.columns)}"]

    if numeric_cols:
        desc = df[numeric_cols].describe()
        for col in numeric_cols[:4]:
            mean = desc[col]["mean"]
            mx   = desc[col]["max"]
            mn   = desc[col]["min"]
            std  = desc[col]["std"]
            lines.append(f"- **{col}**: mean `{mean:,.2f}` ± `{std:,.2f}`, range `{mn:,.2f}` → `{mx:,.2f}`")

        # skewness insight
        try:
            skews_val = df[numeric_cols].skew()
            if isinstance(skews_val, pd.Series):
                skews = skews_val.abs().sort_values(ascending=False)
                if len(skews) > 0 and skews.iloc[0] > 1:
                    lines.append(f"- ⚠️ **{skews.index[0]}** is highly skewed (skew={skews.iloc[0]:.2f}) — consider log-transform.")
        except Exception:
            pass

    if cat_cols:
        for col in cat_cols[:2]:
            vc = df[col].value_counts()
            if len(vc) > 0:
                top = vc.index[0]
                pct = vc.iloc[0] / len(df) * 100
                unique_count = df[col].nunique()
                lines.append(f"- Most common **{col}**: `{top}` ({pct:.1f}%) — {unique_count} unique values")

    if date_cols:
        for col in date_cols[:1]:
            valid = df[col].dropna()
            if len(valid) > 0:
                lines.append(f"- 📅 **{col}**: spans `{valid.min().strftime('%Y-%m-%d')}` → `{valid.max().strftime('%Y-%m-%d')}`")

    miss = df.isna().sum()
    if isinstance(miss, pd.Series):
        miss_filtered = miss[miss > 0]
        if isinstance(miss_filtered, pd.Series):
            if not miss_filtered.empty:
                lines.append(f"- 🔴 Missing values in: {', '.join(f'**{c}** ({n})' for c, n in miss_filtered.items())}")
            else:
                lines.append("- ✅ No missing values detected.")
        else:
            lines.append("- ✅ No missing values detected.")
    else:
        lines.append("- ✅ No missing values detected.")

    # Duplicate detection
    dup_count = df.duplicated().sum()
    if dup_count > 0:
        lines.append(f"- ⚠️ {dup_count:,} duplicate rows detected.")

    # ML Clustering insight
    try:
        if HAS_SKLEARN and len(numeric_cols) >= 2 and len(df.dropna(subset=numeric_cols)) > 10:
            clean_df = df[numeric_cols].dropna()
            X = StandardScaler().fit_transform(clean_df)  # type: ignore
            kmeans = KMeans(n_clusters=min(3, len(X)), random_state=42, n_init='auto').fit(X)  # type: ignore
            if kmeans.labels_ is not None:
                lines.append(f"- 🤖 **ML Clustering Insight**: Data naturally groups into {len(set(kmeans.labels_))} primary clusters based on {', '.join(numeric_cols[:3])}.")
    except Exception:
        pass

    # Anomaly detection
    try:
        if HAS_SKLEARN and len(numeric_cols) >= 1 and len(df.dropna(subset=numeric_cols[:2])) > 20:
            clean_df = df[numeric_cols[:2]].dropna()
            iso = IsolationForest(contamination=0.1, random_state=42)  # type: ignore
            outliers = iso.fit_predict(clean_df)
            n_anomalies = (outliers == -1).sum()
            if n_anomalies > 0:
                lines.append(f"- 🔍 **Anomaly Detection**: {n_anomalies} potential outlier records identified.")
    except Exception:
        pass

    return "\n".join(lines)


# ─── Main App ─────────────────────────────────────────────────────────────────

def main():
    # ── Sidebar ──────────────────────────────────────────────────────────────
    with st.sidebar:
        st.markdown("## ⚙️ Configuration")
        st.markdown("---")
        groq_key = st.text_input(
            "🔑 Groq API Key",
            value=os.getenv("GROQ_API_KEY", "").strip(),
            type="password",
            help="Free key at console.groq.com",
        )
        model_id = st.selectbox(
            "Model",
            ["llama-3.3-70b-versatile", "llama-3.1-70b-versatile", "mixtral-8x7b-32768"],
            index=0,
        )
        st.markdown("---")
        st.markdown("""
        **How it works**
        1. Upload CSV / Excel
        2. Click **Run Analysis** for automatic charts & stats
        3. Ask any question in plain English
        """)
        if st.button("🔄 Reset Session"):
            st.session_state.clear()
            st.rerun()

    # ── Header ────────────────────────────────────────────────────────────────
    st.title("📊 RENTIVA.ai Data Analyst")
    st.markdown("Transform your property data into actionable insights with Python-powered analytics and AI Q&A.")
    st.divider()

    # ── File Upload ───────────────────────────────────────────────────────────
    uploaded = st.file_uploader(
        "📂 Upload your dataset (CSV or Excel)",
        type=["csv", "xlsx"],
        help="Supports UTF-8 CSV and .xlsx files up to 200 MB",
    )

    if uploaded is None:
        st.info("👋 Upload a file above to begin.")
        st.markdown("### 💡 Example questions you can ask")
        for q in [
            "What is the average rent across all units?",
            "Which property type generates the most revenue?",
            "Show me maintenance cost trends by month.",
            "Identify properties with vacancy > 10%.",
        ]:
            st.markdown(f"- `{q}`")
        return

    # ── Load & Cache ──────────────────────────────────────────────────────────
    cache_key = f"df_{uploaded.name}_{uploaded.size}"
    if cache_key not in st.session_state:
        with st.spinner("Loading dataset…"):
            uploaded_df = load_file(uploaded)
        if uploaded_df is None:
            return
        st.session_state[cache_key] = uploaded_df
    df = st.session_state[cache_key]
    if not isinstance(df, pd.DataFrame):
        return

    # ── Quick Stats Row ───────────────────────────────────────────────────────
    num_cols = df.select_dtypes(include="number").columns.tolist()
    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Rows", f"{len(df):,}")
    c2.metric("Columns", len(df.columns))
    c3.metric("Numeric Columns", len(num_cols))
    c4.metric("Missing Cells", int(df.isna().sum().sum()))

    with st.expander("🔍 Preview Data", expanded=False):
        st.dataframe(df.head(20), width='stretch')

    st.divider()

    # ── Auto Analysis Section ──────────────────────────────────────────────────
    st.markdown("## 🚀 Automatic Analysis")
    
    # Auto-run analysis if file is newly uploaded or session state is clean
    if "analysis_done" not in st.session_state:
        st.session_state["analysis_done"] = True
        
    st.button("🔄 Refresh Analysis")

    if st.session_state.get("analysis_done"):

        with st.spinner("Generating charts…"):
            charts = auto_analyse(df)

        # Text insight summary
        st.markdown("### 📝 Dataset Summary")
        st.info(generate_text_insight(df))
        st.markdown("")

        # Display charts in a 2-column grid
        st.markdown("### 📈 Visualisations")
        if charts:
            cols = st.columns(2)
            for i, (title, img_bytes) in enumerate(charts):
                with cols[i % 2]:
                    st.image(img_bytes)
                    st.markdown(f'<p class="chart-title">{title}</p>', unsafe_allow_html=True)
        else:
            st.info("Not enough columns to generate charts. Try a richer dataset.")

    st.divider()

    # ── AI Q&A Section ────────────────────────────────────────────────────────
    st.markdown("## 🤖 Ask the AI")
    st.markdown("Ask any question about the data in plain English. The AI reads a statistical summary and answers — no SQL tool-calling, no errors.")

    question = st.text_area(
        "Your question",
        placeholder="e.g. Which property type has the highest average rent?",
        height=90,
    )

    ask_btn = st.button("💬 Get AI Answer")

    answer = None

    if ask_btn:
        if Groq is None:
            st.warning("⚠️ The `groq` Python package is not installed. Run: `pip install groq`")
        elif not groq_key:
            st.warning("⚠️ Please enter your Groq API Key in the sidebar.")
        elif not question.strip():
            st.warning("⚠️ Please type a question first.")
        else:
            with st.spinner("Thinking…"):
                try:
                    client  = Groq(api_key=groq_key.strip())  # type: ignore
                    context = build_stats_context(df)
                    st.markdown("### 💡 AI Insight")
                    answer_stream = ask_groq(client, model_id, context, question.strip())
                    answer = st.write_stream(answer_stream)
                except Exception as e:
                    st.error(f"❌ Groq API Error: {e}")
                    st.info("Check your API key and rate limits.")
                    answer = None

    # ── Chat History ──────────────────────────────────────────────────────────
    if "qa_history" not in st.session_state:
        st.session_state["qa_history"] = []

    if ask_btn and groq_key and question.strip() and answer:
        st.session_state["qa_history"].append({"q": question, "a": answer})

    if st.session_state["qa_history"]:
        with st.expander("📜 Q&A History", expanded=False):
            for item in reversed(st.session_state["qa_history"]):
                st.markdown(f"**Q:** {item['q']}")
                st.markdown(f"**A:** {item['a']}")
                st.markdown("---")


print("[AI Data Analyst] ✅ All modules loaded. Streamlit app ready.")

if __name__ == "__main__":
    main()
