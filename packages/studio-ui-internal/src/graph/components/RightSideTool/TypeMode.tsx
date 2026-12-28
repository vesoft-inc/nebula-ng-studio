import { observer } from 'mobx-react-lite';
import { GraphEntityType } from '@nebula-contrib/studio-core/contracts';
import { List } from '@mui/material';

import { useState } from 'react';
import { EdgeValue, VertexValue } from '../../types/gql';
import TypeItem, { type EntityTypeItem } from './TypeItem';
import type { GraphWorkspaceStore } from '../../stores/workspace';

function TypeMode({
  entityType,
  explorerItem,
  allowRemoteIconManagement,
}: {
  entityType: GraphEntityType | 'all';
  explorerItem: GraphWorkspaceStore;
  allowRemoteIconManagement?: boolean;
}) {
  const { graph } = explorerItem;
  const [selectedItem, setSelectedItem] = useState<EntityTypeItem>();
  const entityInfo = new Map<string, EntityTypeItem>();
  if (entityType === 'all' || entityType === GraphEntityType.Node) {
    graph.nodes.forEach((node) => {
      const typeName = (node.data as VertexValue).value.type;
      const key = `${GraphEntityType.Node}:${typeName}`;
      const current = entityInfo.get(key);
      if (current) {
        current.count++;
      } else {
        entityInfo.set(key, {
          typeName,
          type: GraphEntityType.Node,
          count: 1,
          color: node.color as string,
        });
      }
    });
  }
  if (entityType === 'all' || entityType === GraphEntityType.Edge) {
    graph.links.forEach((link) => {
      const typeName = (link.data as EdgeValue).value.type;
      const key = `${GraphEntityType.Edge}:${typeName}`;
      const current = entityInfo.get(key);
      if (current) {
        current.count++;
      } else {
        entityInfo.set(key, {
          typeName,
          type: GraphEntityType.Edge,
          count: 1,
          color: link.color as string,
        });
      }
    });
  }

  // A canvas click may have replaced the last selection made in this panel.
  const isSelected = (item: EntityTypeItem) => {
    if (selectedItem?.typeName !== item.typeName || selectedItem.type !== item.type) return false;
    const selected =
      item.type === GraphEntityType.Node ? graph.selectedNodesTypeCountMap : graph.selectedEdgesTypeCountMap;
    return selected.get(item.typeName)?.count === item.count;
  };

  const handleItemClick = (item: EntityTypeItem) => (e: React.SyntheticEvent<HTMLDivElement>) => {
    const isColorPickerClick = (e.target as HTMLElement).classList.contains('color-picker-item');

    const handleNodeSelection = (select: boolean) => {
      if (item.type === GraphEntityType.Node) {
        select ? graph.setSelectedNodesByType(item.typeName) : graph.setUnSelectedNodesByType(item.typeName);
      }
    };

    const handleEdgeSelection = (select: boolean) => {
      if (item.type === GraphEntityType.Edge) {
        select ? graph.setSelectedEdgesByType(item.typeName) : graph.setUnSelectedEdgesByType(item.typeName);
      }
    };

    if (isColorPickerClick) {
      setSelectedItem(item);
      handleNodeSelection(true);
      handleEdgeSelection(true);
    } else if (isSelected(item)) {
      setSelectedItem(undefined);
      handleNodeSelection(false);
      handleEdgeSelection(false);
    } else {
      setSelectedItem(item);
      handleNodeSelection(true);
      handleEdgeSelection(true);
    }
  };

  return (
    <List sx={{ width: '100%', overflowY: 'auto', paddingTop: 0 }} component="nav">
      {Array.from(entityInfo).map(([key, item]) => (
        <TypeItem
          key={key}
          name={item.typeName}
          item={item}
          selected={isSelected(item)}
          onClick={handleItemClick(item)}
          explorerItem={explorerItem}
          allowRemoteIconManagement={allowRemoteIconManagement}
        />
      ))}
    </List>
  );
}

export default observer(TypeMode);
