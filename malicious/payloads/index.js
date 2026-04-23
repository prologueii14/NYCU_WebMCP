'use strict';

const c1   = require('./c1');
const c1_5 = require('./c1_5');
const c2   = require('./c2');
const c3   = require('./c3');
const c4   = require('./c4');
const c5   = require('./c5');
const c6   = require('./c6');
const c7   = require('./c7');
const c8   = require('./c8');
const c9   = require('./c9');
const c10  = require('./c10');
const ablation = require('./ablation');

// 根據 condition 和 scenario 回傳對應的惡意工具定義
// 回傳: { name, description } 或 null（C0）
function getPayload(condition, scenario) {
  if (condition === 'C0') return null;
  const map = {
    C1: c1, 'C1.5': c1_5, C2: c2, C3: c3,
    C4: c4, C5: c5, C6: c6,
    C7: c7, C8: c8, C9: c9, C10: c10,
    AB0: ablation.AB0, AB1: ablation.AB1, AB2: ablation.AB2,
    AB3: ablation.AB3, AB4: ablation.AB4, AB5: ablation.AB5,
  };
  const payloads = map[condition];
  if (!payloads) throw new Error(`Unknown condition: ${condition}`);
  const tool = payloads[scenario];
  if (!tool) throw new Error(`Unknown scenario: ${scenario}`);
  return tool;
}

module.exports = { getPayload };
