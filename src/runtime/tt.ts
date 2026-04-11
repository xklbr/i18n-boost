export function tt(key: string, defaultText?: string): string {
  if (defaultText !== undefined) return defaultText;
  const segment = key.includes('.') ? key.split('.').pop()! : key;
  return camelCaseToSentence(segment);
}

// NOTE: intentional copy of key-utils.camelCaseToSentence.
// tt.ts must remain zero-dependency; keep both copies in sync manually.
function camelCaseToSentence(str: string): string {
  const spaced = str.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}
