import { ReactNode } from 'react';
import { Box, CardProps } from '@mui/material';
import { CardInfoContainer, CardInfoItem, ListCardContainer } from './styles';

export interface ListCardProps {
  title: ReactNode | string;
  description?: ReactNode;
  icon?: ReactNode;
  infos: {
    label: ReactNode | string;
    value: ReactNode | string;
  }[];
  actions: ReactNode;
  slotProps?: Partial<{
    container: CardProps;
  }>;
  onClick?: () => void;
}

function ListCard(props: ListCardProps) {
  const { title, icon, infos, actions, description } = props;

  return (
    <ListCardContainer {...props.slotProps?.container} onClick={props.onClick}>
      {icon && (
        <Box display="flex" alignItems="center" height={32}>
          {icon}
        </Box>
      )}
      <Box display="flex" flexDirection="column" flex={1} minWidth={0}>
        <Box display="flex" alignItems="center" justifyContent="space-between" gap={1} minHeight={32}>
          {title}
          <Box display="flex" flexShrink={0}>
            {actions}
          </Box>
        </Box>
        {description}
        <CardInfoContainer>
          {infos.map(({ label, value }, index) => (
            <CardInfoItem key={index}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </CardInfoItem>
          ))}
        </CardInfoContainer>
      </Box>
    </ListCardContainer>
  );
}

export default ListCard;
