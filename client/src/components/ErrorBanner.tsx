// The banner for an error answer, by `code` (D105). A 429 adds the wait
// from its Retry-After header, in minutes.
import { Alert } from '@mui/material';
import type { ReactNode } from 'react';
import { bannerText } from '../api/errors';
import type { ApiError } from '../api/http';

export function ErrorBanner(props: { error: ApiError; action?: ReactNode }) {
  const { error } = props;
  const seconds = error.retryAfterSeconds;
  const minutes = seconds === undefined ? undefined : Math.ceil(seconds / 60);
  return (
    <Alert severity="error" action={props.action} sx={{ mb: 3 }}>
      {bannerText(error.code)}
      {minutes !== undefined && (
        <div>
          You can try again in {minutes} {minutes === 1 ? 'minute' : 'minutes'}.
        </div>
      )}
    </Alert>
  );
}
