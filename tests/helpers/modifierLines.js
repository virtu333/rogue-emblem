// What a rung's rules say, as plain lines (DifficultyEngine.modifierRules).
import { modifierRules } from '../../src/engine/DifficultyEngine.js';

export const modifierLines = (...args) => modifierRules(...args).map((rule) => rule.text);
