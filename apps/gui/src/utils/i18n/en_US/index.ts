import { en_US } from '@nebula-contrib/studio-ui-internal/locales';
import gui from './gui';

const resource = { ...en_US, gui };
export type Resource = typeof resource;
export default resource;
