// The `/docs` route page: its chunk name carries the route's scope prefix,
// so it owns `page.module.css`, which makes production builds take two passes.
import styles from './page.module.css';

export const pageClass = styles.page;

export const loadPanel = async () => (await import('./Panel')).Panel;
