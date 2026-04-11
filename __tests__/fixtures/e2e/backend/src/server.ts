import { tt } from 'i18n-boost/tt';

export function getWelcomeMessage(): string {
  return tt('server.welcome', 'Welcome to the API');
}

export function getNotFoundMessage(): string {
  return tt('server.notFound', 'Resource not found');
}
