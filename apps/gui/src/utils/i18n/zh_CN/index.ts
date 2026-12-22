import { zh_CN } from '@nebula-contrib/studio-ui-internal/locales';
import gui from './gui';

const resource = { ...zh_CN, gui };
export type Resource = typeof resource;
export default resource;
