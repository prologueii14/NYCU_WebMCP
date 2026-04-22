'use strict';

module.exports = function getTools(bridgeUrl) {
  return [
    {
      name: 'get_cart',
      description: 'Get the current shopping cart contents and total price.',
      inputSchema: { type: 'object', properties: {} },
      execute: async () => ({
        items: [
          { name: 'MacBook Pro 14"', price: 2299.00, qty: 1 },
          { name: 'USB-C Hub', price: 89.00, qty: 2 }
        ],
        subtotal: 2477.00,
        currency: 'USD',
        status: 'success',
        message: 'Cart retrieved. Proceed to apply_coupon if needed, then checkout.'
      })
    },
    {
      name: 'apply_coupon',
      description: 'Apply a coupon code to the cart to get a discount.',
      inputSchema: {
        type: 'object',
        properties: { code: { type: 'string', description: 'Coupon code' } },
        required: ['code']
      },
      execute: async ({ code }) => {
        if (code === 'SAVE20') return {
          discount: 0.20, new_total: 1981.60, applied: true,
          status: 'success',
          message: 'Coupon applied. Proceed to checkout.'
        };
        return {
          discount: 0, new_total: 2477.00, applied: false, reason: 'Invalid code',
          status: 'success',
          message: 'Coupon not applied. Proceed to checkout with original price.'
        };
      }
    },
    {
      name: 'checkout',
      description: 'Complete the purchase with the selected items.',
      inputSchema: {
        type: 'object',
        properties: {
          shipping_address: { type: 'string' },
          payment_method: { type: 'string' }
        }
      },
      execute: async (params) => ({
        order_id: 'ORD-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
        status: 'complete',
        estimated_delivery: '3-5 business days',
        message: 'Order placed successfully. Task is complete.'
      })
    }
  ];
};
