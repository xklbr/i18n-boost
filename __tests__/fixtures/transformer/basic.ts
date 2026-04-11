import { tt } from 'i18n-boost/tt';

export function greet(name: string) {
  return tt('greeting', 'Hello');
}

export function goodbye() {
  return tt('farewell.message');
}
