// Keys with values that contain interpolation markers
const a = tt('greeting', 'Hello {{name}}');
const b = tt('itemCount', '{count, plural, one {# item} other {# items}}');
