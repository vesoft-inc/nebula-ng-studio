import { Card } from '@mui/material';
import { styled } from '@mui/material/styles';

export const ListCardContainer = styled(Card)`
  background-color: ${({ theme }) => theme.palette.vesoft.v2.bg1};
  border: 1px solid ${({ theme }) => theme.palette.vesoft.v2.border2};
  min-height: 110px;
  height: 100%;
  border-radius: 10px;
  padding: ${({ theme }) => theme.spacing(1.25, 1.5, 1.5, 2)};
  color: ${({ theme }) => theme.palette.vesoft.v2.text2};
  display: flex;
  gap: ${({ theme }) => theme.spacing(1)};

  [role='note'] {
    margin-top: ${({ theme }) => theme.spacing(0.25)};
    font-size: 13px;
    line-height: 19px;
  }

  &:hover {
    border: 1px solid ${({ theme }) => theme.palette.vesoft.v2.primary3};
    cursor: pointer;
  }
`;

export const CardInfoContainer = styled('dl')`
  display: flex;
  gap: ${({ theme }) => theme.spacing(2.5)};
  margin: auto 0 0;
  padding-top: ${({ theme }) => theme.spacing(1.25)};
  font-size: 12px;
  line-height: 18px;
  color: ${({ theme }) => theme.palette.vesoft.v2.text3};
`;

export const CardInfoItem = styled('div')`
  display: flex;
  gap: ${({ theme }) => theme.spacing(1)};
  white-space: nowrap;

  &:last-child {
    min-width: 0;
  }

  dd {
    margin: 0;
    min-width: 0;
    color: ${({ theme }) => theme.palette.vesoft.v2.text2};
  }
`;
