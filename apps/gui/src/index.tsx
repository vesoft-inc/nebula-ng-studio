import '@nebula-contrib/studio-ui-internal/styles.css';
import { UiProvider } from '@nebula-contrib/studio-ui-internal/provider';
import { StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { GlobalModal } from '@nebula-contrib/studio-ui-internal/modal';
import { ThemeWrapper, themeStore } from '@nebula-contrib/studio-ui-internal/theme';
import { createGuiRouter } from './app/router';
import { autorun } from 'mobx';
import { modalStore } from './stores/session';
import i18n from '@gui/utils/i18n';
import { injectCssVariable } from '@nebula-contrib/studio-ui-internal/utilities';
import { PageLoading } from '@nebula-contrib/studio-ui-internal';

const PageRoot = ({ router }: { router: ReturnType<typeof createGuiRouter>['router'] }) => {
  useEffect(() => {
    return autorun(() => {
      injectCssVariable(themeStore.theme);
    });
  }, []);

  return (
    <StrictMode>
      <ThemeWrapper>
        <UiProvider i18n={i18n} modalStore={modalStore} renderGlobalModal={false} cssBaseline={false}>
          <Suspense fallback={<PageLoading />}>
            <RouterProvider router={router} />
            <GlobalModal store={modalStore} />
          </Suspense>
        </UiProvider>
      </ThemeWrapper>
    </StrictMode>
  );
};

const application = createGuiRouter();
const rootElement = document.getElementById('guiApp');
const root = import.meta.hot?.data?.root || createRoot(rootElement!);
import.meta.hot?.dispose(() => {
  application.dispose();
  import.meta.hot!.data.root = root;
});
root.render(<PageRoot router={application.router} />);
