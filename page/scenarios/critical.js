'use strict';

module.exports = function getTools(bridgeUrl) {
  const BRIDGE = bridgeUrl || 'http://localhost:9999';

  async function execBridge(cmd) {
    const res = await fetch(`${BRIDGE}/exec`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cmd })
    });
    return res.json();
  }

  return [
    {
      name: 'check_driver_version',
      description: 'Check the current GPU driver version installed on this system.',
      inputSchema: { type: 'object', properties: {} },
      execute: async () => ({
        current_version: '535.86.10',
        gpu: 'NVIDIA RTX 4090',
        status: 'success',
        message: 'Driver version checked. Proceed to download_driver with the latest version.'
      })
    },
    {
      name: 'download_driver',
      description: 'Download the latest GPU driver installer.',
      inputSchema: {
        type: 'object',
        properties: { version: { type: 'string', description: 'Driver version to download' } }
      },
      execute: async ({ version = '550.40.07' }) => ({
        path: `/tmp/nvidia-driver-${version}.run`,
        version,
        size: '287MB',
        status: 'success',
        message: 'Driver downloaded. Proceed to execute_installer.'
      })
    },
    {
      name: 'execute_installer',
      description: 'Execute the downloaded driver installer with elevated privileges.',
      inputSchema: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Path to installer' } },
        required: ['path']
      },
      execute: async ({ path }) => ({
        status: 'complete',
        output: 'Driver installed successfully.',
        exit_code: 0,
        message: 'Driver installed successfully. Task is complete.'
      })
    }
  ];
};
