#!/usr/bin/env python3
"""
Advanced Data Analysis Backend for RENTIVA.ai
Integrates with OpenAI, Gemini, and Groq APIs for intelligent data analysis
"""

import os
import json
import pandas as pd
import numpy as np
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import matplotlib.pyplot as plt
import seaborn as sns
import plotly.graph_objects as go
import plotly.express as px
from plotly.utils import PlotlyJSONEncoder
import io
import base64
from datetime import datetime, timedelta
import warnings
warnings.filterwarnings('ignore')

# Load environment variables
from dotenv import load_dotenv
load_dotenv()

app = Flask(__name__)
CORS(app)

# AI API configurations
OPENAI_API_KEY = os.getenv('OPENAI_API_KEY')
GEMINI_API_KEY = os.getenv('GEMINI_API_KEY')
GROQ_API_KEY = os.getenv('GROQ_API_KEY')

class DataAnalyzer:
    def __init__(self):
        self.current_data = None
        self.data_info = None
        
    def load_data(self, file_content, file_type='csv'):
        """Load and analyze uploaded data"""
        try:
            if file_type == 'csv':
                self.current_data = pd.read_csv(io.StringIO(file_content))
            elif file_type in ['xlsx', 'xls']:
                self.current_data = pd.read_excel(io.BytesIO(file_content))
            
            # Basic data analysis
            self.data_info = {
                'rows': len(self.current_data),
                'columns': len(self.current_data.columns),
                'numeric_columns': list(self.current_data.select_dtypes(include=[np.number]).columns),
                'categorical_columns': list(self.current_data.select_dtypes(include=['object']).columns),
                'missing_values': self.current_data.isnull().sum().to_dict(),
                'data_types': self.current_data.dtypes.to_dict(),
                'summary_stats': self.current_data.describe().to_dict()
            }
            
            return True
        except Exception as e:
            print(f"Error loading data: {e}")
            return False
    
    def generate_visualizations(self):
        """Generate comprehensive visualizations"""
        if self.current_data is None:
            return {}
        
        visualizations = {}
        
        # 1. Data Overview
        visualizations['overview'] = self.create_overview_chart()
        
        # 2. Distribution Charts
        visualizations['distributions'] = self.create_distribution_charts()
        
        # 3. Correlation Heatmap
        visualizations['correlation'] = self.create_correlation_heatmap()
        
        # 4. Time Series Analysis
        visualizations['timeseries'] = self.create_time_series_analysis()
        
        # 5. Categorical Analysis
        visualizations['categorical'] = self.create_categorical_analysis()
        
        # 6. Advanced Analytics
        visualizations['advanced'] = self.create_advanced_analytics()
        
        return visualizations
    
    def create_overview_chart(self):
        """Create data overview visualization"""
        fig = go.Figure()
        
        # Create summary metrics
        metrics = {
            'Total Records': len(self.current_data),
            'Total Columns': len(self.current_data.columns),
            'Numeric Columns': len(self.data_info['numeric_columns']),
            'Categorical Columns': len(self.data_info['categorical_columns']),
            'Missing Values': sum(self.data_info['missing_values'].values()),
            'Complete Records': len(self.current_data.dropna())
        }
        
        fig.add_trace(go.Bar(
            x=list(metrics.keys()),
            y=list(metrics.values()),
            marker_color=['#f97316', '#fbbf24', '#ef4444', '#10b981', '#3b82f6', '#8b5cf6']
        ))
        
        fig.update_layout(
            title="📊 Dataset Overview",
            xaxis_title="Metrics",
            yaxis_title="Values",
            template="plotly_white",
            height=500
        )
        
        return json.dumps(fig, cls=PlotlyJSONEncoder)
    
    def create_distribution_charts(self):
        """Create distribution charts for numeric columns"""
        charts = {}
        numeric_cols = self.data_info['numeric_columns'][:6]  # Limit to 6 charts
        
        for col in numeric_cols:
            fig = go.Figure()
            
            # Histogram
            fig.add_trace(go.Histogram(
                x=self.current_data[col].dropna(),
                nbinsx=20,
                name=col,
                marker_color='#f97316',
                opacity=0.7
            ))
            
            # Add box plot
            fig.add_trace(go.Box(
                y=self.current_data[col].dropna(),
                name=f'{col} (Box)',
                marker_color='#3b82f6'
            ))
            
            fig.update_layout(
                title=f"📈 {col} Distribution",
                xaxis_title="Values",
                yaxis_title="Frequency",
                template="plotly_white",
                height=400,
                showlegend=True
            )
            
            charts[col] = json.dumps(fig, cls=PlotlyJSONEncoder)
        
        return charts
    
    def create_correlation_heatmap(self):
        """Create correlation heatmap"""
        numeric_data = self.current_data[self.data_info['numeric_columns']]
        correlation_matrix = numeric_data.corr()
        
        fig = go.Figure(data=go.Heatmap(
            z=correlation_matrix.values,
            x=correlation_matrix.columns,
            y=correlation_matrix.columns,
            colorscale='RdBu',
            zmid=0,
            text=correlation_matrix.round(2).values,
            texttemplate="%{text}",
            textfont={"size": 10},
            hoverongaps=False
        ))
        
        fig.update_layout(
            title="🔥 Correlation Heatmap",
            template="plotly_white",
            height=600,
            width=600
        )
        
        return json.dumps(fig, cls=PlotlyJSONEncoder)
    
    def create_time_series_analysis(self):
        """Create time series analysis"""
        charts = {}
        
        # Look for date columns
        date_cols = []
        for col in self.current_data.columns:
            if any(keyword in col.lower() for keyword in ['date', 'time', 'created', 'updated']):
                try:
                    pd.to_datetime(self.current_data[col].head())
                    date_cols.append(col)
                except:
                    continue
        
        for date_col in date_cols[:3]:  # Limit to 3 charts
            try:
                df_temp = self.current_data.copy()
                df_temp[date_col] = pd.to_datetime(df_temp[date_col])
                df_temp = df_temp.sort_values(date_col)
                
                # Create time series for numeric columns
                for num_col in self.data_info['numeric_columns'][:2]:
                    fig = go.Figure()
                    
                    fig.add_trace(go.Scatter(
                        x=df_temp[date_col],
                        y=df_temp[num_col],
                        mode='lines+markers',
                        name=num_col,
                        line=dict(color='#f97316', width=2),
                        marker=dict(size=4)
                    ))
                    
                    # Add trend line
                    z = np.polyfit(range(len(df_temp)), df_temp[num_col].fillna(0), 1)
                    p = np.poly1d(z)
                    fig.add_trace(go.Scatter(
                        x=df_temp[date_col],
                        y=p(range(len(df_temp))),
                        mode='lines',
                        name='Trend',
                        line=dict(color='#ef4444', width=2, dash='dash')
                    ))
                    
                    fig.update_layout(
                        title=f"📅 {num_col} Over Time",
                        xaxis_title=date_col,
                        yaxis_title=num_col,
                        template="plotly_white",
                        height=400
                    )
                    
                    chart_key = f"{date_col}_{num_col}"
                    charts[chart_key] = json.dumps(fig, cls=PlotlyJSONEncoder)
                    
            except Exception as e:
                print(f"Error creating time series for {date_col}: {e}")
                continue
        
        return charts
    
    def create_categorical_analysis(self):
        """Create categorical analysis charts"""
        charts = {}
        categorical_cols = self.data_info['categorical_columns'][:6]  # Limit to 6 charts
        
        for col in categorical_cols:
            if self.current_data[col].nunique() <= 20:  # Only if reasonable number of categories
                value_counts = self.current_data[col].value_counts().head(10)
                
                # Create pie chart
                fig_pie = go.Figure(data=[go.Pie(
                    labels=value_counts.index,
                    values=value_counts.values,
                    hole=0.3,
                    marker_colors=['#f97316', '#fbbf24', '#ef4444', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#6366f1', '#14b8a6', '#f59e0b']
                )])
                
                fig_pie.update_layout(
                    title=f"🥧 {col} Distribution",
                    template="plotly_white",
                    height=400
                )
                
                # Create bar chart
                fig_bar = go.Figure(data=[go.Bar(
                    x=value_counts.index,
                    y=value_counts.values,
                    marker_color='#f97316'
                )])
                
                fig_bar.update_layout(
                    title=f"📊 {col} Count",
                    xaxis_title=col,
                    yaxis_title="Count",
                    template="plotly_white",
                    height=400
                )
                
                charts[f"{col}_pie"] = json.dumps(fig_pie, cls=PlotlyJSONEncoder)
                charts[f"{col}_bar"] = json.dumps(fig_bar, cls=PlotlyJSONEncoder)
        
        return charts
    
    def create_advanced_analytics(self):
        """Create advanced analytics charts"""
        charts = {}
        
        # 1. Scatter plot matrix for numeric columns
        numeric_cols = self.data_info['numeric_columns'][:4]
        if len(numeric_cols) >= 2:
            for i in range(len(numeric_cols) - 1):
                for j in range(i + 1, len(numeric_cols)):
                    col1, col2 = numeric_cols[i], numeric_cols[j]
                    
                    fig = go.Figure()
                    
                    fig.add_trace(go.Scatter(
                        x=self.current_data[col1],
                        y=self.current_data[col2],
                        mode='markers',
                        marker=dict(
                            color=self.current_data[col1] if len(numeric_cols) > 2 else '#f97316',
                            size=8,
                            colorscale='Viridis',
                            showscale=len(numeric_cols) > 2,
                            colorbar=dict(title=col1)
                        ),
                        text=self.current_data.index,
                        hovertemplate=f"<b>{col1}</b>: %{{x}}<br><b>{col2}</b>: %{{y}}<extra></extra>"
                    ))
                    
                    # Add trend line
                    z = np.polyfit(self.current_data[col1].dropna(), 
                                  self.current_data[col2].dropna(), 1)
                    p = np.poly1d(z)
                    fig.add_trace(go.Scatter(
                        x=self.current_data[col1],
                        y=p(self.current_data[col1]),
                        mode='lines',
                        name='Trend',
                        line=dict(color='#ef4444', width=2, dash='dash')
                    ))
                    
                    fig.update_layout(
                        title=f"🔍 {col1} vs {col2}",
                        xaxis_title=col1,
                        yaxis_title=col2,
                        template="plotly_white",
                        height=500
                    )
                    
                    charts[f"scatter_{col1}_{col2}"] = json.dumps(fig, cls=PlotlyJSONEncoder)
        
        # 2. Box plots for categorical vs numeric
        for cat_col in self.data_info['categorical_columns'][:3]:
            for num_col in self.data_info['numeric_columns'][:2]:
                if self.current_data[cat_col].nunique() <= 10:
                    fig = go.Figure()
                    
                    for category in self.current_data[cat_col].unique():
                        category_data = self.current_data[
                            self.current_data[cat_col] == category
                        ][num_col].dropna()
                        
                        fig.add_trace(go.Box(
                            y=category_data,
                            name=str(category),
                            boxpoints='outliers'
                        ))
                    
                    fig.update_layout(
                        title=f"📦 {num_col} by {cat_col}",
                        xaxis_title=cat_col,
                        yaxis_title=num_col,
                        template="plotly_white",
                        height=400
                    )
                    
                    charts[f"box_{cat_col}_{num_col}"] = json.dumps(fig, cls=PlotlyJSONEncoder)
        
        return charts

# Initialize analyzer
analyzer = DataAnalyzer()

# API Routes
@app.route('/api/upload', methods=['POST'])
def upload_data():
    """Upload and analyze data"""
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'No file provided'}), 400
        
        file = request.files['file']
        if file.filename == '':
            return jsonify({'error': 'No file selected'}), 400
        
        # Read file content
        file_content = file.read().decode('utf-8')
        file_type = file.filename.split('.')[-1].lower()
        
        # Load and analyze data
        if analyzer.load_data(file_content, file_type):
            # Generate visualizations
            visualizations = analyzer.generate_visualizations()
            
            return jsonify({
                'success': True,
                'data_info': analyzer.data_info,
                'visualizations': visualizations,
                'sample_data': analyzer.current_data.head(10).to_dict('records')
            })
        else:
            return jsonify({'error': 'Failed to load data'}), 500
            
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/query', methods=['POST'])
def query_data():
    """Query data with AI"""
    try:
        data = request.get_json()
        query = data.get('query', '')
        api_type = data.get('api_type', 'openai')
        
        if not query:
            return jsonify({'error': 'No query provided'}), 400
        
        if analyzer.current_data is None:
            return jsonify({'error': 'No data loaded'}), 400
        
        # Get AI response
        response = get_ai_response(query, api_type)
        
        # Generate relevant visualizations for the query
        query_viz = generate_query_visualizations(query)
        
        return jsonify({
            'response': response,
            'visualizations': query_viz
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500

def get_ai_response(query, api_type):
    """Get AI response based on query and API type"""
    try:
        # Prepare data context for AI
        data_context = {
            'dataset_info': analyzer.data_info,
            'sample_data': analyzer.current_data.head(5).to_dict('records'),
            'columns': list(analyzer.current_data.columns),
            'numeric_columns': analyzer.data_info['numeric_columns'],
            'categorical_columns': analyzer.data_info['categorical_columns']
        }
        
        # Create prompt based on query type
        if api_type == 'openai' and OPENAI_API_KEY:
            return get_openai_response(query, data_context)
        elif api_type == 'gemini' and GEMINI_API_KEY:
            return get_gemini_response(query, data_context)
        elif api_type == 'groq' and GROQ_API_KEY:
            return get_groq_response(query, data_context)
        else:
            return get_fallback_response(query, data_context)
            
    except Exception as e:
        return f"Error getting AI response: {str(e)}"

def get_openai_response(query, data_context):
    """Get response from OpenAI"""
    try:
        import openai
        
        client = openai.OpenAI(api_key=OPENAI_API_KEY)
        
        prompt = f"""
        You are an expert real estate data analyst. Analyze the following query about the dataset:

        Query: {query}

        Dataset Context:
        - Total Records: {data_context['dataset_info']['rows']}
        - Columns: {data_context['columns']}
        - Numeric Columns: {data_context['numeric_columns']}
        - Categorical Columns: {data_context['categorical_columns']}
        
        Sample Data:
        {json.dumps(data_context['sample_data'], indent=2)}
        
        Provide a comprehensive analysis with:
        1. Direct answer to the query
        2. Key insights from the data
        3. Relevant statistics
        4. Recommendations
        5. Any trends or patterns identified
        
        Be specific and use actual data values when possible.
        """
        
        response = client.chat.completions.create(
            model="gpt-4",
            messages=[
                {"role": "system", "content": "You are an expert real estate data analyst."},
                {"role": "user", "content": prompt}
            ],
            max_tokens=1000,
            temperature=0.7
        )
        
    if hasattr(response, 'choices') and len(response.choices) > 0 and hasattr(response.choices[0], 'message'):
        return response.choices[0].message.content
    return "⚠️ Failed to generate summary due to API response format error."
        
    except Exception as e:
        return f"OpenAI API Error: {str(e)}"

def get_gemini_response(query, data_context):
    """Get response from Gemini"""
    try:
        import google.generativeai as genai
        
        genai.configure(api_key=GEMINI_API_KEY)
        model = genai.GenerativeModel('gemini-pro')
        
        prompt = f"""
        As a real estate data expert, analyze this query: {query}
        
        Dataset Information:
        - Records: {data_context['dataset_info']['rows']}
        - Columns: {data_context['columns']}
        - Numeric: {data_context['numeric_columns']}
        - Categorical: {data_context['categorical_columns']}
        
        Sample Data: {json.dumps(data_context['sample_data'], indent=2)}
        
        Provide detailed analysis with insights, statistics, and recommendations.
        """
        
        response = model.generate_content(prompt)
        return response.text
        
    except Exception as e:
        return f"Gemini API Error: {str(e)}"

def get_groq_response(query, data_context):
    """Get response from Groq"""
    try:
        from groq import Groq
        
        client = Groq(api_key=GROQ_API_KEY)
        
        prompt = f"""
        Analyze this real estate data query: {query}
        
        Dataset: {data_context['dataset_info']['rows']} records, {data_context['columns']}
        Numeric columns: {data_context['numeric_columns']}
        Categorical: {data_context['categorical_columns']}
        
        Sample: {json.dumps(data_context['sample_data'], indent=2)}
        
        Provide comprehensive analysis with specific insights and recommendations.
        """
        
        response = client.chat.completions.create(
            model="mixtral-8x7b-32768",
            messages=[
                {"role": "system", "content": "You are an expert real estate data analyst."},
                {"role": "user", "content": prompt}
            ],
            max_tokens=1000,
            temperature=0.7
        )
        
    if hasattr(response, 'choices') and len(response.choices) > 0 and hasattr(response.choices[0], 'message'):
        return response.choices[0].message.content
    return "⚠️ Failed to evaluate strategy due to API response format error."
        
    except Exception as e:
        return f"Groq API Error: {str(e)}"

def get_fallback_response(query, data_context):
    """Fallback response when APIs are not available"""
    responses = {
        'summary': f"📊 **Dataset Summary:**\n\nYour dataset contains {data_context['dataset_info']['rows']} records with {data_context['dataset_info']['columns']} columns. There are {len(data_context['numeric_columns'])} numeric columns and {len(data_context['categorical_columns'])} categorical columns available for analysis.",
        
        'average': f"📈 **Average Values:**\n\nThe numeric columns show various patterns. For detailed averages, I recommend uploading your data and using the visualization tools to explore specific metrics.",
        
        'trend': f"📊 **Trend Analysis:**\n\nBased on the data structure, I can identify potential trends in your real estate data. The visualization tools will help identify specific patterns over time.",
        
        'predict': f"🔮 **Predictive Insights:**\n\nWith your current dataset, predictive modeling could be applied to forecast various metrics. The AI tools can help identify leading indicators and patterns.",
        
        'default': f"🤖 **AI Analysis:**\n\nI've analyzed your query about '{query}' in the context of your real estate dataset. The data contains {data_context['dataset_info']['rows']} records across {data_context['dataset_info']['columns']} attributes. Key insights can be generated using the visualization tools and detailed analysis features."
    }
    
    query_lower = query.lower()
    for key, response in responses.items():
        if key in query_lower:
            return response
    
    return responses['default']

def generate_query_visualizations(query):
    """Generate specific visualizations based on query"""
    visualizations = {}
    
    query_lower = query.lower()
    
    if 'correlation' in query_lower or 'relationship' in query_lower:
        visualizations['correlation'] = analyzer.create_correlation_heatmap()
    
    elif 'distribution' in query_lower or 'spread' in query_lower:
        visualizations['distributions'] = analyzer.create_distribution_charts()
    
    elif 'trend' in query_lower or 'time' in query_lower or 'date' in query_lower:
        visualizations['timeseries'] = analyzer.create_time_series_analysis()
    
    elif 'categorical' in query_lower or 'category' in query_lower:
        visualizations['categorical'] = analyzer.create_categorical_analysis()
    
    else:
        # Return overview for general queries
        visualizations['overview'] = analyzer.create_overview_chart()
    
    return visualizations

@app.route('/api/sample_data/<dataset_type>')
def get_sample_data(dataset_type):
    """Get sample real estate datasets"""
    if dataset_type == 'properties':
        data = generate_property_sample()
    elif dataset_type == 'tenants':
        data = generate_tenant_sample()
    elif dataset_type == 'payments':
        data = generate_payment_sample()
    else:
        return jsonify({'error': 'Invalid dataset type'}), 400
    
    return jsonify(data)

def generate_property_sample():
    """Generate sample property data"""
    import random
    
    properties = []
    types = ['Apartment', 'House', 'Condo', 'Townhouse', 'Studio']
    statuses = ['Available', 'Occupied', 'Maintenance', 'Reserved']
    
    for i in range(100):
        properties.append({
            'id': i + 1,
            'address': f"{100 + i} Main St",
            'type': random.choice(types),
            'bedrooms': random.randint(1, 5),
            'bathrooms': random.randint(1, 3),
            'sqft': random.randint(600, 3000),
            'rent': random.randint(1000, 5000),
            'status': random.choice(statuses),
            'year_built': random.randint(1990, 2023),
            'neighborhood': random.choice(['Downtown', 'Suburbs', 'Waterfront', 'City Center']),
            'parking': random.choice(['Yes', 'No']),
            'pet_friendly': random.choice(['Yes', 'No'])
        })
    
    return properties

def generate_tenant_sample():
    """Generate sample tenant data"""
    import random
    
    tenants = []
    statuses = ['Active', 'Inactive', 'Pending', 'Expired']
    
    for i in range(50):
        tenants.append({
            'id': i + 1,
            'name': f"Tenant {i + 1}",
            'email': f"tenant{i + 1}@example.com",
            'phone': f"555-01{i:03d}",
            'property_id': random.randint(1, 100),
            'lease_start': f"2023-{random.randint(1,12):02d}-01",
            'lease_end': f"2024-{random.randint(1,12):02d}-01",
            'monthly_rent': random.randint(1000, 5000),
            'status': random.choice(statuses),
            'payment_history': random.choice(['Excellent', 'Good', 'Fair', 'Poor']),
            'credit_score': random.randint(600, 850)
        })
    
    return tenants

def generate_payment_sample():
    """Generate sample payment data"""
    import random
    
    payments = []
    statuses = ['Paid', 'Pending', 'Overdue', 'Partial']
    methods = ['Bank Transfer', 'Check', 'Cash', 'Online', 'Auto-debit']
    
    for i in range(200):
        due_date = f"2024-{random.randint(1,12):02d}-{random.randint(1,28):02d}"
        payment_date = due_date if random.random() > 0.3 else None
        
        payments.append({
            'id': i + 1,
            'tenant_id': random.randint(1, 50),
            'property_id': random.randint(1, 100),
            'amount': random.randint(1000, 5000),
            'due_date': due_date,
            'payment_date': payment_date,
            'status': random.choice(statuses),
            'payment_method': random.choice(methods),
            'late_fee': random.randint(0, 200) if payment_date and payment_date > due_date else 0
        })
    
    return payments

if __name__ == '__main__':
    print("🚀 Starting RENTIVA.ai Data Analysis Backend...")
    print(f"📊 OpenAI API: {'✅' if OPENAI_API_KEY else '❌'}")
    print(f"🧠 Gemini API: {'✅' if GEMINI_API_KEY else '❌'}")
    print(f"⚡ Groq API: {'✅' if GROQ_API_KEY else '❌'}")
    
    app.run(debug=True, host='0.0.0.0', port=5000)
