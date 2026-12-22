import { useNavigate } from '@tanstack/react-router';
import { SchemaEditor } from '@nebula-contrib/studio-ui-internal/schema-editor';
import { GraphTypeBuildMode } from '@nebula-contrib/studio-ui-internal/schema/types';
import { schemaStore } from '@studio/app/session';

export function EditorPage(props: { mode: GraphTypeBuildMode; graphTypeName?: string; sketchId?: number }) {
  const navigate = useNavigate();
  const list = () => {
    void navigate({ to: '/schema-manager/graphtype' });
  };
  const view = (graphTypeName: string) => {
    void navigate({ to: '/schema-manager/graphtype/view/$graphTypeName', params: { graphTypeName }, replace: true });
  };
  const saved = (graphTypeName: string) => {
    if (props.mode !== GraphTypeBuildMode.Edit) return list();
    if (graphTypeName !== props.graphTypeName) {
      void schemaStore.updateGraphTypesBySchema().catch(() => {});
    }
    view(graphTypeName);
  };
  return (
    <SchemaEditor
      {...props}
      onSaved={saved}
      onBack={list}
      onEdit={(graphTypeName) =>
        void navigate({ to: '/schema-manager/graphtype/edit/$graphTypeName', params: { graphTypeName } })
      }
      onView={view}
    />
  );
}
