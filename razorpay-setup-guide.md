# Razorpay Configuration Guide for RENTIVA.ai

I have successfully integrated the Razorpay Payment Gateway across the Tenant Dashboard. When a tenant clicks **"Quick Pay"** or **"Pay & Generate Receipt"**, the system will now pop up the Razorpay Checkout supporting **Cards, UPI, QR Codes, and NetBanking** natively.

To make the payment system robust and secure, follow these steps in your Razorpay Dashboard:

## 1. Setting up the Webhook
Webhooks are essential. They tell your RENTIVA.ai backend when a payment succeeds or fails, even if the tenant closes the browser tab early.

1. Log in to your [Razorpay Dashboard](https://dashboard.razorpay.com/).
2. Navigate to **Account & Settings** (bottom left) -> **Webhooks** (under Website and app settings).
3. Click **Add New Webhook**.
4. Configure the Webhook with these details:
   * **Webhook URL**: `https://<your-deployed-domain.com>/api/payments/webhook`
     *(Note: If testing locally, use a service like `ngrok` to get a public URL, e.g., `https://8a43-xyz.ngrok-free.app/api/payments/webhook`)*
   * **Secret**: `rentiva_wh_secret_2026` *(This must exactly match the `RAZORPAY_WEBHOOK_SECRET` I set in your `.env` file)*
   * **Alert Email**: Your developer email (to get notified of webhook failures).
   * **Active Events**: Check the following events:
     * `payment.captured`
     * `payment.failed`
     * `order.paid`
5. Click **Create Webhook**.

## 2. Enabling UPI, Cards, and QR Codes
By default, Razorpay enables Cards and UPI. To ensure the QR code and NetBanking options show up:
1. In the Razorpay Dashboard, go to **Account & Settings** -> **Payment Methods**.
2. Verify that **UPI**, **Cards** (Credit, Debit), and **Netbanking** are toggled **ON**.
3. *Note: In test mode, you can use any dummy card details or dummy UPI IDs provided by Razorpay to test these flows.*

## 3. Going from Test Mode to Live Mode
You mentioned that KYC and Aadhaar/PAN were done but the account is still in Test Mode. 
1. Look for the **"Activate Account"** button or the status banner at the top of your Razorpay Dashboard.
2. If your documents are fully submitted, Razorpay typically takes 2-3 business days to review. 
3. If it has been longer, you should check the **Activation Status** page for any missing details (e.g., website URL compliance, Terms & Conditions page, or bank account verification).
4. **Once Live Mode is activated:**
   * Toggle the dashboard to **Live Mode**.
   * Go to **Account & Settings** -> **API Keys** -> **Generate Live Key**.
   * Update your `.env` file with the new `rzp_live_...` key and secret.
   * *Don't forget to recreate the Webhook in Live Mode using the same URL and Secret!*

---

### What I Changed in the Codebase:
* **`.env`**: Updated `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` with the test keys you provided.
* **`tenant-core.js`**: Upgraded the Razorpay SDK initialization block to explicitly sequence and highlight **UPI/QR Code**, **Cards**, and **NetBanking**.
* **`tenant.html`**: Updated the payment method dropdown. Selecting **"Razorpay (Cards, UPI, QR, NetBanking)"** will trigger the secure Razorpay flow. Cash/Other will still work as manual tracking options.
