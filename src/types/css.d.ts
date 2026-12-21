// Custom properties are set from the page in a few places (how far a ring is filled, where a confetti
// piece lands): `style={{ '--p': 0.4 }}`. React's types do not know about them.
import 'react';

declare module 'react' {
  interface CSSProperties {
    [property: `--${string}`]: string | number | undefined;
  }
}
