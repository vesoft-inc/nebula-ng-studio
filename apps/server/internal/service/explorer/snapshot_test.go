package explorer

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/vesoft-inc/nebula-ng-studio/apps/server/internal/config"
	"github.com/vesoft-inc/nebula-ng-studio/apps/server/internal/svc"
	"github.com/vesoft-inc/nebula-ng-studio/apps/server/internal/types"
)

func TestSnapshotServiceCRUDAndOwnership(t *testing.T) {
	serviceContext := newExplorerServiceContext(t)
	alice := NewSnapshotService(contextWithUser("alice"), serviceContext)
	bob := NewSnapshotService(contextWithUser("bob"), serviceContext)

	created, err := alice.Add(&types.AddSnapshotParams{
		Name:       "first snapshot",
		Graph:      "demo",
		GraphType:  "demo_type",
		SchemaPath: "/schema/demo",
		Data:       `{"nodes":[]}`,
		Thumbnail:  "thumbnail",
	})
	require.NoError(t, err)
	require.Equal(t, "test-id-1", created.ID)

	list, err := alice.List(&types.GetSnapshotsParams{Page: 1, PageSize: 10, Filter: `{"name":"first"}`})
	require.NoError(t, err)
	require.Equal(t, 1, list.Total)
	require.Len(t, list.Items, 1)
	require.Equal(t, "demo_type", list.Items[0].GraphType)
	require.Equal(t, "/schema/demo", list.Items[0].SchemaPath)

	detail, err := alice.Detail(&types.GetSnapshotDetailParams{ID: created.ID})
	require.NoError(t, err)
	require.Equal(t, `{"nodes":[]}`, detail.Data)
	require.Equal(t, "thumbnail", detail.Thumbnail)
	require.Equal(t, "/schema/demo", detail.SchemaPath)
	encoded, err := json.Marshal(detail)
	require.NoError(t, err)
	var payload map[string]interface{}
	require.NoError(t, json.Unmarshal(encoded, &payload))
	require.Equal(t, "/schema/demo", payload["schemaPath"])

	_, err = bob.Detail(&types.GetSnapshotDetailParams{ID: created.ID})
	require.Error(t, err)
	_, err = bob.Update(&types.UpdateSnapshotParams{ID: created.ID, Name: "stolen"})
	require.Error(t, err)
	_, err = bob.Delete(&types.DeleteSnapshotParams{ID: created.ID})
	require.Error(t, err)

	updated, err := alice.Update(&types.UpdateSnapshotParams{ID: created.ID, Name: "renamed", Data: `{"nodes":[1]}`})
	require.NoError(t, err)
	require.Equal(t, created.ID, updated.ID)

	detail, err = alice.Detail(&types.GetSnapshotDetailParams{ID: created.ID})
	require.NoError(t, err)
	require.Equal(t, "renamed", detail.Name)
	require.Equal(t, `{"nodes":[1]}`, detail.Data)

	deleted, err := alice.Delete(&types.DeleteSnapshotParams{ID: created.ID})
	require.NoError(t, err)
	require.Equal(t, created.ID, deleted.ID)

	_, err = alice.Detail(&types.GetSnapshotDetailParams{ID: created.ID})
	require.Error(t, err)
}

func TestSnapshotServiceRejectsInvalidDependenciesAndFilters(t *testing.T) {
	serviceContext := newExplorerServiceContext(t)
	_, err := NewSnapshotService(context.Background(), serviceContext).List(&types.GetSnapshotsParams{Page: 1, PageSize: 10})
	require.Error(t, err)

	_, err = NewSnapshotService(contextWithUser("alice"), svc.NewServiceContext(config.Config{}, nil)).List(
		&types.GetSnapshotsParams{Page: 1, PageSize: 10},
	)
	require.Error(t, err)

	service := NewSnapshotService(contextWithUser("alice"), svc.NewServiceContext(config.Config{}, nil))
	for _, filter := range []string{`{"name":1}`, `{"graph":["demo"]}`, `{"host":"another-host"}`, `{"username":"bob"}`} {
		_, err := service.List(&types.GetSnapshotsParams{Page: 1, PageSize: 10, Filter: filter})
		requireInvalidFilter(t, filter, err)
	}
}

func TestSnapshotServiceListFiltersLegacySnapshotLookup(t *testing.T) {
	serviceContext := newExplorerServiceContext(t)
	alice := NewSnapshotService(contextWithUser("alice"), serviceContext)
	bob := NewSnapshotService(contextWithUser("bob"), serviceContext)

	params := &types.AddSnapshotParams{Name: "Demo", Graph: "demo", SchemaPath: "/demo"}
	created, err := alice.Add(params)
	require.NoError(t, err)
	_, err = alice.Add(params)
	require.NoError(t, err)
	_, err = bob.Add(params)
	require.NoError(t, err)

	// Older snapshot detail responses can omit schemaPath. The Explorer then
	// looks up the ID in the list filtered by the current schema.
	filter := map[string]string{"id": created.ID, "schema_path": "/demo"}
	encoded, err := json.Marshal(filter)
	require.NoError(t, err)
	request := &types.GetSnapshotsParams{Page: 1, PageSize: 1, Filter: string(encoded)}
	result, err := alice.List(request)
	require.NoError(t, err)
	require.Equal(t, 1, result.Total)
	require.Len(t, result.Items, 1)
	require.Equal(t, created.ID, result.Items[0].ID)

	result, err = bob.List(request)
	require.NoError(t, err)
	require.Zero(t, result.Total)
	require.Empty(t, result.Items)

	filter["schema_path"] = "/other"
	encoded, err = json.Marshal(filter)
	require.NoError(t, err)
	request.Filter = string(encoded)
	result, err = alice.List(request)
	require.NoError(t, err)
	require.Zero(t, result.Total)
	require.Empty(t, result.Items)

	result, err = alice.List(&types.GetSnapshotsParams{Page: 1, PageSize: 10, Filter: `{"graph":"another"}`})
	require.NoError(t, err)
	require.Zero(t, result.Total)
	require.Empty(t, result.Items)
}
