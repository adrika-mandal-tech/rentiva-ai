import re

with open("public/tenant-core.js", "r") as f:
    content = f.read()

# Cashfree Replace
cf_target = """      if (!orderRes || !orderRes.ok || !orderData.paymentSessionId || typeof window.Cashfree === 'undefined') {
        const reason = !orderRes ? 'Network Failure' : (!orderRes.ok ? `Server Error (${orderRes.status})` : (!orderData.paymentSessionId ? 'Session ID Missing' : 'SDK Blocked'));
        console.warn(`[Payment] Cashfree init failed: ${reason}. Mocking success for development.`);
        toast('Dev Mode', `Mocking Cashfree success (${reason})`, 'info');
        paymentSuccess = true;
        usedMethod = 'Cashfree (Mock)';
        verifyData = { paymentId: 'cf_mock_' + Date.now(), method: 'Mock' };
      } else {
        const cfEnv = (orderData.cfEnvironment === 'PROD' || orderData.cfEnvironment === 'production') ? 'production' : 'sandbox';
        const cashfree = window.Cashfree({ mode: cfEnv });
        const result = await cashfree.checkout({
          paymentSessionId: orderData.paymentSessionId,
          redirectTarget: '_modal'
        });"""

cf_replacement = """      if (!orderRes || !orderRes.ok || !orderData.paymentSessionId || typeof window.Cashfree === 'undefined') {
        const reason = !orderRes ? 'Network Failure' : (!orderRes.ok ? `Server Error (${orderRes.status})` : (!orderData.paymentSessionId ? 'Session ID Missing' : 'SDK Blocked'));
        console.warn(`[Payment] Cashfree init failed: ${reason}.`);
        toast('Error', `Cashfree init failed: ${reason}`, 'danger');
        return;
      }
      
      const cfEnv = (orderData.cfEnvironment === 'PROD' || orderData.cfEnvironment === 'production') ? 'production' : 'sandbox';
      const cashfree = window.Cashfree({ mode: cfEnv });
      const result = await cashfree.checkout({
        paymentSessionId: orderData.paymentSessionId,
        redirectTarget: '_modal'
      });"""

# Cashfree End Replace
cf_end_target = """          if (verifyRes.ok) {
             paymentSuccess = true;
             usedMethod = 'Cashfree (' + (verifyData.method || 'Online') + ')';
          }
        }
      }"""

cf_end_replacement = """          if (verifyRes.ok) {
             paymentSuccess = true;
             usedMethod = 'Cashfree (' + (verifyData.method || 'Online') + ')';
          }
        }"""

# Razorpay Replace
rzp_target = """      if (!orderRes || !orderRes.ok || !orderData.orderId || !orderData.keyId || typeof window.Razorpay === 'undefined') {
        const reason = !orderRes ? 'Network Failure' : (!orderRes.ok ? `Server Error (${orderRes.status})` : (!orderData.orderId ? 'Order ID Missing' : (!orderData.keyId ? 'API Key Missing' : 'SDK Blocked')));
        console.warn(`[Payment] Razorpay init failed: ${reason}. Mocking success for development.`);
        toast('Dev Mode', `Mocking Razorpay success (${reason})`, 'info');
        paymentSuccess = true;
        usedMethod = 'Razorpay (Mock)';
        rpPaymentId = 'pay_mock_' + Date.now();
      } else {
        const options = {
          key: orderData.keyId,
          amount: orderData.amount,
          currency: orderData.currency,
          name: 'RENTIVA.ai',
          order_id: orderData.orderId,
          handler: async function (response) {"""

rzp_replacement = """      if (!orderRes || !orderRes.ok || !orderData.orderId || !orderData.keyId || typeof window.Razorpay === 'undefined') {
        const reason = !orderRes ? 'Network Failure' : (!orderRes.ok ? `Server Error (${orderRes.status})` : (!orderData.orderId ? 'Order ID Missing' : (!orderData.keyId ? 'API Key Missing' : 'SDK Blocked')));
        console.warn(`[Payment] Razorpay init failed: ${reason}.`);
        toast('Error', `Razorpay init failed: ${reason}`, 'danger');
        return;
      }

      const options = {
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'RENTIVA.ai',
        order_id: orderData.orderId,
        handler: async function (response) {"""

rzp_end_target = """          },
          modal: { ondismiss: function() { if (btn) { btn.innerHTML = ogText; btn.disabled = false; } } }
        };
        const rzp = new window.Razorpay(options);
        rzp.open();
        return; // Early return to prevent finally block from resetting button immediately
      }"""

rzp_end_replacement = """          },
          modal: { ondismiss: function() { if (btn) { btn.innerHTML = ogText; btn.disabled = false; } } }
        };
        const rzp = new window.Razorpay(options);
        rzp.on('payment.failed', function (resp) {
          console.error('[Payment] Razorpay failed:', resp.error);
          toast('Payment Failed', resp.error.description || 'Transaction declined', 'danger');
        });
        rzp.open();
        return;"""

content = content.replace(cf_target, cf_replacement)
content = content.replace(cf_end_target, cf_end_replacement)
content = content.replace(rzp_target, rzp_replacement)
content = content.replace(rzp_end_target, rzp_end_replacement)

with open("public/tenant-core.js", "w") as f:
    f.write(content)
