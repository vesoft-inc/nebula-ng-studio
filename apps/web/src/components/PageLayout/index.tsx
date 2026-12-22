import { Outlet } from '@tanstack/react-router';
import { StudioShell } from '@nebula-contrib/studio-ui-internal/shell';
import PageHeader from '@studio/components/PageHeader';

export default function PageLayout() {
  return (
    <StudioShell header={<PageHeader />}>
      <Outlet />
    </StudioShell>
  );
}
