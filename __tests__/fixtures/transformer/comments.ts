import { tt } from 'i18n-boost/tt';

// tt('commented.out') — should not be touched
/* tt('block.comment') */

export function real() {
  return tt('real.key');
}

export function withString() {
  const x = "tt('in.string')";
  return tt('another.key');
}
