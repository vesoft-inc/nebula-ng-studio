import { createFileRoute, useRouter } from '@tanstack/react-router';
import { GraphInfo } from '@nebula-contrib/studio-ui-internal/schema';
export const Route = createFileRoute('/_app/_schema/schema-manager/graphs/$graphName')({
  staticData: { schemaSelection: 'graph' },
  component: Page,
});
function Page() {
  const { graphName } = Route.useParams();
  const router = useRouter();
  return <GraphInfo key={graphName} graphName={graphName} onBack={() => router.history.back()} />;
}
