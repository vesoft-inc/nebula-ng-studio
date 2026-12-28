import dayjs from 'dayjs';
import durationPlugin from 'dayjs/plugin/duration.js';

dayjs.extend(durationPlugin);

export function formatMicroseconds(microseconds: number) {
  const milliseconds = microseconds / 1000;
  const timeDuration = dayjs.duration(milliseconds, 'milliseconds');

  if (milliseconds < 1000) {
    return `${milliseconds.toFixed(3)}ms`;
  } else if (milliseconds < 60000) {
    // Less than 60 seconds
    return `${timeDuration.asSeconds().toFixed(2)}s`;
  } else if (milliseconds < 3600000) {
    // Less than 60 minutes
    return `${timeDuration.asMinutes().toFixed(2)}m`;
  } else if (milliseconds < 86400000) {
    // Less than 24 hours
    return `${timeDuration.asHours().toFixed(2)}h`;
  } else {
    return `${timeDuration.asDays().toFixed(2)}d`;
  }
}
