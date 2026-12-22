import { Outlet } from '@tanstack/react-router';
import { StudioShell } from '@nebula-contrib/studio-ui-internal/shell';
import PageHeader from '../PageHeader';
import LoginModal from '../LoginModal';

export default function PageLayout() {
  return (
    <StudioShell header={<PageHeader />} overlays={<LoginModal />}>
      <Outlet />
    </StudioShell>
  );
}
