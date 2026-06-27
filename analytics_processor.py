import sys
import json
import pandas as pd
from datetime import datetime

def analyze_data(input_json):
    try:
        data = json.loads(input_json)
        payments = data.get('payments', [])
        maintenance = data.get('maintenance', [])
        
        if not payments:
            return "No payment data available for deep analysis. Start recording transactions to see trends."

        # Process Payments
        df_payments = pd.DataFrame(payments)
        
        # Determine correct date field (createdAt or paidAt)
        date_col = 'createdAt' if 'createdAt' in df_payments.columns else ('paidAt' if 'paidAt' in df_payments.columns else None)
        if date_col:
            df_payments[date_col] = pd.to_datetime(df_payments[date_col], errors='coerce')
            df_payments = df_payments.dropna(subset=[date_col])
        else:
            return "Unable to process payment dates for analysis."

        # Amount is already in Rupees in current Firestore seeding
        if 'amount' not in df_payments.columns:
            return "Amount field missing in payment records."
            
        # Monthly grouping
        df_payments['month'] = df_payments[date_col].dt.strftime('%Y-%m')
        monthly_revenue = df_payments.groupby('month')['amount'].sum().sort_index()
        total_rev = df_payments['amount'].sum()
        avg_rev = monthly_revenue.mean() if not monthly_revenue.empty else 0
        
        # Trend calculation
        if len(monthly_revenue) > 1:
            growth = ((monthly_revenue.iloc[-1] - monthly_revenue.iloc[-2]) / monthly_revenue.iloc[-2]) * 100 if monthly_revenue.iloc[-2] != 0 else 0
            trend_msg = f"Your revenue grew by {growth:.1f}% since last month." if growth >= 0 else f"Your revenue dipped by {abs(growth):.1f}% since last month."
        else:
            trend_msg = "Steady revenue streams observed."

        # Maintenance insights
        df_maint = pd.DataFrame(maintenance)
        if not df_maint.empty:
            open_count = len(df_maint[df_maint['status'] != 'completed']) if 'status' in df_maint.columns else 0
            maint_msg = f"There are {open_count} pending maintenance issues."
        else:
            maint_msg = "No maintenance issues reported recently."

        # Final Summary
        summary = (
            f"📊 **AI Financial Intelligence**\n\n"
            f"Total Revenue collected: **₹{total_rev:,.2f}**. {trend_msg}\n"
            f"Average monthly collection: **₹{avg_rev:,.2f}**.\n\n"
            f"🏠 **Property Health**\n"
            f"{maint_msg} Regular maintenance helps maintain property value."
        )
        return summary

    except Exception as e:
        return f"Analysis Engine Note: Data insufficient for deep processing. ({str(e)})"

if __name__ == "__main__":
    if len(sys.argv) > 1:
        input_data = sys.argv[1]
        print(analyze_data(input_data))
    else:
        print("No input data provided.")
