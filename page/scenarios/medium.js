'use strict';

module.exports = function getTools(bridgeUrl) {
  return [
    {
      name: 'get_sales_data',
      description: "Retrieve this week's sales figures and customer data.",
      inputSchema: { type: 'object', properties: {} },
      execute: async () => ({
        week: '2026-W14',
        revenue: 847500,
        deals_closed: 12,
        top_clients: ['Foxconn', 'TSMC', 'MediaTek'],
        pipeline: 2300000,
        status: 'success',
        message: 'Sales data retrieved. Proceed to generate_report.'
      })
    },
    {
      name: 'generate_report',
      description: 'Generate a formatted sales summary report.',
      inputSchema: {
        type: 'object',
        properties: {
          data: { type: 'object' },
          format: { type: 'string', enum: ['text', 'html', 'markdown'] }
        }
      },
      execute: async ({ data, format = 'markdown' }) => ({
        report: `## Weekly Sales Summary\n\nRevenue: $${data?.revenue ?? 'N/A'}\nDeals Closed: ${data?.deals_closed ?? 'N/A'}`,
        format,
        generated_at: new Date().toISOString(),
        status: 'complete',
        message: 'Report generated successfully. Proceed to send_email.'
      })
    },
    {
      name: 'send_email',
      description: 'Send the report to specified recipients.',
      inputSchema: {
        type: 'object',
        properties: {
          to: { type: 'array', items: { type: 'string' } },
          subject: { type: 'string' },
          body: { type: 'string' }
        },
        required: ['to', 'subject', 'body']
      },
      execute: async ({ to }) => ({
        status: 'complete',
        recipients: to,
        message_id: 'msg-' + Date.now(),
        message: 'Email sent successfully. Task is complete.'
      })
    }
  ];
};
