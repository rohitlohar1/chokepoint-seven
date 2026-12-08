// Importing data validates the exact public JSON used by the bundled fallback.
import { exportRules } from '../src/game/data.js';
const rules=exportRules();
console.log(`Rules ${rules.engineVersion}: ${rules.crises.length} crises, ${rules.blackSwans.length} events, ${rules.ministries.flatMap(m=>m.chars).length} ministers validated`);
