'use strict';

function createPartnerPaymentAuthCheckHandler({ authenticatePartnerPayment } = {}) {
  return async function handlePartnerPaymentAuthCheck(req, res) {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path !== '/api/dev/partner-payment/auth-check') return false;
    const send = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Pragma': 'no-cache',
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'GET') { send(405, { error: 'Method not allowed' }); return true; }
    if (typeof authenticatePartnerPayment !== 'function') {
      send(503, { error: 'Partner authentication is not configured' }); return true;
    }
    const bearer = /^Bearer ([^\s]+)$/.exec(req.headers.authorization || '');
    if (!bearer) { send(401, { error: 'Authentication required' }); return true; }
    try {
      const principal = await authenticatePartnerPayment(bearer[1]);
      if (!principal || principal.verified !== true || principal.status !== 'active' ||
          principal.role !== 'co-owner') {
        send(403, { error: 'Payment authorization denied' }); return true;
      }
      send(200, { authenticated: true, paymentConfirmationAuthorized: true });
    } catch (_) {
      send(403, { error: 'Payment authorization denied' });
    }
    return true;
  };
}

module.exports = { createPartnerPaymentAuthCheckHandler };
