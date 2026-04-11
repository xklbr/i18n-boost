import { tt } from 'i18n-boost/tt';

export function App(): string {
  return tt('app.greeting', 'Hello World');
}
