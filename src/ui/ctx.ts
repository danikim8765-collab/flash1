import type { UIHost } from './contract';
import type { Nav, Page } from './nav';
import type { Profile } from './profile';
/** What every screen needs. */
export interface Ctx {
  readonly host: UIHost; readonly nav: Nav; readonly profile: Profile;
  save(): void;
  /** replace the current screen */
  open(p: Page): void;
  main(): void; season(): void; settings(back: () => void): void; controls(back: () => void): void; help(back: () => void): void;
  /** a phone or tablet without keyboard */
  readonly touchOnly: boolean;
}
