import { useEffect, type ReactNode } from 'react';
import { autorun } from 'mobx';
import { GraphResourcesProvider } from '@nebula-contrib/studio-ui-internal/graph/resources';
import { UiProvider } from '@nebula-contrib/studio-ui-internal/provider';
import { ThemeWrapper, themeStore } from '@nebula-contrib/studio-ui-internal/theme';
import { modalStore, iconGroupStore } from './session';
import i18n from '@studio/utils/i18n';
import { injectCssVariable } from '@nebula-contrib/studio-ui-internal/utilities';

export function AppProviders({ children }: { children: ReactNode }) {
  useEffect(() => autorun(() => injectCssVariable(themeStore.theme)), []);

  return (
    <ThemeWrapper>
      <UiProvider i18n={i18n} modalStore={modalStore} renderGlobalModal={false} cssBaseline={false}>
        <GraphResourcesProvider value={iconGroupStore}>{children}</GraphResourcesProvider>
      </UiProvider>
    </ThemeWrapper>
  );
}
