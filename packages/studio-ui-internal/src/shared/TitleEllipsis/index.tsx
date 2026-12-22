import { ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Box, Divider, Skeleton, Tooltip, Typography } from '@mui/material';

interface IProps {
  title: ReactNode | string | undefined;
  description?: string;
  maxWidth?: number;
  skeletonWidth?: number;
  slotProps?: {};
}

function TitleEllipsis(props: IProps) {
  const { title, description, maxWidth = 300, skeletonWidth = 120, slotProps = {} } = props;
  const container = useRef<HTMLParagraphElement>(null);
  const [truncated, setTruncated] = useState(false);
  const hasDescription = !!description?.trim();

  useLayoutEffect(() => {
    const element = container.current;
    if (!hasDescription || !element) return;
    const measure = () => setTruncated(element.scrollWidth > element.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasDescription, title]);

  return (
    <Typography ref={container} maxWidth={maxWidth} overflow="hidden" textOverflow="ellipsis" {...slotProps}>
      {title ? (
        <Tooltip
          title={
            hasDescription ? (
              <Box sx={{ fontSize: 13, lineHeight: '20px', fontWeight: 400, overflowWrap: 'anywhere' }}>
                {truncated && (
                  <>
                    <Box fontWeight={500}>{title}</Box>
                    <Divider sx={{ my: 0.75, borderColor: 'currentColor', opacity: 0.25 }} />
                  </>
                )}
                <Box sx={{ whiteSpace: 'pre-wrap' }}>{description}</Box>
              </Box>
            ) : (
              title
            )
          }
          describeChild={hasDescription}
          slotProps={
            hasDescription
              ? { tooltip: { sx: { maxWidth: 'min(336px, calc(100vw - 32px))', px: 1.5, py: 1 } } }
              : undefined
          }
          placement="bottom-start"
        >
          <Box component="span" sx={{ whiteSpace: 'nowrap', wordBreak: 'keep-all' }}>
            {title}
          </Box>
        </Tooltip>
      ) : (
        <Skeleton width={skeletonWidth} />
      )}
    </Typography>
  );
}

export default TitleEllipsis;
