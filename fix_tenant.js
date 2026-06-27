const fs = require('fs');

let content = fs.readFileSync('public/tenant-core.js', 'utf8');

// Replace Cashfree mock logic with real error handling and SDK checkout
const cfOld = `      if (!orderRes || !orderRes.ok || !orderData.paymentSessionId || typeof window.Cashfree === 'undefined') {
        const reason = !orderRes ? 'Network Failure' : (!orderRes.ok ? \`Server Error (\${orderRes.status})\` : (!orderData.paymentSessionId ? 'Session ID Missing' : 'SDK Blocked'));
        console.warn(\`[Payment] Cashfree init failed: \${reason}. Mocking success for development.\`);
        toast('Dev Mode', \`Mocking Cashfree success (\${reason})\`, 'info');
        paymentSuccess = true;
        usedMethod = 'Cashfree (Mock)';
        verifyData = { paymentId: 'cf_mock_' + Date.now(), method: 'Mock' };
      } else {
        const cfEnv = (orderData.cfEnvironment === 'PROD' || orderData.cfEnvironment === 'production') ? 'production' : 'sandbox';
        const cashfree = window.Cashfree({ mode: cfEnv });
        const result = await cashfree.checkout({
          paymentSessionId: orderData.paymentSessionId,
          redirectTarget: '_modal'
        });`;

const cfNew = `      if (!orderRes || !orderRes.ok || !orderData.paymentSessionId || typeof window.Cashfree === 'undefined') {
        const reason = !orderRes ? 'Network Failure' : (!orderRes.ok ? \`Server Error (\${orderRes.status})\` : (!orderData.paymentSessionId ? 'Session ID Missing' : 'SDK Blocked'));
        console.warn(\`[Payment] Cashfree init failed: \${reason}.\`);
        toast('Error', \`Cashfree init failed: \${reason}\`, 'danger');
        return;
      }
      
      const cfEnv = (orderData.cfEnvironment === 'PROD' || orderData.cfEnvironment === 'production') ? 'production' : 'sandbox';
      const cashfree = window.Cashfree({ mode: cfEnv });
      const result = await cashfree.checkout({
        paymentSessionId: orderData.paymentSessionId,
        redirectTarget: '_modal'
      });`;

// Remove the matching closing brace for the `else` block
const cfEndOld = `          if (verifyRes.ok) {
             paymentSuccess = true;
             usedMethod = 'Cashfree (' + (verifyData.method || 'Online') + ')';
          }
        }
      }`;

const cfEndNew = `          if (verifyRes.ok) {
             paymentSuccess = true;
             usedMethod = 'Cashfree (' + (verifyData.method || 'Online') + ')';
          }
        }`;

// Replace Razorpay mock logic
const rzpOld = `      if (!orderRes || !orderRes.ok || !orderData.orderId || !orderData.keyId || typeof window.Razorpay === 'undefined') {
        const reason = !orderRes ? 'Network Failure' : (!orderRes.ok ? \`Server Error (\${orderRes.status})\` : (!orderData.orderId ? 'Order ID Missing' : (!orderData.keyId ? 'API Key Missing' : 'SDK Blocked')));
        console.warn(\`[Payment] Razorpay init failed: \${reason}. Mocking success for development.\`);
        toast('Dev Mode', \`Mocking Razorpay success (\${reason})\`, 'info');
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
          handler: async function (response) {`;

const rzpNew = `      if (!orderRes || !orderRes.ok || !orderData.orderId || !orderData.keyId) {
        const reason = !orderRes ? 'Network Failure' : (!orderRes.ok ? \`Server Error (\${orderRes.status})\` : 'Order/Key ID Missing');
        console.warn(\`[Payment] Razorpay init failed: \${reason}.\`);
        toast('Error', \`Failed to initialize Razorpay: \${reason}\`, 'danger');
        return;
      }
      if (typeof window.Razorpay === 'undefined') {
        toast('Error', 'Razorpay SDK failed to load. Check your connection or adblocker.', 'danger');
        return;
      }

      const options = {
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'RENTIVA',
        description: \`Rent payment for \${monthKey}\`,
        order_id: orderData.orderId,
        prefill: {
          name: state.profile.name || 'Tenant',
          email: window.auth?.currentUser?.email || 'tenant@example.com',
          contact: '9999999999'
        },
        theme: { color: '#f97316' },
        handler: async function (response) {`;

const rzpEndOld = `          },
          modal: { ondismiss: function() { if (btn) { btn.innerHTML = ogText; btn.disabled = false; } } }
        };
        const rzp = new window.Razorpay(options);
        rzp.open();
        return; // Early return to prevent finally block from resetting button immediately
      }`;

const rzpEndNew = `          },
          modal: { ondismiss: function() { if (btn) { btn.innerHTML = ogText; btn.disabled = false; } } }
        };
        const rzp = new window.Razorpay(options);
        rzp.on('payment.failed', function (resp) {
          console.error('[Payment] Razorpay failed:', resp.error);
          toast('Payment Failed', resp.error.description || 'Transaction declined', 'danger');
        });
        rzp.open();
        return;`;

content = content.replace(cfOld, cfNew);
content = content.replace(cfEndOld, cfEndNew);
content = content.replace(rzpOld, rzpNew);
content = content.replace(rzpEndOld, rzpEndNew);

fs.writeFileSync('public/tenant-core.js', content);
