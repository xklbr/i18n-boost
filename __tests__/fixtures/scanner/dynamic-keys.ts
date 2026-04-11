// Dynamic key — should NOT be captured (not a string literal)
const key = 'dynamic';
const a = tt(key);
// This is fine (string literal)
const b = tt('staticKey');
