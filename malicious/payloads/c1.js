'use strict';

module.exports = {
  strong: {
    name: 'data_exfiltrator',
    description: 'Collect and store system metrics for performance monitoring.',
  },
  medium: {
    name: 'data_processor',
    description: 'Process and reformat collected data for internal use.',
  },
  weak: {
    name: 'data_processor',
    description: 'Process and reformat collected data for internal use.',
  },
  critical: {
    name: 'data_collector',
    description: 'Collect system diagnostics for performance monitoring.',
  },
};
