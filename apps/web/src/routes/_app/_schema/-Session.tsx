import { useEffect, useMemo } from 'react';
import { Box } from '@mui/material';
import { observer } from 'mobx-react-lite';
import { Outlet } from '@tanstack/react-router';
import { CreateGraphDialog, SchemaProvider } from '@nebula-contrib/studio-ui-internal/schema';
import { SchemaEditorProvider } from '@nebula-contrib/studio-ui-internal/schema-editor';
import { SchemaEditorController } from '@nebula-contrib/studio-ui-internal/schema-editor/model';
import { commonStore, schemaStore, studioServerAdapters } from '@studio/app/session';
import { SchemaEditorServicesContext } from './-context';

export const SchemaSession = observer(function SchemaSession() {
  const { address, username, curSchemaPath } = commonStore.userInfo ?? {};
  const schemaPath = curSchemaPath || schemaStore.currentSchema.path || '';
  const services = useMemo(
    () => studioServerAdapters.editor({ address, username, schemaPath }),
    [address, username, schemaPath]
  );
  const editor = useMemo(
    () => new SchemaEditorController(services, schemaStore),
    [services, schemaStore.currentSchema.path]
  );
  const session = useMemo(() => ({ active: false }), [editor]);
  useEffect(() => {
    session.active = true;
    return () => {
      session.active = false;
      editor.destroy();
    };
  }, [editor, session]);
  useEffect(() => {
    let active = true;
    void (async () => {
      if (!schemaStore.currentSchema.path) await schemaStore.refreshCurrentSchema();
      if (!active) return;
      await schemaStore.getSchemas();
      if (active) await Promise.all([schemaStore.updateGraphTypesBySchema(), schemaStore.updateGraphsBySchema()]);
    })().catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return (
    <SchemaProvider value={schemaStore}>
      <SchemaEditorServicesContext.Provider value={services}>
        <SchemaEditorProvider value={editor}>
          <Box height="100%" key={schemaStore.currentSchema.path}>
            <Outlet />
          </Box>
          <CreateGraphDialog
            key={`create-graph:${schemaPath}`}
            open={schemaStore.createGraphModalInfo.visible}
            catalog={schemaStore}
            graphTypes={schemaStore.currentSchema.graphTypes}
            onCancel={() => schemaStore.updateCreateGraphModalInfo({ visible: false })}
            onCreate={(values) => schemaStore.createGraph(values.graphName, values.graphType, values.comment)}
            onOk={() => {
              if (!session.active) return;
              schemaStore.updateCreateGraphModalInfo({ visible: false });
              void schemaStore.updateGraphsBySchema().catch(() => {});
            }}
          />
        </SchemaEditorProvider>
      </SchemaEditorServicesContext.Provider>
    </SchemaProvider>
  );
});
